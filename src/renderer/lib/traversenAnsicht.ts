// Seitenansicht einer Traverse (#1408): reine Daten fuer die Zeichnung aus dem
// bereits gerechneten Stabwerk. Keine neue Rechnung ausser einem Loesen zur
// Anzeige der Durchbiegung. Richtwert, keine Freigabe.
import { loeseStabwerk, G_ERDE } from './stabwerk'
import type { StatikErgebnis } from './riggingStatik'

export type Ampel = 'ok' | 'gelb' | 'rot' | 'unbekannt'

export interface AnsichtZug {
  id: string
  name: string
  /** Lage entlang der Traverse in m. */
  x: number
  /** Kettenlaenge bis zum Anschlag in m. */
  hoeheM: number
  kg: number
  auslastung?: number
  ampel: Ampel
  ausgefallen: boolean
}

export interface AnsichtLast {
  x: number
  kg: number
}

export interface Seitenansicht {
  traegerId: string
  name: string
  laengeM: number
  zuege: AnsichtZug[]
  lasten: AnsichtLast[]
  /** Durchbiegung (m, nach unten positiv) an den Knoten der Traverse. */
  biegelinie: Array<{ x: number; durchM: number }>
  maxDurchbiegungMm: number
  mindestens: boolean
}

export function ampelFuer(auslastung: number | undefined, gelb: number): Ampel {
  if (auslastung === undefined) return 'unbekannt'
  if (auslastung >= 1) return 'rot'
  return auslastung >= gelb ? 'gelb' : 'ok'
}

/** Seitenansichten aller gerechneten Traversen. */
export function seitenansichten(statik: StatikErgebnis): Seitenansicht[] {
  const out: Seitenansicht[] = []
  for (const t of statik.traeger) {
    const m = statik.modelle.find((x) => x.traegerId === t.traegerId)?.modell
    if (!m) continue
    let verschiebung: Map<string, number[]> | undefined
    try { verschiebung = loeseStabwerk(m).verschiebung } catch { /* ohne Biegelinie zeichnen */ }
    const kn = new Map(m.knoten.map((k) => [k.id, k]))
    const traegerKnoten = m.knoten.filter((k) => !k.id.startsWith('d_')).sort((a, b) => a.x - b.x)
    const zuege: AnsichtZug[] = t.zuege.map((z) => {
      const dn = kn.get(`d_${z.id}`)
      return {
        id: z.id, name: z.name, x: dn?.x ?? 0, hoeheM: dn?.z ?? 0, kg: z.kg,
        ...(z.auslastung !== undefined ? { auslastung: z.auslastung } : {}),
        ampel: ampelFuer(z.auslastung, statik.annahmen.gelbSchwelle), ausgefallen: z.ausgefallen,
      }
    })
    const lastProKnoten = new Map<string, number>()
    for (const l of m.lasten) lastProKnoten.set(l.knoten, (lastProKnoten.get(l.knoten) ?? 0) - (l.fz ?? 0) / G_ERDE)
    out.push({
      traegerId: t.traegerId, name: t.name,
      laengeM: traegerKnoten.at(-1)?.x ?? 0,
      zuege,
      lasten: traegerKnoten.map((k) => ({ x: k.x, kg: lastProKnoten.get(k.id) ?? 0 })).filter((l) => l.kg > 0.05),
      biegelinie: traegerKnoten.map((k) => ({ x: k.x, durchM: -(verschiebung?.get(k.id)?.[2] ?? 0) })),
      maxDurchbiegungMm: t.maxDurchbiegungMm,
      mindestens: t.mindestens,
    })
  }
  return out
}
