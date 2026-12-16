// ───────────────────────────────────────────────────────────────────────────
// Zentrales Register der stabilen Geraetetyp-Identitaeten (GUID).
//
// GDTF/DIN-SPEC-15800-analog (FixtureTypeID): jede Katalog-Zeile traegt eine
// einmalig gemintete, versionsstabile GUID. Dieses Register loest eine solche
// ID autoritativ auf ihr Datenblatt-Template und — wo vorhanden — auf die
// Geraete-Rolle (ATEM/Videohub bzw. Switch/Router) auf. Damit ersetzt die
// ID-Aufloesung schrittweise die Namens-Heuristiken (deviceKind.ts): fuer
// Katalog-Geraete ist die Rolle eine Datenblatt-Tatsache, kein Regex-Treffer.
// Namens-Heuristik bleibt nur Fallback fuer Geraete OHNE deviceTypeId
// (manuell angelegt, Rentman/GraphML-Import ohne Katalog-Zuordnung).
// ───────────────────────────────────────────────────────────────────────────
import type { EquipmentTemplate } from '../types/equipment'
import type { RecordingCapability } from './recording'
import type { SwitchingProfile } from './switching/types'
import { SWITCHING_PROFILES_BY_TYPE } from './switching/profilesByType'
import { CAMERA_CATALOG } from './cameraCatalog'
import { CAMERA_BODY_CATALOG } from './cameraBodyCatalog'
import { LENS_CATALOG } from './lensCatalog'
import { RIG_CATALOG } from './rigCatalog'
import { FIXTURE_CATALOG } from './fixtureCatalog'
import { DECIMATOR_CATALOG } from './decimatorCatalog'
import { BROMPTON_CATALOG } from './bromptonCatalog'
import { PIXELHUE_CATALOG } from './pixelhueCatalog'
import { BARCO_CATALOG } from './barcoCatalog'
import { PIXERA_CATALOG } from './pixeraCatalog'
import { CHRISTIE_EVENT_CATALOG } from './christieEventCatalog'
import { PROJECTOR_CATALOG } from './projectorCatalog'
import { IMAGE_EVENT_CATALOG } from './imageEventCatalog'
import { LED_EVENT_CATALOG } from './ledEventCatalog'
import { EVENT_NACHTRAG_CATALOG } from './eventNachtragCatalog'
import { SIGNAL_NACHTRAG_CATALOG } from './signalNachtragCatalog'
import { BROADCAST_NACHTRAG_CATALOG } from './broadcastNachtragCatalog'
import { PROJEKTION_NACHTRAG_CATALOG } from './projektionNachtragCatalog'
import { LED_NACHTRAG_CATALOG } from './ledNachtragCatalog'
import { ROUTING_NACHTRAG_CATALOG } from './routingNachtragCatalog'
import { BROADCAST_NACHTRAG_B_CATALOG } from './broadcastNachtragBCatalog'
import { GERAETE_NACHTRAG_1199_CATALOG } from './geraeteNachtrag1199Catalog'
import { TALLY_PI_CATALOG } from './tallyPiCatalog'
import { PROJ_DISPLAY_EVENT_CATALOG } from './projDisplayEventCatalog'
import { BROADCAST_EVENT_CATALOG } from './broadcastEventCatalog'
import { CLEARCOM_CATALOG } from './clearcomCatalog'
import { LUMINEX_CATALOG } from './luminexCatalog'
import { NETGEAR_AV_CATALOG } from './netgearAvCatalog'
import { LIGHTWARE_CATALOG } from './lightwareCatalog'
import { OPENGEAR_CATALOG } from './openGearCatalog'
import { CRESTRON_CATALOG } from './crestronCatalog'
import { CISCO_CATALOG } from './ciscoCatalog'
import { BLACKMAGIC_CATALOG } from './blackmagicCatalog'
import { GREENGO_CATALOG } from './greengoCatalog'
import { LED_PROCESSOR_CATALOG } from './ledProcessorCatalog'
import { MONITOR_CATALOG } from './monitorCatalog'
import { UBIQUITI_CATALOG } from './ubiquitiCatalog'
import { MISC_CATALOG } from './miscCatalog'
import { AJA_CATALOG } from './ajaCatalog'
import { ROSS_CATALOG } from './rossCatalog'
import { LYNX_CATALOG } from './lynxCatalog'
import { SWITCHER_CATALOG } from './switcherCatalog'
import { AVNETWORK_CATALOG } from './avNetworkCatalog'
import { BROADCAST_TOOLS_CATALOG } from './broadcastToolsCatalog'
import { AUDIO_CATALOG } from './audioCatalog'
import { WIRELESS_AUDIO_CATALOG } from './wirelessAudioCatalog'
import { MIC_CATALOG } from './micCatalog'
import { MEDIA_STATION_CATALOG } from './mediaStationCatalog'
import { DEVICE_TYPE_ALIASES } from './deviceTypeAliases'

