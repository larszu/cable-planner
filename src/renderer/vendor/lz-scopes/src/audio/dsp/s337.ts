// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Non-PCM data in PCM channel pairs (#234): SMPTE ST 337 burst detection with the data type of
// ST 338, and the bit stream information of AC-3 / E-AC-3 frames carried that way.
//
// ST 337 (sources: SMPTE ST 337:2015 as summarised in ffmpeg libavformat/s337m.c and the
// Dolby "Guide to Dolby E metadata" / SMPTE 337M notes; the standards texts were not at hand):
//   a burst starts with the preambles Pa in subframe 1 (first channel of the pair) and Pb in
//   subframe 2, then Pc and Pd in the next sample frame.
//   16-bit mode: Pa F872h, Pb 4E1Fh · 20-bit: 6F872h, 54E1Fh · 24-bit: 96F872h, A54E1Fh,
//   left-justified in the 24-bit sample word.
//   Pc: b4–b0 data_type, b6–b5 data_mode (0 = 16, 1 = 20, 2 = 24 bit), b7 error flag,
//   b12–b8 data-type dependent, b15–b13 data_stream_number – in 20/24-bit mode in the upper 16
//   bits of the word; Pd: burst payload length in bits.
// Data types (ST 338): 0 null, 1 AC-3, 3 pause, 4 MPEG-1 layer 1, 5 MPEG-1 layer 2/3 or MPEG-2
//   without extension, 6 MPEG-2 with extension, 7 MPEG-2 AAC, 8/9 MPEG-2 low sampling rate,
//   16 E-AC-3, 26 utility data, 27 KLV (ST 336), 28 Dolby E, 29 captioning data, 30 user defined.
//   ffmpeg's s337m demuxer handles 28 (Dolby E) only; 1 and 16 are the IEC 61937 values, which
//   ST 338 shares.
//
// Exactness: the bridge sends float32. ffmpeg's s16/s24-in-s32 → float conversion is exact
// (24-bit mantissa), so the bit patterns survive; any gain, resampling or dither on the way
// destroys them – a burst that is not found can also mean a processed pair.
//
// AC-3 bit stream information: ATSC A/52:2018 §5.3 (syncinfo: syncword 0B77h, crc1,
// fscod(2), frmsizecod(6); bsi: bsid(5), bsmod(3), acmod(3), cmixlev(2) if 3 front channels,
// surmixlev(2) if surround, dsurmod(2) if 2/0, lfeon(1), dialnorm(5)) and Table 5.18 (bit rates).
// E-AC-3: A/52:2018 Annex E §E.2.2 (syncword, strmtyp(2), substreamid(3), frmsiz(11), fscod(2),
// fscod2 or numblkscod(2), acmod(3), lfeon(1), bsid(5) = 16, dialnorm(5)). bsid sits at bit 40
// in both, which tells them apart (≤ 8 AC-3, 11–16 E-AC-3).
// Dolby Atmos in E-AC-3 (JOC, ETSI TS 103 420 V1.2.1, opened): §8.3 – the addbsi field of the
// substream that carries the EMDF container starts with 7 reserved bits, flag_ec3_extension_type_a
// (1) and complexity_index_type_a (8 = number of bed, ISF and dynamic objects, ≤ 16); §8.2 Table 55
// – the object metadata (OAMD) is EMDF payload 11, the JOC side information payload 14. The bsi
// fields up to addbsi follow ETSI TS 102 366 Annex E §E.1.2.2 as ffmpeg's ac3_parser.c reads them
// (opened 01.12.2026). The EMDF container (TS 102 366 Annex H, not opened – Einschätzung: sync
// 5838h, length 16, emdf_version 2, key_id 3, payloads with emdf_payload_id 5 bits until 0) is
// searched bit by bit in the whole frame as a second sign.
// Dolby E (type 28): the frame header (program configuration, frame rate) is read in dolbye.ts;
// decoding the programs is the bridge's job (server/dolbye.mjs, ffmpeg s337m + dolby_e).
// S-ADM (ST 2116) in a pair: payloads of other data types are searched for an S-ADM document
// (server/sadm.mjs, heuristic).

import { parseDolbyE, type DolbyEHeader } from './dolbye';
import { decodeSadm, type SadmSummary } from '../../../server/sadm.mjs';

