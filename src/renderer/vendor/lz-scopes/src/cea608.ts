// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// CEA-608 (line 21) caption decoder (#235): byte pairs per field as they arrive frame by frame in
// a CEA-708 CDP (cc_type 0/1) or an ST 334-1 608 packet. One Cea608Field decodes both data
// channels of a field (field 1 = CC1/CC2, field 2 = CC3/CC4) into a 15 × 32 caption grid each.
//
// Layout after CTA-608-E (the text was not at hand – taken from the descriptions in ffmpeg
// libavcodec/ccaption_dec.c and libzvbi src/caption.c, read 01.12.2026, own code):
//   - every byte carries odd parity in b7; a pair with a bad first byte is dropped, a bad
//     character becomes a solid block (coding error counted)
//   - control codes: first byte 10h–1Fh, b3 = data channel 2; misc. commands 14h/1Ch (field 1)
//     or 15h/1Dh (field 2) with 20h–2Fh: RCL BS AOF AON DER RU2 RU3 RU4 FON RDC TR RTD EDM CR ENM EOC;
//     tab offsets 17h/1Fh with 21h–23h; mid-row codes 11h/19h with 20h–2Fh (attribute + space);
//     special characters 11h/19h with 30h–3Fh; extended characters 12h/13h (1Ah/1Bh) with 20h–3Fh
//     replace the character before them; preamble address codes (PAC) 10h–17h with 40h–7Fh
//   - control codes are sent twice; the repeat in the next pair is ignored
//   - field 2 bytes 01h–0Fh start extended data services (XDS), skipped until 0Fh (end)
// NOT TESTED WITH A REAL SIGNAL (#116).

export const ROWS = 15;
export const COLS = 32;

/** Standard characters that differ from ASCII (CTA-608 "special" replacements in the G0 range). */
const BASIC: Record<number, string> = { 0x2a: 'á', 0x5c: 'é', 0x5e: 'í', 0x5f: 'ó', 0x60: 'ú', 0x7b: 'ç', 0x7c: '÷', 0x7d: 'Ñ', 0x7e: 'ñ', 0x7f: '█' };
/** 11h 30h–3Fh. 39h is the transparent space. */
const SPECIAL = '®°½¿™¢£♪à èâêîôû';
/** 12h 20h–3Fh (Spanish, misc., French) and 13h 20h–3Fh (Portuguese, German, Danish). */
const EXT12 = 'ÁÉÓÚÜü‘¡*’—©℠•“”ÀÂÇÈÊËëÎÏïÔÙùÛ«»'; // lang-ok: CEA-608 character table, not UI text
const EXT13 = 'ÃãÍÌìÒòÕõ{}\\^_|~ÄäÖöß¥¤¦ÅåØø┌┐└┘'; // lang-ok: CEA-608 character table, not UI text
const MISC = ['RCL', 'BS', 'AOF', 'AON', 'DER', 'RU2', 'RU3', 'RU4', 'FON', 'RDC', 'TR', 'RTD', 'EDM', 'CR', 'ENM', 'EOC'];
/** PAC row by first byte (channel bit cleared) and b5 of the second byte. */
const PAC_ROW: Record<number, [number, number]> = { 0x11: [1, 2], 0x12: [3, 4], 0x15: [5, 6], 0x16: [7, 8], 0x17: [9, 10], 0x10: [11, 11], 0x13: [12, 13], 0x14: [14, 15] };

export const oddParity = (b: number) => { let n = 0; for (let i = 0; i < 8; i++) n += (b >> i) & 1; return n % 2 === 1; };

export type Mode608 = 'popon' | 'rollup' | 'painton' | 'text' | null;
export interface LogEntry { at: number; text: string; error?: boolean }

type Grid = string[][];
const blank = (): Grid => Array.from({ length: ROWS }, () => Array<string>(COLS).fill(' '));
const rowsOf = (g: Grid) => g.map((r, i) => ({ row: i + 1, text: r.join('').replace(/\s+$/, '') })).filter((r) => r.text.trim());

/** One data channel (CC1 … CC4): displayed and non-displayed memory, cursor, mode. */
export class Cea608Channel {
  displayed = blank();
  hidden = blank();
  mode: Mode608 = null;
  rollRows = 2;
  row = 14; // 0-based (row 15)
  col = 0;
  /** increases on every change of the displayed memory */
  version = 0;
  /** pts (or arrival time) of the last change of what is on screen */
  changedAt = NaN;

  private target() { return this.mode === 'popon' ? this.hidden : this.displayed; }
  private touched(at: number) { if (this.mode !== 'popon') { this.version++; this.changedAt = at; } }

