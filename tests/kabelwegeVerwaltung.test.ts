import { describe, expect, it } from 'vitest'
import { cableScheduleTable, pullListTable } from '../src/renderer/lib/installerLists'
import type { CablePlannerProject } from '../src/renderer/types/project'

const projekt = (): CablePlannerProject =>
  ({
    equipment: [],
    kabelwege: [{ id: 'w1', name: 'Traverse A', punkte: [{ x: 0, y: 0, hoeheM: 3 }] }],
    cables: [
      { id: 'c1', name: 'a', type: 'SDI', fromEquipmentId: 'x', toEquipmentId: 'y', fromPortId: '', toPortId: '', kabelwegId: 'w1' },
      { id: 'c2', name: 'b', type: 'SDI', fromEquipmentId: 'x', toEquipmentId: 'y', fromPortId: '', toPortId: '' },
      { id: 'c3', name: 'c', type: 'SDI', fromEquipmentId: 'x', toEquipmentId: 'y', fromPortId: '', toPortId: '', fuehrung3d: [{ x: 1, y: 1, hoeheM: 2 }] },
    ],
  }) as unknown as CablePlannerProject

describe('Laengenquelle in Listen (#1458)', () => {
  it('Ziehliste und Kabel-Schedule nennen die Herkunft der Laenge', () => {
    for (const t of [pullListTable(projekt()), cableScheduleTable(projekt())]) {
      const i = t.headers.indexOf('Längenquelle')
      expect(i).toBeGreaterThan(-1)
      expect(t.rows.map((r) => r[i])).toEqual(['Kabelweg Traverse A', 'Schaltbild (Untergrenze)', 'Eigene Stuetzpunkte'])
    }
  })
})
