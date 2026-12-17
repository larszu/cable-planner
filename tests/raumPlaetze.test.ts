import { describe, expect, it } from 'vitest'
import { inventarJeQuelle, phasenVorschlag, planreife, regieplaetze, stromSummen } from '../src/renderer/lib/raumPlaetze'
import { raumSzene } from '../src/renderer/lib/raumSzene'
import { raumObjekteHeilen } from '../src/renderer/lib/raumHeilung'
import type { RaumObjekt } from '../src/renderer/types/raum'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 0 }, ...over })
const e = (id: string, w?: number, phase?: 1 | 2 | 3) => ({ id, name: id, powerConsumptionWatts: w, powerPhase: phase }) as unknown as EquipmentItem
const kabel = (id: string, a: string, b: string) => ({ id, fromEquipmentId: a, toEquipmentId: b }) as unknown as Cable

describe('Regieplatz', () => {
  it('Tisch mit Platz zeigt Geraete und Kabel; Tisch ohne Platz nicht', () => {
    const obj = [
      o('T', 'tisch', { platz: { rolle: 'Bildmischer', namensschild: 'Ana' } }), o('T2', 'tisch'),
      o('M', 'geraet', { traegerId: 'T', equipmentId: 'E1' }),
    ]
    const p = regieplaetze(obj, [kabel('K1', 'E1', 'E9'), kabel('K2', 'E8', 'E9')])
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ rolle: 'Bildmischer', namensschild: 'Ana', equipmentIds: ['E1'], cableIds: ['K1'] })
  })
  it('Rack ist Traeger: Versatz = HE in der Szene', () => {
    const s = raumSzene([o('R', 'rack'), o('G', 'geraet', { traegerId: 'R', versatz: { he: 11 } })])
    expect(s.objekte.find((x) => x.id === 'G')!.pos.z).toBeCloseTo(0.4445, 3)
  })
})

describe('Strom', () => {
  const obj = [
    o('a', 'geraet', { equipmentId: 'A', stromQuelleId: 'V' }), o('b', 'geraet', { equipmentId: 'B', stromQuelleId: 'V' }),
    o('c', 'geraet', { equipmentId: 'C', stromQuelleId: 'V' }), o('d', 'geraet', { equipmentId: 'D' }),
  ]
  const eq = [e('V'), e('A', 300, 1), e('B', 500), e('C'), e('D', 100)]
  it('Summe je Quelle und Phase; fehlende Leistung zaehlt als mindestens', () => {
    const s = stromSummen(obj, eq)
    const v = s.find((x) => x.quelleId === 'V')!
    expect(v.phasen.L1).toBe(300)
    expect(v.phasen.ohne).toBe(500)
    expect(v.gesamtW).toBe(800)
    expect(v.ohneLeistung).toBe(1)
    expect(s.find((x) => !x.quelleId)!.gesamtW).toBe(100)
  })
  it('Phasenvorschlag legt freie Geraete auf die schwaechste Phase', () => {
    expect(phasenVorschlag(obj, eq, 'V')).toEqual([{ equipmentId: 'B', phase: 2 }])
  })
})

describe('Inventar und Planreife', () => {
  it('je Quelle mit Zubehoer am Artikel', () => {
    const z = inventarJeQuelle([
      o('1', 'geraet', { artikelId: 'cam', inventarQuelle: 'Lager' }), o('2', 'geraet', { artikelId: 'cam', inventarQuelle: 'Lager' }),
      o('3', 'sonstiges', { artikelId: 'kabel', zubehoerVon: '1' }), o('4', 'geraet', { artikelId: 'cam' }),
    ])
    expect(z).toEqual([
      { quelle: 'Lager', artikelId: 'cam', menge: 2, zubehoer: 1 },
      { quelle: 'unbekannt', artikelId: 'cam', menge: 1, zubehoer: 0 },
    ])
  })
  it('Planreife = Anteil mit Gewicht; neue Felder ueberleben das Laden', () => {
    const l = [o('1', 'geraet', { raumId: 'r', gewicht: { kg: 5, herkunft: 'planned' } }), o('2', 'geraet', { raumId: 'r' })]
    expect(planreife(l)).toEqual([{ raumId: 'r', objekte: 2, anteil: 0.5 }])
    expect(raumObjekteHeilen([o('T', 'tisch', { platz: { rolle: 'x' }, equipmentId: 'E' })])[0]).toMatchObject({ platz: { rolle: 'x' }, equipmentId: 'E' })
  })
})

import { geraetLoesen, geraetZuordnen, platzAendern, platzEntfernen, regieplatzAnlegen } from '../src/renderer/lib/raumPlaetze'

describe('Arbeitsplaetze anlegen (#1373)', () => {
  it('neue Plaetze stehen in einer Reihe, Rolle ist optional', () => {
    const a = regieplatzAnlegen([], { id: 'A', rolle: 'Ton' })
    const b = regieplatzAnlegen([a], { id: 'B' })
    expect(a).toMatchObject({ typ: 'tisch', name: 'Ton', platz: { rolle: 'Ton' } })
    expect(b.lage.xM).toBeGreaterThan(a.lage.xM)
    expect(b.platz).toEqual({})
    expect(regieplaetze([a, b])).toHaveLength(2)
  })
  it('Namensschild und Rolle aendern, leer entfernt das Feld', () => {
    const a = regieplatzAnlegen([], { id: 'A', rolle: 'Ton' })
    const n = platzAendern(platzAendern([a], 'A', { namensschild: 'Ana' }), 'A', { rolle: '' })
    expect(n[0]!.platz).toEqual({ namensschild: 'Ana' })
  })
  it('Geraet an den Platz: ein Geraet hoechstens an einem Platz, Kabel kommen mit', () => {
    const a = regieplatzAnlegen([], { id: 'A' })
    const b = regieplatzAnlegen([a], { id: 'B' })
    const m = geraetZuordnen([a, b], 'A', 'E1', 'Mischer', 'G1')
    expect(geraetZuordnen(m, 'B', 'E1', 'Mischer', 'G2')).toHaveLength(m.length)
    const p = regieplaetze(m, [kabel('K', 'E1', 'E9')])
    expect(p.find((x) => x.id === 'A')).toMatchObject({ equipmentIds: ['E1'], cableIds: ['K'] })
    expect(raumSzene(m).objekte.find((x) => x.id === 'G1')!.traegerId).toBe('A')
    expect(geraetLoesen(m, 'E1')).toHaveLength(2)
  })
  it('Platz entfernen nimmt seine Geraete mit, andere Plaetze bleiben', () => {
    const a = regieplatzAnlegen([], { id: 'A' })
    const b = regieplatzAnlegen([a], { id: 'B' })
    const m = geraetZuordnen([a, b], 'A', 'E1', 'Mischer', 'G1')
    expect(platzEntfernen(m, 'A').map((x) => x.id)).toEqual(['B'])
  })
})
