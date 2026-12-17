// Einrasten als Beziehung und Masse tippbar (#1409). Einrasten legt KEINE
// Position fest, sondern die eine Beziehung `traegerId` + Versatz; die Lage
// folgt danach aus dem Traeger (raumSzene). Reine Aenderungen an der Liste;
// ein Vorschlag ist nie Pflicht, Loesen behaelt die Lage im Raum.
import type { RaumMasse, RaumObjekt, RaumObjektTyp, RaumVersatz } from '../types/raum'
import { raumSzene, HE_M } from './raumSzene'
import { standardGroesse } from './zoomSicht'

/** Wie weit neben dem Traeger noch eingerastet wird, in m. */
export const EINRAST_ABSTAND_M = 0.6

const KANN_TRAGEN: readonly RaumObjektTyp[] = ['traverse', 'podest', 'tisch', 'sitzblock', 'videowand', 'rack']
/** Diese Typen haengen an Ketten/Anschlagpunkten oder tragen selbst nach oben und rasten nicht ein. */
const RASTET_NICHT: readonly RaumObjektTyp[] = ['traverse', 'kettenzug', 'deadhang', 'bridle', 'anschlusspunkt']

export interface EinrastVorschlag {
  traegerId: string
  traegerName: string
  versatz: RaumVersatz
  /** Waagerechter Abstand zum Traeger in m. */
  abstandM: number
}

const rad = (d: number | undefined) => ((d ?? 0) * Math.PI) / 180

/** Alle Objekte, die (mittelbar) an `id` haengen. */
function anhang(id: string, objekte: readonly RaumObjekt[]): Set<string> {
  const aus = new Set<string>([id])
  for (let neu = true; neu;) {
    neu = false
    for (const o of objekte) if (o.traegerId && aus.has(o.traegerId) && !aus.has(o.id)) { aus.add(o.id); neu = true }
  }
  return aus
}

/** Naechster passender Traeger in Reichweite, oder `undefined`. */
export function einrastVorschlag(objekte: readonly RaumObjekt[], id: string, maxM = EINRAST_ABSTAND_M): EinrastVorschlag | undefined {
  const o = objekte.find((x) => x.id === id)
  if (!o || RASTET_NICHT.includes(o.typ)) return undefined
  const szene = raumSzene(objekte)
  const pos = new Map(szene.objekte.map((s) => [s.id, s.pos]))
  const p = pos.get(id)
  if (!p) return undefined
  const ausgeschlossen = anhang(id, objekte)
  let best: EinrastVorschlag | undefined
  for (const t of objekte) {
    if (!KANN_TRAGEN.includes(t.typ) || ausgeschlossen.has(t.id)) continue
    if (o.raumId && t.raumId && o.raumId !== t.raumId) continue
    const tp = pos.get(t.id)
    if (!tp) continue
    const a = rad(t.drehungDeg)
    const dx = p.x - tp.x
    const dy = p.y - tp.y
    // Lage im Koordinatensystem des Traegers (u entlang, v quer)
    const u = dx * Math.cos(a) + dy * Math.sin(a)
    const v = -dx * Math.sin(a) + dy * Math.cos(a)
    let abstand: number
    let versatz: RaumVersatz
    if (t.typ === 'traverse') {
      const L = t.laengeM ?? 0
      if (L <= 0) continue
      const s = Math.min(L, Math.max(0, u))
      abstand = Math.hypot(u - s, v)
      versatz = { entlangM: Number(s.toFixed(3)), gurt: 'unten' }
    } else if (t.typ === 'rack') {
      abstand = Math.hypot(u, v)
      const he = Math.max(1, Math.round((p.z - tp.z) / HE_M) + 1)
      versatz = { he }
    } else {
      const b = t.masse?.breiteM ?? 1
      const d = t.masse?.tiefeM ?? 1
      const su = Math.min(b, Math.max(0, u))
      const sv = Math.min(d, Math.max(0, v))
      abstand = Math.hypot(u - su, v - sv)
      versatz = { xM: Number(su.toFixed(3)), yM: Number(sv.toFixed(3)) }
    }
    if (abstand <= maxM && (!best || abstand < best.abstandM)) {
      best = { traegerId: t.id, traegerName: t.name, versatz, abstandM: Number(abstand.toFixed(3)) }
    }
  }
  return best
}

/** Objekt an den Traeger haengen/stellen (die eine Beziehung); Lage und Rest bleiben. */
export function einrasten(objekte: readonly RaumObjekt[], id: string, v: Pick<EinrastVorschlag, 'traegerId' | 'versatz'>): RaumObjekt[] {
  const traeger = objekte.find((x) => x.id === v.traegerId)
  if (!traeger || anhang(id, objekte).has(v.traegerId)) return [...objekte]
  return objekte.map((o) => (o.id === id
    ? { ...o, traegerId: v.traegerId, versatz: v.versatz, ...(traeger.raumId && !o.raumId ? { raumId: traeger.raumId } : {}) }
    : o))
}

/** Beziehung loesen; die Lage im Raum bleibt, wo das Objekt jetzt steht. */
export function ausrasten(objekte: readonly RaumObjekt[], id: string): RaumObjekt[] {
  const s = raumSzene(objekte).objekte.find((x) => x.id === id)
  return objekte.map((o) => {
    if (o.id !== id || !o.traegerId) return o
    const { traegerId: _t, versatz: _v, ...rest } = o
    void _t; void _v
    return { ...rest, lage: s ? { xM: s.pos.x, yM: s.pos.y, zM: s.pos.z } : o.lage }
  })
}

/**
 * Ein Mass tippen. Fehlende Seiten kommen aus dem Standard des Typs (so wie
 * die Sicht das Objekt zeichnet); ungueltige Werte aendern nichts.
 */
export function masseAendern(objekte: readonly RaumObjekt[], id: string, neu: Partial<RaumMasse>): RaumObjekt[] {
  return objekte.map((o) => {
    if (o.id !== id) return o
    const [b, h, t] = standardGroesse(o)
    const basis: RaumMasse = o.masse ?? { breiteM: b, hoeheM: h, tiefeM: t }
    const gut = (n: number | undefined, alt: number) => (n !== undefined && Number.isFinite(n) && n > 0 ? Number(n.toFixed(3)) : alt)
    return { ...o, masse: { breiteM: gut(neu.breiteM, basis.breiteM), tiefeM: gut(neu.tiefeM, basis.tiefeM), hoeheM: gut(neu.hoeheM, basis.hoeheM) } }
  })
}

/** Masse zurueck auf den Standard des Typs (Feld entfernen). */
export function masseZuruecksetzen(objekte: readonly RaumObjekt[], id: string): RaumObjekt[] {
  return objekte.map((o) => {
    if (o.id !== id || !o.masse) return o
    const { masse: _m, ...rest } = o
    void _m
    return rest
  })
}
