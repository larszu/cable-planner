// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
import { t } from '../../i18n';
import { AvHistory } from './avhistory';
import { readAvTone } from '../../../server/avcode.mjs';
// A/V offset from a flash (luma step in the picture) and a beep (1 kHz burst in the sound),
// both stamped with the presentation timestamps (PTS) of the same ffmpeg process
// (bridge protocol 2). Signal pair: test pattern “A/V-Sync” + generator “A/V-Sync-Piep”,
// or any clapper/flash-and-beep source.
//
// Sign convention and limits after ITU-R BT.1359-1 (1998, opened as PDF):
//   “a positive value indicates that sound is advanced with respect to vision” (Note 1),
//   detectability about +45 ms … −125 ms, acceptability about +90 ms … −185 ms
//   (considering g, Appendix 1 §3); overall chain tolerance +90/−185 ms (recommends 2);
//   image source → final programme selection +25/−100 ms (recommends 3); final selection
//   → transmitter input +22.5/−30 ms (recommends 4).
// offset = t(flash) − t(beep): the beep comes first → positive → sound advanced.
//
// Resolution: the flash is only seen at frame instants. The onset is interpolated
// linearly between the last dark and the first bright frame (a partly exposed frame lands
// in between), which is an estimate; the uncertainty stays about ±½ frame (20 ms at 25 fps).
// The beep onset is found to about 1 ms (band-pass 1 kHz, envelope in 1 ms blocks).
//
// Second counter (#236, server/avcode.mjs): the pattern shows the Unix second of its flash as a
// row of cells, the generator sends it as FSK after the beep. A flash and a beep with the same
// value belong together whatever their distance (up to ±30 s); without values the nearest beep
// within ±0.5 s is taken, as before. The same values put several paths of one service on one
// time axis (pathDelays), and a detector per channel or AES pair measures each group.

export interface AvPair { at: number; offsetMs: number }
export interface AvResult {
  pairs: AvPair[];
  /** median of the last pairs in ms (null without pairs) */
  medianMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  /** frame duration of the video in ms (resolution of the flash) */
  frameMs: number | null;
  flashes: number;
  beeps: number;
  /** why nothing can be measured (e.g. no timestamps) */
  problem: string;
  /** last second-counter values read from picture and sound (#236; null: none seen) */
  videoCode?: number | null;
  audioCode?: number | null;
}

export type AvRating = 'undetectable' | 'acceptable' | 'unacceptable';
export const BT1359 = {
  detect: [-125, 45] as const, accept: [-185, 90] as const,
  source: [-100, 25] as const, distribution: [-30, 22.5] as const,
};

/** Rating of an offset (ms, BT.1359 sign) against the thresholds of BT.1359-1. */
export function rateAv(ms: number): AvRating {
  if (ms >= BT1359.detect[0] && ms <= BT1359.detect[1]) return 'undetectable';
  if (ms >= BT1359.accept[0] && ms <= BT1359.accept[1]) return 'acceptable';
  return 'unacceptable';
}
export const AV_RATING_TEXT: Record<AvRating, string> = {
  undetectable: t('audio.av.undetectable'),
  acceptable: t('audio.av.acceptable'),
  unacceptable: t('audio.av.unacceptable'),
};

const HIST = 64;
/** a flash with a counter value pairs with the beep of the same value up to this far apart (s) */
const CODE_SPAN = 30;
/** pairs without both counter values wait this long (s of PTS) for a value to arrive */
const CODE_WAIT = 1.5;

/** A flash or a beep: PTS (s), counter value of the second code (#236), wall-clock arrival (ms). */
export interface AvEvent { t: number; code: number | null; wall: number }
export type AvGroupMode = 'mix' | 'pair' | 'channel';
export interface AvGroupResult { channels: number[]; medianMs: number | null; pairs: number; beeps: number }

/**
 * Beep onsets (1 kHz burst) in one mono signal, refined to about 1 ms, with the second counter
 * sent after the beep (server/avcode.mjs) read from the raw signal 0.56 s later.
 */
