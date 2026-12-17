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

describe('strom Bibliothek (#1460)', () => {
  it('liefert nur Geraete mit Leistung und findet per Teilwort', async () => {
    const { stromGeraete } = await import('../src/renderer/lib/stromGeraete')
    const { sucheStromGeraete } = await import('../src/renderer/lib/stromSuche')
    const alle = stromGeraete()
    expect(alle.length).toBeGreaterThan(10)
    expect(alle.every((g) => g.watts > 0 && g.name)).toBe(true)
    const erstes = alle[0]
    const t = sucheStromGeraete(alle, erstes.name.slice(0, 4).toUpperCase())
    expect(t.length).toBeGreaterThan(0)
    expect(sucheStromGeraete(alle, 'a')).toEqual([])
    expect(sucheStromGeraete(alle, 'qqqqzzzz')).toEqual([])
  })
})
