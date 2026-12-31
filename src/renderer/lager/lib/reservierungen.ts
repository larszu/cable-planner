import type { CablePlannerProject } from '../../types/project'
import type { InventoryItem, InventoryUnit } from '../types/inventory'
import type { CheckoutRecord } from '../types/checkout'
import { committedByItem } from './inventoryCommitment'
import { deriveDemand, normaliseName, UNBRAUCHBAR } from './inventoryCoverage'

export interface Zeitraum { start: number; ende: number }
export interface Reservierung extends Zeitraum {
  projekt: string
  name: string
  status: 'pending' | 'confirmed' | 'cancelled'
  mengen: Record<string, number>
  zuordnung?: Record<string, string>
  ausgaben: string[]
}

export function termin(start: string, ende: string, abholung: string, rueckgabe: string): Zeitraum | undefined {
  if (!start || !ende || start > ende) return
  const von = new Date(start + 'T00:00')
  const bis = new Date(ende + 'T00:00')
  bis.setDate(bis.getDate() + 1)
  const a = abholung ? Date.parse(abholung) : von.getTime()
  const b = rueckgabe ? Date.parse(rueckgabe) : bis.getTime()
  // Ohne Uhrzeit zählt der ganze Veranstaltungstag. Abholung und Rückgabe
  // dürfen auf denselben Tag fallen, aber keine Produktionstage überspringen.
  if (!(a < b) || abholung.slice(0, 10) > start || (rueckgabe && rueckgabe.slice(0, 10) < ende)) return
  return { start: a, ende: b }
}

export function planBedarf(plan: Pick<CablePlannerProject, 'equipment' | 'cables'>, items: InventoryItem[]) {
  const bedarf = new Map<string, { name: string; menge: number; typ?: string }>()
  for (const d of deriveDemand(plan.equipment)) {
    bedarf.set('eq:' + d.key, { name: d.label, menge: d.quantity, typ: d.deviceTypeId })
  }
  function add(key: string, name: string) {
    bedarf.set(key, { name, menge: (bedarf.get(key)?.menge ?? 0) + 1 })
  }
  for (const e of plan.equipment) {
    const modell = e.optik?.objektivModell?.trim()
    if (modell) add('lens:' + (e.optik?.objektivHersteller ?? '') + ':' + modell, modell)
  }
  for (const c of plan.cables) {
    const name = c.type + (c.length ? ' ' + c.length + ' m' : '')
    add('cable:' + name, name)
  }
  return [...bedarf].map(([key, d]) => {
    const treffer = items.filter(i => d.typ ? i.deviceTypeId === d.typ : normaliseName(i.model) === normaliseName(d.name))
    return { ...d, key, vorschlag: treffer.length === 1 ? treffer[0].id : '' }
  })
}

export function pruefeBestand(zeit: Zeitraum, projekt: string, mengen: Record<string, number>,
  items: InventoryItem[], units: InventoryUnit[], buchungen: Reservierung[], belege: CheckoutRecord[],
  eigeneBelege: string[], jetzt: number) {
  const andere = buchungen.filter(b => b.projekt !== projekt && b.status !== 'cancelled')
  const ausgaben = belege.filter(r => !r.in).map(r => {
    const bis = r.out.dueBack ? termin(r.out.dueBack, r.out.dueBack, '', '')?.ende : undefined
    return {
      start: Date.parse(r.out.at), ende: bis && bis > jetzt ? bis : Infinity,
      projekt: eigeneBelege.includes(r.id) ? projekt : andere.find(b => b.ausgaben.includes(r.id))?.projekt,
      mengen: committedByItem([r], units),
    }
  })
  // Halboffene Intervalle. Der Bedarf kann nur an einem Beginn steigen.
  const zeitpunkte = new Set([zeit.start])
  for (const b of [...andere, ...ausgaben]) if (b.start > zeit.start && b.start < zeit.ende) zeitpunkte.add(b.start)
  return items.filter(i => mengen[i.id] > 0).map(item => {
    const stock = Math.max(0, item.quantity - units.filter(u => u.itemId === item.id && UNBRAUCHBAR.has(u.condition)).length)
    const menge = mengen[item.id]
    let spitze = 0
    let offen = 0
    let ausgegeben = 0
    for (const t of zeitpunkte) {
      const draussen = new Map<string | undefined, number>()
      for (const a of ausgaben) {
        if (a.start > t || a.ende <= t) continue
        draussen.set(a.projekt, (draussen.get(a.projekt) ?? 0) + (a.mengen.get(item.id)?.quantity ?? 0))
      }
      let fest = 0
      let unbestaetigt = 0
      for (const [id, n] of draussen) if (id !== projekt) fest += n
      ausgegeben = Math.max(ausgegeben, fest)
      for (const b of andere) {
        if (b.start > t || b.ende <= t) continue
        // Was für diese Produktion schon ausgegeben wurde, ist keine zweite Reservierung.
        const rest = Math.max(0, (b.mengen[item.id] ?? 0) - (draussen.get(b.projekt) ?? 0))
        if (b.status === 'confirmed') fest += rest
        else unbestaetigt += rest
      }
      spitze = Math.max(spitze, fest)
      offen = Math.max(offen, unbestaetigt)
    }
    const fehlt = Math.max(0, menge - stock)
    const ueberbucht = Math.max(0, Math.min(stock, menge) - Math.max(0, stock - spitze))
    return { item, menge, stock, fehlt, ueberbucht, offen, ausgegeben, frei: Math.max(0, stock - spitze) }
  })
}
