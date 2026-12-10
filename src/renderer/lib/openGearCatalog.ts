import type { EquipmentTemplate, Port } from '../types/equipment'
import type { SignalStandard } from '../types/cableSpec'

// ───────────────────────────────────────────────────────────────────────────
// openGear — Kartenrahmen und Karten (#1393).
//
// Der Rahmen traegt `kartenrahmen`, jede Karte `karte`; gesteckt wird im Plan
// (types/kartenrahmen.ts). Die Ports einer Karte sind die ihres REAR-MODULS:
// nur die sind am Rack erreichbar. Wo ein Hersteller mehrere Rear-Module
// anbietet, steht die gewaehlte Variante im Namen.
//
// ─── SLOTS ─────────────────────────────────────────────────────────────────
//
// OG3-FR: 20 Kartenslots, Rear-Module decken je ZWEI Slots ab — ein volles
// Modul eine Karte (die Karte belegt 2 Slots), ein geteiltes zwei Karten (je
// 1 Slot). Daher `raster: 2`. AJA schreibt fuer jede ihrer Karten „Two slots
// required for each card", Blackmagic fuer Sync Generator und SDI
// Distribution „Double width rear connector".
//
// ─── LEISTUNG ──────────────────────────────────────────────────────────────
//
// Das Budget ist die Kartenleistung des Rahmens, nicht die Netzaufnahme:
// Ross nennt „maximum user net power of 300W" (Cobalt-Handbuch zum selben
// Rahmen) und „dissipating up to 15W per slot". Mit zweitem Netzteil bleibt
// es bei 300 W — das zweite ist Redundanz, keine Verdopplung. Die
// Netzaufnahme des Rahmens nennt kein Blatt, `powerWatts` bleibt deshalb leer.
//
// ─── WEITERE RAHMEN (#1393) ────────────────────────────────────────────────
//
// Ross OGX-FR und Cobalt HPF-9000 sind openGear-kompatibel und nehmen die
// openGear-Karten. Evertz 7800FR hat ein eigenes Kartensystem ('Evertz 7800').
// Nicht aufgenommen: Evertz 3080-Rahmen (kein Herstellerblatt gefunden),
// Cobalt-eigene Karten (kein Blatt geprueft), AJA FS (Einzelgeraete im 1-HE-
// Gehaeuse; kein Rahmen mit Karten-Slots).
//
// ─── WAS FEHLT, UND WARUM ──────────────────────────────────────────────────
//
// Blackmagic fuehrt die openGear-Converter nicht mehr (Produktseite leitet
// auf /products um). Belegt sind sie ueber die Technik-Datenblaetter, die ein
// Haendler als Kopie fuehrt. Eine Leistungsangabe nennt keines davon — die
// Karten stehen ohne `leistungW`, die Slot-Ansicht sagt dann, dass die Summe
// eine Untergrenze ist. Die uebrigen Blackmagic-Karten (SDI to HDMI, Optical
// Fiber …) fehlen, weil kein Blatt ihre Slotbreite nennt.
// ───────────────────────────────────────────────────────────────────────────

const OG = 'openGear'
const EVERTZ_7800 = 'Evertz 7800'

const bnc = (name: string, standard?: SignalStandard, connectorType: Port['connectorType'] = 'BNC'): Port => ({
  id: '',
  name,
  type: connectorType,
  connectorType,
  ...(standard ? { standard } : {}),
})
const hdBnc = (name: string, standard?: SignalStandard) => bnc(name, standard, 'HD-BNC')
const lc = (name: string): Port => ({ id: '', name, type: 'Fiber Optic LC', connectorType: 'Fiber Optic LC' })
const reihe = (base: string, n: number, mk: (name: string) => Port): Port[] =>
  Array.from({ length: n }, (_, i) => mk(`${base} ${i + 1}`))

interface OpenGearEntry {
  deviceTypeId: string
  match: string[]
  template: EquipmentTemplate
}

