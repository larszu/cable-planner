// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Audio panels, drawn with Canvas 2D into the panel overlay:
//   audio-meter     sample peak / true peak per channel + M, S, I on the EBU +9/+18 scale
//   audio-loudness  M and S over time with the target band
//   audio-spectrum  FFT spectrum, logarithmic frequency axis, slope, third-octave bands
//   audio-phase     goniometer (M/S, mono vertical) + correlation meter
//   audio-check     ident recognition (dsp/ident.ts) and A/V offset (dsp/avsync.ts, BT.1359)
//   audio-surround, audio-field, audio-spl, audio-rta: soundPanels.ts; audio-room: roomPanel.ts
// plus drawAudioBar(), the compact level bar on picture panels.
// Scales after EBU Tech 3341 p6–7: EBU +9 = −18 … +9 LU, EBU +18 = −36 … +18 LU,
// 0 LU = −23 LUFS, one decimal, unit always shown.

import { TP_MARK, type AudioAnalysis } from './analysis';
import { spectrumDb, thirdOctaveBands, thirdOctaveCentres, tiltDb } from './dsp/fft';
import { toDb } from './dsp/truepeak';
import { AV_RATING_TEXT, BT1359, pathDelays, rateAv, type AvGroupMode } from './dsp/avsync';
import { burstName, type S337Burst } from './dsp/s337';
import { sadmLine } from '../../server/sadm.mjs';
import { avCalibration } from './avcal';
import type { Weighting } from './dsp/weighting';
import type { TimeWeighting } from './dsp/spl';
import { lang, t } from '../i18n';
import { BAD, FONT, GRID, GRID_DIM, LABEL, OK, TEXT, WARN, dec, empty, fmt1, say, say as sayAria, trim0, type Box } from './draw';
import { ballisticDb, type Ballistic } from './dsp/ballistics';
import { resolveChannelMap } from './channelMap';
import { drawField, drawRta, drawSpl, drawSurround } from './soundPanels';
import { drawRoom } from './roomPanel';

export { dec, fmt1 };

export interface AudioPanelOptions {
  scale?: 'ebu9' | 'ebu18';
  /** relative scale in LU instead of LUFS */
  rel?: boolean;
  target?: 'r128' | 's1' | 's2';
  /** history span in minutes */
  span?: number;
  fft?: number;
  tilt?: number;
  bands?: boolean;
  chan?: 'mid' | 'l' | 'r' | 'lr';
  floor?: number;
  smooth?: number;
  zoom?: number;
  corrMs?: number;
  /** own channel names, comma separated, in stream order; empty entries keep the layout name (#183) */
  labels?: string;
  /** level meter display: sample peak (default), VU (IEC 60268-17), PPM Type I (DIN) or IIa (BBC/EBU), IEC 60268-10 (#183) */
  ballistic?: Ballistic;
  /** channel routing: slot k of the layout shows stream channel map[k], e.g. "1,2,5,6,3,4"; empty = as streamed (#183) */
  map?: string;
  /** stereo field: rotation of the 3D view in degrees, band width 1/1 or 1/3 octave (#186) */
  yaw?: number;
  fieldFrac?: number;
  /** sound level / RTA: input channel (0-based), frequency weighting, time weighting (#187) */
  ch?: number;
  weight?: Weighting;
  time?: TimeWeighting;
  /** dB SPL of a full-scale sine (0 dBFS, AES17); 0 = uncalibrated */
  cal?: number;
  /** L_eq period in minutes; 0 = since the reset */
  leqMin?: number;
  /** RTA: 1/b octave, weighting of the level axis, linear frequency axis, falling peaks, snapshots */
  frac?: number;
  rtaWeight?: Weighting;
  xlin?: boolean;
  peakFall?: boolean;
  snaps?: RtaSnapshot[];
  /** Audio-Prüfung (#236): A/V per channel group, view (one source / several paths), reference path name */
  avGroups?: AvGroupMode;
  avView?: 'offset' | 'paths';
  avRef?: string;
  /** room meter (#234): loudspeaker layout, 'auto' = from the stream */
  room?: 'auto' | '7.1.4' | '9.1.6' | '22.2';
}

/** Stored RTA curve: band centres and levels in dB re full scale, Z-weighted, without calibration. */
export interface RtaSnapshot { name: string; at: number; f: number[]; db: number[]; on?: boolean }

export const AUDIO_DEFAULTS: Required<AudioPanelOptions> = {
  ballistic: 'peak', map: '', scale: 'ebu9', rel: false, target: 'r128', span: 5, fft: 8192, tilt: 0, bands: false, chan: 'lr', floor: -100, smooth: 0.5, zoom: 0, corrMs: 600,
  labels: '', yaw: 30, fieldFrac: 3, ch: 0, weight: 'A', time: 'F', cal: 0, leqMin: 30, frac: 3, rtaWeight: 'Z', xlin: false, peakFall: true, snaps: [],
  avGroups: 'mix', avView: 'offset', avRef: '', room: 'auto',
};

/** Channel names with the panel's own labels applied (#183). */
export function channelNames(a: AudioAnalysis, labels: string): string[] {
  const own = labels.split(',').map((x) => x.trim());
  return a.names.map((n, i) => own[i] || n);
}

export const TARGET = -23; // LUFS, EBU R 128
export const TARGETS: Record<Required<AudioPanelOptions>['target'], { label: string; hint: string; maxS?: number }> = {
  r128: { label: 'EBU R 128: −23 LUFS, ±1 LU live, ≤ −1 dBTP', hint: 'R 128' },
  s1: { label: t('audio.tgt.s1'), hint: 'R 128 s1', maxS: -18 },
  s2: { label: t('audio.tgt.s2'), hint: 'R 128 s2' },
};
const TP_MAX = -1;
const ALIGN = -18; // EBU R 68

const signed = (v: number) => (v > 0.05 ? `+${fmt1(v)}` : fmt1(v));

function scaleRange(o: Required<AudioPanelOptions>): [number, number] {
  return o.scale === 'ebu18' ? [TARGET - 36, TARGET + 18] : [TARGET - 18, TARGET + 9];
}
/** Loudness value as text: LUFS or LU relative to −23 LUFS. */
export function loudText(v: number, rel: boolean) {
  if (!Number.isFinite(v)) return rel ? '– LU' : '– LUFS';
  return rel ? `${signed(v - TARGET)} LU` : `${fmt1(v)} LUFS`;
}

