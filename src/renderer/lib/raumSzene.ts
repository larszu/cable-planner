// ───────────────────────────────────────────────────────────────────────────
// Die Szene des Raummodells (Epic #1404, #1406): Objekte in Metern, mit
// abgeleiteter Position, Rolle, Position-Name, Unit Number und
// Gewichtssumme. REIN und ohne three.js, nach dem Muster von
// `gebaeudeSzene.ts` — Sichten rechnen nie selbst Geometrie.
//
// ABGELEITET, NIE EINGEGEBEN: absolute Lage (Traeger + Versatz), Z-Hoehe,
// Kettenlaenge, Position-Name (= Name des Traegers) und Unit Number
// (Reihenfolge entlang der Achse bzw. nach HE).
//
// GEWICHT. Ein fehlendes Gewicht ist „unbekannt" und nie 0 kg: die Summe
// traegt dann `mindestens: true`, und die Sicht schreibt „mindestens x kg".
//
// FEHLER. Verweise ins Leere, Zyklen und doppelte Ids bringen die Rechnung
// nicht zum Absturz; sie landen als Hinweis in `probleme`, das Objekt steht
// dann ohne Traeger da (so wie es gespeichert ist; es wird nichts geheilt).
// ───────────────────────────────────────────────────────────────────────────
import type { Gurt, RaumObjekt, RaumObjektTyp, Rolle } from '../types/raum'
import { rolleVon } from '../types/raum'

/** Eine Hoeheneinheit im 19-Zoll-Rack, in m. */
export const HE_M = 0.04445

export interface RaumPunkt {
  x: number
  y: number
  z: number
}

export interface SzeneObjekt {
  id: string
  typ: RaumObjektTyp
  name: string
  rolle: Rolle
  /** Bezugspunkt (Unterkante, Mitte der Flaeche/Achse) in m, absolut im Raum. */
  pos: RaumPunkt
  /** Tiefe im Traegerbaum: 0 = haengt an nichts. */
  ebene: number
  traegerId?: string
  /** Name des Traegers, die „Haengeposition". */
  positionName?: string
  /** Laufende Nummer unter den Geschwistern desselben Traegers, ab 1. */
  einheitNr?: number
  /** Kettenlaenge in m: angegeben, sonst bis zum Traeger abgeleitet. */
  kettenlaengeM?: number
  kettenlaengeAbgeleitet?: boolean
  /** Eigengewicht in kg; `undefined` = unbekannt. */
  eigenKg?: number
}

export interface Gewichtssumme {
  kg: number
  /** Mindestens einmal unbekannt: die Summe ist eine Untergrenze. */
  mindestens: boolean
  /** Anzahl der Objekte ohne bekanntes Gewicht in der Summe. */
  unbekannt: number
}

export interface RaumSzene {
  objekte: SzeneObjekt[]
  /** Summe je Objekt: es selbst und alles, was (mittelbar) an ihm haengt. */
  summen: Map<string, Gewichtssumme>
  probleme: Array<{ id: string; art: 'traeger-fehlt' | 'zyklus' | 'doppelte-id' }>
}

const rad = (deg: number | undefined) => ((deg ?? 0) * Math.PI) / 180

/** Gurt -> senkrechter Versatz zur Achsmitte, aus der Bauhoehe des Traegers. */
const gurtZ = (gurt: Gurt | undefined, traeger: RaumObjekt): number => {
  const h = traeger.masse?.hoeheM ?? 0
  if (gurt === 'unten') return -h / 2
  if (gurt === 'oben') return h / 2
  return 0
}

/** Lage eines Kindes relativ zum Traeger, im Raumkoordinatensystem. */
const kindPos = (kind: RaumObjekt, traeger: RaumObjekt, tp: RaumPunkt): RaumPunkt => {
  const v = kind.versatz
  const a = rad(traeger.drehungDeg)
  const rel = v?.hoeheRelM ?? 0
  switch (traeger.typ) {
    case 'traverse': {
      // Achse: von der Lage des Traegers aus in Richtung der Drehung (0° = +x).
      const s = v?.entlangM ?? 0
      const seit = v?.gurt === 'seitlich' ? (traeger.masse?.breiteM ?? 0) / 2 : 0
      return {
        x: tp.x + Math.cos(a) * s - Math.sin(a) * seit,
        y: tp.y + Math.sin(a) * s + Math.cos(a) * seit,
        z: tp.z + gurtZ(v?.gurt, traeger) + rel,
      }
    }
    case 'rack':
      return { x: tp.x, y: tp.y, z: tp.z + ((v?.he ?? 1) - 1) * HE_M + rel }
    case 'podest':
    case 'tisch':
    case 'sitzblock':
    case 'videowand': {
      const x = v?.xM ?? 0
      const y = v?.yM ?? 0
      return {
        x: tp.x + Math.cos(a) * x - Math.sin(a) * y,
        y: tp.y + Math.sin(a) * x + Math.cos(a) * y,
        z: tp.z + (traeger.masse?.hoeheM ?? 0) + rel,
      }
    }
    default:
      return { x: tp.x, y: tp.y, z: tp.z + rel }
  }
}

