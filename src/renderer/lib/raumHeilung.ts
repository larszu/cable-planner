// Heilung beim Laden (#1406): `Project.raumObjekte` kommt aus einer Datei und
// darf nichts abstuerzen lassen. Geheilt wird nur, was sonst falsch gelesen
// wuerde; es wird nichts aufgefuellt.
//  - kein Objekt ohne Id/Typ/Lage -> faellt weg;
//  - doppelte Ids -> das erste gilt;
//  - Traeger, den es nicht gibt, oder Zyklus -> Beziehung entfaellt;
//  - Gewicht <= 0 oder keine Zahl -> unbekannt (nie 0 kg).
import { RAUM_OBJEKT_TYPEN, type RaumObjekt } from '../types/raum'

const zahl = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function raumObjekteHeilen(roh: unknown): RaumObjekt[] {
  if (!Array.isArray(roh)) return []
  const gesehen = new Set<string>()
  const objekte: RaumObjekt[] = []
  for (const r of roh as Array<Partial<RaumObjekt> | null>) {
    if (!r || typeof r !== 'object') continue
    if (typeof r.id !== 'string' || !r.id || gesehen.has(r.id)) continue
    if (!RAUM_OBJEKT_TYPEN.includes(r.typ as never)) continue
    if (!r.lage || !zahl(r.lage.xM) || !zahl(r.lage.yM)) continue
    gesehen.add(r.id)
    let o = r as RaumObjekt
    if (o.name === undefined || typeof o.name !== 'string') o = { ...o, name: '' }
    if (o.gewicht && !(zahl(o.gewicht.kg) && o.gewicht.kg > 0)) {
      const { kg: _weg, ...rest } = o.gewicht
      o = { ...o, gewicht: { ...rest, herkunft: o.gewicht.herkunft ?? 'unknown' } }
    }
    objekte.push(o)
  }
  const ids = new Set(objekte.map((o) => o.id))
  const traeger = new Map<string, string | undefined>(objekte.map((o) => [o.id, o.traegerId && ids.has(o.traegerId) ? o.traegerId : undefined]))
  for (const o of objekte) {
    const besucht = new Set([o.id])
    for (let t = traeger.get(o.id); t; t = traeger.get(t)) {
      if (besucht.has(t)) {
        traeger.set(o.id, undefined)
        break
      }
      besucht.add(t)
    }
  }
  return objekte.map((o) => {
    if (traeger.get(o.id) === o.traegerId) return o
    const { traegerId: _t, versatz: _v, ...rest } = o
    return rest
  })
}
