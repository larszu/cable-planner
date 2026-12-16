// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Captions on the picture (#235): the decoded 608 channel, 708 service or teletext page of the
// source's per-frame ancillary stream (src/ancStream.ts), drawn over the picture panel. 608 and
// 708 sit in the title-safe area (80 % of width and height, CTA-608 grid of 15 rows × 32
// columns; 708 windows mapped onto 15 rows × 42 columns by their anchor), teletext rows 1–24
// across the picture (40 columns). White on a black box, monospace, like a decoder shows them.

import type { Source } from './sources';
import type { CaptionPick } from './ancStream';
import { t } from './i18n';

interface Rect { x: number; y: number; w: number; h: number }

export function drawCaptions(ctx: CanvasRenderingContext2D, r: Rect, src: Source, pick: CaptionPick) {
  if (pick === 'off') { delete ctx.canvas.dataset.captions; return; }
  const a = src.anc?.live() ? src.anc : null;
  const cap = a?.captions(pick) ?? null;
  const safe = cap?.kind === 'teletext' ? { x: r.x + r.w * 0.05, y: r.y + r.h * 0.04, w: r.w * 0.9, h: r.h * 0.92 } : { x: r.x + r.w * 0.1, y: r.y + r.h * 0.1, w: r.w * 0.8, h: r.h * 0.8 };
  const rows = cap?.rows ?? 15, cols = cap?.cols ?? 32;
  const rowH = safe.h / rows, colW = safe.w / cols;
  const size = Math.max(8, Math.min(rowH * 0.82, colW * 1.6));
  ctx.save();
  ctx.font = `${size}px ui-monospace, Menlo, monospace`;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  // the text also as a data attribute (screen readers get the canvas label elsewhere; e2e reads it)
  ctx.canvas.dataset.captions = cap?.lines.map((l) => l.text.trim()).join(' / ') ?? '';
  if (!cap || !cap.lines.length) {
    // a small mark so the switched-on overlay is not mistaken for "no captions in the signal" without data
    const text = a ? `${cap?.label ?? pick.toUpperCase()} –` : t('captions.noData', { pick: pick.toUpperCase() });
    ctx.font = '11px ui-monospace, Menlo, monospace';
    const w = ctx.measureText(text).width + 10;
    ctx.fillStyle = 'rgba(8,9,11,0.7)'; ctx.fillRect(r.x + r.w - w - 6, r.y + r.h - 24, w, 18);
    ctx.fillStyle = '#9aa0a8'; ctx.fillText(text, r.x + r.w - w - 1, r.y + r.h - 15);
    ctx.restore();
    return;
  }
  for (const l of cap.lines) {
    const text = l.text.replace(/\s+$/, '');
    const lead = text.length - text.trimStart().length;
    const x = safe.x + (l.col + lead) * colW, y = safe.y + (l.row + 0.5) * rowH;
    const body = text.trimStart(), w = ctx.measureText(body).width;
    ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(x - colW * 0.5, y - rowH / 2, w + colW, rowH);
    ctx.fillStyle = '#ffffff'; ctx.fillText(body, x, y);
  }
  ctx.restore();
}