export function raumSzene(objekte: readonly RaumObjekt[]): RaumSzene {
  const probleme: RaumSzene['probleme'] = []
  const nachId = new Map<string, RaumObjekt>()
  for (const o of objekte) {
    if (nachId.has(o.id)) probleme.push({ id: o.id, art: 'doppelte-id' })
    else nachId.set(o.id, o)
  }
  const liste = [...nachId.values()]

  // Traeger aufloesen; fehlende Verweise und Zyklen kappen.
  const traegerVon = new Map<string, string | undefined>()
  for (const o of liste) {
    if (o.traegerId && !nachId.has(o.traegerId)) {
      probleme.push({ id: o.id, art: 'traeger-fehlt' })
      traegerVon.set(o.id, undefined)
    } else traegerVon.set(o.id, o.traegerId)
  }
  for (const o of liste) {
    const besucht = new Set<string>([o.id])
    let t = traegerVon.get(o.id)
    while (t) {
      if (besucht.has(t)) {
        probleme.push({ id: o.id, art: 'zyklus' })
        traegerVon.set(o.id, undefined)
        break
      }
      besucht.add(t)
      t = traegerVon.get(t)
    }
  }

  const kinder = new Map<string, RaumObjekt[]>()
  for (const o of liste) {
    const t = traegerVon.get(o.id)
    if (t) kinder.set(t, [...(kinder.get(t) ?? []), o])
  }
  const effektiv = liste.map((o) => (traegerVon.get(o.id) === o.traegerId ? o : { ...o, traegerId: undefined }))
  const eff = new Map(effektiv.map((o) => [o.id, o]))

  // Positionen von der Wurzel her.
  const szene = new Map<string, SzeneObjekt>()
  const setze = (o: RaumObjekt, tp: RaumPunkt | undefined, ebene: number, nr: number | undefined) => {
    const traeger = o.traegerId ? eff.get(o.traegerId) : undefined
    const basis: RaumPunkt = { x: o.lage.xM, y: o.lage.yM, z: o.lage.zM ?? 0 }
    const pos = traeger && tp ? kindPos(o, traeger, tp) : basis
    const eigenKg = o.gewicht?.kg !== undefined && Number.isFinite(o.gewicht.kg) && o.gewicht.kg > 0 ? o.gewicht.kg : undefined
    const s: SzeneObjekt = {
      id: o.id, typ: o.typ, name: o.name, rolle: rolleVon(o, effektiv), pos, ebene,
      ...(traeger ? { traegerId: traeger.id, positionName: traeger.name } : {}),
      ...(nr !== undefined ? { einheitNr: nr } : {}),
      ...(eigenKg !== undefined ? { eigenKg } : {}),
    }
    if (o.typ === 'kettenzug' || o.typ === 'bridle' || o.typ === 'deadhang') {
      if (o.kettenlaengeM !== undefined) s.kettenlaengeM = o.kettenlaengeM
      else if (traeger && o.lage.zM !== undefined) {
        // Von der Anschlagshoehe (Lage) bis zum Traeger.
        s.kettenlaengeM = Math.max(0, o.lage.zM - pos.z)
        s.kettenlaengeAbgeleitet = true
      }
    }
    szene.set(o.id, s)
    const ks = [...(kinder.get(o.id) ?? [])].filter((k) => eff.get(k.id)?.traegerId === o.id)
    ks.sort((a, b) => (a.versatz?.entlangM ?? a.versatz?.he ?? 0) - (b.versatz?.entlangM ?? b.versatz?.he ?? 0))
    ks.forEach((k, i) => setze(eff.get(k.id)!, pos, ebene + 1, i + 1))
  }
  for (const o of effektiv) if (!o.traegerId) setze(o, undefined, 0, undefined)

  // Summen von den Blaettern her.
  const summen = new Map<string, Gewichtssumme>()
  const summe = (id: string): Gewichtssumme => {
    const bekannt = summen.get(id)
    if (bekannt) return bekannt
    const s = szene.get(id)!
    let kg = s.eigenKg ?? 0
    let unbekannt = s.eigenKg === undefined ? 1 : 0
    for (const k of kinder.get(id) ?? []) {
      if (eff.get(k.id)?.traegerId !== id) continue
      const ks = summe(k.id)
      kg += ks.kg
      unbekannt += ks.unbekannt
    }
    const r = { kg: Number(kg.toFixed(3)), mindestens: unbekannt > 0, unbekannt }
    summen.set(id, r)
    return r
  }
  for (const id of szene.keys()) summe(id)

  return { objekte: [...szene.values()], summen, probleme }
}
