// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Light-meter state shared by the sidebar panel, the light scopes and the LED-wall dialog (#11):
// several meters at once (ArgyllCMS instruments, spectrum files), remembered devices with an
// alias, reading history, captured measuring points (grid / comparison).

import { ArgyllLightMeter, readingFromSpectrum, type LightDevice } from './drivers';
import { parseArgyllSp, parseSpectrumCsv, type SpectrumUnit } from './spectrum';
import type { Reading } from './photometry';
import { cellKey, type Gel, type GridCell } from './lightScience';
import { t } from '../i18n';

export interface KnownDevice {
  key: string;
  /** driver; entries of the removed Opple driver are dropped on load */
  driver?: 'argyll';
  /** ArgyllCMS instrument port (spotread -c) */
  port?: number;
  name: string;
  alias: string;
  last?: number;
}
/** BroadcastChannel messages between the app and its widget pages */
type FeedMessage = { t: 'hello' } | { t: 'history'; list: Reading[] } | { t: 'reading'; r: Reading };

export interface LightPoint {
  id: string; label: string; reading: Reading; cell?: [number, number];
  /** where it was measured and a free note (#184); searchable in the list */
  place?: string; note?: string;
}
const LS_DEVICES = 'lz-scopes.opple.devices', LS_POINTS = 'lz-scopes.opple.points', LS_OPTS = 'lz-scopes.opple.options';
const load = <T>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return v ?? d; } catch { return d; } };
const store = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

export interface LightOptions {
  cols: number; rows: number; cursor: [number, number]; ref: string | null; cmp: string | null; gelMaker: Gel['maker']; avg: number;
  /** point remembered as the target (#184): shown against the live reading, shared via the control API */
  target?: string | null;
  /** place for the next points (stays until changed) */
  place?: string;
}

export class LightStore extends EventTarget {
  version = 0;
  known: KnownDevice[] = load<KnownDevice[]>(LS_DEVICES, []).filter((d) => d.driver === 'argyll');
  /** connected or connecting meters by device key */
  meters = new Map<string, LightDevice>();
  /** bridge WebSocket base for ArgyllCMS (set by the app) */
  bridgeWs: () => string = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  history: Reading[] = [];
  points: LightPoint[] = load<LightPoint[]>(LS_POINTS, []);
  opts: LightOptions = { cols: 3, rows: 3, cursor: [0, 0], ref: null, cmp: null, gelMaker: 'Lee', avg: 3, ...load<Partial<LightOptions>>(LS_OPTS, {}) };
  /** device whose values the big read-out shows */
  active = '';
  message = '';
  /** readings travel to widget pages of the same browser (#238): app → widgets, widgets only listen */
  private chan: BroadcastChannel | null = null;
  private following = false;

  constructor() {
    super();
    try {
      this.chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('lzs-light') : null;
      if (this.chan) this.chan.onmessage = (e) => this.onFeed(e.data as FeedMessage);
    } catch { this.chan = null; }
  }

  changed() { this.version++; this.dispatchEvent(new Event('change')); }

