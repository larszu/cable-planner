// Raummodell Welle 4 (#1409): Regieplaetze, Strom-Summen, Inventar je Quelle
// und der leise Planreife-Wert je Raum. Reine Rechnung ueber `RaumObjekt`,
// Geraete und Kabel; Rack, Podest und Tisch sind Traeger ueber `raumSzene`.
// Alles Optionale bleibt optional: fehlende Angaben heissen „unbekannt“ oder
// „mindestens“, nie 0, und sperren nichts.
import type { RaumObjekt } from '../types/raum'
import type { EquipmentItem } from '../types/equipment'
import type { Cable } from '../types/cable'

export interface Regieplatz {
  id: string
  name: string
  rolle?: string
  namensschild?: string
  /** Geraete des Platzes (Objekte am Tisch mit `equipmentId`). */
  equipmentIds: string[]
  /** Kabel, die an einem dieser Geraete haengen. */
  cableIds: string[]
}

/** Ein Regieplatz ist ein Tisch mit `platz`. Klick -> Geraete und Kabel; Sprung in den Canvas ueber `equipmentIds[0]`. */
export function regieplaetze(objekte: readonly RaumObjekt[], cables: readonly Cable[] = []): Regieplatz[] {
  return objekte.filter((o) => o.typ === 'tisch' && o.platz).map((t) => {
    const equipmentIds = [t, ...objekte.filter((x) => x.traegerId === t.id)]
      .map((x) => x.equipmentId).filter((x): x is string => !!x)
    const set = new Set(equipmentIds)
    return {
      id: t.id, name: t.name,
      ...(t.platz?.rolle ? { rolle: t.platz.rolle } : {}),
      ...(t.platz?.namensschild ? { namensschild: t.platz.namensschild } : {}),
      equipmentIds,
      cableIds: cables.filter((c) => set.has(c.fromEquipmentId) || set.has(c.toEquipmentId)).map((c) => c.id),
    }
  })
}

export type PhaseSchluessel = 'L1' | 'L2' | 'L3' | 'ohne'

export interface StromSumme {
  /** Quelle (Verteiler/Einspeisung) oder `undefined` = ohne Quelle. */
  quelleId?: string
  quelleName?: string
  /** Watt je Phase; `ohne` = Geraete ohne feste Phase. */
  phasen: Record<PhaseSchluessel, number>
  gesamtW: number
  /** Geraete ohne Leistungsangabe: die Summe ist dann „mindestens“. */
  ohneLeistung: number
}

const leer = (): Record<PhaseSchluessel, number> => ({ L1: 0, L2: 0, L3: 0, ohne: 0 })

/** Summe je Quelle und Phase aus den Raumobjekten mit Geraet. Kabel-/Querschnittspruefung bleibt offen. */
export function stromSummen(objekte: readonly RaumObjekt[], equipment: readonly EquipmentItem[]): StromSumme[] {
  const eq = new Map(equipment.map((e) => [e.id, e]))
  const je = new Map<string, StromSumme>()
  for (const o of objekte) {
    const e = o.equipmentId ? eq.get(o.equipmentId) : undefined
    if (!e) continue
    const key = o.stromQuelleId ?? ''
    let s = je.get(key)
    if (!s) {
      s = { phasen: leer(), gesamtW: 0, ohneLeistung: 0, ...(key ? { quelleId: key } : {}), ...(key && eq.get(key) ? { quelleName: eq.get(key)!.name } : {}) }
      je.set(key, s)
    }
    const w = e.powerConsumptionWatts
    if (!(typeof w === 'number' && w > 0)) { s.ohneLeistung += 1; continue }
    s.phasen[e.powerPhase ? (`L${e.powerPhase}` as PhaseSchluessel) : 'ohne'] += w
    s.gesamtW += w
  }
  return [...je.values()]
}

/**
 * Phasenausgleich als VORSCHLAG (Diff, nie still): Geraete ohne feste Phase
 * werden grosse zuerst auf die jeweils schwaechste Phase gelegt.
 */
export function phasenVorschlag(
  objekte: readonly RaumObjekt[], equipment: readonly EquipmentItem[], quelleId?: string,
): Array<{ equipmentId: string; phase: 1 | 2 | 3 }> {
  const eq = new Map(equipment.map((e) => [e.id, e]))
  const dieser = objekte.filter((o) => (o.stromQuelleId ?? undefined) === quelleId && o.equipmentId && eq.has(o.equipmentId))
  const last = { 1: 0, 2: 0, 3: 0 }
  const offen: Array<{ id: string; w: number }> = []
  for (const o of dieser) {
    const e = eq.get(o.equipmentId!)!
    const w = e.powerConsumptionWatts ?? 0
    if (e.powerPhase) last[e.powerPhase] += w
    else if (w > 0) offen.push({ id: e.id, w })
  }
  const aus: Array<{ equipmentId: string; phase: 1 | 2 | 3 }> = []
  for (const g of offen.sort((a, b) => b.w - a.w)) {
    const p = ([1, 2, 3] as const).reduce((m, x) => (last[x] < last[m] ? x : m), 1 as 1 | 2 | 3)
    last[p] += g.w
    aus.push({ equipmentId: g.id, phase: p })
  }
  return aus
}

export interface InventarZeile {
  quelle: string
  artikelId: string
  menge: number
  /** Zubehoer-Teile, die zu diesem Artikel gehoeren (Unterteil am Artikel). */
  zubehoer: number
}

