import { describe, expect, it } from 'vitest'
import { presetFromBlackBoxRack, presetFromDraft } from '../src/renderer/lib/rackPreset'
import { draftFromPreset, normalizeDraft } from '../src/renderer/components/Rack/rackBuilderHelpers'
import {
  addBay,
  bayOffsetsMm,
  moveToBay,
  rackBays,
  rackSetSummary,
  removeBay,
  updateBay,
} from '../src/renderer/lib/rackSet'
import type { RackDraft, RackPlacementDraft } from '../src/renderer/components/Rack/rackBuilderTypes'
import type { GroupPreset } from '../src/renderer/types/equipment'

// #1351 — Mehrere Racks nebeneinander als ein Set.
//
// Ein Set ist kein zweites Rack-Modell, sondern der bestehende Draft mit einer
// Liste `bays`; jedes Geraet nennt sein Rack per Index. Ein einzelnes Rack hat
// KEIN `bays` — gespeicherte Racks von vorher lesen sich unveraendert, und wer
// Sets nicht kennt, sieht ein Rack, in das alles passt.

const place = (id: string, startUnit: number, over: Partial<RackPlacementDraft> = {}): RackPlacementDraft => ({
  id,
  templateName: 'T',
  name: `Gerät ${id}`,
  category: 'Sonstiges',
  startUnit,
  rackUnits: 2,
  inputs: [{ id: `${id}-i`, name: 'IN', type: 'port', connectorType: 'BNC' }],
  outputs: [{ id: `${id}-o`, name: 'OUT', type: 'port', connectorType: 'BNC' }],
  isRackDevice: true,
  ...over,
}) as unknown as RackPlacementDraft

const single = (): RackDraft => ({
  rackName: 'Regie',
  totalUnits: 24,
  depthMm: 600,
  viewMode: 'front',
  placements: [place('a', 1), place('b', 5)],
  internalCables: [],
})

describe('Rack-Set: Modell', () => {
  it('ein einzelnes Rack ist ein Set aus einem Rack und traegt kein bays', () => {
    const d = single()
    expect(rackBays(d)).toEqual([{ name: 'Regie', totalUnits: 24, depthMm: 600 }])
    expect(presetFromDraft(d).rack).not.toHaveProperty('bays')
    expect(presetFromDraft(d).rack!.placements.every((p) => !('bay' in p))).toBe(true)
  })

  it('ein zweites Rack uebernimmt Hoehe und Tiefe des aktiven', () => {
    const d = addBay(single())
    expect(d.bays).toEqual([
      { name: 'Rack 1', totalUnits: 24, depthMm: 600 },
      { name: 'Rack 2', totalUnits: 24, depthMm: 600 },
    ])
  })

  it('totalUnits/depthMm bleiben beim groessten Rack, damit alte Leser alles unterbringen', () => {
    const d = updateBay(addBay(single()), 1, { totalUnits: 42, depthMm: 1000 })
    expect(d.totalUnits).toBe(42)
    expect(d.depthMm).toBe(1000)
    expect(rackBays(d)[0].totalUnits).toBe(24)
  })

  it('Rack entfernen nimmt Geraete und deren Kabel mit und rueckt rechts nach', () => {
    let d = addBay(addBay(single()))
    d = { ...d, placements: [...d.placements, place('c', 1, { bay: 1 }), place('e', 1, { bay: 2 })] }
    d = {
      ...d,
      internalCables: [
        { fromPlacementId: 'a', fromPortName: 'OUT', toPlacementId: 'c', toPortName: 'IN', name: 'x', type: 'SDI', length: 2 },
        { fromPlacementId: 'a', fromPortName: 'OUT', toPlacementId: 'e', toPortName: 'IN', name: 'y', type: 'SDI', length: 2 },
      ],
    }
    const r = removeBay(d, 1)
    expect(r.placements.map((p) => p.id)).toEqual(['a', 'b', 'e'])
    expect(r.placements.find((p) => p.id === 'e')!.bay).toBe(1)
    expect(r.internalCables.map((c) => c.name)).toEqual(['y'])
  })

  it('bleibt ein Rack uebrig, ist es wieder ein einfaches Rack ohne bay-Felder', () => {
    let d = updateBay(addBay(single()), 1, { totalUnits: 12 })
    d = moveToBay(d, 'b', 1)
    const r = removeBay(d, 0)
    expect(r.bays).toBeUndefined()
    expect(r.totalUnits).toBe(12)
    expect(r.placements.map((p) => [p.id, p.bay])).toEqual([['b', undefined]])
  })

  it('normalizeDraft repariert ein Set aus einem Rack und Geraete jenseits des letzten Racks', () => {
    const broken = { ...single(), bays: [{ name: 'X', totalUnits: 24 }] } as RackDraft
    expect(normalizeDraft(broken).bays).toBeUndefined()
    const out = normalizeDraft({ ...addBay(single()), placements: [place('z', 1, { bay: 7 })] })
    expect(out.placements[0].bay).toBe(1)
  })

  it('Racks stehen links nach rechts mit Fuge', () => {
    const [a, b, c] = bayOffsetsMm(3)
    expect(a).toBe(0)
    expect(b - a).toBeGreaterThan(482.6)
    expect(c - b).toBeCloseTo(b - a)
  })

  it('Kurzbeschreibung fuer Bibliothek und Export', () => {
    expect(rackSetSummary({ totalUnits: 42 })).toBe('42 U')
    expect(rackSetSummary({ totalUnits: 42, bays: [{ totalUnits: 42 }, { totalUnits: 42 }] })).toBe('2 × 42 U')
    expect(rackSetSummary({ totalUnits: 42, bays: [{ totalUnits: 42 }, { totalUnits: 24 }] })).toBe('42 U + 24 U')
  })
})

