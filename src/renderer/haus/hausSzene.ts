// ───────────────────────────────────────────────────────────────────────────
// Das Haus als Szene (#1374, facility#25): Etagen, Raeume, Verteiler und
// Hausstrecken in Metern, ohne three.js.
//
// KEINE ZWEITE 3D-RECHNUNG. Die Etagenhoehen kommen aus `etagenHoehen`, die
// Raumhoehe aus `raumHoehe` und die Typen aus `lib/gebaeudeSzene.ts` — dieselbe
// Rechnung wie fuer die Show-Orte. Hier wird nur das Gebaeude in deren
// Eingabe uebersetzt und mit Lagen versehen. Gezeichnet wird in einer Sicht
// hinter der Lazy-Grenze; wer hier three.js importiert, hat die Grenze
// durchbrochen (tests/threeBundleGrenze.test.ts).
//
// WAS NICHT GERATEN WIRD. Hat ein Raum keine Lage, wird er schematisch
// eingereiht und traegt `lageAngenommen`; eine Etage ohne Hoehe wird gestapelt
// und traegt `hoeheAngenommen`. Die Sicht sagt es, statt es wie gemessen
// aussehen zu lassen.
// ───────────────────────────────────────────────────────────────────────────
import { etagenHoehen, raumHoehe, STANDARD_GESCHOSSHOEHE_M, type Punkt3D, type SzeneEtage } from '../lib/gebaeudeSzene'
import type { Gebaeude, Raum, VerteilerStatus } from './modell'

/** Kantenlaenge eines Raums ohne Lage, in m: nur zum Einreihen. */
const SCHEMA_BREITE_M = 6
const SCHEMA_TIEFE_M = 5
const SCHEMA_ABSTAND_M = 1.5

export interface HausSzeneEtage extends SzeneEtage {
  /** `Etage.id`; `null` fuer die Sammelstelle der Raeume ohne Etage. */
  id: string | null
  /** Geschosshoehe bis zur naechsten Etage (oder die Standardhoehe), in m. */
  geschossM: number
}

export interface HausSzeneRaum {
  id: string
  name: string
  hausbezeichner: string
  etageId: string | null
  /** Ecke links vorne am Boden, in m. */
  x: number
  y: number
  z: number
  breite: number
  tiefe: number
  hoehe: number
  /** true: die Lage ist schematisch eingereiht, nicht angegeben. */
  lageAngenommen: boolean
  /** true: der Raum hat keine Etage und steht auf der Sammelstelle. */
  etageFehlt: boolean
}

export interface HausSzeneVerteiler {
  id: string
  kennung: string
  raumId: string
  status: VerteilerStatus | undefined
  nennstromA: number | undefined
  pos: Punkt3D
  /** true: die Lage im Raum ist angegeben; sonst steht er in der Raummitte. */
  lageAngegeben: boolean
}

export interface HausSzeneStrecke {
  id: string
  bezeichnung: string
  vonRaumId: string
  nachRaumId: string
  von: Punkt3D
  nach: Punkt3D
  adern: number
  /** Die Enden liegen auf verschiedenen Etagen. */
  etagenwechsel: boolean
}

export interface HausSzene {
  etagen: HausSzeneEtage[]
  raeume: HausSzeneRaum[]
  verteiler: HausSzeneVerteiler[]
  strecken: HausSzeneStrecke[]
  /** Umriss aller Raeume in m (fuer Kamera und Rahmen); null ohne Raeume. */
  umriss: { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number } | null
}

export interface HausSzeneOptionen {
  /** Geschosshoehe fuer Etagen ohne Hoehe, in m. */
  geschosshoeheM?: number
}

const mitte = (r: HausSzeneRaum, h: number): Punkt3D => ({ x: r.x + r.breite / 2, y: r.y + h, z: r.z + r.tiefe / 2 })

