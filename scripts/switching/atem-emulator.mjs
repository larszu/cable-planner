// #1348 — den ATEM-Emulator ohne die Desktop-App starten, fuer den Test mit
// ATEM Software Control oder Companion auf 127.0.0.1.
//
// Voraussetzung: `npm run build:main` (der Emulator wird aus dist/main geladen).
//   node scripts/switching/atem-emulator.mjs            # Port 9910
//   ATEM_EMU_PORT=9911 node scripts/switching/atem-emulator.mjs
// Schreibt jeden Befehl eines Pults und jede Zustandsaenderung auf die Konsole.
import { AtemEmulator } from '../../dist/main/services/emulator/atemEmulator.js'

const port = Number(process.env.ATEM_EMU_PORT || 9910)
const topology = {
  productName: 'Emulator ATEM 2 M/E Constellation HD',
  mixEffects: 2,
  keyersPerMe: 2,
  downstreamKeyers: 2,
  aux: 2,
  mediaPlayers: 2,
  superSources: 1,
  superSourceBoxes: 4,
  stills: 20,
  macros: 0,
  sources: [
    { id: 0, longName: 'Black', shortName: 'BLK', internalPortType: 1 },
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: i, longName: `Camera ${i}`, shortName: `CAM${i}`, internalPortType: 0 })),
    { id: 1000, longName: 'Color Bars', shortName: 'BARS', internalPortType: 2 },
    { id: 2001, longName: 'Color 1', shortName: 'COL1', internalPortType: 3 },
    { id: 3010, longName: 'Media Player 1', shortName: 'MP1', internalPortType: 4 },
    { id: 3020, longName: 'Media Player 2', shortName: 'MP2', internalPortType: 4 },
    { id: 6000, longName: 'SuperSource', shortName: 'SSRC', internalPortType: 6 },
    { id: 10010, longName: 'ME 1 Program', shortName: 'M1PG', internalPortType: 128 },
    { id: 10011, longName: 'ME 1 Preview', shortName: 'M1PV', internalPortType: 128 },
    { id: 10020, longName: 'ME 2 Program', shortName: 'M2PG', internalPortType: 128 },
    { id: 10021, longName: 'ME 2 Preview', shortName: 'M2PV', internalPortType: 128 },
    { id: 8001, longName: 'Aux 1', shortName: 'AUX1', internalPortType: 129 },
    { id: 8002, longName: 'Aux 2', shortName: 'AUX2', internalPortType: 129 },
  ],
}
const values = { 'me.0.pgm': 1, 'me.0.pvw': 2, 'me.1.pgm': 3, 'me.1.pvw': 4, 'aux.0': 1, 'aux.1': 10010 }

const emu = new AtemEmulator({
  host: '127.0.0.1',
  port,
  topology,
  values,
  onChange: (c) => console.log('change', JSON.stringify(c)),
  onCommand: (name, len) => console.log('cmd', name, len),
})
const a = await emu.start()
console.log(`ATEM-Emulator auf ${a.address}:${a.port} — Strg+C beendet`)
process.on('SIGINT', () => {
  emu.stop()
  process.exit(0)
})
