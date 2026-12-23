// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// 2D overlays per panel: graticules, labels, histogram, statistics, probe read-outs.

import {
  GAMUTS, HLG_SURROUND_REF, LUMA, SKIN_LINE_DEG, getHlgSurround, isGamma, SPECTRAL_LOCUS, barTargets, codeValue, gamutConvert, hlgFromNits, isLog, levelText, nitsToSignal, pqEncode,
  sceneToSignal, transferLabel, xyToUv, ycbcr,
  type Colorspace, type GamutId, type Transfer,
} from './color';
import { hexLine, targetSignal, type ColorTarget } from './match/core';
import { CIE_VIEW, CIE_VIEW_UV, WAVE_MAX, WAVE_MIN, type PictureMode, type Rect } from './renderer';
import { latencyLines, rtpLines } from './latency';
import { st2110Lines } from './st2110';
import type { Source } from './sources';
import { CUBE_SPACE_LABELS, SIGNAL_SPACES, cubeProject, cubeRotation, cubeWireframe, qFromChl, qFromHsv, qFromIctcp, qFromLab, qFromRgb, qFromXyz, qFromYcc, type CubeSettings } from './cube';
import { num, onLangChange, t, type Key } from './i18n';
import { bridgeText } from './i18n/bridgeMessage';
import { stopLabel, stopTicks, stopsOf } from './stops';

export type ScopeType = 'picture' | 'wf-luma' | 'wf-color' | 'wf-skin' | 'wf-green' | 'match' | 'wf-rgb' | 'parade' | 'yrgb' | 'ycbcr' | 'vector' | 'vector3' | 'hls' | 'cie' | 'diamond' | 'cube' | 'surface' | 'satlum' | 'chplot' | 'minmax' | 'timeline' | 'strip' | 'qclog' | 'hist' | 'stats' | 'tiles' | 'noise' | 'wshading' | 'skinall' | 'chart' | 'drift' | 'shguide' | 'greenscreen'
  | 'audio-meter' | 'audio-loudness' | 'audio-spectrum' | 'audio-phase' | 'audio-check' | 'audio-surround' | 'audio-field' | 'audio-spl' | 'audio-rta' | 'audio-room' | 'clock' | 'genlock' | 'simulcast' | 'encoder' | 'lens' | 'sdi' | 'ipnet'
  | 'light-cie' | 'light-vector' | 'light-bands' | 'light-trend' | 'light-map' | 'light-spectrum' | 'light-swatch';
export type Unit = 'percent' | 'bit8' | 'bit10' | 'nits' | 'stop';

/**
 * Graticule density of an overlay scope (#238): off = no grid (the trace and the labels of
 * reference marks stay), sparse = main lines only, normal = the usual grid, dense = a line
 * between every two (waveforms), extra rings and a full cross (vectorscope).
 */
export type GridDensity = 'off' | 'sparse' | 'normal' | 'dense';
export const GRID_DENSITIES: readonly GridDensity[] = ['off', 'sparse', 'normal', 'dense'];
export const isGridDensity = (v: unknown): v is GridDensity => (GRID_DENSITIES as readonly unknown[]).includes(v);

/** Wave graticule lines for a density: sparse keeps the major lines, dense adds one between neighbours (labelled in code values or %). */
export function densityTicks(ticks: { level: number; label: string; major: boolean }[], density: GridDensity, unit: Unit): { level: number; label: string; major: boolean }[] {
  if (density === 'off') return [];
  if (density === 'sparse') return ticks.filter((k) => k.major);
  if (density !== 'dense' || ticks.length < 2) return ticks;
  const sorted = [...ticks].sort((a, b) => a.level - b.level);
  const out: typeof ticks = [];
  sorted.forEach((k, i) => {
    out.push(k);
    const nx = sorted[i + 1];
    if (!nx) return;
    const level = (k.level + nx.level) / 2;
    const label = unit === 'percent' ? String(Math.round(level * 1000) / 10) : unit === 'bit8' || unit === 'bit10' ? String(Math.round(codeValue(level, unit === 'bit8' ? 8 : 10))) : '';
    out.push({ level, label, major: false });
  });
  return out;
}

const SCOPE_IDS: ScopeType[] = [
  'picture', 'wf-luma', 'wf-color', 'wf-skin', 'wf-green', 'wf-rgb', 'parade', 'yrgb', 'ycbcr', 'vector', 'vector3', 'hls', 'cie', 'diamond', 'cube', 'surface', 'satlum', 'chplot', 'minmax', 'qclog', 'timeline', 'strip', 'hist', 'stats', 'match', 'simulcast', 'encoder', 'lens', 'sdi', 'ipnet', 'tiles', 'noise', 'wshading', 'skinall', 'chart', 'drift', 'shguide', 'greenscreen',
  'audio-meter', 'audio-loudness', 'audio-spectrum', 'audio-phase', 'audio-check', 'audio-surround', 'audio-field', 'audio-spl', 'audio-rta', 'audio-room', 'clock', 'genlock',
  // Light meter (src/opple/scopes.ts, LIGHT_LABELS)
  'light-cie', 'light-vector', 'light-bands', 'light-trend', 'light-map', 'light-spectrum', 'light-swatch',
];
/** Panel names in the UI language (keys scope.name.<id>); the order is the order of the menus. */
const scopeLabels = () => Object.fromEntries(SCOPE_IDS.map((s) => [s, t(`scope.name.${s}` as Key)])) as Record<ScopeType, string>;
export const SCOPE_LABELS = scopeLabels();

/**
 * The scope list in groups (feedback 11/2026: one long list was slow to search). Every scope id
 * sits in exactly one group (test/scopeMenu.test.ts); the order inside a group is the menu order.
 */
export const SCOPE_GROUPS: readonly (readonly [group: string, scopes: readonly ScopeType[]])[] = [
  ['picture', ['picture']],
  ['waveform', ['wf-luma', 'wf-color', 'wf-rgb', 'parade', 'yrgb', 'ycbcr', 'wf-skin', 'wf-green', 'minmax']],
  ['colour', ['vector', 'vector3', 'hls', 'diamond', 'cie', 'cube', 'surface', 'satlum', 'chplot']],
  ['measure', ['hist', 'stats', 'timeline', 'strip', 'qclog', 'noise', 'sdi', 'ipnet', 'genlock', 'clock']],
  ['cameras', ['tiles', 'match', 'skinall', 'chart', 'drift', 'greenscreen', 'wshading', 'shguide', 'simulcast', 'encoder', 'lens']],
  ['audio', ['audio-meter', 'audio-loudness', 'audio-surround', 'audio-room', 'audio-spectrum', 'audio-rta', 'audio-phase', 'audio-field', 'audio-spl', 'audio-check']],
  ['light', ['light-cie', 'light-vector', 'light-bands', 'light-trend', 'light-map', 'light-spectrum', 'light-swatch']],
];
/** Picture overlays that also appear as entries of their own under "Picture" (a picture panel with that overlay). */
export const PICTURE_ENTRIES: readonly PictureMode[] = ['false', 'zebra', 'clip', 'peaking', 'gamut', 'skin', 'green', 'neutral', 'luma', 'r103', 'zone916', 'zone45', 'zone11', 'thirds', 'letterbox'];
const PICTURE_ENTRY_KEY: Record<string, Key> = {
  false: 'settings.scopes.falseColour', zebra: 'scope.ov.zebra', clip: 'scope.ov.clip', peaking: 'focus.overlay', gamut: 'panel.ov.gamut',
  skin: 'panel.ov.skin', green: 'panel.ov.green', neutral: 'panel.ov.neutral', luma: 'scope.ov.luma', r103: 'scope.ov.r103',
  zone916: 'scope.ov.zone916', zone45: 'scope.ov.zone45', zone11: 'scope.ov.zone11', thirds: 'scope.ov.thirds', letterbox: 'scope.ov.letterbox',
};
/** Value of the scope menu for a panel: a picture with an overlay shows as its own entry. */
export const scopeMenuValue = (scope: ScopeType, picture?: PictureMode) =>
  scope === 'picture' && picture && picture !== 'normal' && PICTURE_ENTRIES.includes(picture) ? `picture:${picture}` : scope;
/** Parse a scope menu value back into scope and picture overlay. */
export function parseScopeMenu(v: string): { scope: ScopeType; picture?: PictureMode } {
  if (v.startsWith('picture:')) return { scope: 'picture', picture: v.slice(8) as PictureMode };
  return v === 'picture' ? { scope: 'picture', picture: 'normal' } : { scope: v as ScopeType };
}
/** Grouped scope menu (<optgroup>s), optionally without some scopes. */
export function scopeMenu(skip: (s: ScopeType) => boolean = () => false, pictureEntries = true): [string, [string, string][]][] {
  return SCOPE_GROUPS.map(([g, list]) => {
    const opts: [string, string][] = list.filter((s) => !skip(s)).map((s) => [s, SCOPE_LABELS[s]]);
    if (g === 'picture' && pictureEntries && !skip('picture')) for (const m of PICTURE_ENTRIES) opts.push([`picture:${m}`, t('scope.pictureWith', { overlay: t(PICTURE_ENTRY_KEY[m]) })]);
    return [t(`scope.group.${g}` as Key), opts] as [string, [string, string][]];
  }).filter(([, o]) => o.length > 0);
}

