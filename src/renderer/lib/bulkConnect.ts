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
