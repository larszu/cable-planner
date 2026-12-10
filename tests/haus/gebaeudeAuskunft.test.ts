import { describe, expect, it } from 'vitest'
import {
  adresseMehrdeutig,
  geschaltetVon,
  punkteMitLage,
  raeumeNachEtage,
  streckenBelegung,
  trassenZwischen,
  wegFrei,
} from '../../src/renderer/haus/gebaeudeAuskunft'
import { heileGebaeude, leeresGebaeude } from '../../src/renderer/haus/modell'
import type { Anschlusspunkt, Gebaeude, Schaltstelle, Steuerklinke, Trasse } from '../../src/renderer/haus/modell'

// ---------------------------------------------------------------------------
// Die Auskünfte des Gebäude-Werkzeugs über seine eigenen Daten (Issue #1).
//
// SIE SIND NICHT TEIL DES VERTRAGS, und das prüft `vertrag.test.ts` von der
// anderen Seite: dort darf keine unbenannte siebte Frage entstehen. Hier steht
// deshalb, was diese Auskünfte leisten — und vor allem, wo sie sich WEIGERN,
// eine Antwort zu erfinden.
// ---------------------------------------------------------------------------

const punkt = (teil: Partial<Anschlusspunkt> & { id: string }): Anschlusspunkt => ({
  bezeichnung: teil.id,
  art: 'dose',
  raumId: 'r-saal',
  anschlussart: 'schuko',
  netzform: 'TN-S',
  absicherungA: 16,
  charakteristik: 'B',
  rcdTyp: 'A',
  ...teil,
})

const trasse = (teil: Partial<Trasse> & { id: string }): Trasse => ({
  bezeichnung: teil.id,
  vonRaumId: 'r-saal',
  nachRaumId: 'r-regie',
  belegung: 'unbekannt',
  ...teil,
})

const stelle = (teil: Partial<Schaltstelle> & { id: string }): Schaltstelle => ({
  bezeichnung: teil.id,
  raumId: 'r-saal',
  bauart: 'ausschalter',
  schaltetPunkte: [],
  ...teil,
})

const haus = (teil: Partial<Gebaeude> = {}): Gebaeude =>
  heileGebaeude({
    ...leeresGebaeude('h', 'Haus'),
    raeume: [
      { id: 'r-saal', name: 'Saal', hausbezeichner: 'S-01' },
      { id: 'r-regie', name: 'Regie', hausbezeichner: 'R-01' },
    ],
    ...teil,
  })

describe('Wer schaltet diesen Punkt?', () => {
  it('nennt die benannte Stelle, wenn es eine gibt', () => {
    const g = haus({
      punkte: [punkt({ id: 'p1' })],
      schaltstellen: [stelle({ id: 's1', bezeichnung: 'Schalter links', schaltetPunkte: ['p1'] })],
    })
    const h = geschaltetVon(g, 'p1')
    expect(h.art).toBe('stelle')
    expect(h.art === 'stelle' && h.stelle.bezeichnung).toBe('Schalter links')
  })

  it('nimmt die Angabe des Betreibers, wenn keine Stelle benannt ist', () => {
    const g = haus({ punkte: [punkt({ id: 'p1', geschaltet: true })] })
    expect(geschaltetVon(g, 'p1').art).toBe('angabe')
  })

  it('unterscheidet „nein" von „niemand hat es gesagt"', () => {
    // DER KERN DIESER FUNKTION. Beides als `false` zu behandeln waere die
    // bequeme Antwort und die falsche: „nicht geschaltet" auf einem Blatt
    // heisst, dass jemand ein Netzteil an diese Dose haengt.
    const gNein = haus({ punkte: [punkt({ id: 'p1', geschaltet: false })] })
    const gStill = haus({ punkte: [punkt({ id: 'p1' })] })
    expect(geschaltetVon(gNein, 'p1').art).toBe('nein')
    expect(geschaltetVon(gStill, 'p1').art).toBe('unbekannt')
  })

  it('die Stelle schlaegt die Angabe — sie ist die genauere Auskunft', () => {
    // Wer eine Stelle benannt hat, hat mehr gesagt als „ja". Faellt diese
    // Reihenfolge weg, verliert die Antwort den Raum und die Bezeichnung,
    // also genau das, wonach jemand im Aufbau sucht.
    const g = haus({
      punkte: [punkt({ id: 'p1', geschaltet: true })],
      schaltstellen: [stelle({ id: 's1', schaltetPunkte: ['p1'] })],
    })
    expect(geschaltetVon(g, 'p1').art).toBe('stelle')
  })
})

