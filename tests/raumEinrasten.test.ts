import { describe, expect, it } from 'vitest'
import { ausrasten, einrasten, einrastVorschlag, masseAendern, masseZuruecksetzen } from '../src/renderer/lib/raumEinrasten'
import { raumSzene } from '../src/renderer/lib/raumSzene'
import { raumVorlage } from '../src/renderer/lib/raumVorlagen'
import { kabelLast } from '../src/renderer/lib/kabelLast'
import { riggingStatik } from '../src/renderer/lib/riggingStatik'
import { RIGGING_QUERSCHNITTE } from '../src/renderer/lib/riggingQuerschnitte'
import type { RaumObjekt } from '../src/renderer/types/raum'
import type { Cable } from '../src/renderer/types/cable'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 0 }, ...over })

describe('Einrasten als Beziehung (#1409)', () => {
  it('Geraet neben dem Tisch: Vorschlag mit Versatz auf der Flaeche, danach folgt die Lage dem Traeger', () => {
    const l = [o('T', 'tisch', { lage: { xM: 2, yM: 1, zM: 0 }, masse: { breiteM: 1.6, tiefeM: 0.8, hoeheM: 0.75 } }), o('G', 'geraet', { lage: { xM: 2.5, yM: 1.3, zM: 0 } })]
    const v = einrastVorschlag(l, 'G')!
    expect(v.traegerId).toBe('T')
    expect(v.versatz.xM).toBeCloseTo(0.5)
    expect(v.versatz.yM).toBeCloseTo(0.3)
    const neu = einrasten(l, 'G', v)
    expect(neu.find((x) => x.id === 'G')!.traegerId).toBe('T')
    const s = raumSzene(neu).objekte.find((x) => x.id === 'G')!
    expect(s.pos.x).toBeCloseTo(2.5)
    expect(s.pos.z).toBeCloseTo(0.75)
  })
  it('zu weit weg: kein Vorschlag; kein Einrasten an sich selbst oder den eigenen Anhang', () => {
    const l = [o('T', 'tisch', { masse: { breiteM: 1, tiefeM: 1, hoeheM: 0.7 } }), o('G', 'geraet', { lage: { xM: 9, yM: 9, zM: 0 } })]
    expect(einrastVorschlag(l, 'G')).toBeUndefined()
    const mit = [o('P', 'podest'), o('R', 'rack', { traegerId: 'P', versatz: { xM: 0, yM: 0 } })]
    expect(einrasten(mit, 'P', { traegerId: 'R', versatz: { xM: 0, yM: 0 } }).find((x) => x.id === 'P')!.traegerId).toBeUndefined()
  })
  it('Traverse: Versatz entlang der Achse, Gurt unten', () => {
    const l = [o('T', 'traverse', { laengeM: 6, lage: { xM: 0, yM: 0, zM: 5 } }), o('G', 'geraet', { lage: { xM: 2, yM: 0.2, zM: 4.5 } })]
    const v = einrastVorschlag(l, 'G')!
    expect(v.versatz).toEqual({ entlangM: 2, gurt: 'unten' })
  })
  it('Ausrasten behaelt die Lage im Raum', () => {
    const l = einrasten([o('T', 'tisch', { lage: { xM: 2, yM: 1, zM: 0 }, masse: { breiteM: 1.6, tiefeM: 0.8, hoeheM: 0.75 } }), o('G', 'geraet', { lage: { xM: 2.5, yM: 1.3, zM: 0 } })], 'G', { traegerId: 'T', versatz: { xM: 0.5, yM: 0.3 } })
    const frei = ausrasten(l, 'G').find((x) => x.id === 'G')!
    expect(frei.traegerId).toBeUndefined()
    expect(frei.versatz).toBeUndefined()
    expect(frei.lage).toEqual({ xM: 2.5, yM: 1.3, zM: 0.75 })
  })
})

describe('Masse tippbar', () => {
  it('fehlende Seiten kommen aus dem Standard; ungueltig aendert nichts; Zuruecksetzen', () => {
    const l = [o('T', 'tisch')]
    const a = masseAendern(l, 'T', { breiteM: 2 })[0]!
    expect(a.masse).toEqual({ breiteM: 2, tiefeM: 0.8, hoeheM: 0.75 })
    expect(masseAendern([a], 'T', { tiefeM: -1 })[0]!.masse!.tiefeM).toBe(0.8)
    expect(masseZuruecksetzen([a], 'T')[0]!.masse).toBeUndefined()
  })
})

describe('Vorlagen', () => {
  it('jede Vorlage ist in sich stimmig (Traeger vorhanden, Ids eindeutig)', () => {
    let n = 0
    for (const art of ['traverse', 'buehne', 'rackPodest'] as const) {
      const l = raumVorlage(art, { ids: () => `i${n++}`, raumId: 'R1' })
      expect(new Set(l.map((x) => x.id)).size).toBe(l.length)
      for (const x of l) if (x.traegerId) expect(l.some((y) => y.id === x.traegerId)).toBe(true)
      expect(raumSzene(l).probleme).toEqual([])
    }
  })
})

describe('Kabel als Last', () => {
  const kabel = (id: string, von: string, nach: string, over: Partial<Cable> = {}): Cable => ({ id, type: 'XLR', length: 10, fromEquipmentId: von, toEquipmentId: nach, fromPortId: 'a', toPortId: 'b', color: '#fff', ...over } as Cable)
  it('Gewicht je Objekt, Kabel zwischen zwei Objekten je zur Haelfte, ohne Laenge nicht gezaehlt', () => {
    const l = [o('A', 'geraet', { equipmentId: 'ea' }), o('B', 'geraet', { equipmentId: 'eb' })]
    const r = kabelLast(l, [kabel('1', 'ea', 'eb'), kabel('2', 'ea', 'extern'), kabel('3', 'ea', 'eb', { length: undefined })])
    expect(r.kabelKg['A']).toBeCloseTo(0.35 + 0.7)
    expect(r.kabelKg['B']).toBeCloseTo(0.35)
    expect(r.ohneGewicht).toBe(1)
  })
  it('geht in die Traversenbilanz ein', () => {
    const aufbau = (): RaumObjekt[] => [
      o('T', 'traverse', { laengeM: 8, profilId: 'H30V', gewicht: { kg: 50, herkunft: 'planned' }, lage: { xM: 0, yM: 0, zM: 6 } }),
      ...[0, 4, 8].map((s, i) => o(`Z${i}`, 'kettenzug', { traegerId: 'T', versatz: { entlangM: s }, kettenlaengeM: 3, wllKg: 500, gewicht: { kg: 20, herkunft: 'planned' } })),
      o('L', 'geraet', { traegerId: 'T', versatz: { entlangM: 4, gurt: 'unten' }, gewicht: { kg: 100, herkunft: 'planned' } }),
    ]
    const ohne = riggingStatik(aufbau(), { querschnitte: RIGGING_QUERSCHNITTE }).traeger[0]!.zuege.reduce((a, z) => a + z.kg, 0)
    const mit = riggingStatik(aufbau(), { querschnitte: RIGGING_QUERSCHNITTE, kabelKg: { L: 25 } }).traeger[0]!.zuege.reduce((a, z) => a + z.kg, 0)
    expect(mit - ohne).toBeCloseTo(25, 0)
  })
})
