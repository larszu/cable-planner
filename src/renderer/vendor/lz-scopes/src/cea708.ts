// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// CEA-708 (DTVCC) caption decoder (#235): cc_data triplets of type 2/3 from the CDP, frame by
// frame. Assembles caption channel packets, splits them into service blocks and runs services
// 1–6 (and extended services) with their eight windows.
//
// Layout after CTA-708-E (the text was not at hand – taken from the descriptions in ffmpeg
// libavcodec/ccaption_dec.c's sibling decoders, libcaption (szatmary) src/cea708.c and
// CCExtractor src/lib_ccx/ccx_decoders_708.c, read 01.12.2026, own code):
//   - cc_type 3 starts a packet: cc_data_1 = sequence_number(2) packet_size_code(6), size =
//     code × 2 bytes (0 = 128) including that header byte; cc_type 2 continues it
//   - service block header: service_number(3) block_size(5); service 7 = extended (next byte, 6 bit);
//     block_size 0 ends the packet (null block / padding)
//   - code space: C0 00h–1Fh (ETX 03h, BS 08h, FF 0Ch, CR 0Dh, HCR 0Eh, EXT1 10h; 11h–17h one,
//     18h–1Fh two parameter bytes), G0 20h–7Fh (7Fh = ♪), C1 80h–9Fh, G1 A0h–FFh (Latin-1);
//     EXT1 + 00h–1Fh C2 (0/1/2/3 parameter bytes), 20h–7Fh G2, 80h–9Fh C3 (4/5 bytes, 90h–9Fh
//     variable), A0h–FFh G3
//   - C1: CW0–CW7 80h–87h, CLW 88h, DSW 89h, HDW 8Ah, TGW 8Bh, DLW 8Ch (one window bitmap each),
//     DLY 8Dh (1), DLC 8Eh, RST 8Fh, SPA 90h (2), SPC 91h (3), SPL 92h (2: row, column), SWA 97h (4),
//     DF0–DF7 98h–9Fh (6: visible/row lock/col lock/priority, rel+anchor V, anchor H,
//     anchor point+row count−1, column count−1, window/pen style)
// NOT TESTED WITH A REAL SIGNAL (#116).

import type { LogEntry } from './cea608';

export interface Window708 {
  id: number; defined: boolean; visible: boolean; priority: number;
  relative: boolean; anchorV: number; anchorH: number; anchorPoint: number;
  rows: number; cols: number;
  grid: string[][]; penRow: number; penCol: number;
}

const G2: Record<number, string> = {
  0x20: ' ', 0x21: ' ', 0x25: '…', 0x2a: 'Š', 0x2c: 'Œ', 0x30: '█', 0x31: '‘', 0x32: '’', 0x33: '“', 0x34: '”', 0x35: '•', 0x39: '™', 0x3a: 'š', 0x3c: 'œ', 0x3d: '℠', 0x3f: 'Ÿ',
  0x76: '⅛', 0x77: '⅜', 0x78: '⅝', 0x79: '⅞', 0x7a: '│', 0x7b: '┐', 0x7c: '└', 0x7d: '─', 0x7e: '┘', 0x7f: '┌',
};
const C1_NAMES: Record<number, string> = { 0x88: 'CLW', 0x89: 'DSW', 0x8a: 'HDW', 0x8b: 'TGW', 0x8c: 'DLW', 0x8d: 'DLY', 0x8e: 'DLC', 0x8f: 'RST', 0x90: 'SPA', 0x91: 'SPC', 0x92: 'SPL', 0x97: 'SWA' };
/** Parameter bytes after a C1 code. */
const C1_LEN = (c: number) => (c >= 0x98 ? 6 : c === 0x97 ? 4 : c === 0x91 ? 3 : c === 0x90 || c === 0x92 ? 2 : c >= 0x88 && c <= 0x8d ? 1 : 0);
const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, '0');

/** One caption service: windows, current window, decoded text. */
export class Service708 {
  readonly windows: Window708[] = Array.from({ length: 8 }, (_, id) => ({ id, defined: false, visible: false, priority: 0, relative: false, anchorV: 0, anchorH: 0, anchorPoint: 0, rows: 1, cols: 32, grid: [], penRow: 0, penCol: 0 }));
  current = -1;
  version = 0;
  changedAt = NaN;
  constructor(readonly number: number, private note: (text: string, error?: boolean) => void) {}

  private win() { return this.current >= 0 ? this.windows[this.current] : null; }
  private changed(at: number, w: Window708 | null) { if (!w || w.visible) { this.version++; this.changedAt = at; } }

