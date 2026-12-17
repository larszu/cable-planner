import { describe, expect, it } from 'vitest'
import { glasfaserDiagrammSvg, glasfaserTable, kabelSchritte, streckenLaengeM, verlaufLaengeM } from '../src/renderer/lib/glasfaser'
import { leseHausDatei, FACILITY_FORMAT } from '../src/renderer/lib/hausDatei'
import type { Cable } from '../src/renderer/types/cable'

const datei = {
  format: FACILITY_FORMAT,
  version: 2,
  gebaeude: {
    id: 'g',
    name: 'Campus',
    etagen: [{ id: 'eg', name: 'EG', hoeheM: 0 }, { id: 'og', name: '3.OG', hoeheM: 12 }],
    raeume: [
      { id: 'hv', name: 'Hauptverteiler', hausbezeichner: 'HV', etageId: 'eg' },
      { id: 'ev', name: 'Etagenverteiler', hausbezeichner: 'EV3', etageId: 'og' },
      { id: 'hb', name: 'Haus B', hausbezeichner: 'B', etageId: 'eg' },
    ],
    punkte: [],
    klinken: [],
    strecken: [
      { id: 'st', bezeichnung: 'Steigweg', vonRaumId: 'hv', nachRaumId: 'ev', typ: 'OS2 12-fach', laengeM: 40, adern: [{ nr: '1', stecker: 'LC', signal: '12G-SDI' }, { nr: '2' }] },
      { id: 'au', bezeichnung: 'Trunk Haus B', vonRaumId: 'hv', nachRaumId: 'hb', typ: 'OS2 12-fach', verlauf: [{ lat: 52.0, lon: 8.0 }, { lat: 52.001, lon: 8.0 }], adern: [{ nr: '1' }] },
    ],
  },
}
const auskunft = leseHausDatei(JSON.stringify(datei), { quelle: 't.avfacility', gelesenAm: '2026-12-01T00:00:00Z' })!
const k = (id: string, o: Partial<Cable>) => ({ id, name: id, ...o }) as Cable

describe('glasfaser', () => {
  it('liest typ, laenge und verlauf optional', () => {
    expect(auskunft.strecken[0].typ).toBe('OS2 12-fach')
    expect(auskunft.strecken[1].verlauf).toHaveLength(2)
  })
  it('Laenge: Angabe vor Verlauf, sonst unbekannt', () => {
    expect(streckenLaengeM(auskunft.strecken[0])).toBe(40)
    expect(verlaufLaengeM(auskunft.strecken[1].verlauf!)).toBeGreaterThan(110)
    expect(streckenLaengeM(auskunft.strecken[1])).toBeCloseTo(111.2, 0)
    expect(streckenLaengeM({})).toBeUndefined()
  })
  it('Kette: erste Strecke plus weitere', () => {
    expect(kabelSchritte(k('a', { hausStreckeId: 'au', hausAder: '1', hausKette: [{ streckeId: 'st', ader: '2' }] }))).toEqual([
      { streckeId: 'au', ader: '1' },
      { streckeId: 'st', ader: '2' },
    ])
  })
  it('meldet Doppelbelegung ueber die Kette und zeigt den Signalweg', () => {
    const cables = [
      k('a', { hausStreckeId: 'au', hausAder: '1', hausKette: [{ streckeId: 'st', ader: '1' }] }),
      k('b', { hausStreckeId: 'st', hausAder: '1' }),
    ]
    const t = glasfaserTable({ hausAuskunft: auskunft, cables })
    const zeile = t.rows.find((r) => r[0] === 'Steigweg' && r[5] === '1')!
    expect(zeile[11]).toBe('doppelt belegt')
    expect(String(zeile[9])).toContain('Trunk Haus B #1 > Steigweg #1')
    expect(t.rows.find((r) => r[0] === 'Steigweg' && r[5] === '2')![11]).toBe('frei')
    expect(t.rows.find((r) => r[0] === 'Steigweg')![2]).toBe('EG')
  })
  it('Mengen: Summenzeile je Typ', () => {
    const z = glasfaserTable({ hausAuskunft: auskunft, cables: [] }).rows.find((r) => r[0] === 'Summe OS2 12-fach')!
    expect(z[4]).toBe('2 Strecken')
    expect(z[10]).toBeCloseTo(151.2, 0)
  })
  it('Diagramm entsteht aus denselben Daten, leer ohne Strecken', () => {
    const svg = glasfaserDiagrammSvg({ hausAuskunft: auskunft, cables: [] })
    expect(svg).toContain('Steigweg')
    expect(svg).toContain('Hauptverteiler')
    expect(glasfaserDiagrammSvg({ hausAuskunft: undefined, cables: [] })).toBe('')
  })
})
