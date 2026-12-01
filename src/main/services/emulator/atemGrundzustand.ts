// ───────────────────────────────────────────────────────────────────────────
// Grundzustand des ATEM-Emulators (#1348): alles, was ein echter Mischer nach
// der Begruessung schickt und der Plan nicht fuehrt.
//
// ATEM Software Control meldet „Failed to synchronize with switcher“, solange
// Abschnitte fehlen (nachgewiesen fuer Multiviewer: `MvVM`, `VuMC`, `SaMw`).
// Welche es alle erwartet, laesst sich ohne die App nicht abfragen. Deshalb
// schickt der Emulator JEDEN Befehl, den ein ATEM 2 M/E Constellation HD mit
// Software 9.6.2 schickt (Mitschnitt aus den Tests von atem-connection, MIT;
// den nahm die App ohne Meldung an), in derselben Reihenfolge und Laenge.
//
// Die Werte: wo der Plan etwas weiss (Zahl der M/E, Keyer, Aux, Quellen,
// Mediaplayer, Multiviewer …), kommen Anzahl und Nummern aus der Topologie.
// Alles Uebrige ist der Wert des echten Geraets (`atemGrundzustandVorlage.ts`,
// erzeugt von `scripts/switching/atem-grundzustand-vorlage.mjs`). Namen,
// Kennung und Adresse eines fremden Geraets uebernimmt der Emulator nicht.
//
// Fest wie am Vorbild, weil der Plan sie nicht kennt: 10 HyperDecks, zwei
// Talkback-Kanaele, Mikrofon- (1301) und TRS-Eingang (1401) im Fairlight-
// Mischer, 16 Fenster je Multiviewer.
// ───────────────────────────────────────────────────────────────────────────
import type { AtemEmuTopology } from './emulatorTypes.js'
import { ATEM_GRUND_VORLAGE } from './atemGrundzustandVorlage.js'

export const EMU_HYPERDECKS = 10
export const EMU_TALKBACK = 2
export const EMU_MV_WINDOWS = 16
/** Fairlight-Quellen ohne Videobild am Vorbild: Mikrofon und TRS. */
const AUDIO_EXTRA = [1301, 1401]
/** Clip-Laenge in Frames (`MPSp` des Vorbilds). */
const CLIP_FRAMES = 200
/** Frames je `MPfM`-Abschnitt wie am Vorbild (87 × 16 Bytes Pruefsumme). */
const MPFM_CHUNK = 87
const PROGRAM_AUDIO = 2301
const TALKBACK_PROD = 2101
const TALKBACK_ENG = 2102
const AUDIO_PAIRS_PER_OUTPUT = 8

export const atemCmd = (name: string, payload: Buffer): Buffer => {
  const head = Buffer.alloc(8)
  head.writeUInt16BE(payload.length + 8, 0)
  head.write(name, 4, 'ascii')
  return Buffer.concat([head, payload])
}
export const strBuf = (s: string, len: number): Buffer => {
  const b = Buffer.alloc(len)
  b.write(s.slice(0, len - 1), 0, 'utf8')
  return b
}

/** Vorlage eines Befehls; ohne Variante die einzige. */
const tpl = (name: string, variant = 'all'): Buffer => {
  const v = ATEM_GRUND_VORLAGE[name]
  const hex = v?.[variant] ?? v?.all ?? Object.values(v ?? {})[0]
  if (hex === undefined) throw new Error(`keine Vorlage fuer ${name}`)
  return Buffer.from(hex, 'hex')
}
/** Vorlage mit gesetzten Bytes (u8) am Anfang. */
const at = (name: string, idx: number[], variant?: string): Buffer => {
  const b = tpl(name, variant)
  idx.forEach((x, i) => b.writeUInt8(x & 0xff, i))
  return b
}
/** Vorlage mit Quellnummer (u16) vorn. */
const withId = (name: string, id: number, variant?: string): Buffer => {
  const b = tpl(name, variant)
  b.writeUInt16BE(id, 0)
  return b
}

