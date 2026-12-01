import { describe, expect, it } from 'vitest'
import {
  alleGrundrisse,
  etageAusKnotenId,
  grundrissKnotenId,
  grundrissVon,
  mitGrundriss,
  ohneVerwaisteRahmenplaene,
  rahmenAm,
} from '../src/renderer/lib/grundriss/etagenPlaene'
import { inRahmenEingepasst } from '../src/renderer/lib/grundriss/planUebernahme'
import { gebaeudeSzene } from '../src/renderer/lib/gebaeudeSzene'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { Grundriss } from '../src/renderer/types/grundriss'
import type { LocationFrame } from '../src/renderer/types/location'

// #1381 — ein Plan je Rahmen (Raum/Ort).

const raum = (id: string, x: number, y: number, extra: Partial<LocationFrame> = {}): LocationFrame => ({
  id,
  name: id,
  x,
  y,
  width: 400,
  height: 200,
  color: '#38bdf8',
  ...extra,
})
// Ein typischer Detailplan: hochkant gescannt, Kalibrierung auf dem Bild.
const plan = (x: number, y: number): Grundriss => ({
  src: 'data:image/png;base64,',
  naturalWidth: 1000,
  naturalHeight: 2000,
  x,
  y,
  width: 1000,
  height: 2000,
  deckkraft: 0.6,
})

describe('Plan je Rahmen (#1381)', () => {
  it('wandert mit dem Rahmen, samt Kalibrierpunkten', () => {
    const r = raum('r1', 100, 100)
    let p = mitGrundriss({ locations: [r] }, { rahmen: 'r1' }, {
      ...plan(150, 120),
      kalibrierung: { art: 'zweiPunkt', a: { x: 150, y: 120 }, b: { x: 250, y: 120 }, meter: 5 },
    })
    expect(p.rahmenGrundrisse?.r1.x).toBe(50)
    // Den Rahmen verschieben, wie es jeder Weg tut: nur x/y des Rahmens.
    p = { ...p, locations: [{ ...r, x: 600, y: -40 }] }
    const g = grundrissVon(p, { rahmen: 'r1' })!
    expect([g.x, g.y]).toEqual([650, -20])
    expect(g.kalibrierung).toMatchObject({ a: { x: 650, y: -20 }, b: { x: 750, y: -20 } })
  })

  it('liegt auf der Etage seines Rahmens; ohne Rahmen faellt er weg', () => {
    const p = mitGrundriss({ locations: [raum('r1', 0, 0, { floor: '1.OG' })] }, { rahmen: 'r1' }, plan(0, 0))
    expect(alleGrundrisse(p).map((e) => [e.etage, e.rahmen])).toEqual([['1.og', 'r1']])
    expect(alleGrundrisse({ ...p, locations: [] })).toEqual([])
    expect(ohneVerwaisteRahmenplaene({ ...p, locations: [] }).rahmenGrundrisse).toBeUndefined()
  })

  it('Knoten-ID kennt Rahmen, Etage und allgemeinen Plan', () => {
    expect(etageAusKnotenId(grundrissKnotenId({ rahmen: 'abc' }))).toEqual({ rahmen: 'abc' })
    expect(etageAusKnotenId(grundrissKnotenId('EG'))).toBe('eg')
    expect(etageAusKnotenId(grundrissKnotenId(null))).toBeNull()
  })

  it('Ablage trifft den innersten Rahmen, nie einen Steigschacht', () => {
    const p = {
      locations: [
        raum('halle', 0, 0, { width: 2000, height: 2000 }),
        raum('regie', 100, 100),
        raum('schacht', 100, 100, { steigschacht: true, width: 50, height: 50 }),
      ],
    }
    expect(rahmenAm(p, { x: 120, y: 120 })).toBe('regie')
    expect(rahmenAm(p, { x: 1500, y: 1500 })).toBe('halle')
    expect(rahmenAm(p, { x: 5000, y: 0 })).toBeUndefined()
  })

  it('wird in den Rahmen eingepasst, Seitenverhaeltnis bleibt', () => {
    const g = inRahmenEingepasst(plan(0, 0), raum('r1', 100, 100))
    expect([g.x, g.y, g.width, g.height]).toEqual([250, 100, 100, 200])
  })

  it('Gebaeude 3D: auf der Etage des Rahmens, ein verborgener Raum nimmt ihn mit', () => {
    const locations = [raum('r1', 100, 50, { floor: '1.OG' })]
    const p = mitGrundriss({ locations }, { rahmen: 'r1' }, plan(100, 50))
    const daten = { equipment: [], cables: [], locations, floors: [{ name: 'EG', elevationM: 0 }, { name: '1.OG', elevationM: 4.5 }], plaene: alleGrundrisse(p) }
    const s = gebaeudeSzene(daten, { metersPer100px: 2, geschosshoeheM: 4 })
    expect(s.plaene).toEqual([{ etage: '1.og', rahmen: 'r1', src: 'data:image/png;base64,', x: 2, z: 1, y: 4.5, breite: 20, tiefe: 40, deckkraft: 0.6 }])
    expect(gebaeudeSzene(daten, { metersPer100px: 2, geschosshoeheM: 4, verborgeneRahmen: new Set(['r1']) }).plaene).toEqual([])
  })

  it('Kalibrierung bringt den Detailplan auf den Canvas-Massstab; Loeschen des Rahmens nimmt ihn mit', () => {
    const st = useProjectStore.getState()
    const locations = [raum('r1', 0, 0)]
    useProjectStore.setState({
      project: {
        ...st.project,
        locations,
        metadata: { ...st.project.metadata, lengthEstimation: { ...(st.project.metadata.lengthEstimation ?? {}), metersPer100px: 1 } as never },
      },
    })
    useProjectStore.getState().setGrundriss(plan(0, 0), { rahmen: 'r1' })
    // 5 m sind auf dem Plan 1000 px — der Canvas rechnet 1 m je 100 px,
    // also muss der Plan auf die Haelfte.
    useProjectStore.getState().kalibriereGrundriss({ art: 'zweiPunkt', a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, meter: 5 }, { rahmen: 'r1' })
    const g = grundrissVon(useProjectStore.getState().project, { rahmen: 'r1' })!
    expect([g.width, g.height, g.gesperrt]).toEqual([500, 1000, true])
    expect(g.kalibrierung).toMatchObject({ b: { x: 500, y: 0 } })
    // Der allgemeine Massstab bleibt, wie er war.
    expect(useProjectStore.getState().project.metadata.lengthEstimation?.metersPer100px).toBe(1)
    useProjectStore.getState().deleteLocation('r1')
    expect(useProjectStore.getState().project.rahmenGrundrisse).toBeUndefined()
  })
})
