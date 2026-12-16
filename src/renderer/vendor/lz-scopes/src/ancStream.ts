// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Per-frame ancillary stream of a source (#235): the helper (DeckLink, AJA) sends the caption,
// time code and signalling packets of every frame ({type:'anc'}) and, for SD, the raw VBI lines
// ({type:'vbi'}); a 2110-40 flow sends the same per RTP frame. Here they run through the decoders
// that need every frame: CEA-608 (CC1–CC4), CEA-708 (services), teletext (OP-47, ST 2031, OP-42
// from the VBI lines), SCTE 104 reassembly, and the ancillary sync events. The 250 ms VANC
// snapshots (src/vanc.ts) stay for the overview in the SDI panel.

import { parseCdp, parseSt2031, parseOp47, Scte104Assembler, type Scte104Assembled } from './anc';
import { Cea608Decoder, type LogEntry } from './cea608';
import { Dtvcc708Decoder } from './cea708';
import { TeletextDecoder } from './teletext';
import { AncSync } from './ancSync';
import { bytesOf, parseAtc, type VancPacket } from './vanc';
import { fromBase64, sliceTeletext, TELETEXT_LINES } from './vbi';

/** Older than this the stream counts as gone. */
export const ANC_STALE_MS = 3000;

/** Caption selection of a picture panel: off, 608 channel, 708 service, teletext (newest subtitle page or a page number). */
export type CaptionPick = 'off' | 'cc1' | 'cc2' | 'cc3' | 'cc4' | 's1' | 's2' | 's3' | 's4' | 's5' | 's6' | 'tt' | `tt:${string}`;
export const CAPTION_PICKS: CaptionPick[] = ['off', 'cc1', 'cc2', 'cc3', 'cc4', 's1', 's2', 's3', 's4', 's5', 's6', 'tt'];
export const isCaptionPick = (v: unknown): v is CaptionPick => typeof v === 'string' && ((CAPTION_PICKS as string[]).includes(v) || /^tt:[1-8][0-9A-F]{2}$/i.test(v));

export interface CaptionLines {
  kind: '608' | '708' | 'teletext';
  /** grid size the rows refer to */
  rows: number; cols: number;
  lines: { row: number; col: number; text: string }[];
  label: string;
}

export class AncState {
  readonly cc608 = new Cea608Decoder();
  readonly dtvcc = new Dtvcc708Decoder();
  readonly teletext = new TeletextDecoder();
  readonly scte = new Scte104Assembler();
  readonly sync = new AncSync();
  /** SCTE 104 messages put together from their packets (newest last) */
  readonly scteMessages: Scte104Assembled[] = [];
  frames = 0;
  /** performance.now() of the newest frame */
  lastAt = -Infinity;
  /** stream time of the newest frame (s), NaN without one */
  lastPts = NaN;
  atc: string | null = null;
  cdpBad = 0;
  cdpSeqGaps = 0;
  vbiLines = 0;
  vbiTeletext = 0;
  /** 2110-40: RTP time of the newest frame against PTP (server/st2110stream.mjs) */
  rtp: { ts: number; lagMs?: number; gridTicks?: number } | null = null;
  version = 0;
  private cdpSeq = -1;
  private lastTcFrame = -1;
  private cc608Versions: number[] = [0, 0, 0, 0];
  private svcVersions = new Map<number, number>();

  live(now = performance.now()) { return now - this.lastAt < ANC_STALE_MS; }

  /** The ancillary packets of one frame; `pts` = stream time of the frame in s (NaN if unknown). */
  pushFrame(packets: VancPacket[], pts: number, now = performance.now()) {
    const at = Number.isFinite(pts) ? pts : now / 1000;
    this.frames++; this.lastAt = now; this.lastPts = pts; this.version++;
    for (const p of packets) {
      const b = bytesOf(p.data ?? '');
      if (p.did === 0x61 && p.sdid === 0x01) {
        const c = parseCdp(b);
        if (!c) continue;
        if (!c.identifierOk || c.checksumOk === false) this.cdpBad++;
        if (this.cdpSeq >= 0 && c.sequence !== ((this.cdpSeq + 1) & 0xffff)) this.cdpSeqGaps++;
        this.cdpSeq = c.sequence;
        for (const [x, y] of c.field1) this.cc608.push(1, x, y, at);
        for (const [x, y] of c.field2) this.cc608.push(2, x, y, at);
        for (const [type, x, y] of c.dtvccData) this.dtvcc.push(type, x, y, at);
      } else if (p.did === 0x61 && p.sdid === 0x02 && b.length >= 3) {
        // ST 334-1 608 packet: UDW1 b7 = field 1 (assumed, see docs/research/vanc.md), then the two bytes
        this.cc608.push(b[0] & 0x80 ? 1 : 2, b[1], b[2], at);
      } else if (p.did === 0x60 && p.sdid === 0x60) {
        const a = parseAtc(b);
        if (!a) continue;
        if (a.kind === 'ltc' || !this.atc) {
          this.atc = a.tc;
          const ff = Number(a.tc.slice(-2));
          if (ff === 0 && this.lastTcFrame !== 0) this.sync.add('timecode', at);
          this.lastTcFrame = ff;
        }
      } else if (p.did === 0x41 && p.sdid === 0x07) {
        const m = this.scte.push(b, at);
        if (m) {
          this.scteMessages.push(m);
          if (this.scteMessages.length > 16) this.scteMessages.shift();
          this.sync.add('signal', at);
        }
      } else if (p.did === 0x43 && p.sdid === 0x02) {
        for (const l of parseOp47(b)?.lines ?? []) this.teletext.push(l.raw, at);
      } else if (p.did === 0x41 && p.sdid === 0x08) {
        const d = parseSt2031(b);
        if (d?.raw42) this.teletext.push(d.raw42, at);
      }
    }
    this.captionEvents(at);
  }

