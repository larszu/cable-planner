// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Face auto-tracking (MediaPipe Tasks Vision FaceDetector, BlazeFace short range,
// Apache-2.0). Detects all faces ~10×/s per tracked source, keeps them in a stable
// left-to-right order and smooths each box; Source.faceMode picks which act as ROI.
// Model and WASM are served locally (public/models, public/mediapipe).

import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import type { Source } from './sources';
import { rgbDecoder } from './ycbcr';
import { failDetection, freshPicture, isPeople, updatePeople, validPeopleFrame } from './peopleTracking';

type Box = [number, number, number, number];
export interface Face {
  id: number; box: Box; slot?: number; productionLabel?: string;
  raw?: Box; velocity?: [number, number]; missed?: number;
}
let nextId = 1;

/**
 * Which way the detector runs, and why it stopped. The GPU delegate can be created and still
 * fail on the first picture (some drivers, ANGLE/D3D11, software WebGL); then detection falls
 * back to the CPU instead of switching itself off silently. A failed load is not kept, so
 * switching face tracking on again retries.
 */
export const faceStatus: { delegate: 'GPU' | 'CPU' | null; error: string } = { delegate: null, error: '' };

let detector: Promise<FaceDetector> | null = null;
function getDetector(delegate: 'GPU' | 'CPU' = 'GPU') {
  detector ??= (async () => {
    const base = new URL('.', location.href).href;
    const fileset = await FilesetResolver.forVisionTasks(`${base}mediapipe`);
    const opts = (d: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: `${base}models/blaze_face_short_range.tflite`, delegate: d },
      runningMode: 'VIDEO' as const, minDetectionConfidence: 0.5,
    });
    if (delegate === 'GPU') {
      try { const det = await FaceDetector.createFromOptions(fileset, opts('GPU')); faceStatus.delegate = 'GPU'; return det; } catch (e) { console.warn('face tracking: GPU delegate unavailable, using CPU', e); }
    }
    const det = await FaceDetector.createFromOptions(fileset, opts('CPU'));
    faceStatus.delegate = 'CPU';
    return det;
  })();
  detector.catch(() => { detector = null; });
  return detector;
}

/** Drop the GPU detector after a runtime failure and continue on the CPU. */
async function fallBackToCpu(e: unknown) {
  console.warn('face tracking: GPU detection failed, switching to CPU', e);
  const old = detector; detector = null;
  try { (await old)?.close(); } catch { /* already gone */ }
  return getDetector('CPU');
}

const scratch = document.createElement('canvas');
/** Raw frames are decimated to this width for detection (the model looks at 128 × 128 anyway). */
const DETECT_W = 640;
/**
 * Something MediaPipe can read: the element itself or a decimated copy of raw frames, and the
 * factor from its pixels back to source pixels.
 */
function imageOf(src: Source): { img: TexImageSource; scale: number } | null {
  if (src.element) return { img: src.element, scale: 1 };
  if (!src.data) return null;
  const step = Math.max(1, Math.ceil(src.width / DETECT_W));
  const w = Math.floor(src.width / step), h = Math.floor(src.height / step), W = src.width;
  const px = new Uint8ClampedArray(w * h * 4), d = src.data;
  const dec = src.yuv ? src.decoder() : null, k = src.depth === 8 ? 1 : 1 / 257;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((y * step) * W + x * step) * 4, o = (y * w + x) * 4;
      if (dec) { const c = dec(d, i); px[o] = c[0] * 255; px[o + 1] = c[1] * 255; px[o + 2] = c[2] * 255; }
      else { px[o] = d[i] * k; px[o + 1] = d[i + 1] * k; px[o + 2] = d[i + 2] * k; }
      px[o + 3] = 255;
    }
  }
  if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h; }
  scratch.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return { img: scratch, scale: step };
}

const center = (b: Box) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

// Keep missed tracks privately. A predicted face must never contribute samples to a scope.
const missing = new WeakMap<Face[], Face[]>();