export const isAudio = (s: ScopeType) => s.startsWith('audio-');

export const isWaveform = (s: ScopeType) => s === 'wf-luma' || s === 'wf-color' || s === 'wf-skin' || s === 'wf-green' || s === 'wf-rgb' || s === 'parade' || s === 'yrgb' || s === 'ycbcr';
export const sections = (s: ScopeType) => (s === 'parade' || s === 'ycbcr' ? 3 : s === 'yrgb' ? 4 : 1);

export const GRID = 'rgba(210, 190, 120, 0.42)';
export const GRID_DIM = 'rgba(210, 190, 120, 0.16)';
export const LABEL = 'rgba(230, 215, 170, 0.85)';
export const FONT = '10px ui-monospace, SFMono-Regular, Menlo, monospace';

/** Plot area inside a panel body (CSS px), shared by WebGL and the overlay. */
export function plotRect(scope: ScopeType, w: number, h: number, aspect = 16 / 9): Rect {
  if (isWaveform(scope)) return { x: 44, y: 8, w: Math.max(10, w - 52), h: Math.max(10, h - 16) };
  if (scope === 'vector' || scope === 'hls') {
    const s = Math.max(10, Math.min(w, h) - 16);
    return { x: (w - s) / 2, y: (h - s) / 2, w: s, h: s };
  }
  // three vectorscopes side by side (#180): the whole body, split by vectorBandRects
  if (scope === 'vector3') return { x: 6, y: 6, w: Math.max(30, w - 12), h: Math.max(30, h - 12) };
  if (scope === 'cie') {
    const s = Math.max(10, Math.min(w - 36, h - 24));
    return { x: (w - s + 24) / 2, y: (h - s - 16) / 2, w: s, h: s };
  }
  if (scope === 'minmax') return { x: 44, y: 8, w: Math.max(10, w - 52), h: Math.max(10, h - 26) };
  if (scope === 'satlum') return { x: 44, y: 8, w: Math.max(10, w - 52), h: Math.max(10, h - 26) };
  if (scope === 'chplot') {
    const s = Math.max(10, Math.min(w - 52, h - 30));
    return { x: 44 + (w - 52 - s) / 2, y: 8, w: s, h: s };
  }
  if (scope === 'cube' || scope === 'surface') {
    const s = Math.max(10, Math.min(w, h) - 16);
    return { x: (w - s) / 2, y: (h - s) / 2, w: s, h: s };
  }
  if (scope === 'diamond') {
    // the whole body: zoom and pan use all of it (feedback 11/2026); diamondScale keeps the
    // diamonds square inside whatever shape the panel has
    return { x: 8, y: 8, w: Math.max(20, w - 16), h: Math.max(20, h - 16) };
  }
  if (scope === 'hist') return { x: 8, y: 8, w: Math.max(10, w - 16), h: Math.max(10, h - 26) };
  if (scope === 'picture') {
    let pw = w, ph = w / aspect;
    if (ph > h) { ph = h; pw = h * aspect; }
    return { x: (w - pw) / 2, y: (h - ph) / 2, w: pw, h: ph };
  }
  return { x: 0, y: 0, w, h };
}

/** Vertical range of a waveform: full, or zoomed into the blacks / the highlights. */
export type WaveRange = [number, number];
export type WaveZoom = 'full' | 'black' | 'white';
export const WAVE_ZOOMS: Record<WaveZoom, WaveRange> = { full: [WAVE_MIN, WAVE_MAX], black: [-0.05, 0.15], white: [0.85, 1.1] };
const waveZoomLabels = (): Record<WaveZoom, string> => ({ full: t('scope.zoom.full'), black: t('scope.zoom.black'), white: t('scope.zoom.white') });
export const WAVE_ZOOM_LABELS = waveZoomLabels();
// embedded hosts switch the language at run time (useLang): relabel in place
onLangChange(() => { Object.assign(SCOPE_LABELS, scopeLabels()); Object.assign(WAVE_ZOOM_LABELS, waveZoomLabels()); });

/** Channels of the multi-trace waveforms, with the instance index the renderer uses. */
export interface WaveChannels { y?: boolean; r?: boolean; g?: boolean; b?: boolean }
const CHANNELS: Partial<Record<ScopeType, { name: string; key: keyof WaveChannels }[]>> = {
  parade: [{ name: 'R', key: 'r' }, { name: 'G', key: 'g' }, { name: 'B', key: 'b' }],
  'wf-rgb': [{ name: 'R', key: 'r' }, { name: 'G', key: 'g' }, { name: 'B', key: 'b' }],
  yrgb: [{ name: 'Y', key: 'y' }, { name: 'R', key: 'r' }, { name: 'G', key: 'g' }, { name: 'B', key: 'b' }],
};
export const channelsOf = (scope: ScopeType) => CHANNELS[scope] ?? [];
/**
 * Section index per trace instance (−1 = hidden) and the number of sections for a scope.
 * Parade/YRGB close up when channels are hidden; the RGB overlay keeps one section.
 */
export function channelLayout(scope: ScopeType, ch: WaveChannels = {}): { sec: number[]; n: number; names: string[] } {
  const list = CHANNELS[scope];
  if (!list) {
    const n = sections(scope);
    return { sec: [0, 1, 2, 3].map((i) => (n === 1 ? 0 : i)), n, names: scope === 'ycbcr' ? ['Y', 'Cb', 'Cr'] : [] };
  }
  const vis = list.map((c) => ch[c.key] !== false);
  if (!vis.some(Boolean)) vis.fill(true);
  if (scope === 'wf-rgb') return { sec: [...vis.map((v) => (v ? 0 : -1)), -1], n: 1, names: [] };
  let k = 0;
  const sec = vis.map((v) => (v ? k++ : -1));
  while (sec.length < 4) sec.push(-1);
  return { sec, n: k, names: list.filter((_, i) => vis[i]).map((c) => c.name) };
}

export function waveTicks(unit: Unit, transfer: Transfer, lw = 1000, range: WaveRange = WAVE_ZOOMS.full): { level: number; label: string; major: boolean }[] {
  const [lo, hi] = range, inRange = (t: { level: number }) => t.level >= lo - 1e-9 && t.level <= hi + 1e-9;
  if (unit === 'stop') return stopTicks(transfer, range);
  if (hi - lo < 0.5) {
    // zoomed: fine ticks
    if (unit === 'nits') {
      const cands = isLog(transfer) ? [0, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.18, 0.5, 1, 2, 5, 10, 20].map((x) => ({ level: sceneToSignal(x, transfer), label: String(Math.round(x * 1000) / 10), major: x === 0 || x === 1 }))
        : [0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 203, 500, 1000, 2000, 4000, 10000].map((n) => ({ level: nitsToSignal(n, transfer, lw), label: n >= 1000 ? `${n / 1000}k` : String(n), major: n === 0 || n === 100 || n === 203 }));
      return cands.filter(inRange);
    }
    const out = [];
    for (let k = Math.ceil(lo * 100 - 1e-9); k <= Math.floor(hi * 100 + 1e-9); k++) {
      const level = k / 100;
      out.push({ level, label: unit === 'percent' ? String(k) : String(Math.round(codeValue(level, unit === 'bit8' ? 8 : 10))), major: k % 5 === 0 });
    }
    return out;
  }
  if (unit === 'nits' && isLog(transfer)) {
    // scene-referred: reflectance in %, in stops around the 18 % grey card
    return [0, 0.0225, 0.045, 0.09, 0.18, 0.36, 0.72, 1.44, 2.88, 5.76, 11.52]
      .map((x) => ({ level: sceneToSignal(x, transfer), label: String(Math.round(x * 1000) / 10), major: x === 0 || x === 0.18 || x === 1.44 }))
      .filter(inRange);
  }
  if (unit === 'nits') {
    const list = transfer === 'pq' ? [0, 1, 10, 100, 203, 400, 1000, 2000, 4000, 10000]
      : transfer === 'hlg' ? [0, 1, 10, 50, 100, 203, 500, 1000] : [0, 1, 5, 10, 20, 50, 100];
    const hlg = transfer === 'hlg' ? [...new Set([...list.filter((n) => n < lw), lw])] : list;
    return hlg.map((n) => ({ level: nitsToSignal(n, transfer, lw), label: n >= 1000 ? `${n / 1000}k` : String(n), major: [0, 100, 203, 1000, 10000, transfer === 'hlg' ? lw : 0].includes(n) }));
  }
  const out = [];
  for (let i = 0; i <= 10; i++) {
    const level = i / 10;
    const label = unit === 'percent' ? String(i * 10) : String(Math.round(codeValue(level, unit === 'bit8' ? 8 : 10)));
    out.push({ level, label, major: i === 0 || i === 10 || i === 5 });
  }
  return out;
}

export const waveY = (r: Rect, level: number, range: WaveRange = WAVE_ZOOMS.full) => r.y + r.h - ((level - range[0]) / (range[1] - range[0])) * r.h;
/** Signal level at a y position (inverse of waveY). */
export const waveLevel = (r: Rect, y: number, range: WaveRange = WAVE_ZOOMS.full) => range[0] + ((r.y + r.h - y) / r.h) * (range[1] - range[0]);

/** Options of the waveform graticule. */
export interface WaveOpts { lw?: number; r103?: boolean; marks?: boolean; range?: WaveRange; channels?: WaveChannels; names?: boolean; density?: GridDensity }

