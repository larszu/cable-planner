// #1357 — wo die IFC-Huelle im Gebaeude 3D liegt, und ihre Fenster auf dem Plan.
//
// Rein und ohne three.js. Es gibt keine zweite, gespeicherte Lage des Modells:
// die Raeume, die aus demselben IFC importiert wurden (`ifcGuid` + `ifcBox`),
// SIND die Lage. Wer das Gebaeude auf dem Canvas verschiebt, verschiebt die
// Huelle mit; ein zweiter Wert liefe dagegen auseinander. Mehrere Raeume
// stimmen ab (Median) — einer, den jemand von Hand verrueckt hat, zieht die
// Huelle nicht mit.
//
// Massstab: der eines importierten Raums (Canvas-Breite zu Modellbreite) —
// nach einer neuen Kalibrierung bleibt die Huelle deckungsgleich mit den
// Rahmen. Senkrecht bleibt es bei Metern; jede Etage sitzt auf der Hoehe,
// die das Gebaeude 3D ihr gibt (auch einer angenommenen).

import type { LocationFrame } from '../../types/location'
import { etagenSchluessel } from '../etagen'
import type { IfcHuelle } from './ifcHuelle'

export interface HuellenLage {
  /** Waagrechter Massstab Modell → Szene. */
  s: number
  /** Szene-x = lokal-x * s + tx (ebenso z). */
  tx: number
  tz: number
  /** Senkrechte Verschiebung je Etage (Schluessel: `etagenSchluessel`, '' ohne Etage). */
  dy: (etage: string | null) => number
  /** Fussboden einer Huellen-Etage, lokal (fuer Hoehen ueber dem Boden). */
  boden: (etage: string | null) => number
  /** false: kein Raum aus diesem Modell im Projekt — die Huelle liegt am Anfang statt unter den Rahmen. */
  ausgerichtet: boolean
}

const median = (w: number[]) => {
  const s = [...w].sort((a, b) => a - b)
  const i = Math.floor(s.length / 2)
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2
}

export function huellenLage(
  h: Pick<IfcHuelle, 'ursprung' | 'etagen' | 'min'>,
  locations: readonly LocationFrame[],
  szeneEtagen: readonly { name: string; y: number }[],
  metersPer100px: number,
): HuellenLage {
  const m = metersPer100px / 100
  const anker = locations.filter((l) => l.ifcGuid && l.ifcBox && l.ifcBox.maxX - l.ifcBox.minX > 1e-3)
  let s = 1
  let tx = -h.min.x
  let tz = -h.min.z
  if (anker.length > 0) {
    s = median(anker.map((l) => (l.width * m) / (l.ifcBox!.maxX - l.ifcBox!.minX)))
    // Raum links = Modell minX; Raum oben = Modell -maxY (web-ifc z = -IFC-Y).
    tx = median(anker.map((l) => l.x * m + (h.ursprung.x - l.ifcBox!.minX) * s))
    tz = median(anker.map((l) => l.y * m + (h.ursprung.z + l.ifcBox!.maxY) * s))
  }
  const szene = new Map(szeneEtagen.map((e) => [etagenSchluessel(e.name), e.y]))
  const huelle = new Map(h.etagen.map((e) => [etagenSchluessel(e.name), e.y]))
  const tiefste = h.etagen.length > 0 ? Math.min(...h.etagen.map((e) => e.y)) : h.min.y
  const boden = (etage: string | null) => (etage != null ? (huelle.get(etagenSchluessel(etage)) ?? tiefste) : tiefste)
  const dy = (etage: string | null) => {
    const ziel = etage != null ? szene.get(etagenSchluessel(etage)) : undefined
    // Eine Etage, die das Projekt nicht kennt, steht wie ein Raum ohne Etage
    // auf 0 m — das Erdgeschoss des Modells auf dem Boden der Szene.
    return ziel !== undefined ? ziel - boden(etage) : -tiefste
  }
  return { s, tx, tz, dy, boden, ausgerichtet: anker.length > 0 }
}

/** Ein IFC-Fenster auf dem Plan: Unterkante als Strecke (Canvas-px), Hoehen ueber dem Fussboden. */
export interface PlanFenster {
  etage: string | null
  name?: string
  ax: number
  ay: number
  bx: number
  by: number
  untenM: number
  obenM: number
}

export function fensterImPlan(h: Pick<IfcHuelle, 'fenster'>, lage: HuellenLage, metersPer100px: number): PlanFenster[] {
  const m = metersPer100px / 100
  return h.fenster.map((f) => {
    const px = (x: number) => (x * lage.s + lage.tx) / m
    const pz = (z: number) => (z * lage.s + lage.tz) / m
    const b = lage.boden(f.etage)
    return {
      etage: f.etage,
      ...(f.name ? { name: f.name } : {}),
      ax: px(f.x - f.ux * f.halbeBreite),
      ay: pz(f.z - f.uz * f.halbeBreite),
      bx: px(f.x + f.ux * f.halbeBreite),
      by: pz(f.z + f.uz * f.halbeBreite),
      untenM: f.yUnten - b,
      obenM: f.yOben - b,
    }
  })
}
