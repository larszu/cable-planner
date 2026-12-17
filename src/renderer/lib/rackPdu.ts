// #1355 — PDU-Steckplaetze je Geraet: Summen je Stromkreis und Phase mit
// Hinweisen (kein Sperren). Baut auf wattsWithSource (rackWaerme-Quelle) auf.
import type { EquipmentItem } from '../types/equipment'
import { effectiveWatts } from './equipmentSelectors'

/** Annahme je Kreis, solange keine Absicherung erfasst ist: 16 A bei 230 V. */
export const KREIS_LIMIT_W = 16 * 230
/** Schieflage-Hinweis, wenn die staerkste Phase ueber dem Mittel um mehr liegt. */
export const SCHIEFLAGE_ANTEIL = 0.3

export interface PduZeile {
  geraetId: string
  geraet: string
  pdu: string
  slot?: number
  circuit: string
  phase?: 1 | 2 | 3
  watts: number
  amps: number
}
export interface PduSumme { pdu: string; circuit: string; watts: number; amps: number; ueberlast: boolean }

export interface PduBilanz {
  zeilen: PduZeile[]
  kreise: PduSumme[]
  phasen: Record<1 | 2 | 3, number>
  schieflage: boolean
  /** Geraete mit mehreren Netzteilen, die auf derselben PDU haengen. */
  nichtRedundant: string[]
}

export function pduBilanz(equipment: readonly EquipmentItem[], limitW = KREIS_LIMIT_W): PduBilanz {
  const zeilen: PduZeile[] = []
  const nichtRedundant: string[] = []
  for (const e of equipment) {
    const slots = e.pduSlots
    if (!slots?.length) continue
    const anteil = effectiveWatts(e) / slots.length
    for (const s of slots) {
      zeilen.push({
        geraetId: e.id, geraet: e.name || e.id, pdu: s.pdu, slot: s.slot,
        circuit: s.circuit ?? '', phase: e.powerPhase, watts: anteil, amps: anteil / 230,
      })
    }
    if (slots.length > 1 && new Set(slots.map((s) => s.pdu)).size < slots.length) {
      nichtRedundant.push(e.name || e.id)
    }
  }
  const map = new Map<string, PduSumme>()
  const phasen: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 }
  for (const z of zeilen) {
    const key = `${z.pdu}\u0000${z.circuit}`
    const k = map.get(key) ?? { pdu: z.pdu, circuit: z.circuit, watts: 0, amps: 0, ueberlast: false }
    k.watts += z.watts
    k.amps += z.amps
    map.set(key, k)
    if (z.phase) phasen[z.phase] += z.watts
  }
  const kreise = [...map.values()].sort((a, b) => a.pdu.localeCompare(b.pdu) || a.circuit.localeCompare(b.circuit))
  for (const k of kreise) k.ueberlast = k.watts > limitW
  const werte = [phasen[1], phasen[2], phasen[3]]
  const mittel = (werte[0] + werte[1] + werte[2]) / 3
  const schieflage = mittel > 0 && Math.max(...werte) > mittel * (1 + SCHIEFLAGE_ANTEIL)
  return { zeilen, kreise, phasen, schieflage, nichtRedundant }
}

/** Kurze Warntexte, leer wenn alles in Ordnung ist. */
export function pduHinweise(b: PduBilanz): string[] {
  const out: string[] = []
  for (const k of b.kreise) if (k.ueberlast) out.push(`${k.pdu}${k.circuit ? ' ' + k.circuit : ''}: ${Math.round(k.watts)} W (> ${KREIS_LIMIT_W} W)`)
  if (b.schieflage) out.push('Phase imbalance')
  for (const n of b.nichtRedundant) out.push(`${n}: both PSUs on the same PDU`)
  return out
}
