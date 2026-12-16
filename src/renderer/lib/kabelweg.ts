// #1458 — Kabelwege: Linien mit Hoehe je Stuetzpunkt, von mehreren Kabeln
// genutzt. Rein: keine Uhr, kein Store.
//
// Die Laenge eines Kabels hat drei Herkuenfte, und die Liste nennt sie:
//   * 'weg'      — ein gezeichneter Kabelweg (Weglaenge plus eingetragener Zuschlag)
//   * 'fuehrung' — eigene Stuetzpunkte am Kabel (#1190)
//   * 'schaltbild' — Strecke auf dem Schaltbild; ohne gezeichneten Weg nur
//                    eine Untergrenze, nicht die verlegte Laenge
import type { Cable, Fuehrungspunkt, Kabelweg } from '../types/cable'

export type LaengenHerkunft = 'weg' | 'fuehrung' | 'schaltbild'

/** Der Kabelweg, dem das Kabel folgt — nur wenn es keine eigene Fuehrung hat. */
export const kabelwegVon = (cable: Pick<Cable, 'kabelwegId' | 'fuehrung3d'>, wege?: readonly Kabelweg[]): Kabelweg | undefined =>
  cable.kabelwegId && !cable.fuehrung3d?.length ? wege?.find((w) => w.id === cable.kabelwegId) : undefined

/** Die Stuetzpunkte, ueber die das Kabel laeuft: eigene, sonst die des Wegs. */
export const wirksameFuehrung = (
  cable: Pick<Cable, 'kabelwegId' | 'fuehrung3d'>,
  wege?: readonly Kabelweg[],
): Fuehrungspunkt[] | undefined => {
  if (cable.fuehrung3d?.length) return cable.fuehrung3d
  const w = kabelwegVon(cable, wege)
  return w && w.punkte.length > 0 ? w.punkte : undefined
}

export const laengenHerkunft = (cable: Pick<Cable, 'kabelwegId' | 'fuehrung3d'>, wege?: readonly Kabelweg[]): LaengenHerkunft =>
  cable.fuehrung3d?.length ? 'fuehrung' : kabelwegVon(cable, wege)?.punkte.length ? 'weg' : 'schaltbild'

/** Hat der Weg einen eingetragenen Zuschlag? Dann ersetzt er den allgemeinen. */
export const hatWegZuschlag = (w: Kabelweg | undefined): boolean =>
  !!w && (w.zuschlagProzent !== undefined || w.zuschlagM !== undefined)

/** Laenge inkl. Zuschlag des Wegs; ohne eingetragenen Zuschlag der allgemeine Prozentsatz. */
export const mitWegZuschlag = (rohM: number, w: Kabelweg | undefined, allgemeinProzent: number): number =>
  hatWegZuschlag(w)
    ? rohM * (1 + (w!.zuschlagProzent ?? 0) / 100) + (w!.zuschlagM ?? 0)
    : rohM * (1 + allgemeinProzent / 100)

/** Wortlaut fuer die Liste (kanonisch, ohne Uebersetzung). */
export const HERKUNFT_TEXT: Record<LaengenHerkunft, string> = {
  weg: 'from a drawn cable route plus allowance',
  fuehrung: 'from the cable\u2019s own support points',
  schaltbild: 'estimated from the diagram, lower bound without a drawn route',
}
