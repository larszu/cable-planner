// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Dolby E frame header (#234): program configuration, frame rate and channel count, read from
// the first words of an ST 337 burst of data type 28.
//
// Layout (own code; the bit positions follow ffmpeg libavcodec/dolby_e_parse.c, LGPL – opened
// 01.12.2026 – the Dolby E specification itself is not public):
//   word 0       sync: 16-bit 078Eh, 20-bit 0788Eh, 24-bit 07888Eh; the lowest bit = key present
//   word 1       key (only with the key bit): every following metadata word is XORed with it
//   metadata     4 bits ·, metadata_size 10 (words), program_config 6, frame_rate_code 4,
//                original_frame_rate_code 4, 88 bits ·, channel sizes 10 × channels, …
// The program configurations 0–23 and their program and channel counts are the ones Dolby
// documents publicly (and ffmpeg tabulates): 0 = 5.1+2 … 23 = 7.1 screen.

export interface DolbyEHeader {
  bits: 16 | 20 | 24;
  keyed: boolean;
  /** program_config 0–23 */
  config: number;
  /** e.g. "5.1+2" */
  programs: string;
  nbPrograms: number;
  channels: number;
  /** frames per second of the Dolby E frame and of the original (null for a reserved code) */
  fps: number | null;
  fpsOrig: number | null;
  /** metadata segment length in words */
  metaWords: number;
  /** Signed dB per programme in stream order. Null for absent or incomplete metadata. */
  dialnorm: number[] | null;
}

/** Dolby E program configurations 0–23. */
export const DOLBY_E_CONFIGS = [
  '5.1+2', '5.1+1+1', '4+4', '4+2+2', '4+2+1+1', '4+1+1+1+1', '2+2+2+2', '2+2+2+1+1', '2+2+1+1+1+1', '2+1+1+1+1+1+1', '1+1+1+1+1+1+1+1',
  '5.1', '4+2', '4+1+1', '2+2+2', '2+2+1+1', '2+1+1+1+1', '1+1+1+1+1+1', '4', '2+2', '2+1+1', '1+1+1+1', '7.1', '7.1 screen',
];
const NB_CHANNELS = [8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 6, 6, 6, 6, 6, 6, 6, 4, 4, 4, 4, 8, 8];
/** frame_rate_code 1–8 */
export const DOLBY_E_FPS: (number | null)[] = [null, 23.976, 24, 25, 29.97, 30, 50, 59.94, 60];

const SYNC: Record<number, number> = { 16: 0x078e, 20: 0x0788e, 24: 0x07888e };

/**
 * Header of a Dolby E frame from the burst payload words (each `bits` wide, in the order of the
 * pair: A0 B0 A1 B1 …). Null if the sync word does not match or the words are too few.
 */
export function parseDolbyE(words: ArrayLike<number>, bits: 16 | 20 | 24): DolbyEHeader | null {
  if (words.length < 3) return null;
  const mask = (1 << bits) - 1;
  const w0 = words[0] & mask;
  if ((w0 & ~1) !== SYNC[bits]) return null;
  const keyed = !!(w0 & 1);
  const key = keyed ? words[1] & mask : 0;
  const start = keyed ? 2 : 1;
  let pos = 0;
  const avail = (words.length - start) * bits;
  const read = (n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++, pos++) {
      if (pos >= avail) throw new RangeError('short');
      const w = ((words[start + Math.floor(pos / bits)] & mask) ^ key) >>> 0;
      v = v * 2 + ((w >> (bits - 1 - (pos % bits))) & 1);
    }
    return v;
  };
  try {
    read(4);
    const metaWords = read(10);
    if (!metaWords) return null;
    const config = read(6);
    if (config >= DOLBY_E_CONFIGS.length) return null;
    const fr = read(4), fro = read(4);
    const fps = DOLBY_E_FPS[fr] ?? null;
    if (!fps) return null;
    const programs = DOLBY_E_CONFIGS[config];
    const channels = NB_CHANNELS[config], nbPrograms = programs.split('+').length;
    // Dolby E metadata layout corroborated by MediaInfoLib File_DolbyE.cpp,
    // metadata_segment and ac3_metadata_subsegment (see docs/research/ton-sendeniveau.md).
    // Only inspect complete fields inside both the captured prefix and the declared segment.
    const limit = Math.min(metaWords * bits, avail);
    pos = 116 + 10 * channels + 16 + 10 * nbPrograms + 25 * channels;
    let dialnorm: number[] | null = null;
    while (pos + 16 <= limit) {
      const id = read(4);
      if (id === 0) break;
      const length = read(12), end = pos + length;
      if (end > limit) break;
      if (id === 1 || id === 2) {
        // Both XBSI and timecode layouts use fixed 120-bit records followed by
        // a separate variable-length additional-information list, one flag per programme.
        if (length < 121 * nbPrograms) break;
        const values: number[] = [];
        for (let i = 0; i < nbPrograms; i++) {
          pos += 18;
          values.push(-(read(5) || 31));
          pos += 97;
        }
        let count = 0;
        for (; count < nbPrograms && pos < end; count++) {
          if (!read(1)) continue;
          if (pos + 6 > end) break;
          const bytes = 1 + read(6);
          pos += 8 * bytes;
        }
        if (count === nbPrograms && pos <= end) dialnorm = values;
        break;
      }
      pos = end;
    }
    return { bits, keyed, config, programs, nbPrograms, channels, fps, fpsOrig: DOLBY_E_FPS[fro] ?? null, metaWords, dialnorm };
  } catch { return null; }
}

/**
 * Programs of a configuration with their decoded channel ranges (ffmpeg's dolby_e decoder puts
 * the channels out in coded order: program 1 first). "5.1+2" → [{ name: '5.1', from: 0, count: 6 }, { name: '2', from: 6, count: 2 }].
 */
export function dolbyEPrograms(config: number): { name: string; from: number; count: number }[] {
  const out: { name: string; from: number; count: number }[] = [];
  let from = 0;
  const p = DOLBY_E_CONFIGS[config];
  if (!p) return out;
  if (p === '7.1 screen') return [{ name: p, from: 0, count: 8 }];
  for (const name of p.split('+')) {
    const count = name === '5.1' ? 6 : name === '7.1' ? 8 : Number(name);
    out.push({ name, from, count });
    from += count;
  }
  return out;
}

/** Test helper and encoder of a header (no audio): the words of a frame start, optionally keyed. */
export function buildDolbyEHeader({ bits = 20 as 16 | 20 | 24, config = 0, frCode = 3, key = 0 } = {}): number[] {
  const mask = (1 << bits) - 1;
  const fields: [number, number][] = [[0, 4], [40, 10], [config, 6], [frCode, 4], [frCode, 4], [0, 88]];
  const bitsOut: number[] = [];
  for (const [v, n] of fields) for (let i = n - 1; i >= 0; i--) bitsOut.push(Math.floor(v / 2 ** i) % 2);
  for (let i = 0; i < NB_CHANNELS[config] * 10 + 16; i++) bitsOut.push(0);
  while (bitsOut.length % bits) bitsOut.push(0);
  const meta: number[] = [];
  for (let i = 0; i < bitsOut.length; i += bits) { let w = 0; for (let k = 0; k < bits; k++) w = w * 2 + bitsOut[i + k]; meta.push((w ^ key) & mask); }
  return key ? [SYNC[bits] | 1, key & mask, ...meta] : [SYNC[bits], ...meta];
}
