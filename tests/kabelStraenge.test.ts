// #1202 — parallele Kabel zwischen demselben Geraetepaar als ein Strang.
import { describe, expect, it } from 'vitest'
import { imFaecher, strangPlaetze, strangPlatzVon } from '../src/renderer/lib/kabelStraenge'
import { STRANG_ABSTAND } from '../src/renderer/lib/kabelBuendel'
import { legeAnfahrt } from '../src/renderer/lib/cableApproach'
import { rasterAus } from '../src/renderer/lib/raster'
import { computeEquipmentLayout } from '../src/renderer/lib/equipmentLayout'

const raster = rasterAus(11)
const N = 8
const geraet = (id: string, x: number, y: number) => ({
  id, name: id, category: 'Other', x, y,
  inputs: Array.from({ length: N + 1 }, (_, i) => ({ id: `${id}-in${i}`, name: `In ${i}`, type: 'XLR', connectorType: 'XLR', direction: 'in' })),
  outputs: Array.from({ length: N + 1 }, (_, i) => ({ id: `${id}-out${i}`, name: `Out ${i}`, type: 'XLR', connectorType: 'XLR', direction: 'out' })),
})
const equipment = [geraet('sb', 0, 0), geraet('rack', 900, 400)] as never[]
const port = (eq: number, id: string, art: 'source' | 'target') =>
  computeEquipmentLayout(equipment[eq], undefined, raster).portPos(id, art)!

// So sehen Kabel nach dem ersten Zeichnen wirklich aus: jedes traegt seinen
// eigenen, automatisch gespeicherten Weg (#206) — nicht „keine Wegpunkte".
const kabel = (i: number, waypoints?: { x: number; y: number }[]) => {
  const q = port(0, `sb-out${i}`, 'source')
  const z = port(1, `rack-in${i}`, 'target')
  return {
    id: `k${i}`, fromEquipmentId: 'sb', fromPortId: `sb-out${i}`, toEquipmentId: 'rack', toPortId: `rack-in${i}`,
    waypoints: waypoints ?? [{ x: 500 + i * 4, y: q.y }, { x: 500 + i * 4, y: z.y }],
  }
}
const achtKabel = () => Array.from({ length: N }, (_, i) => kabel(i))

const gezeichnet = (id: string, cables: ReturnType<typeof kabel>[]) => {
  const platz = strangPlaetze({ cables, equipment } as never, raster).get(id)!
  const c = cables.find((k) => k.id === id)!
  return legeAnfahrt({
    quelle: port(0, c.fromPortId, 'source'), quelleSeite: 'rechts',
    ziel: port(1, c.toPortId, 'target'), zielSeite: 'links',
    zwischen: platz.weg,
  })
}

type P = { x: number; y: number }
const ueberlappen = (a1: P, a2: P, b1: P, b2: P): boolean => {
  const waag = (p: P, q: P) => Math.abs(p.y - q.y) < 0.5
  const senk = (p: P, q: P) => Math.abs(p.x - q.x) < 0.5
  const schnitt = (u1: number, u2: number, v1: number, v2: number) =>
    Math.min(Math.max(u1, u2), Math.max(v1, v2)) - Math.max(Math.min(u1, u2), Math.min(v1, v2))
  if (waag(a1, a2) && waag(b1, b2) && Math.abs(a1.y - b1.y) < 0.5) return schnitt(a1.x, a2.x, b1.x, b2.x) > 0.5
  if (senk(a1, a2) && senk(b1, b2) && Math.abs(a1.x - b1.x) < 0.5) return schnitt(a1.y, a2.y, b1.y, b2.y) > 0.5
  return false
}