  /** Raw VBI lines of an SD frame: luma samples (8 bit) as bytes or base64. */
  pushVbi(lines: { line: number; data: Uint8Array | string }[], pts: number, now = performance.now()) {
    const at = Number.isFinite(pts) ? pts : now / 1000;
    this.lastAt = now; this.version++;
    for (const l of lines) {
      this.vbiLines++;
      if (!TELETEXT_LINES(l.line)) continue;
      const y = typeof l.data === 'string' ? fromBase64(l.data) : l.data;
      const s = sliceTeletext(y);
      if (!s) continue;
      this.vbiTeletext++;
      this.teletext.push(s.bytes, at);
    }
  }

  /** a caption that changes what is on screen is an event for the sync (one per channel/service change) */
  private captionEvents(at: number) {
    let changed = false;
    for (let n = 1; n <= 4; n++) {
      const c = this.cc608.channel(n);
      if (c.version !== this.cc608Versions[n - 1]) { this.cc608Versions[n - 1] = c.version; if (c.text()) changed = true; }
    }
    for (const [k, s] of this.dtvcc.services) {
      if (s.version !== (this.svcVersions.get(k) ?? 0)) { this.svcVersions.set(k, s.version); if (s.text()) changed = true; }
    }
    if (changed) this.sync.add('caption', at);
  }

  /** decoder log of 608 and 708, newest last */
  log(max = 12): LogEntry[] {
    return [...this.cc608.fields[0].log, ...this.cc608.fields[1].log, ...this.dtvcc.log].sort((a, b) => a.at - b.at).slice(-max);
  }

  /** What a picture panel shows for its caption selection, null for nothing. */
  captions(pick: CaptionPick): CaptionLines | null {
    if (pick === 'off') return null;
    if (pick.startsWith('cc')) {
      const n = Number(pick[2]), c = this.cc608.channel(n);
      return { kind: '608', rows: 15, cols: 32, label: `CC${n}`, lines: c.rows().map((r) => ({ row: r.row - 1, col: 0, text: r.text })) };
    }
    if (pick.startsWith('s')) {
      const n = Number(pick.slice(1)), s = this.dtvcc.services.get(n);
      const lines: CaptionLines['lines'] = [];
      // 708 anchors: vertical 0–74 (relative 0–99), horizontal 0–209 (16:9) – mapped onto 15 rows × 42 columns
      for (const w of s?.visible() ?? []) {
        const v = w.relative ? w.anchorV / 99 : w.anchorV / 74, hz = w.relative ? w.anchorH / 99 : w.anchorH / 209;
        const ap = w.anchorPoint, top = Math.round(v * 14) - (ap >= 6 ? w.rows - 1 : ap >= 3 ? Math.floor((w.rows - 1) / 2) : 0);
        const left = Math.round(hz * 41) - (ap % 3 === 2 ? w.cols : ap % 3 === 1 ? Math.floor(w.cols / 2) : 0);
        w.lines.forEach((text, i) => { if (text.trim()) lines.push({ row: Math.max(0, Math.min(14, top + i)), col: Math.max(0, left), text }); });
      }
      return { kind: '708', rows: 15, cols: 42, label: `708 S${n}`, lines };
    }
    const page = pick.startsWith('tt:') ? pick.slice(3).toUpperCase() : null;
    const cur = this.teletext.current(page ?? undefined);
    return cur ? { kind: 'teletext', rows: 25, cols: 40, label: `TTX ${cur.page}`, lines: cur.rows.map((r) => ({ row: r.row, col: 0, text: r.text })) } : { kind: 'teletext', rows: 25, cols: 40, label: `TTX ${page ?? ''}`.trim(), lines: [] };
  }
}
