import { beforeEach, describe, expect, it } from 'vitest'
import { leseHausDatei } from '../../src/renderer/lib/hausDatei'
import { heileGebaeude, leeresGebaeude, type Gebaeude } from '../../src/renderer/haus/modell'
import { serialisiereGebaeude } from '../../src/renderer/haus/gebaeudeDatei'
import {
  auskunftAusGebaeude,
  gebaeudeMitPlan,
  leseFacilityDatei,
  schreibeFacilityDatei,
} from '../../src/renderer/haus/uebernahme'
import { useGebaeudeStore } from '../../src/renderer/haus/gebaeudeStore'
import { useProjectStore } from '../../src/renderer/store/projectStore'

// ---------------------------------------------------------------------------
// Der Konverter fuer Projektdateien des lz-facility-planners (#1374).
//
// Gemessen wird die Zusage „nichts geht verloren": jedes Feld, das der
// facility-planner schreibt, steht nach Einlesen und Zurueckschreiben wieder
// in der Datei — auch die, die der alte Leser (`leseHausDatei`) liegen liess.
// ---------------------------------------------------------------------------

/** Ein Gebaeude, das JEDES Feld des Modells mindestens einmal traegt. */
const vollesHaus = (): Gebaeude => ({
  id: 'haus-voll',
  name: 'Stadthalle',
  etagen: [
    { id: 'e-eg', name: 'EG', hoeheM: 0 },
    { id: 'e-og', name: '1. OG' },
  ],
  raeume: [
    {
      id: 'r-saal',
      name: 'Saal',
      etageId: 'e-eg',
      hausbezeichner: 'EG.01',
      grundriss: { quelle: 'planbild:0123456789abcdef', meterProBild: 32 },
      lage: { xM: 0, yM: 0, breiteM: 30, tiefeM: 20 },
    },
    { id: 'r-regie', name: 'Regie', etageId: 'e-og', hausbezeichner: 'OG.04' },
  ],
  punkte: [
    {
      id: 'p-cee',
      bezeichnung: 'CEE 63 Buehne links',
      art: 'einspeisung',
      raumId: 'r-saal',
      anschlussart: 'cee63',
      netzform: 'TN-S',
      absicherungA: 63,
      charakteristik: 'C',
      rcdTyp: 'B',
      dauerleistungW: 30000,
      stromkreisId: 'k-1',
      lage: { xM: 2, yM: 18 },
      hinweis: 'nur mit Hausmeister',
    },
    {
      id: 'p-dose',
      bezeichnung: 'Bodentank 3',
      art: 'dose',
      raumId: 'r-saal',
      anschlussart: 'schuko',
      netzform: 'TN-S',
      absicherungA: 16,
      charakteristik: 'B',
      rcdTyp: 'A',
      stromkreisId: 'k-2',
      montage: 'boden',
      bauform: 'bodentank',
      geschaltet: true,
      gedimmt: false,
      belegtDurch: 'Beamer-Lift',
    },
  ],
  stromkreise: [
    { id: 'k-1', bezeichnung: 'F12', verteilungId: 'v-1', rcdId: 'Q3', absicherungA: 63, charakteristik: 'C' },
    { id: 'k-2', bezeichnung: 'F14', verteilungId: 'v-1' },
  ],
  verteilungen: [{ id: 'v-1', bezeichnung: 'UV Saal', raumId: 'r-saal', art: 'unterverteilung' }],
  klinken: [
    { id: 'kl-1', system: 'knx', adresse: '1/2/3', richtung: 'schalten', bedeutung: 'Saallicht an/aus' },
    { id: 'kl-2', system: 'dali', adresse: '3', adressart: 'gruppe', richtung: 'lesen', bedeutung: 'Rang' },
  ],
  strecken: [
    {
      id: 's-1',
      bezeichnung: 'HS-01',
      vonRaumId: 'r-saal',
      nachRaumId: 'r-regie',
      vonBlende: 'B2',
      nachBlende: 'W-12',
      adern: [{ nr: '1', stecker: 'BNC', signal: '12G-SDI' }, { nr: '2' }],
    },
  ],
  trassen: [
    {
      id: 't-1',
      bezeichnung: 'Leerrohr DN50',
      vonRaumId: 'r-saal',
      nachRaumId: 'r-regie',
      belegung: 'teilbelegt',
      freiQuerschnittMm2: 400,
      hinweis: '2x Cat7',
    },
  ],
  schaltstellen: [
    {
      id: 'sch-1',
      bezeichnung: 'Zeitschaltuhr Foyer',
      raumId: 'r-saal',
      bauart: 'zeitschaltuhr',
      schaltetPunkte: ['p-dose'],
      hinweis: 'schaltet ab 22:00',
      lage: { xM: 1, yM: 1 },
    },
  ],
  zuordnungen: [
    { planKabelId: 'kabel-hier', hausStreckeId: 's-1', ader: '1', erklaertVon: 'LZ' },
    { planKabelId: 'kabel-fremd', hausStreckeId: 's-1', ader: '2' },
  ],
  maengel: [
    { id: 'm-1', hausObjektId: 'p-dose', befund: 'Deckel klemmt', gemeldetAm: '2026-11-02T10:00:00.000Z', gemeldetVon: 'LZ' },
  ],
  hausForeign: { pruefprotokoll: { stand: '2026-08' } },
})

