// #1359 — Sonnenstand gegen Referenzwerte, Treffer durch Fenster.
import { describe, expect, it } from 'vitest'
import { sonneAmOrt, sonneTrifft, sonnenFensterAmTag, sonnenOrt, sonnenZiele, type Sonne, type SonnenZiel } from '../src/renderer/lib/sonnenBlendung'
import type { LocationFrame } from '../src/renderer/types/location'

const BERLIN = { lat: 52.52, lon: 13.405 }

// Referenz: NOAA Solar Calculator (gml.noaa.gov/grad/solcalc), Berlin
// 52.52 N / 13.405 E. Abweichung von suncalc unter 0,3 Grad bzw. 2 Minuten.
describe('sonneAmOrt gegen Referenzwerte', () => {
  it('Sommersonnenwende Berlin, wahrer Mittag: 60,9 Grad hoch, genau im Sueden', () => {
    // Wahrer Mittag 21.06.2026 in Berlin: 13:08 MESZ = 11:08 UTC.
    const s = sonneAmOrt(new Date('2026-06-21T11:08:00Z'), BERLIN.lat, BERLIN.lon)
    expect(s.elevationDeg).toBeCloseTo(90 - 52.52 + 23.44, 0)
    expect(Math.abs(s.azimutDeg - 180)).toBeLessThan(1)
  })

  it('Tag-und-Nacht-Gleiche am Aequator: Sonne im Zenit, morgens im Osten', () => {
    // 20.03.2026, Aequinoktium 14:46 UTC; Laenge so gewaehlt, dass dort Mittag ist.
    const mittag = sonneAmOrt(new Date('2026-03-20T12:07:00Z'), 0, 0)
    expect(mittag.elevationDeg).toBeGreaterThan(88.5)
    const morgen = sonneAmOrt(new Date('2026-03-20T08:07:00Z'), 0, 0)
    expect(Math.abs(morgen.azimutDeg - 90)).toBeLessThan(1)
    expect(morgen.elevationDeg).toBeCloseTo(30, 0)
  })

  it('Sonnenauf- und -untergang Berlin 21.06.: 04:43 und 21:33 MESZ', () => {
    // Horizont bei −0,833 Grad (Refraktion + Sonnenradius), wie NOAA.
    expect(sonneAmOrt(new Date('2026-06-21T02:43:00Z'), BERLIN.lat, BERLIN.lon).elevationDeg).toBeCloseTo(-0.833, 0)
    expect(sonneAmOrt(new Date('2026-06-21T19:33:00Z'), BERLIN.lat, BERLIN.lon).elevationDeg).toBeCloseTo(-0.833, 0)
  })

  it('Norden im Plan: 90 Grad dreht die Planrichtung um eine Viertelumdrehung', () => {
    const d = new Date('2026-06-21T11:08:00Z')
    const s0 = sonneAmOrt(d, BERLIN.lat, BERLIN.lon, 0)
    // Sonne im Sueden: auf dem Plan nach unten (+y).
    expect(s0.plan.y).toBeCloseTo(1, 2)
    const s90 = sonneAmOrt(d, BERLIN.lat, BERLIN.lon, 90)
    // Norden zeigt nach rechts, also Sueden nach links.
    expect(s90.plan.x).toBeCloseTo(-1, 2)
  })
})

const saal: LocationFrame = { id: 's', name: 'Saal', x: 0, y: 0, width: 1000, height: 1000, color: '#fff', fenster: ['rechts'] }
// 1 m = 100 px. LED-Wand in der Raummitte, 1,5 m hoch.
const wand: SonnenZiel = { id: 'w', name: 'LED', art: 'bildschirm', x: 500, y: 500, hoeheM: 1.5, raum: saal }
const sonne = (azimutPlanDeg: number, elevationDeg: number): Sonne => ({
  azimutDeg: azimutPlanDeg,
  elevationDeg,
  plan: { x: Math.sin((azimutPlanDeg * Math.PI) / 180), y: -Math.cos((azimutPlanDeg * Math.PI) / 180) },
})

