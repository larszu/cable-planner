import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { BulkConnectDialog } from '../src/renderer/components/Canvas/BulkConnectDialog'
import { cableCatalog } from '../src/renderer/types/cableSpec'
import { planBulkConnect, signalPaare } from '../src/renderer/lib/bulkConnect'
import { projectHistory } from '../src/renderer/store/projectHistory'
import { useProjectStore } from '../src/renderer/store/projectStore'
import { useUiStore } from '../src/renderer/store/uiStore'
import type { EquipmentItem, Port } from '../src/renderer/types/equipment'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const port = (id: string): Port => ({ id, name: 'SDI', type: 'BNC', connectorType: 'BNC' })
const source: EquipmentItem = {
  id: 'da', name: 'DA', category: 'Video', type: 'DA', x: 0, y: 0,
  inputs: [], outputs: ['out1', 'out2', 'out3'].map(port),
}
const monitor = (id: string): EquipmentItem => ({
  ...source, id, name: id, inputs: ['in1', 'in2'].map(port), outputs: [],
})

describe('Mehrere Kabel verbinden (#1581)', () => {
  it('begrenzt den Bereich schon bei nur einer zu kurzen Seite und nutzt IDs trotz gleicher Namen', () => {
    const target = { mode: 'range', device: monitor('A'), side: 'inputs', start: 2, count: 8 } as const
    const pairs = planBulkConnect(source.outputs, 2, target, new Set())
    expect(pairs.map((p) => [p.from.id, p.to.id])).toEqual([['out2', 'in2']])
    expect(planBulkConnect(source.outputs, 3, { ...target, start: 1 }, new Set())).toHaveLength(1)
  })

  it('überspringt entfernte Geräte und Ports ohne nachfolgende Zuordnungen zu verschieben', () => {
    const pairs = planBulkConnect(source.outputs, 1, {
      mode: 'distribution',
      devices: new Map([['A', monitor('A')], ['B', monitor('B')]]),
      inputs: [
        { equipmentId: 'C', portId: 'in1' },
        { equipmentId: 'A', portId: 'removed' },
        { equipmentId: 'B', portId: 'in2' },
      ],
    }, new Set())
    expect(pairs.map((p) => [p.from.id, p.device.id, p.to.id])).toEqual([['out3', 'B', 'in2']])
  })

  it('verteilt in Auswahlreihenfolge, zeigt belegte Eingänge und legt alle freien Paare in einem Schritt an', async () => {
    const existing = {
      id: 'old', layer: 'video', name: 'SDI', type: 'BNC' as const, length: 1, color: '#000000', notes: '',
      fromEquipmentId: 'da', fromPortId: 'out2', toEquipmentId: 'A', toPortId: 'in1',
    }
    useProjectStore.setState({
      project: {
        ...useProjectStore.getState().project,
        equipment: [source, monitor('A'), monitor('B'), monitor('C')],
        cables: [existing],
      },
    })
    useUiStore.setState({ language: 'de' })
    useUiStore.getState().openBulkConnect('da', 'A')
    const cables = () => useProjectStore.getState().project.cables
    const root = createRoot(document.createElement('div'))
    const choose = async (label: string, value: string) => {
      const field = document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!
      await act(async () => {
        field.value = value
        field.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    const submit = () => document.querySelector<HTMLButtonElement>('footer button:last-child')!
    try {
      await act(async () => root.render(createElement(BulkConnectDialog)))
      expect(submit().textContent).toBe('1 Kabel erstellen')
      await act(async () => document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click())
      expect(submit().disabled).toBe(true)
      for (const id of ['B', 'A', 'C']) await choose('Zielgerät hinzufügen', id)
      expect(submit().textContent).toBe('3 Kabel erstellen')
      expect(document.querySelector<HTMLSelectElement>('select[aria-label="Eingang an A"]')!.value).toBe('in2')
      await choose('Eingang an A', 'in1')
      await choose('Eingang an C', 'in2')
      expect(document.body.textContent).toContain('Vorschau (2/3 Kabel)')
      expect(document.body.textContent).toContain('A · SDI (belegt, wird übersprungen)')
      expect(cables()).toEqual([existing])
      await act(async () => submit().click())
      expect(cables()).toMatchObject([
        existing,
        { fromPortId: 'out1', toEquipmentId: 'B', toPortId: 'in1', cableSpecId: 'sdi-3g' },
        { fromPortId: 'out3', toEquipmentId: 'C', toPortId: 'in2', type: 'BNC' },
      ])
      // Auf großen Plänen kann der erste automatische Kabelweg erst nach
      // Ablauf des 200-ms-Fensters in der History eintreffen.
      const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
      const grid = useUiStore.getState().gridSize
      const route = [{ x: 11 * grid, y: 7 * grid }]
      useProjectStore.getState().setCableWaypointsBatch(new Map([[cables()[1].id, route]]))
      projectHistory.undo()
      expect(cables()).toEqual([existing])
      projectHistory.redo()
      expect(cables()).toHaveLength(3)
      expect(cables()[1].waypoints).toEqual(route)
      // Ein von Hand verschobener Weg bleibt ein eigener Bearbeitungsschritt.
      useProjectStore.getState().updateCable(cables()[1].id, { waypoints: [{ x: grid, y: grid }] })
      projectHistory.undo()
      expect(cables()[1].waypoints).toEqual(route)
      clock.mockRestore()
    } finally {
      await act(async () => root.unmount())
    }
  })
})

it('ordnet freie Buchsen nach Signalstandard statt nach Reihenfolge zu', () => {
  const sdi = cableCatalog.find(c => c.id === 'sdi-3g')
  const hd = (id: string): Port => ({ ...port(id), standard: 'SDI-HD' })
  const g3 = (id: string): Port => ({ ...port(id), standard: 'SDI-3G' })
  const a = { ...source, outputs: [hd('1'), g3('2'), port('3'), hd('4')] }
  const b = { ...monitor('B'), inputs: [g3('1'), hd('2'), port('3'), {...hd('4'), connectorType: 'HDMI' as const}] }
  const paare = signalPaare(a, b, 1, 1, 5, sdi, [])
  expect(paare.map(p => [p.from.id, p.to.id])).toEqual([['1', '2'], ['2', '1']])
  expect(signalPaare(a, b, 2, 2, 1, sdi, []).map(p => p.from.id)).toEqual(['4'])
  expect(signalPaare(a, a, 1, 1, 1, sdi, [])).toHaveLength(0)
  expect(signalPaare(a, b, 1, 1, 5, cableCatalog.find(c => c.id === 'xlr-3pin-audio'), [])).toHaveLength(0)
  const kabel = { id:'k', type:'BNC' as const, color:'#000000', notes:'', name:'K',
    fromEquipmentId:'da', fromPortId:'2', toEquipmentId:'B', toPortId:'2' }
  expect(signalPaare(a, b, 1, 1, 5, sdi, [kabel])).toHaveLength(0)
})
