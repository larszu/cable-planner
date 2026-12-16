// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// "Packet timing" panel (#229): per ST 2110 flow of the panel's source the ST 2110-21 verdict
// (CINST against CMAX, VRX against VRXFULL), IAT, burstiness, rates, loss and the RP 2110-25 style
// values, plus a waterfall of the last 60 s: loss per second on the left, the inter-arrival-time
// distribution per second on the right (one row per second, newest at the top).
// The numbers are measured in the bridge (server/st2110/timing.mjs, server/st2110.mjs); this file
// only lays them out. Video flows (st2110:net…) and audio/ANC flows (st2110:?…) share the shape.

import type { Source } from './sources';
import type { Agg, FlowStats, St2110Stats, TimingSecond } from './st2110';
import { ESSENCE } from './st2110';
import { num, t } from './i18n';

/** Must match IAT_BINS / iatBin() in server/st2110/timing.mjs. */
export const IAT_BINS = 16;
/** Bin k (k ≥ 1) covers 2^(k−1) … 2^k µs. */
export const iatBinLabel = (k: number) => (k === 0 ? '<1 µs' : k === IAT_BINS - 1 ? `≥${2 ** (k - 1) / 1000} ms` : 2 ** k >= 1000 ? `${2 ** k / 1000} ms` : `${2 ** k} µs`);

export type RowKind = 'head' | 'ok' | 'bad' | 'warn' | 'dim';
export interface Row { text: string; kind?: RowKind }

const f1 = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : num(v, d));
const agg = (a: Agg | null | undefined, d = 1) => (a ? `${f1(a.mean, d)} (${f1(a.min, d)} … ${f1(a.max, d)})` : '–');

/** Text rows for one flow (also the panel's aria-label and the e2e check). */
export function flowRows(f: FlowStats): Row[] {
  const tm = f.timing;
  const out: Row[] = [];
  const addr = f.paths.map((p) => `${p.dest}:${p.port}`).join(' + ');
  out.push({ text: `${ESSENCE[f.essence]}  ${f.encoding}${f.essence.startsWith('audio') ? ` ${f.channels} ch` : ''}  ${addr}`, kind: 'head' });
  if (!tm) { out.push({ text: t('net.noTiming'), kind: 'dim' }); return out; }
  if (tm.verdict && tm.model) {
    out.push({ text: t('net.cinst', { max: tm.cinst?.max ?? '–', cmax: tm.model.cmax, ok: tm.verdict.cinst ? '✓' : '✗' }), kind: tm.verdict.cinst ? 'ok' : 'bad' });
    out.push({ text: t('net.vrx', { max: tm.vrx?.max ?? '–', full: tm.model.vrxFull, late: tm.latePackets ?? 0, ok: tm.verdict.vrx ? '✓' : '✗' }), kind: tm.verdict.vrx ? 'ok' : 'bad' });
    out.push({ text: t('net.model', { tp: tm.tp ?? '–', n: tm.npackets ?? '–', tro: f1(tm.model.troffsetUs), trs: tm.model.trsNs }), kind: 'dim' });
    out.push({ text: t('net.rp2110', { off: agg(tm.rtpOffsetUs), fpm: agg(tm.firstPacketMarginUs), pd: agg(tm.pathDelayUs) }) });
  } else if (f.essence === 'video20') out.push({ text: t('net.learning'), kind: 'dim' });
  out.push({ text: t('net.iat', { iat: agg(tm.iatUs), burst: agg(tm.burstiness, 2) }) });
  out.push({ text: t('net.rate', { pps: f1(tm.packetRate?.mean, 0), mbit: f1(tm.bitRate ? tm.bitRate.mean / 1e6 : null, 2), jitter: f1(tm.jitterMs ?? f.jitterMs, 3) }) });
  const bad = tm.lost + tm.reordered + tm.duplicates > 0;
  out.push({ text: t('net.loss', { lost: tm.lost, re: tm.reordered, dup: tm.duplicates }), kind: bad ? 'warn' : undefined });
  if (f.dup) out.push({ text: t('net.dup', { pd: f1(f.dup.pdMaxMs, 2), cls: f.dup.class ?? '–', a: f.dup.paths[0]?.only ?? 0, b: f.dup.paths[1]?.only ?? 0, both: f.dup.lostBoth }), kind: f.dup.lostBoth ? 'warn' : undefined });
  return out;
}

const COLOURS: Record<RowKind | 'text', string> = { head: '#9aa0a8', ok: '#6fd08c', bad: '#ff6b6b', warn: '#f0c24b', dim: '#8d939b', text: '#d6d6d6' };