const OG3_FR_COBALT = 'https://www.markertek.com/Attachments/Manuals/Cobalt/OG3-FR-CN-Manual.pdf'

const og3fr = (netzteile: 1 | 2): EquipmentTemplate => ({
  name: netzteile === 1 ? 'Ross Video OG3-FR (1x PS-OG3)' : 'Ross Video OG3-FR (2x PS-OG3, redundant)',
  category: 'Video',
  inputs: [
    { id: '', name: 'Ethernet', type: 'Ethernet/RJ45', connectorType: 'Ethernet/RJ45', direction: 'bidirectional' },
    bnc('REF 1 In'),
    bnc('REF 2 In'),
    { id: '', name: 'PSU1 AC In', type: 'IEC 230V', connectorType: 'IEC 230V' },
    ...(netzteile === 2 ? [{ id: '', name: 'PSU2 AC In', type: 'IEC 230V', connectorType: 'IEC 230V' } as Port] : []),
  ],
  outputs: [bnc('REF 1 Loop'), bnc('REF 2 Loop')],
  isRackDevice: true,
  rackUnits: 2,
  depthMm: 450,
  ...(netzteile === 2 ? { weightKg: 9.07 } : {}),
  kartenrahmen: { slots: 20, raster: 2, budgetW: 300, slotLeistungW: 15, familie: OG },
  notes:
    '20 slots for openGear cards, rear modules span 2 slots (full: 1 card, split: 2 cards). ' +
    'Card power 300 W net, max. 15 W per slot. PS-OG3: 100–240 VAC, 47–63 Hz. ' +
    'Reference inputs: black burst, tri-level or AES/DARS. Source for 300 W net: ' +
    OG3_FR_COBALT,
  width: 260,
  height: 200,
})

const karte = (
  t: Omit<EquipmentTemplate, 'category' | 'width' | 'height'> & { category?: string },
  slotBreite: 1 | 2,
  leistungW?: number,
  rearModul?: string,
  familie: string = OG,
): EquipmentTemplate => ({
  category: 'Video Converter',
  width: 220,
  height: 200,
  ...t,
  karte: {
    familie,
    slotBreite,
    ...(leistungW !== undefined ? { leistungW } : {}),
    ...(rearModul ? { rearModul } : {}),
  },
})


