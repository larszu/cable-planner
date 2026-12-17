import { describe, expect, it } from 'vitest'
import { RIGGING_QUERSCHNITTE } from '../src/renderer/lib/riggingQuerschnitte'
import { riggingStatik } from '../src/renderer/lib/riggingStatik'
import { ampelFuer, seitenansichten } from '../src/renderer/lib/traversenAnsicht'
import type { RaumObjekt } from '../src/renderer/types/raum'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 6 }, ...over })
const aufbau = (lastKg: number, wll = 500): RaumObjekt[] => [
  o('T', 'traverse', { laengeM: 8, profilId: 'H30V', gewicht: { kg: 50, herkunft: 'planned' } }),
  ...[0, 4, 8].map((s, i) => o(`Z${i}`, 'kettenzug', { traegerId: 'T', versatz: { entlangM: s }, kettenlaengeM: 3, wllKg: wll, gewicht: { kg: 20, herkunft: 'planned' } })),
  o('L', 'geraet', { traegerId: 'T', versatz: { entlangM: 4, gurt: 'unten' }, gewicht: { kg: lastKg, herkunft: 'planned' } }),
]

describe('Traversen-Seitenansicht (#1408)', () => {
  it('Ampel nach Gelb-Schwelle', () => {
    expect(ampelFuer(undefined, 0.8)).toBe('unbekannt')
    expect(ampelFuer(0.5, 0.8)).toBe('ok')
    expect(ampelFuer(0.85, 0.8)).toBe('gelb')
    expect(ampelFuer(1.1, 0.8)).toBe('rot')
  })
  it('Zuege, Lasten und Biegelinie aus dem Stabwerk', () => {
    const [a] = seitenansichten(riggingStatik(aufbau(300), { querschnitte: RIGGING_QUERSCHNITTE }))
    expect(a!.laengeM).toBeCloseTo(8)
    expect(a!.zuege.map((z) => z.x)).toEqual([0, 4, 8])
    expect(a!.zuege.reduce((s, z) => s + z.kg, 0)).toBeCloseTo(50 + 60 + 300, 0)
    expect(a!.lasten.reduce((s, l) => s + l.kg, 0)).toBeCloseTo(50 + 60 + 300, 0)
    expect(a!.biegelinie.length).toBeGreaterThanOrEqual(3)
  })
  it('hohe Last: Mittelzug rot', () => {
    const [a] = seitenansichten(riggingStatik(aufbau(900, 600), { querschnitte: RIGGING_QUERSCHNITTE }))
    expect(a!.zuege.find((z) => z.id === 'Z1')!.ampel).toBe('rot')
  })
  it('ohne gerechnete Traverse keine Ansicht', () => {
    expect(seitenansichten(riggingStatik([], {}))).toEqual([])
  })
})
