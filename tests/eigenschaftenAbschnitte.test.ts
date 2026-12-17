import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ABSCHNITTE,
  abschnittLeer,
  abschnittSichtbar,
  istGesetzt,
} from '../src/renderer/components/Properties/abschnittRelevanz'
import type { EquipmentItem } from '../src/renderer/types/equipment'

/**
 * #1420 — die Eigenschaften-Leiste blendet Abschnitte aus, die nicht zum Geraet
 * passen. Die Zusicherung dagegen: KEIN eingetragener Wert wird dabei
 * unerreichbar.
 *
 * Darum listet dieser Test ALLE Felder von `EquipmentItem` (aus dem Quelltext
 * gelesen, nicht abgeschrieben) und verlangt fuer jedes eine Antwort, wo es
 * bearbeitet wird. Ein neues Feld ohne Zuordnung macht ihn rot — dann muss
 * jemand entscheiden, statt dass es still in einem ausgeblendeten Abschnitt
 * verschwindet.
 */
const QUELLE = readFileSync(join(process.cwd(), 'src', 'renderer', 'types', 'equipment.ts'), 'utf8')
const block = QUELLE.slice(QUELLE.indexOf('export interface EquipmentItem {'))
const ALLE_FELDER = block
  .slice(0, block.indexOf('\n}\n'))
  .split('\n')
  .map((z) => /^ {2}([A-Za-z_]+)\??:/.exec(z)?.[1])
  .filter((f): f is string => !!f)

/** Felder, die ein Abschnitt bearbeitet, der IMMER (oder nach eigener,
 *  datengebundener Regel) erscheint — mit Ort. */
const IMMER_ERREICHBAR: Record<string, string> = {
  name: 'IdentityBlock',
  shortName: 'IdentityBlock',
  shortNameAuto: 'IdentityBlock',
  subtitle: 'IdentityBlock',
  notes: 'NotesBlock',
  category: 'Kategorie-Auswahl',
  inputs: 'PortsSection (fest)',
  outputs: 'PortsSection (fest)',
  portsFlipped: 'PortsSection (fest)',
  portsUnknown: 'PortsSection (fest)',
  specSource: 'PortsSection (fest)',
  sdiCaps: 'PortList in PortsSection',
  categoryProps: 'CategoryPropsSection (sobald die Kategorie Felder hat)',
  resolution: 'DisplayPropertiesBlock (erscheint, sobald der Wert gesetzt ist)',
  displaySizeInch: 'DisplayPropertiesBlock (erscheint, sobald der Wert gesetzt ist)',
  controlInterfaces: 'ControlInterfacesSection (erscheint, sobald die Liste Eintraege hat)',
  optik: 'OptikSection (erscheint, sobald Daten da sind)',
  kameraPresets: 'OptikSection / Kamerasteuerung',
  multicamRemoved: 'OptikSection',
  rentmanRemoved: 'RentmanSyncBadge',
  libraryRef: 'Geraet ersetzen',
  rackInstanceId: 'RackInstanceCard (erscheint, sobald gesetzt)',
  rackInstanceLabel: 'RackInstanceCard',
  rackInstanceStartUnit: 'RackInstanceCard',
  hidden: 'PropertiesPanel',
  kartenrahmen: 'KartenrahmenSection (erscheint, sobald gesetzt)',
  cameraControlPath: 'Steuerung am Geraet (Eigenschaften › Steuern), an Kameras',
  cameraControlFamily: 'Steuerung am Geraet, an Kameras',
  cameraControlPort: 'Steuerung am Geraet, an Kameras',
  bridgeCameraNumber: 'Steuerung am Geraet, an Kameras',
}

