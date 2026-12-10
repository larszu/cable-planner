import { afterEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CreateDeviceDialog } from '../src/renderer/components/Library/CreateDeviceDialog'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { EquipmentTemplate } from '../src/renderer/types/equipment'

// #1383 — der Dialog „Geraet anlegen" als eigene Komponente: Suche zuerst,
// wenige sichtbare Felder, keine Pflichtfelder.

const atem = {
  name: 'ATEM Mini',
  category: 'Video Mixers',
  inputs: [
    { id: 'a', name: 'HDMI In 1', type: 'HDMI', connectorType: 'HDMI' },
    { id: 'b', name: 'HDMI In 2', type: 'HDMI', connectorType: 'HDMI' },
  ],
  outputs: [{ id: 'c', name: 'HDMI Out', type: 'HDMI', connectorType: 'HDMI' }],
} as unknown as EquipmentTemplate

let root: Root | null = null
const oeffnen = (seed: Parameters<typeof CreateDeviceDialog>[0]['seed'] = null) => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(createElement(CreateDeviceDialog, { seed, onClose: () => {} })))
  return document.querySelector<HTMLElement>('[role="dialog"]')!
}

const tippen = (input: HTMLInputElement, wert: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setter.call(input, wert)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('Geraet anlegen (#1383)', () => {
  it('der Fokus steht im Suchfeld und nicht auf dem Schliessen-X', () => {
    // Vorher zog der Dialog-Hook den Fokus auf das erste Fokussierbare — das
    // X im Kopf. Wer nach dem Oeffnen tippte, tippte ins Leere.
    const dialog = oeffnen()
    expect(document.activeElement).toBe(dialog.querySelector('#cp-create-name'))
  })

  it('zeigt sichtbar nur Name und Kategorie; Ports, Ausfuellen und Rack klappen auf', () => {
    const dialog = oeffnen()
    expect(dialog.querySelectorAll('input:not([type="file"])').length).toBe(1)
    expect(dialog.querySelectorAll('select').length).toBe(1)
    const klappen = dialog.querySelectorAll('[aria-expanded="false"]')
    expect(klappen.length).toBe(4)
  })

  it('ein Treffer der Suche fuellt die Felder und klappt die Ports auf', () => {
    useProjectStore.setState({ customLibrary: [atem] })
    const dialog = oeffnen()
    tippen(dialog.querySelector<HTMLInputElement>('#cp-create-name')!, 'atem')
    const treffer = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('ATEM Mini'))
    expect(treffer).toBeTruthy()
    act(() => treffer!.click())
    expect(dialog.querySelector<HTMLInputElement>('#cp-create-name')!.value).toBe('ATEM Mini (copy)')
    // Zwei HDMI-Eingaenge werden EINE Gruppe, der Ausgang eine zweite.
    const anzahl = [...dialog.querySelectorAll<HTMLInputElement>('input[type="number"]')].map((i) => i.value)
    expect(anzahl).toEqual(['2', '1'])
  })

  it('ein Drop bringt Name und Kategorie mit', () => {
    const dialog = oeffnen({ name: 'Leihkamera', category: 'Cameras', drop: { x: 10, y: 20 } })
    expect(dialog.querySelector<HTMLInputElement>('#cp-create-name')!.value).toBe('Leihkamera')
    expect(dialog.querySelector('select')!.value).toBe('Cameras')
  })

  it('ohne jede Eingabe laesst sich anlegen — kein Pflichtfeld', () => {
    useProjectStore.setState({ customLibrary: [] })
    const vorher = useProjectStore.getState().project.equipment.length
    const dialog = oeffnen()
    const knopf = [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Save + place')!
    expect(knopf.disabled).toBe(false)
    act(() => knopf.click())
    const st = useProjectStore.getState()
    expect(st.project.equipment.length).toBe(vorher + 1)
    expect(st.project.equipment.at(-1)!.name).toBe('New device')
  })

  it('legt einen eigenen Kartenrahmen mit Slots und Leistungsgrenzen an (#1393)', () => {
    useProjectStore.setState({ customLibrary: [] })
    const dialog = oeffnen()
    const klappe = [...dialog.querySelectorAll('button[aria-expanded]')].find((b) =>
      b.textContent?.includes('Card frame or plug-in card'),
    ) as HTMLElement
    act(() => klappe.click())
    const art = dialog.querySelectorAll<HTMLInputElement>('input[name="kartenArt"]')
    act(() => art[1].click())
    const feld = (text: string) =>
      [...dialog.querySelectorAll('label')].find((l) => l.textContent?.includes(text))!.querySelector('input')!
    tippen(feld('Slots'), '10')
    tippen(feld('Power limit per slot'), '15')
    const knopf = [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Save + place')!
    act(() => knopf.click())
    const neu = useProjectStore.getState().project.equipment.at(-1)!
    expect(neu.kartenrahmen).toEqual({ slots: 10, slotLeistungW: 15 })
  })
})