export interface WaveMark { level: number; label: string; color: string }

/**
 * Reference marks: BT.2408-8 Tab. 1 p9 for HDR (reference white 75 % HLG / 58 % PQ,
 * 18 % grey card 38 %; "A 75%-HLG or 58%-PQ marker on a waveform monitor … will help"),
 * the 18 % grey card of a camera log curve, and the EBU R 103 v3.0 preferred range
 * −5 %/105 % (Tab. 1 p5: 10 bit 20–984) when enabled.
 */
export function waveMarks(transfer: Transfer, o: { r103?: boolean; marks?: boolean } = {}): WaveMark[] {
  const out: WaveMark[] = [];
  if (o.marks !== false) {
    if (transfer === 'hlg') out.push({ level: 0.75, label: t('scope.mark.hlgRef'), color: 'rgba(255, 214, 90, 0.9)' });
    if (transfer === 'pq') out.push({ level: 0.58, label: t('scope.mark.pqRef'), color: 'rgba(255, 214, 90, 0.9)' });
    if (transfer === 'hlg' || transfer === 'pq') out.push({ level: 0.38, label: t('scope.mark.greyCard'), color: 'rgba(150, 220, 255, 0.85)' });
    if (isLog(transfer)) out.push({ level: sceneToSignal(0.18, transfer), label: t('scope.mark.grey18Log', { curve: transferLabel(transfer) }), color: 'rgba(150, 220, 255, 0.85)' });
  }
  if (o.r103) {
    out.push({ level: 1.05, label: 'R 103 +105 %', color: 'rgba(255, 90, 90, 0.9)' });
    out.push({ level: -0.05, label: 'R 103 −5 %', color: 'rgba(255, 90, 90, 0.9)' });
  }
  return out;
}

export function drawWaveGraticule(ctx: CanvasRenderingContext2D, scope: ScopeType, r: Rect, unit: Unit, transfer: Transfer, o: WaveOpts = {}) {
  const range = o.range ?? WAVE_ZOOMS.full;
  ctx.font = FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  let lastLabel = Infinity;
  for (const t of densityTicks(waveTicks(unit, transfer, o.lw, range), o.density ?? 'normal', unit).sort((a, b) => a.level - b.level)) {
    const y = Math.round(waveY(r, t.level, range)) + 0.5;
    ctx.strokeStyle = t.major ? GRID : GRID_DIM;
    ctx.setLineDash(t.major ? [] : [3, 3]);
    ctx.beginPath(); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke();
    // ticks run bottom → top; skip labels that would collide with the previous one
    if (t.label && lastLabel - y >= 11) { ctx.fillStyle = LABEL; ctx.fillText(t.label, r.x - 5, y); lastLabel = y; }
  }
  ctx.setLineDash([]);
  ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  for (const m of waveMarks(transfer, o)) {
    if (m.level < range[0] || m.level > range[1]) continue;
    const y = Math.round(waveY(r, m.level, range)) + 0.5;
    ctx.strokeStyle = m.color; ctx.setLineDash([8, 3]);
    ctx.beginPath(); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke();
    ctx.fillStyle = m.color; 
    // the top line belongs to channel names and unit: a mark up there is labelled below its line
    ctx.fillText(m.label, r.x + r.w * 0.55, m.level < 0 || y - 1 < r.y + 24 ? y + 11 : y - 1);
  }
  ctx.setLineDash([]);
  const { n, names } = channelLayout(scope, o.channels);
  ctx.strokeStyle = GRID;
  for (let i = 1; i < n; i++) {
    const x = Math.round(r.x + (r.w * i) / n) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.stroke();
  }
  if (o.names === false) return;
  const colors: Record<string, string> = { R: '#ff6b6b', G: '#6bff7a', B: '#7b9bff', Y: '#ddd', Cb: '#7b9bff', Cr: '#ff6b6b' };
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  names.forEach((nm, i) => { ctx.fillStyle = colors[nm]; ctx.fillText(nm, r.x + (r.w * i) / n + 4, r.y + 2); });
  if (range !== WAVE_ZOOMS.full && (range[0] !== WAVE_MIN || range[1] !== WAVE_MAX)) {
    ctx.fillStyle = 'rgba(255, 184, 64, 0.95)'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(t('scope.zoomBadge', { lo: Math.round(range[0] * 100), hi: Math.round(range[1] * 100) }), r.x + 4, r.y + r.h - 2);
    ctx.textBaseline = 'top';
  }
  ctx.fillStyle = LABEL; ctx.textAlign = 'right';
  // HLG in a room other than the reference 5 cd/m² (#201): the scale says so, because the
  // reading then rests on an assumption about the surround
  const surround = transfer === 'hlg' && getHlgSurround() !== HLG_SURROUND_REF ? ` · ${t('scope.surround', { ls: num(getHlgSurround(), 1) })}` : '';
  const nits = isLog(transfer) ? t('scope.unitScene') : `cd/m² ${transferLabel(transfer)}${transfer === 'hlg' && (o.lw ?? 1000) !== 1000 ? ` ${o.lw}` : ''}${surround}`;
  const label = unit === 'nits' ? nits : unit === 'stop' ? t('scope.unitStop', { curve: transferLabel(transfer) }) : unit === 'percent' ? '%' : unit === 'bit8' ? '8 bit' : '10 bit';
  // a long unit on a narrow parade ran over the name of the last channel: then it goes one line down
  const nameEnd = names.length ? r.x + (r.w * (names.length - 1)) / n + 4 + ctx.measureText(names[names.length - 1]).width : r.x;
  const lw = ctx.measureText(label).width, down = r.x + r.w - 4 - lw < nameEnd + 6;
  // one line down it meets the 100 % line, so it gets a ground of its own there
  if (down) { ctx.fillStyle = 'rgba(0, 0, 0, 0.75)'; ctx.fillRect(r.x + r.w - 6 - lw, r.y + 13, lw + 4, 12); ctx.fillStyle = LABEL; }
  ctx.fillText(label, r.x + r.w - 4, down ? r.y + 14 : r.y + 2);
}

/** Luma window of the skin waveform (or, with green = true, of the green qualifier). */
export function drawSkinRange(ctx: CanvasRenderingContext2D, r: Rect, skin: { lo: number; hi: number; tol: number; hue?: number }, range: WaveRange = WAVE_ZOOMS.full, green = false) {
  const y0 = waveY(r, skin.hi, range), y1 = waveY(r, skin.lo, range);
  const rgb = green ? '120, 230, 120' : '255, 170, 110';
  ctx.fillStyle = `rgba(${rgb}, 0.07)`; ctx.fillRect(r.x, y0, r.w, y1 - y0);
  ctx.strokeStyle = `rgba(${rgb}, 0.8)`; ctx.setLineDash([6, 4]);
  for (const y of [y0, y1]) { ctx.beginPath(); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke(); }
  ctx.setLineDash([]);
  ctx.font = FONT; ctx.fillStyle = green ? 'rgba(150, 240, 150, 0.95)' : 'rgba(255, 190, 140, 0.95)'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText(`${green ? t('scope.green') : t('scope.skinTone')} ${Math.round(skin.lo * 100)}–${Math.round(skin.hi * 100)} %  ${green ? `${Math.round(skin.hue ?? 0)}° ` : ''}±${skin.tol}°`, r.x + 4, y0 - 2);
}

export function drawWaveProbe(ctx: CanvasRenderingContext2D, scope: ScopeType, r: Rect, src: Source, rgb: [number, number, number], o: WaveOpts = {}) {
  if (!src.probe) return;
  const range = o.range ?? WAVE_ZOOMS.full;
  const { n, sec } = channelLayout(scope, o.channels);
  const fx = src.probe.x / src.width;
  const { y, cb, cr } = ycbcr(rgb[0], rgb[1], rgb[2], src.colorspace);
  const vals: [number, string][] = scope === 'wf-luma' || scope === 'wf-color' || scope === 'wf-skin' || scope === 'wf-green' ? [[y, '#fff']]
    : scope === 'wf-rgb' || scope === 'parade' ? [[rgb[0], '#ff6b6b'], [rgb[1], '#6bff7a'], [rgb[2], '#7b9bff']]
      : scope === 'yrgb' ? [[y, '#fff'], [rgb[0], '#ff6b6b'], [rgb[1], '#6bff7a'], [rgb[2], '#7b9bff']]
        : [[y, '#fff'], [cb + 0.5, '#7b9bff'], [cr + 0.5, '#ff6b6b']];
  ctx.strokeStyle = 'rgba(0, 220, 255, 0.55)';
  ctx.setLineDash([4, 3]);
  for (let i = 0; i < n; i++) {
    const x = Math.round(r.x + (r.w * (i + fx)) / n) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.stroke();
  }
  ctx.setLineDash([]);
  vals.forEach(([v, c], i) => {
    const k = sec[i] ?? i;
    if (k < 0) return;
    const x = r.x + (r.w * ((n === 1 ? 0 : k) + fx)) / n, yy = waveY(r, v, range);
    ctx.strokeStyle = c; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 7, yy); ctx.lineTo(x + 7, yy); ctx.stroke();
  });
  ctx.lineWidth = 1;
}

export function vectorPoint(r: Rect, cb: number, cr: number, zoom: number) {
  const R = r.w / 2;
  return [r.x + R + cb * 2 * 0.9 * zoom * R, r.y + R - cr * 2 * 0.9 * zoom * R] as const;
}

