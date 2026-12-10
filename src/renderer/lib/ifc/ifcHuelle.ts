// #1357 — die Huelle eines IFC-Modells: Waende, Boeden, Decken, Fenster und
// Tueren als wenige grosse Dreiecksnetze je Etage, fuer das Gebaeude 3D.
//
// Wie `ifcGebaeude.ts` kennt diese Datei web-ifc nur als Parameter: im
// Browser laeuft sie im Worker (`ifcHuelleWorker.ts`), im Test mit dem
// Node-Build. Sie haelt nichts fest, was die Planung nicht braucht — keine
// Normalen (das Material schattiert flach aus der Ableitung), keine Farben
// des Modells, keine Eigenschaften.
//
// ZUSAMMENGEFASST. Ein Architektenmodell hat zehntausende Bauteile; je
// Bauteil ein Mesh hiesse zehntausende Draw-Calls und kein fluessiges Drehen.
// Alles einer Art auf einer Etage wird deshalb ein Netz. Ein Fenster oder
// eine Tuer wird immer zum Kasten (Rahmen, Sprossen und Griffe sind tausende
// Dreiecke, die in einer halbtransparenten Huelle niemand sieht), jedes
// andere Bauteil, sobald es fuer sich zu fein ist oder die Gesamtgrenze
// erreicht ist. Wie viele das waren, steht in `vereinfacht`.
//
// KOORDINATEN. web-ifc liefert Meter, Y oben, z = -IFC-Y. Georeferenzierte
// Modelle liegen Kilometer vom Ursprung; in Float32 waeren das Zentimeter-
// Spruenge. Gespeichert wird deshalb relativ zu `ursprung` (Float64).

import { etagenBenennen, meterJeEinheit, type IfcApiTeil, type IfcEtage, type IfcKnoten } from './ifcGebaeude'

export type HuellenArt = 'wand' | 'boden' | 'decke' | 'fenster' | 'tuer'

export interface HuellenTeil {
  /** Etagenname wie beim Raumimport; `null` in einem Modell ohne Geschosse. */
  etage: string | null
  art: HuellenArt
  /** xyz je Ecke in m, relativ zu `IfcHuelle.ursprung`. */
  positionen: Float32Array
  indizes: Uint32Array
}

/** Ein Fenster als senkrechte Flaeche — fuer den Sonnenstand (#1359). */
export interface HuellenFenster {
  etage: string | null
  name?: string
  /** Mitte in x/z, relativ zum Ursprung. */
  x: number
  z: number
  /** Richtung der Fensterbreite in x/z (Einheitsvektor) und die halbe Breite in m. */
  ux: number
  uz: number
  halbeBreite: number
  /** Unter- und Oberkante, relativ zum Ursprung. */
  yUnten: number
  yOben: number
}

export interface HuellenEtage extends IfcEtage {
  /** Fussbodenhoehe in Weltkoordinaten (relativ zum Ursprung), aus der Platzierung. */
  y: number
}

export interface IfcHuelle {
  ursprung: { x: number; y: number; z: number }
  etagen: HuellenEtage[]
  teile: HuellenTeil[]
  fenster: HuellenFenster[]
  /** Ausdehnung der Huelle, relativ zum Ursprung. */
  min: { x: number; y: number; z: number }
  max: { x: number; y: number; z: number }
  dreiecke: number
  /** Bauteile, die als Kasten statt mit ihrer Form drin sind. */
  vereinfacht: number
}

export interface IfcHuellenTypen {
  IFCPROJECT: number
  IFCWALL: number
  IFCWALLSTANDARDCASE: number
  IFCCURTAINWALL: number
  IFCSLAB: number
  IFCROOF: number
  IFCWINDOW: number
  IFCDOOR: number
}

/** Ab so vielen Dreiecken wird ein einzelnes Bauteil zum Kasten. */
export const BAUTEIL_MAX_DREIECKE = 5000
/** Ab hier wird jedes weitere Bauteil zum Kasten (~3 Mio. Dreiecke laufen auf einer Buero-GPU fluessig). */
export const GESAMT_MAX_DREIECKE = 3_000_000

