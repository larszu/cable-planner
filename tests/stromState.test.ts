import { describe, expect, it } from 'vitest'
import { eingabeZuHash, hashZuEingabe, STANDARD_EINGABE } from '../src/strom/stromState'

describe('strom Akku-Felder', () => {
  it('laufen durch den Hash und fehlen ohne Eingabe', () => {
    expect(eingabeZuHash(STANDARD_EINGABE)).not.toContain('wh=')
    const h = eingabeZuHash({ ...STANDARD_EINGABE, akkuWh: 1024, akkuW: 1800 })
    const e = hashZuEingabe(h)
    expect(e.akkuWh).toBe(1024)
    expect(e.akkuW).toBe(1800)
  })
  it('verwirft Unsinn', () => {
    expect(hashZuEingabe('wh=-5&aw=abc').akkuWh).toBe(0)
    expect(hashZuEingabe('wh=-5&aw=abc').akkuW).toBe(0)
  })
})
