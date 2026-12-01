// #1352 — IFC-Import: Etagen und Raeume aus echten und handgeschriebenen Modellen.
import { readFileSync } from 'node:fs'
import { describe, expect, it, beforeAll } from 'vitest'
import * as W from 'web-ifc'
import { leseIfcGebaeude, type IfcApiTeil, type IfcGebaeude } from '../src/renderer/lib/ifc/ifcGebaeude'
import { ifcInsProjekt } from '../src/renderer/lib/ifc/ifcInsProjekt'

const fixture = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/ifc/${name}`))
let api: IfcApiTeil

beforeAll(async () => {
  const a = new W.IfcAPI()
  await a.Init(undefined, true)
  api = a as unknown as IfcApiTeil
})

const lies = (name: string) => leseIfcGebaeude(api, W, fixture(name))

describe('leseIfcGebaeude', () => {
  it('echtes Beispiel (buildingSMART, mm): Etage und Raeume in Metern', async () => {
    const g = await lies('building-architecture-ifc4.ifc')
    expect(g.schema).toBe('IFC4')
    expect(g.etagen).toEqual([{ name: '00 groundfloor', elevationM: 0, guid: '1Ano2ZUxnEIvVQ_beukl8b' }])
    expect(g.raeume.map((r) => [r.name, r.etage, r.roomNumber])).toEqual([
      ['living room', '00 groundfloor', undefined],
      ['entry hall', '00 groundfloor', undefined],
    ])
    const wohnen = g.raeume[0]
    expect(wohnen.maxX - wohnen.minX).toBeCloseTo(4.95, 2)
    expect(wohnen.maxZ - wohnen.minZ).toBeCloseTo(3.8, 2)
    expect(g.ohneGeometrie).toEqual([])
  })

  it('Millimeter-Hoehe, Raumnummer aus Name, Raum ohne Geometrie wird genannt statt geraten', async () => {
    const g = await lies('zwei-etagen-mm.ifc')
    expect(g.etagen.map((e) => [e.name, e.elevationM])).toEqual([['01 OG', 3.5], ['00 EG', 0]])
    expect(g.raeume.map((r) => ({ name: r.name, nr: r.roomNumber, etage: r.etage }))).toEqual([
      { name: 'Saal', nr: '0.01', etage: '00 EG' },
      { name: 'Regie', nr: '1.02', etage: '01 OG' },
    ])
    const saal = g.raeume[0]
    expect([saal.maxX - saal.minX, saal.maxZ - saal.minZ].map((n) => Math.round(n * 1000) / 1000)).toEqual([8, 6])
    expect(g.ohneGeometrie).toEqual(['Lager'])
  })

  it('kein IFC: Fehler statt leerem Gebaeude', async () => {
    await expect(leseIfcGebaeude(api, W, new TextEncoder().encode('kein ifc'))).rejects.toThrow()
  })
})

describe('ifcInsProjekt', () => {
  let g: IfcGebaeude
  beforeAll(async () => {
    g = await lies('zwei-etagen-mm.ifc')
  })

  it('leeres Projekt: Etagen nach Hoehe, Raeume im Massstab, georeferenzierte Lage auf den Anfang geschoben', () => {
    const e = ifcInsProjekt(g, {}, 1)
    expect(e.floors).toEqual([{ name: '00 EG', elevationM: 0 }, { name: '01 OG', elevationM: 3.5 }])
    const saal = e.neueRahmen.find((r) => r.name === 'Saal')!
    const regie = e.neueRahmen.find((r) => r.name === 'Regie')!
    expect(saal).toMatchObject({ x: 100, y: 100, width: 800, height: 600, floor: '00 EG', roomNumber: '0.01', ifcGuid: '2Vd9Aa1Qz8kQf0kQ9mJ1xA' })
    // Regie beginnt 8 m oestlich vom Saal und schliesst mit ihm an der
    // Suedkante (IFC y = 0) ab: Norden ist oben, Sueden also unten buendig.
    expect(regie).toMatchObject({ x: 900, y: 400, width: 400, height: 300, floor: '01 OG' })
  })

  it('belegter Canvas: das Gebaeude landet rechts neben Rahmen UND Geraeten', () => {
    const e = ifcInsProjekt(
      g,
      { locations: [{ id: 'a', name: 'A', x: 0, y: 50, width: 300, height: 300, color: '#fff' }], equipment: [{ x: 1000, y: 400, width: 200 }] },
      1,
    )
    expect(Math.min(...e.neueRahmen.map((r) => r.x))).toBe(1300)
    expect(Math.min(...e.neueRahmen.map((r) => r.y))).toBe(50)
  })

  it('vorhandene Etage behaelt ihre Hoehe; erneuter Import legt nichts doppelt an', () => {
    const erst = ifcInsProjekt(g, { floors: [{ name: '00 eg', elevationM: 0.2 }] }, 1)
    expect(erst.floors).toEqual([{ name: '00 eg', elevationM: 0.2 }, { name: '01 OG', elevationM: 3.5 }])
    const locations = erst.neueRahmen.map((r, i) => ({ ...r, id: String(i) }))
    const zweit = ifcInsProjekt(g, { floors: erst.floors, locations }, 1)
    expect(zweit).toMatchObject({ neueRahmen: [], schonDa: 2 })
  })

  it('fehlt ein Raum beim Wiederimport, kommt er neben seine Geschwister', () => {
    const erst = ifcInsProjekt(g, {}, 1)
    const nurSaal = erst.neueRahmen.filter((r) => r.name === 'Saal').map((r) => ({ ...r, id: 's', x: r.x + 500 }))
    const zweit = ifcInsProjekt(g, { locations: nurSaal }, 1)
    expect(zweit.neueRahmen).toHaveLength(1)
    expect(zweit.neueRahmen[0]).toMatchObject({ name: 'Regie', x: 1400, y: 400 })
  })
})
