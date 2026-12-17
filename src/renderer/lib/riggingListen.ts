// ───────────────────────────────────────────────────────────────────────────
// Rigging-Listen fuer den Aufbau (#1366), gerechnet aus `raumSzene`:
//  - Einmessetiketten (Name, Traeger, x/y/Hoehe) fuer den Etikettendrucker,
//  - Zaehlung der Motorkabel nach Laenge und des Anschlagmaterials,
//  - Lasten beim Tauschen einer Traverse mitnehmen,
//  - Bridle als einfache Zeichnung (zwei Anschlagpunkte, Winkel, Laengen).
// REIN, ohne three.js. Fehlt eine Angabe, steht sie als „unbekannt“ da, nie als 0.
// ───────────────────────────────────────────────────────────────────────────
import type { RaumObjekt } from '../types/raum'
import { raumSzene, type RaumSzene } from './raumSzene'
import type { LabelRow } from './labelPrinterCsv'

const m3 = (n: number) => n.toFixed(2)

/** Ein Etikett je Haengepunkt (Kettenzug, Anschlagpunkt): grosse Zeile Name, kleine Zeile Traeger und Lage. */
export function einmessEtiketten(objekte: readonly RaumObjekt[], szene: RaumSzene = raumSzene(objekte)): LabelRow[] {
  const pos = new Map(szene.objekte.map((s) => [s.id, s]))
  const zeilen: LabelRow[] = []
  for (const o of objekte) {
    if (o.typ !== 'kettenzug' && o.typ !== 'anschlusspunkt') continue
    const p = pos.get(o.id)
    if (!p) continue
    zeilen.push({
      label1: o.name,
      label2: `${p.positionName ? `${p.positionName} ` : ''}x ${m3(p.pos.x)} y ${m3(p.pos.y)} h ${m3(p.pos.z)}`,
    })
  }
  return zeilen
}

export interface MotorkabelZeile {
  /** Laenge in m; `undefined` = nicht angegeben. */
  laengeM?: number
  anzahl: number
}

/** Motorkabel nach Laenge; Zuege ohne Angabe stehen als eigene Zeile „unbekannt“. */
export function motorkabelZaehlung(objekte: readonly RaumObjekt[]): MotorkabelZeile[] {
  const je = new Map<number | undefined, number>()
  for (const o of objekte) {
    if (o.typ !== 'kettenzug') continue
    const l = typeof o.motorkabelM === 'number' && o.motorkabelM > 0 ? o.motorkabelM : undefined
    je.set(l, (je.get(l) ?? 0) + 1)
  }
  return [...je.entries()]
    .map(([laengeM, anzahl]) => ({ ...(laengeM !== undefined ? { laengeM } : {}), anzahl }))
    .sort((a, b) => (a.laengeM ?? Infinity) - (b.laengeM ?? Infinity))
}

export interface AnschlagZeile {
  art: 'deadhang' | 'bridle' | 'anschlusspunkt'
  /** WLL in kg; `undefined` = nicht angegeben. */
  wllKg?: number
  anzahl: number
}

/** Anschlagmaterial: Dead Hangs, Bridles und Anschlagpunkte nach Art und WLL. */
export function anschlagZaehlung(objekte: readonly RaumObjekt[]): AnschlagZeile[] {
  const je = new Map<string, AnschlagZeile>()
  for (const o of objekte) {
    if (o.typ !== 'deadhang' && o.typ !== 'bridle' && o.typ !== 'anschlusspunkt') continue
    const wll = typeof o.wllKg === 'number' && o.wllKg > 0 ? o.wllKg : undefined
    const k = `${o.typ}|${wll ?? ''}`
    const z = je.get(k) ?? { art: o.typ, ...(wll !== undefined ? { wllKg: wll } : {}), anzahl: 0 }
    z.anzahl += 1
    je.set(k, z)
  }
  return [...je.values()].sort((a, b) => a.art.localeCompare(b.art) || (a.wllKg ?? Infinity) - (b.wllKg ?? Infinity))
}

/**
 * Alle Lasten einer Traverse an eine andere haengen (Tauschen). Versatz und
 * Gurt bleiben; unveraendert zurueck, wenn die Ziel-Traverse an der Quelle
 * haengt (das gaebe einen Zyklus) oder eine der beiden fehlt.
 */
export function lastenUmhaengen(objekte: readonly RaumObjekt[], vonId: string, nachId: string): RaumObjekt[] {
  const ids = new Set(objekte.map((o) => o.id))
  if (vonId === nachId || !ids.has(vonId) || !ids.has(nachId)) return [...objekte]
  for (let t = objekte.find((o) => o.id === nachId)?.traegerId; t; t = objekte.find((o) => o.id === t)?.traegerId) {
    if (t === vonId) return [...objekte]
  }
  return objekte.map((o) => (o.traegerId === vonId ? { ...o, traegerId: nachId } : o))
}

