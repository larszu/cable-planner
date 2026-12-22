import { describe, expect, it } from 'vitest'
import { haengepunktCsv, interpoliere, rigging, riggingZaehlung } from '../src/renderer/lib/rigging'
import type { Querschnitt } from '../src/renderer/avplan/rigging'
import type { RaumObjekt } from '../src/renderer/types/raum'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 6 }, ...over })
const traverse = (over: Partial<RaumObjekt> = {}) => o('T', 'traverse', { laengeM: 8, gewicht: { kg: 40, herkunft: 'planned' }, masse: { breiteM: 0.3, tiefeM: 0.3, hoeheM: 0.3 }, ...over })
const zug = (id: string, s: number, wll?: number, over: Partial<RaumObjekt> = {}) =>
  o(id, 'kettenzug', { traegerId: 'T', versatz: { entlangM: s }, gewicht: { kg: 20, herkunft: 'planned' }, ...(wll ? { wllKg: wll } : {}), ...over })
const last = (id: string, s: number, kg?: number, over: Partial<RaumObjekt> = {}) =>
  o(id, 'geraet', { traegerId: 'T', versatz: { entlangM: s, gurt: 'unten' }, gewicht: kg ? { kg, herkunft: 'planned' } : { herkunft: 'unknown' }, ...over })
const ids = (r: ReturnType<typeof rigging>) => r.befunde.map((b) => b.schluessel)

describe('Stufe 1', () => {
  it('zu wenige Auflager: rot; mit Ecke drei', () => {
    expect(ids(rigging([traverse(), zug('Z1', 1)]))).toContain('rigging.supports')
    expect(ids(rigging([traverse(), zug('Z1', 1), zug('Z2', 7)]))).not.toContain('rigging.supports')
    expect(ids(rigging([traverse({ ecke: true }), zug('Z1', 1), zug('Z2', 7)]))).toContain('rigging.supports')
  })
  it('Last ohne Traeger im Raum mit Traverse; Gewicht unbekannt als Info', () => {
    const r = rigging([traverse({ raumId: 'R' }), zug('Z1', 1), zug('Z2', 7), o('L', 'geraet', { raumId: 'R' }), last('U', 3)])
    expect(ids(r)).toEqual(expect.arrayContaining(['rigging.noCarrier', 'rigging.noWeight']))
    expect(r.befunde.find((b) => b.schluessel === 'rigging.noWeight')!.severity).toBe('info')
  })
  it('Streckenlast laenger als Traeger; Obergurt/seitlich', () => {
    const r = rigging([traverse(), zug('Z1', 1), zug('Z2', 7), last('S', 5, 10, { lastLaengeM: 4 }), last('O', 2, 5, { versatz: { entlangM: 2, gurt: 'oben' } })])
    expect(ids(r)).toEqual(expect.arrayContaining(['rigging.udlTooLong', 'rigging.oneSided']))
  })
  it('Querschnitt am Stoss ungleich', () => {
    const b = o('T2', 'traverse', { laengeM: 4, lage: { xM: 8, yM: 0, zM: 6 }, profilId: 'F34' })
    expect(ids(rigging([traverse({ profilId: 'H30V' }), b, zug('Z1', 1), zug('Z2', 7)]))).toContain('rigging.section')
    expect(ids(rigging([traverse({ profilId: 'F34' }), b, zug('Z1', 1), zug('Z2', 7)]))).not.toContain('rigging.section')
  })
  it('Zug nicht ueber dem Anschlagpunkt (5 cm)', () => {
    const ap = o('AP', 'anschlusspunkt', { lage: { xM: 1.2, yM: 0, zM: 9 } })
    const r = rigging([traverse(), ap, zug('Z1', 1, 500, { anschlagId: 'AP' }), zug('Z2', 7)])
    expect(ids(r)).toContain('rigging.offLine')
    const ok = rigging([traverse(), { ...ap, lage: { xM: 1.02, yM: 0, zM: 9 } }, zug('Z1', 1, 500, { anschlagId: 'AP' }), zug('Z2', 7)])
    expect(ids(ok)).not.toContain('rigging.offLine')
  })
})