export function hausSzene(g: Gebaeude, opt: HausSzeneOptionen = {}): HausSzene {
  const geschossM = opt.geschosshoeheM ?? STANDARD_GESCHOSSHOEHE_M
  const hoehen = etagenHoehen(
    g.etagen.map((e) => ({ name: e.name, ...(e.hoeheM !== undefined ? { elevationM: e.hoeheM } : {}) })),
    geschossM,
  )
  const etagen: HausSzeneEtage[] = g.etagen.map((e, i) => ({ ...hoehen[i]!, id: e.id, geschossM }))
  const etageY = new Map<string | null, number>(etagen.map((e) => [e.id, e.y]))

  const ohneEtage = g.raeume.some((r) => !r.etageId || !etageY.has(r.etageId))
  if (ohneEtage) {
    // Sammelstelle: unter allen Etagen, damit sie nichts verdeckt und als
    // „nicht angegeben" lesbar bleibt.
    const unten = etagen.length > 0 ? Math.min(...etagen.map((e) => e.y)) - geschossM : 0
    etagen.push({ id: null, name: '', y: unten, hoeheAngenommen: true, geschossM })
    etageY.set(null, unten)
  }

  // Schematisches Einreihen je Etage, in Listenreihenfolge.
  const cursor = new Map<string | null, number>()
  const raeume: HausSzeneRaum[] = g.raeume.map((r: Raum) => {
    const eid = r.etageId && etageY.has(r.etageId) ? r.etageId : null
    const y = etageY.get(eid)!
    const l = r.lage
    const etageFehlt = eid === null
    if (l) {
      return {
        id: r.id, name: r.name, hausbezeichner: r.hausbezeichner, etageId: eid,
        x: l.xM, y, z: l.yM, breite: l.breiteM, tiefe: l.tiefeM,
        hoehe: raumHoehe(geschossM), lageAngenommen: false, etageFehlt,
      }
    }
    const x = cursor.get(eid) ?? 0
    cursor.set(eid, x + SCHEMA_BREITE_M + SCHEMA_ABSTAND_M)
    return {
      id: r.id, name: r.name, hausbezeichner: r.hausbezeichner, etageId: eid,
      x, y, z: 0, breite: SCHEMA_BREITE_M, tiefe: SCHEMA_TIEFE_M,
      hoehe: raumHoehe(geschossM), lageAngenommen: true, etageFehlt,
    }
  })
  const raum = new Map(raeume.map((r) => [r.id, r]))

  const verteiler: HausSzeneVerteiler[] = []
  for (const v of g.verteilungen) {
    const r = raum.get(v.raumId)
    if (!r) continue
    const lageAngegeben = !!v.lage && Number.isFinite(v.lage.xM) && Number.isFinite(v.lage.yM)
    const pos = lageAngegeben
      ? { x: r.x + v.lage!.xM, y: r.y + 1, z: r.z + v.lage!.yM }
      : mitte(r, 1)
    verteiler.push({ id: v.id, kennung: v.bezeichnung, raumId: v.raumId, status: v.status, nennstromA: v.nennstromA, pos, lageAngegeben })
  }

  const strecken: HausSzeneStrecke[] = []
  for (const s of g.strecken) {
    const a = raum.get(s.vonRaumId)
    const b = raum.get(s.nachRaumId)
    if (!a || !b) continue
    strecken.push({
      id: s.id, bezeichnung: s.bezeichnung, vonRaumId: a.id, nachRaumId: b.id,
      von: mitte(a, a.hoehe), nach: mitte(b, b.hoehe),
      adern: s.adern?.length ?? 0, etagenwechsel: a.y !== b.y,
    })
  }

  const umriss =
    raeume.length === 0
      ? null
      : {
          minX: Math.min(...raeume.map((r) => r.x)),
          maxX: Math.max(...raeume.map((r) => r.x + r.breite)),
          minZ: Math.min(...raeume.map((r) => r.z)),
          maxZ: Math.max(...raeume.map((r) => r.z + r.tiefe)),
          minY: Math.min(...raeume.map((r) => r.y)),
          maxY: Math.max(...raeume.map((r) => r.y + r.hoehe)),
        }

  return { etagen, raeume, verteiler, strecken, umriss }
}
