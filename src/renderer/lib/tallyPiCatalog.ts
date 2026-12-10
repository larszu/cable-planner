import type { EquipmentTemplate, Port } from '../types/equipment'

// ───────────────────────────────────────────────────────────────────────────
// #1063 — Lars' eigene Tally-Geräte aus dem Repo larszu/tally-pi. Quelle ist
// das Repo selbst (README und docs/hardware/README.md, abgerufen 2026-12-01);
// es gibt kein Herstellerblatt. Anschlüsse, Strom und Protokolle stehen nur
// da, soweit das Repo sie nennt.
//
// ─── OFFEN ─────────────────────────────────────────────────────────────────
// tally-pi: Das Repo nennt keine Buchsen am Pi selbst. LAN, HDMI und
//   Stromeingang folgen aus dem Betrieb (ATEM per Netz, HDMI-Bildschirm,
//   USB-C-Netzteil 5 V / 5 A für den Pi 5); Steckerform bei HDMI (Pi 5:
//   Micro-HDMI) ist nicht belegt und steht als HDMI.
// I/O-Interface: Schaltpläne und Stückliste liegen vor, Leistungsaufnahme
//   steht nicht im Repo.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────

const port = (name: string, connectorType: Port['connectorType'], type: string): Port => ({
  id: '',
  name,
  type,
  connectorType,
})
const n = (count: number, f: (i: number) => Port) => Array.from({ length: count }, (_, i) => f(i + 1))

// DB25 der Feldseite (docs/hardware, „DB25-Belegung"): GPI 1..8 = Pin 10..3,
// Tally 1..8 = Pin 23..16.
const gpiPin = (i: number) => 11 - i
const tallyPin = (i: number) => 24 - i

interface TallyPiEntry {
  deviceTypeId: string
  match: string[]
  template: EquipmentTemplate
}

export const TALLY_PI_CATALOG: TallyPiEntry[] = [
  // Das I/O-Interface zuerst: 'tallypi' steckt auch in seinem Namen.
  // Quelle: https://github.com/larszu/tally-pi
  // (Anschlüsse und Schaltung: docs/hardware/README.md)
  {
    match: ['tallypiio', 'tallypiinterface'],
    deviceTypeId: '7c0b6d9e-3a52-4f0a-9d5e-2b8f1c4a6e71',
    template: {
      manufacturerUrl: 'https://github.com/larszu/tally-pi',
      name: 'tally-pi I/O-Interface (8 Kanal, isoliert)',
      category: 'Control',
      inputs: [
        port('Raspberry Pi 40-pol. Stapelleiste (HAT)', 'Generic', 'GPIO'),
        port('+12 V_L (Lampen, eigenes Netzteil)', 'Generic', 'Power'),
        ...n(8, (i) => port(`GPI ${i} (DB25 Pin ${gpiPin(i)})`, 'DB25', 'GPIO')),
      ],
      outputs: [
        ...n(8, (i) => port(`Tally ${i} Kontakt (DB25 Pin ${tallyPin(i)})`, 'DB25', 'Tally')),
        ...n(8, (i) => port(`Lampe ${i} 12 V (Klemme)`, 'Generic', 'Tally')),
      ],
      isRackDevice: false,
      notes:
        'Feldseite per Optokoppler, PhotoMOS und isoliertem DC/DC (5 -> 12 V, 1 W) vom Pi getrennt · ' +
        'GPI: Kontakt-Modus oder Spannungs-Modus 3..30 V DC · Tally-Kontakt potentialfrei (PhotoMOS 60 V / 0,5 A) · ' +
        'Lampenausgang 12 V bis 500 mA je Kanal, Polyfuse 0,5 A · +5 V vom Pi, +12 V_L eigenes Netzteil · ' +
        'DB25-Belegung wie Blackmagic GPI & Tally Interface, GND_F auf Pin 1, 2, 11-15, 24, 25 · ' +
        'alle Kanäle teilen GND_F',
      width: 260,
      height: 340,
    },
  },

  // Quelle: https://github.com/larszu/tally-pi
  {
    match: ['tallypi'],
    deviceTypeId: 'e3a41d58-6b0c-4c7e-8f23-91d5a7b0c462',
    template: {
      manufacturerUrl: 'https://github.com/larszu/tally-pi',
      name: 'tally-pi',
      category: 'Control',
      inputs: [
        port('Netzwerk (ATEM, Setup-Oberfläche)', 'Ethernet/RJ45', 'Ethernet'),
        port('Stromversorgung (USB-C, 5 V / 5 A)', 'Generic', 'Power'),
      ],
      outputs: [
        port('HDMI (Bildschirm)', 'HDMI', 'HDMI'),
        port('GPIO 40-pol. (Tally-Lampe, Trigger-Taster)', 'Generic', 'GPIO'),
      ],
      isRackDevice: false,
      notes:
        'Raspberry Pi 5 (Pi 4 möglich), 3,3-V-GPIO, 4 mA je Pin (Pi 4: 8 mA) · ' +
        'liest den ATEM per UDP (Port 9910): Browser-Tally, Tally-Lampe, Trigger-Taster · ' +
        'Setup-Oberfläche und Tally-Seiten per HTTP auf Port 8080 · ' +
        'frei für Tally und Taster: BCM 4, 5, 6, 12, 13, 16-27 · optional I2C-OLED SSD1306 (0x3C) · ' +
        'läuft auch auf macOS und Windows, GPIO dort per Numato-USB-Adapter',
      width: 260,
      height: 200,
    },
  },
]

/** Die Vorlagen allein — für die Bibliotheks-Saat. */
export const tallyPiTemplates: EquipmentTemplate[] = TALLY_PI_CATALOG.map((e) => ({
  ...e.template,
  deviceTypeId: e.deviceTypeId,
}))
