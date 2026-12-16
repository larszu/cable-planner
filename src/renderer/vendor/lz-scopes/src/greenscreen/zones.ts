// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Social safe zones, thirds and letterbox as picture overlays (#284). The masks live in
// public/safe-zones.json (format: docs/safe-zones.md) so that the phone page of the bridge and
// larszu/lz-resolve-tools#2 use the same numbers. Own neutral shapes – no platform graphics.

import data from '../../public/safe-zones.json';
import type { PictureMode, Rect } from '../renderer';

export type ZoneKind = 'ui' | 'margin' | 'caption';
export interface ZoneRect { id: string; kind: ZoneKind; x: number; y: number; w: number; h: number }
export interface ZoneFormat { aspect: [number, number]; rects: ZoneRect[] }
export interface SafeZones { version: number; formats: Record<string, ZoneFormat>; thirds: { lines: number[] }; letterbox: { ratios: number[] } }

export const SAFE_ZONES = data as unknown as SafeZones;

/** Picture overlay → format key in the file. */
export const ZONE_MODES: Partial<Record<PictureMode, string>> = { zone916: '9:16', zone45: '4:5', zone11: '1:1' };
export const isZoneMode = (m: PictureMode) => m in ZONE_MODES || m === 'thirds' || m === 'letterbox';

/** Checks a zones file (the shared JSON, or a newer copy): a message for the first problem, '' when fine. */
export function validateZones(z: unknown): string {
  const o = z as Partial<SafeZones> | null;
  if (!o || typeof o !== 'object' || o.version !== 1 || !o.formats) return 'version/formats';
  for (const [k, f] of Object.entries(o.formats)) {
    if (!Array.isArray(f.aspect) || f.aspect.length !== 2 || !(f.aspect[0] > 0 && f.aspect[1] > 0)) return `${k}: aspect`;
    for (const r of f.rects ?? []) {
      if (!['ui', 'margin', 'caption'].includes(r.kind)) return `${k}/${r.id}: kind`;
      if (![r.x, r.y, r.w, r.h].every((v) => Number.isFinite(v)) || r.x < 0 || r.y < 0 || r.w <= 0 || r.h <= 0 || r.x + r.w > 1.0001 || r.y + r.h > 1.0001) return `${k}/${r.id}: box`;
    }
  }
  return '';
}

/**
 * The delivery frame inside a picture rect: a landscape source is cropped to the centre
 * (what a vertical cut keeps), a narrower source fills the width and is cut top and bottom.
 * `window` is the part of `pic` the format shows.
 */
export function deliveryWindow(pic: Rect, fmt: ZoneFormat): Rect {
  const a = fmt.aspect[0] / fmt.aspect[1], pa = pic.w / pic.h;
  if (pa >= a) { const w = pic.h * a; return { x: pic.x + (pic.w - w) / 2, y: pic.y, w, h: pic.h }; }
  const h = pic.w / a;
  return { x: pic.x, y: pic.y + (pic.h - h) / 2, w: pic.w, h };
}

/** A zone rect mapped into the window. */
export const zoneRectIn = (win: Rect, r: ZoneRect): Rect => ({ x: win.x + r.x * win.w, y: win.y + r.y * win.h, w: r.w * win.w, h: r.h * win.h });

/** Letterbox bars (top/bottom or left/right) of a picture for a wider (or narrower) picture ratio. */
export function letterboxBars(pic: Rect, ratio: number): Rect[] {
  const pa = pic.w / pic.h;
  if (Math.abs(pa - ratio) < 1e-3) return [];
  if (pa < ratio) { const h = pic.w / ratio, bar = (pic.h - h) / 2; return [{ x: pic.x, y: pic.y, w: pic.w, h: bar }, { x: pic.x, y: pic.y + pic.h - bar, w: pic.w, h: bar }]; }
  const w = pic.h * ratio, bar = (pic.w - w) / 2;
  return [{ x: pic.x, y: pic.y, w: bar, h: pic.h }, { x: pic.x + pic.w - bar, y: pic.y, w: bar, h: pic.h }];
}

