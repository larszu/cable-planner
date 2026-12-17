// ───────────────────────────────────────────────────────────────────────────
// Konverter ins Raummodell (#1406): aus `venue-exchange` (multicam-Buehnen,
// Sitzbloecke, Videowaende) und aus dem light-planner (Traversen mit
// Kettenzuegen und Geraeten). VERLUSTFREI (ADR-013): jedes Objekt traegt das
// Original in `quelle.fremd`, der Rueckweg schreibt es unveraendert zurueck.
// Was das Raummodell nicht abbildet (Personen, Waende, Grundrissbild), bleibt
// dort, wo es liegt (`Grundriss.fremd`); hier wird es weder kopiert noch
// verworfen.
//
// Gewichte: nur uebernommen, wenn die Quelle eines nennt — sonst unbekannt,
// nie 0 kg.
// ───────────────────────────────────────────────────────────────────────────
import type {
  VenueExchange,
  VenueExchangeStageObject,
} from '../avplan/floorplan/venueExchange'
import type { VenueSeatingBlock, VenueVideoWall } from '../avplan/floorplan/raum'
import type { RaumGewicht, RaumObjekt } from '../types/raum'
import { SITZ_VORGABEN } from '../avplan/floorplan/raum'

type Venue = VenueExchange['venue']