/** Minimum total cost, with one extra unmatched column per track (Hungarian algorithm). */
function assign(cost: number[][], n: number) {
  const m = n + cost.length;
  const u = new Float64Array(cost.length + 1), v = new Float64Array(m + 1);
  const owner = new Int32Array(m + 1), via = new Int32Array(m + 1);
  for (let i = 1; i <= cost.length; i++) {
    owner[0] = i;
    const min = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
    let j = 0;
    do {
      used[j] = 1;
      const r = owner[j];
      let delta = Infinity, next = 0;
      for (let k = 1; k <= m; k++) if (!used[k]) {
        const d = (cost[r - 1][k - 1] ?? 1) - u[r] - v[k];
        if (d < min[k]) { min[k] = d; via[k] = j; }
        if (min[k] < delta) { delta = min[k]; next = k; }
      }
      for (let k = 0; k <= m; k++) {
        if (used[k]) { u[owner[k]] += delta; v[k] -= delta; }
        else min[k] -= delta;
      }
      j = next;
    } while (owner[j]);
    do { const k = via[j]; owner[j] = owner[k]; j = k; } while (j);
  }
  return Array.from(owner.slice(1, n + 1), (i) => i - 1);
}

function distance(f: Face, b: Box) {
  const a = f.raw ?? f.box, dt = 1 + (f.missed ?? 0);
  const [x, y] = center(a), [cx, cy] = center(b), [dx, dy] = f.velocity ?? [0, 0];
  const w = a[2] - a[0], h = a[3] - a[1];
  const size = Math.max(Math.abs(Math.log((b[2] - b[0]) / w)), Math.abs(Math.log((b[3] - b[1]) / h)));
  if (size > 0.7 || w <= 0 || h <= 0) return 2;
  const d = Math.hypot((cx - x - dx * dt) / w, (cy - y - dy * dt) / h);
  return d * 1.2 + size * 0.6 + (dt - 1) * 0.07;
}

export function matchFaces(prev: Face[], next: Box[], k = 0.3): Face[] {
  const tracks = prev.concat(missing.get(prev) ?? []);
  const boxes = next.filter(b => b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1])
    .sort((a, b) => center(a)[0] - center(b)[0]);
  const matches = assign(tracks.map(f => boxes.map(b => distance(f, b))), boxes.length);
  const held = tracks.filter((f, i) => !matches.includes(i) && (f.missed ?? 0) < 2)
    .map(f => ({ ...f, missed: (f.missed ?? 0) + 1 }));
  const slots = new Set(tracks.map(f => f.slot));
  const out = boxes.map((b, i): Face => {
    const f = tracks[matches[i]];
    if (!f) {
      let slot = 1;
      while (slots.has(slot)) slot++;
      slots.add(slot);
      return { id: nextId++, box: b, slot };
    }
    const a = f.raw ?? f.box, dt = (f.missed ?? 0) + 1;
    const [x, y] = center(a), [cx, cy] = center(b);
    const dx = (cx - x) / dt, dy = (cy - y) / dt;
    const speed = Math.hypot(dx, dy) / (b[2] - b[0]);
    const gain = f.missed ? 1 : Math.min(1, k + Math.max(0, speed - 0.06) * 1.6);
    return { id: f.id, raw: b, slot: f.slot ?? i + 1,
      velocity: [0.7 * dx + 0.3 * (f.velocity?.[0] ?? 0), 0.7 * dy + 0.3 * (f.velocity?.[1] ?? 0)],
      box: f.box.map((v, j) => Math.round(v + (b[j] - v) * gain)) as Box };
  });
  missing.set(out, held);
  return out;
}

/** Overlap of two boxes relative to the smaller one. */
export function overlap(a: Box, b: Box) {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const area = (x: Box) => (x[2] - x[0]) * (x[3] - x[1]);
  return (w * h) / Math.max(1, Math.min(area(a), area(b)));
}

