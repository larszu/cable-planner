import { describe, expect, it } from 'vitest'
import { RACK_CASE_TYPES, maxDiagonal169Inch, rackCaseType } from '../src/renderer/lib/rackCaseTypes'
import { addBay, applyCaseType, rackBays } from '../src/renderer/lib/rackSet'
import { presetFromDraft, presetFromBlackBoxRack } from '../src/renderer/lib/rackPreset'
import { draftFromPreset } from '../src/renderer/components/Rack/rackBuilderHelpers'
import type { RackDraft } from '../src/renderer/components/Rack/rackBuilderTypes'
import caseTypesSrc from '../src/renderer/lib/rackCaseTypes.ts?raw'

// #1351 — Ein Case ist ein Rack-Set mit Gehaeusetyp. Die Masse stammen von
// veroeffentlichten Produktseiten; jeder Typ nennt seine Quelle, und was die
// Quelle nicht nennt, bleibt leer statt geraten.

const draft = (): RackDraft => ({
  rackName: 'Flypack',
  totalUnits: 42,
  depthMm: 800,
  viewMode: 'front',
  placements: [],
  internalCables: [],
})

describe('Case-Typen: Katalog', () => {
  it('jeder Typ hat eine Quelle mit URL und Artikelnummer', () => {
    for (const c of RACK_CASE_TYPES) {
      expect(c.source.url).toMatch(/^https:\/\//)
      expect(c.source.sku).not.toBe('')
      // Die Quelle steht im Quelltext neben den Zahlen, nicht nur im Objekt.
      expect(caseTypesSrc).toContain(c.source.url)
    }
  })

  it('Zollwerte der Quellen sind richtig umgerechnet', () => {
    const shock = rackCaseType('shockRack')!
    expect(shock.rackUnits).toBe(12)
    expect(shock.railDepthMm).toBeCloseTo(520.7, 1)
    expect(shock.outer.widthMm).toBeCloseTo(609.6, 1)
    expect(shock.outer.depthMm).toBeCloseTo(762, 1)
    expect(shock.outer.heightMm).toBeCloseTo(860.4, 1)
  })

  it('Compact-Station: Schienentiefe 17.25″; Flypack ohne Deckelmasse bleibt leer', () => {
    expect(rackCaseType('compactWorkstation')!.railDepthMm).toBeCloseTo(438.15, 2)
    expect(rackCaseType('flypackWorkstation')!.monitorLid).toBeUndefined()
  })

  it('Armor WS-FP2-S: zwei Schaechte mit 10 HE in einem Case', () => {
    const a = rackCaseType('armorWorkstation')!
    expect([a.rackUnits, a.baysPerCase, a.railDepthMm]).toEqual([10, 2, 619.6])
    expect(a.outer).toEqual({ widthMm: 1200, depthMm: 800, heightMm: 1060.2 })
    const d = applyCaseType(draft(), 'armorWorkstation')
    expect(rackBays(d).map((b) => [b.totalUnits, b.depthMm])).toEqual([[10, 620], [10, 620]])
    expect(rackBays(applyCaseType(addBay(addBay(draft())), 'armorWorkstation'))).toHaveLength(4)
  })

  it('Monitordeckel: groesstes 16:9-Panel aus der nutzbaren Flaeche', () => {
    // 21.25″ breit begrenzt: 21.25 · √(16²+9²)/16 ≈ 24.38″
    expect(maxDiagonal169Inch(rackCaseType('compactWorkstation')!.monitorLid!)).toBe(24.3)
  })
})

describe('Case-Typen: am Rack-Set', () => {
  it('jedes Rack des Sets wird ein Case: Hoehe und Schienentiefe folgen dem Typ', () => {
    const d = applyCaseType(addBay(draft()), 'shockRack')
    expect(d.enclosure).toBe('shockRack')
    expect(rackBays(d).map((b) => [b.totalUnits, b.depthMm])).toEqual([
      [12, 521],
      [12, 521],
    ])
  })

  it('Compact-Station: Hoehe und Schienentiefe folgen dem Typ', () => {
    const d = applyCaseType(draft(), 'compactWorkstation')
    expect(d.totalUnits).toBe(9)
    expect(d.depthMm).toBe(438)
  })

  it('zurueck auf offenes Rack nimmt nur das Gehaeuse weg', () => {
    const d = applyCaseType(applyCaseType(draft(), 'shockRack'), undefined)
    expect(d.enclosure).toBeUndefined()
    expect(d.totalUnits).toBe(12)
  })

  it('der Gehaeusetyp ueberlebt Speichern, Oeffnen und den Black-Box-Rueckbau', async () => {
    const d = applyCaseType(draft(), 'flypackWorkstation')
    d.placements = [
      {
        id: 'a', templateName: 'T', name: 'Gerät', category: 'X', startUnit: 1, rackUnits: 1,
        inputs: [], outputs: [], isRackDevice: true,
      },
    ]
    const preset = presetFromDraft(d)
    expect(preset.rack!.enclosure).toBe('flypackWorkstation')
    expect(draftFromPreset(preset).enclosure).toBe('flypackWorkstation')

    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    useProjectStore.setState({ groupPresets: [preset] })
    useProjectStore.getState().insertBlackBoxRack(preset.id, 0, 0)
    const eq = useProjectStore.getState().project.equipment.find((e) => e.rackInternalSnapshot?.enclosure)!
    expect(presetFromBlackBoxRack(eq, 'x', 'y')!.rack!.enclosure).toBe('flypackWorkstation')
  })
})