/**
 * HLS vectorscope: hue (HSL, 0…1 from red over yellow, green, cyan, blue, magenta) as the angle,
 * HSL saturation as the radius (100 % on the outer circle). Red sits where the YUV vectorscope
 * puts it for this matrix, and the hues run the same way round, so both read alike; unlike YUV
 * the six hues are 60° apart and saturation does not depend on brightness.
 * Same maths as the shader (renderer.ts, uMode 12).
 */
export { hsl } from './qualifier';
/** Angle of pure red in the YUV vectorscope for this matrix (radians, counter-clockwise from +Cb). */
export function hlsRedAngle(cs: Colorspace) {
  const { kr, kb } = LUMA[cs];
  return Math.atan2(0.5, -kr / (2 * (1 - kb)));
}
export function hlsPoint(r: Rect, h: number, s: number, cs: Colorspace, zoom: number) {
  const R = r.w / 2, a = hlsRedAngle(cs) + h * Math.PI * 2;
  return [r.x + R + Math.cos(a) * s * 0.9 * zoom * R, r.y + R - Math.sin(a) * s * 0.9 * zoom * R] as const;
}

const HLS_HUES = ['R', 'Yl', 'G', 'Cy', 'B', 'Mg'];
export function drawHlsGraticule(ctx: CanvasRenderingContext2D, r: Rect, cs: Colorspace, zoom: number) {
  const R = r.w / 2, cx = r.x + R, cy = r.y + R, a0 = hlsRedAngle(cs);
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.lineWidth = 1;
  // saturation rings 25 / 50 / 75 / 100 %
  for (const s of [0.25, 0.5, 0.75, 1]) {
    ctx.strokeStyle = s === 1 ? GRID : GRID_DIM;
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.9 * zoom * s, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  HLS_HUES.forEach((lbl, i) => {
    const a = a0 + (i * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a);
    ctx.strokeStyle = GRID_DIM;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + c * R * 0.9 * zoom, cy - s * R * 0.9 * zoom); ctx.stroke();
    ctx.fillStyle = LABEL;
    const lr = Math.min(R * 0.97, R * 0.9 * zoom + 10);
    ctx.fillText(lbl, cx + c * lr, cy - s * lr);
  });
  // bottom left: red sits at the top (≈103°), the title would cover its label there
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText('HLS · S 25/50/75/100 %', r.x + 4, r.y + r.h - 4);
  ctx.restore();
}

export interface BarTargetSet { t100: { label: string; cb: number; cr: number }[]; t75: { label: string; cb: number; cr: number }[]; label: string }

/**
 * Tektronix diamond display (Tektronix application note 25W-15609 "Preventing Illegal Colors"):
 * upper diamond B′+G′ vertical over B′−G′ horizontal, lower diamond −(R′+G′) over R′−G′.
 * Every legal R′G′B′ value (0…1 per channel) lies inside or on both diamonds. Each diamond is a
 * square turned by 45° whatever the panel's shape. `split` (Tek "Split Diamond", WFM7200 manual
 * p. 40) moves the two apart by that fraction of a half diagonal, so the black ends no longer touch.
 * Clip-space scale of the trace (renderer.ts mode 8): x = sx·(B′−G′), y = sy·(B′+G′) ± off.
 */
export function diamondScale(r: { w: number; h: number }, split = 0): { sx: number; sy: number; off: number } {
  // a = half diagonal in px; both diamonds + gaps use 92 % of the height, one diamond ≤ 92 % of the width
  const a = Math.max(1, Math.min((0.92 * r.h) / (4 + 2 * split), 0.46 * r.w));
  return { sx: (2 * a) / r.w, sy: (2 * a) / r.h, off: (2 * split * a) / r.h };
}
/** Split of the diamond display when switched on (0 = Tek standard, touching at black). */
export const DIAMOND_SPLIT = 0.15;

/** Diamond magnifier (feedback 11/2026): black point or one of the white apexes, ×4. */
export type DiamondZoom = 'full' | 'black' | 'whiteB' | 'whiteR';
export const DIAMOND_ZOOMS: DiamondZoom[] = ['full', 'black', 'whiteB', 'whiteR'];
/** Gesture view (src/view.ts, clip space) that centres the magnified point; undefined = full view. */
export function diamondZoomView(z: DiamondZoom, r: { w: number; h: number }, split = 0, mag = 4): { z: number; x: number; y: number } | undefined {
  if (z === 'full') return undefined;
  const { sy, off } = diamondScale(r, split);
  // black where the diamonds meet (with split: the upper black end), white at the far apexes
  const py = z === 'black' ? off : (z === 'whiteB' ? 1 : -1) * (2 * sy + off);
  const lim = mag - 1;
  return { z: mag, x: 0, y: Math.max(-lim, Math.min(lim, -py * mag)) };
}

/** Diamond plot position (CSS px) of a pair (a = B′ or R′ with G′; upper = the B/G diamond). */
export function diamondPoint(r: Rect, a: number, g: number, upper: boolean, split = 0): [number, number] {
  const { sx, sy, off } = diamondScale(r, split);
  const x = (a - g) * sx, y = (a + g) * sy * (upper ? 1 : -1) + (upper ? off : -off);
  return [r.x + r.w / 2 + (x * r.w) / 2, r.y + r.h / 2 - (y * r.h) / 2];
}

export function drawDiamondGraticule(ctx: CanvasRenderingContext2D, r: Rect, split = 0) {
  ctx.save();
  ctx.font = FONT; ctx.textBaseline = 'middle';
  const outline = (upper: boolean, level: number, dash: number[]) => {
    const pts = [diamondPoint(r, 0, 0, upper, split), diamondPoint(r, level, 0, upper, split), diamondPoint(r, level, level, upper, split), diamondPoint(r, 0, level, upper, split)];
    ctx.setLineDash(dash);
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
  };
  for (const upper of [true, false]) {
    ctx.strokeStyle = GRID_DIM; ctx.lineWidth = 1;
    outline(upper, 0.5, [3, 3]);
    ctx.strokeStyle = GRID; ctx.lineWidth = 1.2;
    outline(upper, 1, []);
  }
  ctx.setLineDash([]);
  // centre line and corner names (100 % primaries and their sums)
  ctx.strokeStyle = GRID_DIM;
  const top = diamondPoint(r, 1, 1, true, split)[1], bottom = diamondPoint(r, 1, 1, false, split)[1];
  ctx.beginPath(); ctx.moveTo(r.x + r.w / 2, top - 6); ctx.lineTo(r.x + r.w / 2, bottom + 6); ctx.stroke();
  ctx.fillStyle = LABEL;
  const label = (t: string, [x, y]: [number, number], dx: number, dy: number, align: CanvasTextAlign) => { ctx.textAlign = align; ctx.fillText(t, x + dx, y + dy); };
  label('B', diamondPoint(r, 1, 0, true, split), 6, 0, 'left');
  label('G', diamondPoint(r, 0, 1, true, split), -6, 0, 'right');
  label('Cy', diamondPoint(r, 1, 1, true, split), 0, -2, 'center');
  label('R', diamondPoint(r, 1, 0, false, split), 6, 0, 'left');
  label('G', diamondPoint(r, 0, 1, false, split), -6, 0, 'right');
  label('Yl', diamondPoint(r, 1, 1, false, split), 0, 2, 'center');
  ctx.textAlign = 'left';
  const lx = Math.max(r.x + 2, diamondPoint(r, 0, 1, true, split)[0] - 44);
  ctx.fillText('B′/G′', lx, top + 4);
  ctx.fillText('R′/G′', lx, bottom - 4);
  ctx.restore();
}

/**
 * Vectorscope by tonal range (#180): the picture's Y′ axis split into shadows, mids and
 * highlights. The lowest band reaches below black and the highest above white, so sub-black and
 * super-white are measured too – they belong to the picture, however little one wants them.
 * `limits` are the two boundaries in % Y′.
 */
export function vectorBands(limits: [number, number] = [30, 70]): [number, number][] {
  const lo = Math.min(99, Math.max(1, limits[0])) / 100;
  const hi = Math.min(100, Math.max(lo * 100 + 1, limits[1])) / 100;
  return [[-1e3, lo], [lo, hi], [hi, 1e3]];
}

/**
 * Where the three circles sit in the plot area. `big` 0 = all three next to each other,
 * 1…3 = only that one, as large as the panel allows.
 */
export function vectorBandRects(r: Rect, big = 0): Rect[] {
  const one = (x: number, w: number): Rect => {
    const s = Math.max(10, Math.min(w - 8, r.h - 18));
    return { x: x + (w - s) / 2, y: r.y + (r.h - 18 - s) / 2 + 12, w: s, h: s };
  };
  if (big >= 1 && big <= 3) return [one(r.x, r.w)];
  const w = r.w / 3;
  return [0, 1, 2].map((i) => one(r.x + i * w, w));
}

