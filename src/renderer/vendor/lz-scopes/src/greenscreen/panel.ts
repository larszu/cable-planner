// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Panel "Green Screen" (#283): settings, the picture modes' parameters and the 2D read-outs.
// The panel is a picture panel in disguise (panel.ts `gsAlias`): the GPU draws the heat map,
// spill, matte or live key; this file adds the numbers and the multi-camera table.

import { hexToRgb } from '../color';
import { drawTextBox } from '../graticule';
import { num, t } from '../i18n';
import type { GsRender, PictureMode, Rect } from '../renderer';
import type { Source } from '../sources';
import { nominalKey, rankCameras, sanitizeGs, type GsAnalysis, type GsParams, type KeyKind } from './core';

export type GsView = 'heat' | 'spill' | 'key' | 'comp' | 'compare';
export const GS_VIEWS: readonly GsView[] = ['heat', 'spill', 'key', 'comp', 'compare'];
export type GsBackdrop = 'colour' | 'checker' | 'gradient' | 'image';

export interface GsPanel {
  view?: GsView; kind?: KeyKind; tol?: number; soft?: number; spill?: number;
  /** live key: limit the key channel on the subject */
  despill?: boolean;
  /** heat map: deviation of brightness (default) or of saturation */
  chroma?: boolean;
  /** full scale of the heat map: stops (brightness) or fraction of the saturation */
  scale?: number;
  bg?: GsBackdrop; bgColour?: string;
  /** sources of the comparison (empty = the first eight video sources) */
  sources?: string[];
}

export const GS_MODE: Record<Exclude<GsView, 'compare'>, PictureMode> = { heat: 'gsheat', spill: 'gsspill', key: 'gskey', comp: 'gscomp' };
export const isGsMode = (m: PictureMode) => m === 'gsheat' || m === 'gsspill' || m === 'gskey' || m === 'gscomp';
export const gsParams = (g: GsPanel | undefined): GsParams => sanitizeGs({ kind: g?.kind, tol: g?.tol, soft: g?.soft, spill: g?.spill });
export const gsScaleOf = (g: GsPanel | undefined) => g?.scale ?? (g?.chroma ? 0.3 : 1);

/** The backdrop image of the live key (one for all panels; not stored with the layout). */
let image: { bitmap: ImageBitmap | HTMLImageElement | HTMLCanvasElement; name: string } | null = null;
export const setGsImage = (bitmap: ImageBitmap | HTMLImageElement | HTMLCanvasElement | null, name = '') => { image = bitmap ? { bitmap, name } : null; };
export const gsImageName = () => image?.name ?? '';

/** What the renderer needs: the numbers of this source and the panel's settings. */
export function gsRender(g: GsPanel | undefined, src: Source): GsRender {
  const par = gsParams(g), a = src.greenScreen(par), nom = nominalKey(par.kind, src.colorspace);
  const bg = g?.bg ?? 'colour', type = bg === 'checker' ? 1 : bg === 'gradient' ? 2 : bg === 'image' && image ? 3 : 0;
  return {
    kind: par.kind, key: a ? [a.cb, a.cr] : [nom.cb, nom.cr], tol: par.tol, soft: par.soft,
    medY: a?.y ?? 0.5, medS: a?.sat ?? Math.hypot(nom.cb, nom.cr) * 0.5, scale: gsScaleOf(g), chroma: !!g?.chroma, spill: par.spill, despill: !!g?.despill,
    bg: { type, colour: hexToRgb(g?.bgColour ?? '#3b6ea8') as [number, number, number], image: type === 3 ? image!.bitmap : null },
  };
}

const f1 = (v: number) => num(v, 1), f2 = (v: number) => num(v, 2), sgn = (v: number, d = 2) => (v >= 0 ? '+' : '−') + num(Math.abs(v), d);

/** Read-out lines of one analysis (what the current view needs). */
export function gsLines(a: GsAnalysis | null, view: GsView, kind: KeyKind): string[] {
  if (!a) return [t('gs.info.none', { kind: t(`gs.kind.${kind}`) })];
  const screen = t('gs.info.screen', { hue: Math.round(a.hue), sat: f2(a.sat), y: f1(a.y * 100), share: f1(a.share * 100) });
  const even = t('gs.info.even', { max: f2(a.stopsMax), lo: sgn(a.stopsLo), hi: sgn(a.stopsHi), score: a.score, verdict: t(`gs.verdict.${a.verdict}`) });
  const spread = t('gs.info.spread', { hue: f1(a.hueSd), sat: f2(a.satSd), lo: sgn(a.satLoPct, 0), hi: sgn(a.satHiPct, 0) });
  const spill = t('gs.info.spill', { share: f1(a.spillShare * 100), mean: f1(a.spillMean) });
  const edge = t('gs.info.edge', { edge: f1(a.edgeShare * 100), leak: f1(a.leakShare * 100) });
  if (view === 'heat') return [screen, even, spread, ...(a.verdict !== 'good' ? [`· ${t('gs.advice.uneven')}`] : [])];
  if (view === 'spill') return [screen, spill, ...(a.spillShare > 0.04 ? [`· ${t('gs.advice.spill')}`] : [])];
  if (view === 'key') return [screen, edge, ...(a.edgeShare > 0.35 ? [`· ${t('gs.advice.edge')}`] : []), ...(a.leakShare > 0.02 ? [`· ${t('gs.advice.leak')}`] : [])];
  return [screen, even, spill, edge];
}

