import { describe, expect, it, vi } from 'vitest'
import { normalizeHints } from '../src/renderer/lib/aiPortFrage'
import { leseFotoAntwort } from '../src/renderer/lib/fotoPortErkennung'
import { fuehreSchreibwerkzeugAus, type Aktionen } from '../src/renderer/lib/mcpSchreiben'
import { PORT_EXPANSION_BUDGET, portCount, validatePortExpansion } from '../src/renderer/lib/portResourceBudget'
import type { CablePlannerProject } from '../src/renderer/types/project'

const raw = (direction: 'in' | 'out', count: number) => ({ direction, count, connector: 'BNC', label: 'SDI', sure: true })
const mcp = (counts: number[]) => {
  const equipment: { inputs: unknown[] }[] = []
  const a = {
    addKnownCategories: vi.fn(),
    addEquipment: (g: { inputs: unknown[] }) => void equipment.push(g),
    naechsterPlatz: () => ({ x: 0, y: 0 }),
    aktuell: () => ({ equipment }),
    letzteKabelwahl: () => ({}),
  } as unknown as Aktionen
  const p = { metadata: { name: 'test' }, equipment: [], cables: [] } as unknown as CablePlannerProject
  const result = fuehreSchreibwerkzeugAus(p, a, 'create_device', { name: 'Router', portGroups: counts.map((count) => raw('in', count)) })
  return { equipment, result }
}

describe('explicit resource budget for automatic port expansion', () => {
  it('keeps large practical router counts unchanged through all three providers', () => {
    expect(normalizeHints([raw('in', 1152), raw('out', 1152)]).map((p) => p.count)).toEqual([1152, 1152])
    expect(leseFotoAntwort(JSON.stringify({ ports: [raw('in', 576), raw('out', 576)] })).ports.map((p) => p.count)).toEqual([576, 576])
    expect(mcp([1152]).equipment[0].inputs).toHaveLength(1152)
  })
  it('rejects invalid/suspicious counts, never clips them to a plausible-looking number', () => {
    for (const count of [Infinity, NaN, -1, 0, 3.5, 10 ** 30, PORT_EXPANSION_BUDGET + 1]) {
      expect(() => portCount(count)).toThrow('Invalid port count')
      expect(() => normalizeHints([raw('in', count)])).toThrow('Invalid port count')
      expect(mcp([count]).equipment).toHaveLength(0)
    }
    expect(() => leseFotoAntwort('{"ports":[{"count":1e300}]}')).toThrow('Invalid port count')
  })
  it('rejects aggregate over-budget groups before allocations, even when each count is valid', () => {
    const half = PORT_EXPANSION_BUDGET / 2
    expect(() => validatePortExpansion([half, half, 1])).toThrow('Too many ports')
    expect(() => normalizeHints([raw('in', half), raw('out', half + 1)])).toThrow('Too many ports')
    expect(() => leseFotoAntwort(JSON.stringify({ ports: [raw('in', half), raw('out', half + 1)] }))).toThrow('Too many ports')
    expect(mcp([half, half + 1]).equipment).toHaveLength(0)
  })
})
