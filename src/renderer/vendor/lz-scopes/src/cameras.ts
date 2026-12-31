// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Cameras instead of inputs (#217): a camera is the picture one wants to measure – a whole input
// or a crop of it (one tile of a multiviewer). Pure geometry and pixel copies, no DOM
// (test/cameras.test.ts). The sources built on it live in src/derived.ts.

/** Share of the input picture, each 0…1: x, y, width, height. */
export type Frac = [number, number, number, number];
export const WHOLE: Frac = [0, 0, 1, 1];

/**
 * Multiviewer layouts offered by "Split …". All tiles keep the aspect of the whole picture
 * (a 16:9 multiviewer shows 16:9 tiles), so width and height shares are equal per tile.
 * ATEM multiviews are built from quadrants that are either one big tile or four small ones:
 * 2×2 (four big), 4×4 (all quadrants split) and 2+8 (top two big, bottom two split, the
 * ATEM default with preview/program on top). Videohub/Decimator monitors add 3×3 and 1+5.
 * Order: row by row, big tiles first.
 */
export const LAYOUTS = ['2x2', '3x3', '4x4', '2+8', '1+5'] as const;
export type LayoutId = (typeof LAYOUTS)[number];
export const LAYOUT_LABELS: Record<LayoutId, string> = { '2x2': '2×2', '3x3': '3×3', '4x4': '4×4', '2+8': '2 + 8', '1+5': '1 + 5' };

