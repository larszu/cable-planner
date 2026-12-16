import { describe, it, expect } from 'vitest'
import { zeilenAus, planAusZeilen, pruefeVorschau } from '../src/renderer/lib/planVorschau'
import type { GeneratedPlan } from '../src/renderer/lib/planGeneration'

const port = (id: string, c: string) => ({ id, name: id, type: c, connectorType: c }) as never
const plan = (): GeneratedPlan => ({
  equipment: [
    { id: 'a', name: 'Cam', category: 'Kameras', inputs: [], outputs: [port('ao', 'BNC')], x: 0, y: 0, width: 1, height: 1 },
    { id: 'b', name: 'Mix', category: 'Video', inputs: [port('bi', 'HDMI')], outputs: [], x: 0, y: 0, width: 1, height: 1 },
  ] as never,
  cables: [{ id: 'c', name: 'Cam → Mix', fromEquipmentId: 'a', fromPortId: 'ao', toEquipmentId: 'b', toPortId: 'bi' }] as never,
  warnings: [],
})
const t = (k: string, p: Record<string, string>) => `${k}:${JSON.stringify(p)}`

describe('planVorschau', () => {
  it('unveraendert ergibt denselben Plan', () => {
    const p = plan()
    const r = planAusZeilen(p, zeilenAus(p))
    expect(r.equipment.map((e) => e.name)).toEqual(['Cam', 'Mix'])
    expect(r.cables).toHaveLength(1)
  })
  it('Umbenennen, Menge und Entfernen', () => {
    const p = plan()
    const z = zeilenAus(p)
    z[0] = { ...z[0], name: 'Kamera', menge: 3 }
    const r = planAusZeilen(p, z)
    expect(r.equipment.map((e) => e.name)).toEqual(['Kamera', 'Kamera 2', 'Kamera 3', 'Mix'])
    expect(new Set(r.equipment.map((e) => e.id)).size).toBe(4)
    expect(r.cables[0].name).toBe('Kamera → Mix')
    z[1] = { ...z[1], menge: 0 }
    expect(planAusZeilen(p, z).cables).toHaveLength(0)
  })
  it('markiert unbekannte Geraete und widerspruechliche Stecker', () => {
    const p = plan()
    const h = pruefeVorschau(p, zeilenAus(p), t)
    expect(h.some((x) => x.startsWith('unknown'))).toBe(true)
    expect(h.some((x) => x.startsWith('connector'))).toBe(true)
  })
})