describe('Trassen zwischen zwei Raeumen', () => {
  it('findet sie in BEIDEN Richtungen', () => {
    // Ein Leerrohr von A nach B ist dasselbe wie von B nach A. Wer nur eine
    // Richtung sucht, findet die Haelfte der Wege und plant eine zweite
    // Leitung, wo schon eine liegt.
    const g = haus({ trassen: [trasse({ id: 't1' })] })
    expect(trassenZwischen(g, 'r-saal', 'r-regie')).toHaveLength(1)
    expect(trassenZwischen(g, 'r-regie', 'r-saal')).toHaveLength(1)
  })

  it('meldet „keine-trasse" statt „voll", wenn es gar keinen Weg gibt', () => {
    // Zwei verschiedene Aussagen: „da ist ein Rohr und es ist voll" und „da
    // ist kein Rohr". Die erste laesst sich mit Aufwand aendern, die zweite
    // nicht.
    expect(wegFrei(haus(), 'r-saal', 'r-regie')).toBe('keine-trasse')
  })

  it('nimmt die beste Belegung, wenn mehrere Wege da sind', () => {
    const g = haus({
      trassen: [
        trasse({ id: 't-voll', belegung: 'voll' }),
        trasse({ id: 't-frei', belegung: 'frei' }),
      ],
    })
    expect(wegFrei(g, 'r-saal', 'r-regie')).toBe('frei')
  })

  it('laesst „unbekannt" NICHT als „frei" durchgehen', () => {
    // GEGENPROBE gegen die naheliegende Vereinfachung. Eine Trasse, bei der
    // niemand nachgesehen hat, ist kein Weg, auf den man sich verlaesst —
    // aber auch kein Ausschluss. Sie steht deshalb zwischen `teilbelegt` und
    // `voll` und nie an der Spitze.
    const g = haus({
      trassen: [
        trasse({ id: 't-unbekannt', belegung: 'unbekannt' }),
        trasse({ id: 't-teil', belegung: 'teilbelegt' }),
      ],
    })
    expect(wegFrei(g, 'r-saal', 'r-regie')).toBe('teilbelegt')
  })
})

describe('Punkte im Grundriss', () => {
  it('laesst Punkte ohne Lage WEG statt sie auf (0,0) zu legen', () => {
    // Ein Stapel Marken in der linken oberen Ecke sieht aus wie eine Aussage
    // ueber das Gebaeude und ist keine.
    const g = haus({
      punkte: [punkt({ id: 'p-mit', lage: { xM: 2, yM: 3 } }), punkt({ id: 'p-ohne' })],
    })
    const mit = punkteMitLage(g, 'r-saal')
    expect(mit.map((p) => p.id)).toEqual(['p-mit'])
    expect(mit[0].lage).toEqual({ xM: 2, yM: 3 })
  })

  it('nimmt nur die Punkte des gefragten Raums', () => {
    const g = haus({
      punkte: [
        punkt({ id: 'p-saal', lage: { xM: 1, yM: 1 } }),
        punkt({ id: 'p-regie', raumId: 'r-regie', lage: { xM: 1, yM: 1 } }),
      ],
    })
    expect(punkteMitLage(g, 'r-saal').map((p) => p.id)).toEqual(['p-saal'])
  })
})

describe('Ein altes Dokument ueberlebt die neuen Felder', () => {
  it('heilt fehlende Listen statt an ihnen zu sterben', () => {
    // `trassen` und `schaltstellen` kamen am 2026-09-10 dazu. Jede Datei, die
    // vorher geschrieben wurde, hat die Felder nicht — und ohne diese Stelle
    // wirft die erste Schleife darueber, und zwar nicht beim Laden, sondern
    // irgendwo in einer Sicht.
    const alt = { id: 'h', name: 'Haus', raeume: [], punkte: [] } as unknown as Gebaeude
    const geheilt = heileGebaeude(alt)
    expect(geheilt.trassen).toEqual([])
    expect(geheilt.schaltstellen).toEqual([])
    expect(geschaltetVon(geheilt, 'gibt-es-nicht').art).toBe('unbekannt')
  })
})