function grid(cols: number, rows: number, x0 = 0, y0 = 0, w = 1, h = 1): Frac[] {
  const out: Frac[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([x0 + (c * w) / cols, y0 + (r * h) / rows, w / cols, h / rows]);
  return out;
}

/** Tiles of a layout as shares of the picture. */
export function layoutTiles(id: LayoutId): Frac[] {
  switch (id) {
    case '2x2': return grid(2, 2);
    case '3x3': return grid(3, 3);
    case '4x4': return grid(4, 4);
    // two big tiles on top, two quads of four below (row by row across both quads)
    case '2+8': return [...grid(2, 1, 0, 0, 1, 0.5), ...grid(4, 2, 0, 0.5, 1, 0.5)];
    // one big tile top left (2 × 2 cells of a 3 × 3 grid), five small ones around it
    case '1+5': return [[0, 0, 2 / 3, 2 / 3], [2 / 3, 0, 1 / 3, 1 / 3], [2 / 3, 1 / 3, 1 / 3, 1 / 3], ...grid(3, 1, 0, 2 / 3, 1, 1 / 3)];
  }
}

export const isLayout = (v: unknown): v is LayoutId => (LAYOUTS as readonly unknown[]).includes(v);

/** Border removed from every side of a tile by default (labels, tally frame, audio meters), share of the tile height. */
export const DEFAULT_INSET = 0.1;
export const MAX_INSET = 0.25;

/**
 * Crop in pixels of a `w × h` picture: [x, y, width, height], whole pixels, at least 2 × 2, inside
 * the picture. `inset` (share of the tile height) is taken off every side, the same number of
 * pixels left/right as top/bottom, so the tile keeps its shape.
 */
export function cropPixels(f: Frac, inset: number, w: number, h: number): [number, number, number, number] {
  let x0 = f[0] * w, y0 = f[1] * h, x1 = (f[0] + f[2]) * w, y1 = (f[1] + f[3]) * h;
  const d = Math.max(0, Math.min(MAX_INSET, inset || 0)) * (y1 - y0);
  x0 += d; x1 -= d; y0 += d; y1 -= d;
  const X0 = Math.max(0, Math.min(w - 2, Math.round(x0))), Y0 = Math.max(0, Math.min(h - 2, Math.round(y0)));
  const X1 = Math.max(X0 + 2, Math.min(w, Math.round(x1))), Y1 = Math.max(Y0 + 2, Math.min(h, Math.round(y1)));
  return [X0, Y0, X1 - X0, Y1 - Y0];
}

/**
 * The crop of `cropPixels` as shares of a `w × h` picture (border taken off), for the bridge,
 * which cuts it out of the full-resolution input (server/tiles.mjs).
 */
export function insetFrac(f: Frac, inset: number, w: number, h: number): Frac {
  const d = Math.max(0, Math.min(MAX_INSET, inset || 0)) * f[3] * h;
  const dx = w > 0 ? d / w : 0, dy = h > 0 ? d / h : 0;
  return [f[0] + dx, f[1] + dy, Math.max(0.01, f[2] - 2 * dx), Math.max(0.01, f[3] - 2 * dy)];
}

/**
 * One tile picture as the bridge is asked for it (`&tiles=`, server/tiles.mjs): crop shares,
 * output width (0 = the tile's own size) and rate (0 = the input's).
 */
export function tileSpec(f: Frac, inset: number, w: number, h: number, width = 0, fps = 0): string {
  const c = insetFrac(f, inset, w, h).map((v) => Number(v.toFixed(5)));
  return `${c.join(':')}:${Math.max(0, Math.round(width))}:${Math.max(0, fps)}`;
}

type Px = Uint8Array | Uint16Array;
/** New pixel array of the same type as `like`. */
const alike = (like: Px, n: number): Px => (like instanceof Uint16Array ? new Uint16Array(n) : new Uint8Array(n));

/** Copy the crop [x, y, w, h] of a picture with four values per pixel (RGBA or packed Y′CbCr). */
export function copyCrop(src: Px, srcW: number, [x, y, w, h]: [number, number, number, number]): Px {
  const out = alike(src, w * h * 4);
  for (let r = 0; r < h; r++) {
    const from = ((y + r) * srcW + x) * 4;
    out.set(src.subarray(from, from + w * 4), r * w * 4);
  }
  return out;
}

/**
 * The picture of an A/B split as one picture (#177): left of `pos` (share of the width) A, right
 * of it B scaled to A's size (nearest pixel, like the picture panel shows it, without filtering).
 * Both with four values per pixel and the same type.
 */
export function composeSplit(a: Px, aw: number, ah: number, b: Px, bw: number, bh: number, pos: number): Px {
  const out = alike(a, aw * ah * 4);
  const cut = Math.max(0, Math.min(aw, Math.round(pos * aw)));
  const same = aw === bw && ah === bh;
  const bx = same ? null : Int32Array.from({ length: aw }, (_, x) => Math.min(bw - 1, Math.floor(((x + 0.5) * bw) / aw)));
  for (let y = 0; y < ah; y++) {
    const row = y * aw * 4;
    out.set(a.subarray(row, row + cut * 4), row);
    if (same) { out.set(b.subarray(row + cut * 4, row + aw * 4), row + cut * 4); continue; }
    const brow = Math.min(bh - 1, Math.floor(((y + 0.5) * bh) / ah)) * bw * 4;
    for (let x = cut; x < aw; x++) {
      const o = row + x * 4, i = brow + bx![x] * 4;
      out[o] = b[i]; out[o + 1] = b[i + 1]; out[o + 2] = b[i + 2]; out[o + 3] = b[i + 3];
    }
  }
  return out;
}

/**
 * One camera as saved: input by its place in the saved list, crop, border, tile label; width and
 * rate of its tile picture in the bridge (0 = own size / input rate) and its number at the
 * switcher (lz-camera-bridge tally, "follow the switcher").
 */
export interface SavedCamera { parent: number; crop: Frac; inset: number; tile?: string; width?: number; fps?: number; mixer?: number }

const isFrac = (v: unknown): v is Frac => Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number' && Number.isFinite(n));

/** Clamp a saved camera (old saves, layout import); null when it cannot be used. */
export function sanitizeCamera(c: Partial<SavedCamera> | undefined): SavedCamera | null {
  if (!c || !Number.isInteger(c.parent) || (c.parent as number) < 0 || !isFrac(c.crop)) return null;
  const [x, y, w, h] = c.crop.map((n) => Math.max(0, Math.min(1, n)));
  if (w <= 0 || h <= 0) return null;
  const int = (v: unknown, lo: number, hi: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : 0);
  const width = int(c.width, 16, 3840), fps = int(c.fps, 1, 60), mixer = int(c.mixer, 1, 99);
  return {
    parent: c.parent as number, crop: [x, y, Math.min(w, 1 - x), Math.min(h, 1 - y)], inset: Math.max(0, Math.min(MAX_INSET, Number(c.inset) || 0)),
    ...(typeof c.tile === 'string' ? { tile: c.tile } : {}), ...(width ? { width } : {}), ...(fps ? { fps } : {}), ...(mixer ? { mixer } : {}),
  };
}

/** Is this crop the whole picture (a camera that is a whole input)? */
export const isWhole = (f: Frac) => f[0] <= 1e-6 && f[1] <= 1e-6 && f[2] >= 1 - 1e-6 && f[3] >= 1 - 1e-6;

// ---------------------------------------------------------------- grid editing and seam detection

const EPS = 1e-4;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;

/** The inner edges of a tile set (not 0 or 1), x and y separately, sorted. */
export function gridEdges(tiles: Frac[]): { xs: number[]; ys: number[] } {
  const xs: number[] = [], ys: number[] = [];
  const add = (list: number[], v: number) => { if (v > EPS && v < 1 - EPS && !list.some((u) => near(u, v))) list.push(v); };
  for (const [x, y, w, h] of tiles) { add(xs, x); add(xs, x + w); add(ys, y); add(ys, y + h); }
  return { xs: xs.sort((a, b) => a - b), ys: ys.sort((a, b) => a - b) };
}

/** Smallest tile side while dragging, share of the picture. */
export const MIN_TILE = 0.04;

/**
 * Move one inner edge of the grid (all tile sides lying on it) from `from` to `to`; the tiles on
 * both sides keep at least MIN_TILE. Returns new tiles; the input stays as it is.
 */
export function moveEdge(tiles: Frac[], axis: 'x' | 'y', from: number, to: number): Frac[] {
  const o = axis === 'x' ? 0 : 1, s = axis === 'x' ? 2 : 3;
  let lo = 0, hi = 1;
  for (const f of tiles) {
    if (near(f[o] + f[s], from)) lo = Math.max(lo, f[o] + MIN_TILE);
    if (near(f[o], from)) hi = Math.min(hi, f[o] + f[s] - MIN_TILE);
  }
  const v = Math.max(lo, Math.min(hi, to));
  return tiles.map((f) => {
    const g: Frac = [f[0], f[1], f[2], f[3]];
    if (near(f[o] + f[s], from)) g[s] = v - f[o];
    if (near(f[o], from)) { g[s] = f[o] + f[s] - v; g[o] = v; }
    return g;
  });
}

/**
 * Smallest step the profiles are measured against (1 % luma): a clean picture (a ramp, a flat
 * field) has a median step near 0, and one 8-bit code step would already stand out as a "seam".
 */
const SEAM_FLOOR = 0.01;

/**
 * Seam profiles of a picture (luma 0…1, row by row): for every column the mean horizontal step
 * |L(x) − L(x−1)| down the whole height, for every row the mean vertical step along the width,
 * each divided by its median. A multiviewer's tile border (a line, or two different pictures
 * meeting) is a step at the same place in every row, so it stands out of the profile; picture
 * content averages away.
 */
export function seamProfiles(luma: ArrayLike<number>, w: number, h: number): { cols: Float64Array; rows: Float64Array } {
  const cols = new Float64Array(w), rows = new Float64Array(h);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 1; x < w; x++) cols[x] += Math.abs(luma[r + x] - luma[r + x - 1]);
    if (y > 0) { let sum = 0; for (let x = 0; x < w; x++) sum += Math.abs(luma[r + x] - luma[r - w + x]); rows[y] = sum / w; }
  }
  for (let x = 1; x < w; x++) cols[x] /= h;
  const norm = (p: Float64Array) => {
    const m = [...p.slice(1)].sort((a, b) => a - b)[Math.floor((p.length - 1) / 2)] || 0;
    for (let i = 0; i < p.length; i++) p[i] /= Math.max(m, SEAM_FLOOR);
    return p;
  };
  return { cols: norm(cols), rows: norm(rows) };
}

