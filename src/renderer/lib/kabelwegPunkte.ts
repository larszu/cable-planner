// Stuetzpunkte eines Kabelwegs setzen und entfernen (#1410), z. B. per Klick
// auf die IFC-Huelle im Gebaeude 3D. Additiv zu `kabelweg.ts`: der Weg gehoert
// mehreren Kabeln, ein neuer Punkt landet dort, wo er den Weg am wenigsten
// verlaengert (wie bei der eigenen Fuehrung eines Kabels).
import type { Cable, Fuehrungspunkt, Kabelweg } from '../types/cable'
import type { Punkt3D } from './gebaeudeSzene'
import { stuetzpunktEinfuegen } from './kabelFuehrung'
import { kabelwegVon } from './kabelweg'

/** Der Weg, an dem die Klicks fuer dieses Kabel landen: nur wenn es ohne eigene Fuehrung einem Weg folgt. */
export const bearbeitbarerWeg = (cable: Pick<Cable, 'kabelwegId' | 'fuehrung3d'> | undefined, wege?: readonly Kabelweg[]): Kabelweg | undefined =>
  cable ? kabelwegVon(cable, wege) : undefined

export function wegPunktSetzen(
  wege: readonly Kabelweg[], wegId: string, von: Punkt3D, nach: Punkt3D, neu: Fuehrungspunkt, metersPer100px: number,
): Kabelweg[] {
  return wege.map((w) => (w.id === wegId ? { ...w, punkte: stuetzpunktEinfuegen(w.punkte, von, nach, neu, metersPer100px) } : w))
}

export function wegPunktEntfernen(wege: readonly Kabelweg[], wegId: string, index: number): Kabelweg[] {
  return wege.map((w) => (w.id === wegId ? { ...w, punkte: w.punkte.filter((_, j) => j !== index) } : w))
}