export interface BridleDaten {
  id: string
  name: string
  /** Anschlagpunkte (2) mit Lage in m (x, y, Hoehe). */
  punkte: Array<{ name: string; x: number; y: number; z: number }>
  /** Lage der Bridle selbst, in m. */
  bridle: { x: number; y: number; z: number }
  /** Laenge je Strang vom Anschlagpunkt zur Bridle, in m. */
  straengeM: number[]
  /** Winkel zwischen den Straengen, in Grad. */
  winkelDeg: number
  /** Neigung je Strang gegen die Waagerechte, in Grad. */
  neigungDeg: number[]
}

const grad = (r: number) => (r * 180) / Math.PI

/** Bridles mit zwei Anschlagpunkten (`anschlagId`, `anschlag2Id`); andere fallen weg, ohne Hinweis zu verlieren. */
export function bridleDaten(objekte: readonly RaumObjekt[], szene: RaumSzene = raumSzene(objekte)): BridleDaten[] {
  const pos = new Map(szene.objekte.map((s) => [s.id, s]))
  const aus: BridleDaten[] = []
  for (const o of objekte) {
    if (o.typ !== 'bridle' || !o.anschlagId || !o.anschlag2Id) continue
    const b = pos.get(o.id)
    const a1 = pos.get(o.anschlagId)
    const a2 = pos.get(o.anschlag2Id)
    if (!b || !a1 || !a2) continue
    const v = [a1, a2].map((a) => ({ dx: a.pos.x - b.pos.x, dy: a.pos.y - b.pos.y, dz: a.pos.z - b.pos.z }))
    const l = v.map((x) => Math.hypot(x.dx, x.dy, x.dz))
    if (l[0]! === 0 || l[1]! === 0) continue
    const cos = (v[0]!.dx * v[1]!.dx + v[0]!.dy * v[1]!.dy + v[0]!.dz * v[1]!.dz) / (l[0]! * l[1]!)
    aus.push({
      id: o.id, name: o.name,
      bridle: { x: b.pos.x, y: b.pos.y, z: b.pos.z },
      punkte: [a1, a2].map((a) => ({ name: a.name, x: a.pos.x, y: a.pos.y, z: a.pos.z })),
      straengeM: l.map((x) => Number(x.toFixed(3))),
      winkelDeg: Number(grad(Math.acos(Math.max(-1, Math.min(1, cos)))).toFixed(1)),
      neigungDeg: v.map((x, i) => Number(grad(Math.asin(Math.max(-1, Math.min(1, Math.abs(x.dz) / l[i]!)))).toFixed(1))),
    })
  }
  return aus
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Einfache Seitenzeichnung (SVG) in der senkrechten Ebene durch die Anschlagpunkte; Laengen und Winkel beschriftet. */
export function bridleSvg(d: BridleDaten): string {
  const [p1, p2] = d.punkte as [BridleDaten['punkte'][number], BridleDaten['punkte'][number]]
  const w = Math.hypot(p2.x - p1.x, p2.y - p1.y)
  const ux = w > 0 ? (p2.x - p1.x) / w : 1
  const uy = w > 0 ? (p2.y - p1.y) / w : 0
  const t = (d.bridle.x - p1.x) * ux + (d.bridle.y - p1.y) * uy
  const zMax = Math.max(p1.z, p2.z, d.bridle.z)
  const zMin = Math.min(p1.z, p2.z, d.bridle.z)
  const sMin = Math.min(0, t)
  const sMax = Math.max(w, t)
  const mass = 300 / Math.max(sMax - sMin, zMax - zMin, 1)
  const X = (s: number) => 50 + (s - sMin) * mass
  const Y = (z: number) => 40 + (zMax - z) * mass
  const text = (inhalt: string, x: number, y: number) =>
    `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" font-size="11" font-family="sans-serif">${esc(inhalt)}</text>`
  const B = { x: X(t), y: Y(d.bridle.z) }
  const A1 = { x: X(0), y: Y(p1.z) }
  const A2 = { x: X(w), y: Y(p2.z) }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(X(sMax) + 60)} ${Math.round(Y(zMin) + 40)}">`,
    `<line x1="${A1.x}" y1="${A1.y}" x2="${B.x}" y2="${B.y}" stroke="#334155" stroke-width="2"/>`,
    `<line x1="${A2.x}" y1="${A2.y}" x2="${B.x}" y2="${B.y}" stroke="#334155" stroke-width="2"/>`,
    `<circle cx="${A1.x}" cy="${A1.y}" r="4"/><circle cx="${A2.x}" cy="${A2.y}" r="4"/><circle cx="${B.x}" cy="${B.y}" r="5" fill="#f59e0b"/>`,
    text(p1.name, A1.x - 10, A1.y - 8),
    text(p2.name, A2.x - 10, A2.y - 8),
    text(`${d.name} ${d.winkelDeg}\u00b0`, B.x - 30, B.y + 20),
    text(`${d.straengeM[0]} m, ${d.neigungDeg[0]}\u00b0`, (A1.x + B.x) / 2 - 40, (A1.y + B.y) / 2),
    text(`${d.straengeM[1]} m, ${d.neigungDeg[1]}\u00b0`, (A2.x + B.x) / 2 + 4, (A2.y + B.y) / 2),
    '</svg>',
  ].join('')
}