export const S337_TYPES: Record<number, string> = {
  0: 'null', 1: 'AC-3', 3: 'pause', 4: 'MPEG-1 layer 1', 5: 'MPEG-1 layer 2/3', 6: 'MPEG-2 extension', 7: 'MPEG-2 AAC',
  8: 'MPEG-2 layer 1 LSF', 9: 'MPEG-2 layer 2/3 LSF', 16: 'E-AC-3', 26: 'utility data', 27: 'KLV (ST 336)', 28: 'Dolby E',
  29: 'captioning data', 30: 'user defined',
};

const PRE: { bits: 16 | 20 | 24; pa: number; pb: number; shift: number }[] = [
  { bits: 16, pa: 0xf872, pb: 0x4e1f, shift: 8 },
  { bits: 20, pa: 0x6f872, pb: 0x54e1f, shift: 4 },
  { bits: 24, pa: 0x96f872, pb: 0xa54e1f, shift: 0 },
];

export interface DolbyBsi {
  codec: 'AC-3' | 'E-AC-3'; bsid: number; sampleRate: number | null;
  /** AC-3: kbit/s from frmsizecod; E-AC-3: from frmsiz and the block count */
  kbps: number | null;
  acmod: number; mode: string; lfe: boolean; channels: number;
  /** dialogue normalisation in dB (−1 … −31; 0 → −31 per A/52) */
  dialnorm: number;
  /** AC-3 only: bit stream mode (0 complete main … 7 karaoke/voice-over) */
  bsmod: number | null;
  /** E-AC-3 only: stream type 0 independent, 1 dependent, 2 AC-3 converted; substream id */
  strmtyp: number | null; substream: number | null;
  /** E-AC-3 only: flag_ec3_extension_type_a in addbsi (TS 103 420 §8.3) – Dolby Atmos (JOC) */
  joc?: boolean;
  /** complexity_index_type_a: number of objects (TS 103 420 §8.3.2.2) */
  objects?: number | null;
  /** EMDF payload ids found in the frame (11 = OAMD, 14 = JOC), when the whole frame was read */
  emdf?: number[];
}

const ACMOD = ['1+1', '1/0', '2/0', '3/0', '2/1', '3/1', '2/2', '3/2'];
const ACMOD_CH = [2, 1, 2, 3, 3, 4, 4, 5];
const AC3_KBPS = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 448, 512, 576, 640];
const FS = [48000, 44100, 32000];

class Bits {
  p = 0;
  constructor(private b: ArrayLike<number>) {}
  get left() { return this.b.length * 8 - this.p; }
  read(n: number) {
    if (n > this.left) throw new RangeError('short');
    let v = 0;
    for (let i = 0; i < n; i++, this.p++) v = v * 2 + (((this.b[this.p >> 3] ?? 0) >> (7 - (this.p & 7))) & 1);
    return v;
  }
  skip(n: number) { if (n > this.left) throw new RangeError('short'); this.p += n; }
}

/**
 * E-AC-3 bsi after the fixed part, up to addbsi (TS 102 366 §E.1.2.2): the Atmos flag and the
 * object count of TS 103 420 §8.3. Null when the frame ends before (header cut short).
 */
export function eac3Extension(bytes: ArrayLike<number>): { joc: boolean; objects: number | null } | null {
  const r = new Bits(bytes);
  try {
    r.skip(16);
    const strmtyp = r.read(2);
    r.skip(3 + 11);
    const fscod = r.read(2);
    const nb = fscod === 3 ? (r.skip(2), 6) : [1, 2, 3, 6][r.read(2)];
    const acmod = r.read(3), lfe = r.read(1);
    r.skip(5);
    const progs = acmod ? 1 : 2;
    for (let i = 0; i < progs; i++) { r.skip(5); if (r.read(1)) r.skip(8); }
    if (strmtyp === 1 && r.read(1)) r.skip(16);
    if (r.read(1)) { // mixmdate
      if (acmod > 2) { r.skip(2); if (acmod & 1) r.skip(6); if (acmod & 4) r.skip(6); }
      if (lfe && r.read(1)) r.skip(5);
      if (strmtyp === 0) {
        for (let i = 0; i < progs; i++) if (r.read(1)) r.skip(6);
        if (r.read(1)) r.skip(6);
        const mixdef = r.read(2);
        if (mixdef === 1) r.skip(5); else if (mixdef === 2) r.skip(12); else if (mixdef === 3) r.skip((r.read(5) + 2) * 8);
        if (acmod < 2) for (let i = 0; i < progs; i++) if (r.read(1)) r.skip(14);
        if (r.read(1)) for (let b = 0; b < nb; b++) if (nb === 1 || r.read(1)) r.skip(5);
      }
    }
    if (r.read(1)) { // infomdate
      r.skip(5);
      if (acmod === 2) r.skip(4);
      if (acmod >= 6) r.skip(2);
      for (let i = 0; i < progs; i++) if (r.read(1)) r.skip(8);
      if (fscod !== 3) r.skip(1);
    }
    if (strmtyp === 0 && nb !== 6) r.skip(1);
    if (strmtyp === 2 && (nb === 6 || r.read(1))) r.skip(6);
    if (!r.read(1)) return { joc: false, objects: null };
    const addbsil = r.read(6);
    r.skip(7);
    const flag = !!r.read(1);
    return { joc: flag, objects: flag && addbsil >= 1 ? r.read(8) : null };
  } catch { return null; }
}

