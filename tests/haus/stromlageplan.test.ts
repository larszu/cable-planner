import { describe, expect, it } from 'vitest'
import { leeresGebaeude, type Gebaeude } from '../../src/renderer/haus/modell'
import { quelle } from '../../src/renderer/haus/quelle'
import { adapterListe, aushangHtml, verteilerAushang } from '../../src/renderer/haus/stromlageplan'
import { leseFacilityDatei, schreibeFacilityDatei } from '../../src/renderer/haus/uebernahme'

// Der Stromlageplan aussen (#1364): Verteiler mit Kennung, Nennstrom, Zaehler
// und Status, als Aushang.

const platz = (): Gebaeude => ({
  ...leeresGebaeude('platz', 'Festplatz'),
  raeume: [{ id: 'r1', name: 'Nordseite', hausbezeichner: 'N' }],
  verteilungen: [
    { id: 'v10', bezeichnung: 'UV 10', raumId: 'r1', art: 'unterverteilung', nennstromA: 63, status: 'keinAufbau' },
    {
      id: 'v2',
      bezeichnung: 'UV 2',
      raumId: 'r1',
      art: 'unterverteilung',
      nennstromA: 125,
      zaehlerNr: 'Z-4711',
      status: 'aufgebaut',
      hinweis: 'Sicherungswechsel 5 × 3 × NH2 315 A',
      adapter: '63 → 32 A, 32 → 16 A',
    },
    { id: 'v3', bezeichnung: 'UV 3', raumId: 'fehlt', art: 'unterverteilung', adapter: '63 → 32 A' },
  ],
  stromkreise: [{ id: 'k1', bezeichnung: 'F1', verteilungId: 'v2' }],
})

describe('verteilerAushang', () => {
  it('sortiert nach Kennung wie ein Mensch', () => {
    expect(verteilerAushang(platz()).map((z) => z.kennung)).toEqual(['UV 2', 'UV 3', 'UV 10'])
  })

  it('laesst leer, was der Verteiler nicht nennt', () => {
    const uv3 = verteilerAushang(platz())[1]!
    expect(uv3.nennstromA).toBeUndefined()
    expect(uv3.status).toBeUndefined()
    expect(uv3.zaehlerNr).toBe('')
    expect(uv3.ort).toBe('')
  })

  it('nennt Ort und Zahl der Kreise', () => {
    const uv2 = verteilerAushang(platz())[0]!
    expect(uv2.ort).toBe('Nordseite (N)')
    expect(uv2.kreise).toBe(1)
  })
})

describe('adapterListe', () => {
  it('fasst gleiche Adapter zusammen und nennt die Verteiler', () => {
    expect(adapterListe(platz())).toEqual([
      { adapter: '63 → 32 A', anzahl: 2, an: ['UV 2', 'UV 3'] },
      { adapter: '32 → 16 A', anzahl: 1, an: ['UV 2'] },
    ])
  })
})

describe('aushangHtml', () => {
  it('traegt Kennung, Nennstrom, Zaehler, Status als Wort und den Hinweis', () => {
    const html = aushangHtml(platz(), quelle, '2026-12-01')
    expect(html).toContain('UV 2')
    expect(html).toContain('125 A')
    expect(html).toContain('Z-4711')
    expect(html).toContain('Set up')
    expect(html).toContain('Not set up')
    expect(html).toContain('Sicherungswechsel 5 × 3 × NH2 315 A')
  })

  it('entschaerft Text aus dem Projekt', () => {
    const g = platz()
    g.verteilungen[0]!.hinweis = '<script>x</script>'
    expect(aushangHtml(g, quelle, '')).not.toContain('<script>x')
  })
})

describe('die neuen Felder in der Datei', () => {
  it('ueberleben den Rundlauf', () => {
    const u = leseFacilityDatei(schreibeFacilityDatei(platz(), []), [])!
    expect(u.gebaeude.verteilungen).toEqual(platz().verteilungen)
  })
})
