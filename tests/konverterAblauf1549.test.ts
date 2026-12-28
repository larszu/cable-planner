// #1549 — der vorhandene Ablauf HDMI-Ausgang → Konverter → SDI-Eingang mit
// einem echten Kataloggerät: Hinweis am direkten Kabel, Gerät aus der
// Bibliothek, zwei passende Kabel, saubere Prüfung, durchgehender Signalweg.
import { beforeEach, describe, expect, it } from 'vitest'
import { adapterVorschlag } from '../src/renderer/lib/adapterVorschlag'
import { blackmagicTemplates } from '../src/renderer/lib/blackmagicCatalog'
import { drawingCheckInput, runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import { buildGraphContext, resolveSignalSource } from '../src/renderer/lib/labelDerivation'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { Cable } from '../src/renderer/types/cable'
import type { EquipmentItem, Port } from '../src/renderer/types/equipment'

const port = (id: string, name: string, connectorType: Port['connectorType']): Port => ({ id, name, type: connectorType, connectorType }) as Port
const kabel = (id: string, von: [string, string], nach: [string, string], type: string): Cable =>
  ({ id, name: id, type, length: 2, color: '#888', fromEquipmentId: von[0], fromPortId: von[1], toEquipmentId: nach[0], toPortId: nach[1] }) as Cable

const vorlage = blackmagicTemplates.find((v) => v.name === 'Blackmagic Micro Converter HDMI to SDI 12G')!
const plan = () => useProjectStore.getState().project
const nachName = (name: string): EquipmentItem => plan().equipment.find((e) => e.name === name)!

beforeEach(() => {
  const { addEquipment } = useProjectStore.getState()
  useProjectStore.setState((s) => ({ project: { ...s.project, equipment: [], cables: [] } }))
  const basis = { category: 'Video', x: 0, y: 0, width: 200, height: 100 }
  addEquipment({ ...basis, name: 'Laptop Regie', inputs: [], outputs: [port('l-out', 'HDMI Out', 'HDMI')] } as never)
  addEquipment({ ...basis, name: 'Bildmischer', inputs: [port('m-in', 'SDI In 1', 'BNC')], outputs: [] } as never)
  addEquipment({ ...vorlage, x: 400, y: 0 } as never)
})

const verkabeln = () => {
  const [l, k, m] = [nachName('Laptop Regie'), nachName(vorlage.name), nachName('Bildmischer')]
  const cables = [
    kabel('hdmi', [l.id, l.outputs[0].id], [k.id, k.inputs[0].id], 'HDMI'),
    kabel('sdi', [k.id, k.outputs[0].id], [m.id, m.inputs[0].id], 'BNC'),
  ]
  useProjectStore.setState((s) => ({ project: { ...s.project, cables } }))
  return { l, k, m }
}

describe('HDMI-Ausgang an SDI-Eingang', () => {
  it('direkt: die App nennt einen Konverter und setzt keinen von selbst ein', () => {
    const v = adapterVorschlag(nachName('Laptop Regie').outputs[0], nachName('Bildmischer').inputs[0])
    expect(v.art).toBe('konverter')
    expect(v.spec).toBeUndefined()
  })

  it('über das Kataloggerät: beide Kabel passen, die Plan-Prüfung meldet keinen Fehler', () => {
    const { l, k, m } = verkabeln()
    expect(adapterVorschlag(l.outputs[0], k.inputs[0]).art).toBe('keiner')
    expect(adapterVorschlag(k.outputs[0], m.inputs[0]).art).toBe('keiner')
    const fehler = runDrawingChecks(drawingCheckInput(plan())).findings.filter((f) => f.severity === 'error')
    expect(fehler).toEqual([])
  })

  it('der Signalweg läuft durch den Konverter: am Mischer kommt der Laptop an', () => {
    const { l, m } = verkabeln()
    const quelle = resolveSignalSource(m.inputs[0].id, buildGraphContext(plan().equipment, plan().cables))
    expect(quelle?.equipmentId).toBe(l.id)
  })
  it('zwei Bildeingänge am Konverter: mehrdeutig, die Suche hält dort an', () => {
    const { k, m } = verkabeln()
    const equipment = plan().equipment.map((e) =>
      e.id === k.id ? { ...e, inputs: [...e.inputs, port('k-2', 'HDMI In 2', 'HDMI')] } : e,
    )
    expect(resolveSignalSource(m.inputs[0].id, buildGraphContext(equipment, plan().cables))?.equipmentId).toBe(k.id)
  })

  it('eine Kamera mit HDMI-Eingang bleibt selbst die Quelle', () => {
    const { k, m } = verkabeln()
    const equipment = plan().equipment.map((e) => (e.id === k.id ? { ...e, name: 'Kamera 1', category: 'Cameras' } : e))
    expect(resolveSignalSource(m.inputs[0].id, buildGraphContext(equipment, plan().cables))?.equipmentId).toBe(k.id)
  })
})
