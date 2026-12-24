import { describe, expect, it } from 'vitest'
import { RIG_CATALOG } from '../src/renderer/lib/rigCatalog'

describe('camera rig catalogue provenance', () => {
  it('carries documented sources without inventing port or load ratings', () => {
    expect(RIG_CATALOG).toHaveLength(49)
    expect(new Set(RIG_CATALOG.map(r => r.deviceTypeId)).size).toBe(49)
    expect(RIG_CATALOG.filter(r => r.template.manufacturerUrl)).toHaveLength(18)
    for (const { template: t } of RIG_CATALOG) {
      expect(t.portsUnknown).toBe(true)
      expect(t.inputs).toEqual([])
      expect(t.outputs).toEqual([])
      expect(t.notes).toContain('No load or clearance approval.')
      expect(t.notes).not.toMatch(/\bpayload\s+\d/i)
      if (!t.notes?.includes('camera weight per data sheet')) {
        expect(t.notes).toContain('camera weight not verified')
        expect(t.notes).not.toMatch(/\d+(?:\.\d+)?\s?kg\b/)
      }
    }
  })
  it('keeps stable identifiers and only the five explicitly documented weights', () => {
    const documented = RIG_CATALOG.filter(r => r.template.notes?.includes('camera weight per data sheet'))
    const values = documented.map(r => [r.deviceTypeId, r.template.notes?.match(/camera weight per data sheet (\d+) kg/)?.[1]])
    expect(values).toEqual([
      ['94eee811-1bae-555f-864e-baf41139f005', '13'],
      ['2f9c8a22-5315-5865-af16-d140b755056e', '35'],
      ['b8e2fccd-ecac-5d1f-bc90-d6019ffee4f8', '35'],
      ['313d004d-7448-5278-a4a7-5b33e0ee1328', '35'],
      ['6759e7c6-420f-5852-a99e-774e98770097', '10'],
    ])
    expect(documented.every(r => r.template.manufacturerUrl?.startsWith('https://'))).toBe(true)
    const generic = RIG_CATALOG.find(r => r.deviceTypeId === 'f98df453-540c-5027-8ce8-f9f71a5f13b9')!
    expect(generic.template.manufacturerUrl).toBeUndefined()
    expect(generic.template.notes).toContain('camera weight not verified')
  })
})