/** atem-connection `Model` aus dem Produktnamen; 0 = unbekannt. */
export const atemModelOf = (productName: string): number => {
  const n = productName.toLowerCase()
  const me = Number(/(\d)\s*m\/?e/.exec(n)?.[1] ?? 1)
  if (n.includes('constellation')) {
    if (n.includes('8k')) return 12
    if (n.includes('4k')) return n.includes('plus') ? 31 : me >= 4 ? 30 : me === 2 ? 29 : 28
    if (n.includes('hd')) return me >= 4 ? 20 : me === 2 ? 19 : 18
    return 11
  }
  if (n.includes('mini')) {
    if (n.includes('extreme')) return n.includes('g2') ? 33 : n.includes('iso') ? 17 : 16
    if (n.includes('pro')) return n.includes('iso') ? 15 : 14
    return 13
  }
  if (n.includes('sdi')) return n.includes('extreme') ? 23 : n.includes('pro') ? 22 : 21
  if (n.includes('television studio') || n.includes('tvs')) {
    if (n.includes('4k8') || n.includes('4k 8')) return 32
    if (n.includes('hd8') || n.includes('hd 8')) return n.includes('iso') ? 27 : 26
    if (n.includes('pro 4k')) return 10
    if (n.includes('pro hd')) return 9
    return n.includes('hd') ? 8 : 1
  }
  if (n.includes('production studio 4k')) return 4
  if (n.includes('4k')) return n.includes('broadcast') ? 7 : me >= 2 ? 6 : 5
  if (/\bm\/?e\b/.test(n)) return me >= 2 ? 3 : 2
  return 0
}

/** Befehle sind auf 4 Bytes aufgefuellt. */
const padded = (n: number) => Buffer.alloc(n + ((4 - (n % 4)) % 4))
const range = (n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => i)

export interface AtemGrundCounts {
  inputs: number[]
  audio: number[]
  multiviewers: number
  colorGenerators: number
  clips: number
  mixMinus: number
}

export const grundCounts = (topo: AtemEmuTopology): AtemGrundCounts => {
  const inputs = topo.sources.filter((s) => s.internalPortType === 0).map((s) => s.id)
  return {
    inputs,
    audio: [...inputs, ...range(topo.mediaPlayers).map((i) => 2001 + i), ...AUDIO_EXTRA],
    multiviewers: Math.max(1, topo.multiviewers ?? 1),
    colorGenerators: topo.colorGenerators ?? 2,
    clips: topo.clips ?? 0,
    mixMinus: topo.aux,
  }
}

const audioKind = (id: number) => (id < 1000 ? 'ext' : id >= 2001 && id < 3000 ? 'mp' : String(id))

/** Quelle eines Multiviewer-Fensters: Vorschau, Programm, dann die Eingaenge. */
const mvWindowSource = (topo: AtemEmuTopology, inputs: number[], w: number): number => {
  if (topo.mixEffects > 0 && w === 0) return 10011
  if (topo.mixEffects > 0 && w === 1) return 10010
  const i = w - (topo.mixEffects > 0 ? 2 : 0)
  return inputs.length ? inputs[i % inputs.length]! : 0
}

/**
 * Die Befehle des Grundzustands, die der Plan nicht fuehrt, je Name.
 * `_ver`, `_pin`, Quellen, Busse, Keyer an/aus, DSK, Aux, SuperSource-Boxen
 * und Tally baut `atemEmulator.ts` aus dem Plan.
 */
