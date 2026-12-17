import {
  DEFAULT_POWER_STANDARD,
  POWER_STANDARDS,
  POWER_SUPPLY_PRESETS,
  powerStandardById,
  type PowerStandardId,
} from '../renderer/types/powerStandard'

export interface StromZeile {
  name: string
  watts: number
  count: number
}

export interface StromEingabe {
  standard: PowerStandardId
  supply: string
  pf: number
  rows: StromZeile[]
  /** Akku/Powerstation, optional (#1460): nutzbare Wh und Dauerleistung W; 0 = nicht angegeben. */
  akkuWh: number
  akkuW: number
}

export const STANDARD_EINGABE: StromEingabe = {
  standard: DEFAULT_POWER_STANDARD,
  supply: 'schuko',
  pf: 1,
  rows: [{ name: '', watts: 0, count: 1 }],
  akkuWh: 0,
  akkuW: 0,
}

/** Eingabe -> URL-Hash. Nur Werte, keine Namen von Anlagen oder Adressen. */
export const eingabeZuHash = (e: StromEingabe): string => {
  const p = new URLSearchParams()
  p.set('n', e.standard)
  p.set('a', e.supply)
  if (e.pf !== 1) p.set('pf', String(e.pf))
  if (e.akkuWh > 0) p.set('wh', String(e.akkuWh))
  if (e.akkuW > 0) p.set('aw', String(e.akkuW))
  for (const r of e.rows) p.append('g', [r.name, r.watts, r.count].map((x) => encodeURIComponent(String(x)).replace(/~/g, '%7E')).join('~'))
  return p.toString()
}

export const hashZuEingabe = (hash: string): StromEingabe => {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const n = p.get('n') as PowerStandardId | null
  const standard = n && POWER_STANDARDS.some((s) => s.id === n) ? n : STANDARD_EINGABE.standard
  const std = powerStandardById(standard)!
  const katalog = POWER_SUPPLY_PRESETS[std.region]
  const a = p.get('a')
  const supply = katalog.find((s) => s.id === a)?.id ?? katalog[0].id
  const pfRoh = Number(p.get('pf'))
  const pf = pfRoh > 0 && pfRoh <= 1 ? pfRoh : 1
  const rows = p.getAll('g').flatMap((g): StromZeile[] => {
    const [name, w, c] = g.split('~').map((x) => decodeURIComponent(x))
    const watts = Math.max(0, Number(w) || 0)
    const count = Math.max(1, Math.floor(Number(c) || 1))
    return [{ name: name ?? '', watts, count }]
  })
  const zahl = (k: string) => Math.max(0, Number(p.get(k)) || 0)
  return { standard, supply, pf, rows: rows.length ? rows : STANDARD_EINGABE.rows, akkuWh: zahl('wh'), akkuW: zahl('aw') }
}
