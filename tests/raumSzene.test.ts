import { describe, expect, it } from 'vitest'
import { HE_M, raumSzene } from '../src/renderer/lib/raumSzene'
import { raumObjekteHeilen } from '../src/renderer/lib/raumHeilung'
import { ausLichtTruss, ausVenueExchange, zuLichtTrusses, zuVenueExchange, type LichtTruss } from '../src/renderer/lib/raumKonverter'
import type { RaumObjekt } from '../src/renderer/types/raum'
import { gebaeudeSzene } from '../src/renderer/lib/gebaeudeSzene'
import type { VenueExchange } from '../src/renderer/avplan/floorplan/venueExchange'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({
  id, typ, name: id, lage: { xM: 0, yM: 0, zM: 6 }, ...over,
})

describe('raumSzene', () => {
  const traverse = o('T', 'traverse', { lage: { xM: 2, yM: 3, zM: 6 }, masse: { breiteM: 0.3, tiefeM: 0.3, hoeheM: 0.3 }, gewicht: { kg: 40, herkunft: 'planned' } })
  const lampe = (id: string, s: number, kg?: number): RaumObjekt =>
    o(id, 'geraet', { traegerId: 'T', versatz: { entlangM: s, gurt: 'unten' }, ...(kg ? { gewicht: { kg, herkunft: 'planned' as const } } : { gewicht: { herkunft: 'unknown' as const } }) })

  it('leitet Lage, Rolle, Positionsname und Unit Number ab', () => {
    const s = raumSzene([traverse, lampe('B', 3, 10), lampe('A', 1, 10)])
    const a = s.objekte.find((x) => x.id === 'A')!
    expect(a.pos).toEqual({ x: 3, y: 3, z: 5.85 })
    expect(a.rolle).toBe('last')
    expect(a.positionName).toBe('T')
    expect([a.einheitNr, s.objekte.find((x) => x.id === 'B')!.einheitNr]).toEqual([1, 2])
    expect(s.objekte.find((x) => x.id === 'T')!.rolle).toBe('traeger')
  })
  it('Drehung der Achse', () => {
    const s = raumSzene([{ ...traverse, drehungDeg: 90 }, lampe('A', 2, 5)])
    const a = s.objekte.find((x) => x.id === 'A')!
    expect(a.pos.x).toBeCloseTo(2)
    expect(a.pos.y).toBeCloseTo(5)
  })
  it('unbekanntes Gewicht ist nie 0 kg: Summe ist eine Untergrenze', () => {
    const s = raumSzene([traverse, lampe('A', 1, 10), lampe('B', 2)])
    expect(s.summen.get('T')).toEqual({ kg: 50, mindestens: true, unbekannt: 1 })
    expect(s.objekte.find((x) => x.id === 'B')!.eigenKg).toBeUndefined()
    const alle = raumSzene([traverse, lampe('A', 1, 10)])
    expect(alle.summen.get('T')).toMatchObject({ kg: 50, mindestens: false })
  })
  it('Rack: HE als Versatz', () => {
    const s = raumSzene([o('R', 'rack', { lage: { xM: 0, yM: 0, zM: 0 } }), o('G', 'geraet', { traegerId: 'R', versatz: { he: 11 } })])
    expect(s.objekte.find((x) => x.id === 'G')!.pos.z).toBeCloseTo(10 * HE_M)
  })
  it('Podest: Lage auf der Flaeche, Hoehe obendrauf', () => {
    const s = raumSzene([o('P', 'podest', { lage: { xM: 1, yM: 1, zM: 0 }, masse: { breiteM: 4, tiefeM: 2, hoeheM: 0.4 } }), o('Ti', 'tisch', { traegerId: 'P', versatz: { xM: 1, yM: 0.5 } })])
    expect(s.objekte.find((x) => x.id === 'Ti')!.pos).toEqual({ x: 2, y: 1.5, z: 0.4 })
  })
  it('Kettenzug: Kettenlaenge abgeleitet, wenn nicht angegeben', () => {
    const s = raumSzene([traverse, o('K', 'kettenzug', { traegerId: 'T', lage: { xM: 0, yM: 0, zM: 9 }, versatz: { entlangM: 1 } })])
    const k = s.objekte.find((x) => x.id === 'K')!
    expect(k.rolle).toBe('verbindung')
    expect(k.kettenlaengeAbgeleitet).toBe(true)
  })
  it('Fehler fuehren nicht zum Absturz: fehlender Traeger, Zyklus, doppelte Id', () => {
    const s = raumSzene([o('X', 'geraet', { traegerId: 'weg' }), o('A', 'geraet', { traegerId: 'B' }), o('B', 'geraet', { traegerId: 'A' }), o('A', 'geraet')])
    expect(s.probleme.map((p) => p.art).sort()).toEqual(['doppelte-id', 'traeger-fehlt', 'zyklus'].sort())
    expect(s.objekte).toHaveLength(3)
  })
  it('Messwert: 2000 Objekte rechnen schnell, wie gebaeudeSzene als Ausgangswert', () => {
    const viele: RaumObjekt[] = [traverse]
    for (let i = 0; i < 2000; i++) viele.push(lampe(`L${i}`, i * 0.01, 5))
    const t0 = performance.now()
    const s = raumSzene(viele)
    const raum = performance.now() - t0
    expect(s.summen.get('T')!.kg).toBe(40 + 2000 * 5)
    const t1 = performance.now()
    gebaeudeSzene({ equipment: [], cables: [], locations: [], floors: [] }, {} as never)
    const gebaeude = performance.now() - t1
    expect(raum).toBeLessThan(2000)
    expect(gebaeude).toBeLessThan(2000)
  })
})