describe('strangPlaetze', () => {
  it('fasst acht Kabel zwischen demselben Geraetepaar zu einem Strang, Leitkabel in der Mitte', () => {
    const plaetze = strangPlaetze({ cables: achtKabel(), equipment } as never, raster)
    expect(plaetze.size).toBe(N)
    const p = plaetze.get('k0')!
    expect(p.leitId).toBe('k4')
    expect([...p.ids].sort()).toEqual(achtKabel().map((k) => k.id).sort())
  })

  it('legt die Adern auf der Strecke im Abstand von 3 px nebeneinander', () => {
    const cables = achtKabel()
    const qLeit = port(0, 'sb-out4', 'source')
    // Auf halbem Weg zur ersten Ecke (x = 300) liegt jede Ader auf ihrer Spur.
    const spuren = cables.map((c) => {
      const w = gezeichnet(c.id, cables)
      const s = w.findIndex((p, i) => i > 0 && w[i - 1].x <= 300 && p.x >= 300 && Math.abs(p.y - w[i - 1].y) < 0.5)
      return w[s].y - qLeit.y
    })
    expect(spuren).toEqual(cables.map((_, i) => (i - 4) * STRANG_ABSTAND))
  })

  it('beginnt und endet jede Ader an ihrer eigenen Buchse, ohne eine andere zu ueberdecken', () => {
    const cables = achtKabel()
    const wege = cables.map((c) => gezeichnet(c.id, cables))
    cables.forEach((c, i) => {
      expect(wege[i][0]).toEqual(port(0, c.fromPortId, 'source'))
      expect(wege[i][wege[i].length - 1]).toEqual(port(1, c.toPortId, 'target'))
    })
    for (let a = 0; a < wege.length; a += 1)
      for (let b = a + 1; b < wege.length; b += 1)
        for (let i = 0; i < wege[a].length - 1; i += 1)
          for (let j = 0; j < wege[b].length - 1; j += 1)
            expect(ueberlappen(wege[a][i], wege[a][i + 1], wege[b][j], wege[b][j + 1]), `k${a}/k${b}`).toBe(false)
  })

  it('laesst ein von Hand anders gelegtes Kabel auf seinem Weg', () => {
    const q = port(0, 'sb-out2', 'source')
    const cables = achtKabel()
    cables[2] = kabel(2, [{ x: 300, y: q.y }, { x: 300, y: -500 }, { x: 860, y: -500 }])
    const plaetze = strangPlaetze({ cables, equipment } as never, raster)
    expect(plaetze.has('k2')).toBe(false)
    expect(plaetze.get('k0')!.ids).toHaveLength(N - 1)
  })

  it('braucht mindestens drei Kabel und laesst Off-Page und andere Fuehrungen aus', () => {
    expect(strangPlaetze({ cables: [kabel(0), kabel(1)], equipment } as never, raster).size).toBe(0)
    const cables = [kabel(0), kabel(1), { ...kabel(2), routing: 'curved' }, { ...kabel(3), offPage: true }]
    expect(strangPlaetze({ cables, equipment } as never, raster).size).toBe(0)
  })

  it('wartet auf den gespeicherten Weg des Leitkabels', () => {
    const cables = achtKabel()
    cables[4] = { ...cables[4], waypoints: undefined as never }
    expect(strangPlaetze({ cables, equipment } as never, raster).size).toBe(0)
  })
})

describe('imFaecher', () => {
  it('meint an der Buchse die Ader, auf der Strecke den Strang', () => {
    const p = strangPlaetze({ cables: achtKabel(), equipment } as never, raster).get('k0')!
    expect(imFaecher(p, { x: p.quelle.x + 10, y: p.quelle.y })).toBe(true)
    expect(imFaecher(p, { x: p.ziel.x - 10, y: p.ziel.y })).toBe(true)
    expect(imFaecher(p, { x: 300, y: p.quelle.y + 40 })).toBe(false)
  })
})

describe('strangPlatzVon', () => {
  it('behaelt das Objekt, wenn sich am Strang nichts aendert — sonst zeichnet jede Ader neu', () => {
    const cables = achtKabel()
    const a = strangPlatzVon({ cables, equipment } as never, raster, 'k1')
    const b = strangPlatzVon({ cables: [...cables, { ...kabel(8), toEquipmentId: 'sb', toPortId: 'sb-in0' }], equipment } as never, raster, 'k1')
    expect(a).toBeDefined()
    expect(b).toBe(a)
  })
})
