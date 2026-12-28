// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Picker (docs/architecture/ui.md): a compact dropdown for long lists – grouped, searchable, with
// the last used entries on top, fully usable by keyboard. One implementation for the panel head's
// source choice; also meant for any other list that outgrows a native <select> (cameras, inputs).
// Built on popover(): top layer, Esc and outside click close it, bottom sheet on phones.

import { h } from './dom';
import { popover, type PopoverEl } from './popover';

export interface PickItem {
  value: string;
  label: string;
  /** A source number for narrow heads. The full label stays in the list and tooltip. */
  compactLabel?: string;
  /** group heading; items without one come first, ungrouped */
  group?: string;
  /** identity colour shown as a bar before the label */
  colour?: string;
  /** short secondary text (format, state) */
  meta?: string;
  /** status dot (idle, connecting, live, error, ended) */
  status?: string;
}

export interface PickerOpts {
  value: string;
  items: readonly PickItem[];
  onChange: (value: string) => void;
  /** accessible name and tooltip */
  title: string;
  /** search field from this many items on (default 8) */
  searchFrom?: number;
  /** remembered "last used" values live under this key (localStorage); without it no recent group */
  recentKey?: string;
  /** how many recent entries to show (default 3) */
  recentMax?: number;
  recentLabel?: string;
  searchLabel?: string;
  emptyLabel?: string;
  cls?: string;
  style?: string;
}

const readRecent = (key: string): string[] => { try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };
const writeRecent = (key: string, value: string) => { try { localStorage.setItem(key, JSON.stringify([value, ...readRecent(key).filter((x) => x !== value)].slice(0, 8))); } catch { /* private mode */ } };

/** Does the item match every word of the query (label, group, meta)? */
export const pickMatches = (it: PickItem, q: string) => {
  const hay = `${it.label} ${it.group ?? ''} ${it.meta ?? ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};

/** Items in display order: recent first (when no query), then by group in order of first appearance. */
export function pickSections(items: readonly PickItem[], q: string, recent: readonly string[], recentMax: number, recentLabel: string): { heading: string; items: PickItem[] }[] {
  const list = q.trim() ? items.filter((i) => pickMatches(i, q)) : items;
  const out: { heading: string; items: PickItem[] }[] = [];
  if (!q.trim() && items.length > 5) {
    const r = recent.map((v) => items.find((i) => i.value === v)).filter((i): i is PickItem => !!i).slice(0, recentMax);
    if (r.length) out.push({ heading: recentLabel, items: r });
  }
  for (const it of list) {
    const g = it.group ?? '';
    let sec = out.find((s) => s.heading === g && !(g === recentLabel));
    if (!sec) { sec = { heading: g, items: [] }; out.push(sec); }
    sec.items.push(it);
  }
  return out;
}

export function picker(o: PickerOpts): PopoverEl {
  const cur = o.items.find((i) => i.value === o.value);
  const searchFrom = o.searchFrom ?? 8;
  // keys of the open list; set while it is rendered (see the trigger below)
  let listKeys: ((e: KeyboardEvent) => void) | null = null;
  const trigger = [
    cur?.colour && h('span', { class: 'pk-bar', style: `background:${cur.colour}` }),
    cur?.status && h('span', { class: 'dot', 'data-status': cur.status }),
    cur?.compactLabel && h('span', { class: 'pk-number', 'aria-hidden': 'true' }, cur.compactLabel),
    h('span', { class: 'pk-label' }, cur?.label ?? o.value),
    h('span', { class: 'pk-caret', 'aria-hidden': 'true' }, '▾'),
  ];
  const pop: PopoverEl = popover({
    label: trigger.filter((x) => x), title: cur ? `${cur.label} · ${o.title}` : o.title, cls: `picker-pop ${o.cls ?? ''}`, triggerCls: `picker-trigger ${o.cls ?? ''}`,
    content: () => {
      let q = '';
      const recent = o.recentKey ? readRecent(o.recentKey) : [];
      const list = h('div', { class: 'pk-list', role: 'listbox', 'aria-label': o.title });
      const pick = (v: string) => { if (o.recentKey) writeRecent(o.recentKey, v); pop.close(); if (v !== o.value) o.onChange(v); };
      const fill = () => {
        const secs = pickSections(o.items, q, recent, o.recentMax ?? 3, o.recentLabel ?? '');
        list.replaceChildren(...(secs.length ? secs.flatMap((s) => [
          s.heading && h('div', { class: 'pk-group', role: 'presentation' }, s.heading),
          ...s.items.map((it) => h('button', { type: 'button', class: 'pk-item', role: 'option', 'data-value': it.value, 'aria-selected': it.value === o.value ? 'true' : 'false', onclick: () => pick(it.value) },
            it.colour ? h('span', { class: 'pk-bar', style: `background:${it.colour}` }) : h('span', { class: 'pk-bar none' }),
            it.status && h('span', { class: 'dot', 'data-status': it.status }),
            h('span', { class: 'pk-label' }, it.label),
            it.meta && h('span', { class: 'pk-meta' }, it.meta))),
        ]) : [h('div', { class: 'pk-empty' }, o.emptyLabel ?? '–')]));
      };
      const items = () => [...list.querySelectorAll<HTMLButtonElement>('.pk-item')];
      const move = (d: number) => {
        const all = items(), at = all.indexOf(document.activeElement as HTMLButtonElement);
        const to = at < 0 ? (d > 0 ? 0 : all.length - 1) : Math.max(0, Math.min(all.length - 1, at + d));
        all[to]?.focus();
      };
      const search = h('input', { type: 'search', class: 'pk-search', placeholder: o.searchLabel ?? '', 'aria-label': o.searchLabel || o.title, autocomplete: 'off',
        oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; fill(); } });
      const keys = (e: KeyboardEvent) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (document.activeElement === items()[0]) search.focus(); else move(-1); }
        else if (e.key === 'Home' && document.activeElement !== search) { e.preventDefault(); items()[0]?.focus(); }
        else if (e.key === 'End' && document.activeElement !== search) { e.preventDefault(); items().at(-1)?.focus(); }
        else if (e.key === 'Enter' && document.activeElement === search) { e.preventDefault(); const first = items()[0]; if (first) first.click(); }
      };
      fill();
      listKeys = keys;
      const box = h('div', { class: 'pk-box', onkeydown: keys }, o.items.length >= searchFrom && search, list);
      // focus: the search field, else the selected entry – unless the arrow keys already moved
      // into the list (they can arrive before this frame, see the trigger below)
      queueMicrotask(() => requestAnimationFrame(() => {
        if (box.contains(document.activeElement)) return;
        (o.items.length >= searchFrom ? search : items().find((i) => i.getAttribute('aria-selected') === 'true') ?? items()[0])?.focus();
      }));
      return [box];
    },
  });
  pop.classList.add('picker');
  // the focus moves into the open list one frame after opening; arrow keys pressed right after
  // the click still land on the trigger and would be lost – hand them to the list
  pop.querySelector('.picker-trigger')?.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    if (pop.isOpen && (k === 'ArrowDown' || k === 'ArrowUp')) { e.stopPropagation(); listKeys?.(e as KeyboardEvent); }
  });
  if (o.style) pop.querySelector('.picker-trigger')?.setAttribute('style', o.style);
  return pop;
}