const uuid = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `raum-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

const gewicht = (kg: number | undefined, art: RaumGewicht['herkunft'] = 'planned'): RaumGewicht | undefined =>
  kg !== undefined && Number.isFinite(kg) && kg > 0 ? { kg, herkunft: art } : undefined

export interface VenueObjekte {
  objekte: RaumObjekt[]
}

/** Buehnenobjekte, Sitzbloecke und Videowaende eines Venues als Raumobjekte. */
export function ausVenueExchange(venue: Venue, raumId?: string, neueId: () => string = uuid): RaumObjekt[] {
  const aus: RaumObjekt[] = []
  for (const s of venue.stageObjects ?? []) {
    aus.push({
      id: neueId(), typ: 'podest', name: s.label ?? s.id, raumId,
      // Die Quelle fuehrt x/y als linke obere Ecke und Masse in Metern.
      lage: { xM: s.x, yM: s.y, zM: 0 },
      masse: { breiteM: s.width, tiefeM: s.height, hoeheM: s.depth ?? s.height2 ?? 0 },
      ...(s.rotation !== undefined ? { drehungDeg: s.rotation } : {}),
      quelle: { art: 'venue-exchange', id: s.id, fremd: { stage: s } },
    })
  }
  for (const b of venue.seatingBlocks ?? []) {
    const reihen = b.rows
    aus.push({
      id: neueId(), typ: 'sitzblock', name: b.label ?? b.id, raumId,
      lage: { xM: b.x, yM: b.y, zM: b.baseHeightM ?? SITZ_VORGABEN.baseHeightM },
      masse: { breiteM: b.width, tiefeM: reihen * (b.rowSpacingM ?? SITZ_VORGABEN.rowSpacingM), hoeheM: 0 },
      ...(b.rotationDeg !== undefined ? { drehungDeg: b.rotationDeg } : {}),
      quelle: { art: 'venue-exchange', id: b.id, fremd: { sitz: b } },
    })
  }
  for (const w of venue.videoWalls ?? []) {
    aus.push({
      id: neueId(), typ: 'videowand', name: w.label ?? w.id, raumId,
      lage: { xM: w.x, yM: w.y, zM: w.bottomM ?? 0 },
      masse: { breiteM: w.widthM, tiefeM: 0, hoeheM: w.heightM },
      ...(w.rotationDeg !== undefined ? { drehungDeg: w.rotationDeg } : {}),
      quelle: { art: 'venue-exchange', id: w.id, fremd: { wand: w } },
    })
  }
  return aus
}

/** Der Rueckweg: die Originale aus `quelle.fremd`, unveraendert. */
export function zuVenueExchange(objekte: readonly RaumObjekt[]): {
  stageObjects: VenueExchangeStageObject[]
  seatingBlocks: VenueSeatingBlock[]
  videoWalls: VenueVideoWall[]
} {
  const r = { stageObjects: [] as VenueExchangeStageObject[], seatingBlocks: [] as VenueSeatingBlock[], videoWalls: [] as VenueVideoWall[] }
  for (const o of objekte) {
    if (o.quelle?.art !== 'venue-exchange') continue
    const f = o.quelle.fremd as { stage?: VenueExchangeStageObject; sitz?: VenueSeatingBlock; wand?: VenueVideoWall } | undefined
    if (f?.stage) r.stageObjects.push(f.stage)
    if (f?.sitz) r.seatingBlocks.push(f.sitz)
    if (f?.wand) r.videoWalls.push(f.wand)
  }
  return r
}

/** Die Form, die der light-planner fuer Traversen schickt (nur, was hier gebraucht wird). */
export interface LichtTruss {
  id: string
  name?: string
  /** Anfang der Achse in m. */
  x: number
  y: number
  /** Hoehe der Unterkante in m; fehlt sie, ist sie nicht angegeben. */
  z?: number
  lengthM: number
  rotationDeg?: number
  /** Querschnitt in m (Breite x Hoehe), falls bekannt. */
  widthM?: number
  heightM?: number
  weightKg?: number
  hoists?: Array<{ id: string; offsetM: number; chainLengthM?: number; weightKg?: number; name?: string }>
  fixtures?: Array<{ id: string; name?: string; offsetM: number; chord?: 'unten' | 'oben' | 'seitlich'; weightKg?: number }>
}

/**
 * Eine light-Traverse samt Zuegen und Geraeten. Kettenzuege und Geraete
 * haengen per `traegerId` an der Traverse; die Verbindung nach OBEN (zum
 * Hausanschlagpunkt) kommt mit Welle 2.
 */
export function ausLichtTruss(t: LichtTruss, raumId?: string, neueId: () => string = uuid): RaumObjekt[] {
  const traegerId = neueId()
  const aus: RaumObjekt[] = [
    {
      id: traegerId, typ: 'traverse', name: t.name ?? t.id, raumId,
      lage: { xM: t.x, yM: t.y, ...(t.z !== undefined ? { zM: t.z } : {}) },
      laengeM: t.lengthM,
      ...(t.rotationDeg !== undefined ? { drehungDeg: t.rotationDeg } : {}),
      ...(t.widthM !== undefined && t.heightM !== undefined ? { masse: { breiteM: t.widthM, tiefeM: t.widthM, hoeheM: t.heightM } } : {}),
      ...(gewicht(t.weightKg) ? { gewicht: gewicht(t.weightKg) } : {}),
      quelle: { art: 'light-planner', id: t.id, fremd: { truss: t } },
    },
  ]
  for (const h of t.hoists ?? []) {
    aus.push({
      id: neueId(), typ: 'kettenzug', name: h.name ?? h.id, raumId, traegerId,
      lage: { xM: t.x, yM: t.y },
      versatz: { entlangM: h.offsetM },
      ...(h.chainLengthM !== undefined ? { kettenlaengeM: h.chainLengthM } : {}),
      ...(gewicht(h.weightKg) ? { gewicht: gewicht(h.weightKg) } : {}),
      quelle: { art: 'light-planner', id: h.id },
    })
  }
  for (const f of t.fixtures ?? []) {
    aus.push({
      id: neueId(), typ: 'geraet', name: f.name ?? f.id, raumId, traegerId,
      lage: { xM: t.x, yM: t.y },
      versatz: { entlangM: f.offsetM, ...(f.chord ? { gurt: f.chord } : {}) },
      ...(gewicht(f.weightKg) ? { gewicht: gewicht(f.weightKg) } : {}),
      quelle: { art: 'light-planner', id: f.id },
    })
  }
  return aus
}

/** Rueckweg zur light-Traverse: das Original aus `quelle.fremd`. */
export const zuLichtTrusses = (objekte: readonly RaumObjekt[]): LichtTruss[] =>
  objekte
    .filter((o) => o.quelle?.art === 'light-planner' && (o.quelle.fremd as { truss?: LichtTruss } | undefined)?.truss)
    .map((o) => (o.quelle!.fremd as { truss: LichtTruss }).truss)
