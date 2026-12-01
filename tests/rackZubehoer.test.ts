import { describe, expect, it } from 'vitest'
import { passiveTemplates } from '../src/renderer/lib/passiveCatalog'
import { accessoryCounts } from '../src/renderer/lib/rackCaseTypes'
import { toPlacement } from '../src/renderer/components/Rack/rackBuilderHelpers'

describe('#1351 rack accessories', () => {
  const acc = passiveTemplates.filter((t) => t.category === 'Rack accessories')
  it('offers drawers 1-4 RU, keyboard drawer, work surface, shelves, with no invented depth', () => {
    expect(acc.filter((t) => t.rackAccessory === 'drawer').map((t) => t.rackUnits)).toEqual([1, 2, 3, 4])
    expect(acc.some((t) => t.rackAccessory === 'keyboardDrawer')).toBe(true)
    expect(acc.some((t) => t.rackAccessory === 'workSurface')).toBe(true)
    expect(acc.some((t) => t.isRackShelf)).toBe(true)
    for (const t of acc) { expect(t.depthMm).toBeUndefined(); expect(t.isRackDevice).toBe(true) }
  })
  it('counts from the populated rack and carries the marker to the placement', () => {
    const tpl = acc.find((t) => t.rackAccessory === 'drawer' && t.rackUnits === 3)!
    const p = toPlacement(tpl, 1)
    expect(p.rackAccessory).toBe('drawer')
    expect(p.rackUnits).toBe(3)
    expect(accessoryCounts([p, p, { isRackShelf: true }])).toMatchObject({ drawers: 2, shelves: 1 })
  })
})