/** Cell colour of the IAT waterfall: share of the second's packets in the bin (log scale). */
export function iatColour(share: number): string {
  if (!(share > 0)) return '#15181c';
  const x = Math.min(1, Math.max(0, (Math.log10(share) + 4) / 4)); // 1e-4 … 1
  const l = Math.round(18 + 62 * x);
  return `hsl(${Math.round(200 - 160 * x)}, 80%, ${l}%)`;
}
/** Loss column: grey when nothing was lost, red getting brighter with the count. */
export const lossColour = (lost: number) => (lost <= 0 ? '#1d2a22' : `hsl(0, 85%, ${Math.round(Math.min(65, 30 + 10 * Math.log10(lost + 1) * 3))}%)`);

/**
 * Waterfall of one flow: `history` (oldest first) as rows, newest at the top. Left column: loss;
 * then the IAT bins; at the right edge the jitter of the second as a bar.
 */
export function drawWaterfall(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, history: TimingSecond[]) {
  const rows = 60, rh = h / rows;
  const lossW = Math.max(8, Math.round(w * 0.06)), jitW = Math.max(16, Math.round(w * 0.12));
  const binW = (w - lossW - jitW - 8) / IAT_BINS;
  ctx.fillStyle = '#0f1114'; ctx.fillRect(x, y, w, h);
  const jMax = Math.max(1e-3, ...history.map((s) => s.jitterMs ?? 0));
  history.slice(-rows).reverse().forEach((s, i) => {
    const ry = y + i * rh;
    ctx.fillStyle = lossColour(s.lost); ctx.fillRect(x, ry, lossW, Math.max(1, rh - 0.5));
    const total = s.iat?.reduce((a, b) => a + b, 0) ?? 0;
    for (let k = 0; k < IAT_BINS; k++) {
      ctx.fillStyle = iatColour(total ? (s.iat?.[k] ?? 0) / total : 0);
      ctx.fillRect(x + lossW + 4 + k * binW, ry, Math.max(1, binW - 0.5), Math.max(1, rh - 0.5));
    }
    const jw = ((s.jitterMs ?? 0) / jMax) * jitW;
    ctx.fillStyle = '#7aa7ff'; ctx.fillRect(x + w - jitW, ry, jw, Math.max(1, rh - 0.5));
  });
  // axis labels
  ctx.fillStyle = '#8d939b'; ctx.font = '10px system-ui'; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  ctx.fillText(t('net.wfLoss'), x, y + h + 2, lossW + 30);
  ctx.textAlign = 'center';
  for (const k of [1, 4, 7, 10, 13]) ctx.fillText(iatBinLabel(k), x + lossW + 4 + (k + 0.5) * binW, y + h + 2);
  ctx.textAlign = 'right';
  ctx.fillText(t('net.wfJitter', { ms: num(jMax, 3) }), x + w, y + h + 2);
}

/** Flows of a source that carry timing values. */
export const timingFlows = (st: St2110Stats | null | undefined): FlowStats[] => (st?.flows ?? []).filter((f) => !!f.timing);

/** Everything the panel shows as text (aria-label, e2e). */
export function timingText(st: St2110Stats | null | undefined): string {
  return timingFlows(st).flatMap((f) => flowRows(f).map((r) => r.text)).join('; ');
}

export function drawNetTimingPanel(ctx: CanvasRenderingContext2D, w: number, h: number, src: Source | null, empty: string) {
  const msg = (text: string) => { ctx.fillStyle = '#6b7078'; ctx.font = '12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2, w - 16); ctx.canvas.setAttribute('aria-label', text); };
  if (!src) { msg(empty); return; }
  if (!src.url.startsWith('st2110:')) { msg(t('net.notNetwork')); return; }
  const flows = timingFlows(src.st2110);
  if (!flows.length) { msg(t('net.waiting')); return; }
  const per = h / flows.length;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  flows.forEach((f, i) => {
    const top = i * per;
    const rows = flowRows(f);
    ctx.font = '11px ui-monospace, Menlo, monospace';
    let y = top + 6;
    for (const r of rows) {
      if (y > top + per - 40) break;
      ctx.fillStyle = COLOURS[r.kind ?? 'text'];
      ctx.fillText(r.text, 8, y, w - 16);
      y += r.kind === 'head' ? 16 : 14;
    }
    const sw = f.timing?.timestamps === 'hardware' ? t('net.hardware') : t('net.software');
    ctx.fillStyle = COLOURS.dim; ctx.fillText(sw, 8, y, w - 16); y += 16;
    const wfH = top + per - y - 16;
    if (wfH >= 30 && f.timing) drawWaterfall(ctx, 8, y, w - 16, wfH, f.timing.history);
  });
  ctx.canvas.setAttribute('aria-label', timingText(src.st2110));
}

