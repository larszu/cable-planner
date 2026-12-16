// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// "SDI signal info" panel (#160): decoded VANC of a DeckLink input (src/vanc.ts) – ST 352 payload ID,
// HDR metadata, ancillary timecode, captions/audio/AFD presence, raw packet list with hex. Warns when
// the ST 352 transfer or colorimetry disagrees with what the scopes read and offers the switch in ⚙.
// NOT TESTED WITH HARDWARE (#116).

import type { Source, SourceSettings } from './sources';
import { num, t } from './i18n';
import { transferLabel } from './color';
import { button, hint, row } from './ui';
import { colorimetryMismatch, hex2, summarise, transferMismatch, type VancSummary } from './vanc';
import { edhErrors, fieldSwapHints, type EdhFlags } from './anc';
import { TeletextDecoder } from './teletext';
import type { AncState } from './ancStream';
import type { AncOffset } from './ancSync';

/** VANC older than this counts as gone (the helper sends at least 4/s while packets change, else on every change). */
const STALE_MS = 3000;

const cache = new WeakMap<object, VancSummary>();
/** Teletext rows collected over the VANC records of a source (OP-47, ST 2031; #235). */
const teletext = new WeakMap<object, TeletextDecoder>();
/** The per-frame stream decodes teletext completely; the snapshots only while it is missing. */
export const teletextOf = (src: Source | null) => (src ? (src.anc?.live() ? src.anc.teletext : teletext.get(src) ?? null) : null);
/** Decoded VANC of a source, null without a fresh record. */
export function vancOf(src: Source | null): VancSummary | null {
  const v = src?.vanc;
  if (!v || performance.now() - v.at > STALE_MS) return null;
  let s = cache.get(v);
  if (!s) {
    s = summarise(v.packets); cache.set(v, s);
    // the helper sends a snapshot every 250 ms, not every frame: rows add up over several records
    const rows = [...(s.op47?.lines.map((l) => l.raw) ?? []), ...s.st2031.flatMap((d) => (d.raw42 ? [d.raw42] : []))];
    if (rows.length && src && !src.anc?.live()) {
      let dec = teletext.get(src);
      if (!dec) { dec = new TeletextDecoder(); teletext.set(src, dec); }
      for (const r of rows) dec.push(r, v.at);
    }
  }
  return s;
}

const flagText = (f: EdhFlags) => (['edh', 'eda', 'idh', 'ida', 'ues'] as const).filter((k) => f[k]).map((k) => k.toUpperCase()).join(' ') || '–';

const TRANSFER_NAME = { sdr: 'SDR', hlg: 'HLG', pq: 'PQ', unspecified: '?' } as const;
const yesNo = (b: boolean) => (b ? t('sdi.yes') : t('sdi.no'));