function variableBits(r: Bits, n: number) {
  let v = 0;
  for (let k = 0; k < 8; k++) { v += r.read(n); if (!r.read(1)) return v; v = (v + 1) * 2 ** n; }
  throw new RangeError('variable_bits');
}

/**
 * EMDF payload ids in a frame (TS 102 366 Annex H, Einschätzung, see header): every bit position
 * with the sync word 5838h whose container parses to the end marker. Empty when none is found.
 */
export function emdfPayloadIds(bytes: ArrayLike<number>): number[] {
  const total = bytes.length * 8;
  for (let p = 0; p + 40 <= total; p++) {
    const b = p >> 3, o = p & 7;
    // quick test of the first byte of the sync word
    const first = (((bytes[b] << 8) | (bytes[b + 1] ?? 0)) >> (8 - o)) & 255;
    if (first !== 0x58) continue;
    const r = new Bits(bytes);
    r.p = p;
    try {
      if (r.read(16) !== 0x5838) continue;
      const len = r.read(16), end = r.p + len * 8;
      if (end > total || len < 1) continue;
      if (r.read(2) !== 0) continue; // emdf_version 0
      if (r.read(3) === 7) variableBits(r, 3);
      const ids: number[] = [];
      for (let k = 0; k < 16 && r.p < end; k++) {
        let id = r.read(5);
        if (id === 0) return ids;
        if (id === 31) id += variableBits(r, 5);
        // emdf_payload_config
        const smploffste = r.read(1);
        if (smploffste) r.skip(12);
        if (r.read(1)) variableBits(r, 11);
        if (r.read(1)) variableBits(r, 2);
        if (r.read(1)) r.skip(8);
        if (!r.read(1)) { // discard_unknown_payload = 0
          let aligned = 0;
          if (!smploffste) { aligned = r.read(1); if (aligned) r.skip(2); }
          if (smploffste || aligned) r.skip(7);
        }
        const size = variableBits(r, 8);
        r.skip(size * 8);
        if (r.p > end) break;
        ids.push(id);
      }
    } catch { /* not a container here */ }
  }
  return [];
}

/** AC-3 or E-AC-3 syncframe header (bytes from the syncword on), null if it is neither. */
export function parseDolbyBsi(bytes: ArrayLike<number>): DolbyBsi | null {
  if (bytes.length < 8 || bytes[0] !== 0x0b || bytes[1] !== 0x77) return null;
  const bsid = (bytes[5] >> 3) & 31;
  const r = new Bits(bytes);
  r.read(16);
  if (bsid <= 8) {
    r.read(16);
    const fscod = r.read(2), frmsizecod = r.read(6);
    r.read(5);
    const bsmod = r.read(3), acmod = r.read(3);
    if ((acmod & 1) && acmod !== 1) r.read(2);
    if (acmod & 4) r.read(2);
    if (acmod === 2) r.read(2);
    const lfe = !!r.read(1), dn = r.read(5);
    return {
      codec: 'AC-3', bsid, sampleRate: FS[fscod] ?? null, kbps: AC3_KBPS[frmsizecod >> 1] ?? null,
      acmod, mode: ACMOD[acmod] + (lfe ? '.1' : ''), lfe, channels: ACMOD_CH[acmod] + (lfe ? 1 : 0),
      dialnorm: -(dn || 31), bsmod, strmtyp: null, substream: null,
    };
  }
  if (bsid < 11 || bsid > 16) return null;
  const strmtyp = r.read(2), substream = r.read(3), frmsiz = r.read(11), fscod = r.read(2);
  let fs: number | null, blocks: number;
  if (fscod === 3) { const f2 = r.read(2); fs = [24000, 22050, 16000][f2] ?? null; blocks = 6; }
  else { fs = FS[fscod]; blocks = [1, 2, 3, 6][r.read(2)]; }
  const acmod = r.read(3), lfe = !!r.read(1);
  r.read(5);
  const dn = r.read(5);
  const bytesPerFrame = (frmsiz + 1) * 2;
  return {
    codec: 'E-AC-3', bsid, sampleRate: fs, kbps: fs ? Math.round((bytesPerFrame * 8 * fs) / (blocks * 256) / 1000) : null,
    acmod, mode: ACMOD[acmod] + (lfe ? '.1' : ''), lfe, channels: ACMOD_CH[acmod] + (lfe ? 1 : 0),
    dialnorm: -(dn || 31), bsmod: null, strmtyp, substream,
    ...(eac3Extension(bytes) ?? {}),
  };
}

