// ─── EIN RECHTECK AN SEINEN GRIFFEN ZIEHEN ────────────────────────────────
//
// #1423 — Rahmen und Geraete ziehen sich gleich: acht Griffe (vier Ecken,
// vier Kanten), Einrasten aufs Raster, Shift haelt das Seitenverhaeltnis,
// die gegenueberliegende Kante bleibt stehen. Die Geometrie steht hier, rein
// und ohne React, damit sie fuer beide Knoten EINE Rechnung ist und sich ohne
// Browser pruefen laesst. Was das Rechteck bedeutet (Rahmenmass oder
// Geraete-Kasten und -Faktor), entscheidet der Knoten.

export type Griff =
  | 'top'
  | 'right'
  | 'bottom'
  | 'left'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'

export const GRIFFE: readonly Griff[] = [
  'top-left',
  'top',
  'top-right',
  'right',
  'bottom-right',
  'bottom',
  'bottom-left',
  'left',
]

export interface Rechteck {
  x: number
  y: number
  breite: number
  hoehe: number
}

export interface ZiehGrenzen {
  minBreite: number
  minHoehe: number
  maxBreite?: number
  maxHoehe?: number
}

export interface ZiehOptionen {
  grenzen: ZiehGrenzen
  /** Schrittweite in Flow-Pixeln; 0 rastet nicht ein. */
  raster: number
  /** Shift: das Seitenverhaeltnis des Start-Rechtecks bleibt. */
  proportional: boolean
}

export const istEcke = (g: Griff): boolean => g.includes('-')

const klemme = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

/**
 * Das Rechteck nach einem Zug um `dx`/`dy` Flow-Pixel am Griff `griff`.
 *
 * Eingerastet wird die BEWEGTE Kante auf ihre absolute Lage, nicht die
 * Breite: so liegt die Kante auf demselben Punkt wie die Kanten der
 * Nachbarn, auch wenn das Start-Rechteck selbst nicht auf dem Raster lag.
 * Proportional rastet nichts ein — beides zugleich ginge nur auf Kosten des
 * Verhaeltnisses, und das hat der Nutzer mit Shift ausdruecklich verlangt.
 */
export const ziehe = (
  start: Rechteck,
  griff: Griff,
  dx: number,
  dy: number,
  { grenzen, raster, proportional }: ZiehOptionen,
): Rechteck => {
  const links = griff.includes('left')
  const rechts = griff.includes('right')
  const oben = griff.includes('top')
  const unten = griff.includes('bottom')
  const maxB = grenzen.maxBreite ?? Number.POSITIVE_INFINITY
  const maxH = grenzen.maxHoehe ?? Number.POSITIVE_INFINITY
  const rast = (v: number): number => (!proportional && raster > 0 ? Math.round(v / raster) * raster : v)

  const startRechts = start.x + start.breite
  const startUnten = start.y + start.hoehe
  let breite = start.breite
  let hoehe = start.hoehe
  if (rechts) breite = rast(startRechts + dx) - start.x
  if (links) breite = startRechts - rast(start.x + dx)
  if (unten) hoehe = rast(startUnten + dy) - start.y
  if (oben) hoehe = startUnten - rast(start.y + dy)

  if (proportional && start.breite > 0 && start.hoehe > 0) {
    const fb = breite / start.breite
    const fh = hoehe / start.hoehe
    const waagrecht = links || rechts
    const senkrecht = oben || unten
    let f = waagrecht && senkrecht ? (Math.abs(fb - 1) >= Math.abs(fh - 1) ? fb : fh) : waagrecht ? fb : fh
    const fMin = Math.max(grenzen.minBreite / start.breite, grenzen.minHoehe / start.hoehe)
    const fMax = Math.min(maxB / start.breite, maxH / start.hoehe)
    f = klemme(f, fMin, Math.max(fMin, fMax))
    breite = start.breite * f
    hoehe = start.hoehe * f
  } else {
    breite = klemme(breite, grenzen.minBreite, Math.max(grenzen.minBreite, maxB))
    hoehe = klemme(hoehe, grenzen.minHoehe, Math.max(grenzen.minHoehe, maxH))
  }

  breite = Math.round(breite)
  hoehe = Math.round(hoehe)
  return {
    x: links ? startRechts - breite : start.x,
    y: oben ? startUnten - hoehe : start.y,
    breite,
    hoehe,
  }
}