/** Wachsender Puffer — ein Array je Etage und Art statt einer Liste kleiner Arrays. */
class Netz {
  pos = new Float32Array(3 * 1024)
  idx = new Uint32Array(3 * 1024)
  n = 0
  m = 0
  ecke(x: number, y: number, z: number) {
    if (this.n + 3 > this.pos.length) {
      const neu = new Float32Array(this.pos.length * 2)
      neu.set(this.pos)
      this.pos = neu
    }
    this.pos[this.n++] = x
    this.pos[this.n++] = y
    this.pos[this.n++] = z
  }
  dreieck(a: number, b: number, c: number) {
    if (this.m + 3 > this.idx.length) {
      const neu = new Uint32Array(this.idx.length * 2)
      neu.set(this.idx)
      this.idx = neu
    }
    this.idx[this.m++] = a
    this.idx[this.m++] = b
    this.idx[this.m++] = c
  }
  get ecken() {
    return this.n / 3
  }
}

export interface Kasten {
  /** Mitte in x/z. */
  x: number
  z: number
  /** Laengsachse in x/z (Einheitsvektor), halbe Laenge und halbe Dicke. */
  ux: number
  uz: number
  halbU: number
  halbV: number
  yMin: number
  yMax: number
}

/**
 * Der kleinste senkrechte Kasten um eine Punktwolke, gedreht um die
 * Hochachse: die Laengsachse aus der Hauptachse der Grundriss-Punkte. Eine
 * schraeg im Plan stehende Wand bleibt so schraeg, statt zu einem
 * achsparallelen Klotz aufzugehen. `u` ist die laengere Seite.
 */
export function orientierterKasten(p: ArrayLike<number>): Kasten {
  const n = p.length / 3
  let mx = 0, mz = 0, yMin = Infinity, yMax = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    mx += p[i]
    mz += p[i + 2]
    if (p[i + 1] < yMin) yMin = p[i + 1]
    if (p[i + 1] > yMax) yMax = p[i + 1]
  }
  mx /= n
  mz /= n
  let cxx = 0, czz = 0, cxz = 0
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i] - mx
    const dz = p[i + 2] - mz
    cxx += dx * dx
    czz += dz * dz
    cxz += dx * dz
  }
  const w = 0.5 * Math.atan2(2 * cxz, cxx - czz)
  let ux = Math.cos(w), uz = Math.sin(w)
  const ausdehnung = (ax: number, az: number) => {
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < p.length; i += 3) {
      const t = (p[i] - mx) * ax + (p[i + 2] - mz) * az
      if (t < lo) lo = t
      if (t > hi) hi = t
    }
    return [lo, hi] as const
  }
  let [u0, u1] = ausdehnung(ux, uz)
  let [v0, v1] = ausdehnung(-uz, ux)
  if (v1 - v0 > u1 - u0) {
    ;[ux, uz] = [-uz, ux]
    ;[u0, u1, v0, v1] = [v0, v1, -u1, -u0]
  }
  const cu = (u0 + u1) / 2
  const cv = (v0 + v1) / 2
  return {
    x: mx + ux * cu - uz * cv,
    z: mz + uz * cu + ux * cv,
    ux,
    uz,
    halbU: (u1 - u0) / 2,
    halbV: (v1 - v0) / 2,
    yMin,
    yMax,
  }
}

const KASTEN_FLAECHEN = [
  [0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6],
  [0, 4, 5], [0, 5, 1], [1, 5, 6], [1, 6, 2],
  [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0],
]

function kastenInsNetz(k: Kasten, netz: Netz, o: { x: number; y: number; z: number }) {
  const basis = netz.ecken
  const vx = -k.uz, vz = k.ux
  for (const y of [k.yMin, k.yMax]) {
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      netz.ecke(
        k.x + k.ux * k.halbU * su + vx * k.halbV * sv - o.x,
        y - o.y,
        k.z + k.uz * k.halbU * su + vz * k.halbV * sv - o.z,
      )
    }
  }
  for (const [a, b, c] of KASTEN_FLAECHEN) netz.dreieck(basis + a, basis + b, basis + c)
}

const text = (v: unknown): string | undefined => {
  const s = (v as { value?: unknown } | null | undefined)?.value
  return typeof s === 'string' && s.trim() ? s.trim() : undefined
}

/**
 * Hoehe einer Platzierung in m: die z-Anteile der Kette aufsummiert. Gekippte
 * Achsen kommen in Gebaeuden praktisch nicht vor; um die Hochachse gedrehte
 * aendern die Hoehe nicht. Gebraucht wird sie, weil `Elevation` relativ zum
 * Gebaeude zaehlt, die Geometrie aber absolut liegt (Gelaende auf 52 m NN).
 */