/** Text rows of the panel (also the canvas aria-label); kind sets the colour. */
export function sdiRows(s: VancSummary, src: Source): { text: string; kind?: 'head' | 'warn' | 'ok' | 'dim' }[] {
  const out: { text: string; kind?: 'head' | 'warn' | 'ok' | 'dim' }[] = [];
  const p = s.st352;
  if (p) {
    const tm = transferMismatch(p.transfer, src.transfer), cm = colorimetryMismatch(p.colorimetry, src.colorspace);
    if (tm) out.push({ text: t('sdi.warnTransfer', { sig: TRANSFER_NAME[tm], scope: transferLabel(src.transfer) }), kind: 'warn' });
    if (cm) out.push({ text: t('sdi.warnColorimetry', { sig: cm === '2020' ? 'Rec.2020' : 'Rec.709', scope: src.colorspace }), kind: 'warn' });
    out.push({ text: `ST 352  ${p.bytes.map(hex2).join(' ')}`, kind: 'head' });
    out.push({ text: p.standard ?? t('sdi.unknownPayload', { code: hex2(p.payload) }) });
    out.push({ text: t('sdi.format', { rate: p.rate ?? '?', scan: p.progressivePicture ? (p.progressiveTransport ? 'p' : 'PsF') : 'i', sampling: p.sampling ?? '?', bits: p.bitDepth ?? '?' }) });
    out.push({ text: t('sdi.colour', { transfer: TRANSFER_NAME[p.transfer], colorimetry: { '709': 'Rec.709', '2020': 'Rec.2020', reserved: '?', unknown: '?' }[p.colorimetry], aspect: p.aspect16x9 ? '16:9' : '4:3' }) + (p.ictcp ? ' · ICtCp' : '') });
  } else out.push({ text: t('sdi.no352'), kind: 'dim' });
  if (s.hdr) {
    out.push({ text: 'ST 2108-1', kind: 'head' });
    if (s.hdr.mdcv) out.push({ text: t('sdi.mdcv', { max: num(s.hdr.mdcv.maxNits, 0), min: num(s.hdr.mdcv.minNits, 4), rx: num(s.hdr.mdcv.primaries[0][0], 3), gy: num(s.hdr.mdcv.primaries[1][1], 3) }) });
    if (s.hdr.cll) out.push({ text: t('sdi.cll', { cll: s.hdr.cll.maxCll, fall: s.hdr.cll.maxFall }) });
    if (s.hdr.dynamic.length) out.push({ text: t('sdi.dynamic', { types: s.hdr.dynamic.join(', ') }) });
  }
  for (const a of s.atc) out.push({ text: `ST 12-2 ${a.kind.toUpperCase()}  ${a.tc}  UB ${a.userBits}` });
  if (s.afd) out.push({ text: t('sdi.afd', { code: s.afd.afd.toString(2).padStart(4, '0'), frame: s.afd.frame16x9 ? '16:9' : '4:3' }) });
  const anc = src.anc?.live() ? src.anc : null;
  // the per-frame stream puts messages over several packets together (#235)
  const scte = anc?.scteMessages.length ? anc.scteMessages.slice(-4).map((m) => m.message) : s.scte104.slice(0, 4);
  for (const m of scte) {
    out.push({ text: t('sdi.scte104', { n: m.messageNumber, as: m.asIndex, ts: m.timestamp ?? '–' }) + (m.truncated ? ` · ${t('sdi.truncated')}` : ''), kind: 'head' });
    for (const o of m.ops) {
      if (o.splice) out.push({ text: t('sdi.splice', { type: o.splice.typeName, id: o.splice.eventId, pre: o.splice.preRollMs, dur: num(o.splice.breakTenths / 10, 1), ret: yesNo(o.splice.autoReturn) }) });
      else if (o.segmentation) out.push({ text: t('sdi.segmentation', { id: o.segmentation.eventId, type: `0x${hex2(o.segmentation.typeId)}`, dur: o.segmentation.durationS, seg: o.segmentation.segmentNum, of: o.segmentation.segmentsExpected }) + (o.segmentation.cancel ? ` · ${t('sdi.cancel')}` : '') });
      else out.push({ text: o.name + (o.preRollMs !== undefined ? ` · pre-roll ${o.preRollMs} ms` : '') });
    }
  }
  if (s.cdp) {
    const c = s.cdp, sw = fieldSwapHints(c.field1, c.field2);
    out.push({ text: t('sdi.cdp', { rate: c.rate ?? '?', n: c.ccCount, f1: c.field1.length, f2: c.field2.length, dtv: c.dtvcc, seq: c.sequence }) + (c.timecode ? ` · TC ${c.timecode}` : '') });
    if (!c.identifierOk || c.checksumOk === false) out.push({ text: t('sdi.cdpBad'), kind: 'warn' });
    if (sw.inField1 || sw.inField2) out.push({ text: t('sdi.fieldSwap'), kind: 'warn' });
  }
  if (s.op47) {
    const o = s.op47;
    out.push({ text: t('sdi.op47', { lines: o.lines.map((l) => `${l.line}/${l.field}`).join(', ') || '–', seq: o.sequence }), kind: 'head' });
    if (!o.identifierOk || !o.checksumOk || o.lines.some((l) => !l.runInOk || !l.packet)) out.push({ text: t('sdi.op47Bad'), kind: 'warn' });
  }
  for (const d of s.st2031.slice(0, 4)) out.push({ text: t('sdi.st2031', { unit: d.unitName, field: d.field, line: d.lineOffset }) });
  const dec = teletextOf(src), tt = dec?.current();
  if (dec && tt) {
    out.push({ text: t('sdi.teletext', { page: tt.page, parity: dec.parityErrors, hamming: dec.hammingErrors }), kind: 'head' });
    for (const r of tt.rows.slice(-4)) out.push({ text: `${String(r.row).padStart(2, ' ')}  ${r.text}` });
  }
  if (anc) out.push(...ancRows(anc, src));
  if (s.edh) {
    const e = s.edh, bad = edhErrors(e);
    out.push({ text: t('sdi.edh', { ap: flagText(e.ap), ff: flagText(e.ff), anc: flagText(e.anc) }), kind: bad ? 'warn' : 'ok' });
  }
  const rtp = src.vanc?.rtp ?? anc?.rtp;
  if (rtp) out.push({ text: t('sdi.rtp', { ts: rtp.ts, lag: rtp.lagMs !== undefined ? num(rtp.lagMs, 2) : '–', grid: rtp.gridTicks ?? '–' }) });
  out.push({ text: t('sdi.presence', { c708: yesNo(s.cea708), c608: yesNo(s.cea608), audio: s.audioGroups.length ? s.audioGroups.join(', ') : '–', ctrl: s.audioControl.length ? s.audioControl.join(', ') : '–' }) });
  out.push({ text: t('sdi.packets', { n: s.packets.length }), kind: 'head' });
  for (const k of s.packets) {
    const data = k.data.length > 48 ? `${k.data.slice(0, 48)}…` : k.data;
    out.push({ text: `L${k.line} ${hex2(k.did)}/${hex2(k.sdid)} ×${k.count} ${k.name ?? ''}  ${data.toUpperCase()}`, kind: 'dim' });
  }
  return out;
}