describe('sonneTrifft', () => {
  it('flache Sonne durch das Fenster rechts trifft; zu steil ueber den Sturz, zu flach unter der Bruestung nicht', () => {
    // 5 m bis zur Wand: Hoehe am Fenster = 1,5 + 5 * tan(e).
    expect(sonneTrifft(wand, sonne(90, 5), 1)).toEqual({ fenster: 'rechts' })
    expect(sonneTrifft(wand, sonne(90, 20), 1)).toBeNull() // 1,5 + 1,82 = 3,3 m > Sturz
    expect(sonneTrifft({ ...wand, hoeheM: 0.2 }, sonne(90, 3), 1)).toBeNull() // 0,46 m < Bruestung
  })

  it('Sonne auf der Seite ohne Fenster oder unter dem Horizont trifft nicht', () => {
    expect(sonneTrifft(wand, sonne(270, 5), 1)).toBeNull()
    expect(sonneTrifft(wand, sonne(90, -1), 1)).toBeNull()
  })

  it('schraeger Strahl, der neben der Wand ankaeme, trifft nicht', () => {
    const ecke = { ...wand, x: 900, y: 50 }
    // Fast nach Norden: der Strahl verlaesst den Raum oben, nicht durch die rechte Wand.
    expect(sonneTrifft(ecke, sonne(10, 2), 1)).toBeNull()
  })

  it('Kamera: nur Sonne im Bild zaehlt', () => {
    const kamera: SonnenZiel = { ...wand, art: 'kamera', panGrad: 0, halbwinkelDeg: 30 }
    // Pan 0 = nach rechts, dort ist das Fenster.
    expect(sonneTrifft(kamera, sonne(90, 5), 1)).toEqual({ fenster: 'rechts', imBild: true })
    expect(sonneTrifft({ ...kamera, panGrad: 180 }, sonne(90, 5), 1)).toBeNull()
  })
})

describe('sonnenFensterAmTag', () => {
  it('Fenster rechts = Osten (Norden oben): in Berlin im Juni nur morgens Sonne', () => {
    const fenster = sonnenFensterAmTag(new Date(2026, 5, 21, 12), BERLIN, 0, [wand], 1)
    expect(fenster.length).toBeGreaterThan(0)
    for (const f of fenster) expect(f.von.getUTCHours()).toBeLessThan(10)
  })
})

describe('sonnenZiele und sonnenOrt', () => {
  const ohne: LocationFrame = { id: 'o', name: 'Flur', x: 2000, y: 0, width: 500, height: 500, color: '#fff' }
  const geraete = [
    { id: 'm', name: 'Vorschau', category: 'Monitors', x: 100, y: 100, width: 40, height: 20 },
    { id: 'l', name: 'LED-Wand Buehne', category: 'Video', x: 200, y: 100, width: 40, height: 20 },
    { id: 'k', name: 'CAM 1', category: 'Cameras', x: 300, y: 100, width: 40, height: 20, optik: { hoeheM: 2.2, panGrad: 45, bildwinkelGrad: 60 } },
    { id: 'a', name: 'Mischpult', category: 'Audio', x: 400, y: 100, width: 40, height: 20 },
    { id: 'f', name: 'Monitor Flur', category: 'Monitors', x: 2100, y: 100, width: 40, height: 20 },
  ]
  it('nur Bildschirme und Kameras in Raeumen mit Fenstern; Kamera mit Hoehe, Pan und halbem Bildwinkel', () => {
    const z = sonnenZiele({ equipment: geraete, locations: [saal, ohne] })
    expect(z.map((x) => [x.id, x.art])).toEqual([['m', 'bildschirm'], ['l', 'bildschirm'], ['k', 'kamera']])
    expect(z[2]).toMatchObject({ hoeheM: 2.2, panGrad: 45, halbwinkelDeg: 30, x: 320, y: 110 })
  })
  it('Ort: nur eine Adresse, deren Koordinaten zu ihr gehoeren; Raum mit Fenstern zuerst', () => {
    const alt = { ...ohne, address: 'Neu 1', geo: { lat: 1, lon: 1, for: 'Alt 1' } }
    expect(sonnenOrt([alt])).toBeUndefined()
    const flur = { ...ohne, address: 'A', geo: { lat: 10, lon: 10, for: 'A' } }
    const mitFenster = { ...saal, address: 'B', geo: { lat: 52, lon: 13, for: 'B' } }
    expect(sonnenOrt([flur, mitFenster])).toEqual({ lat: 52, lon: 13 })
  })
})
