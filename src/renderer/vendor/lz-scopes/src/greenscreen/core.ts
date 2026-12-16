// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Green screen analysis (#283): numbers for the panel "Green Screen". Principle only (a screen
// should be lit evenly, its colour should be consistent, the subject should not carry its
// colour, the matte should be clean); everything here is our own implementation.
//
// Chroma plane: n = (Cb, Cr) / 0.5 – the vectorscope scale of the other scopes (a pure primary
// reaches ≈ 1.2). The keyer works on the distance of a pixel's n to the key colour n0; the GPU
// shader (renderer.ts, picture modes 10–13) uses exactly the same formulas, `matte` mirrors it.

import { LUMA, type Colorspace } from '../color';
import type { Decode } from '../ycbcr';

export type KeyKind = 'green' | 'blue';

export interface GsParams {
  kind: KeyKind;
  /** chroma distance (in n units) up to which a pixel is fully keyed out */
  tol: number;
  /** width of the transition to the foreground (n units) */
  soft: number;
  /** spill: how far the key channel may exceed the other two before it counts (signal 0…1) */
  spill: number;
}
export const DEFAULT_GS: GsParams = { kind: 'green', tol: 0.3, soft: 0.25, spill: 0.06 };

/** Clamp stored or imported settings. */
export function sanitizeGs(g: Partial<GsParams> | undefined): GsParams {
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  return {
    kind: g?.kind === 'blue' ? 'blue' : 'green',
    tol: num(g?.tol, 0.05, 1, DEFAULT_GS.tol), soft: num(g?.soft, 0.02, 1, DEFAULT_GS.soft), spill: num(g?.spill, 0.01, 0.5, DEFAULT_GS.spill),
  };
}

/** Chroma n = (Cb, Cr)/0.5 of an R′G′B′ triple and its Y′. */
export function chromaOf(rgb: readonly number[], cs: Colorspace): { y: number; cb: number; cr: number } {
  const { kr, kb } = LUMA[cs], y = kr * rgb[0] + (1 - kr - kb) * rgb[1] + kb * rgb[2];
  return { y, cb: (rgb[2] - y) / (1 - kb), cr: (rgb[0] - y) / (1 - kr) };
}

/** Where a pure green / blue sits in the chroma plane (the direction the search looks in). */
export const nominalKey = (kind: KeyKind, cs: Colorspace) => chromaOf(kind === 'green' ? [0, 1, 0] : [0, 0, 1], cs);

export const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Foreground opacity of a pixel with chroma (cb, cr) against the key colour (0 = screen, 1 = subject). */
export function matte(cb: number, cr: number, key: { cb: number; cr: number }, tol: number, soft: number): number {
  return smoothstep(tol, tol + soft, Math.hypot(cb - key.cb, cr - key.cr));
}

/** Excess of the key channel over the two others (green: G′ − max(R′, B′)); > 0 is spill on a subject. */
export const keyExcess = (rgb: readonly number[], kind: KeyKind) => kind === 'green' ? rgb[1] - Math.max(rgb[0], rgb[2]) : rgb[2] - Math.max(rgb[0], rgb[1]);

export interface GsAnalysis {
  kind: KeyKind;
  /** analysed samples, and the share of them that belong to the screen */
  samples: number; share: number;
  /** key colour found: chroma (n units), vectorscope angle (°), saturation (|n|), Y′ */
  cb: number; cr: number; hue: number; sat: number; y: number;
  /** spread over the screen: hue (°), saturation (|n|) */
  hueSd: number; satSd: number;
  /** brightness deviation from the median, in stops: 5th and 95th percentile; the larger magnitude */
  stopsLo: number; stopsHi: number; stopsMax: number;
  /** saturation deviation from the median, % (5th / 95th percentile) */
  satLoPct: number; satHiPct: number;
  /** 0…100, from `stopsMax` (a full stop of unevenness = 0) */
  score: number;
  verdict: 'good' | 'fair' | 'poor';
  /** share of the not fully keyed picture (subject, fringes) carrying key-channel excess above `spill`, and the mean excess in % */
  spillShare: number; spillMean: number;
  /** share of non-transparent matte pixels that are half transparent (edge width) and share of screen pixels the matte leaks into */
  edgeShare: number; leakShare: number;
}

const pct = (sorted: Float32Array, p: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))] : 0;
const median = (a: Float32Array) => pct(Float32Array.from(a).sort(), 0.5);
const sd = (a: ArrayLike<number>, mean: number) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - mean) ** 2; return a.length ? Math.sqrt(s / a.length) : 0; };

/** Verdict from the brightness deviation: ≤ ¼ stop good, ≤ ½ stop fair. */
export const verdictOf = (stops: number): GsAnalysis['verdict'] => (stops <= 0.25 ? 'good' : stops <= 0.5 ? 'fair' : 'poor');

/**
 * Analyse a frame: find the screen (pixels whose chroma lies in the direction of the key colour,
 * then those near the median of those), measure its evenness, and judge the rest of the picture
 * with the keyer. `null` when less than 1 % of the picture looks like the key colour.
 */
