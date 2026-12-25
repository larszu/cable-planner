// Free/Pro of LZ Scopes (lz-lizenz, vendor copy in server/vendor/lz-lizenz). Shared by the page
// (src/lizenz.ts) and the bridge (server/index.mjs, electron/), so both ask the same functions.
//
// The check is offline: an Ed25519-signed licence file, no telemetry, no account, no online check.
// While the catalogue says `lizenzpflicht: false` (until the shop opens) nothing is locked; Pro
// functions only carry a quiet "Pro" label. LZ_LIZENZPFLICHT=1 (bridge) or ?lizenzpflicht=1 /
// localStorage lzs.lizenzpflicht=1 (page) previews the later behaviour.
//
// Free: RTSP and RTMP inputs, waveform, parade, vectorscope, histogram. Everything else is Pro,
// with the function names of lz-lizenz/katalog/produkte.json (typos throw).

import {
  pruefeLizenz, setzeLizenz, beobachteLizenz, darf, gesperrt, istPro, istProFunktion, lizenzpflicht, setzeLizenzpflicht, lizenzZustand, meldung, produkt,
} from './vendor/lz-lizenz/index.js';

import { OFFICIAL_PAID_BUILD } from './officialPaidBuild.mjs';

export const PRODUKT = 'lz-scopes';
// An official paid build is locked before any feature checks or asynchronous licence reads.
if (OFFICIAL_PAID_BUILD) setzeLizenzpflicht(PRODUKT, true);
export const KAUFEN = 'https://lizenz.zumpelars.de/kaufen/lz-scopes';

// Release date of this version: licences with updates until at least this day unlock it.
// scripts/release-datum.mjs sets it in the release run (date of the v-tag).
export const RELEASE_DATUM = '2026-12-17';

// Trusted public keys (id → base64url of the 32 raw bytes). Production key lz-2027-a; its private
// half only lives on the licence server.
export const SCHLUESSEL = Object.freeze({ 'lz-2027-a': 'R7DmFM5Mk8BGR122ojwtThgmByfG37DRC8eBxLU3vTQ' });

/** All function names of LZ Scopes in the catalogue. */
export const FUNKTIONEN = Object.freeze([...(produkt(PRODUKT).free ?? []), ...(produkt(PRODUKT).pro ?? [])]);

/**
 * Function of a bridge input URL, or null when the URL is none the bridge knows (validateInput
 * rejects it anyway). RTSP and RTMP are Free; every other input is Pro. Inputs the catalogue has
 * no name of its own for sit under the closest one: other network streams (UDP, RTP, TCP, HTTP/HLS)
 * under `srt`, DaVinci Resolve and window capture under `bildschirm`, Dolby E under `sdi`.
 * @param {string} url
 * @returns {string | null}
 */