export interface S337Burst {
  /** pair index: 0 = channels 1/2 */
  pair: number;
  bits: 16 | 20 | 24;
  dataType: number; name: string; stream: number; error: boolean;
  lengthBits: number;
  /** sample frames between the last two bursts (null after the first) */
  period: number | null;
  /** frame index (stream samples) of the last burst */
  at: number;
  bsi: DolbyBsi | null;
  /** Dolby E frame header (type 28) */
  dolbyE: DolbyEHeader | null;
  /** S-ADM document found in the payload (ST 2116, heuristic) */
  sadm: SadmSummary | null;
}

/** Codec name for the display: "E-AC-3 + JOC" for Dolby Atmos in E-AC-3 (#234). */
export function burstName(b: S337Burst): string {
  if (b.bsi?.codec === 'E-AC-3' && (b.bsi.joc || b.bsi.emdf?.includes(14))) return 'E-AC-3 + JOC';
  return b.name;
}

/** Payload words to collect after Pd: the header of AC-3/E-AC-3 and Dolby E. */
const HEAD_WORDS = 128;
/** Whole frames (EMDF search, S-ADM) are read at most every half second per pair. */
const FULL_EVERY = 24000;
const MAX_WORDS = 8192;

interface Pending { at: number; pre: (typeof PRE)[number]; words: number[]; need: number; full: boolean }

/** MSB-first bytes of words that are `bits` wide. */
export function wordBytes(words: number[], bits: number): Uint8Array {
  if (bits === 16) { const out = new Uint8Array(words.length * 2); words.forEach((w, i) => { out[2 * i] = (w >> 8) & 255; out[2 * i + 1] = w & 255; }); return out; }
  const out = new Uint8Array(Math.ceil((words.length * bits) / 8));
  let pos = 0;
  for (const w of words) for (let k = bits - 1; k >= 0; k--, pos++) if ((w >> k) & 1) out[pos >> 3] |= 0x80 >> (pos & 7);
  return out;
}

