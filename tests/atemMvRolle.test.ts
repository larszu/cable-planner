import { describe, expect, it } from 'vitest'
import { roleForSource } from '../src/renderer/lib/atemMvLayout'

describe('Programm und Vorschau im ATEM-Multiview', () => {
  it('10010 ist Programm, 10011 Vorschau — wie in atemPortSources und am Mischer', () => {
    expect(roleForSource(10010)).toBe('pgm')
    expect(roleForSource(10011)).toBe('pvw')
    expect(roleForSource(1)).toBe('other')
  })
})
