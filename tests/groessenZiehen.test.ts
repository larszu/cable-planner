import { describe, expect, it } from 'vitest'
import { ziehe, type Rechteck } from '../src/renderer/lib/groessenZiehen'
import { computeEquipmentLayout, kastenMass } from '../src/renderer/lib/equipmentLayout'
import { rasterAus } from '../src/renderer/lib/raster'
import type { EquipmentItem } from '../src/renderer/types/equipment'

// #1423 — Rahmen und Geraete ziehen sich mit EINER Rechnung. Was hier
// steht, gilt fuer beide Knoten: gegenueberliegende Kante bleibt, die bewegte
// rastet absolut ein, Shift haelt das Verhaeltnis, Grenzen halten.

const start: Rechteck = { x: 110, y: 220, breite: 220, hoehe: 110 }
const frei = { grenzen: { minBreite: 44, minHoehe: 44 }, raster: 11, proportional: false }

describe('ziehe — gemeinsame Geometrie', () => {
  it('rechts ziehen: links bleibt, Breite rastet auf das Raster', () => {
    const r = ziehe(start, 'right', 30, 999, frei)
    expect(r.x).toBe(110)
    expect(r.y).toBe(220)
    expect(r.hoehe).toBe(110)
    expect((r.x + r.breite) % 11).toBe(0)
    expect(r.breite).toBe(253)
  })

  it('links ziehen: rechte Kante bleibt stehen', () => {
    const r = ziehe(start, 'left', -40, 0, frei)
    expect(r.x + r.breite).toBe(start.x + start.breite)
    expect(r.x % 11).toBe(0)
    expect(r.breite).toBeGreaterThan(start.breite)
  })

  it('oben links: untere rechte Ecke bleibt', () => {
    const r = ziehe(start, 'top-left', 22, 22, frei)
    expect(r.x + r.breite).toBe(330)
    expect(r.y + r.hoehe).toBe(330)
    expect(r.breite).toBe(198)
    expect(r.hoehe).toBe(88)
  })

  it('Mindestgroesse haelt — auch am linken Griff ohne Wegwandern', () => {
    const r = ziehe(start, 'top-left', 1000, 1000, frei)
    expect(r.breite).toBe(44)
    expect(r.hoehe).toBe(44)
    expect(r.x + r.breite).toBe(330)
    expect(r.y + r.hoehe).toBe(330)
  })

  it('ohne Raster frei', () => {
    const r = ziehe(start, 'bottom-right', 7, 3, { ...frei, raster: 0 })
    expect(r).toEqual({ x: 110, y: 220, breite: 227, hoehe: 113 })
  })

  it('Shift haelt das Seitenverhaeltnis an Ecke und Kante', () => {
    const ecke = ziehe(start, 'bottom-right', 220, 10, { ...frei, proportional: true })
    expect(ecke.breite / ecke.hoehe).toBeCloseTo(2, 2)
    expect(ecke.breite).toBe(440)
    const kante = ziehe(start, 'bottom', 0, 55, { ...frei, proportional: true })
    expect(kante.breite / kante.hoehe).toBeCloseTo(2, 2)
    expect(kante.hoehe).toBe(165)
  })

  it('Shift klemmt an Min und Max, ohne das Verhaeltnis zu brechen', () => {
    const g = { minBreite: 110, minHoehe: 55, maxBreite: 440, maxHoehe: 220 }
    const klein = ziehe(start, 'bottom-right', -500, -500, { grenzen: g, raster: 11, proportional: true })
    expect(klein).toMatchObject({ breite: 110, hoehe: 55 })
    const gross = ziehe(start, 'bottom-right', 5000, 5000, { grenzen: g, raster: 11, proportional: true })
    expect(gross).toMatchObject({ breite: 440, hoehe: 220 })
  })
})

const geraet = (extra: Partial<EquipmentItem> = {}): EquipmentItem =>
  ({
    id: 'eq-1',
    name: 'Device 1',
    category: 'Other',
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    inputs: [0, 1, 2].map((i) => ({ id: `in${i}`, name: `In ${i}`, type: 'BNC', connectorType: 'BNC', direction: 'in' })),
    outputs: [0, 1].map((i) => ({ id: `out${i}`, name: `Out ${i}`, type: 'BNC', connectorType: 'BNC', direction: 'out' })),
    ...extra,
  }) as EquipmentItem

describe('Geraete-Kasten (boxWidth/boxHeight)', () => {
  const raster = rasterAus(11)
  const innen = computeEquipmentLayout(geraet(), undefined, raster)

  it('ohne Kasten unveraendert', () => {
    expect(kastenMass(220, undefined, 11)).toBe(220)
  })

  it('nie kleiner als der Inhalt — die Ports bleiben lesbar', () => {
    const l = computeEquipmentLayout(geraet({ boxWidth: 10, boxHeight: 10 }), undefined, raster)
    expect(l.width).toBe(innen.width)
    expect(l.height).toBe(innen.height)
  })

  it('groesser gezogen: Kasten gilt, auf das Raster gerundet', () => {
    const l = computeEquipmentLayout(geraet({ boxWidth: innen.width + 30, boxHeight: innen.height + 50 }), undefined, raster)
    expect(l.width % 11).toBe(0)
    expect(l.height % 11).toBe(0)
    expect(l.width).toBeGreaterThanOrEqual(innen.width + 30)
    expect(l.height).toBeGreaterThanOrEqual(innen.height + 50)
  })

  it('Buchsen bleiben auf dem Gitter und an ihrer Reihe; rechts an der neuen Kante', () => {
    const eq = geraet({ x: 33, y: 44, boxWidth: innen.width + 40, boxHeight: innen.height + 40 })
    const l = computeEquipmentLayout(eq, undefined, raster)
    const vorher = computeEquipmentLayout({ ...eq, boxWidth: undefined, boxHeight: undefined }, undefined, raster)
    for (const p of ['in0', 'in1', 'in2']) {
      const a = l.portPos(p, 'target')!
      expect(a).toEqual(vorher.portPos(p, 'target'))
    }
    for (const p of ['out0', 'out1']) {
      const a = l.portPos(p, 'source')!
      expect(a.x).toBe(eq.x + l.width)
      expect(a.x % 11).toBe(0)
      expect(a.y).toBe(vorher.portPos(p, 'source')!.y)
    }
  })

  it('Beim Laden: unbrauchbare Kasten-Werte fallen weg', async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    useProjectStore.getState().loadProject({
      metadata: { name: 'Kasten' },
      cables: [],
      canvasState: { x: 0, y: 0, zoom: 1 },
      equipment: [
        { ...geraet(), id: 'a', boxWidth: 300.4, boxHeight: -5 },
        { ...geraet(), id: 'b', boxWidth: 'breit' as never, boxHeight: Number.NaN },
        { ...geraet(), id: 'c' },
      ],
    } as never)
    const eq = useProjectStore.getState().project.equipment
    const von = (id: string) => eq.find((e) => e.id === id)!
    expect(von('a').boxWidth).toBe(300)
    expect('boxHeight' in von('a')).toBe(false)
    expect('boxWidth' in von('b')).toBe(false)
    expect('boxHeight' in von('b')).toBe(false)
    expect('boxWidth' in von('c')).toBe(false)
  })
})
