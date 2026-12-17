import { describe, expect, it } from 'vitest'
import { zoomSicht, zoomObjekte } from '../src/renderer/lib/zoomSicht'
import { hausSzene } from '../src/renderer/haus/hausSzene'
import { raumSzene } from '../src/renderer/lib/raumSzene'
import type { RaumObjekt } from '../src/renderer/types/raum'
import type { Gebaeude } from '../src/renderer/haus/modell'

const g = {
  etagen: [{ id: 'E0', name: 'EG' }, { id: 'E1', name: 'OG', hoeheM: 4 }],
  raeume: [
    { id: 'R1', name: 'Regie', hausbezeichner: 'R1', etageId: 'E0', lage: { xM: 10, yM: 20, breiteM: 8, tiefeM: 6 } },
    { id: 'R2', name: 'Saal', hausbezeichner: 'R2', etageId: 'E1', lage: { xM: 0, yM: 0, breiteM: 20, tiefeM: 10 } },
  ],
  verteilungen: [], strecken: [], punkte: [], schaltstellen: [], klinken: [], maengel: [],
} as unknown as Gebaeude
const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 1, yM: 2, zM: 0 }, ...over })
const objekte = [
  o('T', 'traverse', { raumId: 'R2', laengeM: 6 }),
  o('L', 'geraet', { raumId: 'R2', traegerId: 'T', versatz: { entlangM: 1, gurt: 'unten' } }),
  o('X', 'tisch', { raumId: 'R1' }),
]

describe('zoomSicht', () => {
  const haus = hausSzene(g)
  const raum = raumSzene(objekte)
  it('Haus zeigt alle Raeume, Etage nur ihre Raeume und Objekte', () => {
    expect(zoomSicht(haus, raum, objekte, 'haus').raeume).toHaveLength(2)
    const e = zoomSicht(haus, raum, objekte, 'etage', { etageId: 'E0' })
    expect(e.stufe).toBe('etage')
    expect(e.raeume.map((r) => r.id)).toEqual(['R1'])
    expect(e.objekte.map((x) => x.id)).toEqual(['X'])
  })
  it('Raum zeigt nur seine Objekte, Kamera blickt in den Raum', () => {
    const r = zoomSicht(haus, raum, objekte, 'raum', { raumId: 'R1' })
    expect(r.objekte.map((x) => x.id)).toEqual(['X'])
    expect(r.fokus.mitte[0]).toBeCloseTo(14, 5)
    expect(r.fokus.mitte[2]).toBeCloseTo(23, 5)
  })
  it('Traeger fokussiert den Traeger samt Anhang', () => {
    const t = zoomSicht(haus, raum, objekte, 'traeger', { traegerId: 'T' })
    expect(t.stufe).toBe('traeger')
    expect(t.fokus.abstand).toBeGreaterThanOrEqual(3)
  })
  it('fehlende Auswahl faellt auf die groebere Stufe zurueck, ohne Fehler', () => {
    expect(zoomSicht(haus, raum, objekte, 'traeger').stufe).toBe('haus')
    expect(zoomSicht(haus, raum, objekte, 'raum', { raumId: 'gibt-es-nicht' }).stufe).toBe('haus')
  })
  it('Objekte stehen in Hausmetern: Raumecke plus Lage, y oben', () => {
    const z = zoomObjekte(raum, objekte, haus).find((x) => x.id === 'X')!
    expect(z.mitte[0]).toBeCloseTo(10 + 1, 5)
    expect(z.mitte[2]).toBeCloseTo(20 + 2, 5)
  })
  it('ohne Raeume und Objekte: kein Absturz', () => {
    const leer = hausSzene({ ...g, raeume: [], etagen: [] } as unknown as Gebaeude)
    expect(zoomSicht(leer, raumSzene([]), [], 'haus').fokus.abstand).toBeGreaterThan(0)
  })
})
