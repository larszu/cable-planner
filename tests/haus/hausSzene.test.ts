import { describe, expect, it } from 'vitest'
import { hausSzene } from '../../src/renderer/haus/hausSzene'
import { grundrissAnsicht, lageplanStand, markeEntfernen, markeSetzen } from '../../src/renderer/haus/grundrissAnsicht'
import { leeresGebaeude, type Gebaeude } from '../../src/renderer/haus/modell'

const haus = (): Gebaeude => ({
  ...leeresGebaeude('h', 'Haus'),
  etagen: [
    { id: 'eg', name: 'EG', hoeheM: 0 },
    { id: 'og', name: '1. OG' },
  ],
  raeume: [
    { id: 'saal', name: 'Saal', etageId: 'eg', hausbezeichner: 'E.01', lage: { xM: 2, yM: 3, breiteM: 20, tiefeM: 10 }, grundriss: { quelle: 'x.png', meterProBild: 20 } },
    { id: 'regie', name: 'Regie', etageId: 'og', hausbezeichner: 'O.12' },
    { id: 'lager', name: 'Lager', hausbezeichner: '' },
  ],
  verteilungen: [
    { id: 'uv1', bezeichnung: 'UV 1', raumId: 'saal', art: 'unterverteilung', status: 'aufgebaut', nennstromA: 63, lage: { xM: 4, yM: 1 } },
    { id: 'uv2', bezeichnung: 'UV 2', raumId: 'saal', art: 'unterverteilung' },
  ],
  strecken: [{ id: 's', bezeichnung: 'Hausstrecke', vonRaumId: 'saal', nachRaumId: 'regie', adern: [{ nr: '1' }] as never }],
  punkte: [{ id: 'p', bezeichnung: 'CEE', art: 'einspeisung', raumId: 'saal' } as never],
})

describe('hausSzene', () => {
  it('nimmt Etagenhoehen aus der gemeinsamen Rechnung und markiert angenommene', () => {
    const s = hausSzene(haus(), { geschosshoeheM: 3.5 })
    expect(s.etagen.filter((e) => e.id).map((e) => [e.y, e.hoeheAngenommen])).toEqual([[0, false], [3.5, true]])
  })
  it('angegebene Lage gilt, fehlende wird schematisch eingereiht und so markiert', () => {
    const s = hausSzene(haus())
    const saal = s.raeume.find((r) => r.id === 'saal')!
    expect([saal.x, saal.z, saal.breite, saal.tiefe, saal.lageAngenommen]).toEqual([2, 3, 20, 10, false])
    const regie = s.raeume.find((r) => r.id === 'regie')!
    expect(regie.lageAngenommen).toBe(true)
    expect(regie.y).toBe(4)
  })
  it('ein Raum ohne Etage steht auf der Sammelstelle unter dem Haus', () => {
    const s = hausSzene(haus())
    const lager = s.raeume.find((r) => r.id === 'lager')!
    expect(lager.etageFehlt).toBe(true)
    expect(lager.y).toBeLessThan(0)
    expect(s.etagen.some((e) => e.id === null)).toBe(true)
  })
  it('Verteiler: angegebene Lage im Raum, sonst Raummitte', () => {
    const s = hausSzene(haus())
    expect(s.verteiler[0]!.pos).toMatchObject({ x: 6, z: 4 })
    expect(s.verteiler[0]!.lageAngegeben).toBe(true)
    expect(s.verteiler[1]!.pos).toMatchObject({ x: 12, z: 8 })
    expect(s.verteiler[1]!.lageAngegeben).toBe(false)
  })
  it('Strecke verbindet die Raeume und kennt den Etagenwechsel', () => {
    const s = hausSzene(haus())
    expect(s.strecken[0]).toMatchObject({ adern: 1, etagenwechsel: true })
  })
  it('leeres Haus: kein Umriss, nichts erfunden', () => {
    const s = hausSzene(leeresGebaeude('a', 'A'))
    expect(s.umriss).toBeNull()
    expect(s.raeume).toEqual([])
  })
})

describe('grundrissAnsicht', () => {
  it('rechnet Meter in Anteile der Bildbreite, beide Achsen mit der Breite', () => {
    const a = grundrissAnsicht(haus(), 'saal')!
    expect(a.marken.map((m) => [m.id, m.anteilX, m.anteilY])).toEqual([['uv1', 0.2, 0.05]])
    expect(a.offen.map((m) => m.id).sort()).toEqual(['p', 'uv2'])
  })
  it('ohne Massstab keine Anteile und der Hinweis', () => {
    const g = haus()
    g.raeume[0]!.grundriss = { quelle: 'x.png', meterProBild: 0 }
    const a = grundrissAnsicht(g, 'saal')!
    expect(a.massstabFehlt).toBe(true)
    expect(a.marken[0]!.anteilX).toBeNull()
  })
  it('unbekannter Raum gibt null', () => expect(grundrissAnsicht(haus(), 'nix')).toBeNull())
  it('markeSetzen und markeEntfernen sind rund; ohne Massstab bleibt alles', () => {
    const g = markeSetzen(haus(), 'saal', 'verteilung', 'uv2', 0.5, 0.25)
    expect(g.verteilungen[1]!.lage).toEqual({ xM: 10, yM: 5 })
    expect(markeEntfernen(g, 'verteilung', 'uv2').verteilungen[1]!.lage).toBeUndefined()
    const h = haus()
    h.raeume[0]!.grundriss = undefined
    expect(markeSetzen(h, 'saal', 'verteilung', 'uv2', 0.5, 0.5)).toBe(h)
  })
  it('Lageplan zaehlt Verteiler nach Stand, ohne Angabe als offen', () => {
    expect(lageplanStand(haus(), 'saal')).toEqual({ geplant: 0, aufgebaut: 1, keinAufbau: 0, eigenmessung: 0, offen: 1 })
  })
})
