import { describe, expect, it } from 'vitest'
import { interpoliere, mitLedGewichten, rigging } from '../src/renderer/lib/rigging'
import { RIGGING_QUERSCHNITTE } from '../src/renderer/lib/riggingQuerschnitte'
import { runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import type { RaumObjekt } from '../src/renderer/types/raum'
import type { LedPanelType, LedWall } from '../src/renderer/types/ledWall'

const q = (id: string) => RIGGING_QUERSCHNITTE.find((x) => x.id === id)!
const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 6 }, ...over })

describe('Querschnittsdaten', () => {
  it('fuenf Typen, jeder mit Quellenlink und UDL/CPL', () => {
    expect(RIGGING_QUERSCHNITTE.map((x) => x.id).sort()).toEqual(['F33', 'F34', 'FD34', 'H30V', 'X30D'])
    for (const x of RIGGING_QUERSCHNITTE) {
      expect(x.quelle).toMatch(/^https:\/\//)
      expect(x.udl!.length).toBeGreaterThan(5)
      expect(x.cpl!.length).toBe(x.udl!.length)
    }
  })
  it('metrisch: kg/m mal Spannweite (H30V 3 m: 649,0 kg/m = 1947 kg)', () => {
    expect(interpoliere(q('H30V').udl, 3)).toBeCloseTo(1947, 0)
    expect(interpoliere(q('H30V').cpl, 3)).toBeCloseTo(1667.9, 1)
  })
  it('US-Tabellen in kg umgerechnet (F34 2 m: 270 lb/ft, 1600 lb)', () => {
    expect(interpoliere(q('F34').udl, 2)).toBeCloseTo(803.6, 0)
    expect(interpoliere(q('F34').cpl, 2)).toBeCloseTo(725.7, 0)
  })
  it('die zulaessige Last sinkt mit der Spannweite; ausserhalb nichts erfunden', () => {
    for (const x of RIGGING_QUERSCHNITTE) {
      const cpl = x.cpl!.map((s) => s.kg)
      expect(cpl).toEqual([...cpl].sort((a, b) => b - a))
    }
    expect(interpoliere(q('FD34').udl, 7)).toBeDefined()
    expect(interpoliere(q('FD34').udl, 20)).toBeUndefined()
    expect(interpoliere(q('F34').udl, 14)).toBeUndefined()
  })
})

describe('Rigging mit Tabellen', () => {
  const aufbau = (kg: number, profilId: string, extra: RaumObjekt[] = []) => [
    o('T', 'traverse', { laengeM: 8, profilId, gewicht: { kg: 40, herkunft: 'planned' } }),
    o('Z1', 'kettenzug', { traegerId: 'T', versatz: { entlangM: 0 }, wllKg: 1000, gewicht: { kg: 20, herkunft: 'planned' } }),
    o('Z2', 'kettenzug', { traegerId: 'T', versatz: { entlangM: 8 }, wllKg: 1000, gewicht: { kg: 20, herkunft: 'planned' } }),
    o('L', 'geraet', { traegerId: 'T', versatz: { entlangM: 4, gurt: 'unten' }, gewicht: { kg, herkunft: 'planned' } }),
    ...extra,
  ]
  it('X30D 8 m: 200 kg Mitte laeuft ueber die Tabelle (225 kg CPL)', () => {
    const r = rigging(aufbau(200, 'X30D'), { querschnitte: RIGGING_QUERSCHNITTE })
    expect(r.felder[0]!.zulaessigKg).toBeDefined()
    expect(r.befunde.some((b) => b.schluessel === 'rigging.fieldLoad')).toBe(true)
  })
  it('unbekannter Querschnitt: Hinweis statt Rechnung', () => {
    const r = rigging(aufbau(50, 'XYZ'), { querschnitte: RIGGING_QUERSCHNITTE })
    expect(r.befunde.some((b) => b.schluessel === 'rigging.noSection' && b.severity === 'info')).toBe(true)
    expect(r.felder[0]!.zulaessigKg).toBeUndefined()
  })
  it('Anzeige in der Pruefansicht: runDrawingChecks liefert die Befunde', () => {
    const res = runDrawingChecks({ equipment: [], cables: [], raumObjekte: aufbau(200, 'X30D') })
    expect(res.findings.some((x) => x.schluessel === 'rigging.fieldLoad')).toBe(true)
    expect(runDrawingChecks({ equipment: [], cables: [] }).findings.some((x) => x.category === 'Rigging')).toBe(false)
  })
})

describe('LED-Wand als Last (#881)', () => {
  const typ = (weightKg?: number): LedPanelType => ({ id: 'P', name: 'P', pitchMm: 3.9, pixels: { x: 128, y: 128 }, sizeMm: { w: 500, h: 500 }, ...(weightKg !== undefined ? { weightKg } : {}), manufacturerUrl: 'https://example.org/p' })
  const wand: LedWall = { id: 'W', name: 'W', panelTypeId: 'P', columns: 4, rows: 3 }
  const objekt = o('V', 'videowand', { ledWandId: 'W', traegerId: 'T' })
  it('Gewicht aus Typ x Kacheln, mit Quelle', () => {
    const r = mitLedGewichten([objekt], [wand], [typ(8)])[0]!
    expect(r.gewicht).toMatchObject({ kg: 96, herkunft: 'planned', quelle: 'https://example.org/p' })
  })
  it('ohne Gewicht am Typ bleibt es unbekannt, nie 0 kg', () => {
    expect(mitLedGewichten([objekt], [wand], [typ()])[0]!.gewicht).toBeUndefined()
  })
  it('ein eingetragenes Gewicht wird nicht ueberschrieben', () => {
    const mit = { ...objekt, gewicht: { kg: 50, herkunft: 'planned' as const } }
    expect(mitLedGewichten([mit], [wand], [typ(8)])[0]!.gewicht!.kg).toBe(50)
  })
})