  put(ch: string, at: number) {
    if (this.mode === 'text' || this.mode === null) return;
    const g = this.target();
    if (this.col >= COLS) this.col = COLS - 1;
    g[this.row][this.col] = ch;
    this.col = Math.min(COLS, this.col + 1);
    this.touched(at);
  }
  backspace(at: number) {
    if (this.col <= 0) return;
    this.col--; this.target()[this.row][this.col] = ' '; this.touched(at);
  }
  command(name: string, at: number) {
    switch (name) {
      case 'RCL': this.mode = 'popon'; break;
      case 'RDC': this.mode = 'painton'; break;
      case 'RU2': case 'RU3': case 'RU4': {
        const n = Number(name[2]);
        if (this.mode !== 'rollup') { this.displayed = blank(); this.hidden = blank(); this.row = 14; this.version++; this.changedAt = at; }
        this.mode = 'rollup'; this.rollRows = n; this.col = 0;
        break;
      }
      case 'TR': case 'RTD': this.mode = 'text'; break;
      case 'BS': this.backspace(at); break;
      case 'DER': { const g = this.target(); for (let c = this.col; c < COLS; c++) g[this.row][c] = ' '; this.touched(at); break; } // lang-ok: CEA-608 command name (delete to end of row)
      case 'EDM': this.displayed = blank(); this.version++; this.changedAt = at; break;
      case 'ENM': this.hidden = blank(); break;
      case 'EOC': { const d = this.displayed; this.displayed = this.hidden; this.hidden = d; this.mode = 'popon'; this.version++; this.changedAt = at; break; }
      case 'CR':
        if (this.mode === 'rollup') {
          const g = this.displayed, top = Math.max(0, this.row - this.rollRows + 1);
          for (let r = 0; r < ROWS; r++) if (r < top || r > this.row) g[r].fill(' ');
          for (let r = top; r < this.row; r++) g[r] = g[r + 1];
          g[this.row] = Array<string>(COLS).fill(' ');
          this.col = 0; this.version++; this.changedAt = at;
        } else if (this.mode === 'painton' && this.row < ROWS - 1) { this.row++; this.col = 0; }
        break;
      default: break; // AOF, AON, FON: no effect on the text
    }
  }
  pac(row: number, indent: number) {
    if (this.mode === 'rollup' && row - 1 !== this.row) {
      // roll-up: the base row moves, the window moves with it
      const g = this.displayed, d = row - 1 - this.row;
      const moved = blank();
      for (let r = 0; r < ROWS; r++) if (r + d >= 0 && r + d < ROWS) moved[r + d] = g[r];
      this.displayed = moved;
    }
    this.row = row - 1; this.col = indent;
  }
  /** rows on screen (1-based row numbers, trailing blanks removed) */
  rows() { return rowsOf(this.displayed); }
  text() { return this.rows().map((r) => r.text.trim()).join('\n'); }
}

export interface Field608Stats { pairs: number; parityErrors: number; unknown: number; xds: number }

/**
 * Both data channels of one field. `push(b1, b2, at)` takes the bytes as received (with parity).
 * `log` holds the decoded commands and the coding errors (newest last).
 */
export class Cea608Field {
  readonly field: 1 | 2;
  readonly ch: [Cea608Channel, Cea608Channel] = [new Cea608Channel(), new Cea608Channel()];
  readonly stats: Field608Stats = { pairs: 0, parityErrors: 0, unknown: 0, xds: 0 };
  readonly log: LogEntry[] = [];
  private active = 0;
  private last: [number, number] | null = null;
  private inXds = false;
  constructor(field: 1 | 2, private maxLog = 200) { this.field = field; }

  /** CC channel number (1–4) of data channel k */
  ccName(k: number) { return `CC${(this.field - 1) * 2 + k + 1}`; }
  private note(at: number, text: string, error = false) {
    this.log.push({ at, text: `${this.ccName(this.active)} ${text}`, error });
    if (this.log.length > this.maxLog) this.log.splice(0, this.log.length - this.maxLog);
  }
  private err(at: number, text: string) { this.note(at, text, true); }