export class BeepDetector {
  readonly fs: number;
  readonly beeps: AvEvent[] = [];
  private bp: { b0: number; b2: number; a1: number; a2: number; x1: number; x2: number; y1: number; y2: number };
  private blk = 0;
  private blkMax = 0;
  private blkT = 0;
  private env: { t: number; m: number }[] = [];
  private blockLen: number;
  private pending: { t: number; wait: number } | null = null;
  private quietSince = -Infinity;
  /** ring of the last band-passed magnitudes (≈85 ms at 48 kHz) with their times */
  private sv = new Float32Array(4096);
  private st = new Float64Array(4096);
  private sp = 0;
  private ref = { peak: 0, floor: 0, at: 0 };
  /** raw samples for the counter (≈1.4 s at 48 kHz) and the samples seen so far */
  private raw = new Float32Array(65536);
  private count = 0;
  private codeAt: { beep: AvEvent; index: number }[] = [];
  /** wall time of the current block's end and its PTS (set by the meter before each block) */
  wallEnd = 0;
  ptsEnd = 0;
  onBeep: () => void = () => {};

  constructor(fs: number) {
    this.fs = fs;
    // RBJ band-pass (constant 0 dB peak), 1 kHz, Q = 2
    const w = (2 * Math.PI * 1000) / fs, al = Math.sin(w) / (2 * 2), a0 = 1 + al;
    this.bp = { b0: al / a0, b2: -al / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
    this.blockLen = Math.max(1, Math.round(fs / 1000));
  }

  push(x: number, t: number) {
    const f = this.bp;
    this.raw[this.count & 65535] = x;
    const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
    f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y;
    const a = Math.abs(y);
    this.sv[this.sp] = a; this.st[this.sp] = t; this.sp = (this.sp + 1) & 4095;
    this.count++;
    if (this.blk === 0) this.blkT = t;
    if (a > this.blkMax) this.blkMax = a;
    if (++this.blk >= this.blockLen) this.block();
    const c = this.codeAt[0];
    if (c && this.count >= c.index + Math.ceil(0.56 * this.fs)) {
      this.codeAt.shift();
      const n = Math.ceil(0.56 * this.fs), win = new Float32Array(n);
      for (let i = 0; i < n; i++) win[i] = this.raw[(c.index + i) & 65535];
      c.beep.code = readAvTone(win, 0, this.fs);
      if (c.beep.code !== null) this.onBeep();
    }
  }

  private block() {
    const E = this.env;
    E.push({ t: this.blkT, m: this.blkMax });
    this.blk = 0; this.blkMax = 0;
    while (E.length > 2000) E.shift();
    if (E.length < 200) return;
    // reference levels over the last 2 s (updated every 50 ms): peak and a low percentile as the floor
    if (++this.ref.at >= 50) {
      this.ref.at = 0;
      let pk = 0;
      for (const e of E) if (e.m > pk) pk = e.m;
      const sorted = E.map((e) => e.m).sort((a, b) => a - b);
      this.ref.peak = pk; this.ref.floor = sorted[Math.floor(sorted.length * 0.2)];
    }
    const peak = Math.max(this.ref.peak, E[E.length - 1].m), floor = this.ref.floor;
    const hiThr = Math.max(peak * 0.25, floor * 6), loThr = Math.max(peak * 0.08, floor * 2);
    const cur = E[E.length - 1];
    if (peak < 1e-4 || peak < floor * 10) return; // no clear beep above the noise
    if (cur.m < loThr) { if (this.quietSince === -Infinity) this.quietSince = cur.t; }
    else if (cur.m >= hiThr && this.quietSince !== -Infinity && cur.t - this.quietSince > 0.2 && !this.pending) {
      this.pending = { t: cur.t, wait: 10 };
      this.quietSince = -Infinity;
      return;
    } else if (cur.m >= loThr) this.quietSince = -Infinity;
    // 10 ms after the onset block: refine to the first sample above 30 % of the burst amplitude
    if (this.pending && --this.pending.wait <= 0) {
      const t0 = this.pending.t;
      let amp = 0;
      for (let j = E.length - 1; j >= 0 && E[j].t >= t0; j--) amp = Math.max(amp, E[j].m);
      const from = t0 - 0.002;
      let t = t0, index = this.count - 1;
      for (let j = 0; j < 4096; j++) {
        const q = (this.sp + j) & 4095;
        if (this.st[q] >= from && this.sv[q] >= amp * 0.3) { t = this.st[q]; index = this.count - 4096 + j; break; }
      }
      this.pending = null;
      const last = this.beeps[this.beeps.length - 1];
      if (last === undefined || t - last.t > 0.3) {
        const beep: AvEvent = { t, code: null, wall: this.wallEnd - (this.ptsEnd - t) * 1000 };
        this.beeps.push(beep);
        if (this.beeps.length > HIST) this.beeps.shift();
        this.codeAt.push({ beep, index });
        this.onBeep();
      }
    }
  }
}

/**
 * Pairs flashes and beeps: by equal counter value when both have one (any offset up to ±30 s),
 * else – once CODE_WAIT has passed – the nearest beep within ±0.5 s whose value does not
 * contradict. `done` holds the flash times already paired.
 */
export function matchAv(flashes: AvEvent[], beeps: AvEvent[], latest: number, done: Set<number>): { flash: AvEvent; beep: AvEvent }[] {
  const out: { flash: AvEvent; beep: AvEvent }[] = [];
  const used = new Set<AvEvent>();
  for (const v of flashes) {
    if (done.has(v.t)) continue;
    let best: AvEvent | null = null;
    if (v.code !== null) best = beeps.find((b) => b.code === v.code && !used.has(b) && Math.abs(b.t - v.t) < CODE_SPAN) ?? null;
    if (!best) {
      for (const a of beeps) {
        if (used.has(a) || Math.abs(v.t - a.t) >= 0.5 || (a.code !== null && v.code !== null && a.code !== v.code)) continue;
        if (best === null || Math.abs(v.t - a.t) < Math.abs(v.t - best.t)) best = a;
      }
      // a value may still come (picture: the frames after the flash; sound: 0.56 s after the beep)
      if (best && latest - Math.max(v.t, best.t) < CODE_WAIT) continue;
    }
    if (!best) continue;
    used.add(best);
    out.push({ flash: v, beep: best });
  }
  return out;
}

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

export class AvSyncMeter {
  readonly fs: number;
  private flashes: AvEvent[] = [];
  readonly pairs: AvPair[] = [];
  private done = new Set<number>();
  // video
  private lumas: { t: number; y: number }[] = [];
  private frameDt: number[] = [];
  private latest = -Infinity;
  /** the mix of all channels */
  private main: BeepDetector;
  /** per channel group (#236): detectors and their pairs */
  private groupMode: AvGroupMode = 'mix';
  private groups: { channels: number[]; det: BeepDetector; pairs: number[]; done: Set<number> }[] = [];
  /** counter value → wall-clock arrival of its flash and beep (several paths on one time axis) */
  readonly codeLog = new Map<number, { audio?: number; video?: number }>();
  /** last counter values read */
  lastVideoCode: number | null = null;
  lastAudioCode: number | null = null;
  noPts = false;
  version = 0;
  /** long-run history of every pair (#236); survives reset(), cleared with history.reset() */
  readonly history = new AvHistory();
  /** wall clock for the history (tests replace it) */
  now = () => Date.now();

