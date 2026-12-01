import type { EquipmentTemplate, Port } from '../types/equipment'
import type { RecordingCapability } from './recording'
import type { SwitchingProfile } from './switching/types'
import {
  PROFILE_ATEM_1ME_CONSTELLATION_4K,
  PROFILE_ATEM_1ME_CONSTELLATION_HD,
  PROFILE_ATEM_2ME_CONSTELLATION_4K,
  PROFILE_ATEM_2ME_CONSTELLATION_HD,
  PROFILE_ATEM_4ME_CONSTELLATION_4K,
  PROFILE_ATEM_4ME_CONSTELLATION_4K_PLUS,
  PROFILE_ATEM_4ME_CONSTELLATION_HD,
  PROFILE_ATEM_CONSTELLATION_8K,
  PROFILE_SMART_VIDEOHUB_12,
  PROFILE_CLEANSWITCH_12,
  PROFILE_SMART_VIDEOHUB_20,
  PROFILE_SMART_VIDEOHUB_40,
  PROFILE_UNIVERSAL_VIDEOHUB_72,
  PROFILE_UNIVERSAL_VIDEOHUB_288,
  PROFILE_ATEM_MINI,
  PROFILE_ATEM_MINI_PRO,
  PROFILE_ATEM_MINI_PRO_ISO,
  PROFILE_ATEM_MINI_EXTREME,
  PROFILE_ATEM_MINI_EXTREME_ISO,
  PROFILE_ATEM_1ME_PRODUCTION_STUDIO_4K,
  PROFILE_ATEM_2ME_PRODUCTION_STUDIO_4K,
} from './switching/profiles'

// ───────────────────────────────────────────────────────────────────────────
// Blackmagic-Design-Katalog (Videohubs, ATEM-Mischer, HyperDeck, Konverter).
// Matched by name substrings so Rentman items like "Blackmagic Smart Videohub
// 40x40 12G" get the proper ports assigned on import.
//
// Alle Port-Belegungen sind gegen die offiziellen Blackmagic-Produkt-/
// Techspec-Seiten geprueft (Recherche 2026-09, Quellen-URL je Eintrag).
// Grundsatz: KEINE erfundenen Belege. Der Smartscope Duo 4K ist eingestellt
// und traegt keine Live-Produktseite mehr — er bleibt bewusst ohne Beleg,
// statt eine erfundene Adresse zu bekommen.
// deviceTypeId = stabile Geraetetyp-GUID, versionsstabil.
// ───────────────────────────────────────────────────────────────────────────

const port = (name: string, connectorType: Port['connectorType'] = 'BNC'): Port => ({
  id: '',
  name,
  type: connectorType,
  connectorType,
})

// #1095 — rear "talkback" RJ45 of the ATEM Constellation family: analog
// 4-wire talkback (balanced Eng/Prod pairs on the T568 pairs), NOT Ethernet.
// Belegt im ATEM Production Switchers manual, "Talkback Pin Connections", p. 203.
const TALKBACK_PINOUT_SOURCE =
  'https://documents.blackmagicdesign.com/UserManuals/ATEMProductionSwitchersManual.pdf (p. 203, Talkback Pin Connections)'
const talkbackRj45 = (): Port => ({
  ...port('Talkback (RJ45, 4-wire)', 'Ethernet/RJ45'),
  type: 'Talkback-4W',
  standard: 'Talkback-4W',
  direction: 'bidirectional',
  pinout: [
    { pin: 1, signal: 'Eng TX+' },
    { pin: 2, signal: 'Eng TX−' },
    { pin: 3, signal: 'Prod TX+' },
    { pin: 4, signal: 'Prod RX+' },
    { pin: 5, signal: 'Prod RX−' },
    { pin: 6, signal: 'Prod TX−' },
    { pin: 7, signal: 'Eng RX+' },
    { pin: 8, signal: 'Eng RX−' },
  ],
  pinoutSource: TALKBACK_PINOUT_SOURCE,
})

const sdiIn = (n: number) =>
  Array.from({ length: n }, (_, i) => port(`SDI In ${i + 1}`, 'BNC'))
const sdiOut = (n: number) =>
  Array.from({ length: n }, (_, i) => port(`SDI Out ${i + 1}`, 'BNC'))

interface BlackmagicEntry {
  /** Stabile Geraetetyp-Identitaet (GUID, GDTF/DIN-SPEC-15800-analog:
   *  FixtureTypeID). Autoritativer Schluessel fuer Import/Aufloesung —
   *  versionsstabil, unabhaengig vom Modellnamen. */
  deviceTypeId: string
  /** Autoritative Geraete-Rolle laut Datenblatt (ATEM/Videohub) — ersetzt
   *  fuer Katalog-Geraete die Namens-Heuristik in detectDeviceKind. */
  kind?: 'videohub' | 'atem'
  /** Videohubs: expliziter Preset-Key fuer den Export-Dialog (siehe
   *  exportVideohub.ts → videohubPresets). Datenblatt-Fakt statt
   *  Port-Zaehl-Schaetzung. */
  videohubPresetKey?: string
  /** Zeichnet dieses Geraet auf, und in welcher Form (Bedarf 62)?
   *  EIGENES Feld und kein `kind`-Wert: ein ATEM ISO ist Mischer UND
   *  Recorder, `kind` kann nur eines von beidem sagen. */
  records?: RecordingCapability
  /** #1240 — Bausteine, Anzahl und Grenzen (Datenblatt, `lib/switching/profiles.ts`).
   *  Die M/E-Zahl steht damit als Feld da und nicht nur im Namen. */
  switchingProfile?: SwitchingProfile
  /** Name patterns (lowercased) that must ALL appear in the source name. */
  match: string[]
  template: EquipmentTemplate
}