/** The overlay's labels' keys (i18n) for a zone kind. */
export const ZONE_LABEL: Record<ZoneKind, 'zone.ui' | 'zone.margin' | 'zone.caption'> = { ui: 'zone.ui', margin: 'zone.margin', caption: 'zone.caption' };

/**
 * Draw a zone overlay on a picture rect: dimmed outside the delivery frame, platform controls
 * hatched in red, the margin faint, the caption area framed green.
 */
export function drawZones(ctx: CanvasRenderingContext2D, pic: Rect, mode: PictureMode, opts: { ratio?: number; label: (k: 'zone.ui' | 'zone.margin' | 'zone.caption') => string }) {
  ctx.save();
  ctx.beginPath(); ctx.rect(pic.x, pic.y, pic.w, pic.h); ctx.clip();
  const fmtKey = ZONE_MODES[mode];
  if (fmtKey) {
    const fmt = SAFE_ZONES.formats[fmtKey];
    if (!fmt) { ctx.restore(); return; }
    const win = deliveryWindow(pic, fmt);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    for (const b of [
      { x: pic.x, y: pic.y, w: win.x - pic.x, h: pic.h }, { x: win.x + win.w, y: pic.y, w: pic.x + pic.w - win.x - win.w, h: pic.h },
      { x: win.x, y: pic.y, w: win.w, h: win.y - pic.y }, { x: win.x, y: win.y + win.h, w: win.w, h: pic.y + pic.h - win.y - win.h },
    ]) if (b.w > 0.5 && b.h > 0.5) ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5; ctx.strokeRect(win.x + 0.5, win.y + 0.5, win.w - 1, win.h - 1);
    ctx.font = '10px ui-monospace, Menlo, monospace'; ctx.textBaseline = 'top';
    for (const r of fmt.rects) {
      const b = zoneRectIn(win, r);
      if (r.kind === 'caption') {
        ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 3]); ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.setLineDash([]);
        ctx.fillStyle = '#4ade80'; ctx.fillText(opts.label('zone.caption'), b.x + 4, b.y + 3);
      } else {
        ctx.fillStyle = r.kind === 'ui' ? 'rgba(255,70,70,0.28)' : 'rgba(255,200,60,0.16)'; ctx.fillRect(b.x, b.y, b.w, b.h);
        if (r.kind === 'ui' && b.h > 14 && b.w > 40) { ctx.fillStyle = 'rgba(255,200,200,0.9)'; ctx.fillText(opts.label('zone.ui'), b.x + 4, b.y + 3); }
      }
    }
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'bottom'; ctx.fillText(fmtKey, win.x + 4, win.y + win.h - 3);
  } else if (mode === 'thirds') {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (const f of SAFE_ZONES.thirds.lines) {
      ctx.moveTo(Math.round(pic.x + f * pic.w) + 0.5, pic.y); ctx.lineTo(Math.round(pic.x + f * pic.w) + 0.5, pic.y + pic.h);
      ctx.moveTo(pic.x, Math.round(pic.y + f * pic.h) + 0.5); ctx.lineTo(pic.x + pic.w, Math.round(pic.y + f * pic.h) + 0.5);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const fx of SAFE_ZONES.thirds.lines) for (const fy of SAFE_ZONES.thirds.lines) { ctx.beginPath(); ctx.arc(pic.x + fx * pic.w, pic.y + fy * pic.h, 3, 0, Math.PI * 2); ctx.fill(); }
  } else if (mode === 'letterbox') {
    const ratio = opts.ratio ?? SAFE_ZONES.letterbox.ratios[0];
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    for (const b of letterboxBars(pic, ratio)) ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#fff'; ctx.font = '10px ui-monospace, Menlo, monospace'; ctx.textBaseline = 'bottom'; ctx.fillText(`${ratio}:1`, pic.x + 4, pic.y + pic.h - 3);
  }
  ctx.restore();
}