export interface DeviceTypeInfo {
  /** Datenblatt-Template (inkl. deviceTypeId). */
  template: EquipmentTemplate
  /** Autoritative Geraete-Rolle (Datenblatt), wenn eine spezialisierte UI existiert. */
  kind?: 'videohub' | 'atem' | 'multiviewer' | 'greengo'
  /** Autoritative Netzwerk-Rolle (Datenblatt). */
  networkKind?: 'switch' | 'router'
  /** Videohubs: expliziter Export-Preset-Key (Datenblatt-Fakt). */
  videohubPresetKey?: string
  /**
   * Zeichnet dieses Modell auf, und in welcher Form (Bedarf 62)?
   *
   * Eigenes Feld neben `kind`, weil beides zugleich gilt: ein ATEM Mini Pro
   * ISO ist Mischer UND Recorder. Fehlt das Feld bei einem Katalog-Eintrag,
   * ist das die Datenblatt-Aussage „zeichnet nicht auf" — `detectRecording`
   * laesst die Namens-Heuristik dann bewusst nicht mehr darueber.
   */
  records?: RecordingCapability
  /** #1240 — Bausteine, Anzahl und Grenzen eines Mischers bzw. einer Kreuzschiene (Datenblatt). */
  switchingProfile?: SwitchingProfile
}

/** Lazy aufgebaut, damit der Modul-Import billig bleibt. */
let registry: Map<string, DeviceTypeInfo> | null = null

