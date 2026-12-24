// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Embeddable scopes: `new ScopeView(container, { scopes: ['wf-luma', 'vector'] })`.
// One WebGL canvas behind a small panel grid; feed it a Source (bridge frames,
// video element, test pattern). Framework-free so React/Vue hosts wrap it in a ref.

import { LUMA, detectDisplay } from './color';
import { scopeMenu, type ScopeType, type Unit } from './graticule';
import { DEFAULT_SKIN, defaultPanel, drawPanelNoted, panelSignature, type PanelState, type Tint } from './panel';
import { Renderer } from './renderer';
import type { Source } from './sources';
import { t, useLang, type Lang } from './i18n';
// DOM helpers only, no app styles: hosts embed this next to their own CSS (the CSS below is all it brings)
import { h } from './ui/dom';
import { groupedSelect } from './ui/controls';

export interface ScopeViewOptions {
  scopes?: ScopeType[];
  unit?: Unit;
  tint?: Tint;
  maxSamples?: number;
  /** Show a scope selector in each panel header (default true). */
  selectors?: boolean;
  /** Text when no source is set. */
  emptyText?: string;
  onScopesChange?: (scopes: ScopeType[]) => void;
  /**
   * UI language of the host app ('de' | 'en'). Scope and pattern names follow it instead of the
   * system or stored lz-scopes language; change it later with `setLang`. Omitted: standalone behaviour.
   */
  lang?: Lang;
}

/** Follow the host app's language (pattern and scope names); for hosts that use PATTERNS without a ScopeView. */
export function setScopesLang(l: Lang) { useLang(l); }

const CSS = `
.lzs-root{--lzs-radius:var(--radius-s,6px);position:relative;display:grid;gap:3px;width:100%;height:100%;background:#0b0c0e;font:11px system-ui,sans-serif;color:#d9dce0}
.lzs-root>canvas.lzs-gl{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.lzs-panel{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0;border:1px solid #22262b;border-radius:var(--lzs-radius)}
.lzs-head{position:relative;z-index:1;display:flex;gap:4px;padding:2px 3px;background:rgba(17,19,22,.92);border-bottom:1px solid #22262b}
.lzs-head select{font:inherit;color:inherit;background:#181b1f;border:1px solid #2d3238;border-radius:var(--lzs-radius);padding:1px 3px}
.lzs-body{position:relative;flex:1;min-height:0}
.lzs-body canvas{position:absolute;inset:0;width:100%;height:100%}`;

let styled = false;

export class ScopeView {
  readonly root: HTMLDivElement;
  private renderer: Renderer;
  private glCanvas: HTMLCanvasElement;
  private panels: { state: PanelState; el: HTMLElement; body: HTMLElement; overlay: HTMLCanvasElement }[] = [];
  private source: Source | null = null;
  private raf = 0;
  private lastStats = 0;
  private dirty = true;
  private sigs = new Map<number, string>();
  private opts: Required<Omit<ScopeViewOptions, 'onScopesChange' | 'emptyText' | 'lang'>> & ScopeViewOptions;

  constructor(container: HTMLElement, options: ScopeViewOptions = {}) {
    if (!styled) { document.head.append(h('style', {}, CSS)); styled = true; }
    if (options.lang) useLang(options.lang);
    this.opts = { scopes: ['wf-luma', 'vector'], unit: 'percent', tint: 'picture', maxSamples: 1_000_000, selectors: true, ...options };
    this.glCanvas = h('canvas', { class: 'lzs-gl' });
    this.root = h('div', { class: 'lzs-root' }, this.glCanvas);
    container.append(this.root);
    this.renderer = new Renderer(this.glCanvas);
    this.renderer.onRestored = () => { this.dirty = true; };
    this.setScopes(this.opts.scopes);
    this.raf = requestAnimationFrame(this.frame);
  }

  setSource(src: Source | null) { this.source = src; }

  /** Switch to the host's new UI language and relabel the panel selectors. */
  setLang(l: Lang) { useLang(l); this.setScopes(this.opts.scopes); }

  setOptions(o: Partial<Pick<ScopeViewOptions, 'unit' | 'tint' | 'maxSamples'>>) { Object.assign(this.opts, o); this.dirty = true; }

  setScopes(scopes: ScopeType[]) {
    this.panels.forEach((p, i) => { p.el.remove(); this.renderer.dropPanel(`e${i}`); });
    this.opts.scopes = scopes;
    this.dirty = true;
    const n = scopes.length;
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
    this.root.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    this.root.style.gridAutoRows = '1fr';
    this.panels = scopes.map((scope, i) => {
      const state = defaultPanel(scope);
      const overlay = h('canvas');
      const body = h('div', { class: 'lzs-body' }, overlay);
      const el = h('div', { class: 'lzs-panel' },
        this.opts.selectors && h('div', { class: 'lzs-head' },
          groupedSelect(scope, scopeMenu((k) => k === 'stats', false), (v) => {
            const next = [...this.opts.scopes]; next[i] = v as ScopeType;
            this.setScopes(next); this.opts.onScopesChange?.(next);
          })),
        body);
      this.root.append(el);
      return { state, el, body, overlay };
    });
  }

  private frame = () => {
    this.raf = requestAnimationFrame(this.frame);
    const g = this.root.getBoundingClientRect();
    if (g.width < 2 || g.height < 2 || this.renderer.lost) return;
    const dpr = window.devicePixelRatio || 1;
    const display = detectDisplay().space;
    this.renderer.setOutputSpace(display === 'p3' ? 'display-p3' : 'srgb');
    const cleared = this.renderer.resize(g.width, g.height, dpr) || this.dirty;
    this.renderer.beginFrame(cleared);
    if (cleared) { this.sigs.clear(); this.dirty = false; }
    const src = this.source;
    const now = performance.now();
    if (src && now - this.lastStats > 100) {
      this.lastStats = now;
      const { kr, kb } = LUMA[src.colorspace];
      src.updateStats(kr, kb);
    }
    this.panels.forEach((p, i) => {
      const b = p.body.getBoundingClientRect();
      const W = Math.round(b.width * dpr), H = Math.round(b.height * dpr);
      if (p.overlay.width !== W || p.overlay.height !== H) { p.overlay.width = W; p.overlay.height = H; }
      const body = { x: b.left - g.left, y: b.top - g.top, w: b.width, h: b.height };
      const o = {
        unit: this.opts.unit, tint: this.opts.tint, maxSamples: this.opts.maxSamples, falsePreset: 'ARRI',
        zebra: 0.95, zebraLow: 0, frozen: false, displayFps: 0, skin: DEFAULT_SKIN, display,
        emptyText: this.opts.emptyText ?? t('output.noSignal'),
      };
      const sig = panelSignature(p.state, src, body, o) + dpr;
      if (this.sigs.get(i) === sig) return;
      this.sigs.set(i, sig);
      const ctx = p.overlay.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, b.width, b.height);
      drawPanelNoted(this.renderer, ctx, `e${i}`, p.state, src, body, o);
    });
  };

  destroy() {
    cancelAnimationFrame(this.raf);
    this.root.remove();
    this.renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
