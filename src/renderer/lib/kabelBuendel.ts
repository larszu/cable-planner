/**
 * #1308 — Kabel buendeln: mehrere Kabel laufen den Weg EINES Kabels entlang,
 * parallel im festen Abstand.
 *
 * Das Leitkabel ist das zuerst ausgewaehlte. Sein gespeicherter Weg ist die
 * Trasse; jedes weitere Kabel bekommt dieselben Ecken, um ein Vielfaches des
 * Abstands senkrecht versetzt. Von der eigenen Buchse bis zur ersten Ecke und
 * von der letzten Ecke bis zur eigenen Buchse fuehrt `legeAnfahrt` wie immer
 * — dort laufen die Kabel in die Trasse hinein und wieder heraus.
 *
 * Ein Vorgang, kein Zustand: das Buendel merkt sich nichts. Wer das Leitkabel
 * spaeter umlegt, waehlt die Kabel wieder aus und buendelt neu. Ein
 * gespeichertes Buendel waere ein zweiter Ort, an dem der Weg eines Kabels
 * steht — und der erste, der dem Nutzer beim Ziehen widerspricht.
 */

import type { CablePlannerProject } from '../types/project'
import { computeEquipmentLayout } from './equipmentLayout'
import type { Raster } from './raster'

export interface Punkt {
  x: number
  y: number
}

export interface BuendelKabel {
  id: string
  quelle: Punkt
  ziel: Punkt
}

/** Abstand zweier Kabel im Buendel, in Flow-Pixeln. Eng genug, dass es als
 *  Buendel liest, weit genug, dass jede Linie einzeln anklickbar bleibt. */
export const BUENDEL_ABSTAND = 8

const laenge = (v: Punkt) => Math.hypot(v.x, v.y)

const ohneDoppel = (punkte: Punkt[]): Punkt[] =>
  punkte.filter((p, i) => i === 0 || laenge({ x: p.x - punkte[i - 1].x, y: p.y - punkte[i - 1].y }) > 0.5)

/** Ecken, an denen der Weg die Richtung wechselt — ohne Quelle, Ziel und
 *  Punkte, die auf einer Geraden liegen (Stummel, Zwischenpunkte). */
export const trassenEcken = (weg: Punkt[]): Punkt[] => {
  const p = ohneDoppel(weg)
  const ecken: Punkt[] = []
  for (let i = 1; i < p.length - 1; i += 1) {
    const a = { x: p[i].x - p[i - 1].x, y: p[i].y - p[i - 1].y }
    const b = { x: p[i + 1].x - p[i].x, y: p[i + 1].y - p[i].y }
    if (Math.abs(a.x * b.y - a.y * b.x) > 1e-6 * laenge(a) * laenge(b)) ecken.push(p[i])
  }
  return ecken
}

const normale = (a: Punkt, b: Punkt): Punkt => {
  const l = laenge({ x: b.x - a.x, y: b.y - a.y }) || 1
  return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }
}

/** `p` quer zur Laufrichtung (Normale `n`) auf die Linie durch `durch` schieben. */
const aufLinie = (p: Punkt, n: Punkt, durch: Punkt): Punkt => {
  const d = (durch.x - p.x) * n.x + (durch.y - p.y) * n.y
  return { x: Math.round(p.x + n.x * d), y: Math.round(p.y + n.y * d) }
}

/**
 * Die Ecken des Wegs `[Quelle, ...Ecken, Ziel]`, um `versatz` senkrecht zur
 * Laufrichtung verschoben (links positiv). An einer Ecke wird auf beide
 * anliegenden Abschnitte versetzt, damit die Parallele ueberall denselben
 * Abstand haelt.
 */
export const versetzteEcken = (weg: Punkt[], versatz: number): Punkt[] => {
  const p = ohneDoppel(weg)
  const out: Punkt[] = []
  for (let i = 1; i < p.length - 1; i += 1) {
    const n1 = normale(p[i - 1], p[i])
    const n2 = normale(p[i], p[i + 1])
    const nenner = 1 + n1.x * n2.x + n1.y * n2.y
    const m = nenner < 1e-6 ? n1 : { x: (n1.x + n2.x) / nenner, y: (n1.y + n2.y) / nenner }
    out.push({ x: Math.round(p[i].x + m.x * versatz), y: Math.round(p[i].y + m.y * versatz) })
  }
  return out
}

