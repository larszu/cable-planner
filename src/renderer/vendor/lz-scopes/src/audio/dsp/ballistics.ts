// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Meter ballistics (#183): VU after IEC 60268-17 and PPM after IEC 60268-10 (Type I DIN,
// Type IIa BBC/EBU). Pure functions and small state classes, no DOM. All readings are linear
// amplitudes of the sine that would show the same value (1.0 = full scale sine), so 20·log10
// gives dBFS as the other level meters of the panel.
//
// The norm texts are not freely available (docs/research/audio.md); implemented are the
// figures the standards are quoted with (Einschätzung, documented in docs/details.md):
//   VU  (IEC 60268-17): average-responding (full-wave rectified, sine-calibrated), a 1 kHz tone
//       reaches 99 % of its final reading after 300 ms, overshoot 1 … 1.5 %. Second order,
//       damping chosen for 1.26 % overshoot; the natural frequency is solved so the step
//       response is exactly 0.99 at 300 ms.
//   PPM (IEC 60268-10): quasi-peak. Integration time 10 ms = a 10 ms tone burst (5 kHz) reads
//       80 % (−2 dB) of the steady reading; return time: Type I 20 dB in 1.5 s, Type IIa 24 dB
//       in 2.8 s (linear in dB). The attack constant is solved per sample rate on exactly that
//       tone burst.

export type Ballistic = 'peak' | 'vu' | 'ppm1' | 'ppm2a';
export const BALLISTICS: Ballistic[] = ['peak', 'vu', 'ppm1', 'ppm2a'];

/** PPM types: return time = `dropDb` in `fall` seconds. */
export const PPM_TYPES: Record<'ppm1' | 'ppm2a', { dropDb: number; fall: number }> = {
  ppm1: { dropDb: 20, fall: 1.5 },
  ppm2a: { dropDb: 24, fall: 2.8 },
};
export const VU_T99 = 0.3;
export const VU_ZETA = 0.812;
/** Share of the steady reading that a 10 ms tone burst reaches on a PPM (−2 dB). */
export const PPM_BURST = 0.8;
export const PPM_BURST_MS = 10;

export function ballisticDb(v: number): number { return v > 1e-9 ? 20 * Math.log10(v) : -Infinity; }

// ---------------------------------------------------------------- VU

/** Step response of H(s) = ωn²/(s² + 2ζωn s + ωn²), ζ < 1. */
export function secondOrderStep(wn: number, zeta: number, t: number): number {
  const wd = wn * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * wn * t) * (Math.cos(wd * t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * t));
}

