import { describe, expect, it } from 'vitest'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { CablePlannerProject } from '../src/renderer/types/project'

// #1382 — Umstecken aendert den Kabeltyp nur, wenn der neue Port einen
// anderen Stecker hat. Gleicher Stecker: der Typ bleibt, wie er ist.
const port = (id: string, connectorType: string) => ({ id, name: id, type: connectorType, connectorType })
const projekt = (kabelTyp: string): CablePlannerProject =>
  ({
    metadata: { name: 'T' },
    equipment: [
      { id: 'a', name: 'A', inputs: [], outputs: [port('a-out', 'BNC'), port('a-hdmi', 'HDMI')] },
      { id: 'b', name: 'B', inputs: [port('b-1', 'BNC'), port('b-2', 'BNC')], outputs: [] },
    ],
    cables: [{ id: 'k', name: '', type: kabelTyp, length: 1, color: '#fff', fromEquipmentId: 'a', fromPortId: 'a-out', toEquipmentId: 'b', toPortId: 'b-1', notes: '' }],
  }) as unknown as CablePlannerProject

const umstecken = (kabelTyp: string, ziel: string, ende: 'source' | 'target' = 'target') => {
  useProjectStore.setState({ project: projekt(kabelTyp) })
  const { reconnectCable } = useProjectStore.getState()
  if (ende === 'source') reconnectCable('k', 'source', 'a', ziel)
  else reconnectCable('k', 'target', 'b', ziel)
  return useProjectStore.getState().project.cables[0].type
}

describe('reconnectCable und Kabeltyp', () => {
  it('behaelt den Typ bei gleichem Stecker', () => {
    expect(umstecken('Custom', 'b-2')).toBe('Custom')
  })
  it('folgt dem neuen Stecker, wenn er sich aendert', () => {
    expect(umstecken('BNC', 'a-hdmi', 'source')).toBe('HDMI')
  })
})
