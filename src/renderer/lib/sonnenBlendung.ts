// ───────────────────────────────────────────────────────────────────────────
// #1359 — wann faellt Sonne auf eine LED-Wand, einen Bildschirm oder in eine
// Kamera?
//
// Kein Raytracing und keine Lichtsimulation: die eine AV-Frage ist, ob die
// Sonne zu einer Uhrzeit durch ein Fenster DIREKT auf das Geraet scheint.
// Dafuer reicht ein Strahl vom Geraet zur Sonne und die Frage, ob er durch
// eine Fensterwand seines Raums geht.
//
// ─── WAS DER PLAN DAFUER WEISS ─────────────────────────────────────────────
//
// - Ort: die aufgeloeste Adresse des Raums (`LocationFrame.geo`, #952).
// - Norden: `project.nordDeg`, im Uhrzeigersinn von Plan-oben — dieselbe
//   Konvention wie `avplan/scene3d/sonne.ts` und der light-planner.
// - Fenster: je Raum die Waende mit Fenstern (`LocationFrame.fenster`), solange
//   die IFC-Huelle (#1357) keine echten Fensterflaechen liefert. Ein
//   Fensterband von Bruestung bis Sturz ueber die ganze Wand ist eine
//   Annahme, keine Messung — sie zeigt eher zu viel Sonne als zu wenig.
//
// ─── WAS ES NICHT WEISS ────────────────────────────────────────────────────
//
// Nachbargebaeude, Baeume, Jalousien, Vordaecher. Ein Treffer heisst „hier
// kann Sonne hinkommen", kein Treffer heisst „durch die Fenster dieses Raums
// nicht".
//
// Sonnenstand: suncalc (BSD-2-Clause, V. Agafonkin), dieselbe Bibliothek wie
// die Szene der Suite. Genauigkeit gegen NOAA-Referenzwerte: tests/sonnenBlendung.test.ts.
// ───────────────────────────────────────────────────────────────────────────
import SunCalc from 'suncalc'
import type { FensterSeite, LocationFrame } from '../types/location'

const GRAD = Math.PI / 180

/** Angenommenes Fensterband: Bruestung und Sturz ueber dem Boden, in m. */
export const BRUESTUNG_M = 0.9
export const STURZ_M = 2.4

export interface Sonne {
  /** Kompass: 0 = Nord, 90 = Ost. */
  azimutDeg: number
  /** Ueber dem Horizont positiv. */
  elevationDeg: number
  /** Waagrechte Richtung ZUR Sonne auf dem Canvas (y nach unten), Einheitsvektor. */
  plan: { x: number; y: number }
}

export function sonneAmOrt(datum: Date, lat: number, lon: number, nordDeg = 0): Sonne {
  const p = SunCalc.getPosition(datum, lat, lon)
  // suncalc zaehlt den Azimut von Sueden nach Westen.
  const azimutDeg = (((p.azimuth / GRAD + 180) % 360) + 360) % 360
  const b = (nordDeg + azimutDeg) * GRAD
  return { azimutDeg, elevationDeg: p.altitude / GRAD, plan: { x: Math.sin(b), y: -Math.cos(b) } }
}

export type ZielArt = 'bildschirm' | 'kamera'

export interface SonnenZiel {
  id: string
  name: string
  art: ZielArt
  /** Mitte des Geraets auf dem Canvas, px. */
  x: number
  y: number
  /** Hoehe ueber dem Boden, m. */
  hoeheM: number
  raum: LocationFrame
  /** Nur Kamera: Blickrichtung (MultiCam: 0 = nach rechts, atan2 auf dem Canvas). */
  panGrad?: number
  /** Nur Kamera: halber horizontaler Bildwinkel. */
  halbwinkelDeg?: number
}

export interface Treffer {
  fenster: FensterSeite
  /** Kamera mit bekannter Blickrichtung: steht die Sonne im Bild? */
  imBild?: boolean
}

const NORMALE: Record<FensterSeite, { x: number; y: number }> = {
  oben: { x: 0, y: -1 },
  rechts: { x: 1, y: 0 },
  unten: { x: 0, y: 1 },
  links: { x: -1, y: 0 },
}

/**
 * Scheint die Sonne durch ein Fenster seines Raums direkt auf das Ziel?
 * `null`, wenn nicht. Bei einer Kamera mit Blickrichtung zaehlt nur, was im
 * Bild steht (plus 5 Grad fuer Streulicht am Rand) — Sonne im Ruecken stoert
 * nicht.
 */
export function sonneTrifft(z: SonnenZiel, s: Sonne, metersPer100px: number): Treffer | null {
  if (s.elevationDeg <= 0) return null
  const r = z.raum
  const m = metersPer100px / 100
  const steig = Math.tan(s.elevationDeg * GRAD)
  for (const seite of r.fenster ?? []) {
    const n = NORMALE[seite]
    const zu = s.plan.x * n.x + s.plan.y * n.y
    if (zu <= 1e-6) continue
    // Abstand in px vom Ziel bis zur Wand, entlang der Sonnenrichtung.
    const wand =
      seite === 'oben' ? r.y : seite === 'unten' ? r.y + r.height : seite === 'links' ? r.x : r.x + r.width
    const t = seite === 'oben' || seite === 'unten' ? (wand - z.y) / s.plan.y : (wand - z.x) / s.plan.x
    if (t < 0) continue
    const quer = seite === 'oben' || seite === 'unten' ? z.x + t * s.plan.x : z.y + t * s.plan.y
    const [a, b] = seite === 'oben' || seite === 'unten' ? [r.x, r.x + r.width] : [r.y, r.y + r.height]
    if (quer < a || quer > b) continue
    const hoehe = z.hoeheM + t * m * steig
    if (hoehe < BRUESTUNG_M || hoehe > STURZ_M) continue
    if (z.art === 'kamera' && z.panGrad !== undefined) {
      const blick = { x: Math.cos(z.panGrad * GRAD), y: Math.sin(z.panGrad * GRAD) }
      const winkel = Math.acos(Math.max(-1, Math.min(1, blick.x * s.plan.x + blick.y * s.plan.y))) / GRAD
      const imBild = winkel <= (z.halbwinkelDeg ?? 30) + 5
      if (!imBild) continue
      return { fenster: seite, imBild }
    }
    return { fenster: seite }
  }
  return null
}