  constructor(fs: number) {
    this.fs = fs;
    this.main = new BeepDetector(fs);
    this.main.onBeep = () => this.pair();
  }

  reset() { this.flashes = []; this.main.beeps.length = 0; this.pairs.length = 0; this.done.clear(); for (const g of this.groups) { g.pairs.length = 0; g.done.clear(); g.det.beeps.length = 0; } this.version++; }

  /** Flash and beep onsets found so far (PTS in s, newest last): ancillary sync pairs its events with them (#235). */
  marks(): { flashes: readonly number[]; beeps: readonly number[] } { return { flashes: this.flashes.map((f) => f.t), beeps: this.main.beeps.map((b) => b.t) }; }

  /** Measure per channel group as well (#236): 'mix' = all channels together only. */
  setGroups(mode: AvGroupMode, channels: number) {
    if (mode === this.groupMode && (mode === 'mix' || this.groups.reduce((n, g) => n + g.channels.length, 0) === channels)) return;
    this.groupMode = mode;
    const sets: number[][] = mode === 'channel' ? Array.from({ length: channels }, (_, c) => [c])
      : mode === 'pair' ? Array.from({ length: Math.ceil(channels / 2) }, (_, p) => [2 * p, 2 * p + 1].filter((c) => c < channels)) : [];
    this.groups = sets.map((channels) => {
      const det = new BeepDetector(this.fs);
      const g = { channels, det, pairs: [] as number[], done: new Set<number>() };
      det.onBeep = () => this.pairGroup(g);
      return g;
    });
    this.version++;
  }