function platzierungsHoehe(api: IfcApiTeil, id: number, ref: number | undefined, meter: number): number | undefined {
  let z = 0
  let gefunden = false
  for (let tiefe = 0; ref && tiefe < 32; tiefe++) {
    const pl = api.GetLine(id, ref)
    const rel = pl?.RelativePlacement?.value ? api.GetLine(id, pl.RelativePlacement.value) : null
    const loc = rel?.Location?.value ? api.GetLine(id, rel.Location.value) : null
    const c = loc?.Coordinates
    if (Array.isArray(c) && c.length >= 3 && typeof c[2]?.value === 'number') {
      z += c[2].value
      gefunden = true
    }
    ref = pl?.PlacementRelTo?.value
  }
  return gefunden ? z * meter : undefined
}

/** Zu jedem Bauteil das Geschoss ueber ihm im Raumbaum (Aggregation und Enthaltensein). */
function geschossVon(wurzel: IfcKnoten) {
  const storeys: number[] = []
  const von = new Map<number, number>()
  const gehe = (k: IfcKnoten, etage: number | undefined) => {
    let hier = etage
    if (k.type.toUpperCase() === 'IFCBUILDINGSTOREY') {
      storeys.push(k.expressID)
      hier = k.expressID
    } else if (hier !== undefined && !von.has(k.expressID)) von.set(k.expressID, hier)
    for (const c of k.children) gehe(c, hier)
  }
  gehe(wurzel, undefined)
  return { storeys, von }
}