/** Felder, die nicht in der Eigenschaften-Leiste bearbeitet werden — mit Grund. */
const NICHT_IN_DER_LEISTE: Record<string, string> = {
  id: 'intern',
  pduSlots: 'PDU-Steckplaetze (#1355): Eingabe folgt, Anzeige im Rack-Editor',
  x: 'Position auf der Arbeitsflaeche',
  y: 'Position auf der Arbeitsflaeche',
  width: 'Knotengroesse (Griff am Knoten)',
  height: 'Knotengroesse (Griff am Knoten)',
  sizeScale: 'Groessengriff am Knoten',
  boxWidth: 'Groessengriffe am Knoten (#1423)',
  boxHeight: 'Groessengriffe am Knoten (#1423)',
  positionLocked: 'Kontextmenue der Arbeitsflaeche',
  erfasst: 'Bestandsaufnahme (SurveyDialog)',
  rackHalfWidth: 'Rack-Builder',
  rackInternalSnapshot: 'Rack-Builder',
  isRackShelf: 'Rack-Builder',
  rackAccessory: 'Rack-Builder',
  stlDataUri: 'Rack-Builder / 3D',
  frontplatte: 'Frontplatten-Dialog',
  netboxId: 'Import-Herkunft (NetBox)',
  netboxSourceUrl: 'Import-Herkunft (NetBox)',
  graphmlId: 'Import-Herkunft (GraphML)',
  importSource: 'Import-Herkunft',
  nmosId: 'Import-Herkunft (NMOS)',
  multicamId: 'Import-Herkunft (MultiCam)',
  multicamProjectId: 'Import-Herkunft (MultiCam)',
  favorite: 'Bibliothek',
  qrId: 'Installationsdoku / QR',
  powerPhase: 'Rechner-Dialog',
  powerWatts: 'Modus-Editor',
  weightKg: 'Modus-Editor',
  atemMvConfig: 'Multiviewer-Dialog (Geraete-Art-Karte)',
  atemMvCapabilitiesOverride: 'Multiviewer-Dialog',
  atemAudioConfig: 'Audio-Router-Dialog',
  videohubRouting: 'Kreuzschienen-Aufbau',
  switching: 'Innenansicht / Mischerpult',
  kann: 'Katalog-Faehigkeiten, abgeleitet',
  karte: 'Vorlagen-Eigenschaft; gesteckt wird im Kartenrahmen des Traegers',
  groupInstance: 'Geraetegruppen (Bibliothek › Gruppen, Werkzeugleiste): Herkunft der Kopie',
}

const abschnittsFelder = new Set(Object.values(ABSCHNITTE).flatMap((r) => r.felder as string[]))

/** Ein Geraet, auf das keine Heuristik passt: keine Kategorie, keine Ports. */
const nackt = (teil: Partial<EquipmentItem> = {}): EquipmentItem =>
  ({ id: 'e1', name: 'Kiste', category: 'Other', inputs: [], outputs: [], x: 0, y: 0, ...teil }) as EquipmentItem

/** Ein plausibler, gesetzter Wert je Feldart. */
const beispielWert = (feld: string): unknown => {
  if (/^is|packed|collapsed|igmpQuerier|dmxAdresseFestgesetzt/.test(feld)) return true
  if (/(Mm|Units|Watts|Amps|Days|Universe|Adresse|Port|EUR|PerDay|Number|voltage|flowLimit|VlanId)$/i.test(feld)) return 3
  if (/^(modes|streams|networkInterfaces|vlans|dnsServers|serviceHistory|portVlans)$/.test(feld)) return [{ id: 'x' }]
  if (/^(adapter|senkenprofil|dmxProfil|plannedCrosspoints|controlText|controlCompanion|labelFollow|frontPanelCrop|rearPanelCrop)$/.test(feld)) return { a: 1 }
  return 'x'
}

describe('Eigenschaften: jedes Geraetefeld bleibt erreichbar (#1420)', () => {
  it('liest die Felder aus dem Typ', () => {
    expect(ALLE_FELDER.length).toBeGreaterThan(100)
    expect(ALLE_FELDER).toContain('dmxProfil')
  })

  it('jedes Feld hat genau eine Zuordnung', () => {
    const ohne = ALLE_FELDER.filter(
      (f) => !abschnittsFelder.has(f) && !(f in IMMER_ERREICHBAR) && !(f in NICHT_IN_DER_LEISTE),
    )
    expect(ohne).toEqual([])
    // Keine Doppelzuordnung zwischen den Listen.
    for (const f of abschnittsFelder) {
      expect(f in IMMER_ERREICHBAR || f in NICHT_IN_DER_LEISTE, f).toBe(false)
    }
  })

  it('keine Zuordnung nennt ein Feld, das es nicht gibt', () => {
    const bekannt = new Set(ALLE_FELDER)
    for (const f of [...abschnittsFelder, ...Object.keys(IMMER_ERREICHBAR), ...Object.keys(NICHT_IN_DER_LEISTE)]) {
      expect(bekannt.has(f), f).toBe(true)
    }
  })

  for (const [id, regel] of Object.entries(ABSCHNITTE)) {
    for (const feld of regel.felder) {
      it(`${id}: gesetztes ${String(feld)} haelt den Abschnitt sichtbar und nicht leer`, () => {
        const e = nackt({ [feld]: beispielWert(String(feld)) } as Partial<EquipmentItem>)
        expect(istGesetzt(e[feld])).toBe(true)
        expect(abschnittSichtbar(id, e, { hausAuskunft: false })).toBe(true)
        expect(abschnittLeer(id, e)).toBe(false)
      })
    }
  }
})

