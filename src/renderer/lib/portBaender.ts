// Port-Baender: Ports eines Geraets, nach Herkunft gruppiert und gestapelt —
// In und Out derselben Herkunft auf gleicher Hoehe, darueber eine Kopfzeile.
//
// Zwei Herkuenfte gibt es heute:
//  - Black-Box-Rack (v7.9.14): je internem Rack-Geraet ein Band
//    (`rackOriginDeviceIndex`, sortiert nach Hoeheneinheit).
//  - Kartenrahmen (#1393): je gesteckter Karte ein Band (`kartenId`,
//    sortiert nach Slot), die eigenen Anschluesse des Rahmens zuerst.
//
// Die Rechnung stand bis #1393 nur in `EquipmentNode`; `equipmentLayout`
// (Kabelenden, Wegfinder, Pending-Linie) zaehlte die Ports fortlaufend und lag
// damit bei jeder Black-Box neben den gezeichneten Buchsen. Jetzt rechnen
// beide hier.
import type { EquipmentItem, Port } from '../types/equipment'

export type PortSeite = 'left' | 'right'

export interface PortBand {
  key: string
  /** Kopfzeile; fehlt bei den eigenen Anschluessen eines Kartenrahmens. */
  name?: string
  /** Slot bzw. Rack-Index — fuer die Farbe und die Ordnung. */
  ordnung: number
  topSlot: number
  rowSpan: number
  inputs: Port[]
  outputs: Port[]
}

export interface BandPlatzierung {
  inputPlacement: Map<string, { side: PortSeite; slot: number }>
  outputPlacement: Map<string, { side: PortSeite; slot: number }>
  sideCounts: Record<PortSeite, number>
  baender: PortBand[]
}

type Geraet = Pick<EquipmentItem, 'inputs' | 'outputs' | 'rackInternalSnapshot' | 'kartenrahmen' | 'portsFlipped'>

const RAHMEN_EIGEN = 'rahmen'

/** Hat das Geraet Baender? Sonst gilt die fortlaufende Belegung. */
export const hatPortBaender = (eq: Geraet): boolean => {
  const ports = [...(eq.inputs ?? []), ...(eq.outputs ?? [])]
  if (eq.rackInternalSnapshot && ports.some((p) => p.rackOriginDeviceIndex !== undefined)) return true
  return !!eq.kartenrahmen?.karten?.length && ports.some((p) => p.kartenId !== undefined)
}

const bandVon = (eq: Geraet, port: Port): Omit<PortBand, 'topSlot' | 'rowSpan' | 'inputs' | 'outputs'> | null => {
  const snap = eq.rackInternalSnapshot
  if (snap && (eq.inputs.some((p) => p.rackOriginDeviceIndex !== undefined) || eq.outputs.some((p) => p.rackOriginDeviceIndex !== undefined))) {
    if (port.rackOriginDeviceIndex == null) return null
    const item = snap.items[port.rackOriginDeviceIndex]
    return {
      key: String(port.rackOriginDeviceIndex),
      name: port.rackOriginDeviceName ?? item?.name ?? `#${port.rackOriginDeviceIndex}`,
      ordnung: item?.startUnit ?? port.rackOriginDeviceIndex,
    }
  }
  const karte = port.kartenId ? eq.kartenrahmen?.karten?.find((k) => k.id === port.kartenId) : undefined
  if (!karte) return { key: RAHMEN_EIGEN, ordnung: 0 }
  const bis = karte.slot + Math.max(1, Math.round(karte.slotBreite ?? 1)) - 1
  const slots = bis > karte.slot ? `${karte.slot}–${bis}` : String(karte.slot)
  return { key: karte.id, name: `${slots} · ${karte.name}`, ordnung: karte.slot }
}

export const platzierePortBaender = (
  eq: Geraet,
  seiteVon: (port: Port, standard: PortSeite) => PortSeite,
): BandPlatzierung => {
  const inputPlacement = new Map<string, { side: PortSeite; slot: number }>()
  const outputPlacement = new Map<string, { side: PortSeite; slot: number }>()
  const sideCounts: Record<PortSeite, number> = { left: 0, right: 0 }
  const nachKey = new Map<string, PortBand>()
  const einordnen = (port: Port, richtung: 'inputs' | 'outputs') => {
    const b = bandVon(eq, port)
    if (!b) return
    let band = nachKey.get(b.key)
    if (!band) {
      band = { ...b, topSlot: 0, rowSpan: 0, inputs: [], outputs: [] }
      nachKey.set(b.key, band)
    }
    band[richtung].push(port)
  }
  for (const p of eq.inputs ?? []) einordnen(p, 'inputs')
  for (const p of eq.outputs ?? []) einordnen(p, 'outputs')
  const baender = [...nachKey.values()].sort((a, b) => a.ordnung - b.ordnung)
  // 1 Kopfzeile je Band (ausser den Rahmen-eigenen), 1 Zeile Abstand dazwischen.
  let cursor = 0
  for (const band of baender) {
    const kopf = band.name === undefined ? 0 : 1
    band.topSlot = cursor
    band.rowSpan = kopf + Math.max(band.inputs.length, band.outputs.length, 1)
    band.inputs.forEach((p, i) => {
      const side = seiteVon(p, 'left')
      const slot = band.topSlot + kopf + i
      inputPlacement.set(p.id, { side, slot })
      sideCounts[side] = Math.max(sideCounts[side], slot + 1)
    })
    band.outputs.forEach((p, i) => {
      const side = seiteVon(p, 'right')
      const slot = band.topSlot + kopf + i
      outputPlacement.set(p.id, { side, slot })
      sideCounts[side] = Math.max(sideCounts[side], slot + 1)
    })
    cursor += band.rowSpan + 1
  }
  return { inputPlacement, outputPlacement, sideCounts, baender }
}