/** A border must stand this far out of the profile (× median) to count. */
export const SEAM_MIN = 3;

/** Strongest seam within ±tol of the edge `e` (share), or null. */
function seamNear(p: Float64Array, e: number, tol: number): { at: number; strength: number } | null {
  const n = p.length, c = e * n, a = Math.max(1, Math.floor(c - tol * n)), b = Math.min(n - 1, Math.ceil(c + tol * n));
  let best = -1, bi = -1;
  for (let i = a; i <= b; i++) if (p[i] > best) { best = p[i]; bi = i; }
  if (bi < 0) return null;
  // a border line has two steps, into it and out of it: the seam is the middle of the line
  let other = -1;
  for (let i = Math.max(1, bi - 4); i <= Math.min(n - 1, bi + 4); i++) if (i !== bi && p[i] > best * 0.5 && (other < 0 || p[i] > p[other])) other = i;
  return { at: (other < 0 ? bi : (bi + other) / 2) / n, strength: best };
}

/**
 * Snap the inner edges of `tiles` to the seams of the picture (seamProfiles) within ±tol of
 * where they are. Edges without a clear seam (SEAM_MIN) stay. Returns the tiles and how many
 * edges found a seam.
 */
export function fitTiles(tiles: Frac[], prof: { cols: Float64Array; rows: Float64Array }, tol = 0.06): { tiles: Frac[]; found: number; edges: number } {
  const { xs, ys } = gridEdges(tiles);
  let out = tiles, found = 0;
  for (const [axis, list, p] of [['x', xs, prof.cols], ['y', ys, prof.rows]] as const) {
    for (const e of list) {
      const s = seamNear(p, e, tol);
      if (!s || s.strength < SEAM_MIN) continue;
      found++;
      out = moveEdge(out, axis, e, s.at);
    }
  }
  return { tiles: out, found, edges: xs.length + ys.length };
}