describe('Konverter', () => {
  const venue = {
    name: 'Halle', persons: [], walls: [],
    stageObjects: [{ id: 's1', x: 1, y: 2, width: 6, height: 4, depth: 0.8, rotation: 10, label: 'Bühne' }],
    seatingBlocks: [{ id: 'b1', x: 5, y: 9, width: 8, rows: 10, rotationDeg: 5 }],
    videoWalls: [{ id: 'w1', x: 4, y: 1, widthM: 5, heightM: 3, bottomM: 2 }],
  } as unknown as VenueExchange['venue']
  it('venue-exchange: verlustfreier Rundlauf', () => {
    const r = ausVenueExchange(venue, 'raum1')
    expect(r.map((x) => x.typ)).toEqual(['podest', 'sitzblock', 'videowand'])
    expect(r[0]!.masse).toEqual({ breiteM: 6, tiefeM: 4, hoeheM: 0.8 })
    expect(r[0]!.gewicht).toBeUndefined()
    const zurueck = zuVenueExchange(JSON.parse(JSON.stringify(r)))
    expect(zurueck).toEqual({ stageObjects: venue.stageObjects, seatingBlocks: venue.seatingBlocks, videoWalls: venue.videoWalls })
  })
  const truss: LichtTruss = {
    id: 'tr1', name: 'Front', x: 1, y: 2, z: 6, lengthM: 8, weightKg: 60,
    hoists: [{ id: 'h1', offsetM: 1, chainLengthM: 3 }],
    fixtures: [{ id: 'f1', offsetM: 2, chord: 'unten', weightKg: 12 }, { id: 'f2', offsetM: 4 }],
  }
  it('light-Truss: Zuege und Geraete haengen an der Traverse; Rundlauf; Gewicht unbekannt bleibt unbekannt', () => {
    const r = ausLichtTruss(truss)
    expect(r.map((x) => x.typ)).toEqual(['traverse', 'kettenzug', 'geraet', 'geraet'])
    expect(r.slice(1).every((x) => x.traegerId === r[0]!.id)).toBe(true)
    expect(r[3]!.gewicht).toBeUndefined()
    expect(raumSzene(r).summen.get(r[0]!.id)).toMatchObject({ kg: 72, mindestens: true })
    expect(zuLichtTrusses(JSON.parse(JSON.stringify(r)))).toEqual([truss])
  })
})

describe('Heilung beim Laden', () => {
  it('verwirft Unbrauchbares, kappt Zyklen, macht ungueltiges Gewicht unbekannt', () => {
    const roh = [
      o('A', 'traverse', { gewicht: { kg: 0, herkunft: 'planned' } }),
      o('A', 'traverse'),
      { id: 'kaputt', typ: 'ufo', name: 'x', lage: { xM: 0, yM: 0 } },
      o('B', 'geraet', { traegerId: 'C', versatz: { entlangM: 1 } }),
      o('C', 'geraet', { traegerId: 'B' }),
      o('D', 'geraet', { traegerId: 'weg' }),
      null,
    ]
    const h = raumObjekteHeilen(roh)
    expect(h.map((x) => x.id)).toEqual(['A', 'B', 'C', 'D'])
    expect(h[0]!.gewicht).toEqual({ herkunft: 'planned' })
    expect(h.find((x) => x.id === 'D')!.traegerId).toBeUndefined()
    expect(h.filter((x) => x.id === 'B' || x.id === 'C').some((x) => !x.traegerId)).toBe(true)
    expect(raumObjekteHeilen(raumObjekteHeilen(roh))).toEqual(h)
    expect(raumObjekteHeilen('x')).toEqual([])
  })
})
