import { describe, expect, it, vi } from 'vitest'
import { glbJson, glbVonSicht } from '../src/renderer/lib/glbExport'
import { EinpassFehler, inWelt, zweiPunkte, type P3 } from '../src/renderer/lib/arEinpassen'
import { arStarten, arStatus, type XrSystemLike } from '../src/renderer/lib/webxrAr'
import type { ZoomObjekt } from '../src/renderer/lib/zoomSicht'

const obj = (over: Partial<ZoomObjekt> = {}): ZoomObjekt => ({
  id: 'a', typ: 'traverse', name: 'Traverse', rolle: 'traeger', mitte: [1, 6, 2], groesse: [6, 0.3, 0.3], drehungDeg: 0, ...over,
})

describe('GLB', () => {
  it('gueltiger Kopf, Laenge stimmt, je Objekt ein Knoten', () => {
    const glb = glbVonSicht({ objekte: [obj(), obj({ id: 'b', name: 'Zug', rolle: 'verbindung', drehungDeg: 90 })] })
    const v = new DataView(glb.buffer)
    expect(v.getUint32(0, true)).toBe(0x46546c67)
    expect(v.getUint32(8, true)).toBe(glb.byteLength)
    expect(glb.byteLength % 4).toBe(0)
    const j = glbJson(glb)
    expect(j.nodes).toHaveLength(2)
    expect(j.nodes[0]!.translation).toEqual([1, 6, 2])
    expect(j.nodes[1]).toHaveProperty('rotation')
  })
  it('Raeume kommen als durchscheinende Kasten mit, leere Eingabe ist gueltig', () => {
    const raum = { id: 'r', name: 'Saal', hausbezeichner: '', etageId: null, x: 0, y: 0, z: 0, breite: 10, tiefe: 5, hoehe: 3, lageAngenommen: false, etageFehlt: false }
    expect(glbJson(glbVonSicht({ raeume: [raum], objekte: [] })).nodes[0]!.translation).toEqual([5, 1.5, 2.5])
    expect(glbJson(glbVonSicht({ objekte: [] })).nodes).toHaveLength(0)
  })
})

describe('Einpassen ueber zwei Punkte', () => {
  const dreh = (p: P3, deg: number): P3 => {
    const a = (deg * Math.PI) / 180
    return [Math.cos(a) * p[0] + Math.sin(a) * p[2], p[1], -Math.sin(a) * p[0] + Math.cos(a) * p[2]]
  }
  it('findet Drehung und Verschiebung wieder, Massstab 1', () => {
    const modell: [P3, P3] = [[0, 0, 0], [10, 0, 0]]
    const echt = (p: P3): P3 => { const r = dreh(p, 30); return [r[0] + 4, r[1], r[2] - 2] }
    const e = zweiPunkte(modell, [echt(modell[0]), echt(modell[1])])
    expect(e.massstab).toBeCloseTo(1, 6)
    expect(e.massstabAbweichungProzent).toBeLessThan(1e-6)
    const p: P3 = [3, 1, 4]
    const w = inWelt(e, p)
    const soll = echt(p)
    expect(w[0]).toBeCloseTo(soll[0], 5)
    expect(w[2]).toBeCloseTo(soll[2], 5)
  })
  it('falsch angetippte Punkte zeigen sich als Massstab-Abweichung; zu nah wirft', () => {
    const e = zweiPunkte([[0, 0, 0], [10, 0, 0]], [[0, 0, 0], [12, 0, 0]])
    expect(e.massstabAbweichungProzent).toBeCloseTo(20, 5)
    expect(() => zweiPunkte([[0, 0, 0], [0.01, 0, 0]], [[0, 0, 0], [1, 0, 0]])).toThrow(EinpassFehler)
  })
})

describe('WebXR mit Attrappe', () => {
  const sitzung = { end: async () => {}, addEventListener: vi.fn() }
  const xr = (unterstuetzt: boolean): XrSystemLike => ({
    isSessionSupported: async () => unterstuetzt,
    requestSession: vi.fn(async () => sitzung),
  })
  it('ohne navigator.xr (Safari): kein-webxr, nie ein Wurf', async () => {
    expect(await arStatus({})).toBe('kein-webxr')
    expect((await arStarten({})).status).toBe('kein-webxr')
  })
  it('nicht unterstuetzt und Ausnahme beim Pruefen', async () => {
    expect(await arStatus({ xr: xr(false) })).toBe('ohne-ar')
    expect(await arStatus({ xr: { isSessionSupported: async () => { throw new Error('x') }, requestSession: async () => sitzung } })).toBe('ohne-ar')
  })
  it('Start fragt hit-test an und meldet das Ende', async () => {
    const system = xr(true)
    const ende = vi.fn()
    const r = await arStarten({ xr: system }, ende)
    expect(r.status).toBe('bereit')
    expect(system.requestSession).toHaveBeenCalledWith('immersive-ar', expect.objectContaining({ requiredFeatures: ['hit-test'] }))
    expect(sitzung.addEventListener).toHaveBeenCalledWith('end', ende)
  })
  it('Ablehnung durch den Nutzer: Status abgelehnt', async () => {
    const system: XrSystemLike = { isSessionSupported: async () => true, requestSession: async () => { throw new Error('denied') } }
    expect((await arStarten({ xr: system })).status).toBe('abgelehnt')
  })
})
