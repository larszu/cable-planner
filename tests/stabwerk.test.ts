import { describe, expect, it } from 'vitest'
import { loeseStabwerk, type SModell, type SStab } from '../src/renderer/lib/stabwerk'

const E = 70e9
const stab = (id: string, von: string, nach: string, over: Partial<SStab> = {}): SStab => ({ id, von, nach, e: E, a: 1e-3, iy: 1e-6, iz: 1e-6, ...over })
const EBENE = F6x()
function F6x() { return [false, true, false, true, false, true] as [boolean, boolean, boolean, boolean, boolean, boolean] }
const F6 = (v: boolean[]) => v as [boolean, boolean, boolean, boolean, boolean, boolean]

describe('Stabwerkskoeloeser', () => {
  it('Einfeldtraeger mit Mittellast: Reaktionen P/2, Durchbiegung PL^3/48EI', () => {
    const L = 4
    const P = 1000
    const m: SModell = {
      knoten: [
        { id: 'a', x: 0, y: 0, z: 0, fest: F6([true, true, true, true, false, true]) },
        { id: 'm', x: L / 2, y: 0, z: 0 },
        { id: 'b', x: L, y: 0, z: 0, fest: F6([false, true, true, true, false, true]) },
      ],
      staebe: [stab('1', 'a', 'm'), stab('2', 'm', 'b')],
      lasten: [{ knoten: 'm', fz: -P }],
    }
    const r = loeseStabwerk(m)
    expect(r.reaktion.get('a')![2]).toBeCloseTo(P / 2, 6)
    expect(r.reaktion.get('b')![2]).toBeCloseTo(P / 2, 6)
    expect(r.verschiebung.get('m')![2]).toBeCloseTo(-(P * L ** 3) / (48 * E * 1e-6), 8)
    expect(r.gleichgewichtsRest).toBeLessThan(1e-6)
  })
  it('Durchlauftraeger mit drei Auflagern, Mittellast im Feld: Mittelauflager 5/4 ... klassisch', () => {
    // Zwei gleiche Felder, Einzellast P in Feldmitte des linken Feldes: B = 22P/32 ... pruefe Gleichgewicht + Symmetrie
    const m: SModell = {
      knoten: [
        { id: 'a', x: 0, y: 0, z: 0, fest: F6([true, true, true, true, false, true]) },
        { id: 'p', x: 2, y: 0, z: 0 },
        { id: 'b', x: 4, y: 0, z: 0, fest: F6([false, true, true, true, false, true]) },
        { id: 'c', x: 8, y: 0, z: 0, fest: F6([false, true, true, true, false, true]) },
      ],
      staebe: [stab('1', 'a', 'p'), stab('2', 'p', 'b'), stab('3', 'b', 'c')],
      lasten: [{ knoten: 'p', fz: -1000 }],
    }
    const r = loeseStabwerk(m)
    // klassisch (Feld 4 m und 4 m, P in Mitte Feld 1): A = 6.875/16*... A = 11P/32, B = 22P/32, C = -3P/32 ... mit gleicher Feldlaenge
    expect(r.reaktion.get('a')![2]).toBeCloseTo((13 / 32) * 1000, 4)
    expect(r.reaktion.get('b')![2]).toBeCloseTo((22 / 32) * 1000, 4)
    expect(r.reaktion.get('c')![2]).toBeCloseTo((-3 / 32) * 1000, 4)
  })
  it('Kette: Druck faellt aus (Hoist slack), die anderen tragen', () => {
    const m: SModell = {
      knoten: [
        { id: 'l', x: 0, y: 0, z: 0, fest: F6([true, true, false, true, false, true]) }, { id: 'm', x: 2, y: 0, z: 0, fest: EBENE }, { id: 'r', x: 4, y: 0, z: 0, fest: EBENE },
        { id: 'dl', x: 0, y: 0, z: 5, fest: F6([true, true, true, true, true, true]) },
        { id: 'dm', x: 2, y: 0, z: 5, fest: F6([true, true, true, true, true, true]) },
        { id: 'dr', x: 4, y: 0, z: 5, fest: F6([true, true, true, true, true, true]) },
      ],
      staebe: [
        stab('t1', 'l', 'm', { iy: 1e-5, iz: 1e-5 }), stab('t2', 'm', 'r', { iy: 1e-5, iz: 1e-5 }),
        stab('kl', 'l', 'dl', { nurZug: true, e: 2e11, a: 3e-5 }),
        stab('km', 'm', 'dm', { nurZug: true, e: 2e11, a: 3e-5, vorspannM: -0.5 }),
        stab('kr', 'r', 'dr', { nurZug: true, e: 2e11, a: 3e-5 }),
      ],
      lasten: [{ knoten: 'm', fz: -3000 }],
    }
    const r = loeseStabwerk(m)
    expect(r.ausgefallen).toContain('km')
    expect(r.zugkraft.get('km')).toBe(0)
    expect(r.zugkraft.get('kl')!).toBeCloseTo(1500, 0)
  })
  it('Kette um 5 mm zu kurz traegt mehr (Sensitivitaet)', () => {
    const bau = (kurz: number): SModell => ({
      knoten: [
        { id: 'l', x: 0, y: 0, z: 0, fest: F6([true, true, false, true, false, true]) }, { id: 'm', x: 2, y: 0, z: 0, fest: EBENE }, { id: 'r', x: 4, y: 0, z: 0, fest: EBENE },
        { id: 'dl', x: 0, y: 0, z: 5, fest: F6([true, true, true, true, true, true]) },
        { id: 'dm', x: 2, y: 0, z: 5, fest: F6([true, true, true, true, true, true]) },
        { id: 'dr', x: 4, y: 0, z: 5, fest: F6([true, true, true, true, true, true]) },
      ],
      staebe: [
        stab('t1', 'l', 'm', { iy: 1e-5, iz: 1e-5 }), stab('t2', 'm', 'r', { iy: 1e-5, iz: 1e-5 }),
        stab('kl', 'l', 'dl', { nurZug: true, e: 2e11, a: 3e-5 }),
        stab('km', 'm', 'dm', { nurZug: true, e: 2e11, a: 3e-5, vorspannM: kurz }),
        stab('kr', 'r', 'dr', { nurZug: true, e: 2e11, a: 3e-5 }),
      ],
      lasten: [{ knoten: 'm', fz: -30000 }],
    })
    const a = loeseStabwerk(bau(0))
    const b = loeseStabwerk(bau(0.005))
    expect(b.zugkraft.get('km')!).toBeGreaterThan(a.zugkraft.get('km')!)
    expect(b.gleichgewichtsRest).toBeLessThan(1e-6)
  })
})