  /**
   * Widget page (`?widget=light-cie`): take the readings of the app window of the same browser.
   * The devices stay with the app; this page only shows what they measure. Devices, points and
   * options are shared through the origin's local storage already.
   */
  followFeed() {
    this.following = true;
    this.chan?.postMessage({ t: 'hello' } satisfies FeedMessage);
  }
  private onFeed(m: FeedMessage) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' && !this.following) this.chan?.postMessage({ t: 'history', list: this.history.slice(-300) } satisfies FeedMessage);
    else if (this.following && m.t === 'history' && Array.isArray(m.list)) { this.history = m.list.slice(-20000); this.changed(); }
    else if (this.following && m.t === 'reading' && m.r) { this.history.push(m.r); if (this.history.length > 20000) this.history.splice(0, this.history.length - 20000); this.changed(); }
  }
  private saveKnown() { store(LS_DEVICES, this.known); }
  savePoints() { store(LS_POINTS, this.points); }
  saveOpts() { store(LS_OPTS, this.opts); }

  label(key: string) { const k = this.known.find((d) => d.key === key); return k ? (k.alias || k.name) : key || t('opple.store.meter'); }
  /** latest reading per connected device */
  latest(key?: string) {
    for (let i = this.history.length - 1; i >= 0; i--) if (!key || this.history[i].device === key) return this.history[i];
    return null;
  }

  private attach(m: LightDevice, key: string) {
    if ((m as unknown as { __lzs?: boolean }).__lzs) return;
    (m as unknown as { __lzs?: boolean }).__lzs = true;
    m.addEventListener('reading', (e) => {
      const r = (e as CustomEvent).detail as Reading;
      const k = [...this.meters].find(([, x]) => x === m)?.[0] ?? key;
      r.device = k;
      this.history.push(r);
      if (this.history.length > 20000) this.history.splice(0, this.history.length - 20000);
      if (!this.following) { try { this.chan?.postMessage({ t: 'reading', r } satisfies FeedMessage); } catch { /* not copyable: the widget misses one reading */ } }
      if (!this.active || !this.meters.has(this.active)) this.active = k;
      this.changed();
    });
    m.addEventListener('status', () => this.changed());
  }

  /** Spectrometer/colorimeter through ArgyllCMS spotread on the bridge (ungeprüft). */
  async connectArgyll(port?: number) {
    this.message = '';
    const existing = this.known.find((d) => d.driver === 'argyll' && (d.port ?? 0) === (port ?? 0));
    const k: KnownDevice = existing ?? { key: `ar-${Date.now().toString(36)}`, driver: 'argyll', port, name: `ArgyllCMS${port ? ` Port ${port}` : ''}`, alias: `Spektrometer${port ? ` ${port}` : ''}` };
    if (!existing) { this.known.push(k); this.saveKnown(); }
    const m = new ArgyllLightMeter(this.bridgeWs, port);
    this.attach(m, k.key);
    this.meters.set(k.key, m); this.changed();
    try {
      await m.connect();
      k.last = Date.now(); this.saveKnown();
      this.active = k.key; this.changed();
    } catch (e) {
      this.meters.delete(k.key);
      this.message = m.message || (e as Error).message;
      this.changed();
      throw e;
    }
  }

  /** Spectrum file (Argyll .sp or two-column CSV) → reading in the history and a point. */
  importSpectrum(text: string, name: string, csvUnit: SpectrumUnit = 'relativ') {
    const sp = /\.sp$/i.test(name) || /SPECTRAL_BANDS/.test(text) ? parseArgyllSp(text) : parseSpectrumCsv(text, csvUnit);
    if (!sp) throw new Error(t('opple.store.noSpectrum', { name }));
    const r = readingFromSpectrum(sp, 'datei'); // lang-ok: driver id
    r.device = t('opple.store.file', { name });
    this.history.push(r);
    const p: LightPoint = { id: `p${Date.now().toString(36)}`, label: name.replace(/\.[^.]+$/, ''), reading: r, ...this.where('') };
    this.points.push(p);
    if (!this.opts.ref) this.opts.ref = p.id; else this.opts.cmp = p.id;
    this.savePoints(); this.saveOpts(); this.changed();
    return r;
  }

  /** Reconnect a remembered device. */
  reconnect(k: KnownDevice) { return this.connectArgyll(k.port); }

  disconnect(key: string) { this.meters.get(key)?.disconnect(); this.meters.delete(key); if (this.active === key) this.active = [...this.meters.keys()][0] ?? ''; this.changed(); }
  forget(key: string) { this.disconnect(key); this.known = this.known.filter((d) => d.key !== key); this.saveKnown(); this.changed(); }
  rename(key: string, alias: string) { const k = this.known.find((d) => d.key === key); if (k) { k.alias = alias.trim() || k.name; this.saveKnown(); this.changed(); } }

  /** start/stop polling of all connected meters */
  setRunning(on: boolean) { for (const m of this.meters.values()) if (m.state === 'connected') { if (on) m.start(); else m.stop(); } this.changed(); }
  get running() { return [...this.meters.values()].some((m) => m.polling); }
  get connected() { return [...this.meters.entries()].filter(([, m]) => m.state === 'connected'); }

  /** Average `opts.avg` readings of the active meter and keep them as a point (next grid cell). */
  async capture(label: string, toGrid: boolean, note = '') {
    const m = this.meters.get(this.active) ?? this.connected[0]?.[1];
    if (!m || m.state !== 'connected') throw new Error(t('opple.store.connectFirst'));
    const r = await m.measureAveraged(this.opts.avg);
    r.device = [...this.meters].find(([, x]) => x === m)?.[0];
    const cell: [number, number] | undefined = toGrid ? [...this.opts.cursor] as [number, number] : undefined;
    if (cell) this.points = this.points.filter((p) => !p.cell || cellKey(...p.cell) !== cellKey(...cell));
    const p: LightPoint = { id: `p${Date.now().toString(36)}`, label: label || (cell ? `${String.fromCharCode(65 + cell[1])}${cell[0] + 1}` : `Punkt ${this.points.length + 1}`), reading: r, cell, ...this.where(note) };
    this.points.push(p);
    if (cell) this.advance();
    if (!this.opts.ref) this.opts.ref = p.id; else if (!cell) this.opts.cmp = p.id;
    this.savePoints(); this.saveOpts(); this.changed();
    return p;
  }
  advance() {
    const [c, r] = this.opts.cursor;
    this.opts.cursor = c + 1 < this.opts.cols ? [c + 1, r] : [0, (r + 1) % this.opts.rows];
    this.saveOpts(); this.changed();
  }
  private where(note: string) {
    const place = this.opts.place?.trim() ?? '';
    return { ...(place ? { place } : {}), ...(note.trim() ? { note: note.trim() } : {}) };
  }
  /** Change name, place or note of a point afterwards. */
  editPoint(id: string, patch: Partial<Pick<LightPoint, 'label' | 'place' | 'note'>>) {
    const p = this.point(id);
    if (!p) return;
    Object.assign(p, patch);
    this.savePoints(); this.changed();
  }
  /** Remember a point as the target (null = none). */
  setTarget(id: string | null) { this.opts.target = id && this.point(id) ? id : null; this.saveOpts(); this.changed(); }
  /** The current target point, if any. */
  get target() { return this.point(this.opts.target ?? null); }
  removePoint(id: string) {
    this.points = this.points.filter((p) => p.id !== id);
    if (this.opts.target === id) this.opts.target = null;
    if (this.opts.ref === id) this.opts.ref = null;
    if (this.opts.cmp === id) this.opts.cmp = null;
    this.savePoints(); this.saveOpts(); this.changed();
  }
  clearPoints() { this.points = []; this.opts.ref = null; this.opts.cmp = null; this.opts.target = null; this.opts.cursor = [0, 0]; this.savePoints(); this.saveOpts(); this.changed(); }
  gridCells(): GridCell[] {
    return this.points.filter((p) => p.cell && p.cell[0] < this.opts.cols && p.cell[1] < this.opts.rows).map((p) => ({ col: p.cell![0], row: p.cell![1], reading: p.reading }));
  }
  point(id: string | null) { return id ? this.points.find((p) => p.id === id) ?? null : null; }
}

let local: LightStore | null = null;
/**
 * The window's light store. Output windows (window.open from the main window) use the main
 * window's store, so light scopes also work full-screen on another display.
 */
export function lightStore(): LightStore {
  try {
    const o = (window.opener as { lzsLightStore?: LightStore } | null)?.lzsLightStore;
    if (o) return o;
  } catch { /* other origin */ }
  if (!local) {
    local = new LightStore();
    (window as unknown as { lzsLightStore?: LightStore }).lzsLightStore = local;
  }
  return local;
}
