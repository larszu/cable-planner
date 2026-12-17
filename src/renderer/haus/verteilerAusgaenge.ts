// ───────────────────────────────────────────────────────────────────────────
// Ausgaenge eines Verteilers (#1364) — Ziel eines Kreises, mit eigenem
// Nennstrom und Phase. Rein gerechnet, nichts gespeichert.
//
// DIE REGELN, WIE SIE DER LICHTPLANER AUCH HAELT:
//   * Die Phasenfolge gehoert an den Ausgang: L1-L2-L3-L1 nach Position am
//     Steckfeld, solange niemand eine Phase eingetragen hat. Wer umverteilen
//     will, steckt um — und traegt die neue Phase ein.
//   * Ein Verteiler ohne eingetragene Nennstroeme liefert KEIN Urteil, sondern
//     einen Befund mit `basis: 'assumed'` (wie die Traglast-Befunde im
//     Lichtplaner). Erst mit mindestens einem Nennstrom ist es `stated`.
//   * Ein Ausgang, an dem die Kreise zusammen mehr Absicherung tragen als sein
//     Nennstrom, wird genannt. Das ist die Summe der EINGETRAGENEN Kreis-
//     Absicherungen, keine Messung der Last.
// ───────────────────────────────────────────────────────────────────────────
import type { Gebaeude, Phase, Stromkreis, VerteilerAusgang, Verteilung } from './modell'

export const PHASEN_FOLGE: readonly Phase[] = ['L1', 'L2', 'L3']

/** Phase des Ausgangs an Position `index` (0-basiert) und ob sie eingetragen ist. */
export const ausgangPhase = (a: VerteilerAusgang, index: number): { phase: Phase; angegeben: boolean } =>
  a.phase ? { phase: a.phase, angegeben: true } : { phase: PHASEN_FOLGE[index % PHASEN_FOLGE.length], angegeben: false }

export type AusgangsUrteil = 'ok' | 'zuviel' | 'unbekannt'

export interface AusgangsZeile {
  ausgang: VerteilerAusgang
  position: number
  phase: Phase
  phaseAngegeben: boolean
  kreise: Stromkreis[]
  /** Summe der eingetragenen Absicherungen der Kreise; leer, wenn keine eingetragen ist. */
  summeKreisA: number | undefined
  urteil: AusgangsUrteil
}

export interface AusgangsAuskunft {
  verteilungId: string
  zeilen: AusgangsZeile[]
  /** `stated`: mindestens ein Nennstrom ist eingetragen; sonst `assumed` und kein Urteil. */
  basis: 'stated' | 'assumed'
}

export const ausgangsAuskunft = (gebaeude: Gebaeude, verteilung: Verteilung): AusgangsAuskunft => {
  const ausgaenge = verteilung.ausgaenge ?? []
  const basis = ausgaenge.some((a) => a.nennstromA !== undefined && a.nennstromA > 0) ? 'stated' : 'assumed'
  const zeilen = ausgaenge.map((a, position): AusgangsZeile => {
    const kreise = gebaeude.stromkreise.filter((k) => k.verteilungId === verteilung.id && k.ausgangId === a.id)
    const mitA = kreise.filter((k) => k.absicherungA !== undefined)
    const summeKreisA = mitA.length > 0 ? mitA.reduce((s, k) => s + (k.absicherungA ?? 0), 0) : undefined
    const urteil: AusgangsUrteil =
      a.nennstromA === undefined || a.nennstromA <= 0 || summeKreisA === undefined
        ? 'unbekannt'
        : summeKreisA > a.nennstromA
          ? 'zuviel'
          : 'ok'
    return { ausgang: a, position, ...(({ phase, angegeben }) => ({ phase, phaseAngegeben: angegeben }))(ausgangPhase(a, position)), kreise, summeKreisA, urteil }
  })
  return { verteilungId: verteilung.id, zeilen, basis }
}