const gunzipOnce = async (b: Uint8Array): Promise<Uint8Array> => {
  const ds = new DecompressionStream('gzip');
  const out = new Response(new Blob([b as BlobPart]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
};

/** The burst is padded to whole words, so up to 3 bytes may follow the gzip member; some
 *  runtimes (Node 24) reject such trailing bytes. Retry with the padding cut off. */
const gunzip = async (b: Uint8Array): Promise<Uint8Array> => {
  let err: unknown;
  for (let cut = 0; cut <= 3 && b.length - cut > 18; cut++) {
    try { return await gunzipOnce(cut ? b.subarray(0, b.length - cut) : b); } catch (e) { err ??= e; }
  }
  throw err;
};

/** Data types that are sound (not searched for S-ADM): null, AC-3, pause, MPEG 4–9, E-AC-3, Dolby E. */
const AUDIO_TYPES = new Set([0, 1, 3, 4, 5, 6, 7, 8, 9, 16, 28]);

/** Finds ST 337 bursts in every channel pair of a planar stream. */
export class S337Detector {
  private frame = 0;
  private bursts = new Map<number, S337Burst>();
  /** per pair: frames after Pa still to read (Pc/Pd, payload) */
  private pend = new Map<number, Pending>();
  private lastFull = new Map<number, number>();
  /** S-ADM per pair from the last decoded document (async) */
  private sadm = new Map<number, SadmSummary>();
  private sadmBusy = new Set<number>();
  /** resolves when the S-ADM decodes started so far are done (tests) */
  pendingSadm: Promise<unknown> = Promise.resolve();

  /** 24-bit two's complement word of a float sample (exact for s16/s24 sources). */
  static word(x: number) { return Math.round(x * 8388608) & 0xffffff; }

  push(chs: ArrayLike<number>[], n: number) {
    const pairs = chs.length >> 1;
    for (let p = 0; p < pairs; p++) {
      const A = chs[p * 2], B = chs[p * 2 + 1];
      for (let i = 0; i < n; i++) {
        const a = S337Detector.word(A[i]), b = S337Detector.word(B[i]);
        const pd = this.pend.get(p);
        if (pd) {
          pd.words.push(a >> pd.pre.shift, b >> pd.pre.shift);
          if (pd.words.length === 2) this.plan(p, pd);
          if (pd.words.length >= 2 + pd.need) { this.finish(p, pd); this.pend.delete(p); }
          continue;
        }
        if (!a) continue;
        for (const pre of PRE) {
          if ((a >> pre.shift) === pre.pa && (b >> pre.shift) === pre.pb && (pre.shift === 0 || !(a & ((1 << pre.shift) - 1)))) {
            this.pend.set(p, { at: this.frame + i, pre, words: [], need: HEAD_WORDS, full: false });
            break;
          }
        }
      }
    }
    this.frame += n;
  }

  /** After Pc/Pd: how many payload words to read. */
  private plan(p: number, pd: Pending) {
    const dataType = (pd.words[0] >> (pd.pre.bits - 16)) & 31;
    const total = Math.min(MAX_WORDS, Math.ceil(pd.words[1] / pd.pre.bits));
    const due = pd.at - (this.lastFull.get(p) ?? -Infinity) >= FULL_EVERY;
    // whole frame: E-AC-3 for the EMDF search, other data (not sound) for S-ADM
    const wantFull = due && total > 0 && (dataType === 16 || !AUDIO_TYPES.has(dataType));
    if (wantFull) { pd.full = true; this.lastFull.set(p, pd.at); }
    pd.need = wantFull ? total : Math.min(total || HEAD_WORDS, HEAD_WORDS);
  }

  private finish(p: number, pd: Pending) {
    // Pc is left-justified (16 bit + extension bits below), Pd right-justified (ffmpeg libavformat/s337m.c)
    const pc = pd.words[0] >> (pd.pre.bits - 16), len = pd.words[1];
    const dataType = pc & 31, old = this.bursts.get(p);
    const payload = pd.words.slice(2);
    let bsi: DolbyBsi | null = null, dolbyE: DolbyEHeader | null = null;
    if (dataType === 1 || dataType === 16) {
      const bytes = wordBytes(payload, pd.pre.bits);
      bsi = parseDolbyBsi(bytes);
      if (bsi && pd.full && dataType === 16) bsi.emdf = emdfPayloadIds(bytes);
      else if (bsi && old?.bsi?.emdf) bsi.emdf = old.bsi.emdf;
    } else if (dataType === 28) dolbyE = parseDolbyE(payload.slice(0, Math.floor(len / pd.pre.bits)), pd.pre.bits);
    else if (pd.full && !this.sadmBusy.has(p) && typeof DecompressionStream !== 'undefined') {
      this.sadmBusy.add(p);
      this.pendingSadm = decodeSadm(wordBytes(payload, pd.pre.bits), gunzip)
        .then((s) => { if (s) { this.sadm.set(p, s); const b = this.bursts.get(p); if (b) b.sadm = s; } }, () => {})
        .finally(() => this.sadmBusy.delete(p));
    }
    const same = old?.dataType === dataType;
    this.bursts.set(p, {
      pair: p, bits: pd.pre.bits, dataType, name: S337_TYPES[dataType] ?? `type ${dataType}`, stream: (pc >> 13) & 7, error: !!(pc & 0x80),
      lengthBits: len, period: old ? pd.at - old.at : null, at: pd.at, bsi: bsi ?? (same ? old.bsi : null),
      dolbyE: dolbyE && (pc & 0x80) ? { ...dolbyE, dialnorm: null } : dolbyE, sadm: this.sadm.get(p) ?? null,
    });
  }

  /** Bursts seen within the last `maxAge` sample frames (default 1 s at 48 kHz). */
  result(maxAge = 48000): S337Burst[] {
    return [...this.bursts.values()].filter((b) => this.frame - b.at <= maxAge).sort((a, b) => a.pair - b.pair);
  }
}
