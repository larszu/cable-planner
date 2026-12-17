import { describe, expect, it } from 'vitest'
import { anschlagZaehlung, bridleDaten, bridleSvg, einmessEtiketten, lastenUmhaengen, motorkabelZaehlung } from '../src/renderer/lib/riggingListen'
import { raumSzene } from '../src/renderer/lib/raumSzene'
import type { RaumObjekt } from '../src/renderer/types/raum'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 0 }, ...over })

describe('Einmessetiketten', () => {
  it('ein Etikett je Zug und Anschlagpunkt mit Lage', () => {
    const os = [o('T', 'traverse', { lage: { xM: 1, yM: 2, zM: 6 } }), o('Z1', 'kettenzug', { traegerId: 'T', lage: { xM: 0, yM: 0, zM: 0 }, versatz: { entlangM: 2 } }), o('A', 'anschlusspunkt', { lage: { xM: 5, yM: 5, zM: 8 } })]
    const e = einmessEtiketten(os)
    expect(e).toHaveLength(2)
    expect(e[0]).toEqual({ label1: 'Z1', label2: 'T x 3.00 y 2.00 h 6.00' })
  })
})

describe('Zaehlung', () => {
  it('Motorkabel nach Laenge, ohne Angabe als eigene Zeile', () => {
    const z = motorkabelZaehlung([o('a', 'kettenzug', { motorkabelM: 10 }), o('b', 'kettenzug', { motorkabelM: 10 }), o('c', 'kettenzug'), o('d', 'kettenzug', { motorkabelM: 5 })])
    expect(z).toEqual([{ laengeM: 5, anzahl: 1 }, { laengeM: 10, anzahl: 2 }, { anzahl: 1 }])
  })
  it('Anschlagmaterial nach Art und WLL', () => {
    const z = anschlagZaehlung([o('a', 'deadhang', { wllKg: 500 }), o('b', 'deadhang', { wllKg: 500 }), o('c', 'bridle'), o('d', 'traverse')])
    expect(z).toEqual([{ art: 'bridle', anzahl: 1 }, { art: 'deadhang', wllKg: 500, anzahl: 2 }])
  })
})

describe('Tauschen', () => {
  const os = [o('T1', 'traverse'), o('T2', 'traverse'), o('L', 'geraet', { traegerId: 'T1', versatz: { entlangM: 1 } })]
  it('Lasten wandern mit, Versatz bleibt', () => {
    const n = lastenUmhaengen(os, 'T1', 'T2')
    expect(n.find((x) => x.id === 'L')).toMatchObject({ traegerId: 'T2', versatz: { entlangM: 1 } })
  })
  it('kein Zyklus, kein Fehler bei unbekannter Id', () => {
    const z = [o('T1', 'traverse'), o('T2', 'traverse', { traegerId: 'T1' })]
    expect(lastenUmhaengen(z, 'T1', 'T2')).toEqual(z)
    expect(lastenUmhaengen(os, 'X', 'T2')).toEqual(os)
  })
})

describe('Bridle', () => {
  const os = [
    o('A1', 'anschlusspunkt', { lage: { xM: 0, yM: 0, zM: 10 } }),
    o('A2', 'anschlusspunkt', { lage: { xM: 6, yM: 0, zM: 10 } }),
    o('B', 'bridle', { lage: { xM: 3, yM: 0, zM: 6 }, anschlagId: 'A1', anschlag2Id: 'A2' }),
    o('B2', 'bridle', { anschlagId: 'A1' }),
  ]
  it('Laengen und Winkel aus den Anschlagpunkten; ohne zweiten Punkt keine Zeichnung', () => {
    const d = bridleDaten(os)
    expect(d).toHaveLength(1)
    expect(d[0]!.straengeM).toEqual([5, 5])
    expect(d[0]!.winkelDeg).toBeCloseTo(73.7, 1)
    expect(d[0]!.neigungDeg[0]).toBeCloseTo(53.1, 1)
    const svg = bridleSvg(d[0]!)
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('5 m')
    expect(raumSzene(os).objekte).toHaveLength(4)
  })
})