/** Katalog-Template inkl. seiner stabilen Geraetetyp-ID. */
const withTypeId = (e: BlackmagicEntry): EquipmentTemplate => ({
  ...e.template,
  deviceTypeId: e.deviceTypeId,
})

export const BLACKMAGIC_CATALOG: BlackmagicEntry[] = [
  // --- Videohubs ---------------------------------------------------------
  // Ref In, Ref-Loop-Out (nur 40x40) und HE der Smart-Videohub-Reihe: die
  // Techspecs-Seite der Smart Videohubs ist offline (leitet auf die Nachfolger
  // um), archiviert unter
  // https://web.archive.org/web/20210507072830/https://www.blackmagicdesign.com/products/smartvideohub/techspecs/W-VHS-05
  {
    match: ['smart videohub', '40x40', '12g'],
    switchingProfile: PROFILE_SMART_VIDEOHUB_40,
    deviceTypeId: 'bb1964f5-f2e2-44b7-8cb4-8d8ea3a7a742',
    kind: 'videohub',
    videohubPresetKey: 'smart-40x40-12g',
    // Quelle: https://www.blackmagicdesign.com/products/blackmagicvideohub
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagicvideohub',
      name: 'Blackmagic Smart Videohub 40x40 12G',
      category: 'Video Router',
      inputs: [...sdiIn(40), port('Ref In', 'BNC'), port('Ethernet', 'Ethernet/RJ45')],
      outputs: [...sdiOut(40), port('Ref Loop Out', 'BNC')],
      isRackDevice: true,
      rackUnits: 2,
      width: 260,
      height: 360,
    },
  },
  {
    match: ['smart videohub', '40x40'],
    switchingProfile: PROFILE_SMART_VIDEOHUB_40,
    deviceTypeId: '556a23a4-3565-457a-afad-556592ddd74a',
    kind: 'videohub',
    videohubPresetKey: 'smart-40x40',
    // Quelle: https://www.blackmagicdesign.com/products/blackmagicvideohub
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagicvideohub',
      name: 'Blackmagic Smart Videohub 40x40',
      category: 'Video Router',
      inputs: [...sdiIn(40), port('Ref In', 'BNC'), port('Ethernet', 'Ethernet/RJ45')],
      outputs: [...sdiOut(40), port('Ref Loop Out', 'BNC')],
      isRackDevice: true,
      rackUnits: 2,
      width: 260,
      height: 360,
    },
  },
  {
    match: ['smart videohub', '20x20'],
    switchingProfile: PROFILE_SMART_VIDEOHUB_20,
    deviceTypeId: 'a5aa8476-ae3a-4dc3-a854-d95d9634557b',
    kind: 'videohub',
    videohubPresetKey: 'smart-20x20',
    // Quelle: https://www.blackmagicdesign.com/products/blackmagicvideohub
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagicvideohub',
      name: 'Blackmagic Smart Videohub 20x20',
      category: 'Video Router',
      inputs: [...sdiIn(20), port('Ref In', 'BNC'), port('Ethernet', 'Ethernet/RJ45')],
      outputs: sdiOut(20),
      isRackDevice: true,
      rackUnits: 1,
      width: 240,
      height: 260,
    },
  },
  {
    match: ['cleanswitch', '12x12'],
    switchingProfile: PROFILE_CLEANSWITCH_12,
    deviceTypeId: '71ebc57e-cd7e-416b-bd99-e1b2486c9ead',
    kind: 'videohub',
    videohubPresetKey: 'cleanswitch-12x12',
    // Quelle: https://web.archive.org/web/20210507072830/https://www.blackmagicdesign.com/products/smartvideohub/techspecs/W-VHS-05
    // Archivierte Techspecs: 12 SDI-Ein-/Ausgaenge bis 6G, Re-Sync auf allen
    // Eingaengen, Reference Tri-Sync/Black Burst, Ethernet, RJ-6 RS-422.
    template: {
      manufacturerUrl: 'https://web.archive.org/web/20210507072830/https://www.blackmagicdesign.com/products/smartvideohub/techspecs/W-VHS-05',
      name: 'Blackmagic Smart Videohub CleanSwitch 12x12',
      category: 'Video Router',
      inputs: [
        ...sdiIn(12),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        port('RS-422 Control In (RJ-6)', 'Generic'),
      ],
      outputs: sdiOut(12),
      isRackDevice: true,
      rackUnits: 1,
      width: 240,
      height: 220,
    },
  },
  {
    match: ['smart videohub', '12x12'],
    switchingProfile: PROFILE_SMART_VIDEOHUB_12,
    deviceTypeId: 'b5ec1c47-6d5d-4f53-811e-16c67d62cc54',
    kind: 'videohub',
    videohubPresetKey: 'smart-12x12',
    // Quelle: https://www.blackmagicdesign.com/products/blackmagicvideohub
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagicvideohub',
      name: 'Blackmagic Smart Videohub 12x12',
      category: 'Video Router',
      inputs: [...sdiIn(12), port('Ref In', 'BNC'), port('Ethernet', 'Ethernet/RJ45')],
      outputs: sdiOut(12),
      isRackDevice: true,
      rackUnits: 1,
      width: 240,
      height: 220,
    },
  },
  {
    match: ['universal videohub', '72'],
    deviceTypeId: '83750064-f7ee-4d86-b47e-704b170c552e',
    kind: 'videohub',
    videohubPresetKey: 'universal-72x72',
    switchingProfile: PROFILE_UNIVERSAL_VIDEOHUB_72,
    // Quelle: https://www.blackmagicdesign.com/products/blackmagicvideohub
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagicvideohub',
      name: 'Blackmagic Universal Videohub 72',
      category: 'Video Router',
      inputs: [...sdiIn(72), port('Ethernet', 'Ethernet/RJ45')],
      outputs: sdiOut(72),
      // 5 HE laut Haendler-Datenblaettern; die Techspecs-Seite fuehrt die
      // Universal-Modelle nicht mehr.
      isRackDevice: true,
      rackUnits: 5,
      width: 260,
      height: 520,
    },
  },
  {
    match: ['universal videohub', '288'],
    deviceTypeId: '42fd5858-df56-46c6-a3cc-e3dd155ede23',
    kind: 'videohub',
    videohubPresetKey: 'universal-master-288x288',
    switchingProfile: PROFILE_UNIVERSAL_VIDEOHUB_288,
    // Quelle: https://www.blackmagicdesign.com/products/blackmagicvideohub
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagicvideohub',
      name: 'Blackmagic Universal Videohub 288',
      category: 'Video Router',
      inputs: [...sdiIn(288), port('Ethernet', 'Ethernet/RJ45')],
      outputs: sdiOut(288),
      // 18 HE laut Haendler-Datenblaettern; die Techspecs-Seite fuehrt die
      // Universal-Modelle nicht mehr.
      isRackDevice: true,
      rackUnits: 18,
      width: 300,
      height: 1600,
    },
  },

  // --- ATEMs -------------------------------------------------------------
  {
    match: ['atem', 'constellation', '8k'],
    switchingProfile: PROFILE_ATEM_CONSTELLATION_8K,
    deviceTypeId: 'f6021c28-4e79-413b-9038-38cc1311faf3',
    kind: 'atem',
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation',
      name: 'Blackmagic ATEM Constellation 8K',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(40),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In L', 'XLR'),
        port('Audio In R', 'XLR'),
      ],
      outputs: [
        ...sdiOut(24),
        port('Multiview HDMI 1', 'HDMI'),
        port('Multiview HDMI 2', 'HDMI'),
        port('Audio Out L', 'XLR'),
        port('Audio Out R', 'XLR'),
      ],
      isRackDevice: true,
      rackUnits: 2,
      width: 280,
      height: 460,
    },
  },
  {
    match: ['atem', 'constellation', '2 m/e', '4k'],
    switchingProfile: PROFILE_ATEM_2ME_CONSTELLATION_4K,
    deviceTypeId: '1472cfc1-df0d-41af-a5c3-b52496a20e53',
    kind: 'atem',
    // Ports nach den Techspecs (gleiche Seite wie die HD-Variante): Audio
    // ueber 6,35-mm-Klinke statt XLR, Multiviews nur SDI (12G), Talkback
    // XLR-5. Die frueheren XLR-Audio- und HDMI-Multiview-Ports standen auf
    // keiner Blackmagic-Seite.
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation',
      name: 'Blackmagic ATEM 2 M/E Constellation 4K',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(20),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In 1', 'Jack 6.35 mm TRS'),
        port('Audio In 2', 'Jack 6.35 mm TRS'),
        port('Talkback In (XLR 5-pin)', 'XLR'),
      ],
      outputs: [
        ...sdiOut(12),
        port('Multiview Out 1 (12G-SDI)', 'BNC'),
        port('Multiview Out 2 (12G-SDI)', 'BNC'),
        port('Talkback Out (XLR 5-pin)', 'XLR'),
        port('USB-C (Webcam / Computer)', 'USB-C'),
      ],
      isRackDevice: true,
      rackUnits: 1,
      notes:
        'Techspecs: 2 x balanced 1/4 inch jack audio in, 1 x 5-pin XLR talkback in and out, multiviews on SDI only (no HDMI), 1 x internal 100-240 V AC supply. The RJ45 for third-party talkback systems is modelled as \'Talkback (RJ45, 4-wire)\' (analog 4-wire, pinout from the ATEM manual p. 203, which names only the Constellation 8K; the techspecs list the same RJ45 talkback for this model).',
      width: 280,
      height: 400,
    },
  },
  {
    match: ['atem', 'constellation', '2 m/e', 'hd'],
    switchingProfile: PROFILE_ATEM_2ME_CONSTELLATION_HD,
    deviceTypeId: '361cb58a-5bdb-4976-b10d-3e5ee9c0366c',
    kind: 'atem',
    // #1032 — 1 HE, 20 x 3G-SDI In, 12 x 3G-SDI Out, 2 x Multiview 3G-SDI,
    // ein Netzteil (Techspecs W-APS-20, Abschnitt 2 M/E Constellation HD).
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-20
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-20',
      name: 'Blackmagic ATEM 2 M/E Constellation HD',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(20),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In 1', 'Jack 6.35 mm TRS'),
        port('Audio In 2', 'Jack 6.35 mm TRS'),
        port('Talkback In (XLR 5-pin)', 'XLR'),
      ],
      outputs: [
        ...sdiOut(12),
        port('Multiview Out 1 (3G-SDI)', 'BNC'),
        port('Multiview Out 2 (3G-SDI)', 'BNC'),
        port('Talkback Out (XLR 5-pin)', 'XLR'),
        port('USB-C (Webcam / Computer)', 'USB-C'),
      ],
      isRackDevice: true,
      rackUnits: 1,
      notes:
        'Techspecs: 2 x balanced 1/4 inch jack audio in, 1 x 5-pin XLR talkback in and out, multiviews on SDI only (no HDMI), 1 x internal 100-240 V AC supply. The RJ45 for third-party talkback systems is modelled as \'Talkback (RJ45, 4-wire)\' (analog 4-wire, pinout from the ATEM manual p. 203, which names only the Constellation 8K; the techspecs list the same RJ45 talkback for this model).',
      width: 280,
      height: 400,
    },
  },
  {
    match: ['atem', '4 m/e', 'constellation', '4k', 'plus'],
    switchingProfile: PROFILE_ATEM_4ME_CONSTELLATION_4K_PLUS,
    deviceTypeId: '8113686f-48e0-45b3-b38f-966e35f6b1c4',
    kind: 'atem',
    // Ports, Rack und Bausteine nach den Techspecs (#1240).
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-45
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-45',
      name: 'Blackmagic ATEM 4 M/E Constellation 4K Plus',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(80),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In 1', 'Jack 6.35 mm TRS'),
        port('Audio In 2', 'Jack 6.35 mm TRS'),
        port('Talkback In (XLR 5-pin)', 'XLR'),
        port('MADI In 1', 'BNC'),
        port('MADI In 2', 'BNC'),
        port('Timecode In', 'XLR'),
      ],
      outputs: [
        ...sdiOut(48),
        port('Multiview Out 1 (12G-SDI)', 'BNC'),
        port('Multiview Out 2 (12G-SDI)', 'BNC'),
        port('Multiview Out 3 (12G-SDI)', 'BNC'),
        port('Multiview Out 4 (12G-SDI)', 'BNC'),
        port('Audio Out 1', 'Jack 6.35 mm TRS'),
        port('Audio Out 2', 'Jack 6.35 mm TRS'),
        port('Talkback Out (XLR 5-pin)', 'XLR'),
        port('USB-C (Webcam / Computer)', 'USB-C'),
        port('MADI Out 1', 'BNC'),
        port('MADI Out 2', 'BNC'),
        port('MADI Out 3', 'BNC'),
        port('MADI Out 4', 'BNC'),
        port('Timecode Out', 'XLR'),
      ],
      isRackDevice: true,
      rackUnits: 4,
      notes:
        'Techspecs: 80 x 12G-SDI in, 48 x 12G-SDI aux out, 4 dedicated multiview outputs, 2 x 64 ch MADI in, 4 x 64 ch MADI out, timecode XLR in and out, RS-422 on RJ12 (not modelled as a port), 2 x internal 100-240 V AC supply, 4 RU.',
      width: 280,
      height: 460,
    },
  },
  {
    match: ['atem', '4 m/e', 'constellation', '4k'],
    switchingProfile: PROFILE_ATEM_4ME_CONSTELLATION_4K,
    deviceTypeId: 'b241d795-ec36-4aee-9306-e89311ad1a8c',
    kind: 'atem',
    // Ports, Rack und Bausteine nach den Techspecs (#1240).
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-42
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-42',
      name: 'Blackmagic ATEM 4 M/E Constellation 4K',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(40),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In 1', 'Jack 6.35 mm TRS'),
        port('Audio In 2', 'Jack 6.35 mm TRS'),
        port('Talkback In (XLR 5-pin)', 'XLR'),
        port('MADI In', 'BNC'),
      ],
      outputs: [
        ...sdiOut(24),
        port('Multiview Out 1 (12G-SDI)', 'BNC'),
        port('Multiview Out 2 (12G-SDI)', 'BNC'),
        port('Multiview Out 3 (12G-SDI)', 'BNC'),
        port('Multiview Out 4 (12G-SDI)', 'BNC'),
        port('Audio Out 1', 'Jack 6.35 mm TRS'),
        port('Audio Out 2', 'Jack 6.35 mm TRS'),
        port('Talkback Out (XLR 5-pin)', 'XLR'),
        port('USB-C (Webcam / Computer)', 'USB-C'),
        port('MADI Out 1', 'BNC'),
        port('MADI Out 2', 'BNC'),
      ],
      isRackDevice: true,
      rackUnits: 2,
      notes:
        'Techspecs: 40 x 12G-SDI in, 24 x 12G-SDI aux out, 4 multiview outputs, 1 x MADI in, 2 x MADI out (32 stereo channels each), RS-422 on RJ12 (not modelled as a port), 2 x internal 100-240 V AC supply, 2 RU.',
      width: 280,
      height: 460,
    },
  },
  {
    match: ['atem', '4 m/e', 'constellation', 'hd'],
    switchingProfile: PROFILE_ATEM_4ME_CONSTELLATION_HD,
    deviceTypeId: '51d863bd-01ce-424c-b590-95558a759f1d',
    kind: 'atem',
    // Ports, Rack und Bausteine nach den Techspecs (#1240).
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-27
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-27',
      name: 'Blackmagic ATEM 4 M/E Constellation HD',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(40),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In 1', 'Jack 6.35 mm TRS'),
        port('Audio In 2', 'Jack 6.35 mm TRS'),
        port('Talkback In (XLR 5-pin)', 'XLR'),
        port('MADI In', 'BNC'),
      ],
      outputs: [
        ...sdiOut(24),
        port('Multiview Out 1 (3G-SDI)', 'BNC'),
        port('Multiview Out 2 (3G-SDI)', 'BNC'),
        port('Multiview Out 3 (3G-SDI)', 'BNC'),
        port('Multiview Out 4 (3G-SDI)', 'BNC'),
        port('Audio Out 1', 'Jack 6.35 mm TRS'),
        port('Audio Out 2', 'Jack 6.35 mm TRS'),
        port('Talkback Out (XLR 5-pin)', 'XLR'),
        port('USB-C (Webcam / Computer)', 'USB-C'),
        port('MADI Out 1', 'BNC'),
        port('MADI Out 2', 'BNC'),
      ],
      isRackDevice: true,
      rackUnits: 2,
      notes:
        'Techspecs: 40 x 3G-SDI in, 24 x 3G-SDI aux out, 4 x 3G-SDI multiviews, 1 x MADI in, 2 x MADI out (32 stereo channels each), RS-422 on RJ12 (not modelled as a port), 2 x internal 100-240 V AC supply, 2 RU.',
      width: 280,
      height: 460,
    },
  },
  {
    match: ['atem', '1 m/e', 'constellation', '4k'],
    switchingProfile: PROFILE_ATEM_1ME_CONSTELLATION_4K,
    deviceTypeId: '45e4ec1c-0b66-4e1d-a295-26e1456aa0db',
    kind: 'atem',
    // Ports, Rack und Bausteine nach den Techspecs (#1240).
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-40
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-40',
      name: 'Blackmagic ATEM 1 M/E Constellation 4K',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(10),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In 1', 'Jack 6.35 mm TRS'),
        port('Audio In 2', 'Jack 6.35 mm TRS'),
        port('Talkback In (XLR 5-pin)', 'XLR'),
      ],
      outputs: [
        ...sdiOut(6),
        port('Multiview Out 1 (12G-SDI)', 'BNC'),
        port('Talkback Out (XLR 5-pin)', 'XLR'),
        port('USB-C (Webcam / Computer)', 'USB-C'),
      ],
      isRackDevice: true,
      rackUnits: 1,
      notes:
        'Techspecs: 10 x 12G-SDI in, 6 x 12G-SDI out (any as aux), 1 x 12G-SDI multiview, 2 x balanced 1/4 inch jack audio in, 5-pin XLR talkback in and out, 1 x internal 100-240 V AC supply, 2/3 rack width, 1 RU.',
      width: 280,
      height: 360,
    },
  },
  {
    match: ['atem', '1 m/e', 'constellation', 'hd'],
    switchingProfile: PROFILE_ATEM_1ME_CONSTELLATION_HD,
    deviceTypeId: '1f46d95d-3350-47c8-8a57-ce0c4abd7247',
    kind: 'atem',
    // Ports, Rack und Bausteine nach den Techspecs (#1240).
    // Quelle: https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-25
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemconstellation/techspecs/W-APS-25',
      name: 'Blackmagic ATEM 1 M/E Constellation HD',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(10),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        talkbackRj45(),
        port('Audio In 1', 'Jack 6.35 mm TRS'),
        port('Audio In 2', 'Jack 6.35 mm TRS'),
        port('Talkback In (XLR 5-pin)', 'XLR'),
      ],
      outputs: [
        ...sdiOut(6),
        port('Multiview Out 1 (3G-SDI)', 'BNC'),
        port('Talkback Out (XLR 5-pin)', 'XLR'),
        port('USB-C (Webcam / Computer)', 'USB-C'),
      ],
      isRackDevice: true,
      rackUnits: 1,
      notes:
        'Techspecs: 10 x 3G-SDI in, 6 x 3G-SDI out (any as aux), 1 x 3G-SDI multiview, 2 x balanced 1/4 inch jack audio in, 5-pin XLR talkback in and out, 1 x internal 100-240 V AC supply, 2/3 rack width, 1 RU.',
      width: 280,
      height: 360,
    },
  },
  {
    match: ['atem', '2 m/e', 'production', '4k'],
    switchingProfile: PROFILE_ATEM_2ME_PRODUCTION_STUDIO_4K,
    deviceTypeId: '0be0fb87-d3bf-4e2e-a884-79b5b770b19e',
    kind: 'atem',
    // Quelle: https://www.blackmagicdesign.com/products/atemproductionstudio4k
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemproductionstudio4k',
      name: 'Blackmagic ATEM 2 M/E Production Studio 4K',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(20),
        port('HDMI In', 'HDMI'),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        port('Audio In L', 'XLR'),
        port('Audio In R', 'XLR'),
      ],
      outputs: [
        ...sdiOut(6),
        port('Multiview HDMI', 'HDMI'),
        port('Multiview SDI', 'BNC'),
      ],
      width: 280,
      height: 320,
    },
  },
  {
    match: ['atem', '1 m/e', 'production', '4k'],
    switchingProfile: PROFILE_ATEM_1ME_PRODUCTION_STUDIO_4K,
    deviceTypeId: '52167ca7-7a7e-4566-843b-4b9a4d635252',
    kind: 'atem',
    // Quelle: https://www.blackmagicdesign.com/products/atemproductionstudio4k
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemproductionstudio4k',
      name: 'Blackmagic ATEM 1 M/E Production Studio 4K',
      category: 'Video Mixer',
      inputs: [
        ...sdiIn(10),
        port('Ref In', 'BNC'),
        port('Ethernet', 'Ethernet/RJ45'),
        port('Audio In L', 'XLR'),
        port('Audio In R', 'XLR'),
      ],
      outputs: [
        ...sdiOut(4),
        port('Multiview HDMI', 'HDMI'),
        port('Multiview SDI', 'BNC'),
      ],
      width: 260,
      height: 260,
    },
  },
  {
    match: ['atem', 'mini', 'extreme', 'iso'],
    switchingProfile: PROFILE_ATEM_MINI_EXTREME_ISO,
    deviceTypeId: '4622e885-df82-430e-9512-fca13b673b4d',
    kind: 'atem',
    // Der ISO zeichnet je Eingang eine Datei auf — die Kanalnummer IST die
    // Eingangsnummer, und die steht schon im Kabelgraph (Bedarf 62).
    records: 'per-input',
    // Quelle: https://www.blackmagicdesign.com/products/atemmini
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemmini',
      name: 'Blackmagic ATEM Mini Extreme ISO',
      category: 'Video Mixer',
      inputs: [
        ...Array.from({ length: 8 }, (_, i) => port(`HDMI In ${i + 1}`, 'HDMI')),
        port('Mic 1', 'XLR'),
        port('Mic 2', 'XLR'),
        port('Ethernet', 'Ethernet/RJ45'),
      ],
      outputs: [
        port('HDMI Out 1', 'HDMI'),
        port('HDMI Out 2', 'HDMI'),
        port('Webcam USB', 'USB'),
      ],
      width: 260,
      height: 260,
    },
  },
  {
    match: ['atem', 'mini', 'extreme'],
    switchingProfile: PROFILE_ATEM_MINI_EXTREME,
    deviceTypeId: '4e7edb7a-df5f-468a-bba1-ea4417867c9c',
    kind: 'atem',
    // Quelle: https://www.blackmagicdesign.com/products/atemmini
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemmini',
      name: 'Blackmagic ATEM Mini Extreme',
      category: 'Video Mixer',
      inputs: [
        ...Array.from({ length: 8 }, (_, i) => port(`HDMI In ${i + 1}`, 'HDMI')),
        port('Mic 1', 'XLR'),
        port('Mic 2', 'XLR'),
        port('Ethernet', 'Ethernet/RJ45'),
      ],
      outputs: [
        port('HDMI Out 1', 'HDMI'),
        port('HDMI Out 2', 'HDMI'),
        port('Webcam USB', 'USB'),
      ],
      width: 260,
      height: 260,
    },
  },
  {
    match: ['atem', 'mini', 'pro', 'iso'],
    switchingProfile: PROFILE_ATEM_MINI_PRO_ISO,
    deviceTypeId: 'a252049d-992a-432b-8084-d1f794c79c4a',
    kind: 'atem',
    records: 'per-input',
    // Quelle: https://www.blackmagicdesign.com/products/atemmini
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemmini',
      name: 'Blackmagic ATEM Mini Pro ISO',
      category: 'Video Mixer',
      inputs: [
        ...Array.from({ length: 4 }, (_, i) => port(`HDMI In ${i + 1}`, 'HDMI')),
        port('Mic 1', 'XLR'),
        port('Mic 2', 'XLR'),
        port('Ethernet', 'Ethernet/RJ45'),
      ],
      outputs: [port('HDMI Out', 'HDMI'), port('Webcam USB', 'USB')],
      width: 240,
      height: 220,
    },
  },
  {
    match: ['atem', 'mini', 'pro'],
    switchingProfile: PROFILE_ATEM_MINI_PRO,
    deviceTypeId: '652bad38-f099-4c61-a2e2-31e897ca5792',
    kind: 'atem',
    // Quelle: https://www.blackmagicdesign.com/products/atemmini
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemmini',
      name: 'Blackmagic ATEM Mini Pro',
      category: 'Video Mixer',
      inputs: [
        ...Array.from({ length: 4 }, (_, i) => port(`HDMI In ${i + 1}`, 'HDMI')),
        port('Mic 1', 'XLR'),
        port('Mic 2', 'XLR'),
        port('Ethernet', 'Ethernet/RJ45'),
      ],
      outputs: [port('HDMI Out', 'HDMI'), port('Webcam USB', 'USB')],
      width: 240,
      height: 220,
    },
  },
  {
    match: ['atem', 'mini'],
    switchingProfile: PROFILE_ATEM_MINI,
    deviceTypeId: '736199eb-6ae0-4a30-91c8-3f645102460f',
    kind: 'atem',
    // Quelle: https://www.blackmagicdesign.com/products/atemmini
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/atemmini',
      name: 'Blackmagic ATEM Mini',
      category: 'Video Mixer',
      inputs: [
        ...Array.from({ length: 4 }, (_, i) => port(`HDMI In ${i + 1}`, 'HDMI')),
        port('Mic 1', 'XLR'),
        port('Mic 2', 'XLR'),
      ],
      outputs: [port('HDMI Out', 'HDMI'), port('Webcam USB', 'USB')],
      width: 240,
      height: 200,
    },
  },

  // --- HyperDeck -----------------------------------------------------------
  {
    match: ['hyperdeck', 'hd plus'],
    deviceTypeId: 'e6699d97-5974-430e-981d-2a6bad93e116',
    // Ein HyperDeck zeichnet auf, was an seinem Eingang anliegt — eine
    // Aufzeichnung, keine Kanalnummer.
    records: 'per-device',
    // Ports nach den Techspecs. Die frueheren XLR-Audio-Ein-/Ausgaenge hat
    // das Geraet nicht; analoges Audio gibt es nur als Kopfhoerer-Klinke.
    // Halbe 19"-Breite, 1 HE (#1033): rackHalfWidth statt widthMm (#1051).
    // Quelle: https://www.blackmagicdesign.com/products/hyperdeckstudio
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/hyperdeckstudio',
      name: 'Blackmagic Hyperdeck Studio HD Plus',
      category: 'Video',
      inputs: [
        ...sdiIn(1),
        port('HDMI In', 'HDMI'),
        port('Ref In', 'BNC'),
        port('Timecode In', 'BNC'),
        port('RS-422 In', 'Generic'),
        port('Ethernet', 'Ethernet/RJ45'),
      ],
      outputs: [
        ...sdiOut(2),
        port('SDI Monitor Out', 'BNC'),
        port('HDMI Out', 'HDMI'),
        port('Ref Out', 'BNC'),
        port('Timecode Out', 'BNC'),
        port('RS-422 Out', 'Generic'),
        port('Headphones', 'Jack 6.35 mm'),
        port('USB-C', 'USB-C'),
      ],
      isRackDevice: true,
      rackUnits: 1,
      rackHalfWidth: true,
      notes:
        'Half rack width, 1 rack unit height (techspecs). Power: 1 x internal 100-240 V AC, 1 x 4-pin XLR 12 V DC in.',
      width: 240, height: 200,
    },
  },

  // --- Teranex Mini --------------------------------------------------------
  {
    match: ['teranex mini', 'sdi', 'audio', '12g'],
    deviceTypeId: '8a508de7-9876-4f0e-9767-99d4496b0a0d',
    // Quelle: https://www.blackmagicdesign.com/products/teranexmini
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/teranexmini',
      name: 'Blackmagic Teranex Mini SDI to Audio 12G',
      category: 'Video Converter',
      inputs: [...sdiIn(1)],
      outputs: [
        port('XLR Out 1', 'XLR'),
        port('XLR Out 2', 'XLR'),
        port('XLR Out 3', 'XLR'),
        port('XLR Out 4', 'XLR'),
      ],
      width: 200, height: 160,
    },
  },

  // --- Mini Converter / Sync Generator ------------------------------------
  {
    match: ['mini converter', 'sync'],
    deviceTypeId: '65370da7-d825-4286-aa19-e268edce853c',
    // Quelle: https://www.blackmagicdesign.com/products/miniconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/miniconverters',
      name: 'Blackmagic Mini Converter Sync Generator',
      category: 'Sync/Reference',
      inputs: [],
      outputs: [
        port('HD Tri-Level Out 1', 'BNC'),
        port('HD Tri-Level Out 2', 'BNC'),
        port('Blackburst Out 1', 'BNC'),
        port('Blackburst Out 2', 'BNC'),
      ],
      width: 180, height: 120,
    },
  },

  // --- SmartScope ---------------------------------------------------------
  {
    match: ['smartscope'],
    deviceTypeId: 'efa08d23-505b-44f8-9a45-3d778342d87a',
    // Quelle: https://www.blackmagicdesign.com/products/smartview/techspecs/W-HDL-07
    // Vorher „Smartscope Duo 4K2" — eine „4K 2" fuehrt Blackmagic nicht; die
    // Techspecs nennen SmartScope Duo 4K und SmartView Duo. Ethernet laut
    // Produktseite der Reihe („SmartView includes ethernet").
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/smartview/techspecs/W-HDL-07',
      name: 'Blackmagic SmartScope Duo 4K',
      category: 'Monitors',
      inputs: [...sdiIn(2), port('Ethernet', 'Ethernet/RJ45')],
      outputs: [],
      width: 220, height: 120,
    },
  },

  // --- Micro Converter (v7.9.72 / #189) -----------------------------------
  // BiDi-Micro converters: BNC + HDMI, jeweils in + out, gleichzeitig nutzbar.
  {
    match: ['micro converter', 'bidi', '12g'],
    deviceTypeId: 'db230d68-3b19-4160-b6dc-05c3d16ece11',
    // Quelle: https://www.blackmagicdesign.com/products/microconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/microconverters',
      name: 'Blackmagic Micro Converter BiDirectional SDI/HDMI 12G',
      category: 'Converter',
      inputs: [port('SDI In', 'BNC'), port('HDMI In', 'HDMI')],
      outputs: [port('SDI Out', 'BNC'), port('HDMI Out', 'HDMI')],
      width: 200, height: 140,
    },
  },
  {
    match: ['micro converter', 'bidi', '3g'],
    deviceTypeId: '9ceddbba-980f-4bc3-99c4-f9223dd0874c',
    // Quelle: https://www.blackmagicdesign.com/products/microconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/microconverters',
      name: 'Blackmagic Micro Converter BiDirectional SDI/HDMI 3G',
      category: 'Converter',
      inputs: [port('SDI In', 'BNC'), port('HDMI In', 'HDMI')],
      outputs: [port('SDI Out', 'BNC'), port('HDMI Out', 'HDMI')],
      width: 200, height: 140,
    },
  },
  {
    match: ['micro converter', 'sdi to hdmi', '12g'],
    deviceTypeId: '93078cb6-4e8c-412c-b654-f5320fe53351',
    // Quelle: https://www.blackmagicdesign.com/products/microconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/microconverters',
      name: 'Blackmagic Micro Converter SDI to HDMI 12G',
      category: 'Converter',
      inputs: [port('SDI In', 'BNC')],
      outputs: [port('SDI Loop Out', 'BNC'), port('HDMI Out', 'HDMI')],
      width: 200, height: 140,
    },
  },
  {
    match: ['micro converter', 'sdi to hdmi', '3g'],
    deviceTypeId: '7ef51e97-2e2e-441f-8b19-2943c0e04d4e',
    // Quelle: https://www.blackmagicdesign.com/products/microconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/microconverters',
      name: 'Blackmagic Micro Converter SDI to HDMI 3G',
      category: 'Converter',
      inputs: [port('SDI In', 'BNC')],
      outputs: [port('SDI Loop Out', 'BNC'), port('HDMI Out', 'HDMI')],
      width: 200, height: 140,
    },
  },
  {
    match: ['micro converter', 'hdmi to sdi', '12g'],
    deviceTypeId: '69195cbd-170e-4489-b623-d7290db0c68b',
    // Quelle: https://www.blackmagicdesign.com/products/microconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/microconverters',
      name: 'Blackmagic Micro Converter HDMI to SDI 12G',
      category: 'Converter',
      inputs: [port('HDMI In', 'HDMI')],
      outputs: [port('SDI Out 1', 'BNC'), port('SDI Out 2', 'BNC')],
      width: 200, height: 140,
    },
  },
  {
    match: ['micro converter', 'hdmi to sdi', '3g'],
    deviceTypeId: '65188048-59bf-46d5-8778-9d48795ccd36',
    // Quelle: https://www.blackmagicdesign.com/products/microconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/microconverters',
      name: 'Blackmagic Micro Converter HDMI to SDI 3G',
      category: 'Converter',
      inputs: [port('HDMI In', 'HDMI')],
      outputs: [port('SDI Out 1', 'BNC'), port('SDI Out 2', 'BNC')],
      width: 200, height: 140,
    },
  },

  // --- Mini Converter (zusätzliche Varianten) -----------------------------
  {
    match: ['mini converter', 'optical fiber', '12g'],
    deviceTypeId: '42b1cf91-b11e-4680-87a1-889320cbcf3f',
    // Quelle: https://www.blackmagicdesign.com/products/miniconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/miniconverters',
      name: 'Blackmagic Mini Converter Optical Fiber 12G',
      category: 'Converter',
      inputs: [port('SDI In', 'BNC'), port('Optical In (LC)', 'Fiber')],
      outputs: [port('SDI Out', 'BNC'), port('Optical Out (LC)', 'Fiber')],
      width: 220, height: 140,
    },
  },
  {
    match: ['mini converter', 'sdi distribution', '12g'],
    deviceTypeId: 'cdf1e76f-9e49-4dfe-89dc-17d5b4608401',
    // Quelle: https://www.blackmagicdesign.com/products/miniconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/miniconverters',
      name: 'Blackmagic Mini Converter SDI Distribution 12G',
      category: 'Converter',
      inputs: [port('SDI In', 'BNC')],
      outputs: sdiOut(8),
      width: 220, height: 220,
    },
  },
  {
    match: ['mini converter', 'sdi to hdmi', '6g'],
    deviceTypeId: '61b65209-6ef5-4bf7-a312-5fa5aa7f69bb',
    // Quelle: https://www.blackmagicdesign.com/products/miniconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/miniconverters',
      name: 'Blackmagic Mini Converter SDI to HDMI 6G',
      category: 'Converter',
      inputs: [port('SDI In', 'BNC')],
      outputs: [
        port('SDI Loop Out', 'BNC'),
        port('HDMI Out', 'HDMI'),
        port('XLR Audio Out 1', 'XLR'),
        port('XLR Audio Out 2', 'XLR'),
      ],
      width: 220, height: 180,
    },
  },
  {
    match: ['mini converter', 'hdmi to sdi', '6g'],
    deviceTypeId: '84b2febe-8027-4533-9ad9-ba438c9540e3',
    // Quelle: https://www.blackmagicdesign.com/products/miniconverters
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/miniconverters',
      name: 'Blackmagic Mini Converter HDMI to SDI 6G',
      category: 'Converter',
      inputs: [port('HDMI In', 'HDMI'), port('XLR Audio In 1', 'XLR'), port('XLR Audio In 2', 'XLR')],
      outputs: [port('SDI Out 1', 'BNC'), port('SDI Out 2', 'BNC')],
      width: 220, height: 180,
    },
  },

  // --- IP Converter (ST 2110) ---------------------------------------------
  {
    match: ['2110 ip converter', '12g'],
    deviceTypeId: 'daeb55f2-0638-47a1-9a48-99100b9eb378',
    // Quelle: https://www.blackmagicdesign.com/products/blackmagic2110ipconverter
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagic2110ipconverter',
      name: 'Blackmagic 2110 IP Converter 12G',
      category: 'IP/NDI',
      inputs: [port('SDI In 1', 'BNC'), port('SDI In 2', 'BNC'), port('IP Network', 'Ethernet/RJ45')],
      outputs: [port('SDI Out 1', 'BNC'), port('SDI Out 2', 'BNC'), port('IP Network Loop', 'Ethernet/RJ45')],
      width: 240, height: 200,
    },
  },
  {
    match: ['2110 ip converter', 'mini'],
    deviceTypeId: '8c7117ce-9737-4f1a-aedf-6f4f636b8340',
    // Quelle: https://www.blackmagicdesign.com/products/blackmagic2110ipconverter
    template: {
      manufacturerUrl: 'https://www.blackmagicdesign.com/products/blackmagic2110ipconverter',
      name: 'Blackmagic 2110 IP Mini Converter',
      category: 'IP/NDI',
      inputs: [port('SDI In', 'BNC'), port('IP Network', 'Ethernet/RJ45')],
      outputs: [port('SDI Out', 'BNC')],
      width: 220, height: 160,
    },
  },
]

/** Flat list of all built-in Blackmagic templates (seeded into the library). */
export const blackmagicTemplates: EquipmentTemplate[] = BLACKMAGIC_CATALOG.map(withTypeId)

/** Return a template matching the given equipment name, or null. */
export const matchBlackmagicTemplate = (name: string): EquipmentTemplate | null => {
  const lower = name.toLowerCase().trim()
  if (!lower) return null
  // Prefer exact name match against the built-in templates. This means a
  // Rentman item whose name is identical to a seeded template (e.g.
  // "Blackmagic Smart Videohub 40x40 12G") is populated with the matching
  // port layout even if the fuzzy substring list doesn't align.
  for (const entry of BLACKMAGIC_CATALOG) {
    if (entry.template.name.toLowerCase().trim() === lower) return withTypeId(entry)
  }
  if (!lower.includes('blackmagic') && !lower.includes('atem') && !lower.includes('videohub')) {
    return null
  }
  for (const entry of BLACKMAGIC_CATALOG) {
    if (entry.match.every((needle) => lower.includes(needle))) {
      return withTypeId(entry)
    }
  }
  return null
}