describe('Mehrdeutige Steuer-Adressen', () => {
  const klinke = (teil: Partial<Steuerklinke> & { id: string }): Steuerklinke => ({
    system: 'dali',
    adresse: '3',
    richtung: 'schalten',
    bedeutung: 'Saallicht',
    ...teil,
  })

  it('meldet eine DALI-Adresse OHNE Adressart', () => {
    // Der Fall aus alten Dokumenten: `adressart` kam spaeter dazu. „3" ist dann
    // eine Zahl ohne Reichweite — Vorschaltgeraet, Gruppe oder alles am Bus.
    expect(adresseMehrdeutig(klinke({ id: 'k1' }))).toBe(true)
  })

  it('schweigt, sobald die Art dabeisteht', () => {
    expect(adresseMehrdeutig(klinke({ id: 'k1', adressart: 'kurz' }))).toBe(false)
    expect(adresseMehrdeutig(klinke({ id: 'k2', adressart: 'gruppe' }))).toBe(false)
    expect(adresseMehrdeutig(klinke({ id: 'k3', adressart: 'broadcast' }))).toBe(false)
  })

  it('meldet KNX und sonstige NICHT', () => {
    // GEGENPROBE. Dort ist die Adresse aus sich heraus eindeutig; eine Warnung
    // an jeder Zeile waere Laerm, und Laerm liest nach der dritten Zeile
    // niemand mehr.
    for (const system of ['knx', 'sonstige'] as const) {
      expect(adresseMehrdeutig(klinke({ id: `k-${system}`, system }))).toBe(false)
    }
  })

  it('verlangt bei Crestron die Signalart und bei Vissonic die Reichweite', () => {
    expect(adresseMehrdeutig(klinke({ id: 'c0', system: 'crestron' }))).toBe(true)
    expect(adresseMehrdeutig(klinke({ id: 'v0', system: 'vissonic' }))).toBe(true)
    for (const adressart of ['digital', 'analog', 'seriell'] as const) {
      expect(adresseMehrdeutig(klinke({ id: `c-${adressart}`, system: 'crestron', adressart }))).toBe(false)
    }
    for (const adressart of ['kamera', 'mischer'] as const) {
      expect(adresseMehrdeutig(klinke({ id: `v-${adressart}`, system: 'vissonic', adressart }))).toBe(false)
    }
  })

  it('liest eine Art aus einem fremden System als fehlend', () => {
    // Eine Klinke, deren System nachtraeglich umgestellt wurde, traegt sonst
    // eine Art, die dort nichts bedeutet — z. B. DALI-„kurz" an einem Mischer.
    expect(adresseMehrdeutig(klinke({ id: 'x1', system: 'vissonic', adressart: 'kurz' }))).toBe(true)
    expect(adresseMehrdeutig(klinke({ id: 'x2', system: 'dali', adressart: 'digital' }))).toBe(true)
  })
})

describe('Räume nach Etage (cable-planner#911)', () => {
  it('folgt der Reihenfolge der Etagen-Liste, nicht der Höhe und nicht dem Namen', () => {
    const g = haus({
      etagen: [
        { id: 'e-og', name: 'OG', hoeheM: 4 },
        { id: 'e-eg', name: 'EG', hoeheM: 0 },
      ],
      raeume: [
        { id: 'r-a', name: 'A', etageId: 'e-eg', hausbezeichner: 'A' },
        { id: 'r-b', name: 'B', etageId: 'e-og', hausbezeichner: 'B' },
        { id: 'r-c', name: 'C', etageId: 'e-eg', hausbezeichner: 'C' },
      ],
    })
    expect(raeumeNachEtage(g).map((r) => r.id)).toEqual(['r-b', 'r-a', 'r-c'])
  })

  it('Räume ohne Etage — und mit einer, die es nicht gibt — stehen hinten', () => {
    // Vorne sähen sie aus wie das Untergeschoss.
    const g = haus({
      etagen: [{ id: 'e-eg', name: 'EG' }],
      raeume: [
        { id: 'r-ohne', name: 'Ohne', hausbezeichner: 'O' },
        { id: 'r-weg', name: 'Weg', etageId: 'e-weg', hausbezeichner: 'W' },
        { id: 'r-eg', name: 'EG', etageId: 'e-eg', hausbezeichner: 'E' },
      ],
    })
    expect(raeumeNachEtage(g).map((r) => r.id)).toEqual(['r-eg', 'r-ohne', 'r-weg'])
  })
})