/**
 * Die neuen Wege der Buendel-Kabel.
 *
 * `leitWeg` ist `[Quelle, ...waypoints, Ziel]` des Leitkabels. Die Reihenfolge
 * im Buendel folgt der Lage der Quellen quer zur ersten Laufrichtung — so
 * kreuzen sich die Kabel nicht schon beim Einlaufen in die Trasse.
 *
 * Hat das Leitkabel keine Ecke (gerade Linie), bekommt die Trasse zwei Punkte
 * bei einem und zwei Dritteln, damit die anderen Kabel ueberhaupt einen
 * gemeinsamen Abschnitt bekommen.
 */
export const buendelWege = (
  leitId: string,
  leitWeg: Punkt[],
  kabel: BuendelKabel[],
  abstand = BUENDEL_ABSTAND,
): Map<string, Punkt[]> => {
  const quelle = leitWeg[0]
  const ziel = leitWeg[leitWeg.length - 1]
  let ecken = trassenEcken(leitWeg)
  if (ecken.length === 0) {
    const bei = (f: number) => ({
      x: Math.round(quelle.x + (ziel.x - quelle.x) * f),
      y: Math.round(quelle.y + (ziel.y - quelle.y) * f),
    })
    ecken = [bei(1 / 3), bei(2 / 3)]
  }
  const trasse = [quelle, ...ecken, ziel]
  const n = normale(trasse[0], trasse[1])
  const lage = (p: Punkt) => (p.x - quelle.x) * n.x + (p.y - quelle.y) * n.y
  const reihe = [...kabel].sort((a, b) => lage(a.quelle) - lage(b.quelle))
  const leitRang = reihe.findIndex((k) => k.id === leitId)
  const wege = new Map<string, Punkt[]>()
  const nEnde = normale(trasse[trasse.length - 2], trasse[trasse.length - 1])
  reihe.forEach((k, rang) => {
    const ecken = versetzteEcken(trasse, (rang - leitRang) * abstand)
    if (k.id !== leitId && ecken.length > 0) {
      // Ein- und Auslauf auf die EIGENE Buchse legen: der erste Abschnitt des
      // Leitkabels laeuft auf dessen Buchsenhoehe. Uebernaehme ein anderes
      // Kabel ihn nur versetzt, muesste es von seiner Buchse erst zu dieser
      // Hoehe hin und wieder zurueck — ein Haken auf der eigenen Linie.
      ecken[0] = aufLinie(ecken[0], n, k.quelle)
      ecken[ecken.length - 1] = aufLinie(ecken[ecken.length - 1], nEnde, k.ziel)
    }
    wege.set(k.id, ecken)
  })
  return wege
}

/**
 * Dasselbe ohne Zeichenflaeche — fuer KI/MCP (#1384) und alles, was nur das
 * Projekt kennt. Die Buchsen kommen aus `computeEquipmentLayout` (dieselbe
 * Geometrie wie der Wegfinder), die Trasse aus den gespeicherten Wegpunkten
 * des Leitkabels. Kabel, deren Geraet oder Buchse fehlt, fallen heraus und
 * stehen in `uebersprungen`.
 */
export const buendelWegeAusProjekt = (
  projekt: Pick<CablePlannerProject, 'cables' | 'equipment' | 'intercom'>,
  leitId: string,
  kabelIds: string[],
  raster: Raster,
  abstand = BUENDEL_ABSTAND,
): { wege: Map<string, Punkt[]>; uebersprungen: string[] } => {
  const enden = (id: string): BuendelKabel | null => {
    const c = projekt.cables.find((k) => k.id === id)
    if (!c) return null
    const von = projekt.equipment.find((e) => e.id === c.fromEquipmentId)
    const nach = projekt.equipment.find((e) => e.id === c.toEquipmentId)
    if (!von || !nach) return null
    const q = computeEquipmentLayout(von, projekt.intercom, raster).portPos(c.fromPortId, 'source')
    const z = computeEquipmentLayout(nach, projekt.intercom, raster).portPos(c.toPortId, 'target')
    return q && z ? { id, quelle: { x: q.x, y: q.y }, ziel: { x: z.x, y: z.y } } : null
  }
  const alle = [...new Set([leitId, ...kabelIds])]
  const kabel: BuendelKabel[] = []
  const uebersprungen: string[] = []
  for (const id of alle) {
    const k = enden(id)
    if (k) kabel.push(k)
    else uebersprungen.push(id)
  }
  const leit = kabel.find((k) => k.id === leitId)
  const leitKabel = projekt.cables.find((c) => c.id === leitId)
  if (!leit || !leitKabel) return { wege: new Map(), uebersprungen: alle }
  const leitWeg = [leit.quelle, ...(leitKabel.waypoints ?? []), leit.ziel]
  return { wege: buendelWege(leitId, leitWeg, kabel, abstand), uebersprungen }
}