const preview = document.createElement('canvas');
async function detect(s: Source): Promise<{ boxes: Box[]; frame?: ReturnType<Source['cpuFrame']> }> {
  const det = await getDetector();
  // Observe the exact picture used by the detector. cpuFrame() for a live
  // video may still contain the previous subject after a cut. Limit both
  // the synchronous copy and the MediaPipe upload, even for UHD inputs.
  if (isPeople(s) && s.element && preview.getContext) {
    const w = Math.min(DETECT_W, s.width), h = Math.max(1, Math.round(s.height * w / s.width));
    if (preview.width !== w || preview.height !== h) { preview.width = w; preview.height = h; }
    const ctx = preview.getContext('2d', { willReadFrequently: true })!;
    let image: ImageData;
    try {
      ctx.drawImage(s.element, 0, 0, w, h);
      image = ctx.getImageData(0, 0, w, h);
    } finally { ctx.clearRect(0, 0, w, h); }
    const boxes = await detectImage(image, s.width, s.height, s.width / w, det);
    return { boxes, frame: { px: image.data, w, h, decode: rgbDecoder(255) } };
  }
  const im = imageOf(s);
  return { boxes: im ? await detectImage(im.img, s.width, s.height, im.scale, det) : [] };
}

export async function detectImage(img: TexImageSource, width: number, height: number, scale = 1, ready?: FaceDetector): Promise<Box[]> {
  let det = ready ?? await getDetector();
  lastTs = Math.max(lastTs + 1, performance.now());
  let res;
  try { res = det.detectForVideo(img as HTMLVideoElement, lastTs); } catch (e) {
    if (faceStatus.delegate !== 'GPU') throw e;
    det = await fallBackToCpu(e);
    lastTs += 1;
    res = det.detectForVideo(img as HTMLVideoElement, lastTs);
  }
  // BlazeFace boxes run from the brows to the chin: extend upwards to include the forehead
  // (skin measurement), only a little sideways and down
  const side = 0.08, top = 0.3, bottom = 0.02;
  return res.detections.map((d) => d.boundingBox).filter((b): b is NonNullable<typeof b> => !!b).map((b) =>
    [b.originX - b.width * side, b.originY - b.height * top, b.originX + b.width * (1 + side), b.originY + b.height * (1 + bottom)]
      .map((v, i) => Math.round(Math.max(0, Math.min(i % 2 ? height : width, v * scale)))) as Box);
}

/** One-off check: the face that lies inside a hand-drawn rectangle, if any. */
export async function faceInRect(s: Source, rect: Box, unique = false): Promise<Box | null> {
  const { boxes } = await detect(s);
  let best: Box | null = null, bo = 0.4;
  for (const b of boxes) {
    const o = overlap(b, rect);
    if (unique && best && o > 0.4) return null;
    if (o > bo) { bo = o; best = b; }
  }
  return best;
}

let busy = false;
let lastTs = 0;

/** Call regularly (every ~100 ms) with all sources; updates faces of tracked ones. */
export async function trackFaces(sources: Source[], onChange: () => void) {
  if (busy) return;
  busy = true;
  try {
    let error = '', changed = false;
    for (const s of sources) {
      if (!s.faceTrack) continue;
      const before = s.faces.length;
      if (!freshPicture(s, performance.now())) {
        if (before !== s.faces.length) changed = true;
        continue;
      }
      const prev = s.faces, width = s.width, height = s.height;
      try {
        const { boxes, frame } = await detect(s);
        if (!validPeopleFrame(s)) { changed ||= before !== s.faces.length; continue; }
        if (!s.faceTrack || !s.ready || prev !== s.faces || width !== s.width || height !== s.height) continue;
        s.faces = matchFaces(prev, boxes);
        const selected = [...(s.faceSel ?? [])].join();
        updatePeople(s, frame);
        const ids = new Set(s.faces.concat(missing.get(s.faces) ?? []).map(f => f.id));
        for (const id of s.faceSel ?? []) if (!ids.has(id)) s.faceSel.delete(id);
        if (selected !== [...(s.faceSel ?? [])].join() || s.faces.map(f => f.id).join() !== prev.map(f => f.id).join()) changed = true;
      } catch (e) {
        if (!s.faceTrack || !s.ready || prev !== s.faces || width !== s.width || height !== s.height) continue;
        console.warn('face tracking', e);
        error = e instanceof Error ? e.message : String(e);
        failDetection(s);
        changed = true;
      }
    }
    if (sources.some(s => s.faceTrack) || error) faceStatus.error = error;
    if (changed) onChange();
  } finally { busy = false; }
}
