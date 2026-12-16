// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Teletext from raw SD VBI lines (#235): OP-42 carries subtitles as WST teletext in the vertical
// blanking lines of 625-line SD (Free TV Australia OP-42; on SDI the lines keep the analogue
// waveform as luma samples). The DeckLink/AJA helper sends the luma of the VBI lines (8 bit,
// 13.5 MHz, 720 samples, ITU-R BT.601); this slicer turns a line into the 42 teletext bytes the
// existing decoder (src/teletext.ts) reads.
//
// Waveform after EN 300 706 §6 (System B, values as quoted in the zvbi and ffmpeg teletext
// slicers, read 01.12.2026; the ETSI text itself was not at hand): bit rate 444 × line frequency
// = 6.9375 Mbit/s → 13.5 MHz / 6.9375 MHz = 1.9459 samples per bit; NRZ, LSB first; clock run-in
// 1010…(2 × 55h), framing code 27h, then 42 bytes. The run-in starts about 12 µs after the line
// sync (~ sample 0–40 of the active line on SDI). Own code. NOT TESTED WITH A REAL SIGNAL (#116).

export const SAMPLES_PER_BIT = 13.5 / 6.9375;
/** VBI lines that may carry teletext in 625-line SD (EN 300 706: 6–22 and 318–335). */
export const TELETEXT_LINES = (line: number) => (line >= 6 && line <= 22) || (line >= 318 && line <= 335);

export interface SliceResult { bytes: number[]; start: number; threshold: number; amplitude: number }

/**
 * Slice one VBI line. Returns the 42 bytes after the framing code (transmission bit order, as
 * OP-47 carries them), or null when the line holds no teletext (too little swing, run-in or
 * framing code not found).
 */
export function sliceTeletext(y: ArrayLike<number>, spb = SAMPLES_PER_BIT): SliceResult | null {
  const n = y.length;
  if (n < 42 * 8 * spb) return null;
  let lo = 255, hi = 0;
  for (let i = 0; i < n; i++) { const v = y[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  if (hi - lo < 40) return null; // a black or flat line
  const thr = (lo + hi) / 2;
  const at = (x: number) => {
    const i = Math.floor(x), f = x - i;
    const a = y[Math.min(n - 1, i)], b = y[Math.min(n - 1, i + 1)];
    return a + (b - a) * f > thr ? 1 : 0;
  };
  const byteAt = (s: number, k: number) => {
    let v = 0;
    for (let b = 0; b < 8; b++) v |= at(s + ((k * 8 + b) + 0.5) * spb) << b;
    return v;
  };
  // search the run-in + framing code in quarter-sample steps over the first 120 samples
  // the last bits may fall past the 720 active samples (12 µs run-in start vs. 9.8 µs active line
  // start in BT.601): they read as the last sample, the text keeps a parity error there
  const last = Math.min(120, n - 3 * 8 * spb);
  for (let s = 0; s <= last; s += 0.25) {
    if (byteAt(s, 0) !== 0x55 || byteAt(s, 1) !== 0x55 || byteAt(s, 2) !== 0x27) continue;
    // centre the phase: slide while the run-in still reads correctly
    let a = s; while (a - 0.25 >= 0 && byteAt(a - 0.25, 0) === 0x55 && byteAt(a - 0.25, 1) === 0x55 && byteAt(a - 0.25, 2) === 0x27) a -= 0.25;
    let b = s; while (b + 0.25 <= last && byteAt(b + 0.25, 0) === 0x55 && byteAt(b + 0.25, 1) === 0x55 && byteAt(b + 0.25, 2) === 0x27) b += 0.25;
    const c = (a + b) / 2;
    return { bytes: Array.from({ length: 42 }, (_, k) => byteAt(c, k + 3)), start: c, threshold: thr, amplitude: hi - lo };
  }
  return null;
}

/** Decode a base64 string to bytes (the bridge sends the VBI samples as base64). */
export function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