export async function leseIfcHuelle(api: IfcApiTeil, typen: IfcHuellenTypen, daten: Uint8Array): Promise<IfcHuelle> {
  // Kreise mit 8 statt 12 Segmenten: runde Stuetzen und Boegen bleiben
  // erkennbar, und ein Modell voller Rohre wird nicht doppelt so schwer.
  const id = api.OpenModel(daten, { CIRCLE_SEGMENTS: 8 })
  if (id < 0) throw new Error('open')
  try {
    const meter = meterJeEinheit(api, id, typen)
    const { storeys, von } = geschossVon(await api.properties.getSpatialStructure(id))
    const { etagen: benannt, etagenNamen } = etagenBenennen(api, id, storeys, meter)
    const weltY = new Map<number, number>()
    storeys.forEach((sid, i) => {
      const h = platzierungsHoehe(api, id, api.GetLine(id, sid)?.ObjectPlacement?.value, meter)
      weltY.set(sid, h ?? benannt[i].elevationM ?? 0)
    })
    const nachHoehe = [...storeys].sort((a, b) => weltY.get(a)! - weltY.get(b)!)

    let ursprung: { x: number; y: number; z: number } | null = null
    const netze = new Map<string, { etage: string | null; art: HuellenArt; netz: Netz }>()
    const netzFuer = (etage: string | null, art: HuellenArt) => {
      const key = `${art}\u0000${etage ?? ''}`
      let e = netze.get(key)
      if (!e) netze.set(key, (e = { etage, art, netz: new Netz() }))
      return e.netz
    }
    const fenster: HuellenFenster[] = []
    let dreiecke = 0
    let vereinfacht = 0

    /** Ohne Platz im Raumbaum (Dach am Grundstueck): das Geschoss darunter. */
    const geschossNachHoehe = (y: number): number | undefined => {
      let best: number | undefined = nachHoehe[0]
      for (const sid of nachHoehe) if (weltY.get(sid)! <= y + 0.3) best = sid
      return best
    }

    const gruppe = (ids: number[], art: (sid: number | undefined, yMitte: number) => HuellenArt, alsKasten: boolean) => {
      api.StreamAllMeshesWithTypes(id, ids, (mesh) => {
        // Erst die Welt-Ecken des ganzen Bauteils, dann entscheiden, ob Form oder Kasten.
        const pos: number[] = []
        const idx: number[] = []
        for (let i = 0; i < mesh.geometries.size(); i++) {
          const pg = mesh.geometries.get(i)
          const geo = api.GetGeometry(id, pg.geometryExpressID)
          const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize())
          const ix = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize())
          const m: number[] = pg.flatTransformation
          const basis = pos.length / 3
          for (let k = 0; k + 2 < v.length; k += 6) {
            pos.push(
              m[0] * v[k] + m[4] * v[k + 1] + m[8] * v[k + 2] + m[12],
              m[1] * v[k] + m[5] * v[k + 1] + m[9] * v[k + 2] + m[13],
              m[2] * v[k] + m[6] * v[k + 1] + m[10] * v[k + 2] + m[14],
            )
          }
          for (let k = 0; k < ix.length; k++) idx.push(basis + ix[k])
          geo.delete?.()
        }
        if (pos.length === 0) return
        ursprung ??= { x: Math.round(pos[0]), y: Math.round(pos[1]), z: Math.round(pos[2]) }
        const o = ursprung
        const kasten = orientierterKasten(pos)
        const sid = von.get(mesh.expressID) ?? geschossNachHoehe(kasten.yMin)
        const etage = sid !== undefined ? (etagenNamen.get(sid) ?? null) : null
        const a = art(sid, (kasten.yMin + kasten.yMax) / 2)
        const netz = netzFuer(etage, a)
        const tri = idx.length / 3
        if (a === 'fenster') {
          const zeile = api.GetLine(id, mesh.expressID)
          fenster.push({
            etage,
            ...(text(zeile?.Name) ? { name: text(zeile?.Name) } : {}),
            x: kasten.x - o.x,
            z: kasten.z - o.z,
            ux: kasten.ux,
            uz: kasten.uz,
            halbeBreite: kasten.halbU,
            yUnten: kasten.yMin - o.y,
            yOben: kasten.yMax - o.y,
          })
        }
        if (alsKasten || tri > BAUTEIL_MAX_DREIECKE || dreiecke + tri > GESAMT_MAX_DREIECKE) {
          kastenInsNetz(kasten, netz, o)
          dreiecke += 12
          if (tri > 12) vereinfacht++
          return
        }
        const basis = netz.ecken
        for (let k = 0; k < pos.length; k += 3) netz.ecke(pos[k] - o.x, pos[k + 1] - o.y, pos[k + 2] - o.z)
        for (let k = 0; k < idx.length; k += 3) netz.dreieck(basis + idx[k], basis + idx[k + 1], basis + idx[k + 2])
        dreiecke += tri
      })
    }

    // Leichtes zuerst: werden Waende und Decken an der Gesamtgrenze zu
    // Kaesten, sind Fenster und Tueren schon da.
    gruppe([typen.IFCWINDOW, typen.IFCCURTAINWALL], () => 'fenster', true)
    gruppe([typen.IFCDOOR], () => 'tuer', true)
    gruppe([typen.IFCWALL, typen.IFCWALLSTANDARDCASE], () => 'wand', false)
    // Eine Platte, deren Mitte deutlich ueber dem Fussboden ihres Geschosses
    // liegt, ist dessen Decke; die Bodenplatte liegt am oder unter dem Fussboden.
    gruppe([typen.IFCSLAB], (sid, yMitte) => (sid !== undefined && yMitte > weltY.get(sid)! + 1 ? 'decke' : 'boden'), false)
    gruppe([typen.IFCROOF], () => 'decke', false)

    const o = ursprung ?? { x: 0, y: 0, z: 0 }
    const teile: HuellenTeil[] = []
    const min = { x: Infinity, y: Infinity, z: Infinity }
    const max = { x: -Infinity, y: -Infinity, z: -Infinity }
    for (const { etage, art, netz } of netze.values()) {
      if (netz.m === 0) continue
      const positionen = netz.pos.slice(0, netz.n)
      for (let k = 0; k < positionen.length; k += 3) {
        min.x = Math.min(min.x, positionen[k]); max.x = Math.max(max.x, positionen[k])
        min.y = Math.min(min.y, positionen[k + 1]); max.y = Math.max(max.y, positionen[k + 1])
        min.z = Math.min(min.z, positionen[k + 2]); max.z = Math.max(max.z, positionen[k + 2])
      }
      teile.push({ etage, art, positionen, indizes: netz.idx.slice(0, netz.m) })
    }
    if (teile.length === 0) {
      min.x = min.y = min.z = max.x = max.y = max.z = 0
    }
    return {
      ursprung: o,
      etagen: storeys.map((sid, i) => ({ ...benannt[i], y: weltY.get(sid)! - o.y })),
      teile,
      fenster,
      min,
      max,
      dreiecke,
      vereinfacht,
    }
  } finally {
    api.CloseModel(id)
  }
}
