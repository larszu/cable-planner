import { expect, it } from 'vitest'
import { trennstelle } from '../src/renderer/lib/trennstelle'
import { patchPanelCounterpart } from '../src/renderer/lib/patchPanel'
import { useProjectStore } from '../src/renderer/store/projectStore'
import { projectHistory } from '../src/renderer/store/projectHistory'
import type { Cable } from '../src/renderer/types/cable'

const kabel: Cable = {
  id: 'k', name: 'Kamera', type: 'BNC', standard: 'SDI-3G', layer: 'video', length: 10,
  fromEquipmentId: 'cam', fromPortId: 'a', toEquipmentId: 'mix', toPortId: 'b',
  notes: 'Prüfen', color: '#334455', cableNumber: '17',
  waypoints: [{ x: 99, y: 0 }, { x: 605, y: 0 }],
}
const weg = [{ x: 0, y: 0 }, { x: 700, y: 0 }]
const punkt = { x: 400, y: 3 }

it('teilt am gewählten Punkt und erhält beide Endpunkte, Knicke und die Gesamtlänge', () => {
  const { geraet, vor, nach } = trennstelle(kabel, punkt, weg, 'Bühne', 3.2, 'pp', 'k2')!
  expect(geraet).toMatchObject({ name: 'Bühne', x: 320, y: -42, isPatchPanel: true })
  expect(vor).toMatchObject({ id:'k', length:3.2, fromPortId:'a', toEquipmentId:'pp', cableNumber:'17', waypoints:[kabel.waypoints![0]] })
  expect(nach).toMatchObject({ id:'k2', length:6.8, toPortId:'b', fromEquipmentId:'pp', waypoints:[kabel.waypoints![1]] })
  expect(nach.cableNumber).toBeUndefined()
  expect(patchPanelCounterpart(geraet, { id:vor.toPortId })?.id).toBe(nach.fromPortId)
  expect(kabel.length).toBe(10)
})

it('erfindet keine Messwerte und dupliziert weder Prüfnachweise noch feste Zuweisungen', () => {
  for (const n of [undefined, 0, -1, 10, 12, NaN]) expect(trennstelle(kabel, punkt, weg, 'P', n, 'p', 'k2')).toBeUndefined()
  for (const patch of [{wireless:true}, {qrId:'a'}, {hausStreckeId:'s'}, {offPage:true}]) {
    expect(trennstelle({...kabel,...patch}, punkt, weg, 'P', 2, 'p', 'k2')).toBeUndefined()
  }
  const ohne = trennstelle({...kabel,length:undefined}, punkt, weg, 'P', undefined, 'p', 'k2')!
  expect(ohne.vor.length).toBeUndefined()
  expect(ohne.nach.length).toBeUndefined()
})

it('legt die beiden Strecken atomar an und lässt sich rückgängig machen', () => {
  const store = useProjectStore
  store.setState({project:{...store.getState().project,equipment:[],cables:[kabel]}})
  projectHistory.transact(() => store.getState().kabelTeilen(kabel, punkt, weg, 'P', 4))
  expect(store.getState().project.cables).toHaveLength(2)
  expect(store.getState().project.equipment).toHaveLength(1)
  const id = store.getState().project.equipment[0].id
  store.getState().setEquipmentSizes(new Map([[id, { width: 220, height: 100 }]]))
  projectHistory.undo()
  expect(store.getState().project.cables).toEqual([kabel])
  expect(store.getState().project.equipment).toHaveLength(0)
})