  /** One picture: PTS in s, mean luma 0…1 and the counter value read from it (null: none). */
  pushVideo(pts: number, luma: number, code: number | null = null) {
    if (!Number.isFinite(pts)) { this.noPts = true; return; }
    this.latest = Math.max(this.latest, pts);
    if (code !== null) {
      this.lastVideoCode = code;
      // the counter stands in the frames after its flash: give it to the last flash without one
      const f = this.flashes[this.flashes.length - 1];
      if (f && f.code === null && pts > f.t && pts - f.t < 1) { f.code = code; this.pair(); }
    }
    const L = this.lumas;
    const prev = L[L.length - 1];
    if (prev && pts <= prev.t) { if (pts < prev.t - 1) L.length = 0; else return; } // restart / duplicate
    if (prev) { this.frameDt.push(pts - prev.t); if (this.frameDt.length > 50) this.frameDt.shift(); }
    L.push({ t: pts, y: luma });
    while (L.length && pts - L[0].t > 2) L.shift();
    if (L.length < 3 || !prev) return;
    let lo = Infinity, hi = -Infinity;
    for (const f of L) { if (f.y < lo) lo = f.y; if (f.y > hi) hi = f.y; }
    if (hi - lo < 0.2) return; // no flash in the last 2 s
    const thr = (lo + hi) / 2;
    if (prev.y < thr && luma >= thr) {
      // exposure model: a frame integrates the light over its whole duration, PTS = start of
      // the exposure. A partly bright frame tells where in it the flash began.
      // Only for neighbouring frames: with frames missing in between (busy machine) the flash would be
      // spread over the whole gap, tens of ms too early; then it began at this frame, as far as we know.
      const frame = median(this.frameDt)!, dt = pts - prev.t, next = dt < 1.5 * frame;
      const ep = (prev.y - lo) / (hi - lo), ec = Math.min(1, (luma - lo) / (hi - lo));
      const t = next && ep > 0.05 ? prev.t + (1 - ep) * dt : pts + (1 - ec) * Math.min(dt, frame);
      const last = this.flashes[this.flashes.length - 1];
      if (last === undefined || t - last.t > 0.3) {
        this.flashes.push({ t, code: null, wall: this.now() - (pts - t) * 1000 });
        if (this.flashes.length > HIST) this.flashes.shift();
        this.pair();
      }
    }
  }

  /** Planar audio, n frames; `pts0` = PTS of the first frame in s (NaN if unknown). */
  pushAudio(chs: ArrayLike<number>[], n: number, pts0: number) {
    if (!Number.isFinite(pts0)) { this.noPts = true; return; }
    const k = chs.length, dt = 1 / this.fs;
    const ptsEnd = pts0 + n * dt, wallEnd = this.now();
    this.main.ptsEnd = ptsEnd; this.main.wallEnd = wallEnd;
    for (const g of this.groups) { g.det.ptsEnd = ptsEnd; g.det.wallEnd = wallEnd; }
    for (let i = 0; i < n; i++) {
      let x = 0;
      for (let c = 0; c < k; c++) x += chs[c][i];
      const t = pts0 + i * dt;
      this.main.push(x / k, t);
      for (const g of this.groups) {
        let y = 0;
        for (const c of g.channels) y += chs[c]?.[i] ?? 0;
        g.det.push(y / g.channels.length, t);
      }
    }
    this.latest = Math.max(this.latest, ptsEnd);
    this.pair();
  }