describe('leseFacilityDatei', () => {
  it('uebernimmt jedes Feld — ein Rundlauf aendert nichts', () => {
    const datei = serialisiereGebaeude(vollesHaus())
    const u = leseFacilityDatei(datei, [])
    expect(u).not.toBeNull()
    expect(JSON.parse(schreibeFacilityDatei(u!.gebaeude, [])).gebaeude).toEqual(vollesHaus())
  })

  it('traegt, was der alte Auszug liegen liess', () => {
    const u = leseFacilityDatei(serialisiereGebaeude(vollesHaus()), [])!
    expect(u.gebaeude.verteilungen).toHaveLength(1)
    expect(u.gebaeude.stromkreise).toHaveLength(2)
    expect(u.gebaeude.trassen).toHaveLength(1)
    expect(u.gebaeude.schaltstellen).toHaveLength(1)
    expect(u.gebaeude.maengel).toHaveLength(1)
    expect(u.gebaeude.raeume[0]!.grundriss?.meterProBild).toBe(32)
    expect(u.gebaeude.hausForeign).toEqual({ pruefprotokoll: { stand: '2026-08' } })
  })

  it('legt Zuordnungen auf Kabel dieses Plans ans Kabel und laesst fremde in der Liste', () => {
    const u = leseFacilityDatei(serialisiereGebaeude(vollesHaus()), [{ id: 'kabel-hier' }])!
    expect(u.kabelZuordnungen).toEqual([{ kabelId: 'kabel-hier', hausStreckeId: 's-1', hausAder: '1' }])
    expect(u.gebaeude.zuordnungen.map((z) => z.planKabelId)).toEqual(['kabel-fremd'])
  })

  it('ein Kabel, das schon eine Strecke nennt, behaelt sie', () => {
    const u = leseFacilityDatei(serialisiereGebaeude(vollesHaus()), [
      { id: 'kabel-hier', hausStreckeId: 's-anders' },
    ])!
    expect(u.kabelZuordnungen).toEqual([])
  })

  it('heilt eine v1-Datei: Freitext-Etagen werden zur Liste', () => {
    const v1 = JSON.stringify({
      format: 'avplan-facility',
      version: 1,
      gebaeude: {
        id: 'alt',
        name: 'Altbau',
        raeume: [
          { id: 'r1', name: 'Saal', etage: 'EG', hausbezeichner: '0.01' },
          { id: 'r2', name: 'Foyer', etage: 'EG', hausbezeichner: '0.02' },
        ],
        punkte: [],
      },
    })
    const u = leseFacilityDatei(v1, [])!
    expect(u.gebaeude.etagen).toEqual([{ id: 'etage:EG', name: 'EG' }])
    expect(u.gebaeude.raeume.every((r) => r.etageId === 'etage:EG')).toBe(true)
    expect(u.gebaeude.trassen).toEqual([])
  })

  it('weist fremde und neuere Dateien ab, statt sie halb zu lesen', () => {
    expect(leseFacilityDatei('{"format":"avplan-inventory","version":1}', [])).toBeNull()
    expect(leseFacilityDatei(JSON.stringify({ format: 'avplan-facility', version: 99, gebaeude: { id: 'x' } }), [])).toBeNull()
    expect(leseFacilityDatei('kein json', [])).toBeNull()
  })
})

describe('auskunftAusGebaeude', () => {
  it('ist dasselbe, was der Leser aus der Datei macht', () => {
    const meta = { quelle: 'halle.avfacility', gelesenAm: '2026-12-01T00:00:00.000Z' }
    expect(auskunftAusGebaeude(vollesHaus(), meta)).toEqual(
      leseHausDatei(serialisiereGebaeude(vollesHaus()), meta),
    )
  })
})

describe('gebaeudeMitPlan', () => {
  it('das Kabel des Plans gewinnt gegen den Listeneintrag mit seiner Id', () => {
    const g = gebaeudeMitPlan(vollesHaus(), [{ id: 'kabel-hier', hausStreckeId: 's-1', hausAder: ' 2 ' }])
    expect(g.zuordnungen).toEqual([
      { planKabelId: 'kabel-fremd', hausStreckeId: 's-1', ader: '2' },
      { planKabelId: 'kabel-hier', hausStreckeId: 's-1', ader: '2' },
    ])
  })
})

describe('das Gebaeude im Projekt', () => {
  beforeEach(() => useProjectStore.getState().setGebaeude(undefined))

  it('leitet die Auskunft im selben Schritt ab', () => {
    useProjectStore.getState().setGebaeude(vollesHaus(), 'halle.avfacility')
    const p = useProjectStore.getState().project
    expect(p.hausAuskunft?.quelle).toBe('halle.avfacility')
    expect(p.hausAuskunft?.punkte.map((x) => x.id)).toEqual(['p-cee', 'p-dose'])
    useGebaeudeStore.getState().punktAendern('p-dose', { gedimmt: true })
    expect(useProjectStore.getState().project.hausAuskunft?.punkte[1]?.gedimmt).toBe(true)
  })

  it('ohne Gebaeude bleibt eine eingelesene Abschrift unberuehrt', () => {
    const abschrift = leseHausDatei(serialisiereGebaeude(vollesHaus()), { quelle: 'x', gelesenAm: 'y' })!
    useProjectStore.getState().setHausAuskunft(abschrift)
    expect(useProjectStore.getState().project.gebaeude).toBeUndefined()
    expect(useProjectStore.getState().project.hausAuskunft).toBe(abschrift)
  })

  it('schreibt die Zuordnungen des Plans nicht in die gespeicherte Liste', () => {
    useProjectStore.getState().setGebaeude(heileGebaeude({ ...leeresGebaeude('h', 'Haus'), strecken: vollesHaus().strecken }))
    useGebaeudeStore.getState().streckeAendern('s-1', { vonBlende: 'B3' })
    expect(useProjectStore.getState().project.gebaeude?.zuordnungen).toEqual([])
  })
})
