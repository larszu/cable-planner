// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Free/Pro in the page (lz-lizenz). The gate itself lives in server/lizenz.mjs, shared with the
// bridge; this file keeps the page's licence (localStorage), reads the bridge's, and builds the
// quiet "Pro" marks and the licence dialog. While the licence duty is off (catalogue, until sales
// start) nothing is locked. Preview of the later behaviour: ?lizenzpflicht=1 or
// localStorage lzs.lizenzpflicht=1 (or LZ_LIZENZPFLICHT=1 for the bridge, which the page follows).

import {
  FUNKTIONEN, beobachte, bleibt, KAUFEN, PRODUKT, SCHLUESSEL, darfFunktion, funktionFuerQuelle, funktionFuerScope, funktionFuerUrl, gesperrtFunktion,
  pflicht, pro, proFunktion, pruefe, setzeLizenz, setzePflicht, text, zustand, type Pruefergebnis,
} from '../server/lizenz.mjs';
import { OFFICIAL_PAID_BUILD } from '../server/officialPaidBuild.mjs';
import { filePicker, h } from './ui/dom';
import { button } from './ui/controls';
import { openModal } from './ui/modal';
import { lang, t, type Key } from './i18n';

export { FUNKTIONEN, beobachte, darfFunktion, funktionFuerQuelle, funktionFuerScope, funktionFuerUrl, gesperrtFunktion, pflicht, pro, proFunktion };

const SPEICHER = 'lzs.lizenz';
const PFLICHT = 'lzs.lizenzpflicht';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const store = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** Name of a function in the UI language. */
export const funktionName = (f: string) => t(`lizenz.f.${f}` as Key);

/** Sentence for a locked function (HUD, dialogs). */
export const gesperrtText = (f: string) => t('lizenz.gesperrt', { name: funktionName(f) });

/** Short status of a locked source or panel (card, panel middle). */
export const gesperrtKurz = (f: string) => `🔒 ${t('lizenz.inPro')}: ${funktionName(f)}`;

/** Preview switch of the page: ?lizenzpflicht=1|0 or localStorage lzs.lizenzpflicht. */
export function pflichtVorschau(search = globalThis.location?.search ?? '', s: Store | null = store()): boolean | undefined {
  if (OFFICIAL_PAID_BUILD) return true;
  const q = new URLSearchParams(search).get('lizenzpflicht');
  const v = q ?? s?.getItem(PFLICHT) ?? null;
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  return undefined;
}

/**
 * Start: the page's own licence, then the bridge's (licence duty switch and, from this computer,
 * its licence file). `web`: not the desktop app (no lzsDesktop).
 */
export async function initLizenz(bridgeHttp?: () => string, s: Store | null = store(), o: { web?: boolean } = {}): Promise<void> {
  const vorschau = pflichtVorschau(undefined, s);
  if (vorschau !== undefined) setzePflicht(vorschau);
  // Web version (GitHub Pages) and the phone apps: the licence duty stays off there whatever the
  // catalogue says – what Free means without a bridge is not decided yet (#323). The preview
  // switch and a bridge started with LZ_LIZENZPFLICHT=1 still turn it on.
  else if (o.web) setzePflicht(false);
  const eigen = s?.getItem(SPEICHER);
  if (eigen) setzeLizenz(PRODUKT, await pruefe(eigen));
  if (!bridgeHttp) return;
  try {
    const r = await fetch(`${bridgeHttp()}/api/lizenz`, { cache: 'no-store' });
    if (!r.ok) return;
    const st = await r.json() as { pflicht?: boolean; text?: string };
    // the bridge's LZ_LIZENZPFLICHT counts unless the page has its own preview switch
    if (vorschau === undefined && st.pflicht === true) setzePflicht(true);
    if (!eigen && st.text) {
      const e = await pruefe(st.text);
      if (e.gueltig) { setzeLizenz(PRODUKT, e); s?.setItem(SPEICHER, st.text.trim()); }
    }
  } catch { /* no bridge (web version) – the page's own licence counts */ }
}

/**
 * Install a licence file: kept only when it belongs to LZ Scopes and is genuinely signed (also when
 * its update period ended before this version). The bridge gets it too, so both agree. An older
 * file does not replace a newer one: the result is then the installed one with `behalten: true`.
 */
export async function einspielen(inhalt: string, bridgeHttp?: () => string, s: Store | null = store(), schluessel = SCHLUESSEL): Promise<Pruefergebnis & { behalten?: true }> {
  const textIn = String(inhalt).trim();
  const e = await pruefe(textIn, schluessel);
  if (e.gueltig || e.grund === 'updates-abgelaufen') {
    const da = s?.getItem(SPEICHER);
    const bisher = da ? await pruefe(da, schluessel) : undefined;
    if (bisher && bleibt(bisher, e)) {
      setzeLizenz(PRODUKT, bisher);
      return { ...bisher, behalten: true };
    }
    if (bridgeHttp) {
      try {
        const response = await fetch(`${bridgeHttp()}/api/lizenz`, {
          method: 'POST', headers: { 'content-type': 'text/plain' }, body: textIn,
          signal: AbortSignal.timeout(8000), redirect: 'error',
        });
        if (OFFICIAL_PAID_BUILD) {
          if (!response.ok) throw Error();
          const result = await response.json();
          if (e.gueltig && (!result.ok || !result.status?.pro || result.status.lizenz?.id !== e.lizenz?.id ||
              result.status.lizenz?.updatesBis !== e.lizenz?.updatesBis)) throw Error();
        }
      } catch {
        if (OFFICIAL_PAID_BUILD) throw Error(lang() === 'de'
          ? 'Der lokale Dienst konnte die Lizenz nicht bestätigen. Bitte erneut versuchen.'
          : 'The local service could not confirm the licence. Please try again.');
      }
    }
    s?.setItem(SPEICHER, textIn);
    setzeLizenz(PRODUKT, e);
  }
  return e;
}

