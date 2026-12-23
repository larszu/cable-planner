// #1545 — je Verleiher eine Mietanfrage aus der Geräte-Stückliste.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  anfrageCsv,
  anfrageText,
  leseCent,
  mailtoLink,
  mietGruppen,
  mietPositionen,
  sucheVerleiher,
  type MietEingabe,
  type Verleiher,
} from '../src/renderer/lib/mietanfrage'
import { heileMietdaten, useMietanfrageStore } from '../src/renderer/store/mietanfrageStore'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { PlanBom } from '../src/renderer/lager'

const t = (_k: string, f: string) => f
const zeile = (model: string, quantity: number, extra: Partial<PlanBom['rows'][number]> = {}) =>
  ({ model, quantity, outcome: 'unmatched', location: '', modelIsDeviceName: false, typeTargetIds: [], ...extra }) as PlanBom['rows'][number]

// Drei gemischte Quellen: Eigenbestand reicht nicht ganz, zwei Verleiher, eine Position offen.
const missing = [
  zeile('Kamera X', 4, { outcome: 'matched-by-type', short: 1, deviceTypeId: 'kam' }),
  zeile('Funkstrecke', 2),
  zeile('Monitor 24"', 3, { outcome: 'proposed-by-name' }),
]
const NORD: Verleiher = { id: 'n', name: 'Verleih Nord', ort: 'Hamburg', email: 'angebot@example.org' }
const SUED: Verleiher = { id: 's', name: 'Technik Süd', ort: 'München', email: '' }
const eingaben: Record<string, MietEingabe> = {
  kam: { verleiherId: 'n', tagessatzCent: 15000 },
  'name:funkstrecke': { verleiherId: 's', menge: 3 },
}
const pos = () => mietPositionen({ missing }, eingaben, 2)

describe('Bedarf und Schätzung', () => {
  it('fragt nur an, was fehlt: Fehlmenge bei Deckung, sonst alles', () => {
    expect(mietPositionen({ missing }, {}, 1).map((p) => [p.modell, p.menge])).toEqual([
      ['Kamera X', 1],
      ['Funkstrecke', 2],
      ['Monitor 24"', 3],
    ])
  })

  it('Menge × Tage × Satz; ohne Satz keine Null, sondern „ohne Preis“', () => {
    const [nord, sued, offen] = mietGruppen(pos(), [NORD, SUED])
    expect([nord.verleiher?.id, nord.summeCent, nord.ohnePreis]).toEqual(['n', 30000, 0])
    expect([sued.verleiher?.id, sued.positionen[0].menge, sued.summeCent, sued.ohnePreis]).toEqual(['s', 3, 0, 1])
    expect([offen.verleiher, offen.positionen[0].modell]).toEqual([null, 'Monitor 24"'])
  })

  it('gelöschter Verleiher: seine Positionen werden wieder offen, keine geht verloren', () => {
    const g = mietGruppen(pos(), [SUED])
    expect(g.flatMap((x) => x.positionen)).toHaveLength(3)
    expect(g.at(-1)!.positionen.map((p) => p.modell)).toEqual(['Kamera X', 'Monitor 24"'])
  })

  it('liest Beträge mit Komma und Punkt, Unlesbares bleibt unbekannt', () => {
    expect(['12,50', '12.5', '0', '', 'abc', '-3'].map(leseCent)).toEqual([1250, 1250, 0, undefined, undefined, undefined])
  })

  it('sucht über Name und Ort', () => {
    expect(sucheVerleiher([NORD, SUED], 'münch technik').map((v) => v.id)).toEqual(['s'])
  })
})

describe('Entwürfe', () => {
  const kopf = { projekt: 'Testshow', tage: 2, zeitraum: '' }

  it('nennen nur die Positionen dieses Verleihers und nie die eigene Schätzung', () => {
    const [nord] = mietGruppen(pos(), [NORD, SUED])
    const text = anfrageText(nord, kopf, t)
    expect(text).toContain('1 × Kamera X')
    expect(text).not.toContain('Funkstrecke')
    for (const s of [text, anfrageCsv(nord, kopf)]) expect(s).not.toMatch(/150|300/)
  })

  it('Katalogmodell beginnt nicht als Tabellenformel beim Verleiher', () => {
    const [nord] = mietGruppen(pos(), [NORD, SUED])
    const modell = '=1+2'
    const g = { ...nord, positionen: [{ ...nord.positionen[0], modell }] }
    expect(anfrageCsv(g, kopf)).toContain(";'=1+2;")
    expect(anfrageText(g, kopf, t)).toContain(modell)
  })

  it('mailto trägt Umlaute und Umbrüche richtig', () => {
    const url = new URL(mailtoLink('a@example.org', 'Größe & Preis', 'Zeile 1\nZeile 2'))
    expect(url.pathname).toBe('a@example.org')
    expect(url.searchParams.get('subject')).toBe('Größe & Preis')
    expect(url.searchParams.get('body')).toBe('Zeile 1\r\nZeile 2')
  })
})

describe('Speicher', () => {
  beforeEach(() => localStorage.clear())

  it('Verleiher und Preise stehen nur lokal, nicht im Projekt', () => {
    const s = useMietanfrageStore.getState()
    s.setzeVerleiher(NORD)
    s.setzeEingabe('p1', 'kam', { tagessatzCent: 15000 })
    s.setzeEingabe('p1', 'kam', { verleiherId: 'n' })
    const gespeichert = heileMietdaten(JSON.parse(localStorage.getItem('cable-planner:mietanfrage:v1')!))
    expect(gespeichert.projekte.p1.eingaben.kam).toEqual({ tagessatzCent: 15000, verleiherId: 'n' })
    expect(JSON.stringify(useProjectStore.getState().project)).not.toContain('Verleih Nord')
  })

  it('kaputte Daten sprengen nichts', () => {
    expect(heileMietdaten('x')).toEqual({ verleiher: [], projekte: {} })
    expect(heileMietdaten({ verleiher: [{ id: 1 }, NORD], projekte: { a: null, b: { tage: -2 } } })).toEqual({
      verleiher: [NORD],
      projekte: { b: { tage: 1, zeitraum: '', eingaben: {} } },
    })
  })
})