/** Half side (CSS px) of the vectorscope's centre box: 2 % of the 100 % circle, independent of the gain. */
export const vectorCentreBox = (R: number) => Math.max(3, R * 0.9 * 0.02 * 2);
export function drawVectorGraticule(ctx: CanvasRenderingContext2D, r: Rect, cs: Colorspace, zoom: number, skinTol = 0, targets?: BarTargetSet, green?: { hue: number; tol: number }, centreBox = true, density: GridDensity = 'normal') {
  const R = r.w / 2, cx = r.x + R, cy = r.y + R;
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.lineWidth = 1; ctx.strokeStyle = GRID;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.9, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = GRID_DIM;
  if (density !== 'sparse') { ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke(); }
  if (density === 'dense') {
    // finer grid: rings at a third and two thirds of the outer circle, diagonals
    ctx.beginPath();
    for (const f of [0.3, 0.6]) { ctx.moveTo(cx + R * f, cy); ctx.arc(cx, cy, R * f, 0, Math.PI * 2); }
    const d = R * Math.SQRT1_2 * 0.9;
    ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d); ctx.moveTo(cx - d, cy + d); ctx.lineTo(cx + d, cy - d);
    ctx.stroke();
  }
  // fixed centre box (feedback 11/2026): its size ignores the gain, so its corners are a constant
  // reference for "a touch cool, never warm" when the trace is magnified
  if (centreBox) {
    const cb = vectorCentreBox(R);
    ctx.strokeStyle = GRID;
    ctx.strokeRect(cx - cb, cy - cb, cb * 2, cb * 2);
  }
  for (let a = 0; a < 360; a += density === 'sparse' ? 30 : density === 'dense' ? 5 : 10) {
    const rad = (a * Math.PI) / 180, l = a % 30 === 0 ? 0.06 : 0.03;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * R * 0.9, cy - Math.sin(rad) * R * 0.9);
    ctx.lineTo(cx + Math.cos(rad) * R * (0.9 - l), cy - Math.sin(rad) * R * (0.9 - l));
    ctx.stroke();
  }
  // skin-tone line (and the tolerance wedge used by the skin-tone waveform)
  const s = (SKIN_LINE_DEG * Math.PI) / 180;
  if (skinTol > 0) {
    const t = (skinTol * Math.PI) / 180;
    ctx.fillStyle = 'rgba(255, 170, 120, 0.08)';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 0.9, -(s + t), -(s - t)); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255, 170, 120, 0.5)'; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(s) * R, cy - Math.sin(s) * R); ctx.stroke();
  // green qualifier wedge (grass, foliage; match/core.ts GREEN_DEFAULT)
  if (green) {
    const g = (green.hue * Math.PI) / 180, t = (green.tol * Math.PI) / 180;
    ctx.fillStyle = 'rgba(120, 230, 120, 0.08)';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 0.9, -(g + t), -(g - t)); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120, 230, 120, 0.5)';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(g) * R, cy - Math.sin(g) * R); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const t100 = targets?.t100 ?? barTargets(cs, 1), t75 = targets?.t75 ?? barTargets(cs, 0.75);
  const box = Math.max(5, R * 0.05);
  t75.forEach((t, i) => {
    const [x, y] = vectorPoint(r, t.cb, t.cr, zoom);
    const ang = Math.atan2(t.cr, t.cb);
    if (!edgeMarker(ctx, r, x, y, `${t.label} 75`, GRID)) {
      ctx.strokeStyle = GRID;
      ctx.strokeRect(x - box, y - box, box * 2, box * 2);
      // label on the inner side of the 75 % box so it never leaves the plot
      ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t.label, x - Math.cos(ang) * box * 2.6, y + Math.sin(ang) * box * 2.6);
    }
    const [x1, y1] = vectorPoint(r, t100[i].cb, t100[i].cr, zoom);
    if (zoom === 1) { ctx.strokeStyle = GRID; ctx.beginPath(); ctx.arc(x1, y1, box * 0.6, 0, Math.PI * 2); ctx.stroke(); }
  });
  ctx.restore();
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(targets?.label ?? `Rec.${cs}`, r.x + 2, r.y + 2);
  if (zoom !== 1) {
    // unmistakable zoom badge: targets outside the view sit as arrows on the rim
    const label = `×${zoom} ZOOM`;
    ctx.font = '600 11px ui-monospace, Menlo, monospace';
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(255, 184, 64, 0.9)'; ctx.fillRect(r.x + r.w - w - 2, r.y + 2, w, 16);
    ctx.fillStyle = '#111'; ctx.textAlign = 'right'; ctx.fillText(label, r.x + r.w - 7, r.y + 4);
    ctx.font = FONT;
  }
}

/** Target outside the (zoomed) circle: triangle on the rim pointing to it, with label. Returns true if drawn. */
function edgeMarker(ctx: CanvasRenderingContext2D, r: Rect, x: number, y: number, label: string, color: string) {
  const R = r.w / 2, cx = r.x + R, cy = r.y + R;
  const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
  if (d <= R * 0.93) return false;
  const ux = dx / d, uy = dy / d, px = cx + ux * R * 0.9, py = cy + uy * R * 0.9, s = 6;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px + ux * s, py + uy * s);
  ctx.lineTo(px - uy * s * 0.7, py + ux * s * 0.7);
  ctx.lineTo(px + uy * s * 0.7, py - ux * s * 0.7);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, px - ux * 16, py - uy * 12);
  return true;
}

/** User colour targets (match/core.ts ColorTarget: measured signal or CI definition). */
export type VectorTarget = ColorTarget;

/**
 * Gamut boundaries (hexagon through 100 % primaries/secondaries of each gamut, expressed
 * in the source's encoding) and user colour-match targets.
 */
