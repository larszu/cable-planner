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

/** #1202 — Abstand der Adern im gezeichneten Strang. Enger als beim
 *  Buendeln (#1308), weil der Strang nur Darstellung ist: angeklickt wird er
 *  als Ganzes, die einzelne Ader an ihrem Faecher. */
export const STRANG_ABSTAND = 3

/** Wie weit vor der Buchse eine Ader in den Strang einbiegt — hinter dem
 *  Anfahrts-Stummel (18 px), damit der Knick nicht auf ihm sitzt. */
export const STRANG_FAECHER = 32

export interface StrangWege {
  /** Stuetzpunkte je Kabel, fertig fuer `legeAnfahrt({ zwischen })`. */
  wege: Map<string, Punkt[]>
  /** Laufrichtung des Strangs an der Quelle und am Ziel (Einheitsvektoren). */
  richtungQuelle: Punkt
  richtungZiel: Punkt
  /** Je Kabel: wie weit sein Faecher von der Buchse in den Plan reicht. */
  faecherQuelle: Map<string, number>
  faecherZiel: Map<string, number>
}

/**
 * #1202 — „Snakes" wie bei Knox AV: viele Kabel zwischen denselben zwei
 * Geraeten laufen als EIN enger Strang und faechern erst kurz vor den Buchsen
 * wieder auf.
 *
 * `trasse` ist der gezeichnete Weg des Leitkabels (Buchse bis Buchse). Jede
 * Ader bekommt dessen Ecken, um `rang * abstand` quer versetzt. An beiden
 * Enden biegt sie auf ihrer eigenen Buchsenhoehe in ihre Spur ein; wer weiter
 * vom Leitkabel entfernt liegt, biegt spaeter ein. Nur so kreuzt keine
 * Einbiege-Senkrechte die Zufahrt einer anderen Ader — bei gleichem Knickpunkt
 * laegen die Senkrechten uebereinander.
 *
 * Anders als `buendelWege` bleibt die Ader nicht bis zur ersten Ecke auf
 * Buchsenhoehe: dann liefen die langen geraden Strecken weiter im
 * Buchsenabstand nebeneinander, und gerade dort soll der Strang sein.
 */
export const strangWege = (
  leitId: string,
  trasse: Punkt[],
  kabel: BuendelKabel[],
  abstand = STRANG_ABSTAND,
): StrangWege | null => {
  const p = ohneDoppel(trasse)
  if (p.length < 2) return null
  const t = [p[0], ...trassenEcken(p), p[p.length - 1]]
  const a = t[0]
  const b = t[t.length - 1]
  const einheit = (von: Punkt, nach: Punkt): Punkt => {
    const l = laenge({ x: nach.x - von.x, y: nach.y - von.y }) || 1
    return { x: (nach.x - von.x) / l, y: (nach.y - von.y) / l }
  }
  const r1 = einheit(t[0], t[1])
  const rE = einheit(t[t.length - 2], t[t.length - 1])
  const n1 = normale(t[0], t[1])
  const nE = normale(t[t.length - 2], t[t.length - 1])
  const len1 = laenge({ x: t[1].x - a.x, y: t[1].y - a.y })
  const lenE = laenge({ x: b.x - t[t.length - 2].x, y: b.y - t[t.length - 2].y })
  // Bei einer geraden Trasse teilen sich Ein- und Auslauf dieselbe Strecke.
  const platzQ = t.length === 2 ? len1 / 2 : len1
  const platzZ = t.length === 2 ? lenE / 2 : lenE
  const lage = (q: Punkt) => (q.x - a.x) * n1.x + (q.y - a.y) * n1.y
  const reihe = [...kabel].sort((x, y) => lage(x.quelle) - lage(y.quelle))
  const leitRang = Math.max(0, reihe.findIndex((k) => k.id === leitId))
  const rund = (q: Punkt): Punkt => ({ x: Math.round(q.x), y: Math.round(q.y) })
  const wege = new Map<string, Punkt[]>()
  const faecherQuelle = new Map<string, number>()
  const faecherZiel = new Map<string, number>()
  reihe.forEach((k, rang) => {
    const versatz = (rang - leitRang) * abstand
    const weite = STRANG_FAECHER + Math.abs(rang - leitRang) * abstand
    const dQ = Math.max(0, Math.min(weite, platzQ - 1))
    const dZ = Math.max(0, Math.min(weite, platzZ - 1))
    const eQ = rund({ x: a.x + r1.x * dQ + n1.x * versatz, y: a.y + r1.y * dQ + n1.y * versatz })
    const eZ = rund({ x: b.x - rE.x * dZ + nE.x * versatz, y: b.y - rE.y * dZ + nE.y * versatz })
    const mitte = t.length > 2 ? versetzteEcken(t, versatz) : []
    wege.set(
      k.id,
      ohneDoppel([aufLinie(eQ, n1, k.quelle), eQ, ...mitte, eZ, aufLinie(eZ, nE, k.ziel)]),
    )
    faecherQuelle.set(k.id, dQ)
    faecherZiel.set(k.id, dZ)
  })
  return { wege, richtungQuelle: r1, richtungZiel: rE, faecherQuelle, faecherZiel }
}
