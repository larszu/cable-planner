import { describe, expect, it } from 'vitest'
import { bilanzHinweis, rackBilanzen, rackBilanzTabelle } from '../src/renderer/lib/rackWaerme'

const dev = (id: string, rack: string | undefined, extra: Record<string, unknown> = {}) =>
  ({ id, rackInstanceId: rack, rackInstanceLabel: rack ? `R-${rack}` : undefined, inputs: [], outputs: [], ...extra }) as never
const cab = (id: string, a: string, b: string, length: number) =>
  ({ id, fromEquipmentId: a, toEquipmentId: b, length }) as never

describe('rackBilanzen (#1467)', () => {
  const eq = [
    dev('a', '1', { powerConsumptionWatts: 100, priceEUR: 50 }),
    dev('b', '1', { voltage: 10, currentAmps: 2 }),
    dev('c', '2', {}),
    dev('d', undefined, { powerConsumptionWatts: 999 }),
  ]
  const cables = [cab('k1', 'a', 'b', 1), cab('k2', 'b', 'c', 3)]

  it('summiert W und BTU/h, markiert Schaetzung und fehlende Werte', () => {
    const [r1, r2] = rackBilanzen(eq, cables)
    expect(r1.watts).toBe(120)
    expect(r1.btu).toBe(Math.round(120 * 3.412))
    expect(r1.geschaetzt).toBe(1)
    expect(r1.ohnePreis).toBe(1)
    expect(r1.kabelAnzahl).toBe(2)
    expect(r1.kabelExtern).toBe(1)
    expect(r2.ohneAngabe).toBe(1)
    expect(bilanzHinweis(r2)).toHaveLength(1)
  })

  it('Rackwechsel verschiebt Waerme, Kabelwege und Kosten', () => {
    const moved = eq.map((e: { id: string }) => (e.id === 'a' ? { ...e, rackInstanceId: '2', rackInstanceLabel: 'R-2' } : e))
    const [r1, r2] = rackBilanzen(moved as never, cables)
    expect(r1.watts).toBe(20)
    expect(r2.watts).toBe(100)
    expect(r2.kostenEUR).toBe(50)
    expect(r1.kabelExtern).toBe(2)
    expect(rackBilanzTabelle([r1, r2]).rows).toHaveLength(2)
  })
})
