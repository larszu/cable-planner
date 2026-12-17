// ───────────────────────────────────────────────────────────────────────────
// Zoomstufen der einen 3D-Komponente (#1409): Haus -> Etage -> Raum -> Traeger.
// REINE Rechnung ueber `hausSzene` und `raumSzene`; die Komponente zeichnet
// nur, was hier steht (kein three.js, keine eigene Geometrie in der Sicht).
//
// Koordinaten wie `hausSzene`: x nach rechts, y nach OBEN, z in die Tiefe.
// Die `raumSzene` rechnet z nach oben und y in die Tiefe; hier umgesetzt und
// um die Ecke des Raums (`RaumObjekt.raumId`) verschoben.
// ───────────────────────────────────────────────────────────────────────────
import type { HausSzene, HausSzeneRaum } from '../haus/hausSzene'
import type { RaumObjekt, RaumObjektTyp, Rolle } from '../types/raum'
import type { RaumSzene } from './raumSzene'

export type Zoomstufe = 'haus' | 'etage' | 'raum' | 'traeger'
export const ZOOMSTUFEN: readonly Zoomstufe[] = ['haus', 'etage', 'raum', 'traeger']

export interface ZoomAuswahl {
  /** `HausSzeneEtage.id` (`null` = Sammelstelle ohne Etage). */
  etageId?: string | null
  raumId?: string
  traegerId?: string
}

export interface ZoomObjekt {
  id: string
  typ: RaumObjektTyp
  name: string
  rolle: Rolle
  /** Mitte des Quaders, im Haus (y oben). */
  mitte: [number, number, number]
  /** Breite (x), Hoehe (y), Tiefe (z) in m. */
  groesse: [number, number, number]
  /** Drehung um die Hochachse in Grad. */
  drehungDeg: number
  raumId?: string
  equipmentId?: string
  /** Regieplatz: Namensschild und Rolle fuer die Beschriftung am Tisch. */
  schild?: string
}

export interface ZoomFokus {
  mitte: [number, number, number]
  /** Kameraabstand in m. */
  abstand: number
}

export interface ZoomSicht {
  stufe: Zoomstufe
  raeume: HausSzeneRaum[]
  objekte: ZoomObjekt[]
  fokus: ZoomFokus
}

const MIN_ABSTAND_M = 3

/** Maße je Typ, wenn das Objekt keine nennt (Breite, Hoehe, Tiefe). */
export const standardGroesse = (o: RaumObjekt): [number, number, number] => {
  const m = o.masse
  if (m) return [m.breiteM, m.hoeheM, m.tiefeM]
  switch (o.typ) {
    case 'traverse': return [o.laengeM ?? 2, 0.3, 0.3]
    case 'kettenzug': return [0.25, 0.4, 0.25]
    case 'deadhang': case 'bridle': return [0.15, 0.4, 0.15]
    case 'anschlusspunkt': return [0.2, 0.2, 0.2]
    case 'podest': case 'sitzblock': return [2, 0.4, 2]
    case 'tisch': return [1.6, 0.75, 0.8]
    case 'rack': return [0.6, 2, 0.8]
    case 'videowand': return [3, 2, 0.2]
    default: return [0.4, 0.4, 0.4]
  }
}

/** Alle Objekte in Hausmetern; Objekte ohne bekannten Raum stehen an der Raumecke 0/0/0. */
export function zoomObjekte(raum: RaumSzene, objekte: readonly RaumObjekt[], haus: HausSzene): ZoomObjekt[] {
  const roh = new Map(objekte.map((o) => [o.id, o]))
  const raeume = new Map(haus.raeume.map((r) => [r.id, r]))
  return raum.objekte.map((s) => {
    const o = roh.get(s.id)
    const r = o?.raumId ? raeume.get(o.raumId) : undefined
    const g = o ? standardGroesse(o) : ([0.4, 0.4, 0.4] as [number, number, number])
    const ox = r?.x ?? 0
    const oy = r?.y ?? 0
    const oz = r?.z ?? 0
    return {
      id: s.id, typ: s.typ, name: s.name, rolle: s.rolle,
      mitte: [ox + s.pos.x, oy + s.pos.z + g[1] / 2, oz + s.pos.y],
      groesse: g,
      drehungDeg: o?.drehungDeg ?? 0,
      ...(o?.raumId ? { raumId: o.raumId } : {}),
      ...(o?.equipmentId ? { equipmentId: o.equipmentId } : {}),
      ...(o?.platz ? { schild: [o.platz.namensschild, o.platz.rolle].filter(Boolean).join(' · ') || o.name } : {}),
    }
  })
}

