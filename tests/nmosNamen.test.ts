// #1542 — Namen im Plan gegen die Registry, zugeordnet nur über die UUID.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  equipmentFromPreview,
  namenAenderungsliste,
  namenUebernehmen,
  parseRegistry,
  previewRegistry,
  vergleicheNamen,
} from '../src/renderer/lib/nmos'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { EquipmentItem } from '../src/renderer/types/equipment'

const receiver = (id: string, label: string) => ({ id, label, device_id: 'dev', transport: 'x', subscription: { sender_id: null, active: false }, caps: {} })
const registry = (labels: [string, string]) =>
  parseRegistry({
    nodes: [],
    devices: [{ id: 'dev', label: 'Audio Gateway', node_id: 'n', type: 't' }],
    senders: [],
    receivers: [receiver('r1', labels[0]), receiver('r2', labels[1])],
    flows: [],
  })
const reg = registry(['Audio Input', 'Audio Input'])

let plan: EquipmentItem[]
beforeEach(() => {
  let n = 0
  plan = equipmentFromPreview(previewRegistry(reg, []), new Set(['dev']), { x: 0, y: 0 }, () => `id${(n += 1)}`)
})
const vergleich = (eq: EquipmentItem[], r = reg) => vergleicheNamen(previewRegistry(r, eq), eq)
const empfaenger = (eq: EquipmentItem[], r = reg) => vergleich(eq, r).filter((z) => z.art === 'receiver')
const umbenannt = (eq: EquipmentItem[]) => eq.map((e) => ({ ...e, inputs: e.inputs.map((p, i) => (i === 1 ? { ...p, name: 'Saal rechts' } : p)) }))

describe('Abnahmetest aus dem Issue', () => {
  it('zwei gleich benannte Empfänger: nur der zweite weicht ab, auch nach erneutem Import', () => {
    const eq = umbenannt(plan)
    for (const lauf of [1, 2]) {
      const z = empfaenger(eq)
      expect(z.map((x) => [x.nmosId, x.planName, x.empfangen, x.status]), String(lauf)).toEqual([
        ['r1', 'Audio Input', 'Audio Input', 'gleich'],
        ['r2', 'Saal rechts', 'Audio Input', 'anders'],
      ])
      expect(z.every((x) => x.mehrfach)).toBe(true)
    }
  })

  it('fehlt eine Kennung, bleibt die Zeile ungeklärt und wird nie übernommen', () => {
    const eq = plan.map((e) => ({ ...e, inputs: e.inputs.map((p, i) => (i === 0 ? { ...p, nmosId: undefined } : p)) }))
    const z = empfaenger(eq)
    const offen = z.filter((x) => x.status === 'ungeklaert')
    // Der Port ohne Kennung UND die Ressource, zu der kein Port mehr passt.
    expect(offen.map((x) => [x.portId ? 'port' : 'ressource', x.nmosId])).toEqual([['port', ''], ['ressource', 'r1']])
    expect(namenUebernehmen(z, new Set(z.map((x) => x.key)), eq)).toEqual([])
  })

  it('der Vergleich allein lässt den Plan unverändert', () => {
    const vorher = JSON.stringify(plan)
    vergleich(plan, registry(['Links', 'Rechts']))
    expect(JSON.stringify(plan)).toBe(vorher)
  })
})

describe('Übernehmen', () => {
  it('schreibt nur die gewählten Zeilen, an den Port mit der Kennung', () => {
    const neu = registry(['Links', 'Rechts'])
    const z = empfaenger(plan, neu)
    const [a] = namenUebernehmen(z, new Set([z[1].key]), plan)
    expect(a.patch.inputs!.map((p) => p.name)).toEqual(['Audio Input', 'Rechts'])
    expect(a.patch.name).toBeUndefined()
  })

  it('ersetzt die Inhaltsbezeichnung, wenn der Plan sie anzeigt', () => {
    const eq = plan.map((e) => ({ ...e, inputs: e.inputs.map((p) => ({ ...p, contentLabel: 'Alt' })) }))
    const z = empfaenger(eq, registry(['Links', 'Rechts']))
    const p = namenUebernehmen(z, new Set([z[0].key]), eq)[0].patch.inputs![0]
    expect([p.name, p.contentLabel]).toEqual(['Audio Input', 'Links'])
  })

  it('ein kopiertes Gerät trägt die Kennung doppelt: beide ungeklärt', () => {
    const eq = [...plan, { ...plan[0], id: 'kopie', inputs: plan[0].inputs.map((p) => ({ ...p, id: `${p.id}-k` })) }]
    expect(vergleich(eq, registry(['Links', 'Rechts'])).every((x) => x.status === 'ungeklaert')).toBe(true)
  })

  it('eine Ressource ohne Namen bietet ihre Kennung nicht als Namen an', () => {
    expect(empfaenger(plan, registry(['', 'Rechts']))[0]).toMatchObject({ empfangen: '', status: 'ungeklaert' })
  })

  it('läuft über den Store', () => {
    useProjectStore.setState((s) => ({ project: { ...s.project, equipment: plan, cables: [] } }))
    const z = empfaenger(plan, registry(['Links', 'Rechts']))
    for (const { id, patch } of namenUebernehmen(z, new Set(z.map((x) => x.key)), plan)) useProjectStore.getState().updateEquipment(id, patch)
    expect(useProjectStore.getState().project.equipment[0].inputs.map((p) => p.name)).toEqual(['Links', 'Rechts'])
  })
})

it('die Änderungsliste nennt Kennung, alten und neuen Namen', () => {
  const z = empfaenger(umbenannt(plan))
  expect(namenAenderungsliste(z, new Set(z.map((x) => x.key)), ['a', 'b', 'c', 'd', 'e']).rows).toEqual([
    ['Audio Gateway', 'receiver', 'r2', 'Audio Input', 'Saal rechts'],
  ])
})