const fmtOffset = (o: AncOffset | null) => (o ? `${o.medianMs >= 0 ? '+' : ''}${num(o.medianMs, 0)} ms` : '–');
const MODE = { popon: 'pop-on', rollup: 'roll-up', painton: 'paint-on', text: 'text' } as const;

/** Rows of the per-frame ancillary stream: caption decoders, VBI teletext, sync, decoder log (#235). */
export function ancRows(a: AncState, src: Source): { text: string; kind?: 'head' | 'warn' | 'ok' | 'dim' }[] {
  const out: { text: string; kind?: 'head' | 'warn' | 'ok' | 'dim' }[] = [];
  out.push({ text: t('sdi.anc.frames', { n: a.frames, tc: a.atc ?? '–' }), kind: 'head' });
  for (let n = 1; n <= 4; n++) {
    const c = a.cc608.channel(n), txt = c.text();
    if (c.mode || txt) out.push({ text: `CC${n} ${c.mode ? MODE[c.mode] : ''}  ${txt ? `«${txt.replace(/\n/g, ' / ')}»` : '–'}` });
  }
  const f = a.cc608.fields, pe = a.cc608.parityErrors, un = a.cc608.unknown;
  if (f[0].stats.pairs || f[1].stats.pairs) out.push({ text: t('sdi.anc.608', { pairs: f[0].stats.pairs + f[1].stats.pairs, parity: pe, unknown: un, xds: f[1].stats.xds }), kind: pe || un ? 'warn' : undefined });
  for (const [n, sv] of [...a.dtvcc.services].sort((x, y) => x[0] - y[0])) {
    const txt = sv.text();
    out.push({ text: `708 S${n}  ${txt ? `«${txt.replace(/\n/g, ' / ')}»` : '–'}` });
  }
  const d = a.dtvcc.stats;
  if (d.packets || d.errors) out.push({ text: t('sdi.anc.708', { packets: d.packets, gaps: d.sequenceGaps, errors: d.errors }), kind: d.errors || d.sequenceGaps ? 'warn' : undefined });
  if (a.cdpBad || a.cdpSeqGaps) out.push({ text: t('sdi.anc.cdpErrors', { bad: a.cdpBad, gaps: a.cdpSeqGaps }), kind: 'warn' });
  if (a.vbiLines) out.push({ text: t('sdi.anc.vbi', { lines: a.vbiLines, tt: a.vbiTeletext }) });
  if (a.scte.orphans || a.scte.duplicates) out.push({ text: t('sdi.anc.scte', { done: a.scte.messages, orphans: a.scte.orphans, dup: a.scte.duplicates }), kind: a.scte.orphans ? 'warn' : undefined });
  const sync = a.sync.result(src.audio?.av.marks() ?? null);
  if (sync.length) {
    out.push({ text: t('sdi.anc.sync'), kind: 'head' });
    for (const r of sync) out.push({ text: r.video || r.audio ? t('sdi.anc.syncRow', { kind: t(`sdi.anc.kind.${r.kind}`), video: fmtOffset(r.video), audio: fmtOffset(r.audio), n: r.events }) : t('sdi.anc.syncNone', { kind: t(`sdi.anc.kind.${r.kind}`), n: r.events }), kind: r.video || r.audio ? undefined : 'dim' });
  }
  const log = a.log(6);
  if (log.length) {
    out.push({ text: t('sdi.anc.log'), kind: 'head' });
    for (const e of log) out.push({ text: e.text, kind: e.error ? 'warn' : 'dim' });
  }
  return out;
}