  private char(c: string, at: number) {
    const w = this.win();
    if (!w || !w.defined) { this.note(`S${this.number} text without a defined window`, true); return; }
    if (w.penCol >= w.cols) { w.penCol = 0; this.newRow(w); }
    w.grid[w.penRow][w.penCol++] = c;
    this.changed(at, w);
  }
  private newRow(w: Window708) {
    if (w.penRow + 1 < w.rows) { w.penRow++; return; }
    w.grid.shift(); w.grid.push(Array<string>(w.cols).fill(' '));
  }
  private each(map: number, f: (w: Window708) => void) { for (let i = 0; i < 8; i++) if (map & (1 << i)) f(this.windows[i]); }

  /** Run one service block. Returns nothing; errors go to the log. */
  block(d: number[], at: number) {
    let i = 0;
    while (i < d.length) {
      const c = d[i++];
      if (c <= 0x1f) {
        if (c === 0x10) { // EXT1
          const e = d[i++];
          if (e === undefined) { this.note(`S${this.number} EXT1 at the block end`, true); return; }
          if (e <= 0x1f) i += e <= 0x07 ? 0 : e <= 0x0f ? 1 : e <= 0x17 ? 2 : 3;
          else if (e <= 0x7f) this.char(G2[e] ?? '_', at);
          else if (e <= 0x9f) i += e <= 0x87 ? 4 : e <= 0x8f ? 5 : 1 + ((d[i] ?? 0) & 0x3f);
          else this.char(e === 0xa0 ? '[CC]' : '_', at);
          continue;
        }
        if (c >= 0x18) { i += 2; continue; } // P16 and reserved two-byte codes
        if (c >= 0x11) { i += 1; continue; }
        const w = this.win();
        if (c === 0x03) this.note(`S${this.number} ETX`);
        else if (c === 0x08 && w?.defined) { if (w.penCol > 0) { w.penCol--; w.grid[w.penRow][w.penCol] = ' '; this.changed(at, w); } }
        else if (c === 0x0c && w?.defined) { w.grid = Array.from({ length: w.rows }, () => Array<string>(w.cols).fill(' ')); w.penRow = 0; w.penCol = 0; this.changed(at, w); this.note(`S${this.number} FF`); }
        else if (c === 0x0d && w?.defined) { w.penCol = 0; this.newRow(w); this.changed(at, w); }
        else if (c === 0x0e && w?.defined) { w.grid[w.penRow].fill(' '); w.penCol = 0; this.changed(at, w); }
        else if (c !== 0x00 && c !== 0x08 && c !== 0x0c && c !== 0x0d && c !== 0x0e) this.note(`S${this.number} unused C0 ${hex(c)}`, true);
        continue;
      }
      if (c <= 0x7f) { this.char(c === 0x7f ? '♪' : String.fromCharCode(c), at); continue; }
      if (c >= 0xa0) { this.char(String.fromCharCode(c), at); continue; }
      // C1
      const n = C1_LEN(c);
      if (i + n > d.length) { this.note(`S${this.number} ${C1_NAMES[c] ?? hex(c)} cut off`, true); return; }
      const p = d.slice(i, i + n);
      i += n;
      this.c1(c, p, at);
    }
  }

  private c1(c: number, p: number[], at: number) {
    const S = `S${this.number}`;
    if (c <= 0x87) {
      const id = c - 0x80;
      if (!this.windows[id].defined) this.note(`${S} CW${id}: window not defined`, true);
      this.current = id;
      return;
    }
    if (c >= 0x98) {
      const id = c - 0x98, w = this.windows[id];
      const rows = (p[3] & 0x0f) + 1, cols = (p[4] & 0x3f) + 1;
      const fresh = !w.defined || w.rows !== rows || w.cols !== cols;
      Object.assign(w, {
        defined: true, visible: !!(p[0] & 0x20), priority: p[0] & 7, relative: !!(p[1] & 0x80), anchorV: p[1] & 0x7f, anchorH: p[2], anchorPoint: p[3] >> 4, rows, cols,
      });
      if (fresh) { w.grid = Array.from({ length: rows }, () => Array<string>(cols).fill(' ')); w.penRow = 0; w.penCol = 0; }
      this.current = id;
      this.note(`${S} DF${id} ${rows}×${cols} anchor ${w.anchorV}/${w.anchorH}${w.visible ? ' visible' : ''}`);
      this.changed(at, w);
      return;
    }
    const map = p[0] ?? 0;
    switch (c) {
      case 0x88: this.each(map, (w) => { if (w.defined) { for (const r of w.grid) r.fill(' '); w.penRow = 0; w.penCol = 0; } }); this.version++; this.changedAt = at; break;
      case 0x89: this.each(map, (w) => { if (w.defined) w.visible = true; }); this.version++; this.changedAt = at; break;
      case 0x8a: this.each(map, (w) => { w.visible = false; }); this.version++; this.changedAt = at; break;
      case 0x8b: this.each(map, (w) => { if (w.defined) w.visible = !w.visible; }); this.version++; this.changedAt = at; break;
      case 0x8c: this.each(map, (w) => { w.defined = false; w.visible = false; if (this.current === w.id) this.current = -1; }); this.version++; this.changedAt = at; break;
      case 0x8f: for (const w of this.windows) { w.defined = false; w.visible = false; } this.current = -1; this.version++; this.changedAt = at; break;
      case 0x92: {
        const w = this.win();
        if (!w?.defined) { this.note(`${S} SPL without a window`, true); return; }
        w.penRow = Math.min(w.rows - 1, p[0] & 0x0f); w.penCol = Math.min(w.cols - 1, p[1] & 0x3f);
        return;
      }
      case 0x8d: case 0x8e: case 0x90: case 0x91: case 0x97: break; // delay, pen and window attributes: no effect on the text here
      default: this.note(`${S} reserved C1 ${hex(c)}`, true); return;
    }
    this.note(`${S} ${C1_NAMES[c]}${C1_LEN(c) === 1 ? ` ${hex(map)}` : ''}`);
  }

