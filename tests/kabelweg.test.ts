import { describe, expect, it } from 'vitest'
import { hatWegZuschlag, kabelwegVon, laengenHerkunft, mitWegZuschlag, wirksameFuehrung } from '../src/renderer/lib/kabelweg'
import { estimateCableLength } from '../src/renderer/lib/cableLengthEstimate'
import { streckenLaengeM } from '../src/renderer/lib/kabelFuehrung'
import type { Cable, Kabelweg } from '../src/renderer/types/cable'
import type { EquipmentItem } from '../src/renderer/types/equipment'

// #1458 — Kabelweg: Polylinie mit Hoehe je Stuetzpunkt, Zuschlag am Weg.

const weg: Kabelweg = {
  id: 'w1',
  name: 'Traverse Nord',
  punkte: [
    { x: 0, y: 0, hoeheM: 0 },
    { x: 0, y: 0, hoeheM: 8 },
  ],
  zuschlagProzent: 10,
  zuschlagM: 2,
}
const eq = (id: string): EquipmentItem =>
  ({ id, name: id, category: 'Sonstiges', x: 0, y: 0, width: 200, height: 100, inputs: [], outputs: [] }) as unknown as EquipmentItem
const kabel = (over: Partial<Cable> = {}): Cable =>
  ({ id: 'c', name: 'c', type: 'SDI', length: 1, color: '#fff', fromEquipmentId: 'A', fromPortId: 'o', toEquipmentId: 'B', toPortId: 'i', ...over }) as Cable
const eqById = new Map([['A', eq('A')], ['B', eq('B')]])
const schema = { metersPer100px: 1, slackPercent: 15, roundUp: false }

describe('Kabelweg (#1458)', () => {
  it('Abstieg von 8 m ist darstellbar: Hoehe haengt am Stuetzpunkt', () => {
    expect(streckenLaengeM(weg.punkte.map((p) => ({ x: p.x, y: p.y, z: p.hoeheM })))).toBeCloseTo(8)
  })

  it('findet den Weg des Kabels, eigene Fuehrung geht vor', () => {
    expect(kabelwegVon(kabel({ kabelwegId: 'w1' }), [weg])).toBe(weg)
    expect(kabelwegVon(kabel({ kabelwegId: 'fehlt' }), [weg])).toBeUndefined()
    const eigen = [{ x: 1, y: 1, hoeheM: 1 }]
    expect(wirksameFuehrung(kabel({ kabelwegId: 'w1', fuehrung3d: eigen }), [weg])).toBe(eigen)
    expect(wirksameFuehrung(kabel({ kabelwegId: 'w1' }), [weg])).toBe(weg.punkte)
    expect(wirksameFuehrung(kabel(), [weg])).toBeUndefined()
  })

  it('nennt die Herkunft der Laenge', () => {
    expect(laengenHerkunft(kabel({ kabelwegId: 'w1' }), [weg])).toBe('weg')
    expect(laengenHerkunft(kabel({ fuehrung3d: weg.punkte }), [weg])).toBe('fuehrung')
    expect(laengenHerkunft(kabel(), [weg])).toBe('schaltbild')
    expect(laengenHerkunft(kabel({ kabelwegId: 'fehlt' }), [weg])).toBe('schaltbild')
  })

  it('Zuschlag des Wegs ersetzt den allgemeinen; ohne Eintrag gilt der allgemeine', () => {
    expect(hatWegZuschlag(weg)).toBe(true)
    expect(mitWegZuschlag(10, weg, 15)).toBeCloseTo(13)
    expect(mitWegZuschlag(10, { ...weg, zuschlagProzent: undefined, zuschlagM: undefined }, 15)).toBeCloseTo(11.5)
    expect(mitWegZuschlag(10, undefined, 15)).toBeCloseTo(11.5)
  })

  it('Schaetzung: Weglaenge plus Zuschlag des Wegs statt Luftlinie und Standardzuschlag', () => {
    const ctx = { kabelwege: [weg], fuehrungM: () => 8 }
    expect(estimateCableLength(kabel({ kabelwegId: 'w1' }), eqById, schema, ctx)).toBeCloseTo(8 * 1.1 + 2)
    // Ohne Weg: Canvas-Strecke mit allgemeinem Zuschlag (hier 0 m, Geraete uebereinander).
    expect(estimateCableLength(kabel(), eqById, schema, ctx)).toBeCloseTo(0.1)
  })
})
