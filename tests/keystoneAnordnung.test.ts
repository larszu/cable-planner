import { describe, expect, it } from 'vitest'
import { keystoneAnordnen, keystonePruefung, serienLabel } from '../src/renderer/lib/keystoneAnordnung'

const ports = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), name: serienLabel('K', 1, i), type: 'BNC', connectorType: 'BNC' })) as never[]

describe('Keystone-Anordnung (#1465)', () => {
  it('beschriftet serienweise', () => {
    expect(serienLabel('K', 5, 2)).toBe('K7')
  })
  it('legt 24 Module in 2 Reihen zu je 12', () => {
    const a = keystoneAnordnen(ports(24), 12) as { panelPosX: number; panelPosY: number }[]
    expect(new Set(a.map((p) => p.panelPosY)).size).toBe(2)
    expect(a[12].panelPosX).toBeCloseTo(a[0].panelPosX)
    expect(keystonePruefung(a as never)).toEqual([])
  })
  it('ohne Spalten eine Reihe', () => {
    const a = keystoneAnordnen(ports(6)) as { panelPosY: number }[]
    expect(new Set(a.map((p) => p.panelPosY)).size).toBe(1)
  })
  it('meldet doppelte Etiketten und Positionen', () => {
    const r = keystonePruefung([{ name: 'A', panelPosX: 0.5, panelPosY: 0.5 }, { name: 'A', panelPosX: 0.5, panelPosY: 0.5 }])
    expect(r).toHaveLength(2)
  })
})