export const grundCommands = (topo: AtemEmuTopology): Map<string, Buffer[]> => {
  const c = grundCounts(topo)
  const M = range(topo.mixEffects)
  const K = range(topo.keyersPerMe)
  const MV = range(c.multiviewers)
  const W = range(EMU_MV_WINDOWS)
  const out = new Map<string, Buffer[]>()
  const put = (name: string, payloads: Buffer[]) => {
    if (payloads.length) out.set(name, payloads.map((p) => atemCmd(name, p)))
  }
  const one = (name: string, b?: Buffer) => put(name, [b ?? tpl(name)])

  // ─ Geraet ─
  const top = tpl('_top')
  ;[topo.mixEffects, topo.sources.length, topo.downstreamKeyers, topo.aux, c.mixMinus, topo.mediaPlayers,
    c.multiviewers, 0, EMU_HYPERDECKS, 1, 1, topo.superSources, 0, EMU_TALKBACK].forEach((n, i) => top.writeUInt8(Math.min(255, n), i))
  one('_top', top)
  put('_MeC', M.map((m) => at('_MeC', [m, topo.keyersPerMe])))
  const mpl = tpl('_mpl')
  mpl.writeUInt8(Math.min(255, topo.stills), 0)
  mpl.writeUInt8(Math.min(255, c.clips), 1)
  one('_mpl', mpl)
  one('_MvC', at('_MvC', [EMU_MV_WINDOWS]))
  put('_SSC', range(topo.superSources).map((s) => at('_SSC', [s, 0, topo.superSourceBoxes])))
  one('_FAC', at('_FAC', [c.audio.length]))
  for (const n of ['_FEC', '_FMH', 'FAOC', 'FAMC']) one(n)
  put('FAIC', Object.keys(ATEM_GRUND_VORLAGE.FAIC ?? {}).map((k) => tpl('FAIC', k)))
  for (const n of ['_VML', '_VMC', 'VMC2']) one(n)
  const mac = tpl('_MAC')
  mac.writeUInt8(Math.min(255, topo.macros), 0)
  one('_MAC', mac)
  for (const n of ['_DVE', 'vscp']) one(n)
  const who = Buffer.alloc(176)
  who.write('00000000000000000000000000e1a7e0', 0, 'ascii')
  who.write('127.0.0.1', 32, 'ascii')
  strBuf('Emulator.local', 64).copy(who, 48)
  strBuf(topo.productName, 64).copy(who, 112)
  one('WhoI', who)
  for (const n of ['Powr', 'FEna', 'V3sl', 'TcSt', 'TcLk', 'TCCc']) one(n)

  // ─ Eingaenge und Multiviewer ─
  put('InMp', c.inputs.map((id) => withId('InMp', id)))
  put('MvVM', Object.keys(ATEM_GRUND_VORLAGE.MvVM ?? {}).map((k) => tpl('MvVM', k)))
  put('MvPr', MV.map((v) => at('MvPr', [v])))
  put('MvIn', MV.flatMap((v) => W.map((w) => {
    const b = at('MvIn', [v, w])
    const src = mvWindowSource(topo, c.inputs, w)
    const isInput = c.inputs.includes(src)
    b.writeUInt16BE(src, 2)
    b.writeUInt8(isInput || src >= 10000 ? 1 : 0, 4)
    b.writeUInt8(isInput ? 1 : 0, 5)
    return b
  })))
  for (const n of ['VuMC', 'SaMw', 'StMw', 'MvOc', 'MvOv']) put(n, MV.flatMap((v) => W.map((w) => at(n, [v, w]))))
  put('VuMo', MV.map((v) => at('VuMo', [v])))
  put('MvBC', MV.map((v) => at('MvBC', [v])))

  // ─ M/E ─
  for (const n of ['TDpP', 'TWpP', 'TDvP', 'TStP', 'FtbP']) put(n, M.map((m) => at(n, [m])))
  put('KBfT', M.flatMap((m) => K.flatMap((k) => range(4).map((i) => at('KBfT', [m, k, i])))))
  for (const n of ['KeLm', 'KACk', 'KACC', 'KePt', 'KeDV', 'KeFS']) put(n, M.flatMap((m) => K.map((k) => at(n, [m, k]))))
  put('KKFP', M.flatMap((m) => K.flatMap((k) => [1, 2].map((f) => at('KKFP', [m, k, f])))))
  put('DskP', range(topo.downstreamKeyers).map((d) => at('DskP', [d])))
  put('ColV', range(c.colorGenerators).map((i) => at('ColV', [i])))

  // ─ Media Pool ─
  one('MPSp')
  put('MPCS', range(c.clips).map((i) => Buffer.alloc(68).fill(i, 0, 1)))
  put('MPAS', range(c.clips).map((i) => Buffer.alloc(84).fill(i + 1, 0, 1)))
  put('MPfe', range(topo.stills).map((i) => {
    const b = Buffer.alloc(24)
    b.writeUInt16BE(i, 2)
    return b
  }))
  put('MPfM', range(c.clips).flatMap((i) => range(Math.ceil(CLIP_FRAMES / MPFM_CHUNK)).map((ch) => {
    const n = Math.min(MPFM_CHUNK, CLIP_FRAMES - ch * MPFM_CHUNK)
    const b = Buffer.alloc(8 + n * 16)
    b.writeUInt8(i + 1, 0)
    b.writeUInt16BE(ch * MPFM_CHUNK, 2)
    b.writeUInt16BE(n * 16, 4)
    return b
  })))
  put('MPCE', range(topo.mediaPlayers).map((p) => Buffer.from([p, 1, 0, 0])))
  put('RCPS', range(topo.mediaPlayers).map((p) => Buffer.from([p, 0, 0, 1, 0, 0, 0, 0])))
  one('CapA')
  for (const n of ['RXMS', 'RXHI', 'RXCP', 'RXSS', 'RXCC']) put(n, range(EMU_HYPERDECKS).map((h) => withId(n, h)))
  put('SSrc', range(topo.superSources).map(() => tpl('SSrc')))
  put('SSSB', range(topo.superSources).flatMap((s) => range(topo.superSourceBoxes).map((b) => at('SSSB', [s, b]))))

  // ─ Fairlight ─
  one('FMPP')
  for (const n of ['FAIP', 'FIEP', 'FASP', 'FASG']) put(n, c.audio.map((id) => withId(n, id, audioKind(id))))
  put('AEBP', c.audio.flatMap((id) => range(6).map((band) => withId('AEBP', id, `${audioKind(id)}.${band}`))))
  for (const n of ['AIXP', 'AICP', 'AILP']) put(n, c.audio.map((id) => withId(n, id, audioKind(id))))
  one('FMAO')
  put('FMAI', Object.keys(ATEM_GRUND_VORLAGE.FMAI ?? {}).map((k) => tpl('FMAI', k)))
  one('FMMT')
  const fmtl = padded(8 + c.audio.length * 11)
  fmtl.writeUInt16BE(c.audio.length, 0)
  c.audio.forEach((id, i) => {
    const o = 8 + i * 11
    fmtl.writeBigInt64BE(-256n, o)
    fmtl.writeUInt16BE(id, o + 8)
  })
  one('FMTl', fmtl)
  one('FAMP')
  put('AMBP', range(6).map((b) => tpl('AMBP', String(b))))
  for (const n of ['MOCP', 'AMLP', 'FMHP']) one(n)
  put('ATMP', range(EMU_TALKBACK).map((t) => at('ATMP', [t])))
  put('TMIP', range(EMU_TALKBACK).flatMap((t) => c.inputs.map((id) => {
    const b = at('TMIP', [t])
    b.writeUInt16BE(id, 2)
    return b
  })))
  put('MMOP', range(c.mixMinus).map((i) => at('MMOP', [i])))
  put('LKST', range(1 + c.clips).map((i) => withId('LKST', i)))

  // ─ Tally je Eingang ─
  const tlc = tpl('_TlC')
  tlc.writeUInt8(Math.min(255, c.inputs.length), 4)
  one('_TlC', tlc)
  const tlin = padded(2 + c.inputs.length)
  tlin.writeUInt16BE(c.inputs.length, 0)
  one('TlIn', tlin)
  const tlfc = padded(2 + c.inputs.length * 3)
  tlfc.writeUInt16BE(c.inputs.length, 0)
  c.inputs.forEach((id, i) => tlfc.writeUInt16BE(id, 2 + i * 3))
  one('TlFc', tlfc)

  // ─ Makros und Uebriges ─
  for (const n of ['MRPr', 'MRcS']) one(n)
  put('MPrp', range(topo.macros).map((i) => {
    const b = Buffer.alloc(8)
    b.writeUInt16BE(i, 0)
    return b
  }))
  for (const n of ['CCst', 'NIfT', 'DCPV', 'DSTV']) one(n)

  // ─ Audio-Routing: Quellen je Kanalpaar, Ausgaenge je Aux ─
  const route = (id: number, pair: number, channels: number, type: number, name: string) => {
    const b = Buffer.alloc(76)
    b.writeUInt16BE(id, 0)
    b.writeUInt16BE(pair, 2)
    b.writeUInt8(channels, 4)
    b.writeUInt8(type, 7)
    strBuf(name, 64).copy(b, 8)
    b.writeUInt8(1, 72)
    return b
  }
  put('ARSP', [
    route(0, 0, 1, 1, 'No Audio'),
    ...c.inputs.flatMap((id) => [route(id, 0, 1, 1, `Input ${id} 1/2`), route(id, 1, 1, 1, `Input ${id} 3/4`)]),
    ...range(topo.mediaPlayers).map((i) => route(2001 + i, 0, 1, 5, `Media Player ${i + 1}`)),
    route(1401, 0, 8, 0, 'TRS'),
    route(1301, 0, 2, 0, 'Microphone'),
    route(PROGRAM_AUDIO, 0, 1, 6, 'Program 1/2'),
    ...range(topo.aux).map((a) => route(2801 + a, 0, 1, 10, `Aux ${a + 1} Mix`)),
    route(TALKBACK_PROD, 0, 1, 4, 'Production Talkback'),
    route(TALKBACK_ENG, 0, 1, 3, 'Engineering Talkback'),
  ])
  put('AROP', range(topo.aux).flatMap((a) => range(AUDIO_PAIRS_PER_OUTPUT).map((p) => {
    const b = Buffer.alloc(80)
    b.writeUInt16BE(2001 + a, 0)
    b.writeUInt16BE(p, 2)
    b.writeUInt16BE(p === 0 ? PROGRAM_AUDIO : p === 6 ? TALKBACK_ENG : p === 7 ? TALKBACK_PROD : 0, 4)
    b.writeUInt16BE(1, 8)
    b.writeUInt16BE(10, 10)
    strBuf(`Aux${a + 1} ${p * 2 + 1}/${p * 2 + 2}`, 64).copy(b, 12)
    b.writeUInt8(1, 76)
    return b
  })))
  one('vsDp', Buffer.alloc(136))
  put('InVs', c.inputs.map((id) => withId('InVs', id)))
  return out
}