describe('Stufe 2', () => {
  it('zwei Auflager: Reaktionen aus dem Momentengleichgewicht, Dynamik und Ampel', () => {
    // Traverse 40 kg in der Mitte (s=4), Zuege bei 1 und 7, je 20 kg Eigengewicht; Last 100 kg bei s=1 -> nur Zug 1.
    const r = rigging([traverse(), zug('Z1', 1, 150), zug('Z2', 7, 150), last('L', 1, 100)])
    const z1 = r.zuege.find((z) => z.id === 'Z1')!
    const z2 = r.zuege.find((z) => z.id === 'Z2')!
    expect(z1.kg).toBeCloseTo(20 + 20 + 100, 2)
    expect(z2.kg).toBeCloseTo(20 + 20, 2)
    expect(z1.auslastung).toBeCloseTo((140 * 1.2) / 150, 3)
    expect(r.befunde.find((b) => b.id === 'rigging-zug:Z1')!.severity).toBe('error')
    expect(r.befunde.some((b) => b.id === 'rigging-zug:Z2')).toBe(false)
  })
  it('Gelb ab 80 %, einstellbar; die Annahmen stehen im Ergebnis', () => {
    const basis = [traverse(), zug('Z1', 1, 200), zug('Z2', 7, 200), last('L', 4, 100)]
    expect(rigging(basis).befunde.some((b) => b.id.startsWith('rigging-zug'))).toBe(false)
    const r = rigging(basis, { gelbSchwelle: 0.5, dynamikfaktor: 1.5 })
    expect(r.befunde.find((b) => b.id === 'rigging-zug:Z1')!.severity).toBe('warning')
    expect(r.annahmen).toEqual({ gelbSchwelle: 0.5, dynamikfaktor: 1.5, anschlagToleranzM: 0.05 })
  })
  it('fehlendes Gewicht: mindestens; fehlende WLL: Info statt Ampel', () => {
    const r = rigging([traverse(), zug('Z1', 1), zug('Z2', 7), last('L', 4)])
    expect(r.zuege[0]!.mindestens).toBe(true)
    expect(r.summen.get('T')!.mindestens).toBe(true)
    expect(ids(r)).toContain('rigging.noWll')
  })
  it('drei Auflager sind eine Naeherung und sagen es', () => {
    const r = rigging([traverse(), zug('Z1', 0.5, 100), zug('Z2', 4, 100), zug('Z3', 7.5, 100), last('L', 4, 300)])
    expect(r.zuege.every((z) => z.naeherung)).toBe(true)
    expect(r.zuege.reduce((a, z) => a + z.kg, 0)).toBeCloseTo(40 + 60 + 300, 1)
    expect(r.befunde.find((b) => b.id === 'rigging-zug:Z2')!.message).toContain('approximation')
  })
  it('Kabelgewicht geht in die Bilanz', () => {
    const r = rigging([traverse(), zug('Z1', 1), zug('Z2', 7), last('L', 4, 10)], { kabelKg: { L: 5 } })
    expect(r.zuege.reduce((a, z) => a + z.kg, 0)).toBeCloseTo(40 + 40 + 10 + 5, 1)
  })
  const q: Querschnitt = { id: 'TEST', name: 'Testprofil (synthetisch)', quelle: 'https://example.invalid', udl: [{ spanM: 2, kg: 1000 }, { spanM: 10, kg: 200 }], cpl: [{ spanM: 2, kg: 600 }, { spanM: 10, kg: 100 }] }
  it('Feld gegen Tabelle, interpoliert und konservativ; ohne Querschnitt keine Feldpruefung', () => {
    expect(interpoliere(q.udl, 6)).toBe(600)
    expect(interpoliere(q.udl, 12)).toBeUndefined()
    const basis = [traverse({ profilId: 'TEST' }), zug('Z1', 1, 999), zug('Z2', 7, 999), last('L', 4, 50)]
    const r = rigging(basis, { querschnitte: [q] })
    expect(r.felder).toHaveLength(1)
    expect(r.felder[0]!.zulaessigKg).toBe(350)
    expect(r.felder[0]!.kg).toBe(40 + 50)
    expect(rigging(basis).felder[0]!.zulaessigKg).toBeUndefined()
  })
  it('Texte vermeiden "geprueft", "freigegeben" und "nachgewiesen"', () => {
    const r = rigging([traverse(), zug('Z1', 1, 10), zug('Z2', 7, 10), last('L', 1, 100)])
    for (const b of r.befunde) expect(b.message.toLowerCase()).not.toMatch(/gepr(ü|ue)ft|freigegeben|nachgewiesen|\bapproved\b|\bverified\b|\bcertified\b/)
  })
})

describe('Listen', () => {
  it('Haengepunkt-CSV und Zaehlung', () => {
    const os = [traverse(), zug('Z1', 1), zug('Z2', 7), o('D', 'deadhang')]
    expect(haengepunktCsv(os).split('\n')).toHaveLength(3)
    expect(haengepunktCsv(os).split('\n')[1]).toBe('Z1;T;1.000;0.000;6.000')
    expect(riggingZaehlung(os)).toEqual({ kettenzug: 2, deadhang: 1, bridle: 0, traverse: 1 })
  })
})
