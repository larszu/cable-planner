// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
import { ProductionPeople, type Tint, type Preference } from './productionPeople';
import type { Source } from './sources';
import type { Face } from './face';
import type { CameraSource, SplitSource } from './derived';

export const production = new ProductionPeople();
const lastFrame = new WeakMap<Source, { seq: number; at: number; input: string; received: number }>();
const failed = new WeakSet<Source>();
export const detectionFailed = (s: Source) => failed.has(s);
export const isPeople = (s: Source) => s.faceMode === 'people' || s.faceMode === 'peopleAuto';

// Coarse garment chromaticity for an optional operator hint, sampled BELOW the head.
// No face descriptor. Retain neither the frame nor the samples. Reject neutral,
// dark, partial or overlapping patches rather than guessing from background.
function tint(s: Source, f: Face, frame: ReturnType<Source['cpuFrame']>): Tint | undefined {
  if (!frame) return;
  const [l, t, r, b] = f.raw ?? f.box, height = b - t;
  if (b + height > s.height || height < 12 || l <= 0 || r >= s.width) return;
  const samples: Tint[] = [];
  for (const dy of [0.55, 0.75, 0.95]) for (const dx of [0.2, 0.5, 0.8]) {
    const x = l + (r - l) * dx, y = b + height * dy;
    if (s.faces.some(o => o !== f && x >= o.box[0] && y >= o.box[1] && x < o.box[2] && y < o.box[3])) return;
    const pos = Math.floor(y / s.height * frame.h) * frame.w + Math.floor(x / s.width * frame.w);
    const [red, green, blue] = frame.decode(frame.px, pos * 4);
    const sum = red + green + blue;
    if (sum > 0.15 && Math.min(red, green, blue) >= 0) samples.push([red / sum, green / sum, blue / sum]);
  }
  if (samples.length < 6) return;
  const median = (channel: number) => samples.map(c => c[channel]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  const colour: Tint = [median(0), median(1), median(2)];
  if (Math.max(...colour) - Math.min(...colour) > 0.13) return colour;
}

function obscured(a: Face, b: Face) {
  const [x, y, r, bot] = a.raw ?? a.box, [xx, yy, rr, bb] = b.raw ?? b.box;
  const overlap = Math.max(0, Math.min(r, rr) - Math.max(x, xx)) * Math.max(0, Math.min(bot, bb) - Math.max(y, yy));
  return overlap > 0.2 * Math.min((r - x) * (bot - y), (rr - xx) * (bb - yy));
}

function inputOf(s: Source): string | null {
  const available = (input: Source | null) => input?.status === 'live' && input.ready && !input.frozen;
  if (!available(s) || failed.has(s)) return null;
  const shape = [s.width, s.height];
  if (s.kind === 'camera') {
    const { parent, crop, inset } = s as CameraSource;
    if (!available(parent)) return null;
    return JSON.stringify([shape, parent.id, crop, inset]);
  }
  if (s.kind === 'split') {
    const { a, b, pos, stageB } = (s as SplitSource).input;
    if (!a || !b || !available(a) || !available(b) || stageB) return null;
    return JSON.stringify([shape, a.id, b.id, pos]);
  }
  return shape.join('x');
}

function lost(s: Source) {
  if (!s.faces.length && !s.faceSel.size && !production.hasObservations(s.id)) return;
  s.faces = [];
  production.observe(s.id, [], Date.now());
  applyPeople(s);
}

// Guard both the ROI consumer and the asynchronous detector. A tile may be
// repatched after the last scan or while the model is loading.
export function validPeopleFrame(s: Source) {
  if (!isPeople(s)) return true;
  const last = lastFrame.get(s), input = inputOf(s);
  if (input === null || (last && (input !== last.input || performance.now() - last.received > 1000))) {
    lost(s);
    return false;
  }
  return true;
}

// Keep an empty measurement and the operator's wishes until an explicit
// retry. Turning production mode off here would select the entire picture.
export function failDetection(s: Source) {
  if (!isPeople(s)) { setTrackingMode(s, 'off'); return; }
  failed.add(s);
  lost(s);
}

export function freshPicture(s: Source, now: number) {
  if (!isPeople(s)) return s.ready;
  const last = lastFrame.get(s), input = inputOf(s);
  if (input === null || (last && (now - last.at > 1000 || last.input !== input))) {
    lost(s);
    if (input === null) return false;
  }
  if (last?.seq === s.frameSeq && last.input === input) return false;
  lastFrame.set(s, { seq: s.frameSeq, at: now, input, received: performance.now() });
  return true;
}

export function updatePeople(s: Source, picture?: ReturnType<Source['cpuFrame']>) {
  if (!isPeople(s)) return;
  let frame: ReturnType<Source['cpuFrame']> = null;
  try { if (s.faces.length) frame = picture ?? s.cpuFrame(); } catch { /* unreadable pixels: no hint */ }
  production.observe(s.id, s.faces.map(f => {
    const ambiguous = s.faces.some(other => other !== f && obscured(f, other));
    return { track: f.id, ambiguous, tint: ambiguous ? undefined : tint(s, f, frame) };
  }), Date.now());
  applyPeople(s);
}

export function applyPeople(s: Source) {
  if (!isPeople(s)) return;
  s.faceSel = production.selected(s.id);
  for (const f of s.faces) {
    const person = production.bound(s.id, f.id);
    const c = production.candidate(s.id, f.id);
    f.productionLabel = person ? 'P' + person.id : c?.suggestion && production.people.has(c.suggestion)
      ? 'P' + c.suggestion + '?' : s.faceMode === 'peopleAuto' ? 'T' + f.id : '?';
  }
}

export function setTrackingMode(s: Source, mode: Source['faceMode']) {
  failed.delete(s);
  const nextPeople = mode === 'people' || mode === 'peopleAuto';
  if (isPeople(s) && nextPeople && mode !== s.faceMode) {
    s.faceMode = mode;
    applyPeople(s);
    return;
  }
  if (isPeople(s) || nextPeople) {
    production.detach(s.id);
    lastFrame.delete(s);
    s.faceSel?.clear();
    s.faces = [];
  }
  s.faceMode = mode;
  if (mode === 'off') { s.faces = []; s.faceSel?.clear(); }
}

/** Drop volatile observations even for sources which were already removed. */
export function resetPeople(sources: Source[], preferences: Preference[] = []) {
  for (const source of sources) if (isPeople(source)) setTrackingMode(source, 'off');
  production.reset(preferences);
}