export function funktionFuerUrl(url) {
  const u = String(url ?? '').trim().toLowerCase();
  if (!u) return null;
  if (/^rtsps?:\/\//.test(u)) return 'rtsp';
  if (/^rtmps?:\/\//.test(u)) return 'rtmp';
  if (/^srt:\/\//.test(u)) return 'srt';
  if (/^(rist|udp|rtp|tcp|https?):\/\//.test(u)) return 'srt';
  if (u.startsWith('decklink:')) return 'decklink';
  if (u.startsWith('aja:')) return 'aja';
  if (u.startsWith('ndi:')) return 'ndi';
  if (u.startsWith('st2110:')) return 'st2110';
  if (u.startsWith('device:') || u.startsWith('audio:')) return 'kamera';
  if (u.startsWith('wincap:') || u === 'resolve:') return 'bildschirm';
  if (u.startsWith('file:') || u.startsWith('folder:')) return 'datei-16bit';
  if (u.startsWith('rec:')) return 'aufnahme';
  if (u.startsWith('dolbye:')) return 'sdi';
  if (u.startsWith('test:') || u.startsWith('sim:')) return 'testbild';
  return null;
}

/**
 * Function of a source of the page (src/sources.ts): kind plus, for bridge streams, the URL.
 * @param {{ kind: string, url?: string, fileRoute?: 'bridge' | 'video', audioMode?: string }} s
 * @returns {string | null}
 */
export function funktionFuerQuelle(s) {
  switch (s.kind) {
    case 'stream': return funktionFuerUrl(s.url ?? '');
    case 'webcam': return 'kamera';
    case 'screen': return 'bildschirm';
    case 'file': return s.fileRoute === 'bridge' || /^file:/i.test(s.url ?? '') ? 'datei-16bit' : 'datei-8bit';
    case 'folder': return 'datei-8bit';
    case 'pattern': return 'testbild';
    case 'audio':
      if (s.audioMode === 'generator') return 'testbild';
      if (s.audioMode === 'file') return 'datei-8bit';
      if (s.audioMode === 'bridge') return funktionFuerUrl(s.url ?? '') ?? 'kamera';
      return 'kamera';
    default: return null; // cameras/splits cut from another source follow that source
  }
}

/** Panels (scope ids of src/graticule.ts) that belong to a Pro function. All others stay Free. */
export const SCOPE_FUNKTION = Object.freeze({ cie: 'cie', qclog: 'qc-log', match: 'abgleich', sdi: 'sdi', ipnet: 'st2110' });

/** Function of a panel, or null for Free panels. */
export function funktionFuerScope(scope) {
  return Object.prototype.hasOwnProperty.call(SCOPE_FUNKTION, scope) ? SCOPE_FUNKTION[scope] : null;
}

/** May LZ Scopes use the function now? Always while the licence duty is off. */
export const darfFunktion = (f) => darf(PRODUKT, f);
/** Locked: a Pro function while the licence duty is on and no valid licence is there. */
export const gesperrtFunktion = (f) => gesperrt(PRODUKT, f);
/** Belongs to Pro (label "Pro"), whether locked or not. */
export const proFunktion = (f) => istProFunktion(PRODUKT, f);
export const pro = () => istPro(PRODUKT);
export const pflicht = () => lizenzpflicht(PRODUKT);
export const zustand = () => lizenzZustand(PRODUKT);
/** Preview / tests: switch the licence duty on or off (undefined = catalogue). */
export const setzePflicht = (an) => setzeLizenzpflicht(PRODUKT, OFFICIAL_PAID_BUILD ? true : an);

/** The error a locked input or function reports (bridge message, translated in the page as bridge.lizenz.pro). */
export function proFehler(f) {
  return { code: 'lizenz.pro', message: `${f}: only in LZ Scopes Pro`, params: { funktion: f } };
}

/** Error object when the function is locked, else null. */
export function sperre(f) {
  return f && gesperrtFunktion(f) ? proFehler(f) : null;
}

/**
 * Check a licence text. Returns the result (lz-lizenz Pruefergebnis).
 * @param {string} text
 * @param {Readonly<Record<string, string>>} [schluessel]
 */
export function pruefe(text, schluessel = SCHLUESSEL) {
  return pruefeLizenz(String(text ?? ''), { produkt: PRODUKT, releaseDatum: RELEASE_DATUM, schluessel });
}

/**
 * After a renewal there are two files: does the installed licence stay, because its update period
 * ends later than the one of the file being installed? Both must be genuine.
 * @param {import('./vendor/lz-lizenz/index.js').Pruefergebnis | undefined} bisher
 * @param {import('./vendor/lz-lizenz/index.js').Pruefergebnis} neu
 */
export function bleibt(bisher, neu) {
  return !!(bisher?.gueltig || bisher?.grund === 'updates-abgelaufen') && bisher.lizenz.updatesBis > neu.lizenz.updatesBis;
}

/** Sentence about a result for the licence dialog (German or English). */
export const text = (ergebnis, sprache = 'de') => meldung(ergebnis, sprache);

/** Call `f` on every change of the licence or the licence duty. Returns the unsubscribe. */
export const beobachte = (f) => beobachteLizenz((p) => { if (p === PRODUKT) f(); });

export { setzeLizenz };
