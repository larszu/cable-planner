// #1348 — den ATEM-Emulator ohne die Desktop-App starten, fuer den Test mit
// ATEM Software Control oder Companion auf 127.0.0.1.
//
// Voraussetzung: `npm run build:main` (der Emulator wird aus dist/main geladen).
//   node scripts/switching/atem-emulator.mjs            # Port 9910
//   ATEM_EMU_PORT=9911 node scripts/switching/atem-emulator.mjs
// Schreibt jeden Befehl eines Pults und jede Zustandsaenderung auf die Konsole.
import { AtemEmulator } from '../../dist/main/services/emulator/atemEmulator.js'
import { CONSTELLATION_2ME_HD } from './atem-vorbild.mjs'

const port = Number(process.env.ATEM_EMU_PORT || 9910)
const topology = CONSTELLATION_2ME_HD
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