/**
 * Quiet mark next to a Pro function: "Pro" while nothing is locked, "🔒 In Pro" when it is
 * (aria-hidden: the control keeps its name; the title says why).
 */
export function proMarke(f: string | null): HTMLElement | null {
  if (!f || !proFunktion(f)) return null;
  const zu = gesperrtFunktion(f);
  return h('span', { class: ['pro-marke', zu ? 'zu' : ''], 'aria-hidden': 'true', title: zu ? gesperrtText(f) : funktionName(f) }, zu ? `🔒 ${t('lizenz.inPro')}` : t('lizenz.pro'));
}

/**
 * The same mark as attribute for buttons (CSS ::after, src/ui/components.css): the label text
 * stays as it is, so tests and the control API find the button by its name.
 */
export function proAttr(f: string | null): Record<string, string> {
  if (!f || !proFunktion(f)) return {};
  return { 'data-pro': gesperrtFunktion(f) ? `🔒 ${t('lizenz.inPro')}` : t('lizenz.pro') };
}

/** Option label of a Pro entry in a <select>: unchanged while nothing is locked. */
export function proLabel(label: string, f: string | null): string {
  return f && gesperrtFunktion(f) ? `${label} · 🔒 ${t('lizenz.inPro')}` : label;
}

/** Licence dialog (Help → Licence …): edition, result of the check, install a file, buy Pro. */
export function openLizenzDialog(bridgeHttp?: () => string) {
  const sprache = lang() === 'de' ? 'de' : 'en';
  const out = h('p', { class: 'hint', 'data-lizenz-meldung': '' });
  const zeigen = (e?: Pruefergebnis & { behalten?: true }) => {
    const z = e ?? zustand();
    edition.textContent = pro() ? t('lizenz.editionPro') : t('lizenz.editionFree');
    nummer.textContent = z?.lizenz ? t('lizenz.nummer', { id: z.lizenz.id, bis: z.lizenz.updatesBis }) : '';
    nummer.hidden = !z?.lizenz;
    out.textContent = e?.behalten ? t('lizenz.behalten', { bis: e.lizenz?.updatesBis ?? '' }) : z ? text(z, sprache) : t('lizenz.ohne');
  };
  const edition = h('p', { 'data-lizenz-edition': '' });
  const nummer = h('p', { class: 'hint' });
  let busy = false;
  const load = async (f: File) => {
    if (!f || busy) return;
    busy = true;
    const de = sprache === 'de';
    let success = false;
    try {
      if (f.size > 65536) throw Error(t('lizenz.size'));
      out.textContent = de ? 'Lizenz wird geprüft …' : 'Checking licence …';
      const result = await einspielen(await f.text(), bridgeHttp);
      zeigen(result);
      if (result.behalten) return;
      success = result.gueltig && pro();
    } catch (error) {
      out.textContent = (error as Error).message;
    } finally { busy = false; }
    const info = openModal({
      id: 'lizenz-result', size: 'sm',
      title: success ? (de ? 'LZ Scopes Pro ist aktiv' : 'LZ Scopes Pro is active')
        : (de ? 'Lizenz nicht aktiviert' : 'Licence not activated'),
      body: [h('p', { role: 'status' }, success
        ? (de ? 'Lizenz importiert. Du kannst die Pro-Funktionen sofort ohne Neustart nutzen.'
          : 'Licence imported. All Pro features are available now, without restarting.')
        : out.textContent)],
      actions: [button('OK', () => { info.close(); if (success) dlg.close(); }, { variant: 'primary' })],
    });
  };
  const pick = filePicker('.lzlizenz,application/json,text/plain', ([f]) => load(f));
  const { dlg } = openModal({
    title: t('lizenz.title'), id: 'lizenz', size: 'sm',
    body: [
      edition, nummer, out,
      !pflicht() ? h('p', { 'data-lizenz-frei': '' }, t('lizenz.frei')) : null,
      h('p', { class: 'hint' }, t('lizenz.umfang')),
      h('p', { class: 'hint' }, t('lizenz.offline')),
      pick.input,
    ],
    actions: [
      // no way to buy before the shop is open: the licence duty is switched on together with it
      pflicht() ? h('a', { class: 'btn', href: KAUFEN, target: '_blank', rel: 'noopener' }, t('lizenz.kaufen')) : null,
      button(t('lizenz.einspielen'), () => pick.pick(), { variant: 'primary' }),
    ],
  });
  dlg.addEventListener('dragover',e => e.preventDefault());
  dlg.addEventListener('drop',e => {
    e.preventDefault(); e.stopPropagation();
    const f = e.dataTransfer?.files[0];
    if (f && /\.lzlizenz$/i.test(f.name)) load(f);
  });
  zeigen();
}
