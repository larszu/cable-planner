import { beforeEach, describe, expect, it } from 'vitest'
import { findeSlot, rahmenBilanz, steckeKarte, zieheKarte } from '../src/renderer/lib/kartenrahmen'
import { platzierePortBaender } from '../src/renderer/lib/portBaender'
import { computeEquipmentLayout } from '../src/renderer/lib/equipmentLayout'
import { runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { EquipmentItem, EquipmentTemplate, Port } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'

// #1393 — Kartenrahmen bestuecken. Die Testrahmen tragen eigene Anschluesse
// (wie der echte OG3-FR seine Netzwerk-Buchsen) und Karten mit mehreren
// Ports und Doppel-Slot-Breite; ein leerer Rahmen mit Einport-Karten waere
// freundlicher als jeder echte.

const port = (name: string, connectorType: Port['connectorType'] = 'BNC'): Port => ({
  id: '',
  name,
  type: connectorType,
  connectorType,
})

const rahmen = (budgetW = 100): EquipmentItem => ({
  id: 'frame',
  name: 'Frame',
  category: 'Frame',
  x: 0,
  y: 0,
  width: 200,
  height: 100,
  inputs: [{ ...port('Ethernet 1', 'Ethernet/RJ45'), id: 'eth1' }],
  outputs: [],
  kartenrahmen: { slots: 4, budgetW, familie: 'openGear' },
})

const karte = (name: string, leistungW: number, slotBreite = 1, familie = 'openGear'): EquipmentTemplate => ({
  name,
  category: 'Converter',
  width: 100,
  height: 100,
  inputs: [port('SDI In 1'), port('SDI In 2')],
  outputs: [port('SDI Out 1')],
  karte: { familie, slotBreite, leistungW },
})

const stecke = (eq: EquipmentItem, tpl: EquipmentTemplate, slot?: number): EquipmentItem => {
  const erg = steckeKarte(eq, tpl, slot)
  if ('fehler' in erg) throw new Error(erg.fehler)
  return { ...eq, ...erg.patch }
}

describe('stecken', () => {
  it('legt die Ports der Karte mit Slot-Praefix an den Rahmen und markiert sie', () => {
    const eq = stecke(rahmen(), karte('Conv A', 10), 2)
    expect(eq.kartenrahmen?.karten?.[0]).toMatchObject({ slot: 2, slotBreite: 1, name: 'Conv A', leistungW: 10 })
    const kartenPorts = [...eq.inputs, ...eq.outputs].filter((p) => p.kartenId)
    expect(kartenPorts.map((p) => p.name)).toEqual(['S2 SDI In 1', 'S2 SDI In 2', 'S2 SDI Out 1'])
    expect(new Set(kartenPorts.map((p) => p.id)).size).toBe(3)
    expect(kartenPorts.every((p) => p.id && p.kartenId === eq.kartenrahmen?.karten?.[0].id)).toBe(true)
    expect(eq.inputs[0].id).toBe('eth1')
  })

  it('nimmt ohne Wunsch den ersten freien Slot, der breit genug ist', () => {
    let eq = stecke(rahmen(), karte('A', 5), 2)
    eq = stecke(eq, karte('Doppel', 5, 2))
    expect(eq.kartenrahmen?.karten?.find((k) => k.name === 'Doppel')?.slot).toBe(3)
  })

  it('meldet voll, belegt, ausserhalb und fremde Familie', () => {
    let eq = stecke(rahmen(), karte('A', 5), 1)
    eq = stecke(eq, karte('B', 5, 2), 3)
    expect(steckeKarte(eq, karte('C', 5, 2))).toEqual({ fehler: 'voll' })
    expect(steckeKarte(eq, karte('C', 5), 1)).toEqual({ fehler: 'belegt' })
    expect(steckeKarte(eq, karte('C', 5, 2), 4)).toEqual({ fehler: 'ausserhalb' })
    expect(steckeKarte(rahmen(), karte('Evertz', 5, 1, '7800'))).toEqual({ fehler: 'familie' })
    expect(steckeKarte(rahmen(), { ...karte('X', 1), karte: undefined })).toEqual({ fehler: 'keine-karte' })
    expect(findeSlot(eq.kartenrahmen!, 1)).toBe(2)
  })
})

describe('Rear-Modul-Raster', () => {
  it('setzt Doppelkarten nur an den Anfang eines Rasters (OG3-FR: 1, 3, 5 …)', () => {
    const og3 = { ...rahmen(), kartenrahmen: { slots: 6, raster: 2, familie: 'openGear' } }
    let eq = stecke(og3, karte('Split', 2), 1)
    eq = stecke(eq, karte('Voll', 5, 2))
    expect(eq.kartenrahmen?.karten?.find((k) => k.name === 'Voll')?.slot).toBe(3)
    eq = stecke(eq, karte('Voll 2', 5, 2), 6)
    expect(eq.kartenrahmen?.karten?.find((k) => k.name === 'Voll 2')?.slot).toBe(5)
    expect(steckeKarte(eq, karte('Split 2', 2), 2)).toMatchObject({ patch: expect.anything() })
  })
})

describe('Bilanz', () => {
  it('meldet Ueberlast gegen das Netzteil-Budget', () => {
    let eq = stecke(rahmen(30), karte('A', 20))
    expect(rahmenBilanz(eq.kartenrahmen!).ueberlast).toBe(false)
    eq = stecke(eq, karte('B', 20))
    const b = rahmenBilanz(eq.kartenrahmen!)
    expect(b).toMatchObject({ belegt: 2, slots: 4, leistungW: 40, ueberlast: true })
    const f = runDrawingChecks({ equipment: [eq], cables: [] }).findings
    expect(f.find((x) => x.id === 'card-frame-power:frame')?.severity).toBe('error')
  })

  it('warnt, wenn eine Karte die Leistungsgrenze ihrer Slots ueberschreitet', () => {
    const basis = rahmen(300)
    basis.kartenrahmen = { ...basis.kartenrahmen!, slotLeistungW: 15 }
    // 18 W in einem Slot (Grenze 15) — das Gesamtbudget ist weit entfernt.
    let eq = stecke(basis, karte('Heiss', 18))
    // Doppelslot-Karte mit 18 W: Grenze 2 x 15 = 30 W, also in Ordnung.
    eq = stecke(eq, karte('Doppel', 18, 2))
    const b = rahmenBilanz(eq.kartenrahmen!)
    expect(b.ueberSlotGrenze.map((k) => k.name)).toEqual(['Heiss'])
    expect(b.ueberlast).toBe(false)
    const f = runDrawingChecks({ equipment: [eq], cables: [] }).findings
    expect(f.find((x) => x.id === 'card-frame-slot-power:frame')?.severity).toBe('warning')
    // Ohne Grenze am Rahmen: kein Hinweis (nichts geraten).
    const ohne = { ...eq, kartenrahmen: { ...eq.kartenrahmen!, slotLeistungW: undefined } }
    expect(rahmenBilanz(ohne.kartenrahmen!).ueberSlotGrenze).toEqual([])
  })

  it('erkennt eine Karte, die nach dem Verkleinern des Rahmens uebersteht', () => {
    const eq = stecke(rahmen(), karte('B', 5, 2), 3)
    const kleiner = { ...eq.kartenrahmen!, slots: 3 }
    expect(rahmenBilanz(kleiner).konflikte.map((k) => k.name)).toEqual(['B'])
  })
})

describe('Port-Baender', () => {
  it('ordnet Rahmen-Ports zuerst, dann je Karte nach Slot — Knoten und Kabelgeometrie gleich', () => {
    let eq = stecke(rahmen(), karte('Hinten', 5), 3)
    eq = stecke(eq, karte('Vorn', 5), 1)
    const platz = platzierePortBaender(eq, (_p, s) => s)
    expect(platz.baender.map((b) => b.name)).toEqual([undefined, '1 · Vorn', '3 · Hinten'])
    // Rahmen ohne Kopfzeile: Zeile 0; Abstand; Kopf „Vorn" in Zeile 2, Ports ab 3.
    const vorn = eq.inputs.find((p) => p.name === 'S1 SDI In 1')!
    expect(platz.inputPlacement.get(vorn.id)).toEqual({ side: 'left', slot: 3 })
    const layout = computeEquipmentLayout(eq)
    const node = platz.inputPlacement.get(vorn.id)!
    const pos = layout.portPos(vorn.id, 'target')!
    expect(pos.side).toBe(node.side)
    const zeile0 = layout.portPos('eth1', 'target')!
    const reihe = layout.portPos(eq.inputs.find((p) => p.name === 'S1 SDI In 2')!.id, 'target')!.y - pos.y
    expect(pos.y - zeile0.y).toBe(3 * reihe)
  })
})

describe('Store: Karte ziehen', () => {
  beforeEach(() => {
    const state = useProjectStore.getState()
    useProjectStore.setState({ project: { ...state.project, equipment: [rahmen()], cables: [] } })
  })

  it('entfernt die Karte, ihre Ports und die Kabel daran — nicht die an den Rahmen-Ports', () => {
    const s = useProjectStore.getState()
    expect(s.steckeKarte('frame', karte('A', 5))).toBeNull()
    const eq = useProjectStore.getState().project.equipment[0]
    const kartenPort = eq.inputs.find((p) => p.kartenId)!
    const kabel = (id: string, toPortId: string): Cable => ({
      id,
      name: '',
      type: 'BNC',
      length: 1,
      color: '#ffffff',
      fromEquipmentId: 'src',
      fromPortId: 'x',
      toEquipmentId: 'frame',
      toPortId,
      notes: '',
    })
    useProjectStore.setState({
      project: { ...useProjectStore.getState().project, cables: [kabel('k1', kartenPort.id), kabel('k2', 'eth1')] },
    })
    useProjectStore.getState().zieheKarte('frame', eq.kartenrahmen!.karten![0].id)
    const nach = useProjectStore.getState().project
    expect(nach.cables.map((c) => c.id)).toEqual(['k2'])
    expect(nach.equipment[0].inputs.map((p) => p.id)).toEqual(['eth1'])
    expect(nach.equipment[0].kartenrahmen?.karten).toEqual([])
  })

  it('meldet den Grund, wenn die Karte nicht passt, und aendert nichts', () => {
    const vorher = useProjectStore.getState().project.equipment[0]
    expect(useProjectStore.getState().steckeKarte('frame', karte('Breit', 5, 5))).toBe('voll')
    expect(useProjectStore.getState().project.equipment[0]).toBe(vorher)
  })
})
