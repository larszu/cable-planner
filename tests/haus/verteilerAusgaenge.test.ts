import { describe, expect, it } from 'vitest'
import { leeresGebaeude, type Gebaeude } from '../../src/renderer/haus/modell'
import { ausgangPhase, ausgangsAuskunft } from '../../src/renderer/haus/verteilerAusgaenge'
import { aushangHtml } from '../../src/renderer/haus/stromlageplan'
import { leseFacilityDatei, schreibeFacilityDatei } from '../../src/renderer/haus/uebernahme'

// #1364 — Ausgaenge als Ziel eines Kreises, Nennstrom je Ausgang, Phasenfolge.

const haus = (): Gebaeude => ({
  ...leeresGebaeude('h', 'Halle'),
  raeume: [{ id: 'r', name: 'Halle' }],
  verteilungen: [
    {
      id: 'v',
      bezeichnung: 'UV 1',
      raumId: 'r',
      art: 'unterverteilung',
      ausgaenge: [
        { id: 'a1', bezeichnung: '1', nennstromA: 16 },
        { id: 'a2', bezeichnung: '2', nennstromA: 16, phase: 'L3' },
        { id: 'a3', bezeichnung: '3' },
        { id: 'a4', bezeichnung: '4', nennstromA: 32 },
      ],
    },
    { id: 'w', bezeichnung: 'UV 2', raumId: 'r', art: 'unterverteilung', ausgaenge: [{ id: 'b1', bezeichnung: '1' }] },
  ],
  stromkreise: [
    { id: 'k1', bezeichnung: 'Licht A', verteilungId: 'v', ausgangId: 'a1', absicherungA: 10 },
    { id: 'k2', bezeichnung: 'Licht B', verteilungId: 'v', ausgangId: 'a1', absicherungA: 10 },
    { id: 'k3', bezeichnung: 'Ton', verteilungId: 'v', ausgangId: 'a2', absicherungA: 10 },
    { id: 'k4', bezeichnung: 'Frei', verteilungId: 'v', ausgangId: 'a3', absicherungA: 10 },
  ],
})

describe('Ausgangsphase', () => {
  it('folgt L1-L2-L3-L1 nach Position, solange nichts eingetragen ist', () => {
    const phasen = [0, 1, 2, 3].map((i) => ausgangPhase({ id: 'x', bezeichnung: '' }, i))
    expect(phasen.map((p) => p.phase)).toEqual(['L1', 'L2', 'L3', 'L1'])
    expect(phasen.every((p) => !p.angegeben)).toBe(true)
  })
  it('eingetragene Phase gewinnt', () => {
    expect(ausgangPhase({ id: 'x', bezeichnung: '', phase: 'L3' }, 0)).toEqual({ phase: 'L3', angegeben: true })
  })
})

describe('ausgangsAuskunft', () => {
  it('nennt den ueberlasteten Ausgang, kennt Phase und Kreise', () => {
    const g = haus()
    const a = ausgangsAuskunft(g, g.verteilungen[0])
    expect(a.basis).toBe('stated')
    expect(a.zeilen.map((z) => z.urteil)).toEqual(['zuviel', 'ok', 'unbekannt', 'unbekannt'])
    expect(a.zeilen[0].summeKreisA).toBe(20)
    expect(a.zeilen.map((z) => z.phase)).toEqual(['L1', 'L3', 'L3', 'L1'])
    expect(a.zeilen[2].phaseAngegeben).toBe(false)
    expect(a.zeilen[0].kreise.map((k) => k.id)).toEqual(['k1', 'k2'])
  })
  it('ohne eingetragenen Nennstrom: angenommen, kein Urteil', () => {
    const g = haus()
    const a = ausgangsAuskunft(g, g.verteilungen[1])
    expect(a.basis).toBe('assumed')
    expect(a.zeilen[0].urteil).toBe('unbekannt')
  })
})

describe('Haus-Datei und Aushang', () => {
  it('Ausgaenge und Kreisziel ueberleben das Schreiben und Lesen', () => {
    const u = leseFacilityDatei(schreibeFacilityDatei(haus(), []), [])!
    const g = u.gebaeude
    expect(g.verteilungen[0].ausgaenge).toHaveLength(4)
    expect(g.stromkreise.find((k) => k.id === 'k1')?.ausgangId).toBe('a1')
  })
  it('der Aushang listet die Ausgaenge mit Phase, ein Stern bei angenommener Phase', () => {
    const html = aushangHtml(haus(), (_k, en) => en, '1.1.')
    expect(html).toContain('L3')
    expect(html).toContain('L1 *')
    expect(html).toContain('32 A')
  })
})
