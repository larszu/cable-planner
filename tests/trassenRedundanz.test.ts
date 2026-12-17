import { describe, it, expect } from 'vitest'
import { runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import { gemeinsameVersorgung, gemeinsameWege } from '../src/renderer/lib/trassenRedundanz'

const eq = (id: string) => ({ id, name: id, inputs: [], outputs: [], x: 0, y: 0, width: 1, height: 1 }) as never
const cab = (id: string, a: string, b: string, extra: object = {}) =>
  ({ id, fromEquipmentId: a, toEquipmentId: b, fromPortId: `${id}f`, toPortId: `${id}t`, layer: 'network', ...extra }) as never

describe('A/B durch dieselbe Trasse (#1354)', () => {
  const geraete = [eq('d'), eq('s1'), eq('s2')]
  it('meldet zwei Netzkabel in derselben Trasse', () => {
    const w = gemeinsameWege(geraete, [cab('c1', 'd', 's1', { pathway: 'T1' }), cab('c2', 'd', 's2', { pathway: 't1' })])
    expect(w).toHaveLength(1)
    expect(w[0].kabelIds).toEqual(['c1', 'c2'])
  })
  it('meldet gleichen Kabelweg, schweigt bei getrennten oder unbekannten Wegen', () => {
    const wege = [{ id: 'k', name: 'Rinne', punkte: [] }]
    expect(gemeinsameWege(geraete, [cab('c1', 'd', 's1', { kabelwegId: 'k' }), cab('c2', 'd', 's2', { kabelwegId: 'k' })], wege)).toHaveLength(1)
    expect(gemeinsameWege(geraete, [cab('c1', 'd', 's1', { pathway: 'A' }), cab('c2', 'd', 's2', { pathway: 'B' })])).toHaveLength(0)
    expect(gemeinsameWege(geraete, [cab('c1', 'd', 's1'), cab('c2', 'd', 's2')])).toHaveLength(0)
  })
  it('meldet gleiche Stromquelle beider Switche', () => {
    const g = [...geraete, eq('pdu')]
    const c = [cab('c1', 'd', 's1'), cab('c2', 'd', 's2'), cab('p1', 's1', 'pdu', { layer: 'power' }), cab('p2', 's2', 'pdu', { layer: 'power' })]
    expect(gemeinsameVersorgung(g, c)).toHaveLength(1)
    const c2 = [...c.slice(0, 3), cab('p2', 's2', 'pdu2', { layer: 'power' })]
    expect(gemeinsameVersorgung([...g, eq('pdu2')], c2)).toHaveLength(0)
  })
  it('erscheint als Warnung im Plan-Check', () => {
    const r = runDrawingChecks({ equipment: geraete, cables: [cab('c1', 'd', 's1', { pathway: 'T' }), cab('c2', 'd', 's2', { pathway: 'T' })] })
    expect(r.findings.some((f) => f.id.startsWith('ab-same-path') && f.severity === 'warning')).toBe(true)
  })
})
