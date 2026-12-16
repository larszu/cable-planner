// ---------------------------------------------------------------------------
// Anschluss-Rechner: laeuft die Last an diesem Anschluss?
//
// Die Rechnung steht hier und nur hier. Der Strom-Rechner im Programm
// (`CalculatorsDialog`) und die freie Web-Seite (`strom.html`) importieren
// beide diese Datei; `tests/anschlussRechner.test.ts` haelt das fest.
//
// Nicht beruecksichtigt (die Seite sagt es auch): Anlaufstroeme, Oberwellen,
// Leitungslaenge und Spannungsfall, Absicherung vorgelagerter Verteiler.
// ---------------------------------------------------------------------------

import type { WattsSource } from './equipmentSelectors'

export interface DeviceAssignment {
  id?: string
  name: string
  watts: number
  phase: number // 1-indexed
  /** true wenn die Phase fest zugeordnet wurde (nicht auto-balanciert). */
  pinned?: boolean
}

export interface PhaseDevice {
  id?: string
  name: string
  watts: number
  /** Feste Phase (1..n) oder undefined = automatisch verteilen. */
  pinnedPhase?: number
  /** E-8 — woher die Zahl kommt. */
  source?: WattsSource
}

/** Greedy bin-packing across N phases. Devices sorted by W desc;
 *  each device drops on the currently-lightest phase. Best-fit-
 *  decreasing is provably within 11/9 of optimal for this load-
 *  balancing problem — good enough for stage power planning,
 *  where the user can hand-tweak the result anyway. */
export const balancePhases = (
  devices: PhaseDevice[],
  phases: number,
): { perPhaseWatts: number[]; assignments: DeviceAssignment[] } => {
  const perPhaseWatts = Array.from({ length: phases }, () => 0)
  const assignments: DeviceAssignment[] = []
  const pinned = devices.filter(
    (d) => d.pinnedPhase && d.pinnedPhase >= 1 && d.pinnedPhase <= phases,
  )
  for (const d of pinned) {
    const idx = (d.pinnedPhase as number) - 1
    perPhaseWatts[idx] += d.watts
    assignments.push({ id: d.id, name: d.name, watts: d.watts, phase: idx + 1, pinned: true })
  }
  const rest = devices.filter((d) => !pinned.includes(d)).sort((a, b) => b.watts - a.watts)
  for (const d of rest) {
    let lightest = 0
    for (let i = 1; i < phases; i++) {
      if (perPhaseWatts[i] < perPhaseWatts[lightest]) lightest = i
    }
    perPhaseWatts[lightest] += d.watts
    assignments.push({ id: d.id, name: d.name, watts: d.watts, phase: lightest + 1 })
  }
  return { perPhaseWatts, assignments }
}

export type Ampel = 'gruen' | 'gelb' | 'rot'

/** Gruen bis 80 % des Nennstroms, gelb bis 100 %, rot darueber. */
export const ampelFuerAuslastung = (anteil: number): Ampel =>
  anteil > 1 ? 'rot' : anteil > 0.8 ? 'gelb' : 'gruen'

export interface AnschlussErgebnis {
  perPhaseWatts: number[]
  perPhaseAmps: number[]
  /** Anteil am Nennstrom je Phase (1 = 100 %). */
  perPhaseAnteil: number[]
  maxAnteil: number
  ampel: Ampel
}

/** Last gegen einen Anschluss. `leistungsfaktor` (0..1, Voreinstellung 1):
 *  I = P / (U * PF). */
export const rechneAnschluss = (
  devices: PhaseDevice[],
  anschluss: { phases: 1 | 3; perPhaseAmps: number },
  spannung: number,
  leistungsfaktor = 1,
): AnschlussErgebnis => {
  const pf = leistungsfaktor > 0 && leistungsfaktor <= 1 ? leistungsfaktor : 1
  const { perPhaseWatts } = balancePhases(devices, anschluss.phases)
  const perPhaseAmps = perPhaseWatts.map((w) => (spannung > 0 ? w / (spannung * pf) : 0))
  const perPhaseAnteil = perPhaseAmps.map((a) =>
    anschluss.perPhaseAmps > 0 ? a / anschluss.perPhaseAmps : 0,
  )
  const maxAnteil = Math.max(0, ...perPhaseAnteil)
  return { perPhaseWatts, perPhaseAmps, perPhaseAnteil, maxAnteil, ampel: ampelFuerAuslastung(maxAnteil) }
}