export function drawVectorExtras(ctx: CanvasRenderingContext2D, r: Rect, cs: Colorspace, zoom: number, gamuts: ('709' | 'p3' | '2020')[], targets: VectorTarget[], transfer: Transfer, srcGamut: GamutId = cs, hlgLw = 1000) {
  const src = GAMUTS[srcGamut];
  const enc = (v: number) => {
    const a = Math.abs(v), sgn = Math.sign(v);
    // log curves: scene-linear 1.0 = diffuse white
    return sgn * (transfer === 'pq' ? pqEncode(a * 203) : transfer === 'hlg' ? hlgFromNits(a * 203) : isLog(transfer) ? sceneToSignal(a, transfer) : Math.pow(a, 1 / 2.4));
  };
  const colors: Record<string, string> = { '709': 'rgba(255,255,255,0.8)', p3: 'rgba(255,200,60,0.85)', '2020': 'rgba(60,220,255,0.85)' };
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.font = FONT;
  gamuts.forEach((g, gi) => {
    const m = gamutConvert(GAMUTS[g], src);
    const corners: [number, number, number][] = [[1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1], [1, 0, 1]];
    ctx.strokeStyle = colors[g]; ctx.setLineDash(g === '709' ? [] : [5, 3]); ctx.lineWidth = 1.2;
    ctx.beginPath();
    corners.forEach((c, i) => {
      const lin = [0, 1, 2].map((k) => m[k * 3] * c[0] + m[k * 3 + 1] * c[1] + m[k * 3 + 2] * c[2]);
      const [R_, G_, B_] = lin.map(enc);
      const { cb, cr } = ycbcr(R_, G_, B_, cs);
      const [x, y] = vectorPoint(r, cb, cr, zoom);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = colors[g]; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(GAMUTS[g].name, r.x + r.w - 4, r.y + r.h - 4 - gi * 13);
  });
  ctx.restore();
  for (const t of targets) {
    const sig = targetSignal(t, { transfer, gamut: srcGamut, hlgLw });
    const { cb, cr } = ycbcr(sig[0], sig[1], sig[2], cs);
    const [x, y] = vectorPoint(r, cb, cr, zoom);
    const css = `rgb(${(t.ci?.v ?? sig).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(',')})`;
    if (edgeMarker(ctx, r, x, y, t.name, css)) continue;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = css; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(t.name, x + 10, y);
  }
}

/** Plot position of a chromaticity; xy is converted to u′v′ when uv is set. */
export function cieToPlot(r: Rect, x: number, y: number, uv = false) {
  const v = uv ? CIE_VIEW_UV : CIE_VIEW;
  if (uv) [x, y] = xyToUv([x, y]);
  return [r.x + ((x - v.x0) / (v.x1 - v.x0)) * r.w, r.y + r.h - ((y - v.y0) / (v.y1 - v.y0)) * r.h] as const;
}

/** Standard white points on the chromaticity diagram (#181): D65, D55 and the DCI white. */
export const CIE_WHITES: [string, number, number][] = [['D65', 0.3127, 0.329], ['D55', 0.33243, 0.34744], ['DCI', 0.314, 0.351]];

export function drawCieGraticule(ctx: CanvasRenderingContext2D, r: Rect, cs: Colorspace, o: { uv?: boolean; gamut?: GamutId; target?: GamutId } = {}) {
  const uv = !!o.uv;
  ctx.lineWidth = 1; ctx.font = FONT;
  ctx.strokeStyle = GRID_DIM; ctx.fillStyle = LABEL;
  const every = r.w < 320 ? 2 : 1;
  const view = uv ? CIE_VIEW_UV : CIE_VIEW;
  const grid = (a: number, b: number) => {
    const [x0, y0] = [r.x + ((a - view.x0) / (view.x1 - view.x0)) * r.w, r.y + r.h - ((b - view.y0) / (view.y1 - view.y0)) * r.h];
    return [x0, y0] as const;
  };
  for (let i = 0; i <= (uv ? 6 : 8); i++) {
    const v = i / 10;
    const [x] = grid(v, 0), [, y] = grid(0, v);
    ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke();
    if (i % every) continue;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(v.toFixed(1), x, r.y + r.h + 3);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(v.toFixed(1), r.x - 4, y);
  }
  ctx.beginPath();
  SPECTRAL_LOCUS.forEach(([, x, y], i) => { const [px, py] = cieToPlot(r, x, y, uv); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'; ctx.fill();
  ctx.strokeStyle = 'rgba(230, 230, 230, 0.7)'; ctx.stroke();
  ctx.fillStyle = 'rgba(230, 230, 230, 0.55)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (const [nm, x, y] of SPECTRAL_LOCUS) {
    if (![460, 480, 500, 520, 540, 560, 580, 600, 620].includes(nm) || (r.w < 320 && nm % 40 !== 20 && nm !== 460)) continue;
    const [px, py] = cieToPlot(r, x, y, uv);
    // a small diagram: the wavelength at the top would run into the title in the corner
    const lx = px + (x < 0.3 ? -26 : 5);
    if (!uv && py < r.y + 20 && lx < r.x + 4 + ctx.measureText('CIE 1931 xy').width) continue;
    ctx.fillText(String(nm), lx, py);
  }
  const src = o.gamut ?? cs;
  const tri: [GamutId, string][] = [['709', 'rgba(255,255,255,0.75)'], ['p3', 'rgba(255,200,60,0.7)'], ['2020', 'rgba(60,220,255,0.7)']];
  // the source primaries as a fourth triangle when they are none of the three (601, camera gamuts, ACES)
  if (!tri.some(([k]) => k === src)) tri.push([src, 'rgba(255,120,200,0.8)']);
  // the target of the gamut warning (#181) is drawn solid and thicker: that is the line the
  // percentage below the diagram counts against
  if (o.target && !tri.some(([k]) => k === o.target)) tri.push([o.target, 'rgba(255,255,255,0.75)']);
  tri.forEach(([k, c], i) => {
    const g = GAMUTS[k];
    ctx.strokeStyle = c; ctx.setLineDash(k === src || k === o.target ? [] : [4, 3]);
    ctx.lineWidth = k === o.target ? 2 : 1;
    ctx.beginPath();
    [g.r, g.g, g.b].forEach(([x, y], j) => { const [px, py] = cieToPlot(r, x, y, uv); if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.closePath();
    ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.beginPath(); [g.r, g.g, g.b].forEach(([x, y], j) => { const [px, py] = cieToPlot(r, x, y, uv); if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.closePath(); ctx.stroke(); ctx.restore();
    ctx.fillStyle = c; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    if (uv) { ctx.textBaseline = 'bottom'; ctx.fillText(g.name, r.x + r.w - 4, r.y + r.h - 4 - (tri.length - 1 - i) * 13); } else ctx.fillText(g.name, r.x + r.w - 4, r.y + 4 + i * 13);
  });
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  // D65 as a ring, D55 and the DCI white as small crosses with their names
  for (const [name, x, y] of CIE_WHITES) {
    const [px, py] = cieToPlot(r, x, y, uv);
    ctx.strokeStyle = name === 'D65' ? '#fff' : 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    if (name === 'D65') ctx.arc(px, py, 3, 0, Math.PI * 2);
    else { ctx.moveTo(px - 3, py); ctx.lineTo(px + 3, py); ctx.moveTo(px, py - 3); ctx.lineTo(px, py + 3); }
    ctx.stroke();
    // D55 and DCI sit close together: the labels go to opposite sides
    if (name !== 'D65' && r.w >= 240) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.textBaseline = 'middle';
      ctx.textAlign = name === 'DCI' ? 'right' : 'left';
      ctx.fillText(name, px + (name === 'DCI' ? -5 : 5), py);
    }
  }
  const sw = GAMUTS[src].white;
  if (Math.abs(sw[0] - 0.3127) > 1e-4 || Math.abs(sw[1] - 0.329) > 1e-4) {
    const [ax, ay] = cieToPlot(r, sw[0], sw[1], uv);
    ctx.strokeStyle = 'rgba(255,120,200,0.9)'; ctx.beginPath(); ctx.arc(ax, ay, 3, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = uv ? 'bottom' : 'top';
  ctx.fillText(uv ? 'CIE 1976 u′v′' : 'CIE 1931 xy', r.x + 4, uv ? r.y + r.h - 4 : r.y + 4);
}

/**
 * @param ghost reference histograms (ghost.ts histOf) drawn as outlines in the reference colour
 */
export function drawHistogram(ctx: CanvasRenderingContext2D, r: Rect, src: Source, mode: 'rgb' | 'luma' | 'split' | 'alpha', log: boolean, ghost?: { hist: Float32Array[]; color: string; alpha: number }) {
  const st = src.stats;
  ctx.strokeStyle = GRID_DIM; ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const x = Math.round(r.x + (r.w * i) / 10) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.stroke();
  }
  ctx.fillStyle = LABEL; ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let i = 0; i <= 10; i += 2) {
    // the outer labels stay inside the panel
    const half = ctx.measureText(String(i * 10)).width / 2;
    ctx.fillText(String(i * 10), Math.max(half + 1, Math.min(r.x + (r.w * i) / 10, ctx.canvas.clientWidth ? ctx.canvas.clientWidth - half - 1 : Infinity)), r.y + r.h + 4);
  }
  if (!st) return;
  const chans: [number, string][] = mode === 'alpha' ? [[4, 'rgba(80,230,220,0.9)']] : mode === 'luma' ? [[3, 'rgba(235,235,235,0.85)']]
    : [[0, 'rgba(255,70,70,0.75)'], [1, 'rgba(70,255,90,0.75)'], [2, 'rgba(80,120,255,0.8)']];
  const rows = mode === 'split' ? 3 : 1;
  const tf = (v: number) => (log ? Math.log1p(v) : v);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  chans.forEach(([c, col], i) => {
    const h = c === 4 ? st.alpha?.hist : st.hist[c];
    if (!h) return;
    // ignore the extreme bins for scaling so that clipped areas do not flatten the rest
    let max = 1;
    for (let b = 1; b < 255; b++) max = Math.max(max, tf(h[b]));
    const row = rows === 1 ? 0 : i, rh = r.h / rows, base = r.y + rh * (row + 1);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(r.x, base);
    for (let b = 0; b < 256; b++) ctx.lineTo(r.x + ((b + 0.5) / 256) * r.w, base - Math.min(1, tf(h[b]) / max) * (rh - 2));
    ctx.lineTo(r.x + r.w, base); ctx.closePath(); ctx.fill();
    if (ghost && c !== 4) {
      // reference: same scaling rule on its own counts (sample numbers differ between sources)
      const g = ghost.hist[c];
      let gm = 1;
      for (let b = 1; b < 255; b++) gm = Math.max(gm, tf(g[b]));
      ctx.save();
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = ghost.alpha;
      ctx.strokeStyle = ghost.color; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let b = 0; b < 256; b++) { const x = r.x + ((b + 0.5) / 256) * r.w, y = base - Math.min(1, tf(g[b]) / gm) * (rh - 2); if (b) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
      ctx.restore();
    }
  });
  ctx.restore();
  ctx.textAlign = 'left'; ctx.fillStyle = LABEL;
  const clip = (a: number[]) => `${(Math.max(...a) * 100).toFixed(2)} %`;
  ctx.fillText(`Clip ▼ ${clip(st.clipLow)}   ▲ ${clip(st.clipHigh)}${log ? '   log' : ''}`, r.x + 4, r.y + 2);
}

const pct = (v: number) => `${(v * 100).toFixed(1)} %`;

export function probeLines(src: Source, rgb: [number, number, number], unit: Unit): string[] {
  const { y, cb, cr } = ycbcr(rgb[0], rgb[1], rgb[2], src.colorspace);
  const bits = unit === 'bit8' ? 8 : 10;
  const fmt = (v: number) => (unit === 'percent' || unit === 'nits' || unit === 'stop' ? (v * 100).toFixed(1) : Math.round(codeValue(v, bits)).toString());
  const lines = [
    `x ${src.probe!.x}  y ${src.probe!.y}`,
    `R ${fmt(rgb[0])}  G ${fmt(rgb[1])}  B ${fmt(rgb[2])}`,
    `Y' ${pct(y)}  Cb ${cb >= 0 ? '+' : ''}${(cb * 100).toFixed(1)}  Cr ${cr >= 0 ? '+' : ''}${(cr * 100).toFixed(1)}`,
    hexLine(rgb, src),
  ];
  const alpha = src.alphaAt?.(src.probe!.x, src.probe!.y);
  if (alpha !== undefined) lines.push('A ' + pct(alpha));
  if (!isGamma(src.transfer) || unit === 'nits') lines.push(`≈ ${levelText(y, src.transfer, src.hlgLw)}`);
  if (unit === 'stop') lines.push(t('scope.probeStop', { stops: stopLabel(stopsOf(y, src.transfer)) }));
  return lines;
}

export function drawTextBox(ctx: CanvasRenderingContext2D, x: number, y: number, lines: string[], align: 'left' | 'right' = 'left') {
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 12, h = lines.length * 15 + 8;
  const bx = align === 'right' ? x - w : x;
  ctx.fillStyle = 'rgba(8, 9, 11, 0.78)'; ctx.fillRect(bx, y, w, h);
  ctx.fillStyle = '#e8e8e8'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, bx + 6, y + 5 + i * 15));
}

/** Label column of the Measurements panel (monospace, at least 11 characters wide). */
const col = (k: Key) => `${t(k).padEnd(10)} `;

export function statsLines(src: Source, displayFps: number): string[] {
  const st = src.stats, info = src.info;
  const lines = [
    src.name,
    `${col('scope.stats.status')}${src.status}${src.message ? ` – ${src.message}` : ''}`,
    `${col('scope.stats.analysis')}${src.width}×${src.height}  ${src.yuv ? t('scope.stats.yuvPath', { range: src.yuv.full ? 'full' : 'narrow', bits: src.yuv.bits }) : `${src.depth} bit R′G′B′`}`,
  ];
  if (info?.note) lines.push(`${col('scope.stats.note')}${bridgeText(info, 'note')}`);
  if (info) {
    // #219: field order and de-interlacing of the bridge (server/interlace.mjs)
    const scan = info.deinterlaced ? t('scope.stats.deinterlaced') : info.interlaced ? t('scope.stats.interlaced') : t('scope.stats.progressive');
    const order = info.interlaced && info.fields ? `, ${t(info.fields === 'bff' ? 'scope.stats.bff' : 'scope.stats.tff')}` : '';
    const forced = info.fieldsForced ? ` (${t('scope.stats.forced')})` : '';
    lines.push(`${col('scope.stats.scan')}${scan}${order}${forced}; ${t('scope.stats.wholeFrames')}`);
  }
  if (info) {
    lines.push(`${col('scope.stats.source')}${info.sourceWidth}×${info.sourceHeight}  ${info.codec ?? ''} ${info.pixFmt ?? ''}`);
    if (info.transport === 'h264') lines.push(`${col('scope.stats.transport')}${t('scope.stats.h264')}`);
    lines.push(`${col('scope.stats.metadata')}${info.matrix}/${info.primaries}/${info.transfer}  ${info.range}`);
  }
  lines.push(`${col('scope.stats.evaluation')}Rec.${src.colorspace}  ${transferLabel(src.transfer)}${src.transfer === 'hlg' ? ` (Lw ${src.hlgLw})` : ''}  ${GAMUTS[src.gamut].name}`);
  lines.push(`${col('scope.stats.frames')}${t('scope.stats.fps', { fps: src.fps, shown: displayFps })}${src.dropped ? `  ${t('scope.stats.dropped', { n: src.dropped })}` : ''}`);
  if (st) {
    const n = (v: number) => (isGamma(src.transfer) ? '' : `  (${levelText(v, src.transfer, src.hlgLw)})`);
    lines.push('');
    lines.push(`Y' min     ${pct(st.yMin)}${n(st.yMin)}`);
    lines.push(`Y' max     ${pct(st.yMax)}${n(st.yMax)}`);
    lines.push(`${`Y' ${t('scope.stats.mean')}`.padEnd(10)} ${pct(st.yAvg)}${n(st.yAvg)}`);
    lines.push(`Clip ▲ RGB ${st.clipHigh.map((v) => (v * 100).toFixed(2)).join(' / ')} %`);
    lines.push(`Clip ▼ RGB ${st.clipLow.map((v) => (v * 100).toFixed(2)).join(' / ')} %`);
    if (st.cll) {
      // CTA-861.3: MaxCLL / MaxFALL since the last reset (whole frames), plus this frame
      const l = src.lightLevel;
      lines.push(`CLL/FALL   ${Math.round(st.cll.max)} / ${Math.round(st.cll.avg)} cd/m² (Frame)`);
      lines.push(`MaxCLL     ${l.frames ? `${Math.round(l.maxCll)} cd/m²  MaxFALL ${Math.round(l.maxFall)} cd/m²  (${l.frames} Frames)` : t('scope.stats.noRoiOnly')}`);
    }
  }
  if (st) lines.push(`${col('scope.stats.statistics')}${src.statsPerf.path === 'gpu' ? t('scope.stats.gpu') : t('scope.stats.cpu')} · ${t('scope.stats.mainThread', { ms: src.statsPerf.ms.toFixed(2) })}`);
  lines.push(...latencyLines(src.latency.summary(), src.kind === 'stream' && src.lowLatency), ...rtpLines(src.rtpInfo, src.rtpStats), ...st2110Lines(src.st2110));
  lines.push('', ...r103Lines(src));
  return lines;
}

/**
 * EBU R 103 v3.0 block of the Messwerte panel: share of the area outside the preferred
 * range −5/105 % (R, G, B or Y, after the measurement filter) and outside the total range.
 */
export function r103Lines(src: Source): string[] {
  const r = src.r103Stats();
  if (!r) return ['R 103      –'];
  const p2 = (v: number) => `${(v * 100).toFixed(2)} %`;
  const ext = (v: number) => `${(v * 100).toFixed(1)}`;
  const out = [
    `R 103      ${t('scope.r103.pref', { pct: p2(r.pref) })}${r.alarm ? `  ${t('scope.r103.alarm')}` : `  ${t('scope.r103.reportFrom')}`}`,
    `           ${t('scope.r103.total', { pct: p2(r.total) })}${r.total > 0 ? `  ${t('scope.r103.hardLimit')}` : ''}`,
    `           min R/G/B/Y ${r.min.map(ext).join(' / ')} %  max ${r.max.map(ext).join(' / ')} %`,
  ];
  if (!src.yuv) out.push(`           ${t('scope.r103.rgbSource')}`);
  else if (src.yuv.full) out.push(`           ${t('scope.r103.fullRange')}`);
  if (src.info && src.info.sourceWidth > r.width) out.push(`           ${t('scope.r103.scaled', { w: r.width, h: r.height })}`);
  return out;
}

/** 3D volume overlay: wire frame of the target, axis labels (cube.ts, same projection as the shader). */
export function drawCubeGraticule(ctx: CanvasRenderingContext2D, r: Rect, c: CubeSettings, srcGamut: GamutId, nits: number, probe: number[] | null, cs: Colorspace = '709') {
  const rot = cubeRotation(c.yaw, c.pitch), view = { zoom: c.zoom ?? 1, panX: c.panX ?? 0, panY: c.panY ?? 0 };
  const P = (q: number[]): [number, number] => { const [x, y] = cubeProject(rot, q, view); return [r.x + (x * 0.5 + 0.5) * r.w, r.y + (0.5 - y * 0.5) * r.h]; };
  const line = (pts: number[][], style: string, width = 1, dash: number[] = []) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash);
    ctx.beginPath(); pts.forEach((q, i) => { const [x, y] = P(q); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke();
  };
  const STRONG = 'rgba(235, 220, 170, 0.85)', SOFT = 'rgba(210, 190, 120, 0.3)';
  // small panels: only end and middle ticks are labelled
  const dense = Math.min(r.w, r.h) < 320;
  ctx.save();
  ctx.font = FONT; ctx.fillStyle = LABEL; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const label = (t: string, q: number[], dx = 0, dy = 0) => { const [x, y] = P(q); ctx.fillText(t, x + dx, y + dy); };
  /** axis with ticks: values along a line q(v), tick labels next to it */
  const axis = (q: (v: number) => number[], vals: number[], fmt: (v: number) => string, name: string, namePos: number) => {
    line([q(vals[0]), q(vals[vals.length - 1])], STRONG, 1.5);
    for (const v of vals) {
      const [x, y] = P(q(v));
      ctx.fillStyle = STRONG; ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      if (dense && v !== vals[0] && v !== vals[vals.length - 1] && Math.abs(v) !== 50 && v !== 0.5) continue;
      ctx.fillStyle = LABEL; ctx.fillText(fmt(v), x + 12, y - 7);
    }
    ctx.fillStyle = '#f0e6c8'; label(name, q(namePos));
  };
  const steps = [0, 0.25, 0.5, 0.75, 1];
  if (c.space === 'rgb') {
    // faint 25 % grid on the three faces through black, strong cube edges
    for (const t of [0.25, 0.5, 0.75]) {
      line([qFromRgb([t, 0, 0]), qFromRgb([t, 1, 0]), qFromRgb([t, 1, 1])], SOFT, 1, [2, 3]);
      line([qFromRgb([0, t, 0]), qFromRgb([1, t, 0]), qFromRgb([1, t, 1])], SOFT, 1, [2, 3]);
      line([qFromRgb([0, 0, t]), qFromRgb([1, 0, t]), qFromRgb([1, 1, t])], SOFT, 1, [2, 3]);
    }
    for (const l of cubeWireframe('rgb', srcGamut, srcGamut, nits)) line(l, STRONG, 1.5);
    line([qFromRgb([0, 0, 0]), qFromRgb([1, 1, 1])], 'rgba(235,235,235,0.5)', 1, [4, 3]);
    const pct = (v: number) => `${Math.round(v * 100)}`;
    axis((v) => qFromRgb([v, 0, 0]), steps, pct, 'R′ %', 1.14);
    axis((v) => qFromRgb([0, v, 0]), steps, pct, 'G′ %', 1.14);
    axis((v) => qFromRgb([0, 0, v]), steps, pct, 'B′ %', 1.14);
    label(t('scope.cube.white'), qFromRgb([1.06, 1.06, 1.06]));
  } else if (c.space === 'ycbcr') {
    for (const l of cubeWireframe('ycbcr', srcGamut, srcGamut, nits, 24, LUMA[cs])) line(l, STRONG, 1.5);
    axis((v) => qFromYcc([v, 0, 0]), steps, (v) => `${Math.round(v * 100)}`, 'Y′ %', 1.1);
    axis((v) => qFromYcc([0.5, v, 0]), [-0.5, -0.25, 0, 0.25, 0.5], (v) => (v ? v.toFixed(2) : ''), 'Cb', 0.6);
    axis((v) => qFromYcc([0.5, 0, v]), [-0.5, -0.25, 0, 0.25, 0.5], (v) => (v ? v.toFixed(2) : ''), 'Cr', 0.6);
  } else if (c.space === 'hsv') {
    for (const l of cubeWireframe('hsv', srcGamut, srcGamut, nits)) line(l, STRONG, 1.5);
    for (const sv of [0.5, 1]) line(Array.from({ length: 49 }, (_, i) => qFromHsv([(i / 48) * 360, sv, 1])), SOFT, 1, [2, 3]);
    axis((v) => qFromHsv([0, 0, v]), steps, (v) => `${Math.round(v * 100)}`, 'V %', 1.12);
    for (const [n, hd] of [['R', 0], ['Yl', 60], ['G', 120], ['Cy', 180], ['B', 240], ['Mg', 300]] as [string, number][]) label(n, qFromHsv([hd, 1.15, 1]));
  } else if (c.space === 'xyz') {
    for (const l of cubeWireframe('xyz', c.gamut, srcGamut, nits)) line(l, STRONG, 1.5);
    axis((v) => qFromXyz([v, 0, 0]), steps, (v) => v.toFixed(2), 'X', 1.14);
    axis((v) => qFromXyz([0, v, 0]), steps, (v) => v.toFixed(2), 'Y', 1.14);
    axis((v) => qFromXyz([0, 0, v]), steps, (v) => v.toFixed(2), 'Z', 1.14);
  } else if (c.space === 'chl') {
    for (const l of cubeWireframe('chl', c.gamut, srcGamut, nits)) line(l, STRONG, 1.5);
    axis((v) => qFromChl([0, 0, v]), [0, 90, 180, 270, 360], (v) => `${v}°`, 'h', 380);
    axis((v) => qFromChl([v, 0, 0]), [0, 25, 50, 75, 100], (v) => `${v}`, 'L*', 112);
    axis((v) => qFromChl([0, v, 0]), [0, 50, 100], (v) => `${v}`, 'C*', 125);
  } else if (c.space === 'lab') {
    for (const l of cubeWireframe('lab', c.gamut, srcGamut, nits)) line(l, STRONG, 1.5);
    // chroma rings 50 and 100 at L* 50, the a*/b* axes through L* 50
    for (const ch of [50, 100]) line(Array.from({ length: 49 }, (_, i) => qFromLab([50, ch * Math.cos((i / 48) * 2 * Math.PI), ch * Math.sin((i / 48) * 2 * Math.PI)])), SOFT, 1, [2, 3]);
    axis((v) => qFromLab([v, 0, 0]), [0, 25, 50, 75, 100], (v) => `${v}`, 'L*', 112);
    axis((v) => qFromLab([50, v, 0]), [-100, -50, 0, 50, 100], (v) => (v ? `${v}` : ''), 'a*', 122);
    axis((v) => qFromLab([50, 0, v]), [-100, -50, 0, 50, 100], (v) => (v ? `${v}` : ''), 'b*', 122);
  } else {
    for (const l of cubeWireframe('ictcp', c.gamut, srcGamut, nits)) line(l, STRONG, 1.5);
    axis((v) => qFromIctcp([v, 0, 0]), [0, 0.25, 0.5, 0.75, 1], (v) => v.toFixed(2), 'I', 1.08);
    axis((v) => qFromIctcp([0.4, v, 0]), [-0.25, 0, 0.25], (v) => (v ? v.toFixed(2) : ''), 'CT', 0.32);
    axis((v) => qFromIctcp([0.4, 0, v]), [-0.25, 0, 0.25], (v) => (v ? v.toFixed(2) : ''), 'CP', 0.32);
  }
  ctx.setLineDash([]);
  if (probe) { ctx.strokeStyle = '#00dcff'; ctx.lineWidth = 1.5; const [x, y] = P(probe); ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  // What is plotted – and nothing else: the gesture sentence is an HTML hint above the panel,
  // it was 700 px of text that ran off a panel below ~1000 px and over the smoothing note.
  ctx.fillText(`${CUBE_SPACE_LABELS[c.space]}${SIGNAL_SPACES.includes(c.space) ? ' · 0–100 %' : ` · ${t('scope.cube.wireframe', { gamut: GAMUTS[c.gamut].name })}`}`, r.x + 4, r.y + r.h - 4, Math.max(1, r.w - 8));
  ctx.restore();
}

/** waveform level → position inside r along one axis (same mapping as waveY in the shader) */
const lvl = (v: number, a: number, len: number, flip: boolean) => { const f = (v - WAVE_MIN) / (WAVE_MAX - WAVE_MIN); return flip ? a + (1 - f) * len : a + f * len; };

/**
 * Saturation over luma (idea: Nobe OmniScope "Sat / Lum"; own implementation): x = Y′, y = length of
 * the CbCr vector / 0.5 (100 % ≈ a fully saturated primary, 75 % bars ≈ 75 %). Desaturated pixels sit
 * at the bottom; bulges top right = saturated highlights, top left = coloured shadows.
 */
export function drawSatLumGraticule(ctx: CanvasRenderingContext2D, r: Rect) {
  ctx.save(); ctx.font = FONT; ctx.lineWidth = 1;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    const x = Math.round(lvl(v, r.x, r.w, false)) + 0.5;
    ctx.strokeStyle = v === 0 || v === 1 ? GRID : GRID_DIM; ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(`${v * 100}`, x, r.y + r.h + 3);
  }
  for (const s of [0, 0.25, 0.5, 0.75, 1]) {
    const y = Math.round(r.y + r.h - (s / 1.2) * r.h) + 0.5;
    ctx.strokeStyle = s === 0 || s === 1 ? GRID : GRID_DIM; ctx.beginPath(); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(`${s * 100}`, r.x - 4, y);
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(t('scope.satlum.axes'), r.x + 4, r.y + 4);
  ctx.restore();
}

export const CHANNEL_PAIRS = ['R′ / G′', 'R′ / B′', 'G′ / B′', 'Y′ / Cb', 'Y′ / Cr', 'Cb / Cr'];

/** Channel plot: two channels as x/y (idea: OmniScope "Channel Plot"); diagonal = equal channels. */
export function drawChannelPlotGraticule(ctx: CanvasRenderingContext2D, r: Rect, pair: number) {
  const [nx, ny] = CHANNEL_PAIRS[pair].split(' / ');
  const chroma = (axis: 0 | 1) => (pair === 5 || (axis === 1 && (pair === 3 || pair === 4)));
  ctx.save(); ctx.font = FONT; ctx.lineWidth = 1;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    const x = Math.round(lvl(v, r.x, r.w, false)) + 0.5, y = Math.round(lvl(v, r.y, r.h, true)) + 0.5;
    ctx.strokeStyle = v === 0 || v === 1 ? GRID : GRID_DIM;
    ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke();
    ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(chroma(0) ? (v - 0.5).toFixed(2) : `${v * 100}`, x, r.y + r.h + 3);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(chroma(1) ? (v - 0.5).toFixed(2) : `${v * 100}`, r.x - 4, y);
  }
  if (pair < 3) {
    // neutral: both channels equal
    ctx.strokeStyle = 'rgba(235,235,235,0.45)'; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(lvl(0, r.x, r.w, false), lvl(0, r.y, r.h, true)); ctx.lineTo(lvl(1, r.x, r.w, false), lvl(1, r.y, r.h, true)); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(`${t('scope.chplot.axes', { y: ny, x: nx })}${pair < 3 ? ` · ${t('scope.chplot.diagonal')}` : ''}`, r.x + 4, r.y + 4);
  ctx.restore();
}

/**
 * LUT volume points on the overlay: output of every lattice point in its own colour (and the
 * input lattice as small grey dots), projected like the picture's volume.
 */
export function drawLutVolume(ctx: CanvasRenderingContext2D, r: Rect, c: CubeSettings, pts: { inp: number[]; out: number[] }[], q: (rgb: number[]) => number[], showInput: boolean) {
  const rot = cubeRotation(c.yaw, c.pitch), view = { zoom: c.zoom ?? 1, panX: c.panX ?? 0, panY: c.panY ?? 0 };
  const P = (v: number[]): [number, number] => { const [x, y] = cubeProject(rot, v, view); return [r.x + (x * 0.5 + 0.5) * r.w, r.y + (0.5 - y * 0.5) * r.h]; };
  ctx.save();
  if (showInput) {
    ctx.fillStyle = 'rgba(200,200,200,0.35)';
    for (const p of pts) { const [x, y] = P(q(p.inp)); ctx.fillRect(x - 0.5, y - 0.5, 1.5, 1.5); }
  }
  const cl = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  for (const p of pts) {
    const [x, y] = P(q(p.out));
    ctx.fillStyle = `rgb(${cl(p.out[0])},${cl(p.out[1])},${cl(p.out[2])})`;
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  ctx.restore();
}