/**
 * The layout whose tile borders are all in the picture (luma 0…1, row by row), preferring the one
 * with the most borders; score = the weakest border (× the picture's median step), 1000 + the
 * number of borders when all count. Each tile side is checked only along its own length, so the
 * small quadrants of 2 + 8 do not pass for 4 × 4.
 */
export function guessLayout(luma: ArrayLike<number>, w: number, h: number): { layout: LayoutId; score: number } {
  const steps: number[] = [];
  for (let i = 1; i < luma.length; i += 7) if (i % w) steps.push(Math.abs(luma[i] - luma[i - 1]));
  steps.sort((a, b) => a - b);
  const med = Math.max(SEAM_FLOOR, steps[steps.length >> 1] ?? 0);
  const L = (x: number, y: number) => luma[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
  /** mean step across a border segment (best of ±3 px around it), × median step */
  const side = (axis: 'x' | 'y', at: number, from: number, to: number) => {
    const n = axis === 'x' ? h : w, c = Math.round(at * (axis === 'x' ? w : h));
    const a = Math.round(from * n) + 2, b = Math.round(to * n) - 2;
    let sum = 0, k = 0;
    for (let t = a; t < b; t++, k++) {
      let best = 0;
      for (let d = -3; d <= 3; d++) {
        const v = axis === 'x' ? Math.abs(L(c + d, t) - L(c + d - 1, t)) : Math.abs(L(t, c + d) - L(t, c + d - 1));
        if (v > best) best = v;
      }
      sum += best;
    }
    return k ? sum / k / med : 0;
  };
  let best: { layout: LayoutId; score: number } = { layout: '2x2', score: 0 };
  for (const id of LAYOUTS) {
    const seen = new Set<string>(), v: number[] = [];
    for (const [x, y, tw, th] of layoutTiles(id)) {
      const sides: ['x' | 'y', number, number, number][] = [['x', x, y, y + th], ['x', x + tw, y, y + th], ['y', y, x, x + tw], ['y', y + th, x, x + tw]];
      for (const sd of sides) {
        if (sd[1] < EPS || sd[1] > 1 - EPS) continue;
        const key = `${sd[0]}${sd[1].toFixed(4)}:${sd[2].toFixed(4)}:${sd[3].toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key); v.push(side(...sd));
      }
    }
    const min = v.length ? Math.min(...v) : 0;
    const score = min >= SEAM_MIN ? 1000 + v.length : min;
    if (score > best.score) best = { layout: id, score };
  }
  return best;
}

// ---------------------------------------------------------------- active camera, switcher, overview

/** Tally of a camera as lz-camera-bridge reports it (src/shading/guide.ts). */
export type CamTally = 'program' | 'preview' | 'off';
/** Which bus "follow the switcher" follows. */
export type FollowBus = 'off' | 'program' | 'preview';
export const FOLLOW_BUSES: readonly FollowBus[] = ['off', 'program', 'preview'];

/**
 * The camera on the bus: cameras by their switcher number (`mixer`, else their place among the
 * cameras, 1-based), tally by camera number. With several on the bus (a mix) the first; null when
 * none is (or the bus is off).
 */
export function followCamera(cams: readonly { id: string; mixer?: number }[], tally: (n: number) => CamTally | undefined, bus: FollowBus): string | null {
  if (bus === 'off') return null;
  for (let i = 0; i < cams.length; i++) if (tally(cams[i].mixer || i + 1) === bus) return cams[i].id;
  return null;
}

/** Next (d = 1) or previous (d = −1) camera, round the end; the first (last) when `cur` is not in the list. */
export function stepCamera(ids: readonly string[], cur: string, d: number): string | null {
  if (!ids.length) return null;
  const i = ids.indexOf(cur);
  if (i < 0) return ids[d < 0 ? ids.length - 1 : 0];
  return ids[(((i + d) % ids.length) + ids.length) % ids.length];
}

/** A horizontal swipe → camera step (1 next, −1 previous, 0 none). Like a page: wiping to the left brings the next. */
export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  if (ms > 600 || Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.6) return 0;
  return dx < 0 ? 1 : -1;
}

/** Light of one camera against the reference in the overview. */
export type Ampel = 'ok' | 'warn' | 'bad' | 'none';
/** Limits: level difference (share; black/median/highlight of Y′) and ΔE00/ΔITP of the median colour. */
export const AMPEL_LIMITS = { level: [0.02, 0.05], de: [2, 5] } as const;
/** Green within both first limits, red past either second one, yellow between. */
export function ampelOf(level: number | null, de: number | null): Ampel {
  if (level === null || !Number.isFinite(level)) return 'none';
  const l = Math.abs(level), e = de === null || !Number.isFinite(de) ? 0 : de;
  if (l > AMPEL_LIMITS.level[1] || e > AMPEL_LIMITS.de[1]) return 'bad';
  if (l > AMPEL_LIMITS.level[0] || e > AMPEL_LIMITS.de[0]) return 'warn';
  return 'ok';
}

/** Which sources the source selection lists (#262): all, the cameras, or the inputs. */
export type SourceLevel = 'all' | 'camera' | 'input';
export const SOURCE_LEVELS: readonly SourceLevel[] = ['all', 'camera', 'input'];
/**
 * Is a source on this level? Cameras: the cameras made from inputs plus every input that is not
 * split into tiles (a whole input is one camera). Inputs: everything that is not such a camera.
 */
export function onLevel(level: SourceLevel, s: { isCamera: boolean; isSplitInput: boolean }): boolean {
  if (level === 'camera') return s.isCamera || !s.isSplitInput;
  if (level === 'input') return !s.isCamera;
  return true;
}