export const OPENGEAR_CATALOG: OpenGearEntry[] = [
  // Ross OG3-FR, 2 HE, 20 Slots, ein PS-OG3 (Standard). Kartenleistung 300 W: Cobalt-Handbuch.
  // Quelle: https://documentation.rossvideo.com/files/openGear%20Partners/OG3_FR-1-en-1.pdf
  {
    match: ['og3-fr', '1x', 'ps-og3'],
    deviceTypeId: '6f2b4c1e-8a3d-4e57-9b0c-2d1e7f3a5c41',
    template: {
      manufacturerUrl: 'https://documentation.rossvideo.com/files/openGear%20Partners/OG3_FR-1-en-1.pdf',
      ...og3fr(1),
    },
  },
  // Ross OG3-FR mit zweitem PS-OG3 (redundant); 9,07 kg mit zwei Netzteilen.
  // Quelle: https://documentation.rossvideo.com/files/openGear%20Partners/OG3_FR-1-en-1.pdf
  {
    match: ['og3-fr', '2x', 'ps-og3'],
    deviceTypeId: 'a8d35e02-7c19-4b6f-8e24-91f0c6b2d7e3',
    template: {
      manufacturerUrl: 'https://documentation.rossvideo.com/files/openGear%20Partners/OG3_FR-1-en-1.pdf',
      ...og3fr(2),
    },
  },
  // AJA OG-12GM — 12G-SDI <-> Quad-Link 3G-SDI, 2 Slots, 13 W max.
  // Quelle: https://www.aja.com/products/og-12gm/spec-sheet.pdf
  {
    match: ['og-12gm'],
    deviceTypeId: '3c7e9a15-2b84-4d06-a1f3-5e8b0d4c6f92',
    template: {
      manufacturerUrl: 'https://www.aja.com/products/og-12gm/spec-sheet.pdf',
      ...karte(
        {
          name: 'AJA OG-12GM',
          inputs: reihe('12G-SDI In', 4, (n) => bnc(n, 'SDI-12G')),
          outputs: reihe('12G-SDI Out', 4, (n) => bnc(n, 'SDI-12G')),
        },
        2,
        13,
      ),
    },
  },
  // AJA OG-FiDO-2T — 2x 3G-SDI auf Single-Mode-LC, 2 Slots, 2,5 W max.
  // Quelle: https://www.aja.com/products/og-fido-2t/spec-sheet.pdf
  {
    match: ['og-fido-2t'],
    deviceTypeId: 'd41f6b28-9e07-4c3a-b5d2-7a0e3c9f1b64',
    template: {
      manufacturerUrl: 'https://www.aja.com/products/og-fido-2t/spec-sheet.pdf',
      ...karte(
        {
          name: 'AJA OG-FiDO-2T',
          inputs: reihe('3G-SDI In', 2, (n) => bnc(n, 'SDI-3G')),
          outputs: reihe('Fiber Out (SM LC)', 2, lc),
        },
        2,
        2.5,
      ),
    },
  },
  // AJA OG-FiDO-2R — 2x Single-Mode-LC auf 3G-SDI, 2 Slots, 2,5 W max.
  // Quelle: https://www.aja.com/products/og-fido-2r/spec-sheet.pdf
  {
    match: ['og-fido-2r'],
    deviceTypeId: '8b5a0e73-4f12-4d98-a6c1-0e2f9b7d3a58',
    template: {
      manufacturerUrl: 'https://www.aja.com/products/og-fido-2r/spec-sheet.pdf',
      ...karte(
        {
          name: 'AJA OG-FiDO-2R',
          inputs: reihe('Fiber In (SM LC)', 2, lc),
          outputs: reihe('3G-SDI Out', 2, (n) => bnc(n, 'SDI-3G')),
        },
        2,
        2.5,
      ),
    },
  },
  // AJA OG-FiDO-TR — 3G-SDI/Fiber-Transceiver, 2 Slots, 2,5 W max.
  // Quelle: https://www.aja.com/products/og-fido-tr/spec-sheet.pdf
  {
    match: ['og-fido-tr'],
    deviceTypeId: 'f07c2d91-6a3e-4b85-9d40-1c5e8a2b7f06',
    template: {
      manufacturerUrl: 'https://www.aja.com/products/og-fido-tr/spec-sheet.pdf',
      ...karte(
        {
          name: 'AJA OG-FiDO-TR',
          inputs: [bnc('3G-SDI In', 'SDI-3G'), lc('Fiber In (SM LC)')],
          outputs: [bnc('3G-SDI Out', 'SDI-3G'), lc('Fiber Out (SM LC)')],
        },
        2,
        2.5,
      ),
    },
  },
  // Ross UDC-8625A mit Rear-Modul 8320AR-041 (2 Slots, fuer DFR-8321, OG3-FR, OGX-FR): 4x SDI In, 4x SDI Out, Analog-Ref; 18 W max (Tabelle 39).
  // Quelle: https://documentation.rossvideo.com/files/Manuals/Signal%20Processing/openGear/UDC_8625A.pdf
  {
    match: ['udc-8625a', '8320ar-041'],
    deviceTypeId: '5e19b8a4-0d73-4f26-8c5b-3a7f1e6d9c20',
    template: {
      manufacturerUrl: 'https://documentation.rossvideo.com/files/Manuals/Signal%20Processing/openGear/UDC_8625A.pdf',
      ...karte(
        {
          name: 'Ross Video UDC-8625A (8320AR-041)',
          inputs: [...reihe('SDI In', 4, (n) => bnc(n, 'SDI-3G')), bnc('Analog Ref In')],
          outputs: reihe('SDI Out', 4, (n) => bnc(n, 'SDI-3G')),
        },
        2,
        18,
        '8320AR-041',
      ),
    },
  },
  // Ross SRA-8901-4 — 12G-Reclocking-DA, geteiltes Rear-Modul 8322AR-311 (2 Slots, 2 Karten): je Karte 1x SDI In, 4x SDI Out, HD-BNC; 2,5 W.
  // Quelle: https://documentation.rossvideo.com/files/Manuals/Signal%20Processing/openGear/SRA_8901.pdf
  {
    match: ['sra-8901-4'],
    deviceTypeId: 'b6e04f3d-1a95-4c72-8f1b-6d3c0a9e2b87',
    template: {
      manufacturerUrl: 'https://documentation.rossvideo.com/files/Manuals/Signal%20Processing/openGear/SRA_8901.pdf',
      ...karte(
        {
          name: 'Ross Video SRA-8901-4 (8322AR-311)',
          category: 'Video',
          inputs: [hdBnc('SDI In', 'SDI-12G')],
          outputs: reihe('SDI Out', 4, (n) => hdBnc(n, 'SDI-12G')),
          isDistributionAmp: true,
        },
        1,
        2.5,
        '8322AR-311',
      ),
    },
  },
  // Ross SRA-8901-10 — volles Rear-Modul 8322AR-312 (2 Slots, 1 Karte): 1x SDI In, 10x SDI Out, HD-BNC; 4,6 W.
  // Quelle: https://documentation.rossvideo.com/files/Manuals/Signal%20Processing/openGear/SRA_8901.pdf
  {
    match: ['sra-8901-10'],
    deviceTypeId: '2d8f5a7c-3e41-4b09-a6d2-9c1b0e4f7a35',
    template: {
      manufacturerUrl: 'https://documentation.rossvideo.com/files/Manuals/Signal%20Processing/openGear/SRA_8901.pdf',
      ...karte(
        {
          name: 'Ross Video SRA-8901-10 (8322AR-312)',
          category: 'Video',
          inputs: [hdBnc('SDI In', 'SDI-12G')],
          outputs: reihe('SDI Out', 10, (n) => hdBnc(n, 'SDI-12G')),
          isDistributionAmp: true,
        },
        2,
        4.6,
        '8322AR-312',
      ),
    },
  },
  // Blackmagic OpenGear Converter SDI Distribution — 1x SDI In, 9x SDI Out (SD/HD/3G, ASI), Double width rear connector; Leistung nicht angegeben.
  // Quelle: https://shop.ccisolutions.com/StoreFront/jsp/pdf/sppd-BMD-CONVOPENGSD-converter.pdf
  {
    match: ['opengear', 'converter', 'sdi', 'distribution'],
    deviceTypeId: 'c9a13e6f-5b28-4d7e-b0f4-8e2d6c1a3b59',
    template: {
      manufacturerUrl: 'https://shop.ccisolutions.com/StoreFront/jsp/pdf/sppd-BMD-CONVOPENGSD-converter.pdf',
      ...karte(
        {
          name: 'Blackmagic OpenGear Converter SDI Distribution',
          category: 'Video',
          inputs: [bnc('SDI In', 'SDI-3G')],
          outputs: reihe('SDI Out', 9, (n) => bnc(n, 'SDI-3G')),
          isDistributionAmp: true,
        },
        2,
      ),
    },
  },
  // Blackmagic OpenGear Converter Sync Generator — 10x Referenz-Ausgang (Tri-Level oder Black Burst), Double width rear connector.
  // Quelle: https://shop.ccisolutions.com/StoreFront/jsp/pdf/sppd-BMD-CONVOPENGSY-converter.pdf
  {
    match: ['opengear', 'converter', 'sync', 'generator'],
    deviceTypeId: '7a4d2f90-8c63-4e15-9b7a-0f5e3d8c2a16',
    template: {
      manufacturerUrl: 'https://shop.ccisolutions.com/StoreFront/jsp/pdf/sppd-BMD-CONVOPENGSY-converter.pdf',
      ...karte(
        {
          name: 'Blackmagic OpenGear Converter Sync Generator',
          category: 'Sync/Reference',
          inputs: [],
          outputs: reihe('Ref Out', 10, (n) => bnc(n)),
        },
        2,
      ),
    },
  },
  // Ross OGX-FR — 2 HE, 20 Slots, 500 W gesamt (PS-OGX), 15 W je Karte am geteilten Rear-Modul = 15 W je Slot.
  // Mit zwei PS-OGX 9,07 kg, Tiefe 45 cm. Rear-Module wie OG3-FR: je zwei Slots.
  // OGX-FR User Guide, Kap. 9 „Technical Specifications".
  // Quelle: https://documentation.rossvideo.com/files/openGear%20Partners/OGX%20USER%20GUIDE%20SRC-8322DR-204-01.docx
  {
    match: ['ogx-fr'],
    deviceTypeId: '191f19bd-762a-4145-9171-9f36d2f87a9f',
    template: {
      manufacturerUrl: 'https://documentation.rossvideo.com/files/openGear%20Partners/OGX%20USER%20GUIDE%20SRC-8322DR-204-01.docx',
      name: 'Ross Video OGX-FR (2x PS-OGX)',
      category: 'Video',
      inputs: [
        { id: '', name: 'Ethernet', type: 'Ethernet/RJ45', connectorType: 'Ethernet/RJ45', direction: 'bidirectional' },
        bnc('REF 1 In'),
        bnc('REF 2 In'),
      ],
      outputs: [bnc('REF 1 Loop'), bnc('REF 2 Loop')],
      isRackDevice: true,
      rackUnits: 2,
      depthMm: 450,
      weightKg: 9.07,
      kartenrahmen: { slots: 20, raster: 2, budgetW: 500, slotLeistungW: 15, familie: OG },
      notes:
        '20 slots for openGear cards, rear modules span 2 slots. Card power 500 W total; max. per card: 15 W ' +
        '(split rear module), 30 W (standard), 60 W (double-wide). Two PS-OGX installed.',
      width: 260,
      height: 200,
    },
  },
  // Cobalt HPF-9000 — openGear-kompatibel, 2 HE, 20 Slots, 360 W Nettoleistung, gleiche Rear-Module wie andere 20-Slot-Rahmen.
  // 6,3 kg mit einem PS-9000, 43 cm tief, je AC-Eingang max. 500 W. Eine Slot-Grenze nennt das Blatt nicht.
  // Quelle: https://cobaltdigital.com/wp-content/uploads/2024/02/HPF-9000_datasht-newCG_6-29-20.pdf
  {
    match: ['hpf-9000'],
    deviceTypeId: 'f0fabb47-19e6-4e97-b579-e347f5f9fee6',
    template: {
      manufacturerUrl: 'https://cobaltdigital.com/wp-content/uploads/2024/02/HPF-9000_datasht-newCG_6-29-20.pdf',
      name: 'Cobalt HPF-9000 (1x PS-9000)',
      category: 'Video',
      inputs: [
        { id: '', name: 'Ethernet', type: 'Ethernet/RJ45', connectorType: 'Ethernet/RJ45', direction: 'bidirectional' },
        bnc('REF 1 In'),
        bnc('REF 2 In'),
        { id: '', name: 'PSU1 AC In', type: 'IEC 230V', connectorType: 'IEC 230V' },
      ],
      outputs: [bnc('REF 1 Loop'), bnc('REF 2 Loop')],
      isRackDevice: true,
      rackUnits: 2,
      depthMm: 430,
      weightKg: 6.3,
      powerWatts: 500,
      kartenrahmen: { slots: 20, raster: 2, budgetW: 360, familie: OG },
      notes:
        '20 slots, openGear-compatible cards and rear modules. 360 W net user power, 100-240 VAC, 500 W max per AC input.',
      width: 260,
      height: 200,
    },
  },
  // Evertz 7800FR — 3 HE, bis 15 Einzel-Slots, 360 W Modullast (450 W max Aufnahme), 24 W je Slot, 7,9 kg leer, 368 mm tief.
  // Eigenes Kartensystem (7700/7800), kein openGear. Ein Netzteil Standard, zweites optional (eigener Eingang je Netzteil).
  // Quelle: https://evertz.com/products/catalogue/7800FR.pdf
  {
    match: ['7800fr'],
    deviceTypeId: '51437505-c317-4ed3-94e1-379fbe85de1c',
    template: {
      manufacturerUrl: 'https://evertz.com/products/catalogue/7800FR.pdf',
      name: 'Evertz 7800FR',
      category: 'Video',
      inputs: [{ id: '', name: 'PSU1 AC In', type: 'IEC 230V', connectorType: 'IEC 230V' }],
      outputs: [],
      isRackDevice: true,
      rackUnits: 3,
      depthMm: 368,
      weightKg: 7.9,
      powerWatts: 450,
      kartenrahmen: { slots: 15, budgetW: 360, slotLeistungW: 24, familie: EVERTZ_7800 },
      notes:
        '3RU multiframe for up to 15 single-slot 7700/7800 modules. 360 W module load, 24 W per slot, 450 W max consumption, ' +
        '100-240 VAC. Dual-slot modules take two slots. Frame controller (7800FC) not modelled.',
      width: 260,
      height: 200,
    },
  },
  // Evertz 7800DA2T-3G — 2 BNC In, je Eingang 3 Ausgaenge (oder 6 aus Eingang 1), 1 Slot, 10 W.
  // Quelle: https://evertz.com/products/catalogue/7800DA2T.pdf
  {
    match: ['7800da2t-3g'],
    deviceTypeId: '1c2aa6f5-0f71-4846-b4b6-230e70c08d07',
    template: {
      manufacturerUrl: 'https://evertz.com/products/catalogue/7800DA2T.pdf',
      ...karte(
        {
          name: 'Evertz 7800DA2T-3G',
          category: 'Video',
          inputs: reihe('SDI In', 2, (n) => bnc(n, 'SDI-3G')),
          outputs: reihe('SDI Out', 6, (n) => bnc(n, 'SDI-3G')),
          isDistributionAmp: true,
        },
        1,
        10,
        undefined,
        EVERTZ_7800,
      ),
    },
  },
  // Evertz 7800IDA8-3G — 1x BNC In, 8 Ausgaenge (DIN 1.0/2.3), 1 Slot, 9 W.
  // Quelle: https://evertz.com/products/catalogue/7800IDA8.pdf
  {
    match: ['7800ida8-3g'],
    deviceTypeId: 'ed4e757a-f4b2-42c5-a8ca-2252fe48b300',
    template: {
      manufacturerUrl: 'https://evertz.com/products/catalogue/7800IDA8.pdf',
      ...karte(
        {
          name: 'Evertz 7800IDA8-3G',
          category: 'Video',
          inputs: [bnc('SDI In', 'SDI-3G')],
          outputs: reihe('SDI Out', 8, (n) => bnc(n, 'SDI-3G', 'DIN 1.0/2.3')),
          isDistributionAmp: true,
        },
        1,
        9,
        undefined,
        EVERTZ_7800,
      ),
    },
  },
]

/** Die Vorlagen allein — fuer die Bibliotheks-Saat in `projectStore`. */
export const openGearTemplates: EquipmentTemplate[] = OPENGEAR_CATALOG.map((e) => ({
  ...e.template,
  deviceTypeId: e.deviceTypeId,
}))
