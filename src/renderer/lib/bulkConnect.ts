import { checkCableCompatibility, type CableSpec } from '../types/cableSpec'
import type { Cable } from '../types/cable'
import type { EquipmentItem, Port } from '../types/equipment'
import { targetKey, type PortRef } from './portOccupancy'

type Device = Pick<EquipmentItem, 'id' | 'name' | 'inputs' | 'outputs'>

export type BulkTargets =
  | { mode: 'range'; device: Device; side: 'inputs' | 'outputs'; start: number; count: number }
  | { mode: 'distribution'; devices: ReadonlyMap<string, Device>; inputs: PortRef[] }

export interface CablePair {
  from: Port
  device: Device
  to: Port
  occupied: boolean
}

/** Startpositionen sind einsbasiert. Ausgelassene Ziele behalten ihren Platz,
 * damit sich keine nachfolgende Zuordnung unbemerkt verschiebt. */
export function planBulkConnect(
  source: Port[],
  start: number,
  targets: BulkTargets,
  occupied: ReadonlySet<string>,
): CablePair[] {
  const pairs: CablePair[] = []
  const count = targets.mode === 'range' ? targets.count : targets.inputs.length
  for (let i = 0; i < count; i++) {
    const from = source[start - 1 + i]
    if (!from) break
    let device: Device | undefined
    let to: Port | undefined
    if (targets.mode === 'range') {
      device = targets.device
      to = device[targets.side][targets.start - 1 + i]
      if (!to) break
    } else {
      const ref = targets.inputs[i]
      device = targets.devices.get(ref.equipmentId)
      to = device?.inputs.find((port) => port.id === ref.portId)
      if (!device || !to) continue
    }
    const key = targetKey({ toEquipmentId: device.id, toPortId: to.id })
    pairs.push({ from, device, to, occupied: occupied.has(key) })
  }
  return pairs
}

/** Nur bekannte, identische Standards. Je Ausgang den ersten noch freien
 * passenden Eingang wählen. Keine Annahmen aus Namen oder Steckerfarben. */
export function signalPaare(
  quelle: Device, ziel: Device, abAusgang: number, abEingang: number, anzahl: number,
  typ: CableSpec | undefined, kabel: readonly Cable[],
): CablePair[] {
  if (!typ || quelle.id === ziel.id) return []
  const belegt = new Set<string>()
  for (const c of kabel) {
    belegt.add(targetKey(c))
    belegt.add(targetKey({ toEquipmentId: c.fromEquipmentId, toPortId: c.fromPortId }))
  }
  const frei = (d: Device, p: Port) => !belegt.has(targetKey({ toEquipmentId: d.id, toPortId: p.id }))
  const paare: CablePair[] = []
  const inputs = ziel.inputs.slice(abEingang - 1)
  for (const from of quelle.outputs.slice(abAusgang - 1)) {
    if (paare.length >= anzahl) break
    if (!from.standard || !typ.standards.includes(from.standard) || !frei(quelle, from)) continue
    const to = inputs.find(p => p.standard === from.standard && frei(ziel, p) &&
      checkCableCompatibility(from.connectorType, p.connectorType, typ).level === 'ok')
    if (!to) continue
    belegt.add(targetKey({ toEquipmentId: ziel.id, toPortId: to.id }))
    belegt.add(targetKey({ toEquipmentId: quelle.id, toPortId: from.id }))
    paare.push({ from, device: ziel, to, occupied: false })
  }
  return paare
}