const buildRegistry = (): Map<string, DeviceTypeInfo> => {
  const map = new Map<string, DeviceTypeInfo>()
  const put = (id: string, info: DeviceTypeInfo) => {
    if (map.has(id)) {
      // Doppelte GUID waere ein Katalog-Pflegefehler — laut, nicht still.
      console.warn(`deviceTypeRegistry: doppelte deviceTypeId ${id}`)
      return
    }
    // #1240: Profile fuer Eintraege ausserhalb des Blackmagic-Katalogs.
    const profile = info.switchingProfile ?? SWITCHING_PROFILES_BY_TYPE[id]
    map.set(id, profile ? { ...info, switchingProfile: profile } : info)
  }
  for (const e of CAMERA_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  // Die drei uebernommenen Kataloge NACH dem handgepflegten Kamera-Katalog:
  // `put` laesst die zweite GUID stehen und meldet sie. Ein Body, der dort
  // schon mit echten Ports steht, soll die Aufloesung behalten — nicht die
  // portlose Fassung aus dem multicam-planner.
  for (const e of CAMERA_BODY_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of LENS_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of RIG_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of FIXTURE_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of DECIMATOR_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of BROMPTON_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const c of [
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
    TALLY_PI_CATALOG,
    PROJ_DISPLAY_EVENT_CATALOG,
    BROADCAST_EVENT_CATALOG,
  ]) {
    for (const e of c) {
      put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
    }
  }
  for (const e of CLEARCOM_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId }, kind: undefined })
  }
  // `networkKind` ist hier eine DATENBLATT-TATSACHE und keine Namens-
  // Heuristik: `detectNetworkDevice` raet sonst ueber „GigaCore" und findet
  // nichts. Die Switch-Port-Karte haengt daran.
  for (const e of LUMINEX_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      networkKind: e.networkKind,
    })
  }
  for (const e of NETGEAR_AV_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      networkKind: e.networkKind,
    })
  }
  for (const e of CISCO_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      networkKind: e.networkKind,
    })
  }
  for (const e of CRESTRON_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      networkKind: e.networkKind,
    })
  }
  for (const e of LIGHTWARE_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of OPENGEAR_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of BLACKMAGIC_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      kind: e.kind,
      videohubPresetKey: e.videohubPresetKey,
      records: e.records,
      switchingProfile: e.switchingProfile,
    })
  }
  for (const e of GREENGO_CATALOG) {
    // GreenGo-Katalog: die Rolle ist fuer alle Eintraege 'greengo' (Intercom).
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      kind: 'greengo',
    })
  }
  for (const e of LED_PROCESSOR_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
    })
  }
  for (const e of MONITOR_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      records: e.records,
    })
  }
  for (const e of UBIQUITI_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      networkKind: e.networkKind,
    })
  }
  for (const e of MISC_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      records: e.records,
    })
  }
  // AJA/Ross/Lynx/Switcher: KEIN kind 'videohub' fuer fremde Router (KUMO,
  // Ultrix, NK) — der Videohub-Export spricht das Blackmagic-Protokoll
  // (Port 9990), das diese Geraete nicht verstehen. Rolle bleibt null.
  for (const e of AJA_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      records: e.records,
    })
  }
  for (const e of ROSS_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of LYNX_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of SWITCHER_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of BROADCAST_TOOLS_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of AUDIO_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of WIRELESS_AUDIO_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of MIC_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of MEDIA_STATION_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of AVNETWORK_CATALOG) {
    put(e.deviceTypeId, {
      template: { ...e.template, deviceTypeId: e.deviceTypeId },
      networkKind: e.networkKind,
    })
  }
  for (const e of DECIMATOR_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of BROMPTON_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const c of [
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
    TALLY_PI_CATALOG,
    PROJ_DISPLAY_EVENT_CATALOG,
    BROADCAST_EVENT_CATALOG,
  ]) {
    for (const e of c) {
      put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
    }
  }
  for (const e of CLEARCOM_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of LUMINEX_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of NETGEAR_AV_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId }, networkKind: e.networkKind })
  }
  for (const e of CISCO_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId }, networkKind: e.networkKind })
  }
  for (const e of CRESTRON_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId }, networkKind: e.networkKind })
  }
  for (const e of LIGHTWARE_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  for (const e of OPENGEAR_CATALOG) {
    put(e.deviceTypeId, { template: { ...e.template, deviceTypeId: e.deviceTypeId } })
  }
  return map
}

/**
 * Loest eine stabile Geraetetyp-ID autoritativ auf — oder null, wenn die ID
 * (noch) nicht in unseren Katalogen liegt. Kein Raten: null heisst unbekannt.
 */
export interface DeviceTypeChoice {
  id: string
  /** Modellname aus dem Datenblatt-Template. */
  name: string
  category?: string
}

/**
 * ADR-002 — alle Katalog-Typen zur Auswahl.
 *
 * Bis hierher konnte eine `deviceTypeId` NUR ueber ein Katalog-Template in ein
 * Geraet gelangen: Wer eines von Hand anlegt oder importiert, bekam nie eine
 * Identitaet — und ohne sie bleibt die Lager-Deckung fuer immer ein
 * Namensvergleich. Diese Liste ist die Voraussetzung dafuer, sie nachtraeglich
 * zuzuweisen.
 */
export const listDeviceTypes = (): DeviceTypeChoice[] => {
  registry ??= buildRegistry()
  return [...registry.entries()]
    .map(([id, info]) => ({
      id,
      name: info.template.name,
      ...(info.template.category ? { category: info.template.category } : {}),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

export const resolveDeviceType = (deviceTypeId: string | undefined): DeviceTypeInfo | null => {
  if (!deviceTypeId) return null
  registry ??= buildRegistry()
  return registry.get(deviceTypeId) ?? registry.get(DEVICE_TYPE_ALIASES[deviceTypeId] ?? '') ?? null
}