/** Numbers and legend over a green screen picture. */
export function drawGsInfo(ctx: CanvasRenderingContext2D, frame: Rect, g: GsPanel | undefined, src: Source) {
  const view: GsView = g?.view ?? 'heat', par = gsParams(g);
  const lines = gsLines(src.greenScreen(par), view, par.kind);
  if (view === 'heat') lines.push(t(g?.chroma ? 'gs.legend.heatChroma' : 'gs.legend.heat', { scale: num(gsScaleOf(g) * (g?.chroma ? 100 : 1), g?.chroma ? 0 : 2) }));
  else if (view === 'key') lines.push(t('gs.legend.key'));
  else if (view === 'spill') lines.push(t('gs.legend.spill'));
  drawTextBox(ctx, frame.x + 6, frame.y + frame.h - 6 - lines.length * 15 - 8, lines);
}

const VERDICT_COLOUR = { good: '#4ade80', fair: '#facc15', poor: '#f87171' } as const;
const MONO = '11px ui-monospace, SFMono-Regular, Menlo, monospace';

/** Multi-camera comparison: one row per source, best score first. */
export function drawGsCompare(ctx: CanvasRenderingContext2D, w: number, h: number, g: GsPanel | undefined, all: readonly Source[], list: readonly Source[], empty: string) {
  ctx.save();
  ctx.font = MONO; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillStyle = '#d6d6d6';
  if (!list.length) { ctx.fillText(empty, 10, 10); ctx.restore(); return; }
  const par = gsParams(g);
  const rows = rankCameras(list.map((s) => ({ s, a: s.ready ? s.greenScreen(par) : null })));
  const cols: [string, number][] = [[t('gs.cmp.cam'), 0], ['Y′ %', 0.36], [t('gs.cmp.hue'), 0.46], [t('gs.cmp.sat'), 0.56], [t('gs.cmp.stops'), 0.66], [t('gs.cmp.spill'), 0.77], [t('gs.cmp.edge'), 0.87]];
  const x0 = 10, cw = Math.max(200, w - 20);
  ctx.fillStyle = '#9aa0a6';
  ctx.fillText(t('gs.cmp.head', { kind: t(`gs.kind.${par.kind}`) }), x0, 8);
  cols.forEach(([n, f]) => ctx.fillText(n, x0 + f * cw, 26));
  rows.forEach(({ s, a }, i) => {
    const y = 44 + i * 18, label = `${all.indexOf(s) + 1} ${s.name}`;
    ctx.fillStyle = a ? VERDICT_COLOUR[a.verdict] : '#6b7078';
    ctx.fillText(`${i === 0 && a && rows.length > 1 ? '★ ' : ''}${label}`.slice(0, Math.max(8, Math.floor(0.34 * cw / 6.6))), x0, y);
    ctx.fillStyle = '#d6d6d6';
    if (!a) { ctx.fillText(t('gs.cmp.none'), x0 + 0.36 * cw, y); return; }
    const cells = [f1(a.y * 100), `${Math.round(a.hue)}°`, f2(a.sat), `±${f2(a.stopsMax)}`, `${f1(a.spillShare * 100)} %`, `${f1(a.edgeShare * 100)} %`];
    cells.forEach((c, k) => ctx.fillText(c, x0 + cols[k + 1][1] * cw, y));
    ctx.fillStyle = VERDICT_COLOUR[a.verdict]; ctx.fillRect(x0 - 8, y + 1, 4, 10);
  });
  ctx.fillStyle = '#6b7078';
  ctx.fillText(t('gs.cmp.foot'), x0, Math.min(h - 18, 44 + rows.length * 18 + 8));
  ctx.restore();
}

/** Signature of the comparison for the redraw check. */
export const gsCompareSignature = (g: GsPanel | undefined, list: readonly Source[]) =>
  `G|${JSON.stringify(g ?? {})}|${list.map((s) => `${s.id}:${s.name}:${s.frameSeq}:${s.status}:${s.colorspace}`).join(';')}`;
