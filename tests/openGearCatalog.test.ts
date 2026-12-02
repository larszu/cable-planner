import { describe, expect, it } from 'vitest'
import { OPENGEAR_CATALOG, openGearTemplates } from '../src/renderer/lib/openGearCatalog'
import { rahmenBilanz, steckeKarte } from '../src/renderer/lib/kartenrahmen'
import { EINGEBAUTER_KATALOG } from '../src/renderer/lib/eingebauterKatalog'
import type { EquipmentItem, EquipmentTemplate } from '../src/renderer/types/equipment'

// #1393 — der openGear-Katalog mit dem Steckmodell: ein OG3-FR, bestueckt wie
// im Handbuch beschrieben (volle Rear-Module = 1 Karte auf 2 Slots, geteilte
// = 2 Karten auf 2 Slots).

const vorlage = (name: string): EquipmentTemplate => {
  const t = openGearTemplates.find((x) => x.name === name)
  if (!t) throw new Error(name)
  return t
}

const rahmen = (): EquipmentItem => ({
  ...vorlage('Ross Video OG3-FR (1x PS-OG3)'),
  id: 'og3',
  x: 0,
  y: 0,
})

const stecke = (eq: EquipmentItem, name: string): EquipmentItem => {
  const erg = steckeKarte(eq, vorlage(name))
  if ('fehler' in erg) throw new Error(`${name}: ${erg.fehler}`)
  return { ...eq, ...erg.patch }
}

describe('openGear-Katalog', () => {
  it('fuehrt jeden Eintrag mit Beleg, Karten mit Kartensystem und Slotbreite', () => {
    for (const e of OPENGEAR_CATALOG) {
      expect(e.template.manufacturerUrl).toMatch(/^https:\/\//)
      expect(!!e.template.kartenrahmen !== !!e.template.karte).toBe(true)
      if (e.template.karte) {
        expect(e.template.karte.familie).toBe('openGear')
        expect([1, 2]).toContain(e.template.karte.slotBreite)
      }
    }
    expect(new Set(OPENGEAR_CATALOG.map((e) => e.deviceTypeId)).size).toBe(OPENGEAR_CATALOG.length)
  })

  it('traegt am OG3-FR die 15 W je Slot aus dem Ross-Blatt', () => {
    expect(rahmen().kartenrahmen).toMatchObject({ budgetW: 300, slotLeistungW: 15 })
  })

  it('liegt in der eingebauten Bibliothek', () => {
    const namen = new Set(EINGEBAUTER_KATALOG.map((t) => t.name))
    for (const t of openGearTemplates) expect(namen.has(t.name)).toBe(true)
  })

  it('nimmt zehn volle Rear-Module, dann ist der Rahmen voll', () => {
    let eq = rahmen()
    for (let i = 0; i < 10; i++) eq = stecke(eq, 'Ross Video SRA-8901-10 (8322AR-312)')
    expect(rahmenBilanz(eq.kartenrahmen!)).toMatchObject({ belegt: 20, leistungW: 46, ueberlast: false })
    expect(steckeKarte(eq, vorlage('AJA OG-12GM'))).toEqual({ fehler: 'voll' })
  })

  it('nimmt zwanzig Karten auf geteilten Rear-Modulen', () => {
    let eq = rahmen()
    for (let i = 0; i < 20; i++) eq = stecke(eq, 'Ross Video SRA-8901-4 (8322AR-311)')
    expect(eq.kartenrahmen?.karten).toHaveLength(20)
    expect(eq.outputs.filter((p) => p.kartenId)).toHaveLength(80)
  })

  it('setzt eine Doppelkarte hinter eine einzelne Split-Karte auf Slot 3', () => {
    let eq = stecke(rahmen(), 'Ross Video SRA-8901-4 (8322AR-311)')
    eq = stecke(eq, 'AJA OG-12GM')
    expect(eq.kartenrahmen?.karten?.map((k) => k.slot)).toEqual([1, 3])
  })
})
