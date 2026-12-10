import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { BLACKMAGIC_CATALOG } from '../src/renderer/lib/blackmagicCatalog'
import { switchingProfileFor } from '../src/renderer/lib/switching'
import { KreuzschieneAufbau } from '../src/renderer/components/Canvas/Innenansicht/KreuzschieneAufbau'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { EquipmentItem } from '../src/renderer/types/equipment'

// #1240 — die Matrix-Ansicht zeigt Ebenenadresse, Sperrarten, Monitor-Ausgaenge,
// Buendel und Tie-Lines. Gerendert ohne Browser, damit jede neue Stelle einmal
// durchlaufen wird.

const vh = (id: string): EquipmentItem => {
  const e = BLACKMAGIC_CATALOG.find((x) => x.template.name === 'Blackmagic Smart Videohub 20x20')!
  const t = e.template
  return {
    id,
    name: `VH ${id}`,
    category: t.category,
    x: 0,
    y: 0,
    deviceTypeId: e.deviceTypeId,
    inputs: (t.inputs ?? []).map((p, i) => ({ ...p, id: `${id}-in-${i}` })),
    outputs: (t.outputs ?? []).map((p, i) => ({ ...p, id: `${id}-out-${i}` })),
  } as unknown as EquipmentItem
}

describe('Matrix-Ansicht der Kreuzschiene', () => {
  it('rendert Sperrarten, Monitor-Ausgaenge, Buendel und Tie-Lines', async () => {
    const a: EquipmentItem = {
      ...vh('a'),
      switching: {
        blocks: { monitorOutputs: 2 },
        locks: { 'a-out-0': { kind: 'protect', owner: 'pult-a' } },
        virtualSources: [{ id: 'v1', name: 'Kamera-Buendel', members: { video: 'a-in-0' } }],
        tieLines: { 'a-out-1': { owner: 'plan', for: 'b:b-out-0' } },
      },
    }
    const b = vh('b')
    useProjectStore.setState((s) => ({
      project: {
        ...s.project,
        equipment: [a, b],
        cables: [{ id: 't', name: 't', type: 'sdi', color: '#000', fromEquipmentId: 'a', fromPortId: 'a-out-1', toEquipmentId: 'b', toPortId: 'b-in-0', notes: '' }],
      },
    }) as never)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const root = createRoot(el)
    await act(async () => root.render(createElement(KreuzschieneAufbau, { device: a, profile: switchingProfileFor(a) })))
    const html = el.innerHTML
    // Einmal bedienen: Ausgang waehlen zeigt die Kandidaten, Protect eines anderen ist nicht aenderbar.
    const ausgang = [...el.querySelectorAll('th button')].find((b) => b.textContent === 'SDI Out 3') as HTMLButtonElement
    await act(async () => ausgang.click())
    expect(el.querySelector('[data-testid="kandidaten"]')).not.toBeNull()
    expect((el.querySelector('select[aria-label="Lock SDI Out 1"]') as HTMLSelectElement).disabled).toBe(true)
    expect(el.textContent).toContain('Route via tie-lines')
    await act(async () => root.unmount())
    expect(html).toContain('Monitor 2')
    expect(html).toContain('Protect')
    expect(html).toContain('Kamera-Buendel')
    expect(html).toContain('data-testid="tie-lines"')
    expect(html).toContain('data-testid="ebenen-adresse"')
    expect(html).toContain('Every output always carries a source.')
  })
})
