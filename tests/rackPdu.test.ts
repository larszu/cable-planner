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
