// #1354 — Redundanz ist wertlos, wenn beide Wege physisch zusammen liegen.
//
// Die A/B-Pruefung (#352) fragt, ob ein Geraet ZWEI Anbindungen hat. Hier die
// Gegenfrage an den WEG: liegen diese Anbindungen in derselben Trasse
// (`Cable.pathway`) oder auf demselben Kabelweg (`Cable.kabelwegId`, #1458)?
// Dann reisst EIN Baggerzahn beide.
//
// Was als A und B gilt: zwei Kabel am selben Geraet, die derselben Art
// angehoeren (Strom oder Netz). Ein Paar muss nicht eigens markiert werden;
// wer zwei Netz- oder Stromkabel an ein Geraet legt, meint damit Ersatz.
// Dazu die zweite Frage aus dem Issue: haengen die beiden Gegenstellen
// (Switche) am selben Strom-Zulieferer, fehlt die Redundanz ebenfalls.
//
// Nur Hinweise, nichts wird gesperrt. Kabel ohne Trassen- und Wegangabe
// schweigen: unbekannt ist kein Befund. REIN: kein Store, keine Uhr.
import type { Cable, Kabelweg } from '../types/cable'
import type { EquipmentItem, Port, ConnectorType } from '../types/equipment'

export type LeitungsArt = 'strom' | 'netz'

export interface GemeinsamerWeg {
  geraetId: string
  art: LeitungsArt
  /** Anzeigename der geteilten Trasse bzw. des Kabelwegs. */
  weg: string
  kabelIds: string[]
}

export interface GemeinsameVersorgung {
  geraetId: string
  /** Die beiden Gegenstellen (z. B. Switch rot/blau). */
  gegenstellenIds: [string, string]
  /** Das Geraet, aus dem beide ihren Strom beziehen. */
  quelleId: string
}

const STROM_STECKER = new Set<ConnectorType>(['IEC 230V', 'PowerCON', 'Schuko 230V', 'C7 Eurostecker'])

const artVon = (c: Cable, portById: Map<string, Port>): LeitungsArt | undefined => {
  const layer = (c.layer ?? '').toLowerCase()
  const von = portById.get(c.fromPortId)
  const nach = portById.get(c.toPortId)
  if (
    layer === 'power' ||
    layer.includes('strom') ||
    (von != null && STROM_STECKER.has(von.connectorType)) ||
    (nach != null && STROM_STECKER.has(nach.connectorType))
  ) {
    return 'strom'
  }
  const std = c.standard ?? ''
  if (layer.includes('network') || layer.includes('netz') || std.startsWith('ST2110') || std.startsWith('Eth') || std === 'NDI' || std === 'NDI-HX' || std === 'Dante' || std === 'AES67') {
    return 'netz'
  }
  return undefined
}

/** Schluessel -> Anzeigename der Wege, auf denen ein Kabel liegt. */
const wegeVon = (c: Cable, wege: readonly Kabelweg[] | undefined): Map<string, string> => {
  const m = new Map<string, string>()
  const trasse = c.pathway?.trim()
  if (trasse) m.set(`trasse:${trasse.toLowerCase()}`, trasse)
  if (c.kabelwegId) m.set(`weg:${c.kabelwegId}`, wege?.find((w) => w.id === c.kabelwegId)?.name || c.kabelwegId)
  return m
}

const andereSeite = (c: Cable, id: string): string => (c.fromEquipmentId === id ? c.toEquipmentId : c.fromEquipmentId)

export function gemeinsameWege(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  wege?: readonly Kabelweg[],
): GemeinsamerWeg[] {
  const portById = new Map<string, Port>()
  for (const e of equipment) for (const p of [...e.inputs, ...e.outputs]) portById.set(p.id, p)
  const out: GemeinsamerWeg[] = []
  for (const e of equipment) {
    for (const art of ['strom', 'netz'] as const) {
      const beine = cables.filter(
        (c) => (c.fromEquipmentId === e.id || c.toEquipmentId === e.id) && artVon(c, portById) === art,
      )
      if (beine.length < 2) continue
      const jeWeg = new Map<string, { name: string; ids: Set<string> }>()
      for (const c of beine) {
        for (const [k, name] of wegeVon(c, wege)) {
          const eintrag = jeWeg.get(k) ?? { name, ids: new Set<string>() }
          eintrag.ids.add(c.id)
          jeWeg.set(k, eintrag)
        }
      }
      for (const [k, v] of [...jeWeg].sort(([a], [b]) => a.localeCompare(b))) {
        if (v.ids.size < 2) continue
        out.push({ geraetId: e.id, art, weg: v.name || k, kabelIds: [...v.ids] })
      }
    }
  }
  return out
}

export function gemeinsameVersorgung(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
): GemeinsameVersorgung[] {
  const portById = new Map<string, Port>()
  for (const e of equipment) for (const p of [...e.inputs, ...e.outputs]) portById.set(p.id, p)
  const quellen = (id: string): Set<string> => {
    const s = new Set<string>()
    for (const c of cables) {
      if ((c.fromEquipmentId === id || c.toEquipmentId === id) && artVon(c, portById) === 'strom') s.add(andereSeite(c, id))
    }
    return s
  }
  const out: GemeinsameVersorgung[] = []
  for (const e of equipment) {
    const gegen = [
      ...new Set(
        cables
          .filter((c) => (c.fromEquipmentId === e.id || c.toEquipmentId === e.id) && artVon(c, portById) === 'netz')
          .map((c) => andereSeite(c, e.id)),
      ),
    ].sort()
    for (let i = 0; i < gegen.length; i++) {
      for (let j = i + 1; j < gegen.length; j++) {
        const a = quellen(gegen[i])
        const b = quellen(gegen[j])
        if (a.size === 0 || b.size === 0) continue
        const gemein = [...a].filter((x) => b.has(x))
        // Beide hängen nur an gemeinsamen Quellen: fällt eine aus, fallen beide.
        if (gemein.length > 0 && [...a].every((x) => b.has(x)) && [...b].every((x) => a.has(x))) {
          out.push({ geraetId: e.id, gegenstellenIds: [gegen[i], gegen[j]], quelleId: gemein[0] })
        }
      }
    }
  }
  return out
}