const fokusAus = (punkte: Array<[number, number, number]>): ZoomFokus => {
  if (punkte.length === 0) return { mitte: [0, 0, 0], abstand: 20 }
  const mn = [0, 1, 2].map((i) => Math.min(...punkte.map((p) => p[i]!)))
  const mx = [0, 1, 2].map((i) => Math.max(...punkte.map((p) => p[i]!)))
  const ausdehnung = Math.max(mx[0]! - mn[0]!, mx[1]! - mn[1]!, mx[2]! - mn[2]!)
  return {
    mitte: [(mn[0]! + mx[0]!) / 2, (mn[1]! + mx[1]!) / 2, (mn[2]! + mx[2]!) / 2],
    abstand: Math.max(MIN_ABSTAND_M, ausdehnung * 1.6),
  }
}

const eckenVon = (r: HausSzeneRaum): Array<[number, number, number]> => [
  [r.x, r.y, r.z], [r.x + r.breite, r.y + r.hoehe, r.z + r.tiefe],
]
const eckenObjekt = (o: ZoomObjekt): Array<[number, number, number]> => {
  const h = Math.max(...o.groesse) / 2
  return [[o.mitte[0] - h, o.mitte[1] - h, o.mitte[2] - h], [o.mitte[0] + h, o.mitte[1] + h, o.mitte[2] + h]]
}

/** Das Objekt und alles, was (mittelbar) an ihm haengt. */
const mitAnhang = (id: string, objekte: readonly RaumObjekt[]): Set<string> => {
  const aus = new Set<string>([id])
  let neu = true
  while (neu) {
    neu = false
    for (const o of objekte) {
      if (o.traegerId && aus.has(o.traegerId) && !aus.has(o.id)) { aus.add(o.id); neu = true }
    }
  }
  return aus
}

/**
 * Was eine Zoomstufe zeigt und wohin die Kamera blickt. Fehlt die Auswahl
 * der Stufe, faellt sie auf die naechst groebere zurueck (nie leer, nie Fehler).
 */
export function zoomSicht(
  haus: HausSzene, raum: RaumSzene, objekte: readonly RaumObjekt[], stufe: Zoomstufe, auswahl: ZoomAuswahl = {},
): ZoomSicht {
  const alle = zoomObjekte(raum, objekte, haus)
  const gewaehlterRaum = auswahl.raumId ? haus.raeume.find((r) => r.id === auswahl.raumId) : undefined
  const etageId = auswahl.etageId !== undefined ? auswahl.etageId : gewaehlterRaum?.etageId
  const etageRaeume = etageId !== undefined ? haus.raeume.filter((r) => r.etageId === etageId) : []
  const traeger = auswahl.traegerId ? alle.find((o) => o.id === auswahl.traegerId) : undefined

  if (stufe === 'traeger' && traeger) {
    const ids = mitAnhang(traeger.id, objekte)
    const dabei = alle.filter((o) => ids.has(o.id))
    return {
      stufe, raeume: gewaehlterRaum ? [gewaehlterRaum] : haus.raeume.filter((r) => r.id === traeger.raumId),
      objekte: alle.filter((o) => !traeger.raumId || o.raumId === traeger.raumId || !o.raumId),
      fokus: fokusAus(dabei.flatMap(eckenObjekt)),
    }
  }
  if ((stufe === 'raum' || stufe === 'traeger') && gewaehlterRaum) {
    return {
      stufe: 'raum', raeume: [gewaehlterRaum], objekte: alle.filter((o) => o.raumId === gewaehlterRaum.id),
      fokus: fokusAus(eckenVon(gewaehlterRaum)),
    }
  }
  if (stufe !== 'haus' && etageRaeume.length > 0) {
    const ids = new Set(etageRaeume.map((r) => r.id))
    return {
      stufe: 'etage', raeume: etageRaeume, objekte: alle.filter((o) => o.raumId && ids.has(o.raumId)),
      fokus: fokusAus(etageRaeume.flatMap(eckenVon)),
    }
  }
  const u = haus.umriss
  return {
    stufe: 'haus', raeume: haus.raeume, objekte: alle,
    fokus: u
      ? fokusAus([[u.minX, u.minY, u.minZ], [u.maxX, u.maxY, u.maxZ]])
      : fokusAus(alle.flatMap(eckenObjekt)),
  }
}
