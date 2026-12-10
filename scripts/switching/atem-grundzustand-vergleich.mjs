// #1348 — den Grundzustand des ATEM-Emulators mit einem echten Mischer
// vergleichen, ohne ATEM Software Control zu starten.
//
//   npm run build:main
//   node scripts/switching/atem-grundzustand-vergleich.mjs [mitschnitt.data]
//
// Startet den Emulator mit der Ausstattung eines ATEM 2 M/E Constellation HD,
// verbindet atem-connection (dieselbe Bibliothek wie Companion), schneidet
// jeden Befehl bis `InCm` mit und listet die Differenz zum Mitschnitt: fehlende
// und ueberzaehlige Befehle, abweichende Anzahl und Laenge. Ohne Datei gilt
// die Liste in tests/fixtures/atem/constellation-2me-hd-9.6.2-befehle.json;
// eine .data-Datei aus den Tests von atem-connection geht auch (z. B. ein
// neuerer Mitschnitt). Meldet atem-connection einen Befehl als unlesbar, steht
// das ebenfalls in der Liste. Rueckgabewert 1, wenn es eine Differenz gibt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Atem } from 'atem-connection'
import { AtemEmulator } from '../../dist/main/services/emulator/atemEmulator.js'
import { CONSTELLATION_2ME_HD } from './atem-vorbild.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const VARIABLE_LENGTH = new Set(['MPfe', 'MPrp', 'MPfM'])

const fromDump = (file) => {
  const out = []
  for (const line of fs.readFileSync(file, 'utf8').trim().split('\n')) collect(out, Buffer.from(line.trim(), 'hex'))
  return out
}
function collect(out, b) {
  for (let o = 0; o + 8 <= b.length; ) {
    const len = b.readUInt16BE(o)
    if (len < 8) break
    const name = b.toString('ascii', o + 4, o + 8)
    const r = out.find((x) => x.name === name)
    if (r) r.count++
    else out.push({ name, count: 1, length: len - 8 })
    o += len
  }
}

const file = process.argv[2]
const ref = file
  ? fromDump(file)
  : JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/atem/constellation-2me-hd-9.6.2-befehle.json'), 'utf8')).befehle

const emu = new AtemEmulator({ host: '127.0.0.1', port: 0, topology: CONSTELLATION_2ME_HD, values: { 'me.0.pgm': 1, 'me.0.pvw': 2 } })
const { port } = await emu.start()
const atem = new Atem({ disableMultithreaded: true })
const got = []
const errors = []
const sock = atem['socket']
const parse = sock._parseCommands.bind(sock)
sock._parseCommands = (buf) => {
  collect(got, buf)
  return parse(buf)
}
atem.on('error', (e) => errors.push(String(e)))
const connected = new Promise((r) => atem.once('connected', r))
await atem.connect('127.0.0.1', port)
await Promise.race([connected, new Promise((r) => setTimeout(r, 10_000))])
await atem.destroy()
emu.stop()

const lines = []
const gotNames = got.map((g) => g.name)
for (const r of ref) {
  const g = got.find((x) => x.name === r.name)
  if (!g) lines.push(`fehlt        ${r.name} (${r.count}x${r.length})`)
  else if (g.count !== r.count) lines.push(`Anzahl       ${r.name}: ${g.count} statt ${r.count}`)
  else if (!VARIABLE_LENGTH.has(r.name) && g.length !== r.length) lines.push(`Laenge       ${r.name}: ${g.length} statt ${r.length}`)
}
for (const g of got) if (!ref.some((r) => r.name === g.name)) lines.push(`zusaetzlich  ${g.name} (${g.count}x${g.length})`)
const common = ref.map((r) => r.name).filter((n) => gotNames.includes(n))
if (common.join() !== gotNames.filter((n) => common.includes(n)).join()) lines.push('Reihenfolge  weicht ab')
for (const e of errors) lines.push(`unlesbar     ${e}`)

console.log(`Emulator: ${got.length} Befehle, Vorbild: ${ref.length}`)
console.log(lines.length ? lines.join('\n') : 'keine Differenz')
process.exit(lines.length ? 1 : 0)