export function drawAudioPanel(ctx: CanvasRenderingContext2D, scope: string, a: AudioAnalysis | null, w: number, h: number, opts: AudioPanelOptions | undefined, emptyText: string, key: object) {
  const o = { ...AUDIO_DEFAULTS, ...opts };
  if (!a) { empty(ctx, w, h, emptyText); return; }
  ctx.save();
  if (scope === 'audio-meter') drawMeter(ctx, a, { x: 0, y: 0, w, h }, o);
  else if (scope === 'audio-loudness') drawHistory(ctx, a, { x: 0, y: 0, w, h }, o);
  else if (scope === 'audio-spectrum') drawSpectrum(ctx, a, { x: 0, y: 0, w, h }, o, key);
  else if (scope === 'audio-phase') drawPhase(ctx, a, { x: 0, y: 0, w, h }, o);
  else if (scope === 'audio-check') drawCheck(ctx, a, { x: 0, y: 0, w, h }, o);
  else if (scope === 'audio-surround') drawSurround(ctx, a, { x: 0, y: 0, w, h }, o, TARGETS[o.target].hint);
  else if (scope === 'audio-field') drawField(ctx, a, { x: 0, y: 0, w, h }, o, key);
  else if (scope === 'audio-spl') drawSpl(ctx, a, { x: 0, y: 0, w, h }, o, key);
  else if (scope === 'audio-rta') drawRta(ctx, a, { x: 0, y: 0, w, h }, o, key);
  else if (scope === 'audio-room') drawRoom(ctx, a, { x: 0, y: 0, w, h }, o);
  ctx.restore();
  if (a.stale) {
    ctx.font = FONT; ctx.fillStyle = WARN; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(t('audio.noInput'), w - 8, 6);
  }
}

// ---------------------------------------------------------------- meter

