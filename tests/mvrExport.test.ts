import { describe, expect, it } from 'vitest'
import { mvrArtVon, mvrExport, mvrUuid, mvrXml } from '../src/renderer/lib/gdtf/mvrExport'
import { parseMvr } from '../src/renderer/lib/gdtf/mvr'
import type { RaumObjekt } from '../src/renderer/types/raum'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 0 }, ...over })
const objekte = [
  o('T', 'traverse', { lage: { xM: 1, yM: 2, zM: 6 }, laengeM: 6 }),
  o('Z', 'kettenzug', { traegerId: 'T', versatz: { entlangM: 2 }, lage: { xM: 0, yM: 0, zM: 9 } }),
  o('W', 'videowand', { lage: { xM: 4, yM: 0, zM: 1 } }),
  o('P', 'podest', { name: 'Podest <A>', lage: { xM: 0, yM: 5, zM: 0 } }),
]

describe('MVR-Export', () => {
  it('Arten: Truss, Support, VideoScreen, SceneObject', () => {
    expect(objekte.map(mvrArtVon)).toEqual(['Truss', 'Support', 'VideoScreen', 'SceneObject'])
  })
  it('Rueckweg: unsere eigene Leseseite findet Arten, Namen und Lage in mm', () => {
    const s = parseMvr(mvrExport(objekte))
    expect(s.version).toBe('1.6')
    expect(s.objekte.map((x) => x.art)).toEqual(['Truss', 'Support', 'VideoScreen', 'SceneObject'])
    const z = s.objekte.find((x) => x.art === 'Support')!
    expect(z.x).toBe(3000)
    expect(z.y).toBe(2000)
    expect(s.objekte.find((x) => x.art === 'SceneObject')!.name).toBe('Podest <A>')
  })
  it('Kettenlaenge steht als ChainLength in mm, Ids werden stabile UUIDs', () => {
    const xml = mvrXml(objekte)
    expect(xml).toMatch(/<ChainLength>\d+<\/ChainLength>/)
    expect(mvrUuid('T')).toBe(mvrUuid('T'))
    expect(mvrUuid('T')).toMatch(/^[0-9a-f-]{36}$/)
    const echt = '123e4567-e89b-42d3-a456-426614174000'
    expect(mvrUuid(echt)).toBe(echt)
  })
  it('leere Liste ergibt eine gueltige, leere Szene', () => {
    expect(parseMvr(mvrExport([])).objekte).toEqual([])
  })
})