/** Smallest ωn (rad/s) whose step response is 0.99 at `t99` seconds. */
export function solveVuOmega(t99 = VU_T99, zeta = VU_ZETA): number {
  let lo = 1, hi = 1;
  while (secondOrderStep(hi, zeta, t99) < 0.99 && hi < 1000) { lo = hi; hi *= 1.05; }
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (secondOrderStep(m, zeta, t99) < 0.99) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
export const VU_OMEGA = solveVuOmega();

/** VU meter of one channel: rectify, scale to the sine amplitude, second-order low pass (Tustin). */
export class VuMeter {
  private b0: number; private b1: number; private b2: number; private a1: number; private a2: number;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  value = 0;
  constructor(fs: number) {
    const w = VU_OMEGA, z = VU_ZETA, k = 2 * fs;
    const a0 = k * k + 2 * z * w * k + w * w;
    this.b0 = (w * w) / a0; this.b1 = (2 * w * w) / a0; this.b2 = (w * w) / a0;
    this.a1 = (2 * w * w - 2 * k * k) / a0; this.a2 = (k * k - 2 * z * w * k + w * w) / a0;
  }
  process(x: ArrayLike<number>, off = 0, n = x.length - off) {
    let { x1, x2, y1, y2 } = this;
    for (let i = off; i < off + n; i++) {
      const u = Math.abs(x[i]) * (Math.PI / 2);
      const y = this.b0 * u + this.b1 * x1 + this.b2 * x2 - this.a1 * y1 - this.a2 * y2;
      x2 = x1; x1 = u; y2 = y1; y1 = y;
    }
    this.x1 = x1; this.x2 = x2; this.y1 = y1; this.y2 = y2;
    this.value = Math.max(0, y1);
  }
  reset() { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.value = 0; }
}

// ---------------------------------------------------------------- PPM

function runPpm(k: number, x: ArrayLike<number>): number {
  let y = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > y) y += k * (a - y); }
  return y;
}
const ppmCache = new Map<number, { k: number; gain: number }>();
/** Attack constant and gain for a sample rate, solved on the 10 ms tone burst. */
export function ppmCalibration(fs: number) {
  const hit = ppmCache.get(fs);
  if (hit) return hit;
  const tone = (ms: number) => Float32Array.from({ length: Math.round((fs * ms) / 1000) }, (_, i) => Math.sin((2 * Math.PI * 5000 * i) / fs));
  const steady = tone(150), burst = tone(PPM_BURST_MS);
  const ratio = (k: number) => runPpm(k, burst) / runPpm(k, steady);
  let lo = 1e-4, hi = 1; // the ratio rises with k
  for (let i = 0; i < 50; i++) { const m = Math.sqrt(lo * hi); if (ratio(m) < PPM_BURST) lo = m; else hi = m; }
  const k = Math.sqrt(lo * hi);
  const res = { k, gain: 1 / runPpm(k, steady) };
  ppmCache.set(fs, res);
  return res;
}

export class PpmMeter {
  private k: number; private gain: number; private fall: number;
  private y = 0;
  value = 0;
  constructor(fs: number, type: 'ppm1' | 'ppm2a') {
    const c = ppmCalibration(fs), p = PPM_TYPES[type];
    this.k = c.k; this.gain = c.gain;
    this.fall = Math.pow(10, -p.dropDb / (20 * p.fall * fs));
  }
  process(x: ArrayLike<number>, off = 0, n = x.length - off) {
    let y = this.y;
    for (let i = off; i < off + n; i++) {
      const a = Math.abs(x[i]);
      if (a > y) y += this.k * (a - y); else y *= this.fall;
    }
    if (y < 1e-9) y = 0;
    this.y = y; this.value = y * this.gain;
  }
  reset() { this.y = 0; this.value = 0; }
}

export type BallisticMeter = VuMeter | PpmMeter;
export function makeBallistic(kind: Exclude<Ballistic, 'peak'>, fs: number): BallisticMeter {
  return kind === 'vu' ? new VuMeter(fs) : new PpmMeter(fs, kind);
}

/** One ballistic meter per channel; fed with the same planar blocks as the other meters. */
export class BallisticBank {
  readonly meters: BallisticMeter[];
  constructor(readonly kind: Exclude<Ballistic, 'peak'>, fs: number, channels: number) {
    this.meters = Array.from({ length: channels }, () => makeBallistic(kind, fs));
  }
  process(chs: ArrayLike<number>[], n: number) { for (let c = 0; c < this.meters.length; c++) this.meters[c].process(chs[c], 0, n); }
  value(c: number) { return this.meters[Math.min(c, this.meters.length - 1)].value; }
}

// ---------------------------------------------------------------- test signals

/** Sine of `ms` milliseconds, followed by `tailMs` of silence. */
export function toneBurst(fs: number, freq: number, ms: number, tailMs = 0, amp = 1): Float32Array {
  const n = Math.round((fs * ms) / 1000), t = Math.round((fs * tailMs) / 1000);
  return Float32Array.from({ length: n + t }, (_, i) => (i < n ? amp * Math.sin((2 * Math.PI * freq * i) / fs) : 0));
}

/** Reading after every sample of `x` (for tests). */
export function readings(kind: Exclude<Ballistic, 'peak'>, fs: number, x: Float32Array): Float64Array {
  const m = makeBallistic(kind, fs), out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) { m.process(x, i, 1); out[i] = m.value; }
  return out;
}