function drawMeter(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box, o: Required<AudioPanelOptions>) {
  const L = a.loud, lv = a.level, n = a.channels;
  const pad = 8, top = n > 2 ? 36 : 22, bottom = 34;
  const textW = Math.min(220, Math.max(150, b.w * 0.34));
  const avail = b.w - textW - pad * 3;
  const peakW = Math.max(60, Math.min(avail * 0.55, 30 + n * 26));
  const loudW = Math.max(70, avail - peakW);
  const hPlot = b.h - top - bottom;
  // --- peak meters: dBFS −60 … 0
  const pk: Box = { x: b.x + pad + 26, y: b.y + top, w: peakW - 26, h: hPlot };
  const lo = -60, hi = 0;
  const yDb = (d: number) => pk.y + pk.h - ((Math.max(lo, Math.min(hi, d)) - lo) / (hi - lo)) * pk.h;
  ctx.font = FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let d = lo; d <= hi; d += 6) {
    const y = yDb(d);
    ctx.strokeStyle = GRID_DIM; ctx.beginPath(); ctx.moveTo(pk.x, y + 0.5); ctx.lineTo(pk.x + pk.w, y + 0.5); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.fillText(trim0(fmt1(d)), pk.x - 4, y);
  }
  for (const [d, c, mark] of [[ALIGN, OK, '−18'], [TP_MAX, BAD, '−1']] as const) {
    const y = yDb(d);
    ctx.strokeStyle = c; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(pk.x - 2, y + 0.5); ctx.lineTo(pk.x + pk.w, y + 0.5); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = c; ctx.textAlign = 'left'; ctx.fillText(mark, pk.x + pk.w + 2, y); ctx.textAlign = 'right';
  }
  // up to 16 channels as before; more (2110-30 / MADI, up to 64, #234) get narrower bars and
  // a label on every k-th bar so they still fit the panel
  const gap = n > 16 ? 1 : 4;
  const bw = Math.max(n > 16 ? 1 : 4, Math.min(22, (pk.w - 4) / n - gap));
  const every = n > 16 ? Math.max(1, Math.ceil(16 / (bw + gap))) : 1;
  const names = channelNames(a, o.labels);
  const map = resolveChannelMap(o.map, n);
  const bank = o.ballistic === 'peak' ? null : a.ballistic(o.ballistic);
  // AES3 pairs 1/2, 3/4, … above the bars of multichannel streams (each AES3 signal carries two
  // channels); with very many narrow bars (> 16) only where a pair label still fits
  if (n > 2 && (n <= 16 || 2 * (bw + gap) >= 22)) {
    ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    for (let c = 0; c < n; c += 2) {
      const x0 = pk.x + 3 + c * (bw + gap), x1 = pk.x + 3 + Math.min(n - 1, c + 1) * (bw + gap) + bw;
      ctx.strokeStyle = GRID_DIM; ctx.beginPath(); ctx.moveTo(x0, pk.y - 22.5); ctx.lineTo(x1, pk.y - 22.5); ctx.stroke();
      ctx.fillStyle = '#8a9098'; ctx.fillText(c + 1 < n ? `${c + 1}/${c + 2}` : String(c + 1), (x0 + x1) / 2, pk.y - 24);
    }
  }
  const said: string[] = [];
  for (let c = 0; c < n; c++) {
    const x = pk.x + 3 + c * (bw + gap);
    const sc = map[c];
    const sp = bank ? ballisticDb(bank.value(sc)) : toDb(lv.peakOver(sc, 100)), tp = toDb(lv.truePeakOver(sc, 100)), hold = toDb(lv.truePeakOver(sc, 3000));
    said.push(`${names[c]} ${fmt1(sp)} dBFS`);
    ctx.fillStyle = '#15181c'; ctx.fillRect(x, pk.y, bw, pk.h);
    // segments by colour: green below −18, amber up to −1, red above
    const seg = (from: number, to: number, col: string) => {
      if (sp <= from) return;
      const y0 = yDb(Math.min(sp, to)), y1 = yDb(from);
      ctx.fillStyle = col; ctx.fillRect(x, y0, bw, y1 - y0);
    };
    seg(lo, ALIGN, '#3fa55a'); seg(ALIGN, TP_MAX, '#d6a23a'); seg(TP_MAX, hi, BAD);
    if (Number.isFinite(tp)) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x, yDb(tp) - 1, bw, 2); }
    if (Number.isFinite(hold)) { ctx.fillStyle = hold > TP_MAX ? BAD : '#cfd3d8'; ctx.fillRect(x, yDb(hold) - 0.5, bw, 1); }
    ctx.fillStyle = TEXT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    if (c % every === 0) ctx.fillText(names[c] ?? String(c + 1), x + bw / 2, pk.y + pk.h + 4);
    const mtp = toDb(lv.maxTP[sc]);
    if (bw >= 20 || n === 1) {
      ctx.fillStyle = mtp > TP_MAX ? BAD : TEXT; ctx.textBaseline = 'bottom';
      ctx.fillText(Number.isFinite(mtp) ? fmt1(mtp).replace(/,\d$/, '') : '–', x + bw / 2, pk.y - 4);
    }
    if (lv.clips[sc]) { ctx.fillStyle = BAD; ctx.fillRect(x, pk.y - 20, bw, 4); }
  }
  say(ctx, [t(`audio.bal.${o.ballistic}`), ...said]);
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(o.ballistic === 'peak' ? 'dBFS' : `dBFS · ${t(`audio.bal.short.${o.ballistic}`)}`, b.x + pad, b.y + b.h - 12, pk.x + pk.w - b.x - pad + 20);

  // --- loudness bars M, S, I on the EBU scale
  const lb: Box = { x: pk.x + pk.w + 30 + 26, y: b.y + top, w: loudW - 56, h: hPlot };
  const [s0, s1] = scaleRange(o);
  const yL = (v: number) => lb.y + lb.h - ((Math.max(s0, Math.min(s1, v)) - s0) / (s1 - s0)) * lb.h;
  const stepLU = o.scale === 'ebu18' ? 6 : 3;
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let v = s0; v <= s1 + 1e-9; v += stepLU) {
    const y = yL(v);
    ctx.strokeStyle = Math.abs(v - TARGET) < 1e-6 ? GRID : GRID_DIM;
    ctx.beginPath(); ctx.moveTo(lb.x, y + 0.5); ctx.lineTo(lb.x + lb.w, y + 0.5); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.fillText(o.rel ? trim0(signed(v - TARGET)) : String(Math.round(v)).replace('-', '−'), lb.x - 4, y);
  }
  // target band ±1 LU
  ctx.fillStyle = 'rgba(140, 255, 158, 0.10)';
  ctx.fillRect(lb.x, yL(TARGET + 1), lb.w, yL(TARGET - 1) - yL(TARGET + 1));
  const maxS = TARGETS[o.target].maxS;
  if (maxS !== undefined) { ctx.strokeStyle = WARN; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(lb.x, yL(maxS) + 0.5); ctx.lineTo(lb.x + lb.w, yL(maxS) + 0.5); ctx.stroke(); ctx.setLineDash([]); }
  const I = L.integrated;
  const bars: [string, number, number][] = [['M', L.momentary, L.maxM], ['S', L.shortTerm, L.maxS], ['I', I, NaN]];
  const gw = lb.w / bars.length;
  bars.forEach(([name, v, mx], i) => {
    const bw2 = Math.min(gw * 0.64, 44), x = lb.x + i * gw + (gw - bw2) / 2;
    ctx.fillStyle = '#15181c'; ctx.fillRect(x, lb.y, bw2, lb.h);
    if (Number.isFinite(v) && v > s0) {
      const col = name === 'I' ? (Math.abs(v - TARGET) <= 1 ? '#3fa55a' : '#d6a23a') : v > TARGET + 1 ? '#d6a23a' : '#3f8fd6';
      ctx.fillStyle = col; ctx.fillRect(x, yL(v), bw2, lb.y + lb.h - yL(v));
    }
    if (Number.isFinite(mx) && mx > s0) { ctx.fillStyle = '#cfd3d8'; ctx.fillRect(x, yL(mx) - 0.5, bw2, 1); }
    ctx.fillStyle = TEXT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(name, x + bw2 / 2, lb.y + lb.h + 4);
  });
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(`${o.scale === 'ebu18' ? 'EBU +18' : 'EBU +9'} · ${o.rel ? 'LU' : 'LUFS'}`, lb.x, b.y + b.h - 12);

  // --- numbers
  const tx = b.x + b.w - textW - pad, ty = b.y + 8;
  const lra = L.lra, secs = L.measuredSeconds, maxTP = toDb(Math.max(...lv.maxTP));
  const rows: [string, string, string?][] = [
    ['M', loudText(L.momentary, o.rel)],
    ['S', loudText(L.shortTerm, o.rel), maxS !== undefined && L.shortTerm > maxS ? WARN : undefined],
    ['I', loudText(I, o.rel) + (L.paused ? ' ⏸' : ''), Number.isFinite(I) ? (Math.abs(I - TARGET) <= 1 ? OK : WARN) : undefined],
    ['LRA', `${fmt1(lra)} LU${lra !== null && secs < 60 ? t('audio.m.unstable') : ''}`, lra !== null && secs < 60 ? '#8a9098' : undefined],
    ['Max M', loudText(L.maxM, o.rel)],
    ['Max S', loudText(L.maxS, o.rel), maxS !== undefined && L.maxS > maxS ? BAD : undefined],
    ['Max TP', `${fmt1(maxTP)} dBTP`, maxTP > TP_MAX ? BAD : undefined],
    ['PLR', Number.isFinite(I) && Number.isFinite(maxTP) ? `${fmt1(maxTP - I)} dB` : '– dB'],
    ['PSR', `${fmt1(a.psr)} dB`],
    [t('audio.m.time'), `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}${L.paused ? t('audio.m.paused') : ''}`],
  ];
  const clips = lv.clips.reduce((s, c) => s + c, 0);
  if (clips) rows.push(['Clip', t('audio.m.clips', { n: clips }), BAD]);
  if (a.gaps) rows.push([t('audio.m.gaps'), t('audio.m.gapsValue', { n: a.gaps }), WARN]);
  if (!a.layoutKnown) rows.push(['Layout', t('audio.m.layoutUnknown'), WARN]);
  const big = Math.max(12, Math.min(22, b.h / 16));
  ctx.textBaseline = 'top';
  let y = ty;
  rows.forEach(([k, v, col], i) => {
    const size = i < 3 ? big : 11;
    ctx.font = `${i < 3 ? 600 : 400} ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#8a9098'; ctx.textAlign = 'left'; ctx.fillText(k, tx, y);
    ctx.fillStyle = col ?? TEXT; ctx.textAlign = 'right'; ctx.fillText(v, tx + textW, y);
    y += size + (i < 3 ? 6 : 4);
  });
  ctx.font = FONT; ctx.fillStyle = '#6b7078'; ctx.textAlign = 'left';
  const lines = [TARGETS[o.target].label, a.label];
  lines.forEach((l, i) => ctx.fillText(l, tx, y + 6 + i * 13, textW));
}

// ---------------------------------------------------------------- loudness history

function drawHistory(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box, o: Required<AudioPanelOptions>) {
  const r: Box = { x: b.x + 44, y: b.y + 10, w: b.w - 56, h: b.h - 34 };
  const [s0, s1] = scaleRange(o);
  const yL = (v: number) => r.y + r.h - ((Math.max(s0, Math.min(s1, v)) - s0) / (s1 - s0)) * r.h;
  ctx.font = FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  const step = o.scale === 'ebu18' ? 6 : 3;
  for (let v = s0; v <= s1 + 1e-9; v += step) {
    const y = yL(v);
    ctx.strokeStyle = Math.abs(v - TARGET) < 1e-6 ? GRID : GRID_DIM;
    ctx.beginPath(); ctx.moveTo(r.x, y + 0.5); ctx.lineTo(r.x + r.w, y + 0.5); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.fillText(o.rel ? trim0(signed(v - TARGET)) : String(Math.round(v)).replace('-', '−'), r.x - 4, y);
  }
  ctx.fillStyle = 'rgba(140, 255, 158, 0.10)';
  ctx.fillRect(r.x, yL(TARGET + 1), r.w, yL(TARGET - 1) - yL(TARGET + 1));
  const maxS = TARGETS[o.target].maxS;
  if (maxS !== undefined) { ctx.strokeStyle = WARN; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(r.x, yL(maxS) + 0.5); ctx.lineTo(r.x + r.w, yL(maxS) + 0.5); ctx.stroke(); ctx.setLineDash([]); }
  const points = Math.round(o.span * 600);
  // time axis
  ctx.textBaseline = 'top';
  const marks = o.span <= 1 ? 6 : o.span <= 5 ? 5 : o.span <= 15 ? 3 : 6;
  for (let i = 0; i <= marks; i++) {
    const x = r.x + (i / marks) * r.w, ago = o.span * (1 - i / marks);
    ctx.strokeStyle = GRID_DIM; ctx.beginPath(); ctx.moveTo(x + 0.5, r.y); ctx.lineTo(x + 0.5, r.y + r.h); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.textAlign = i === 0 ? 'left' : i === marks ? 'right' : 'center';
    ctx.fillText(ago === 0 ? t('audio.h.now') : ago >= 1 ? dec(`−${Math.round(ago * 10) / 10} min`) : `−${Math.round(ago * 60)} s`, x, r.y + r.h + 4);
  }
  const line = (vals: Float32Array, color: string, width: number) => {
    const n = vals.length;
    if (!n) return;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    const cols = Math.max(1, Math.floor(r.w));
    let started = false;
    // one min/max pair per pixel column (points may outnumber pixels)
    for (let c = 0; c < cols; c++) {
      const i0 = Math.floor(((c / cols) * points) - (points - n)), i1 = Math.floor((((c + 1) / cols) * points) - (points - n));
      if (i1 <= 0 || i0 >= n) continue;
      let mn = Infinity, mx = -Infinity;
      for (let i = Math.max(0, i0); i < Math.min(n, Math.max(i1, i0 + 1)); i++) { const v = vals[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
      if (!Number.isFinite(mx)) { started = false; continue; }
      const x = r.x + c + 0.5;
      if (!started) { ctx.moveTo(x, yL(mx)); started = true; } else ctx.lineTo(x, yL(mx));
      if (mn !== mx && Number.isFinite(mn)) ctx.lineTo(x, yL(mn));
    }
    ctx.stroke(); ctx.lineWidth = 1;
  };
  line(a.history('m', points), 'rgba(120, 170, 230, 0.55)', 1);
  line(a.history('s', points), '#8cff9e', 1.5);
  // true-peak overs (> −1 dBTP, EBU R 128): red ticks at the top edge, time of the last one
  const overs = a.tpMarks(points);
  if (overs.length) {
    ctx.fillStyle = BAD;
    for (const m of overs) ctx.fillRect(r.x + (m.i / points) * r.w - 0.5, r.y, 2, 8);
    const last = overs[overs.length - 1];
    ctx.font = FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(t('audio.h.overs', { mark: fmt1(TP_MARK), n: overs.length, time: new Date(last.time).toLocaleTimeString(lang() === 'de' ? 'de-DE' : 'en-GB'), db: fmt1(last.db) }), r.x + r.w - 4, r.y + 10);
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = FONT;
  ctx.fillStyle = 'rgba(120, 170, 230, 0.9)'; ctx.fillText(`M ${loudText(a.loud.momentary, o.rel)}`, r.x + 6, r.y + 4);
  ctx.fillStyle = '#8cff9e'; ctx.fillText(`S ${loudText(a.loud.shortTerm, o.rel)}`, r.x + 130, r.y + 4);
  ctx.fillStyle = TEXT; ctx.fillText(`I ${loudText(a.loud.integrated, o.rel)}`, r.x + 254, r.y + 4);
}

// ---------------------------------------------------------------- spectrum

const smoothState = new WeakMap<object, { key: string; lines: Float32Array[] }>();

function drawSpectrum(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box, o: Required<AudioPanelOptions>, key: object) {
  const r: Box = { x: b.x + 40, y: b.y + 10, w: b.w - 50, h: b.h - 34 };
  const fs = a.fs, fMin = 20, fMax = Math.min(20000, fs / 2);
  const xF = (f: number) => r.x + (Math.log10(f / fMin) / Math.log10(fMax / fMin)) * r.w;
  const top = 0, bot = o.floor;
  const yD = (d: number) => r.y + ((top - Math.max(bot, Math.min(top, d))) / (top - bot)) * r.h;
  ctx.font = FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let d = top; d >= bot; d -= 10) {
    const y = yD(d);
    ctx.strokeStyle = d === ALIGN + 8 ? GRID_DIM : GRID_DIM; ctx.beginPath(); ctx.moveTo(r.x, y + 0.5); ctx.lineTo(r.x + r.w, y + 0.5); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.fillText(String(d).replace('-', '−'), r.x - 4, y);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const f of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
    if (f > fMax) continue;
    const x = xF(f);
    ctx.strokeStyle = f === 1000 ? GRID : GRID_DIM; ctx.beginPath(); ctx.moveTo(x + 0.5, r.y); ctx.lineTo(x + 0.5, r.y + r.h); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x, r.y + r.h + 4);
  }
  const n = Math.min(o.fft, 32768);
  if (a.frames < n) { empty(ctx, b.w, b.h, t('audio.sp.collecting')); return; }
  const chans = o.chan === 'lr' && a.channels >= 2 ? [0, 1] : o.chan === 'r' && a.channels >= 2 ? [1] : o.chan === 'mid' && a.channels >= 2 ? [-1] : [0];
  const colors = chans.length === 2 ? ['rgba(255, 110, 110, 0.9)', 'rgba(110, 200, 255, 0.9)'] : ['#8cff9e'];
  const st = smoothState.get(key);
  const skey = `${n}:${chans.join()}:${o.bands}:${fs}`;
  const prev = st && st.key === skey ? st.lines : null;
  const now: Float32Array[] = [];
  const centres = thirdOctaveCentres(fMin, fMax);
  chans.forEach((c, ci) => {
    let x: Float32Array;
    if (c === -1) { const l = a.latest(0, n), rr = a.latest(1, n); x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (l[i] + rr[i]) / 2; }
    else x = a.latest(c, n);
    let db = spectrumDb(x, 0, n);
    if (o.bands) db = Float32Array.from(thirdOctaveBands(db, fs, centres));
    // smoothing in the power domain
    if (prev?.[ci] && o.smooth > 0) {
      const p = prev[ci];
      for (let i = 0; i < db.length; i++) db[i] = 10 * Math.log10(o.smooth * 10 ** (p[i] / 10) + (1 - o.smooth) * 10 ** (db[i] / 10));
    }
    now.push(db);
    ctx.strokeStyle = colors[ci]; ctx.fillStyle = colors[ci];
    if (o.bands) {
      const bw = (r.w / centres.length) * (chans.length === 2 ? 0.4 : 0.8);
      centres.forEach((f, i) => {
        const v = db[i] + tiltDb(f, o.tilt);
        const x0 = xF(f) - (chans.length === 2 ? (ci === 0 ? bw : 0) : bw / 2);
        ctx.globalAlpha = 0.75; ctx.fillRect(x0, yD(v), bw, r.y + r.h - yD(v)); ctx.globalAlpha = 1;
      });
      return;
    }
    const df = fs / n;
    ctx.lineWidth = 1.2; ctx.beginPath();
    let started = false;
    const cols = Math.floor(r.w);
    for (let px = 0; px < cols; px++) {
      const f0 = fMin * (fMax / fMin) ** (px / cols), f1 = fMin * (fMax / fMin) ** ((px + 1) / cols);
      const k0 = Math.max(1, Math.floor(f0 / df)), k1 = Math.max(k0, Math.min(db.length - 1, Math.floor(f1 / df)));
      let m = -300;
      for (let k = k0; k <= k1; k++) if (db[k] > m) m = db[k];
      const v = m + tiltDb((f0 + f1) / 2, o.tilt);
      const yy = yD(v);
      if (!started) { ctx.moveTo(r.x + px, yy); started = true; } else ctx.lineTo(r.x + px, yy);
    }
    ctx.stroke(); ctx.lineWidth = 1;
  });
  smoothState.set(key, { key: skey, lines: now });
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  const chName = chans.length === 2 ? t('audio.sp.lrColours') : chans[0] === -1 ? '(L+R)/2' : a.names[chans[0]];
  ctx.fillText(`dBFS · FFT ${n} · ${fmt1(fs / n)} Hz/Bin${o.tilt ? t('audio.sp.tilt', { db: fmt1(o.tilt) }) : ''}${o.bands ? ` · ${t('audio.set.bands')}` : ''} · ${chName}`, r.x + 6, r.y + 4);
}

// ---------------------------------------------------------------- goniometer + correlation

function drawPhase(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box, o: Required<AudioPanelOptions>) {
  const barH = 34;
  const size = Math.max(40, Math.min(b.w - 16, b.h - barH - 16));
  const cx = b.x + b.w / 2, cy = b.y + 8 + size / 2, rad = size / 2;
  ctx.strokeStyle = GRID_DIM; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, rad / 2, 0, Math.PI * 2); ctx.stroke();
  // axes: M vertical, S horizontal, L and R diagonals
  ctx.strokeStyle = GRID;
  ctx.beginPath(); ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad); ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy); ctx.stroke();
  ctx.strokeStyle = GRID_DIM; const d = rad * Math.SQRT1_2;
  ctx.beginPath(); ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d); ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d); ctx.stroke();
  ctx.font = FONT; ctx.fillStyle = LABEL; ctx.textBaseline = 'middle';
  ctx.textAlign = 'center'; ctx.fillText('M', cx, cy - rad + 8); ctx.fillText('+S', cx - rad + 10, cy - 8); ctx.fillText('−S', cx + rad - 10, cy - 8);
  ctx.fillText('L', cx - d - 6, cy - d - 6); ctx.fillText('R', cx + d + 6, cy - d - 6);
  if (a.channels < 2) { empty(ctx, b.w, b.h, t('audio.ph.needsTwo')); return; }
  const n = Math.min(4096, Math.round(a.fs * 0.05));
  const L = a.latest(0, n), R = a.latest(1, n);
  let zoom = o.zoom;
  if (!zoom) { // auto: fit the loudest sample
    let m = 1e-6;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
    zoom = Math.min(64, 0.9 / m);
  }
  const k = (rad * zoom) / Math.SQRT2;
  ctx.fillStyle = 'rgba(140, 255, 158, 0.55)';
  for (let i = 0; i < n; i++) {
    const x = (L[i] - R[i]) * k, y = (L[i] + R[i]) * k; // L upper left, R upper right, mono vertical
    ctx.fillRect(cx - x - 0.75, cy - y - 0.75, 1.5, 1.5);
  }
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(o.zoom ? `×${o.zoom}` : `auto ×${fmt1(zoom)}`, b.x + 8, b.y + 8);
  const pol = [a.level.polarity(0), a.level.polarity(1)];
  if (pol[0] && pol[1] && pol.every((p) => p !== '?')) ctx.fillText(t('audio.ph.polarity', { l: pol[0], r: pol[1] }), b.x + 8, b.y + 22);
  // correlation bar −1 … +1
  const bar: Box = { x: b.x + 52, y: b.y + b.h - barH + 6, w: b.w - 104, h: 10 };
  ctx.fillStyle = '#15181c'; ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  ctx.strokeStyle = GRID_DIM; ctx.strokeRect(bar.x + 0.5, bar.y + 0.5, bar.w - 1, bar.h - 1);
  const r = a.level.correlation(o.corrMs);
  ctx.textAlign = 'center'; ctx.fillStyle = LABEL;
  for (const v of [-1, -0.5, 0, 0.5, 1]) ctx.fillText(dec(String(v)).replace('-', '−'), bar.x + ((v + 1) / 2) * bar.w, bar.y + bar.h + 3);
  if (r !== null) {
    const x = bar.x + ((r + 1) / 2) * bar.w, x0 = bar.x + bar.w / 2;
    ctx.fillStyle = r < 0 ? BAD : r < 0.3 ? WARN : OK;
    ctx.fillRect(Math.min(x, x0), bar.y + 1, Math.abs(x - x0), bar.h - 2);
    ctx.fillRect(x - 1, bar.y - 2, 2, bar.h + 4);
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = TEXT;
  ctx.fillText(r === null ? '–' : (r >= 0 ? '+' : '') + dec(r.toFixed(2)).replace('-', '−'), bar.x + bar.w + 4, bar.y + bar.h / 2);
  ctx.textAlign = 'right'; ctx.fillStyle = LABEL;
  ctx.fillText(`${o.corrMs} ms`, bar.x - 4, bar.y + bar.h / 2);
}

// ---------------------------------------------------------------- compact bar on the picture

/**
 * Compact level bar for picture panels: sample peak per channel (−60 … 0 dBFS, marks at
 * −18 and −1) and short-term loudness as a number. Drawn at the right edge of `b`.
 */
export function drawAudioBar(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box) {
  const n = Math.min(a.channels, 8), bw = 5, gap = 2;
  const w = n * (bw + gap) + 8, h = Math.min(b.h - 12, 160);
  const x0 = b.x + b.w - w - 6, y0 = b.y + (b.h - h) / 2;
  ctx.fillStyle = 'rgba(8, 9, 11, 0.72)'; ctx.fillRect(x0, y0 - 14, w, h + 30);
  const top = y0, hh = h;
  const yDb = (d: number) => top + hh - ((Math.max(-60, Math.min(0, d)) + 60) / 60) * hh;
  for (let c = 0; c < n; c++) {
    const x = x0 + 4 + c * (bw + gap);
    const sp = toDb(a.level.peakOver(c, 100)), hold = toDb(a.level.truePeakOver(c, 3000));
    ctx.fillStyle = '#15181c'; ctx.fillRect(x, top, bw, hh);
    if (Number.isFinite(sp) && sp > -60) {
      ctx.fillStyle = sp > TP_MAX ? BAD : sp > ALIGN ? '#d6a23a' : '#3fa55a';
      ctx.fillRect(x, yDb(sp), bw, top + hh - yDb(sp));
    }
    if (Number.isFinite(hold) && hold > -60) { ctx.fillStyle = hold > TP_MAX ? BAD : '#cfd3d8'; ctx.fillRect(x, yDb(hold) - 0.5, bw, 1); }
  }
  ctx.fillStyle = 'rgba(140, 255, 158, 0.6)'; ctx.fillRect(x0 + 2, yDb(ALIGN), w - 4, 1);
  ctx.fillStyle = 'rgba(255, 92, 92, 0.7)'; ctx.fillRect(x0 + 2, yDb(TP_MAX), w - 4, 1);
  ctx.font = '9px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = TEXT;
  ctx.fillText('♪', x0 + w / 2, top - 2);
  ctx.textBaseline = 'top';
  const S = a.loud.shortTerm;
  ctx.fillStyle = Number.isFinite(S) && Math.abs(S - TARGET) <= 1 ? OK : TEXT;
  ctx.fillText(Number.isFinite(S) ? `S${Math.round(S)}` : 'S –', x0 + w / 2, top + hh + 3);
  if (a.stale) { ctx.fillStyle = WARN; ctx.fillText(t('audio.bar.noSound'), x0 + w / 2, top + hh + 13); }
}

// ---------------------------------------------------------------- ident + A/V offset

/** One line per ST 337 burst: pair, data type, bits, stream, AC-3 header if read. */
export function nonPcmText(b: S337Burst, names: string[], fs: number): string {
  const pair = `${names[b.pair * 2] ?? b.pair * 2 + 1}/${names[b.pair * 2 + 1] ?? b.pair * 2 + 2}`;
  const per = b.period ? ` · ${fmt1((b.period / fs) * 1000)} ms` : '';
  const name = burstName(b);
  const joc = name !== b.name ? (b.bsi?.objects ? ` · ${t('audio.chk.objects', { n: b.bsi.objects })}` : '') : '';
  const bsi = b.bsi ? ` · ${name} ${b.bsi.mode}${b.bsi.kbps ? ` ${b.bsi.kbps} kbit/s` : ''} · dialnorm ${b.bsi.dialnorm} dB${joc}` : '';
  const de = b.dolbyE ? ` · ${t('audio.chk.dolbyE', { programs: b.dolbyE.programs, n: b.dolbyE.nbPrograms, fps: dec(String(b.dolbyE.fps)) })}` : '';
  const levels = b.dolbyE?.dialnorm;
  const dial = levels ? ' · Dialnorm ' + levels.map((d, i) => `P${i + 1} ${d} dB`).join(' / ') : '';
  const sadm = b.sadm ? ` · ${sadmLine(b.sadm)}` : '';
  return t('audio.chk.nonPcm', { pair, type: b.name, bits: b.bits, stream: b.stream }) + per + bsi + de + dial + sadm + (b.error ? ` · ${t('audio.chk.nonPcmError')}` : '');
}

/** Paths of a service for the common time axis (#236): every source with sound (main.ts sets it). */
let avPathSources: () => { name: string; a: AudioAnalysis }[] = () => [];
export function setAvPathProvider(fn: typeof avPathSources) { avPathSources = fn; }

const signedMs = (v: number | null) => (v === null ? '–' : `${v > 0.05 ? '+' : ''}${fmt1(v)}`);

function drawCheck(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box, o: Required<AudioPanelOptions>) {
  const pad = 10, split = b.w >= 620;
  const left: Box = { x: b.x + pad, y: b.y + pad, w: split ? b.w / 2 - pad * 1.5 : b.w - 2 * pad, h: split ? b.h - 2 * pad : b.h * 0.5 - pad };
  const right: Box = split ? { x: b.x + b.w / 2 + pad / 2, y: b.y + pad, w: b.w / 2 - pad * 1.5, h: b.h - 2 * pad } : { x: b.x + pad, y: b.y + b.h * 0.5, w: b.w - 2 * pad, h: b.h * 0.5 - pad };
  const col = { ok: OK, warn: WARN, bad: BAD, info: '#8a9098' } as const;
  // --- ident
  const r = a.identReport();
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace'; ctx.fillStyle = TEXT;
  ctx.fillText(r.kind && r.kind !== 'tone' ? `Ident: ${r.label}` : r.kind === 'tone' ? t('audio.chk.noIdent') : t('audio.chk.noSignal'), left.x, left.y, left.w);
  let y = left.y + 20;
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  for (const f of r.findings.slice(0, 8)) {
    ctx.fillStyle = col[f.level]; ctx.fillText(f.level === 'ok' ? '✓' : f.level === 'info' ? '·' : '!', left.x, y);
    ctx.fillStyle = f.level === 'info' ? '#8a9098' : TEXT; ctx.fillText(f.text, left.x + 14, y, left.w - 14);
    y += 15;
  }
  // non-PCM data in channel pairs (ST 337, #234)
  for (const b of a.s337.result(a.fs).slice(0, 4)) {
    ctx.fillStyle = WARN;
    ctx.fillText(nonPcmText(b, a.names, a.fs), left.x, y, left.w);
    y += 15;
  }
  if (a.sadm) { ctx.fillStyle = TEXT; ctx.fillText(`2110-41: ${sadmLine(a.sadm)}`, left.x, y, left.w); y += 15; }
  y += 4;
  ctx.fillStyle = '#6b7078';
  ctx.fillText(t('audio.chk.header'), left.x, y); y += 14;
  for (const c of r.channels.slice(0, Math.max(0, Math.floor((left.y + left.h - y) / 13)))) {
    ctx.fillStyle = c.present ? TEXT : '#6b7078';
    ctx.fillText(`${c.name.padEnd(6)}  ${c.present && c.levelDb !== null ? `${fmt1(c.levelDb)} dBFS`.padEnd(11) : t('audio.chk.silent').padEnd(11)}${c.present && c.freq ? `${Math.round(c.freq)} Hz` : ''}`, left.x, y);
    y += 13;
  }
  // --- A/V offset
  a.av.setGroups(o.avGroups, a.channels);
  if (o.avView === 'paths') { drawAvPaths(ctx, a, right, o); return; }
  const av = a.av.result();
  const aria: string[] = [];
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace'; ctx.fillStyle = TEXT;
  ctx.fillText(t('audio.av.title'), right.x, right.y);
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  let ry = right.y + 20;
  const say = (text: string, c = TEXT) => { ctx.fillStyle = c; ctx.fillText(text, right.x, ry, right.w); ry += 15; };
  if (av.problem) { say(av.problem, WARN); say(t('audio.av.bridgeOnly'), '#8a9098'); return; }
  if (av.medianMs === null) {
    sayAria(ctx, [t('audio.av.noPair', { flashes: av.flashes, beeps: av.beeps })]);
    say(t('audio.av.noPair', { flashes: av.flashes, beeps: av.beeps }), '#8a9098');
    say(t('audio.av.howTo1'), '#8a9098');
    say(t('audio.av.howTo2'), '#8a9098');
    return;
  }
  const rating = rateAv(av.medianMs);
  const rc = rating === 'undetectable' ? OK : rating === 'acceptable' ? WARN : BAD;
  ctx.font = `600 ${Math.max(18, Math.min(34, right.h / 7))}px ui-monospace, SFMono-Regular, Menlo, monospace`; ctx.fillStyle = rc;
  ctx.fillText(`${av.medianMs > 0.05 ? '+' : ''}${fmt1(av.medianMs)} ms`, right.x, ry);
  ry += Math.max(18, Math.min(34, right.h / 7)) + 6;
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  say(av.medianMs > 0 ? t('audio.av.before') : av.medianMs < 0 ? t('audio.av.after') : t('audio.av.sync'), TEXT);
  say(AV_RATING_TEXT[rating], rc);
  say(t('audio.av.median', { n: Math.min(10, av.pairs.length), min: fmt1(av.minMs), max: fmt1(av.maxMs) }), '#8a9098');
  if (av.frameMs) say(t('audio.av.resolution', { ms: fmt1(av.frameMs / 2), fps: fmt1(1000 / av.frameMs) }), '#8a9098');
  aria.push(`A/V ${signedMs(av.medianMs)} ms`);
  // second counter of the A/V pattern (#236): pairs beyond ±0.5 s are matched by it
  if (av.videoCode != null || av.audioCode != null) {
    const txt = t('audio.av.codes', { video: av.videoCode ?? '–', audio: av.audioCode ?? '–' });
    say(txt, '#8a9098'); aria.push(txt);
  }
  // per channel / AES pair (#236)
  const names = channelNames(a, o.labels);
  for (const g of a.av.groupResults().slice(0, Math.max(0, Math.floor((right.y + right.h - ry - 120) / 15)))) {
    const label = g.channels.map((c) => names[c] ?? String(c + 1)).join('/');
    const txt = `${label}: ${g.medianMs === null ? t('audio.av.groupNone') : `${signedMs(g.medianMs)} ms`}${g.medianMs !== null && av.medianMs !== null && Math.abs(g.medianMs - av.medianMs) > 5 ? ` (Δ ${signedMs(g.medianMs - av.medianMs)})` : ''}`;
    say(txt, g.medianMs === null ? '#6b7078' : rateAv(g.medianMs) === 'undetectable' ? TEXT : WARN);
    aria.push(txt);
  }
  sayAria(ctx, aria);
  // scale −200 … +100 ms with the BT.1359 bands and the recent pairs
  const sc: Box = { x: right.x + 4, y: Math.min(ry + 8, right.y + right.h - 40), w: right.w - 8, h: 12 };
  const lo = -200, hi = 100, xs = (v: number) => sc.x + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * sc.w;
  ctx.fillStyle = 'rgba(255, 92, 92, 0.25)'; ctx.fillRect(sc.x, sc.y, sc.w, sc.h);
  ctx.fillStyle = 'rgba(214, 162, 58, 0.45)'; ctx.fillRect(xs(BT1359.accept[0]), sc.y, xs(BT1359.accept[1]) - xs(BT1359.accept[0]), sc.h);
  ctx.fillStyle = 'rgba(63, 165, 90, 0.6)'; ctx.fillRect(xs(BT1359.detect[0]), sc.y, xs(BT1359.detect[1]) - xs(BT1359.detect[0]), sc.h);
  ctx.fillStyle = '#ffffff';
  for (const p of av.pairs.slice(-20)) ctx.fillRect(xs(p.offsetMs) - 1, sc.y - 3, 2, sc.h + 6);
  ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const v of [-185, -125, 0, 45, 90]) ctx.fillText(String(v).replace('-', '−'), xs(v), sc.y + sc.h + 3);
  ctx.textAlign = 'left';
  const cal = avCalibration();
  ctx.fillStyle = '#6b7078';
  ctx.fillText(t('audio.av.legend', { ms: fmt1(cal.videoLeadMs) }) + (cal.note ? '' : t('audio.av.uncalibrated')), right.x, sc.y + sc.h + 17, right.w);
  drawAvHistory(ctx, a, { x: right.x, y: sc.y + sc.h + 34, w: right.w, h: right.y + right.h - (sc.y + sc.h + 34) });
}

/**
 * Several paths of one service on one time axis (#236): every source with sound that has seen the
 * second counter; delay of its beep (sound) and flash (picture) against the reference, measured as
 * arrival time on this computer (dsp/avsync.ts pathDelays).
 */
function drawAvPaths(ctx: CanvasRenderingContext2D, a: AudioAnalysis, r: Box, o: Required<AudioPanelOptions>) {
  const all = avPathSources().filter((p) => p.a.av.codeLog.size > 0 || p.a === a);
  const ref = all.find((p) => o.avRef && p.name === o.avRef) ?? all.find((p) => p.a === a) ?? all[0];
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace'; ctx.fillStyle = TEXT;
  ctx.fillText(t('audio.av.pathsTitle'), r.x, r.y, r.w);
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  if (!ref) return;
  ctx.fillStyle = '#8a9098';
  ctx.fillText(t('audio.av.pathsRef', { name: ref.name }), r.x, r.y + 18, r.w);
  const rows = pathDelays({ name: ref.name, log: ref.a.av.codeLog }, all.map((p) => ({ name: p.name, log: p.a.av.codeLog })));
  const aria: string[] = [];
  const vals = rows.flatMap((x) => [x.audioMs, x.videoMs]).filter((v): v is number => v !== null);
  const span = Math.max(100, ...vals.map((v) => Math.abs(v) * 1.2));
  const ax: Box = { x: r.x + Math.min(160, r.w * 0.4), y: r.y + 40, w: r.w - Math.min(160, r.w * 0.4) - 8, h: 0 };
  const xs = (v: number) => ax.x + ((v + span) / (2 * span)) * ax.w;
  const rowH = 30;
  ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(xs(0) + 0.5, ax.y); ctx.lineTo(xs(0) + 0.5, ax.y + rows.length * rowH); ctx.stroke();
  rows.forEach((p, i) => {
    const y = ax.y + i * rowH;
    const own = all[i].a.av.result();
    ctx.fillStyle = TEXT; ctx.fillText(p.name, r.x, y, ax.x - r.x - 6);
    ctx.fillStyle = '#8a9098';
    const txt = t('audio.av.pathRow', { audio: signedMs(p.audioMs), video: signedMs(p.videoMs), av: signedMs(own.medianMs) });
    ctx.fillText(txt, r.x, y + 13, ax.x - r.x - 6);
    aria.push(`${p.name}: ${txt}`);
    ctx.strokeStyle = GRID_DIM; ctx.beginPath(); ctx.moveTo(ax.x, y + 10.5); ctx.lineTo(ax.x + ax.w, y + 10.5); ctx.stroke();
    if (p.audioMs !== null) { ctx.fillStyle = OK; ctx.beginPath(); ctx.arc(xs(p.audioMs), y + 10, 4, 0, Math.PI * 2); ctx.fill(); }
    if (p.videoMs !== null) { ctx.fillStyle = '#3f8fd6'; ctx.fillRect(xs(p.videoMs) - 4, y + 6, 8, 8); }
  });
  const yb = ax.y + rows.length * rowH + 4;
  ctx.fillStyle = LABEL; ctx.textAlign = 'center';
  for (const v of [-span, -span / 2, 0, span / 2, span]) ctx.fillText(`${signedMs(Math.round(v))}`, xs(v), yb);
  ctx.textAlign = 'left'; ctx.fillStyle = '#6b7078';
  ctx.fillText(t('audio.av.pathsLegend'), r.x, yb + 16, r.w);
  sayAria(ctx, aria.length ? aria : [t('audio.av.pathsNone')]);
  if (!vals.length) { ctx.fillStyle = '#8a9098'; ctx.fillText(t('audio.av.pathsNone'), r.x, yb + 32, r.w); }
}

/** Long-run history (#236): one line of numbers, then min/max per minute of the last hour on the BT.1359 bands. */
function drawAvHistory(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box) {
  if (b.h < 14) return;
  const h = a.av.history, s = h.stats();
  if (!s.pairs || s.from === null || s.to === null) return;
  const sign = (v: number | null) => (v === null ? '–' : `${v > 0.05 ? '+' : ''}${fmt1(v)}`);
  const mins = Math.max(1, Math.round((s.to - s.from) / 60_000));
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = s.beyondAccept ? BAD : s.beyondDetect ? WARN : '#8a9098';
  ctx.fillText(t('audio.av.history', { dur: mins >= 120 ? `${fmt1(mins / 60)} h` : `${mins} min`, n: s.pairs, mean: sign(s.meanMs), min: sign(s.minMs), max: sign(s.maxMs), out: s.beyondDetect }), b.x, b.y, b.w);
  ctx.fillStyle = '#8a9098';
  ctx.fillText(s.driftMsPerHour === null ? t('audio.av.driftWait') : t('audio.av.drift', { v: sign(s.driftMsPerHour) }), b.x, b.y + 15, b.w);
  const g: Box = { x: b.x + 4, y: b.y + 34, w: b.w - 8, h: Math.min(60, b.h - 40) };
  if (g.h < 20) return;
  const bk = h.buckets.slice(-60), lo = -200, hi = 100;
  const ys = (v: number) => g.y + g.h - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * g.h;
  ctx.fillStyle = 'rgba(63, 165, 90, 0.18)'; ctx.fillRect(g.x, ys(BT1359.detect[1]), g.w, ys(BT1359.detect[0]) - ys(BT1359.detect[1]));
  ctx.strokeStyle = GRID_DIM; ctx.beginPath(); ctx.moveTo(g.x, ys(0) + 0.5); ctx.lineTo(g.x + g.w, ys(0) + 0.5); ctx.stroke();
  const bw = g.w / 60, now = Math.floor(s.to / 60_000);
  for (const k of bk) {
    const x = g.x + g.w - (now - k.t / 60_000 + 1) * bw;
    if (x < g.x) continue;
    const out = k.min < BT1359.detect[0] || k.max > BT1359.detect[1];
    ctx.fillStyle = out ? WARN : TEXT;
    ctx.fillRect(x, ys(k.max), Math.max(1, bw - 1), Math.max(1, ys(k.min) - ys(k.max)));
  }
  ctx.fillStyle = LABEL; ctx.fillText(t('audio.av.historyAxis'), g.x, g.y + g.h + 2, g.w);
}
