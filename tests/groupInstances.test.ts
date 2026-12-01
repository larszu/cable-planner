import { beforeEach, describe, expect, it } from 'vitest'
import { copiesBehind, groupCopies } from '../src/renderer/lib/groupInstances'
import type { EquipmentItem, Port } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'

// #1363 — Breakout 1–3: eine Gruppe mehrfach platziert, Aenderungen an einer
// Kopie gehen ueber „als Gruppe speichern" in die anderen.

const port = (id: string, name: string, connectorType = 'HDMI'): Port =>
  ({ id, name, type: 'port', connectorType }) as Port

const geraet = (id: string, name: string, x: number, extra: Partial<EquipmentItem> = {}): EquipmentItem =>
  ({ id, name, category: 'Video', inputs: [], outputs: [], x, y: 100, width: 200, height: 100, ...extra }) as EquipmentItem

const breakout = (): { equipment: EquipmentItem[]; cables: Cable[] } => ({
  equipment: [
    geraet('gw', 'Gateway', 100, { outputs: [port('gw-o', 'HDMI OUT')] }),
    geraet('mon', 'Display', 400, { inputs: [port('mon-i', 'HDMI IN')] }),
  ],
  cables: [
    {
      id: 'k1',
      name: 'HDMI',
      type: 'HDMI',
      color: '#111111',
      fromEquipmentId: 'gw',
      fromPortId: 'gw-o',
      toEquipmentId: 'mon',
      toPortId: 'mon-i',
      notes: '',
    } as Cable,
  ],
})

const store = async () => (await import('../src/renderer/store/projectStore')).useProjectStore

const dreiBreakouts = async () => {
  const useProjectStore = await store()
  useProjectStore.setState({ groupPresets: [] })
  useProjectStore.setState((s) => ({ project: { ...s.project, ...breakout(), locked: false } }))
  useProjectStore.getState().saveGroupPreset('Breakout', ['gw', 'mon'])
  const preset = useProjectStore.getState().groupPresets[0]
  useProjectStore.getState().placeGroupPreset(preset.id, 1000, 100)
  useProjectStore.getState().placeGroupPreset(preset.id, 2000, 100)
  return { useProjectStore, presetId: preset.id }
}

describe('Gruppe als Vorlage mehrfach einsetzen (#1363)', () => {
  beforeEach(() => localStorage.clear())

  it('die gespeicherte Auswahl und jede Platzierung sind Kopien derselben Gruppe', async () => {
    const { useProjectStore, presetId } = await dreiBreakouts()
    const p = useProjectStore.getState().project
    const kopien = groupCopies(p.equipment, presetId)
    expect(kopien.size).toBe(3)
    for (const liste of kopien.values()) expect(liste.map((e) => e.groupInstance!.index)).toEqual([0, 1])
    expect(p.cables).toHaveLength(3)
    expect(copiesBehind(p.equipment, p.cables, useProjectStore.getState().groupPresets[0])).toBe(0)
  })

  it('ein neuer Stand geht in die anderen Kopien: Anschluss, Geraet und Kabel', async () => {
    const { useProjectStore, presetId } = await dreiBreakouts()
    // Breakout 1 bekommt einen zweiten Ausgang und einen Lautsprecher daran.
    useProjectStore.setState((s) => ({
      project: {
        ...s.project,
        equipment: [
          ...s.project.equipment.map((e) =>
            e.id === 'gw' ? { ...e, outputs: [...e.outputs, port('gw-a', 'Audio OUT', 'XLR 3 Male')] } : e,
          ),
          geraet('ls', 'Speaker', 400, { y: 300, inputs: [port('ls-i', 'Audio IN', 'XLR 3 Female')] }),
        ],
        cables: [
          ...s.project.cables,
          { id: 'k2', name: 'Audio', type: 'XLR', color: '#222222', fromEquipmentId: 'gw', fromPortId: 'gw-a', toEquipmentId: 'ls', toPortId: 'ls-i', notes: '' } as Cable,
        ],
      },
    }))
    const kabelNachAussen = useProjectStore.getState().project.cables.length
    useProjectStore.getState().saveGroupPreset('Breakout', ['gw', 'mon', 'ls'])

    const st = useProjectStore.getState()
    expect(st.groupPresets).toHaveLength(1)
    expect(st.groupPresets[0].id).toBe(presetId)
    expect(st.groupPresets[0].items.map((i) => i.name)).toEqual(['Gateway', 'Display', 'Speaker'])
    expect(copiesBehind(st.project.equipment, st.project.cables, st.groupPresets[0])).toBe(2)

    expect(st.updateGroupCopies(presetId)).toBe(2)
    const p = useProjectStore.getState().project
    const kopien = [...groupCopies(p.equipment, presetId).values()]
    expect(kopien.map((k) => k.map((e) => e.name))).toEqual(Array(3).fill(['Gateway', 'Display', 'Speaker']))
    for (const k of kopien) expect(k[0].outputs.map((o) => o.name)).toEqual(['HDMI OUT', 'Audio OUT'])
    // Je Kopie zwei Kabel; das alte HDMI-Kabel hat den Tausch der Anschluesse ueberlebt.
    expect(p.cables).toHaveLength(kabelNachAussen + 2 * 1)
    expect(p.cables.filter((c) => c.name === 'HDMI')).toHaveLength(3)
    // Der neue Lautsprecher steht in jeder Kopie am selben Platz zum Gateway.
    for (const k of kopien) expect([k[2].x - k[0].x, k[2].y - k[0].y]).toEqual([300, 200])
    expect(copiesBehind(p.equipment, p.cables, useProjectStore.getState().groupPresets[0])).toBe(0)
  })

  it('Name, Position und Kabel nach aussen bleiben, und nichts wird geloescht', async () => {
    const { useProjectStore, presetId } = await dreiBreakouts()
    const zweite = [...groupCopies(useProjectStore.getState().project.equipment, presetId).values()][1]
    useProjectStore.setState((s) => ({
      project: {
        ...s.project,
        equipment: [
          ...s.project.equipment.map((e) => (e.id === zweite[1].id ? { ...e, name: 'Display Saal 2' } : e)),
          geraet('quelle', 'Laptop', 900, { outputs: [port('q-o', 'HDMI OUT')] }),
        ],
      },
    }))
    // In Breakout 1 kommt ein Eingang dazu; die Gruppe verliert dabei nichts.
    useProjectStore.setState((s) => ({
      project: {
        ...s.project,
        equipment: s.project.equipment.map((e) =>
          e.id === 'gw' ? { ...e, inputs: [port('gw-i', 'HDMI IN')] } : e,
        ),
      },
    }))
    useProjectStore.getState().saveGroupPreset('Breakout', ['gw', 'mon'])
    useProjectStore.getState().updateGroupCopies(presetId)
    const p = useProjectStore.getState().project
    const nachher = [...groupCopies(p.equipment, presetId).values()][1]
    expect(nachher[1].name).toBe('Display Saal 2')
    expect(nachher[0].x).toBe(zweite[0].x)
    expect(nachher[0].inputs.map((i) => i.name)).toEqual(['HDMI IN'])
    expect(p.equipment.some((e) => e.id === 'quelle')).toBe(true)
  })
})
