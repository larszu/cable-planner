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

describe('Zone und eigene ID (#1468)', () => {
  const rahmen = [{ id: 'z1', name: 'Buehne', x: 1000, y: 500, width: 600, height: 400, color: '#fff' }]
  const plan = () => ({
    equipment: [{ id: 'a', name: 'Kamera', category: 'Kameras', inputs: [], outputs: [], x: 0, y: 0, width: 220, height: 60 }],
    cables: [],
    warnings: [],
    zonen: { a: 'Buehne' },
  }) as never

  it('uebernimmt Zone und ID aus dem Vorschlag und setzt Geraet in den Rahmen', () => {
    const p = plan()
    const z = zeilenAus(p)
    expect(z[0].zone).toBe('Buehne')
    const neu = planAusZeilen(p, [{ ...z[0], eigeneId: 'CAM-01', menge: 2 }], rahmen as never)
    expect(neu.equipment).toHaveLength(2)
    expect(neu.equipment[0].internalNumber).toBe('CAM-01')
    expect(neu.equipment[1].internalNumber).toBeUndefined()
    expect(neu.equipment[0].x).toBeGreaterThanOrEqual(1000)
    expect(neu.equipment[0].y).toBeGreaterThanOrEqual(500)
  })

  it('warnt vor unbekannter Zone und doppelter ID, sperrt nicht', () => {
    const p = plan()
    const z = [{ ...zeilenAus(p)[0], zone: 'Nirgends', eigeneId: 'X1' }]
    const t = (k: string) => k
    const h = pruefeVorschau(p, z, t, { rahmen: rahmen as never, vorhanden: [{ name: 'Alt', internalNumber: 'x1' } as never] })
    expect(h).toContain('zone')
    expect(h).toContain('idTwice')
  })
})

describe('edit_plan: set_zone und set_own_id (#1468)', () => {
  it('schlaegt Zone und ID vor, ohne zu schreiben', async () => {
    const { planeBearbeitung } = await import('../src/renderer/lib/planBearbeitung')
    const { rasterAus } = await import('../src/renderer/lib/raster')
    const projekt = {
      equipment: [
        { id: 'a', name: 'Cam', category: 'x', inputs: [], outputs: [], x: 0, y: 0, width: 220, height: 60 },
        { id: 'b', name: 'Mon', category: 'x', inputs: [], outputs: [], x: 5, y: 5, width: 220, height: 60, internalNumber: 'M1' },
      ],
      cables: [],
      locations: [{ id: 'z1', name: 'Buehne', x: 1000, y: 500, width: 600, height: 400, color: '#fff' }],
    } as never
    const v = planeBearbeitung(
      projekt,
      [
        { op: 'set_zone', device: 'Cam', zone: 'buehne' },
        { op: 'set_zone', device: 'Cam', zone: 'Foyer' },
        { op: 'set_own_id', device: 'Cam', id: 'm1' },
      ],
      rasterAus(undefined as never),
    )
    expect(v.aenderungen).toHaveLength(2)
    expect(v.abgelehnt).toHaveLength(1)
    expect(v.hinweise.join(' ')).toContain('m1')
    expect(v.aenderungen[0].schritt).toMatchObject({ art: 'geraet', id: 'a', patch: { x: 1024, y: 548 } })
  })
})