describe('Aderbelegung einer Hausstrecke (Issue #15)', () => {
  const mitStrecke = (teil: Partial<Gebaeude> = {}): Gebaeude =>
    haus({
      strecken: [
        {
          id: 's1',
          bezeichnung: 'Tie-Line',
          vonRaumId: 'r-saal',
          nachRaumId: 'r-regie',
          adern: [{ nr: '1', stecker: 'BNC' }, { nr: '2' }, { nr: '3' }],
        },
        { id: 's2', bezeichnung: 'Andere', vonRaumId: 'r-saal', nachRaumId: 'r-regie' },
      ],
      ...teil,
    })

  it('ohne Zuordnung ist jede Ader frei', () => {
    const b = streckenBelegung(mitStrecke(), 's1')!
    expect(b.adern.map((a) => a.zustand)).toEqual(['frei', 'frei', 'frei'])
    expect(b.adern[0]!.ader.stecker).toBe('BNC')
  })

  it('eine Zuordnung mit Ader belegt genau diese — und nennt das Plan-Kabel', () => {
    const b = streckenBelegung(
      mitStrecke({ zuordnungen: [{ planKabelId: 'kabel-7', hausStreckeId: 's1', ader: '2' }] }),
      's1',
    )!
    expect(b.adern.map((a) => a.zustand)).toEqual(['frei', 'belegt', 'frei'])
    expect(b.adern[1]!.planKabelIds).toEqual(['kabel-7'])
    expect(b.adern[1]!.konflikt).toBe(false)
  })

  it('zwei Plan-Kabel auf derselben Ader sind ein Konflikt', () => {
    const b = streckenBelegung(
      mitStrecke({
        zuordnungen: [
          { planKabelId: 'kabel-7', hausStreckeId: 's1', ader: '3' },
          { planKabelId: 'kabel-8', hausStreckeId: 's1', ader: '3' },
        ],
      }),
      's1',
    )!
    expect(b.adern[2]).toMatchObject({ zustand: 'belegt', planKabelIds: ['kabel-7', 'kabel-8'], konflikt: true })
  })

  it('eine Ader, die die Strecke nicht führt, wird gemeldet und nicht verworfen', () => {
    const b = streckenBelegung(
      mitStrecke({ zuordnungen: [{ planKabelId: 'kabel-9', hausStreckeId: 's1', ader: '12' }] }),
      's1',
    )!
    expect(b.unbekannteAdern).toEqual([{ planKabelId: 'kabel-9', ader: '12' }])
    expect(b.adern.every((a) => a.zustand === 'frei')).toBe(true)
  })

  it('eine Zuordnung OHNE Ader macht die Adern unbekannt, nicht frei', () => {
    // Der Fall aus v1: „das Kabel liegt auf der Strecke". Welche Ader, sagt
    // niemand — „alle frei" wäre für eine davon falsch.
    const b = streckenBelegung(
      mitStrecke({
        zuordnungen: [
          { planKabelId: 'kabel-alt', hausStreckeId: 's1' },
          { planKabelId: 'kabel-7', hausStreckeId: 's1', ader: '1' },
        ],
      }),
      's1',
    )!
    expect(b.ganzeStrecke).toEqual(['kabel-alt'])
    expect(b.adern.map((a) => a.zustand)).toEqual(['belegt', 'unbekannt', 'unbekannt'])
  })

  it('Zuordnungen anderer Strecken zählen nicht mit', () => {
    const b = streckenBelegung(
      mitStrecke({ zuordnungen: [{ planKabelId: 'kabel-7', hausStreckeId: 's2', ader: '1' }] }),
      's1',
    )!
    expect(b.adern[0]!.zustand).toBe('frei')
    expect(b.unbekannteAdern).toEqual([])
  })

  it('eine Strecke ohne beschriebene Adern meldet jede genannte Ader als unbekannt', () => {
    const b = streckenBelegung(
      mitStrecke({ zuordnungen: [{ planKabelId: 'kabel-7', hausStreckeId: 's2', ader: '1' }] }),
      's2',
    )!
    expect(b.adern).toEqual([])
    expect(b.unbekannteAdern).toEqual([{ planKabelId: 'kabel-7', ader: '1' }])
  })

  it('eine doppelt vergebene Aderbezeichnung wird gemeldet', () => {
    const g = mitStrecke()
    g.strecken[0]!.adern = [{ nr: '1' }, { nr: '1' }, { nr: '2' }]
    expect(streckenBelegung(g, 's1')!.doppelteNr).toEqual(['1'])
  })

  it('eine unbekannte Strecke ergibt keine Belegung, statt einer leeren', () => {
    expect(streckenBelegung(mitStrecke(), 's-weg')).toBeUndefined()
  })
})