/** Inventar-Abgleich je Quelle (Lager, Vermieter, Venue); ohne Angabe „unbekannt“. */
export function inventarJeQuelle(objekte: readonly RaumObjekt[]): InventarZeile[] {
  const byId = new Map(objekte.map((o) => [o.id, o]))
  const zeilen = new Map<string, InventarZeile>()
  const zeile = (quelle: string, artikelId: string) => {
    const k = `${quelle}\u0000${artikelId}`
    if (!zeilen.has(k)) zeilen.set(k, { quelle, artikelId, menge: 0, zubehoer: 0 })
    return zeilen.get(k)!
  }
  for (const o of objekte) {
    if (!o.artikelId) continue
    const hauptId = o.zubehoerVon ? byId.get(o.zubehoerVon) : undefined
    if (hauptId?.artikelId) { zeile(hauptId.inventarQuelle ?? 'unbekannt', hauptId.artikelId).zubehoer += 1; continue }
    zeile(o.inventarQuelle ?? 'unbekannt', o.artikelId).menge += 1
  }
  return [...zeilen.values()].sort((a, b) => a.quelle.localeCompare(b.quelle) || a.artikelId.localeCompare(b.artikelId))
}

export interface Planreife {
  raumId: string
  /** 0..1: Anteil der Objekte mit bekanntem Gewicht; leise Zahl fuer einen Ring, kein Punktestand. */
  anteil: number
  objekte: number
}

/** Planreife-Ring je Raum: Anteil der Lasten mit Gewicht. Raeume ohne Objekte erscheinen nicht. */
export function planreife(objekte: readonly RaumObjekt[]): Planreife[] {
  const je = new Map<string, RaumObjekt[]>()
  for (const o of objekte) if (o.raumId) je.set(o.raumId, [...(je.get(o.raumId) ?? []), o])
  return [...je.entries()].map(([raumId, l]) => ({
    raumId, objekte: l.length, anteil: l.filter((o) => (o.gewicht?.kg ?? 0) > 0).length / l.length,
  }))
}

// ── Arbeitsplaetze anlegen und pflegen (#1373) ──────────────────────────────
// Reine Aenderungen an der Objektliste; die Sicht schreibt das Ergebnis zurueck.
// Nichts ist Pflicht: ein Platz kann ohne Rolle, Namensschild und Geraet stehen.

const neueId = (): string => globalThis.crypto.randomUUID()

/** Abstand der Tische in einer Reihe, in m. */
const PLATZ_ABSTAND_M = 2

/** Neuer Regieplatz: ein Tisch mit `platz`, in die naechste freie Stelle der Reihe gesetzt. */
export function regieplatzAnlegen(
  objekte: readonly RaumObjekt[],
  opt: { rolle?: string; name?: string; raumId?: string; id?: string } = {},
): RaumObjekt {
  const n = objekte.filter((o) => o.typ === 'tisch' && o.platz).length
  const name = opt.name ?? opt.rolle ?? `Platz ${n + 1}`
  return {
    id: opt.id ?? neueId(), typ: 'tisch', name,
    lage: { xM: n * PLATZ_ABSTAND_M, yM: 0, zM: 0 },
    masse: { breiteM: 1.6, tiefeM: 0.8, hoeheM: 0.75 },
    ...(opt.raumId ? { raumId: opt.raumId } : {}),
    platz: { ...(opt.rolle ? { rolle: opt.rolle } : {}) },
  }
}

/** Rolle, Namensschild und Name aendern; leere Texte entfernen das Feld. */
export function platzAendern(
  objekte: readonly RaumObjekt[], id: string, neu: { name?: string; rolle?: string; namensschild?: string },
): RaumObjekt[] {
  return objekte.map((o) => {
    if (o.id !== id || !o.platz) return o
    const rolle = neu.rolle !== undefined ? neu.rolle.trim() : o.platz.rolle
    const schild = neu.namensschild !== undefined ? neu.namensschild.trim() : o.platz.namensschild
    return {
      ...o,
      name: neu.name !== undefined && neu.name.trim() ? neu.name.trim() : o.name,
      platz: { ...(rolle ? { rolle } : {}), ...(schild ? { namensschild: schild } : {}) },
    }
  })
}

/** Ein Geraet des Signal-Canvas an den Platz stellen; ein Geraet steht hoechstens an einem Platz. */
export function geraetZuordnen(
  objekte: readonly RaumObjekt[], platzId: string, equipmentId: string, name: string, id?: string,
): RaumObjekt[] {
  const platz = objekte.find((o) => o.id === platzId && o.typ === 'tisch')
  if (!platz || objekte.some((o) => o.equipmentId === equipmentId)) return [...objekte]
  const schon = objekte.filter((o) => o.traegerId === platzId).length
  const breite = platz.masse?.breiteM ?? 1.6
  return [...objekte, {
    id: id ?? neueId(), typ: 'geraet', name, lage: { xM: 0, yM: 0, zM: 0 },
    traegerId: platzId, equipmentId,
    versatz: { xM: Math.min(0.2 + schon * 0.4, Math.max(0, breite - 0.2)), yM: 0.2 },
    ...(platz.raumId ? { raumId: platz.raumId } : {}),
  }]
}

/** Geraet vom Platz nehmen (das Geraet im Canvas bleibt unberuehrt). */
export const geraetLoesen = (objekte: readonly RaumObjekt[], equipmentId: string): RaumObjekt[] =>
  objekte.filter((o) => !(o.equipmentId === equipmentId && o.typ === 'geraet'))

/** Platz samt allem, was an ihm haengt, entfernen. */
export function platzEntfernen(objekte: readonly RaumObjekt[], id: string): RaumObjekt[] {
  const weg = new Set<string>([id])
  for (let neu = true; neu;) {
    neu = false
    for (const o of objekte) if (o.traegerId && weg.has(o.traegerId) && !weg.has(o.id)) { weg.add(o.id); neu = true }
  }
  return objekte.filter((o) => !weg.has(o.id))
}