describe('Eigenschaften: nur Relevantes (#1420)', () => {
  const k = { hausAuskunft: false }
  it('ein nacktes Geraet zeigt keine geraetespezifischen Abschnitte', () => {
    for (const id of ['dmx', 'circuit', 'adapter', 'haus', 'sink-profile', 'switching', 'source-identity', 'streams']) {
      expect(abschnittSichtbar(id, nackt(), k), id).toBe(false)
    }
  })

  it('allgemeine Abschnitte stehen immer da, leer als Einzeiler', () => {
    for (const id of ['network', 'power', 'dimensions', 'optional', 'flags', 'rack', 'modes']) {
      expect(abschnittSichtbar(id, nackt(), k), id).toBe(true)
      expect(abschnittLeer(id, nackt()), id).toBe(true)
    }
  })

  it('Scheinwerfer bekommt DMX und Stromkreis, Monitor nicht', () => {
    const licht = nackt({ category: 'Lighting', name: 'ARRI SkyPanel' })
    expect(abschnittSichtbar('dmx', licht, k)).toBe(true)
    expect(abschnittSichtbar('circuit', licht, k)).toBe(true)
    const monitor = nackt({ category: 'Monitors', name: 'Sony PVM' })
    expect(abschnittSichtbar('dmx', monitor, k)).toBe(false)
  })

  it('DMX-Buchse reicht auch ohne Licht-Kategorie', () => {
    const e = nackt({
      inputs: [{ id: 'p', name: 'DMX In', type: 'DMX', connectorType: 'DMX 5-pol (XLR)' } as EquipmentItem['inputs'][number]],
    })
    expect(abschnittSichtbar('dmx', e, k)).toBe(true)
  })

  it('Hausanschluss nur mit Gebaeudedatei', () => {
    expect(abschnittSichtbar('haus', nackt(), { hausAuskunft: true })).toBe(true)
  })

  it('Schaltung braucht Ein- UND Ausgang', () => {
    const p = { id: 'p', name: 'SDI', type: 'SDI', connectorType: 'BNC' } as EquipmentItem['inputs'][number]
    expect(abschnittSichtbar('switching', nackt({ inputs: [p] }), k)).toBe(false)
    expect(abschnittSichtbar('switching', nackt({ inputs: [p], outputs: [{ ...p, id: 'q' }] }), k)).toBe(true)
  })

  it('istGesetzt: false, leer und {} sind nichts, 0 ist ein Wert', () => {
    expect(istGesetzt(false)).toBe(false)
    expect(istGesetzt('  ')).toBe(false)
    expect(istGesetzt([])).toBe(false)
    expect(istGesetzt({})).toBe(false)
    expect(istGesetzt(0)).toBe(true)
  })
})

describe('Live-Steuerung steht am Geraet, nicht in den Eigenschaften (#1420)', () => {
  const lies = (...t: string[]) => readFileSync(join(process.cwd(), ...t), 'utf8')
  const PANEL = lies('src', 'renderer', 'components', 'Properties', 'EquipmentProperties.tsx')
  const PULT = lies('src', 'renderer', 'components', 'Canvas', 'Innenansicht', 'GeraetSteuerung.tsx')

  it('die Eigenschaften fuehren nur den Knopf „Steuern"', () => {
    for (const live of ['<PtzControlSection', '<CameraControlsSection', '<GreenGoLiveSection', '<TestPattern', '<StreamLiveBlock']) {
      expect(PANEL, live).not.toContain(live)
    }
    expect(PANEL).toContain('<SteuernZeile')
  })

  it('die Steuerung am Geraet traegt alle vier Live-Teile', () => {
    for (const live of ['<PtzControlSection', '<CameraControlsSection', '<GreenGoLiveSection', '<TestPatternSlot', '<StreamLiveBlock']) {
      expect(PULT, live).toContain(live)
    }
  })
})
