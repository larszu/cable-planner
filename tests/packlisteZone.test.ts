import { describe, it, expect } from 'vitest'
import { packlisteZeilen, packlisteZoneTable, packlisteZoneHtml } from '../src/renderer/lib/packlisteZone'
import type { CablePlannerProject } from '../src/renderer/types/project'

const eq = (id: string, name: string, x: number, packed = false) =>
  ({ id, name, x, y: 10, width: 20, height: 20, inputs: [], outputs: [], packed, assetTag: `AT-${id}` })
const projekt = (): CablePlannerProject =>
  ({
    metadata: { name: 'T', projectNumber: 'J-1' },
    locations: [
      { id: 'a', name: 'Buehne', x: 0, y: 0, width: 100, height: 100, color: '#fff', aufbautag: '2026-05-01', veranstaltungstag: '2026-05-03' },
      { id: 'b', name: 'FOH', x: 200, y: 0, width: 100, height: 100, color: '#fff', aufbautag: '2026-05-02', jobId: 'J-2' },
    ],
    equipment: [eq('1', 'Kamera', 10, true), eq('2', 'Kamera', 30), eq('3', 'Kamera', 210), eq('4', 'Mischer', 220)],
    cables: [{ id: 'c1', type: 'BNC', length: 5, fromEquipmentId: '1', toEquipmentId: '4', fromPortId: 'o', toPortId: 'i' }],
  }) as unknown as CablePlannerProject

describe('packlisteZone (#1463)', () => {
  it('zaehlt Geraete und Kabel je Zone und meldet Fehlmengen', () => {
    const z = packlisteZeilen(projekt())
    const k = z.find((r) => r.zone === 'Buehne' && r.bezeichnung === 'Kamera')!
    expect([k.menge, k.gepackt, k.fehlmenge]).toEqual([2, 1, 1])
    expect(z.find((r) => r.art === 'Kabel')).toMatchObject({ zone: 'Buehne', menge: 1, fehlmenge: null })
  })
  it('kennzeichnet Mehrfachverwendung und nimmt Job-ID aus Zone oder Projekt', () => {
    const z = packlisteZeilen(projekt())
    expect(z.find((r) => r.zone === 'Buehne' && r.bezeichnung === 'Kamera')!.auchIn).toBe('FOH')
    expect(z.find((r) => r.zone === 'Buehne')!.jobId).toBe('J-1')
    expect(z.find((r) => r.zone === 'FOH')!.jobId).toBe('J-2')
  })
  it('filtert nach Job, Geraet und Tagen', () => {
    const p = projekt()
    expect(new Set(packlisteZeilen(p, { jobId: 'j-2' }).map((r) => r.zone))).toEqual(new Set(['FOH']))
    expect(new Set(packlisteZeilen(p, { aufbautag: '2026-05-01' }).map((r) => r.zone))).toEqual(new Set(['Buehne']))
    expect(packlisteZeilen(p, { veranstaltungstag: '2026-05-03' }).every((r) => r.zone === 'Buehne')).toBe(true)
    expect(packlisteZeilen(p, { geraeteId: 'AT-4' }).filter((r) => r.art === 'Gerät').map((r) => r.bezeichnung)).toEqual(['Mischer'])
  })
  it('Packstatus bleibt beim erneuten Ableiten erhalten', () => {
    const p = projekt()
    const vorher = packlisteZeilen(p)
    const nachher = packlisteZeilen({ ...p, equipment: [...p.equipment] })
    expect(nachher).toEqual(vorher)
    expect(p.equipment[0].packed).toBe(true)
  })
  it('liefert Tabelle und druckbares HTML mit Fehlmenge', () => {
    expect(packlisteZoneTable(projekt()).headers).toContain('Fehlmenge')
    const h = packlisteZoneHtml(projekt(), { titel: 'X' })
    expect(h).toContain('Buehne')
    expect(h).toContain('class="fehl"')
  })
})
