import { describe, expect, it } from 'vitest'
import { pduBilanz, pduHinweise } from '../src/renderer/lib/rackPdu'

const dev = (id: string, w: number, pduSlots: unknown, phase?: number) =>
  ({ id, name: id, powerConsumptionWatts: w, pduSlots, powerPhase: phase, inputs: [], outputs: [] }) as never

describe('pduBilanz (#1355)', () => {
  it('summiert je Kreis und Phase, teilt redundante Netzteile', () => {
    const b = pduBilanz([
      dev('a', 1000, [{ pdu: 'A', slot: 7, circuit: 'C1' }], 1),
      dev('b', 1000, [{ pdu: 'A', circuit: 'C1' }, { pdu: 'B', circuit: 'C1' }], 1),
      dev('c', 500, undefined),
    ])
    expect(b.kreise.map((k) => [k.pdu, k.watts])).toEqual([['A', 1500], ['B', 500]])
    expect(b.phasen[1]).toBe(2000)
    expect(b.nichtRedundant).toEqual([])
  })
  it('warnt bei Ueberlast, Schieflage und gleicher PDU', () => {
    const b = pduBilanz([
      dev('a', 4000, [{ pdu: 'A', circuit: 'C1' }], 1),
      dev('b', 100, [{ pdu: 'A' }, { pdu: 'A' }], 2),
    ])
    expect(b.kreise.some((k) => k.ueberlast)).toBe(true)
    expect(b.schieflage).toBe(true)
    expect(pduHinweise(b)).toHaveLength(3)
  })
})

import { steckdoseInfo } from '../src/renderer/lib/rackPdu'
describe('PDU-Phase, Limit, Hover (#1355)', () => {
  it('PDU-Phase und Kreis-Limit je Eintrag', () => {
    const b = pduBilanz([
      dev('a', 3000, [{ pdu: 'A', circuit: 'C1', phase: 2, limitA: 10 }], 1),
    ])
    expect(b.phasen[2]).toBe(3000)
    expect(b.kreise[0].limitA).toBe(10)
    expect(b.kreise[0].ueberlast).toBe(true)
    expect(pduBilanz([dev('a', 3000, [{ pdu: 'A', circuit: 'C1' }])]).kreise[0].limitA).toBe(16)
  })
  it('steckdoseInfo nennt das Geraet', () => {
    const e = [dev('Mischer', 100, [{ pdu: 'A', slot: 7 }])]
    expect(steckdoseInfo(e, 'A', 'Out 7')).toBe('Mischer')
    expect(steckdoseInfo(e, 'A', 'Out 8')).toBe('')
  })
})