export function analyseGs(px: ArrayLike<number>, w: number, h: number, decode: Decode, cs: Colorspace, g: GsParams, maxSamples = 60000): GsAnalysis | null {
  const step = Math.max(1, Math.round(Math.sqrt((w * h) / maxSamples)));
  const nom = nominalKey(g.kind, cs), nomAng = Math.atan2(nom.cr, nom.cb);
  const ys: number[] = [], cbs: number[] = [], crs: number[] = [], exc: number[] = [];
  const cand: number[] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const rgb = decode(px, (y * w + x) * 4), c = chromaOf(rgb, cs), i = ys.length;
      ys.push(c.y); cbs.push(c.cb); crs.push(c.cr); exc.push(keyExcess(rgb, g.kind));
      const m = Math.hypot(c.cb, c.cr);
      if (c.y > 0.03 && m > 0.12) {
        let d = Math.abs(Math.atan2(c.cr, c.cb) - nomAng); if (d > Math.PI) d = 2 * Math.PI - d;
        if (d < 0.87) cand.push(i); // ±50°
      }
    }
  }
  const n = ys.length;
  if (!n || cand.length < n * 0.01) return null;
  const cbm = median(Float32Array.from(cand, (i) => cbs[i])), crm = median(Float32Array.from(cand, (i) => crs[i]));
  // the screen: near the median of the candidates
  const scr: number[] = [];
  for (const i of cand) if (Math.hypot(cbs[i] - cbm, crs[i] - crm) < 0.35) scr.push(i);
  if (scr.length < n * 0.005) return null;
  const Ym = median(Float32Array.from(scr, (i) => ys[i]));
  const cb = median(Float32Array.from(scr, (i) => cbs[i])), cr = median(Float32Array.from(scr, (i) => crs[i]));
  const sat = Math.hypot(cb, cr);
  const stops = Float32Array.from(scr, (i) => Math.log2(Math.max(ys[i], 1e-4) / Math.max(Ym, 1e-4))).sort();
  const sats = Float32Array.from(scr, (i) => Math.hypot(cbs[i], crs[i]));
  const hues = Float32Array.from(scr, (i) => { let d = Math.atan2(crs[i], cbs[i]) - Math.atan2(cr, cb); d = Math.atan2(Math.sin(d), Math.cos(d)); return (d * 180) / Math.PI; });
  const sp = Float32Array.from(sats).sort();
  const lo = pct(stops, 0.05), hi = pct(stops, 0.95), stopsMax = Math.max(Math.abs(lo), Math.abs(hi));
  const satMed = pct(sp, 0.5) || 1e-6;
  // keyer on every sample
  const key = { cb, cr };
  let spill = 0, spillSum = 0, nonClear = 0, half = 0, leak = 0;
  const inScreen = new Set(scr);
  for (let i = 0; i < n; i++) {
    const a = matte(cbs[i], crs[i], key, g.tol, g.soft);
    if (a > 0.02) {
      nonClear++;
      if (a < 0.98) half++;
      if (exc[i] > g.spill) { spill++; spillSum += exc[i]; }
      if (inScreen.has(i) && a < 0.5) leak++;
    }
  }
  return {
    kind: g.kind, samples: n, share: scr.length / n,
    cb, cr, hue: ((Math.atan2(cr, cb) * 180) / Math.PI + 360) % 360, sat, y: Ym,
    hueSd: sd(hues, 0), satSd: sd(sats, sats.reduce((s, v) => s + v, 0) / sats.length),
    stopsLo: lo, stopsHi: hi, stopsMax,
    satLoPct: (pct(sp, 0.05) / satMed - 1) * 100, satHiPct: (pct(sp, 0.95) / satMed - 1) * 100,
    score: Math.round(100 * Math.max(0, 1 - stopsMax)), verdict: verdictOf(stopsMax),
    spillShare: nonClear ? spill / nonClear : 0, spillMean: spill ? (spillSum / spill) * 100 : 0,
    edgeShare: nonClear ? half / nonClear : 0, leakShare: scr.length ? leak / scr.length : 0,
  };
}

/** Rows of the multi-camera comparison: best to worst by score; sources without a screen last. */
export function rankCameras<T extends { a: GsAnalysis | null }>(rows: readonly T[]): T[] {
  return [...rows].sort((x, y) => (y.a ? y.a.score : -1) - (x.a ? x.a.score : -1));
}

/** What the numbers call for (keys of src/i18n, gs.advice.*). */
export function advice(a: GsAnalysis): ('uneven' | 'spill' | 'edge' | 'leak' | 'ok')[] {
  const out: ('uneven' | 'spill' | 'edge' | 'leak' | 'ok')[] = [];
  if (a.verdict !== 'good') out.push('uneven');
  if (a.spillShare > 0.04) out.push('spill');
  if (a.edgeShare > 0.35) out.push('edge');
  if (a.leakShare > 0.02) out.push('leak');
  return out.length ? out : ['ok'];
}
