// ───────────────────────────────────────────────────────────────────────────
// Der eingebaute Katalog — die Vorlagen, die jede Installation beim Start in
// ihre Bibliothek bekommt (`runLibraryMigration` in `projectStore`).
//
// Eine Liste statt dreier: der Start saet sie, das automatische Hochladen
// erkennt an ihr, was NICHT eigen ist (unveraenderte Katalog-Vorlagen gehen
// ueber `npm run library:publish`, nicht von jedem Rechner einzeln), und das
// Skript veroeffentlicht sie. Importe mit `.ts`-Endung, weil das Skript die
// Datei direkt in Node laedt.
// ───────────────────────────────────────────────────────────────────────────
import type { EquipmentTemplate } from '../types/equipment.ts'
import { blackmagicTemplates } from './blackmagicCatalog.ts'
import { ubiquitiTemplates } from './ubiquitiCatalog.ts'
import { monitorTemplates } from './monitorCatalog.ts'
import { cameraTemplates } from './cameraCatalog.ts'
import { miscTemplates } from './miscCatalog.ts'
import { greengoTemplates } from './greengoCatalog.ts'
import { ajaTemplates } from './ajaCatalog.ts'
import { rossTemplates } from './rossCatalog.ts'
import { lynxTemplates } from './lynxCatalog.ts'
import { switcherTemplates } from './switcherCatalog.ts'
import { avNetworkTemplates } from './avNetworkCatalog.ts'
import { broadcastToolsTemplates } from './broadcastToolsCatalog.ts'
import { audioTemplates } from './audioCatalog.ts'
import { wirelessAudioTemplates } from './wirelessAudioCatalog.ts'
import { micTemplates } from './micCatalog.ts'
import { mediaStationTemplates } from './mediaStationCatalog.ts'
import { passiveTemplates } from './passiveCatalog.ts'
import { decimatorTemplates } from './decimatorCatalog.ts'
import { bromptonTemplates } from './bromptonCatalog.ts'
import { clearcomTemplates } from './clearcomCatalog.ts'
import { luminexTemplates } from './luminexCatalog.ts'
import { netgearAvTemplates } from './netgearAvCatalog.ts'
import { crestronTemplates } from './crestronCatalog.ts'
import { ciscoTemplates } from './ciscoCatalog.ts'
import { lightwareTemplates } from './lightwareCatalog.ts'
import { tallyPiTemplates } from './tallyPiCatalog.ts'
import { openGearTemplates } from './openGearCatalog.ts'
// Uebernahme aus den Schwester-Planern (2026-09-24, `npm run katalog:uebernahme`).
// Diese vier sind ERZEUGT; sie tragen `portsUnknown`, weil ihre Quellen keine
// Anschluesse kennen — ausser den Lichtgeraeten, deren DMX- und Power-Buchsen
// der light-planner selbst ableitet.
import { cameraBodyTemplates } from './cameraBodyCatalog.ts'
import { lensTemplates } from './lensCatalog.ts'
import { rigTemplates } from './rigCatalog.ts'
import { fixtureTemplates } from './fixtureCatalog.ts'
// Der Rueckweg aus der Bibliothek: Geraete, die die Gemeinschaft dort
// angelegt und bestaetigt hat (`npm run library:fetch`). Sie gehoeren in diese
// Liste, damit JEDE Installation sie bekommt — ohne Konto und offline.
import { gemeinschaftsTemplates } from './gemeinschaftsKatalog.ts'
import { mitSteuerung } from './steuerprotokolle.ts'
import { PIXELHUE_CATALOG } from './pixelhueCatalog.ts'
import { BARCO_CATALOG } from './barcoCatalog.ts'
import { PIXERA_CATALOG } from './pixeraCatalog.ts'
import { CHRISTIE_EVENT_CATALOG } from './christieEventCatalog.ts'
import { PROJECTOR_CATALOG } from './projectorCatalog.ts'
import { IMAGE_EVENT_CATALOG } from './imageEventCatalog.ts'
import { LED_EVENT_CATALOG } from './ledEventCatalog.ts'
import { EVENT_NACHTRAG_CATALOG } from './eventNachtragCatalog.ts'
import { SIGNAL_NACHTRAG_CATALOG } from './signalNachtragCatalog.ts'
import { BROADCAST_NACHTRAG_CATALOG } from './broadcastNachtragCatalog.ts'
import { PROJEKTION_NACHTRAG_CATALOG } from './projektionNachtragCatalog.ts'
import { LED_NACHTRAG_CATALOG } from './ledNachtragCatalog.ts'
import { ROUTING_NACHTRAG_CATALOG } from './routingNachtragCatalog.ts'
import { BROADCAST_NACHTRAG_B_CATALOG } from './broadcastNachtragBCatalog.ts'
import { GERAETE_NACHTRAG_1199_CATALOG } from './geraeteNachtrag1199Catalog.ts'
import { PROJ_DISPLAY_EVENT_CATALOG } from './projDisplayEventCatalog.ts'
import { BROADCAST_EVENT_CATALOG } from './broadcastEventCatalog.ts'
import { LED_PROCESSOR_CATALOG } from './ledProcessorCatalog.ts'

// Event- und Verleihkataloge (#1139, #1199). Sie standen bis 2026-12-22 nur im
// Register (`deviceTypeRegistry`), also ueberall dort, wo eine GUID aufgeloest
// wird — aber nicht hier: keine Installation bot sie an, und keiner der 304
// Eintraege ging je auf devices.zumpelars.de.
const eventTemplates: EquipmentTemplate[] = [
  PIXELHUE_CATALOG,
  BARCO_CATALOG,
  PIXERA_CATALOG,
  CHRISTIE_EVENT_CATALOG,
  PROJECTOR_CATALOG,
  IMAGE_EVENT_CATALOG,
  LED_EVENT_CATALOG,
  EVENT_NACHTRAG_CATALOG,
  SIGNAL_NACHTRAG_CATALOG,
  BROADCAST_NACHTRAG_CATALOG,
  PROJEKTION_NACHTRAG_CATALOG,
  LED_NACHTRAG_CATALOG,
  ROUTING_NACHTRAG_CATALOG,
  BROADCAST_NACHTRAG_B_CATALOG,
  GERAETE_NACHTRAG_1199_CATALOG,
  PROJ_DISPLAY_EVENT_CATALOG,
  BROADCAST_EVENT_CATALOG,
  LED_PROCESSOR_CATALOG,
].flatMap((katalog: readonly { deviceTypeId: string; template: EquipmentTemplate }[]) =>
  katalog.map((e) => ({ ...e.template, deviceTypeId: e.deviceTypeId })),
)

export const EINGEBAUTER_KATALOG: readonly EquipmentTemplate[] = [...blackmagicTemplates, ...ubiquitiTemplates, ...monitorTemplates, ...cameraTemplates, ...miscTemplates, ...greengoTemplates, ...ajaTemplates, ...rossTemplates, ...lynxTemplates, ...switcherTemplates, ...avNetworkTemplates, ...broadcastToolsTemplates, ...audioTemplates, ...wirelessAudioTemplates, ...micTemplates, ...mediaStationTemplates, ...passiveTemplates, ...decimatorTemplates, ...bromptonTemplates, ...clearcomTemplates, ...luminexTemplates, ...netgearAvTemplates,
  ...ciscoTemplates,
  ...crestronTemplates, ...lightwareTemplates, ...tallyPiTemplates, ...openGearTemplates, ...cameraBodyTemplates, ...lensTemplates, ...rigTemplates, ...fixtureTemplates, ...eventTemplates,
  ...gemeinschaftsTemplates].map(mitSteuerung)
