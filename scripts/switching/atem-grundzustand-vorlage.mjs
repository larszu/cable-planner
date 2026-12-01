// #1348 — Vorlagen fuer den Grundzustand des ATEM-Emulators aus einem echten
// Mitschnitt erzeugen.
//
//   node scripts/switching/atem-grundzustand-vorlage.mjs <mitschnitt.data>
//
// Der Mitschnitt ist eine Datei aus den Tests von atem-connection (MIT),
// `src/__tests__/connection/constellation-2me-hd-v9.6.2.data`: je Zeile ein
// Paketinhalt in Hex, so wie `dump.js` dort ihn schreibt. Der Rechner ist ein
// ATEM 2 M/E Constellation HD mit Software 9.6.2 (Protokoll 2.32); ATEM
// Software Control 10.2 nahm genau diesen Mitschnitt ohne Meldung an.
//
// Geschrieben werden:
//  - src/main/services/emulator/atemGrundzustandVorlage.ts: je Befehl eine
//    Vorlage. Wo ein Befehl mehrfach kommt, ist jedes Byte der haeufigste
//    Wert ueber alle Exemplare (bei Gleichstand das erste). Das trennt die
//    festen Werte des Geraets von dem, was je Exemplar wechselt; die
//    Zaehlbytes (M/E, Keyer, Fenster, Quelle …) setzt der Emulator selbst.
//    Ein echter Mischer fuellt Luecken mit Resten aus dem Speicher (sogar
//    Befehlsnamen tauchen dort auf); wo das erkennbar ist, steht unten eine
//    Nullung.
//  - tests/fixtures/atem/constellation-2me-hd-9.6.2-befehle.json: Name,
//    Anzahl und Laenge jedes Befehls in Reihenfolge. Daran misst der
//    Regressionstest den Emulator.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const file = process.argv[2]
if (!file) {
  console.error('Aufruf: node scripts/switching/atem-grundzustand-vorlage.mjs <mitschnitt.data>')
  process.exit(1)
}

const cmds = []
for (const line of fs.readFileSync(file, 'utf8').trim().split('\n')) {
  const b = Buffer.from(line.trim(), 'hex')
  for (let o = 0; o + 8 <= b.length; ) {
    const len = b.readUInt16BE(o)
    if (len < 8) break
    cmds.push({ name: b.toString('ascii', o + 4, o + 8), data: b.subarray(o + 8, o + len) })
    o += len
  }
}

// Fairlight-Quellen: eine Vorlage je Art (extern, Mediaplayer, Mikrofon, TRS).
const audioKind = (d) => {
  const id = d.readUInt16BE(0)
  return id < 1000 ? 'ext' : id >= 2001 && id < 3000 ? 'mp' : String(id)
}
const VARIANT = {
  FAIP: audioKind, FIEP: audioKind, FASP: audioKind, FASG: audioKind,
  AIXP: audioKind, AICP: audioKind, AILP: audioKind,
  AEBP: (d) => `${audioKind(d)}.${d.readUInt8(16)}`,
  AMBP: (d) => String(d.readUInt8(0)),
  FAIC: (_d, i) => String(i),
  FMAI: (_d, i) => String(i),
  MvVM: (_d, i) => String(i),
  ColV: () => 'all',
}
// Bytes, die erkennbar Speicherreste sind: [von, bis).
const ZERO = {
  MvVM: [[2, 4]],
  KBfT: [[3, 8]],
  DCPV: [[16, 20]],
  LKST: [[3, 4]],
}
// Selbst gebaut statt aus der Vorlage (Namen, Adressen, Listen je Quelle).
const BUILT = new Set(['_ver', '_pin', 'WhoI', 'vsDp', 'FMTl', 'ARSP', 'AROP', 'TlIn', 'TlFc', 'TlSr',
  'MPfe', 'MPfM', 'MPrp', 'MPCS', 'MPAS', 'InPr', 'InCm'])

const groups = new Map()
const order = []
const counter = new Map()
for (const c of cmds) {
  if (!counter.has(c.name)) {
    order.push(c.name)
    counter.set(c.name, 0)
  }
  const i = counter.get(c.name)
  counter.set(c.name, i + 1)
  if (BUILT.has(c.name)) continue
  const v = (VARIANT[c.name] ?? (() => 'all'))(c.data, i)
  const key = `${c.name}|${v}`
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(c.data)
}

const mode = (list) => {
  const len = list[0].length
  const out = Buffer.alloc(len)
  for (let i = 0; i < len; i++) {
    const n = new Map()
    for (const b of list) if (b.length === len) n.set(b[i], (n.get(b[i]) ?? 0) + 1)
    let best = list[0][i]
    for (const [val, cnt] of n) if (cnt > (n.get(best) ?? 0)) best = val
    out[i] = best
  }
  return out
}

const vorlage = {}
for (const [key, list] of groups) {
  const [name, v] = key.split('|')
  const t = mode(list)
  for (const [a, b] of ZERO[name] ?? []) t.fill(0, a, b)
  ;(vorlage[name] ??= {})[v] = t.toString('hex')
}

const befehle = order.map((name) => {
  const all = cmds.filter((c) => c.name === name)
  return { name, count: all.length, length: all[0].data.length }
})

const ts = `// ───────────────────────────────────────────────────────────────────────────
// ERZEUGT von scripts/switching/atem-grundzustand-vorlage.mjs — nicht von Hand
// aendern. Quelle: Mitschnitt eines ATEM 2 M/E Constellation HD, Software
// 9.6.2, aus den Tests von atem-connection (MIT, Copyright SuperFly.tv / Sofie
// Automation). Je Befehl der haeufigste Wert jedes Bytes ueber alle Exemplare.
// ───────────────────────────────────────────────────────────────────────────

/** Befehle in der Reihenfolge, in der ein echter Mischer sie nach der Begruessung schickt. */
export const ATEM_GRUND_REIHENFOLGE: readonly string[] = ${JSON.stringify(order)}

/** Vorlage je Befehl und Variante (Hex). */
export const ATEM_GRUND_VORLAGE: Readonly<Record<string, Readonly<Record<string, string>>>> = ${JSON.stringify(vorlage, null, 2)}
`
fs.writeFileSync(path.join(root, 'src/main/services/emulator/atemGrundzustandVorlage.ts'), ts)
fs.writeFileSync(
  path.join(root, 'tests/fixtures/atem/constellation-2me-hd-9.6.2-befehle.json'),
  `{\n "quelle": "atem-connection src/__tests__/connection/constellation-2me-hd-v9.6.2.data (MIT)",\n "befehle": [\n${befehle.map((b) => `  ${JSON.stringify(b)}`).join(',\n')}\n ]\n}\n`,
)
console.log(`${order.length} Befehle, ${cmds.length} Exemplare`)
