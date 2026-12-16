import { describe, expect, it } from 'vitest'
import { zoneBedarf, zoneLinksNachRechts, type ZonenGeraet } from '../src/renderer/lib/zoneAusrichtung'

const g = (id: string, x: number, y: number): ZonenGeraet => ({ id, x, y, w: 100, h: 60 })
const zone = { x: 0, y: 0, width: 1000, height: 600 }
const snap = (v: number) => Math.round(v / 20) * 20

describe('zoneLinksNachRechts', () => {
  it('stellt Quelle links, Senke rechts', () => {
    const geraete = [g('b', 0, 0), g('a', 500, 0)]
    const m = zoneLinksNachRechts(zone, geraete, [{ fromEquipmentId: 'a', toEquipmentId: 'b' }], { snap })
    const a = m.get('a') ?? geraete[1]
    const b = m.get('b') ?? geraete[0]
    expect(a.x).toBeLessThan(b.x)
  })
  it('mehrfache Verbindungen und Schleifen enden', () => {
    const geraete = [g('a', 0, 0), g('b', 0, 100), g('c', 0, 200)]
    const kabel = [
      { fromEquipmentId: 'a', toEquipmentId: 'b' },
      { fromEquipmentId: 'a', toEquipmentId: 'b' },
      { fromEquipmentId: 'b', toEquipmentId: 'c' },
      { fromEquipmentId: 'c', toEquipmentId: 'a' },
    ]
    const m = zoneLinksNachRechts(zone, geraete, kabel, { snap })
    expect(m.size).toBeGreaterThan(0)
  })
  it('rastert und bleibt im Rahmen', () => {
    const geraete = [g('a', 333, 77), g('b', 5, 5)]
    const m = zoneLinksNachRechts(zone, geraete, [], { snap })
    for (const p of m.values()) {
      expect(p.x % 20).toBe(0)
      expect(p.y % 20).toBe(0)
      expect(p.x).toBeGreaterThanOrEqual(zone.x)
      expect(p.y).toBeGreaterThanOrEqual(zone.y)
    }
  })
  it('leer bleibt leer', () => {
    expect(zoneLinksNachRechts(zone, [], [], { snap }).size).toBe(0)
  })
  it('meldet Platzbedarf wenn es nicht passt', () => {
    const geraete = [g('a', 0, 0)]
    const neu = new Map([['a', { x: 2000, y: 0 }]])
    expect(zoneBedarf(zone, geraete, neu).width).toBeGreaterThan(1000)
  })
})
