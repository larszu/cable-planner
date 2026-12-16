// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Synthetic green / blue screen picture (test pattern "Green Screen", unit and e2e tests):
// a screen lit unevenly (brighter in the middle, one corner a stop darker), a person-shaped
// subject with soft edges and a rim of key colour (spill) on it. Our own drawing.

import type { KeyKind } from './core';

type RGB = [number, number, number];
const BASE: Record<KeyKind, RGB> = { green: [0.16, 0.58, 0.2], blue: [0.12, 0.24, 0.62] };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Coverage of an ellipse (1 inside, 0 outside, ~1 % of the height soft); u, v in 0…1 of the picture, aspect = w/h. */
function ellipse(u: number, v: number, aspect: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = ((u - cx) * aspect) / (rx * aspect), dy = (v - cy) / ry;
  const sd = (Math.hypot(dx, dy) - 1) * Math.min(rx * aspect, ry);
  return 1 - smooth(-0.006, 0.006, sd);
}

/** How strong the key colour is lit at (u, v): 1 = reference, the far corner about a stop darker than the middle. */
export const screenLight = (u: number, v: number) => 0.5 + 0.62 * Math.max(0, 1 - Math.hypot(u - 0.42, v - 0.4) / 0.75) - 0.12 * smooth(0.55, 1, u) * smooth(0.45, 1, v);

/** Coverage of head and body, the ellipses shrunk by `k` (picture height fraction). */
const shapes = (u: number, v: number, aspect: number, k = 0) => [
  ellipse(u, v, aspect, 0.5, 0.36, 0.085 - k, 0.14 - k), ellipse(u, v, aspect, 0.5, 0.86, 0.2 - k, 0.34 - k),
] as const;

/** Signal R′G′B′ (0…1) of the picture at (u, v). `even` draws an evenly lit screen. */
export function gsScene(u: number, v: number, aspect: number, kind: KeyKind = 'green', even = false): RGB {
  const L = even ? 1 : screenLight(u, v);
  const key = BASE[kind];
  const bg: RGB = [key[0] * L, key[1] * L, key[2] * L];
  const [head, body] = shapes(u, v, aspect), cov = Math.max(head, body);
  if (cov <= 0) return bg;
  const fg: RGB = head >= body ? [0.84, 0.6, 0.48] : [0.34, 0.14, 0.17];
  // spill: the key colour reflected on a rim just inside the edge of the subject
  const [ih, ib] = shapes(u, v, aspect, 0.014), rim = Math.max(0, cov - Math.max(ih, ib));
  const ch = kind === 'green' ? 1 : 2;
  fg[ch] = Math.min(1, fg[ch] + 0.4 * rim);
  return [bg[0] + (fg[0] - bg[0]) * cov, bg[1] + (fg[1] - bg[1]) * cov, bg[2] + (fg[2] - bg[2]) * cov];
}

/** The picture as 8-bit RGBA (for the pattern canvas and tests). */
export function gsFrame(w: number, h: number, kind: KeyKind = 'green', even = false): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = gsScene((x + 0.5) / w, (y + 0.5) / h, w / h, kind, even), i = (y * w + x) * 4;
    out[i] = Math.round(c[0] * 255); out[i + 1] = Math.round(c[1] * 255); out[i + 2] = Math.round(c[2] * 255); out[i + 3] = 255;
  }
  return out;
}
