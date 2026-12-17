// #1355 — PDU-Steckplaetze je Geraet: Summen je Stromkreis und Phase mit
// Hinweisen (kein Sperren). Baut auf wattsWithSource (rackWaerme-Quelle) auf.
import type { EquipmentItem } from '../types/equipment'
import { effectiveWatts } from './equipmentSelectors'

/** Annahme je Kreis, solange keine Absicherung erfasst ist: 16 A bei 230 V. */
export const KREIS_LIMIT_A = 16
export const KREIS_LIMIT_W = KREIS_LIMIT_A * 230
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
  limitA?: number
}
export interface PduSumme { pdu: string; circuit: string; watts: number; amps: number; limitA: number; ueberlast: boolean; geraete: string[] }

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
        circuit: s.circuit ?? '', phase: s.phase ?? e.powerPhase, watts: anteil, amps: anteil / 230, limitA: s.limitA,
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
    const k = map.get(key) ?? { pdu: z.pdu, circuit: z.circuit, watts: 0, amps: 0, limitA: KREIS_LIMIT_A, ueberlast: false, geraete: [] }
    k.watts += z.watts
    k.amps += z.amps
    if (z.limitA && z.limitA > 0) k.limitA = z.limitA
    k.geraete.push(`${z.geraet}${z.slot ? ' #' + z.slot : ''}`)
    map.set(key, k)
    if (z.phase) phasen[z.phase] += z.watts
  }
  const kreise = [...map.values()].sort((a, b) => a.pdu.localeCompare(b.pdu) || a.circuit.localeCompare(b.circuit))
  for (const k of kreise) k.ueberlast = k.watts > (k.limitA === KREIS_LIMIT_A ? limitW : k.limitA * 230)
  const werte = [phasen[1], phasen[2], phasen[3]]
  const mittel = (werte[0] + werte[1] + werte[2]) / 3
  const schieflage = mittel > 0 && Math.max(...werte) > mittel * (1 + SCHIEFLAGE_ANTEIL)
  return { zeilen, kreise, phasen, schieflage, nichtRedundant }
}

/** Kurze Warntexte, leer wenn alles in Ordnung ist. */
export function pduHinweise(b: PduBilanz): string[] {
  const out: string[] = []
  for (const k of b.kreise) if (k.ueberlast) out.push(`${k.pdu}${k.circuit ? ' ' + k.circuit : ''}: ${Math.round(k.watts)} W (> ${Math.round(k.limitA * 230)} W)`)
  if (b.schieflage) out.push('Phase imbalance')
  for (const n of b.nichtRedundant) out.push(`${n}: both PSUs on the same PDU`)
  return out
}

/** Hover-Text fuer eine PDU-Steckdose: welches Geraet dort steckt (leer wenn keins). */
export function steckdoseInfo(equipment: readonly EquipmentItem[], pdu: string, portName: string): string {
  const nr = /(\d+)\s*$/.exec(portName)?.[1]
  if (!nr) return ''
  const treffer = equipment.filter((e) => e.pduSlots?.some((s) => s.pdu === pdu && s.slot === Number(nr)))
  return treffer.map((e) => e.name || e.id).join(', ')
}
