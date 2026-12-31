import { expect, it } from 'vitest'
import { planBedarf, pruefeBestand, termin, type Reservierung } from '../src/renderer/lager/lib/reservierungen'
import type { InventoryItem, InventoryUnit } from '../src/renderer/lager/types/inventory'
import type { CheckoutRecord } from '../src/renderer/lager/types/checkout'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'

const zeit = { start: 100, ende: 200 }
const artikel = { id: 'fx', model: 'FX6', quantity: 5 } as InventoryItem
const buchung = (patch: Partial<Reservierung> = {}): Reservierung => ({
  ...zeit, projekt: 'B', name: 'B', status: 'confirmed', mengen: { fx: 3 }, ausgaben: [], ...patch,
})
const beleg: CheckoutRecord = {
  id: 'out', nodeId: 'n', nodeLabel: 'Case', out: { at: new Date(75).toISOString(), to: 'Crew' },
  contents: [{ kind: 'unit', refId: 'u', label: 'Kamera', quantity: 1 }],
}
const einheit = { id: 'u', itemId: 'fx', condition: 'ok' } as InventoryUnit
const rechnung = (liste: Reservierung[], belege: CheckoutRecord[] = [], menge = 4, eigene: string[] = []) =>
  pruefeBestand(zeit, 'A', { fx: menge }, [artikel], [einheit], liste, belege, eigene, 80)[0]

it('nimmt ganze Plantage, erweitert durch Abholung und Rückgabe und lehnt umgekehrte Zeiträume ab', () => {
  const tag = '2027-01-03'
  expect(termin(tag, tag, '', '')).toEqual({start: Date.parse(tag + 'T00:00'), ende: Date.parse('2027-01-04T00:00')})
  const ab = '2027-01-02T18:00'
  const bis = '2027-01-04T11:00'
  expect(termin(tag, tag, ab, bis)).toEqual({start: Date.parse(ab), ende: Date.parse(bis)})
  expect(termin(tag, tag, bis, ab)).toBeUndefined()
  expect(termin(tag, tag, tag+'T09:00', tag+'T09:00')).toBeUndefined()
})

it('zählt nur zeitgleiche Reservierungen, ohne Doppelbelegung an gemeinsamen Endpunkten', () => {
  const liste = [buchung({ende:150}), buchung({projekt:'C',start:150}), buchung({projekt:'D',start:200}), buchung({projekt:'E',start:70,ende:100})]
  expect(rechnung(liste)).toMatchObject({frei:2, ueberbucht:2, fehlt:0})
  liste[1].start = 149
  expect(rechnung(liste).frei).toBe(0)
})

it('trennt Fehlbestand, Überbuchung und offene Reservierung, ignoriert Storno und eigenen Plan', () => {
  expect(rechnung([buchung(), buchung({projekt:'C',status:'pending'}), buchung({projekt:'D',status:'cancelled'}), buchung({projekt:'A'})], [], 6))
    .toMatchObject({ fehlt:1, ueberbucht:3, offen:3, frei:2 })
})

it('verrechnet reale Ausgaben je Einheit mit der verknüpften Buchung und gibt Rückläufer frei', () => {
  expect(rechnung([buchung()], [beleg]).frei).toBe(1)
  expect(rechnung([buchung({ausgaben:['out']})], [beleg])).toMatchObject({frei:2, ausgegeben:1})
  expect(rechnung([], [beleg], 5, ['out']).frei).toBe(5)
  expect(rechnung([], [{...beleg, in:{at:new Date(90).toISOString(), missing:[], extra:[]}}]).frei).toBe(5)
  expect(rechnung([], [{...beleg, out:{...beleg.out, at:new Date(200).toISOString()}}]).frei).toBe(5)
})

it('ermittelt Gerätemodell, Objektiv und Kabel nach Typ und Länge getrennt', () => {
  const cam = { id:'1', name:'FX6', optik:{objektivModell:'Zoom'} } as EquipmentItem
  const kabel = {type:'BNC', length:10} as Cable
  const zeilen = planBedarf({equipment:[cam], cables:[kabel,kabel]}, [artikel])
  expect(zeilen).toMatchObject([{name:'FX6', vorschlag:'fx'}, {name:'Zoom', menge:1}, {name:'BNC 10 m', menge:2}])
})
