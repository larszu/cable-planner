// Machine-readable second counter of the A/V test signal (#236). Plain JS, shared by the test
// pattern (src/patterns.ts), the tone generator (src/audio/dsp/signals.ts), the ST 2110 generator
// (server/st2110/generator.mjs) and the readers (frame worker, src/audio/dsp/avsync.ts).
//
// Every whole second S of the shared clock the picture flashes white and the sound beeps (1 kHz,
// 80 ms). The counter value is S mod 65536 (S = Unix seconds) with a 4-bit check:
//   code word (20 bits, MSB first) = value (16) | ((n3 + n2 + n1 + n0) mod 16) XOR 0xA (4),
//   n3…n0 = the nibbles of the value.
// Picture: after the flash, for the rest of the second, a row of 22 cells near the bottom
// (y 84 … 92 % of the height, x 5 … 95 % of the width): cell 0 white, 20 code cells (white = 1),
// cell 21 black – the two guide cells give the threshold, so the row survives level changes,
// scaling to 320 px width and 4:2:0 coding (cells are 13 px wide at 320 px).
// Sound: after the beep, from 150 ms to 550 ms, one 20 ms slot per bit: 3 kHz for 0, 4.5 kHz for
// 1, −14 dB re the beep, 2 ms raised-cosine edges. Far enough from 1 kHz that the beep detector
// (band-pass 1 kHz, Q 2) sees it 25 dB down, and inside the band of every speech codec.
// Pairing by the counter value makes offsets beyond ±0.5 s unambiguous and lets several paths of
// one service be compared on one time axis (the sender's second is in every path).
// Own design – no standard; documented in docs/research/audio.md (i).

export const AV_CODE_BITS = 20;
export const AV_CELLS = AV_CODE_BITS + 2;
export const AV_FLASH_S = 0.08;
export const AV_FSK = { start: 0.15, slot: 0.02, f0: 3000, f1: 4500, amp: 0.2, ramp: 0.002 };

const check = (v) => ((((v >> 12) & 15) + ((v >> 8) & 15) + ((v >> 4) & 15) + (v & 15)) & 15) ^ 0xa;

/** 20 code bits (MSB first) for a counter value (taken mod 65536). */
export function avCodeBits(value) {
  const v = ((value % 65536) + 65536) % 65536;
  const word = (v << 4) | check(v);
  const bits = [];
  for (let i = AV_CODE_BITS - 1; i >= 0; i--) bits.push((word >> i) & 1);
  return bits;
}

/** Counter value from 20 bits, or null when the check fails. */
export function avCodeValue(bits) {
  if (!bits || bits.length !== AV_CODE_BITS) return null;
  let word = 0;
  for (const b of bits) word = (word << 1) | (b ? 1 : 0);
  const v = word >> 4;
  return (word & 15) === check(v) ? v : null;
}

/** Counter value of the second that contains `ms` (Unix ms). */
export const avSecond = (ms) => Math.floor(ms / 1000) % 65536;

/** Cell rectangles of the picture row: [{ x, y, w, h, on }] for `value` (cell 0 on, cell 21 off). */
export function avCodeCells(w, h, value) {
  const bits = [1, ...avCodeBits(value), 0];
  const x0 = w * 0.05, cw = (w * 0.9) / AV_CELLS, y0 = Math.round(h * 0.84), y1 = Math.round(h * 0.92);
  return bits.map((on, i) => ({ x: Math.round(x0 + i * cw), y: y0, w: Math.round(x0 + (i + 1) * cw) - Math.round(x0 + i * cw), h: y1 - y0, on }));
}

/**
 * Read the counter from a picture: RGBA or (A, Y′, Cb, Cr) samples, value at index i·4+1 is read
 * (green or Y′); `px` may be a function index → value (packed pictures). Null without a valid code.
 */
export function readAvCode(px, w, h, max = 255) {
  const at = typeof px === 'function' ? px : (i) => px[i];
  if (w < AV_CELLS * 4 || h < 24) return null;
  const x0 = w * 0.05, cw = (w * 0.9) / AV_CELLS, cy = Math.round(h * 0.88);
  const cell = (i) => {
    const cx = Math.floor(x0 + (i + 0.5) * cw);
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += at(((cy + dy) * w + cx + dx) * 4 + 1);
    return s / 9;
  };
  const white = cell(0), black = cell(AV_CELLS - 1);
  if (!(white - black > max * 0.3)) return null;
  const thr = (white + black) / 2, bits = [];
  for (let i = 1; i <= AV_CODE_BITS; i++) bits.push(cell(i) > thr ? 1 : 0);
  return avCodeValue(bits);
}

/**
 * Sound of the A/V signal at sample k of second `value` (k = 0 at the flash instant), amplitude
 * 1 = full scale of the beep: beep, then the FSK code of the counter.
 */
export function avTone(value, k, fs, bits = avCodeBits(value)) {
  const t = k / fs;
  if (t < AV_FLASH_S) return Math.sin((2 * Math.PI * 1000 * k) / fs);
  const u = t - AV_FSK.start;
  if (u < 0) return 0;
  const slot = Math.floor(u / AV_FSK.slot);
  if (slot >= AV_CODE_BITS) return 0;
  const p = u - slot * AV_FSK.slot, r = AV_FSK.ramp;
  const env = p < r ? 0.5 - 0.5 * Math.cos((Math.PI * p) / r) : p > AV_FSK.slot - r ? 0.5 - 0.5 * Math.cos((Math.PI * (AV_FSK.slot - p)) / r) : 1;
  return AV_FSK.amp * env * Math.sin((2 * Math.PI * (bits[slot] ? AV_FSK.f1 : AV_FSK.f0) * k) / fs);
}

function goertzel(x, from, n, f, fs) {
  const w = (2 * Math.PI * f) / fs, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) { const s = (x[from + i] ?? 0) + c * s1 - s2; s2 = s1; s1 = s; }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
}

/**
 * Read the counter from the sound: `x` mono samples, `onset` = index of the beep onset in x.
 * The slots are read in their middle 14 ms. Null when a slot holds neither tone or the check fails.
 */
export function readAvTone(x, onset, fs) {
  const bits = [];
  const n = Math.round(0.014 * fs);
  let floor = Infinity, top = 0;
  const pw = [];
  for (let s = 0; s < AV_CODE_BITS; s++) {
    const from = Math.round(onset + (AV_FSK.start + s * AV_FSK.slot + 0.003) * fs);
    if (from + n > x.length) return null;
    const p0 = goertzel(x, from, n, AV_FSK.f0, fs), p1 = goertzel(x, from, n, AV_FSK.f1, fs);
    pw.push([p0, p1]);
    floor = Math.min(floor, Math.min(p0, p1)); top = Math.max(top, Math.max(p0, p1));
  }
  // every slot must carry one clearly stronger tone
  for (const [p0, p1] of pw) {
    const hi = Math.max(p0, p1), lo = Math.min(p0, p1);
    if (hi < top * 0.05 || hi < lo * 4) return null;
    bits.push(p1 > p0 ? 1 : 0);
  }
  return top > 0 ? avCodeValue(bits) : null;
}

/** Nearest Unix second to `nearMs` whose counter value is `value` (undoes the mod 65536). */
export function avUnwrap(value, nearMs) {
  const near = Math.floor(nearMs / 1000), base = near - (((near % 65536) + 65536) % 65536) + value;
  let best = base;
  for (const c of [base - 65536, base + 65536]) if (Math.abs(c - near) < Math.abs(best - near)) best = c;
  return best;
}
