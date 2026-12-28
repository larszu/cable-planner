// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Black bars at the picture's edges (#310): how many rows/columns at each side are black, so that
// unexpected blanking (a stuck letterbox, a cropped feed) can be told from a complete black frame.

import type { Decode } from './ycbcr';

export interface Edges {
  /** black width at each side as a share of the picture's width (l, r) or height (t, b) */
  l: number; t: number; r: number; b: number;
  /** the whole picture is black: that is the black-frame check's business, not blanking */
  full: boolean;
}

/** Picture rows/columns are sampled on a grid of `grid` points; black = every channel ≤ `thr`. */
export function measureEdges(f: { px: ArrayLike<number>; w: number; h: number; decode: Decode }, thr = 0.02, grid = 48): Edges {
  const { px, w, h, decode } = f;
  const dark = (x: number, y: number) => { const c = decode(px, (y * w + x) * 4); return c[0] <= thr && c[1] <= thr && c[2] <= thr; };
  const rowBlack = (y: number) => { for (let k = 0; k < grid; k++) if (!dark(Math.min(w - 1, Math.floor(((k + 0.5) / grid) * w)), y)) return false; return true; };
  const colBlack = (x: number) => { for (let k = 0; k < grid; k++) if (!dark(x, Math.min(h - 1, Math.floor(((k + 0.5) / grid) * h)))) return false; return true; };
  const run = (n: number, at: (i: number) => boolean) => { let i = 0; while (i < n && at(i)) i++; return i; };
  const t = run(h, (i) => rowBlack(i));
  if (t >= h) return { l: 0, t: 0, r: 0, b: 0, full: true };
  const b = run(h, (i) => rowBlack(h - 1 - i)), l = run(w, (i) => colBlack(i)), r = run(w, (i) => colBlack(w - 1 - i));
  return { l: l / w, t: t / h, r: r / w, b: b / h, full: l >= w };
}

export interface Blanking { edges: Edges; srcW: number; srcH: number }
/** Expected black borders (share of width/height per side) and the tolerance on top of them. */
export interface BlankingExpect { l: number; t: number; r: number; b: number; tol: number }
export const NO_BORDER: BlankingExpect = { l: 0, t: 0, r: 0, b: 0, tol: 0.005 };

export interface BlankingResult { on: boolean; worstPx: number; detail: string }
const SIDES = [['l', 'L'], ['t', 'T'], ['r', 'R'], ['b', 'B']] as const;

/** Unexpected blanking per side in pixels of the source; `on` when any side exceeds expectation plus tolerance. */
export function checkBlanking(m: Blanking | null, e: BlankingExpect): BlankingResult {
  if (!m || m.edges.full) return { on: false, worstPx: 0, detail: '' };
  const parts: string[] = [];
  let worst = 0;
  for (const [k, label] of SIDES) {
    const dim = k === 'l' || k === 'r' ? m.srcW : m.srcH;
    const extra = m.edges[k] - e[k] - e.tol;
    if (extra <= 0) continue;
    const px = Math.round(m.edges[k] * dim);
    worst = Math.max(worst, Math.round((m.edges[k] - e[k]) * dim));
    parts.push(`${label} ${px} px`);
  }
  return { on: parts.length > 0, worstPx: worst, detail: parts.join(' · ') };
}
