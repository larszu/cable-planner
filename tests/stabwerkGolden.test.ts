import { describe, expect, it } from 'vitest'
import { loeseStabwerk, type SModell } from '../src/renderer/lib/stabwerk'
import golden from './fixtures/stabwerk-golden.json'

// Gegenprobe gegen PyNite (offline erzeugt: scripts/pynite-golden/erzeuge.py).
// Richtwert, keine Freigabe.
type Fall = { name: string; modell: SModell; pynite: { reaktionFz: Record<string, number>; uz: Record<string, number> } }

describe('Gegenprobe PyNite', () => {
  it('Referenzdatei nennt das Werkzeug', () => {
    expect(golden.werkzeug).toMatch(/^PyNiteFEA /)
    expect((golden.faelle as Fall[]).length).toBeGreaterThanOrEqual(4)
  })
  for (const f of golden.faelle as unknown as Fall[]) {
    it(`${f.name}: Reaktionen und Verschiebungen stimmen mit PyNite ueberein`, () => {
      const r = loeseStabwerk(f.modell)
      for (const [id, soll] of Object.entries(f.pynite.reaktionFz)) {
        expect(r.reaktion.get(id)![2]!, `Reaktion ${id}`).toBeCloseTo(soll, 1)
      }
      for (const [id, soll] of Object.entries(f.pynite.uz)) {
        const ist = r.verschiebung.get(id)![2]!
        expect(Math.abs(ist - soll), `uz ${id}`).toBeLessThan(Math.max(1e-6, Math.abs(soll) * 1e-3))
      }
    })
  }
})