export interface SonnenFenster {
  zielId: string
  von: Date
  bis: Date
  fenster: FensterSeite
}

/**
 * Alle Zeitraeume eines Tages, in denen die Sonne ein Ziel trifft, im Takt
 * von `schrittMin`. `tag` ist irgendein Zeitpunkt des Tages; gerechnet wird
 * von lokaler Mitternacht bis Mitternacht (Zeitzone des Rechners).
 */
export function sonnenFensterAmTag(
  tag: Date,
  ort: { lat: number; lon: number },
  nordDeg: number,
  ziele: readonly SonnenZiel[],
  metersPer100px: number,
  schrittMin = 5,
): SonnenFenster[] {
  const start = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate())
  const ende = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() + 1)
  const offen = new Map<string, SonnenFenster>()
  const out: SonnenFenster[] = []
  for (let t = start.getTime(); t <= ende.getTime(); t += schrittMin * 60_000) {
    const jetzt = new Date(t)
    const s = sonneAmOrt(jetzt, ort.lat, ort.lon, nordDeg)
    for (const z of ziele) {
      const tr = t < ende.getTime() ? sonneTrifft(z, s, metersPer100px) : null
      const lauf = offen.get(z.id)
      if (tr && lauf) lauf.bis = jetzt
      else if (tr) offen.set(z.id, { zielId: z.id, von: jetzt, bis: jetzt, fenster: tr.fenster })
      else if (lauf) {
        out.push(lauf)
        offen.delete(z.id)
      }
    }
  }
  return out
}

// ─── Aus dem Projekt ───────────────────────────────────────────────────────

interface Geraet {
  id: string
  name: string
  category: string
  x: number
  y: number
  width?: number
  height?: number
  optik?: { hoeheM?: number; panGrad?: number; bildwinkelGrad?: number }
}

/** Bildschirmhoehe (Mitte) ueber dem Boden, wenn nichts anderes bekannt ist. */
const BILDSCHIRM_HOEHE_M = 1.5
/** Kamerahoehe (Stativ, Augenhoehe), wenn der Kameraplan keine nennt. */
const KAMERA_HOEHE_M = 1.6

/** Was Sonne nicht abbekommen soll: Monitore, Displays, LED-Waende, Leinwaende. */
export const istBildschirm = (e: Pick<Geraet, 'category' | 'name'>): boolean =>
  e.category === 'Monitors' || /monitor|display|led.?(wall|wand)|leinwand|screen/i.test(`${e.category} ${e.name}`)

export const istKamera = (e: Pick<Geraet, 'category' | 'optik'>): boolean => e.category === 'Cameras' || !!e.optik

/**
 * Bildschirme und Kameras in Raeumen mit Fenstern. Ein Geraet ausserhalb
 * jedes Raums oder in einem Raum ohne Fenster kann keine Sonne abbekommen —
 * nicht, weil es dunkel waere, sondern weil der Plan keine Oeffnung kennt.
 */
export function sonnenZiele(projekt: { equipment: readonly Geraet[]; locations?: readonly LocationFrame[] }): SonnenZiel[] {
  const raeume = (projekt.locations ?? []).filter((l) => !l.steigschacht)
  const out: SonnenZiel[] = []
  for (const e of projekt.equipment) {
    const art: ZielArt | undefined = istKamera(e) ? 'kamera' : istBildschirm(e) ? 'bildschirm' : undefined
    if (!art) continue
    const x = e.x + (e.width ?? 0) / 2
    const y = e.y + (e.height ?? 0) / 2
    const raum = raeume.find((l) => x >= l.x && x <= l.x + l.width && y >= l.y && y <= l.y + l.height)
    if (!raum?.fenster?.length) continue
    out.push({
      id: e.id,
      name: e.name,
      art,
      x,
      y,
      hoeheM: art === 'kamera' ? (e.optik?.hoeheM ?? KAMERA_HOEHE_M) : BILDSCHIRM_HOEHE_M,
      raum,
      ...(art === 'kamera' && e.optik?.panGrad !== undefined ? { panGrad: e.optik.panGrad } : {}),
      ...(art === 'kamera' && e.optik?.bildwinkelGrad ? { halbwinkelDeg: e.optik.bildwinkelGrad / 2 } : {}),
    })
  }
  return out
}

/**
 * Wo das Gebaeude steht: die Koordinaten der ersten aufgeloesten Adresse,
 * bevorzugt eines Raums mit Fenstern. Ein paar Kilometer machen beim
 * Sonnenstand nichts aus — ein Ort je Projekt genuegt.
 */
export function sonnenOrt(locations: readonly LocationFrame[] | undefined): { lat: number; lon: number } | undefined {
  const mitGeo = (locations ?? []).filter(
    (l) => l.geo && Number.isFinite(l.geo.lat) && Number.isFinite(l.geo.lon) && l.address?.trim() === l.geo.for.trim(),
  )
  const l = mitGeo.find((x) => x.fenster?.length) ?? mitGeo[0]
  return l?.geo ? { lat: l.geo.lat, lon: l.geo.lon } : undefined
}