  /** Visible windows, highest priority last, with their non-empty rows. */
  visible() {
    return this.windows.filter((w) => w.defined && w.visible).sort((a, b) => b.priority - a.priority)
      .map((w) => ({ ...w, lines: w.grid.map((r) => r.join('').replace(/\s+$/, '')) }));
  }
  text() { return this.visible().flatMap((w) => w.lines.map((l) => l.trim()).filter(Boolean)).join('\n'); }
}

export interface Dtvcc708Stats { packets: number; sequenceGaps: number; sizeErrors: number; blockErrors: number; errors: number }

/** Caption channel packet assembly and services 1–63. */
export class Dtvcc708Decoder {
  readonly services = new Map<number, Service708>();
  readonly stats: Dtvcc708Stats = { packets: 0, sequenceGaps: 0, sizeErrors: 0, blockErrors: 0, errors: 0 };
  readonly log: LogEntry[] = [];
  private buf: number[] | null = null;
  private size = 0;
  private seq = -1;
  private at = 0;
  constructor(private maxLog = 200) {}

  private note(text: string, error = false) {
    if (error) this.stats.errors++;
    this.log.push({ at: this.at, text, error });
    if (this.log.length > this.maxLog) this.log.splice(0, this.log.length - this.maxLog);
  }
  service(n: number): Service708 {
    let s = this.services.get(n);
    if (!s) { s = new Service708(n, (t, e) => this.note(t, e)); this.services.set(n, s); }
    return s;
  }

  /** One cc_data triplet with cc_type 2 or 3 (valid ones only). */
  push(type: 2 | 3, b1: number, b2: number, at: number) {
    this.at = at;
    if (type === 3) {
      if (this.buf) { this.stats.sizeErrors++; this.note(`DTVCC packet cut off (${this.buf.length} of ${this.size} bytes)`, true); }
      const seq = b1 >> 6, code = b1 & 0x3f;
      if (this.seq >= 0 && seq !== ((this.seq + 1) & 3)) { this.stats.sequenceGaps++; this.note(`DTVCC sequence ${this.seq} → ${seq}`, true); }
      this.seq = seq;
      this.size = code === 0 ? 128 : code * 2;
      this.buf = [b1, b2];
    } else if (this.buf) this.buf.push(b1, b2);
    else return; // data before the first start
    if (this.buf.length >= this.size) { const p = this.buf.slice(0, this.size); this.buf = null; this.packet(p, at); }
  }

  private packet(p: number[], at: number) {
    this.stats.packets++;
    let i = 1;
    while (i < p.length) {
      const h = p[i++];
      let sn = h >> 5;
      const size = h & 0x1f;
      if (sn === 0 && size === 0) break; // null service block: rest is padding
      if (sn === 7) { sn = (p[i++] ?? 0) & 0x3f; if (sn < 7) { this.stats.blockErrors++; this.note(`extended service number ${sn} < 7`, true); } }
      if (size === 0) break;
      if (i + size > p.length) { this.stats.blockErrors++; this.note(`service ${sn} block of ${size} bytes exceeds the packet`, true); break; }
      this.service(sn).block(p.slice(i, i + size), at);
      i += size;
    }
  }
}
