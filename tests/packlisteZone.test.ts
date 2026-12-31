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

describe('Bezugsquellen und getrennte Übergabe (#1548)', () => {
  it('trennt gleiche Modelle innerhalb einer Zone, ohne Packhaken umzubuchen', () => {
    const p = projekt()
    p.equipment.push({ ...p.equipment[0], id: '5', packed: false })
    p.metadata.packTransfers = {
      'device:1': { source: 'stock', issued: true },
      'device:2': { source: 'rental', issued: true, returned: true },
      'device:5': { source: 'venue' },
      'cable:c1': { source: 'rental', returned: true },
    }
    const rows = packlisteZeilen(p, { aufbautag: '2026-05-01' })
    expect(rows).toHaveLength(4)
    expect(rows.find(r => r.bezug === 'Eigenbestand')).toMatchObject({ menge: 1, gepackt: 1, ausgabe: 1, rueckgabe: 0 })
    expect(rows.find(r => r.art === 'Gerät' && r.bezug === 'Miete')).toMatchObject({ menge: 1, gepackt: 0, ausgabe: 1, rueckgabe: 1 })
    expect(rows.find(r => r.bezug === 'Veranstaltungsort')).toMatchObject({ menge: 1, ausgabe: 0, auchIn: 'FOH' })
    expect(rows.find(r => r.art === 'Kabel')).toMatchObject({ bezug: 'Miete', ausgabe: 0, rueckgabe: 1 })
    expect(packlisteZoneTable(p).headers.slice(-3)).toEqual(['Bezugsquelle', 'Ausgabe', 'Rückgabe'])
    expect(packlisteZoneHtml(p, { titel: 'Test' })).toContain('<td>Miete</td><td>1</td><td>1</td>')
  })
  it('erhält Altformat und Stempel ohne aktive Übergaben und gruppiert pro Quelle', () => {
    const p = projekt()
    const old = packlisteZoneTable(p)
    expect(old.headers).toHaveLength(10)
    p.metadata.packTransfers = { 'device:entfernt': { source: 'venue' } }
    expect(packlisteZoneTable(p)).toEqual(old)
    p.metadata.packTransfers = { 'device:1': { source: 'rental' }, 'device:2': { source: 'rental', issued: true } }
    expect(packlisteZeilen(p).find(r => r.bezug === 'Miete')).toMatchObject({ menge: 2, ausgabe: 1 })
    expect(packlisteZoneTable(p, { jobId: 'J-2' }).headers).toEqual(old.headers)
  })
})