describe('Rack-Set: Speichern, Oeffnen, Platzieren', () => {
  const setDraft = (): RackDraft => {
    let d = addBay(single())
    d = updateBay(d, 1, { name: 'Audio', totalUnits: 12 })
    d = { ...d, placements: [...d.placements, place('c', 3, { bay: 1 })] }
    d.internalCables = [
      { fromPlacementId: 'a', fromPortName: 'OUT', toPlacementId: 'c', toPortName: 'IN', name: 'quer', type: 'SDI', length: 3 },
    ]
    return d
  }

  it('Hin und zurueck behaelt Racks, Zuordnung und das Kabel zwischen zwei Racks', () => {
    const preset = presetFromDraft(setDraft())
    expect(preset.rack!.bays).toEqual([
      { name: 'Rack 1', totalUnits: 24, depthMm: 600 },
      { name: 'Audio', totalUnits: 12, depthMm: 600 },
    ])
    // Rack fuer Rack sortiert: das Geraet in „Audio" steht hinter denen in Rack 1,
    // auch wenn es weiter oben haengt.
    expect(preset.items.map((i) => i.name)).toEqual(['Gerät a', 'Gerät b', 'Gerät c'])
    expect(preset.rack!.placements[2].bay).toBe(1)
    expect(preset.items[2].offsetX).toBeGreaterThan(preset.items[0].offsetX)
    expect(preset.cables).toHaveLength(1)

    const back = normalizeDraft(draftFromPreset(preset))
    expect(back.bays?.map((b) => b.name)).toEqual(['Rack 1', 'Audio'])
    expect(back.placements.map((p) => p.bay ?? 0)).toEqual([0, 0, 1])
    expect(back.internalCables).toHaveLength(1)
  })

  it('auf dem Canvas bekommt jedes Rack eine eigene Rack-Instanz mit Set-Namen', async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    const preset = presetFromDraft({ ...setDraft(), rackName: 'Ü-Wagen' })
    useProjectStore.setState({ groupPresets: [preset] })
    const before = useProjectStore.getState().project.equipment.length
    useProjectStore.getState().placeGroupPreset(preset.id, 0, 0)
    const placed = useProjectStore.getState().project.equipment.slice(before)
    const ids = new Set(placed.map((e) => e.rackInstanceId))
    expect(ids.size).toBe(2)
    expect(new Set(placed.map((e) => e.rackInstanceLabel))).toEqual(new Set(['Ü-Wagen · Rack 1', 'Ü-Wagen · Audio']))
  })

  it('Black-Box-Rack: „Rack bearbeiten" baut das Set wieder auf', async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    const preset = presetFromDraft(setDraft())
    useProjectStore.setState({ groupPresets: [preset] })
    useProjectStore.getState().insertBlackBoxRack(preset.id, 0, 0)
    const eq = useProjectStore.getState().project.equipment.find((e) => e.rackInternalSnapshot)!
    const rebuilt = presetFromBlackBoxRack(eq, 'neu', 'Set') as GroupPreset
    expect(rebuilt.rack!.bays?.map((b) => b.name)).toEqual(['Rack 1', 'Audio'])
    expect(rebuilt.rack!.placements.map((p) => p.bay ?? 0)).toEqual([0, 0, 1])
  })
})
