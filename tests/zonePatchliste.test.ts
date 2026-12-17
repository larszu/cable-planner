import { describe, expect, it } from 'vitest'
import { zonenInhalt, zonenPatchZeilen } from '../src/renderer/lib/zoneAusrichtung'
import { toCsv } from '../src/renderer/lib/csv'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'

const dev = (id: string, name: string, x: number, extra: Partial<EquipmentItem> = {}) =>
  ({ id, name, x, y: 10, width: 100, height: 50, inputs: [], outputs: [], category: 'x', ...extra }) as unknown as EquipmentItem
const cab = (id: string, von: string, nach: string, extra: Partial<Cable> = {}) =>
  ({ id, name: id, type: 'SDI', fromEquipmentId: von, toEquipmentId: nach, fromPortId: '', toPortId: '', ...extra }) as unknown as Cable

describe('Patchliste einer Zone (#1469)', () => {
  const zone = { x: 0, y: 0, width: 500, height: 300 }
  const alle = [dev('a', 'Kamera "Links"; 1', 10, { shortName: 'CAM1' }), dev('b', 'Mischer', 200), dev('c', 'Aussen', 900)]

  it('nimmt Kurznamen, Kabelnummern numerisch sortiert, Referenz auf fehlendes Geraet bleibt lesbar', () => {
    const inhalt = zonenInhalt(zone as never, alle)
    expect(inhalt.map((e) => e.id)).toEqual(['a', 'b'])
    const z = zonenPatchZeilen(
      inhalt,
      [cab('k1', 'a', 'b', { cableNumber: 'K10' }), cab('k2', 'b', 'a', { cableNumber: 'K2' }), cab('k3', 'a', 'weg')],
      alle,
    )
    expect(z[0]).toEqual(['Nr.', 'Von', 'Nach', 'Typ'])
    expect(z.slice(1).map((r) => r[0])).toEqual(['3', 'K2', 'K10'])
    expect(z[3]).toEqual(['K10', 'CAM1', 'Mischer', 'SDI'])
    expect(z[1][2]).toBe('weg')
  })

  it('CSV maskiert Semikolon und Anfuehrungszeichen in Namen', () => {
    const z = zonenPatchZeilen([alle[0]], [cab('k', 'a', 'b', { cableNumber: 'K1' })], [dev('a', 'Kamera "Links"; 1', 10), alle[1]])
    const csv = toCsv(z[0], z.slice(1), { bom: false })
    expect(csv.split('\r\n')[1]).toBe('K1;"Kamera ""Links""; 1";Mischer;SDI')
  })

  it('Zone ohne Kabel liefert nur die Kopfzeile', () => {
    expect(zonenPatchZeilen([alle[0]], [], alle)).toHaveLength(1)
  })
})