  /** Pair every new flash with its beep (matchAv). */
  private pair() {
    for (const { flash, beep } of matchAv(this.flashes, this.main.beeps, this.latest, this.done)) {
      this.done.add(flash.t);
      const ms = (flash.t - beep.t) * 1000;
      this.pairs.push({ at: flash.t, offsetMs: ms });
      this.history.add(this.now(), ms);
      if (this.pairs.length > HIST) this.pairs.shift();
      if (flash.code !== null && flash.code === beep.code) this.log(flash.code, beep.wall, flash.wall);
      this.version++;
    }
    const b = this.main.beeps[this.main.beeps.length - 1];
    if (b?.code !== null && b?.code !== undefined) { this.lastAudioCode = b.code; this.log(b.code, b.wall, undefined); }
    if (this.done.size > 4 * HIST) { const keep = new Set(this.flashes.map((f) => f.t)); for (const x of this.done) if (!keep.has(x)) this.done.delete(x); }
  }

  private pairGroup(g: (typeof this.groups)[number]) {
    for (const { flash, beep } of matchAv(this.flashes, g.det.beeps, this.latest, g.done)) {
      g.done.add(flash.t);
      g.pairs.push((flash.t - beep.t) * 1000);
      if (g.pairs.length > HIST) g.pairs.shift();
      this.version++;
    }
  }

  private log(code: number, audio: number | undefined, video: number | undefined) {
    const e = this.codeLog.get(code) ?? {};
    if (audio !== undefined) e.audio ??= audio;
    if (video !== undefined) e.video ??= video;
    this.codeLog.delete(code); this.codeLog.set(code, e);
    while (this.codeLog.size > 600) this.codeLog.delete(this.codeLog.keys().next().value!);
  }

  /** Results per channel group (empty in 'mix' mode). */
  groupResults(last = 10): AvGroupResult[] {
    for (const g of this.groups) this.pairGroup(g);
    return this.groups.map((g) => ({ channels: g.channels, medianMs: median(g.pairs.slice(-last)), pairs: g.pairs.length, beeps: g.det.beeps.length }));
  }

  result(last = 10): AvResult {
    const p = this.pairs.slice(-last).map((x) => x.offsetMs).sort((a, b) => a - b);
    const dts = [...this.frameDt].sort((a, b) => a - b);
    return {
      pairs: this.pairs.slice(),
      medianMs: p.length ? p[p.length >> 1] : null,
      minMs: p.length ? p[0] : null,
      maxMs: p.length ? p[p.length - 1] : null,
      frameMs: dts.length ? dts[dts.length >> 1] * 1000 : null,
      flashes: this.flashes.length,
      beeps: this.main.beeps.length,
      problem: this.noPts ? t('audio.av.noPts') : '',
      videoCode: this.lastVideoCode, audioCode: this.lastAudioCode,
    };
  }
}

/** One path of a service for the common time axis (#236). */
export interface AvPath { name: string; log: Map<number, { audio?: number; video?: number }> }
export interface AvPathDelay { name: string; audioMs: number | null; videoMs: number | null; codes: number }

/**
 * Delay of every path against the reference path: median over the counter values both have seen
 * of (arrival here − arrival of the reference), for sound and picture. Arrival = wall clock of this
 * computer when the beep or flash came in, so the paths are compared on one time axis whatever
 * their own time stamps are.
 */
export function pathDelays(ref: AvPath, paths: AvPath[]): AvPathDelay[] {
  return paths.map((p) => {
    const da: number[] = [], dv: number[] = [];
    for (const [code, e] of p.log) {
      const r = ref.log.get(code);
      if (!r) continue;
      if (e.audio !== undefined && r.audio !== undefined) da.push(e.audio - r.audio);
      if (e.video !== undefined && r.video !== undefined) dv.push(e.video - r.video);
    }
    return { name: p.name, audioMs: median(da.slice(-30)), videoMs: median(dv.slice(-30)), codes: Math.max(da.length, dv.length) };
  });
}
