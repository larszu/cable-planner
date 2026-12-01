import { describe, expect, it } from 'vitest'
import { steuerTeile } from '../src/renderer/lib/geraetSteuerung'
import type { EquipmentItem } from '../src/renderer/types/equipment'

const geraet = (teil: Partial<EquipmentItem>): EquipmentItem =>
  ({ id: 'e', name: 'Kiste', category: 'Other', inputs: [], outputs: [], x: 0, y: 0, ...teil }) as EquipmentItem

describe('steuerTeile (#1420)', () => {
  it('ein Stativ hat nichts zu steuern', () => {
    expect(steuerTeile(geraet({ category: 'Tripods', name: 'Sachtler' }))).toEqual([])
  })
  it('Kamera → Kamerakopf', () => {
    expect(steuerTeile(geraet({ category: 'Cameras', name: 'Sony FR7' }))).toContain('kamera')
  })
  it('Monitor → Testbild', () => {
    expect(steuerTeile(geraet({ category: 'Monitors', name: 'PVM' }))).toContain('testbild')
  })
  it('nur ein SENDENDER Strom mit Adresse gibt ein Live-Bild', () => {
    const s = { id: 's', protocol: 'rtsp', direction: 'send' } as NonNullable<EquipmentItem['streams']>[number]
    expect(steuerTeile(geraet({ streams: [{ ...s, url: 'rtsp://x/1' }] }))).toContain('stream')
    expect(steuerTeile(geraet({ streams: [{ ...s, url: '  ' }] }))).not.toContain('stream')
    expect(steuerTeile(geraet({ streams: [{ ...s, url: 'rtsp://x/1', direction: 'receive' }] }))).not.toContain('stream')
  })
})