  push(b1: number, b2: number, at: number) {
    const p1 = oddParity(b1), p2 = oddParity(b2);
    const c1 = b1 & 0x7f, c2 = b2 & 0x7f;
    if (c1 === 0 && c2 === 0) { this.last = null; return; } // padding
    this.stats.pairs++;
    if (!p1) { this.stats.parityErrors++; this.err(at, `parity error ${hex(b1)} ${hex(b2)}`); this.last = null; return; }
    // XDS (field 2): 01h–0Eh start/continue a packet, 0Fh ends it
    if (this.field === 2 && c1 >= 0x01 && c1 <= 0x0f) { if (c1 !== 0x0f) { if (!this.inXds) this.stats.xds++; this.inXds = true; } else this.inXds = false; this.last = null; return; }
    if (c1 >= 0x10 && c1 <= 0x1f) {
      this.inXds = false;
      if (!p2) { this.stats.parityErrors++; this.err(at, `parity error ${hex(b1)} ${hex(b2)}`); this.last = null; return; }
      // control codes come twice: ignore the repeat
      if (this.last && this.last[0] === c1 && this.last[1] === c2) { this.last = null; return; }
      this.last = [c1, c2];
      this.control(c1, c2, at);
      return;
    }
    this.last = null;
    if (this.inXds) return;
    if (c1 < 0x20) return; // other non-printing bytes
    const chan = this.ch[this.active];
    for (const [c, ok] of [[c1, p1], [c2, p2]] as [number, boolean][]) {
      if (c === 0) continue;
      if (!ok) { this.stats.parityErrors++; this.err(at, `parity error in character ${hex(c)}`); chan.put('█', at); continue; }
      if (c < 0x20) continue;
      chan.put(BASIC[c] ?? String.fromCharCode(c), at);
    }
  }

  private control(c1: number, c2: number, at: number) {
    const k = c1 & 0x08 ? 1 : 0, base = c1 & ~0x08;
    this.active = k;
    const chan = this.ch[k];
    if ((base === 0x14 || base === 0x15) && c2 >= 0x20 && c2 <= 0x2f) {
      // misc. control: 14h in field 1, 15h in field 2 (decoders take both)
      const name = MISC[c2 - 0x20];
      chan.command(name, at);
      this.note(at, name);
      return;
    }
    if (base === 0x17 && c2 >= 0x21 && c2 <= 0x23) { chan.col = Math.min(COLS - 1, chan.col + (c2 - 0x20)); this.note(at, `TO${c2 - 0x20}`); return; }
    if (base === 0x11 && c2 >= 0x20 && c2 <= 0x2f) { chan.put(' ', at); this.note(at, `mid-row ${hex(c2)}`); return; }
    if (base === 0x11 && c2 >= 0x30 && c2 <= 0x3f) { chan.put(SPECIAL[c2 - 0x30] ?? ' ', at); return; }
    if ((base === 0x12 || base === 0x13) && c2 >= 0x20 && c2 <= 0x3f) {
      chan.backspace(at);
      chan.put((base === 0x12 ? EXT12 : EXT13)[c2 - 0x20] ?? ' ', at);
      return;
    }
    if (base === 0x10 && c2 >= 0x20 && c2 <= 0x2f) { this.note(at, `background ${hex(c2)}`); return; } // background attribute
    if (base === 0x17 && c2 >= 0x2d && c2 <= 0x2f) { this.note(at, `attribute ${hex(c2)}`); return; }
    if (c2 >= 0x40 && c2 <= 0x7f && PAC_ROW[base]) {
      const rows = PAC_ROW[base], row = c2 & 0x20 ? rows[1] : rows[0];
      if (base === 0x10 && c2 & 0x20) { this.stats.unknown++; this.err(at, `invalid PAC ${hex(c1)} ${hex(c2)}`); return; }
      const lo = c2 & 0x1f, indent = lo >= 0x10 ? ((lo >> 1) & 7) * 4 : 0;
      chan.pac(row, indent);
      this.note(at, `PAC row ${row}${indent ? ` indent ${indent}` : ''}`);
      return;
    }
    this.stats.unknown++;
    this.err(at, `unknown code ${hex(c1)} ${hex(c2)}`);
  }
}

const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, '0');

/** CC1–CC4 of both fields. */
export class Cea608Decoder {
  readonly fields: [Cea608Field, Cea608Field] = [new Cea608Field(1), new Cea608Field(2)];
  /** channel 1–4 */
  channel(n: number): Cea608Channel { return this.fields[n > 2 ? 1 : 0].ch[(n - 1) & 1]; }
  push(field: 1 | 2, b1: number, b2: number, at: number) { this.fields[field - 1].push(b1, b2, at); }
  get parityErrors() { return this.fields[0].stats.parityErrors + this.fields[1].stats.parityErrors; }
  get unknown() { return this.fields[0].stats.unknown + this.fields[1].stats.unknown; }
}
