import { describe, expect, it } from 'vitest'
import { geoPunkt, grad, planGrenzen, planZuGeo, punktAufPlan } from '../src/renderer/lib/streckenPlan'
import { leeresGebaeude } from '../src/renderer/haus/modell'
import { auskunftAusGebaeude } from '../src/renderer/haus/uebernahme'
import { leseGebaeude, serialisiereGebaeude } from '../src/renderer/haus/gebaeudeDatei'
import { glasfaserDiagrammSvg, glasfaserTable } from '../src/renderer/lib/glasfaser'

const felder = { nord: '52,002', sued: '52', west: '-1', ost: '0' }
const bbox = planGrenzen(felder)!

describe('Außenstrecken auf genordetem Lageplan (#1466)', () => {
  it('setzt Ecken und Wegpunkte unabhängig von der Anzeigegröße', () => {
    expect(planZuGeo(bbox, 0, 0)).toEqual({ lat: 52.002, lon: -1 })
    expect(planZuGeo(bbox, 1, 1)).toEqual({ lat: 52, lon: 0 })
    const p = punktAufPlan(bbox, planZuGeo(bbox, 0.225, 0.7))
    expect(p.x).toBeCloseTo(0.225)
    expect(p.y).toBeCloseTo(0.7)
  })
  it('verwirft fehlende, vertauschte und ungültige Grenzen', () => {
    for (const patch of [{ west: '' }, { nord: '52' }, { sued: '53' }, { ost: '-5' }, { west: '-181' }]) {
      expect(planGrenzen({ ...felder, ...patch })).toBeUndefined()
    }
    expect(grad('0', 90)).toBe(0)
    expect(grad('90.1', 90)).toBeUndefined()
    expect([null, {}, { lat: null, lon: 3 }, { lat: 1, lon: Infinity }].some(geoPunkt)).toBe(false)
  })
  it('behält den Verlauf in der Gebäudedatei und verwendet dieselbe Länge für Tabelle und Diagramm', () => {
    const g = leeresGebaeude('haus', 'Campus')
    g.raeume = ['A', 'B'].map(id => ({ id, name: id, hausbezeichner: id }))
    const verlauf = [0, 0.25, 0.5].map(y => planZuGeo(bbox, 0.5, y))
    g.strecken = [{ id: 's', bezeichnung: 'Trunk', typ: 'OS2', vonRaumId: 'A', nachRaumId: 'B', verlauf }]
    const neu = leseGebaeude(serialisiereGebaeude(g))!
    const hausAuskunft = auskunftAusGebaeude(neu, { quelle: 'Campus', gelesenAm: '2026-12-31' })
    expect(hausAuskunft.strecken[0].verlauf).toEqual(verlauf)
    const plan = { hausAuskunft, cables: [] }
    expect(glasfaserTable(plan).rows.at(-1)?.[10]).toBe(111.2)
    expect(glasfaserDiagrammSvg(plan)).toContain('111.2 m')
  })
})
