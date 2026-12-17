import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BoxGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { snapAufDreieck, naechsterAufStrecke } from '../src/renderer/lib/huellenSnap'
import { bvhBauen, schnellerRaycast, treffSnap } from '../src/renderer/components/Rack/huellenBvh'
import { leseLas, PUNKTWOLKE_MAX_PUNKTE } from '../src/renderer/lib/punktwolke'
import { bearbeitbarerWeg, wegPunktEntfernen, wegPunktSetzen } from '../src/renderer/lib/kabelwegPunkte'
import type { Kabelweg } from '../src/renderer/types/cable'

const D = [[0, 0, 0], [4, 0, 0], [0, 3, 0]] as const

describe('Einrasten auf der Huelle (#1410)', () => {
  it('Ecke vor Kante vor Flaeche', () => {
    expect(snapAufDreieck([0.05, 0.05, 0], D)).toMatchObject({ art: 'ecke', punkt: [0, 0, 0] })
    const k = snapAufDreieck([2, 0.1, 0.05], D)
    expect(k.art).toBe('kante')
    expect(k.punkt[1]).toBeCloseTo(0)
    expect(snapAufDreieck([1, 1, 0], D).art).toBe('flaeche')
  })
  it('naechster Punkt auf der Strecke wird geklemmt', () => {
    expect(naechsterAufStrecke([9, 1, 0], [0, 0, 0], [4, 0, 0])).toEqual([4, 0, 0])
  })
  it('Suchbaum: Strahl trifft die Box, Treffer rastet auf die Kante', () => {
    const m = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial())
    m.raycast = schnellerRaycast
    expect(bvhBauen(m.geometry)).toBe(true)
    expect(m.geometry.boundsTree).toBeDefined()
    const rc = new Raycaster(new Vector3(0.95, 0.95, 5), new Vector3(0, 0, -1))
    const hit = rc.intersectObject(m)[0]!
    expect(hit.point.z).toBeCloseTo(1)
    const s = treffSnap(m, hit.face!, hit.point)
    expect(s.art).not.toBe('flaeche')
  })
})

describe('Kabelweg-Stuetzpunkte', () => {
  const wege: Kabelweg[] = [{ id: 'w', name: 'W', punkte: [{ x: 100, y: 0, hoeheM: 3 }] }, { id: 'v', name: 'V', punkte: [] }]
  it('Weg nur ohne eigene Fuehrung', () => {
    expect(bearbeitbarerWeg({ kabelwegId: 'w' }, wege)?.id).toBe('w')
    expect(bearbeitbarerWeg({ kabelwegId: 'w', fuehrung3d: [{ x: 0, y: 0, hoeheM: 1 }] }, wege)).toBeUndefined()
    expect(bearbeitbarerWeg(undefined, wege)).toBeUndefined()
  })
  it('Punkt setzen und entfernen aendert nur den gewaehlten Weg', () => {
    const neu = wegPunktSetzen(wege, 'w', { x: 0, y: 3, z: 0 }, { x: 20, y: 3, z: 0 }, { x: 300, y: 0, hoeheM: 3 }, 100)
    expect(neu[0]!.punkte).toHaveLength(2)
    expect(neu[1]).toBe(wege[1])
    expect(wegPunktEntfernen(neu, 'w', 0)[0]!.punkte).toHaveLength(1)
    expect(wegPunktEntfernen(neu, 'w', 0)[1]).toBe(wege[1])
  })
})

function las(n: number, format = 1, extra: Partial<{ laz: boolean }> = {}): ArrayBuffer {
  const laenge = 28
  const kopf = 227
  const b = new ArrayBuffer(kopf + n * laenge)
  const v = new DataView(b)
  'LASF'.split('').forEach((c, i) => v.setUint8(i, c.charCodeAt(0)))
  v.setUint8(24, 1); v.setUint8(25, 2)
  v.setUint16(94, kopf, true); v.setUint32(96, kopf, true)
  v.setUint8(104, format | (extra.laz ? 0x80 : 0)); v.setUint16(105, laenge, true); v.setUint32(107, n, true)
  for (const o of [131, 139, 147]) v.setFloat64(o, 0.01, true)
  v.setFloat64(155, 1_000_000, true); v.setFloat64(163, 5_000_000, true); v.setFloat64(171, 100, true)
  for (let i = 0; i < n; i++) {
    const p = kopf + i * laenge
    v.setInt32(p, (i % 100) * 100, true); v.setInt32(p + 4, Math.floor(i / 100) * 100, true); v.setInt32(p + 8, (i % 7) * 100, true)
  }
  return b
}

describe('Punktwolke (LAS)', () => {
  it('liest Punkte, verschiebt auf die Mitte, Hoehe ab 0', () => {
    const r = leseLas(las(1000))
    if (!r.ok) throw new Error(r.grund)
    expect(r.wolke.anzahl).toBe(1000)
    expect(r.wolke.groesse[2]).toBeCloseTo(6)
    expect(Math.min(...Array.from({ length: 1000 }, (_, i) => r.wolke.positionen[i * 3 + 2]!))).toBeCloseTo(0)
    expect(Math.abs(r.wolke.positionen[0]!)).toBeLessThan(50)
  })
  it('duennt grosse Wolken aus', () => {
    const r = leseLas(las(PUNKTWOLKE_MAX_PUNKTE * 2))
    if (!r.ok) throw new Error(r.grund)
    expect(r.wolke.anzahl).toBeLessThanOrEqual(PUNKTWOLKE_MAX_PUNKTE)
    expect(r.wolke.gesamt).toBe(PUNKTWOLKE_MAX_PUNKTE * 2)
  })
  it('LAZ, E57, Fremdes, Leeres: Grund statt Absturz', () => {
    expect(leseLas(las(10, 1, { laz: true }))).toEqual({ ok: false, grund: 'laz' })
    const e57 = new TextEncoder().encode('ASTM-E57' + ' '.repeat(300)).buffer as ArrayBuffer
    expect(leseLas(e57)).toEqual({ ok: false, grund: 'e57' })
    expect(leseLas(new ArrayBuffer(300))).toEqual({ ok: false, grund: 'unbekannt' })
    expect(leseLas(las(0))).toEqual({ ok: false, grund: 'leer' })
  })
})

const dateien = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? dateien(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
  })

describe('Lazy-Grenzen', () => {
  const q = ['src/renderer', 'src/viewer', 'src/mobile'].flatMap(dateien).map((p) => ({ p, c: readFileSync(p, 'utf8') }))
  it('three-mesh-bvh nur in Rack/huellenBvh.ts (lazy ueber den Gebaeude-3D-Dialog)', () => {
    expect(q.filter(({ c }) => /from\s+'three-mesh-bvh'/.test(c)).map(({ p }) => p)).toEqual(['src/renderer/components/Rack/huellenBvh.ts'])
  })
  it('der Punktwolken-Worker wird nur ueber punktwolkeLaden erzeugt, das nur dynamisch importiert wird', () => {
    expect(q.filter(({ c }) => /new Worker\(new URL\('\.\/punktwolkeWorker\.ts'/.test(c)).map(({ p }) => p)).toEqual(['src/renderer/lib/punktwolkeLaden.ts'])
    expect(q.filter(({ c }) => /^import[^;]*from\s+'[^']*punktwolkeLaden'/m.test(c)).map(({ p }) => p)).toEqual([])
  })
})