const COLOURS = { head: '#9aa0a8', warn: '#f0c24b', ok: '#6fd08c', dim: '#8d939b' } as const;

export function drawSdiPanel(ctx: CanvasRenderingContext2D, w: number, h: number, src: Source | null, empty: string) {
  const msg = (text: string) => { ctx.fillStyle = '#6b7078'; ctx.font = '12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2); ctx.canvas.setAttribute('aria-label', text); };
  if (!src) { msg(empty); return; }
  const s = vancOf(src) ?? (src.anc?.live() ? summarise([]) : null);
  if (!s) { msg(/^(decklink|aja|st2110):/.test(src.url) ? t('sdi.waiting') : t('sdi.noVanc')); return; }
  const rows = sdiRows(s, src);
  ctx.font = '11px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  let y = 8;
  for (const r of rows) {
    if (y > h - 14) break;
    ctx.fillStyle = r.kind ? COLOURS[r.kind] : '#d6d6d6';
    ctx.fillText(r.text, 8, y, w - 16);
    y += r.kind === 'head' ? 17 : 15;
  }
  ctx.canvas.setAttribute('aria-label', rows.map((r) => r.text).join('; '));
}

/** ⚙ rows: switch the source's transfer/matrix to what ST 352 signals. */
export function sdiPanelSettings(src: Source | null, apply: (patch: Partial<SourceSettings>) => void): Node[] {
  const s = vancOf(src), p = s?.st352;
  if (!src || !p) return [hint(t('sdi.hint'))];
  const tm = transferMismatch(p.transfer, src.transfer), cm = colorimetryMismatch(p.colorimetry, src.colorspace);
  return [
    ...(tm || cm ? [row(button(t('sdi.follow'), () => apply({ ...(tm ? { transfer: tm } : {}), ...(cm ? { colorspace: cm } : {}) }), { variant: 'primary', title: t('sdi.followTitle') }))] : [hint(t('sdi.agree'))]),
    hint(t('sdi.hint')),
  ];
}

/**
 * Compact signal data under the picture history (strip.ts): format, colour, time code, bit depth –
 * from the ST 352 payload ID and the ancillary time code where the source delivers them, else from
 * what the decoder reports about the picture. Fields the source does not know show "–".
 */
export function stripInfo(src: Source): [string, string][] {
  const s = vancOf(src), p = s?.st352 ?? null, tc = s?.atc[0]?.tc ?? src.tc?.tc ?? null;
  const size = src.width && src.height ? `${src.width}×${src.height}` : '–';
  const format = p?.rate ? `${p.rate}${p.progressivePicture ? (p.progressiveTransport ? 'p' : 'PsF') : 'i'}` : size + (src.fps ? ` · ${Math.round(src.fps)} fps` : '');
  const cs = p && p.colorimetry !== 'reserved' && p.colorimetry !== 'unknown' ? p.colorimetry : src.colorspace;
  return [
    [t('strip.info.format'), format],
    [t('strip.info.colour'), `Rec.${cs} · ${(p && p.transfer !== 'unspecified' ? TRANSFER_NAME[p.transfer] : transferLabel(src.transfer))}`],
    [t('strip.info.tc'), tc ?? '–'],
    [t('strip.info.bits'), p?.bitDepth ? `${p.bitDepth} bit${p.sampling ? ` · ${p.sampling}` : ''}` : '–'],
  ];
}
