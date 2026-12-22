#!/usr/bin/env node
/**
 * App-Symbol und Startbild der iPhone-/iPad-App erzeugen — Lauf: `npm run ios:bilder`
 *
 * ─── WARUM ES DAS GIBT ───────────────────────────────────────────────────
 *
 * Capacitor legt beim `cap add ios` ein leeres Capacitor-Logo als App-Symbol
 * ab. Es von Hand in Xcode zu ersetzen wäre ein Schritt, den nach dem
 * nächsten Markenwechsel niemand wiederfindet.
 *
 * Die Quelle ist `public/favicon.svg` — dasselbe Zeichen, das die Web-App im
 * Browser-Reiter trägt. Zwei Dinge müssen dabei anders werden als im Browser:
 *
 *   1. **Keine runden Ecken.** iOS legt seine eigene Maske (Squircle) über
 *      das Symbol. Ein schon gerundetes Bild bekommt dadurch zweimal runde
 *      Ecken, und in der Lücke dazwischen steht ein dunkler Saum.
 *   2. **Kein Alphakanal.** Der App Store weist Symbole mit Transparenz
 *      zurück. `sips --setProperty format png` ohne Alpha flacht das ab.
 *
 * Das Startbild (`Splash`) ist dasselbe Zeichen klein auf dem Markengrund.
 * Es steht nur die Zehntelsekunde zwischen Start und erstem Bild der WebView;
 * wichtig ist allein, dass dort nicht Weiß aufblitzt.
 *
 * ─── VORAUSSETZUNG ───────────────────────────────────────────────────────
 *
 * `rsvg-convert` (Homebrew: `brew install librsvg`). Der Lauf gehört nicht in
 * die CI: die erzeugten Bilder liegen im Repo, der Lauf ist nur nötig, wenn
 * sich das Zeichen oder die Markenfarbe ändert.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Markengrund — derselbe Wert wie `ios.backgroundColor` in capacitor.config.json. */
const GRUND = '#132040';
const QUELLE = 'public/favicon.svg';
const SYMBOL = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png';
const START = 'ios/App/App/Assets.xcassets/Splash.imageset';

function werkzeugDa() {
  try {
    execFileSync('rsvg-convert', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Das Zeichen ohne Rundung und ohne Haarlinie — randlos auf dem Markengrund. */
function randlos(svg) {
  return svg
    .replace(/rx="185"/g, 'rx="0"')
    // die Haarlinie zeichnet den Rand der gerundeten Kachel nach; ohne
    // Rundung läge sie als Kasten im Bild
    .replace(/<rect x="3" y="3"[^>]*\/>/, '');
}

/** Nur das Zeichen: die beiden Grundflächen der Kachel fallen weg. */
function nurZeichen(svg) {
  return svg.replace(/<rect x="0" y="0" width="824" height="824"[^>]*\/>/g, '');
}

/** Dasselbe Zeichen klein und mittig auf einer Fläche `kante` x `kante`. */
function startbild(svg, kante) {
  const inhalt = nurZeichen(svg).replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const mass = Math.round(kante * 0.3);
  const rand = Math.round((kante - mass) / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${kante}" height="${kante}" viewBox="0 0 ${kante} ${kante}">`
    + `<rect width="${kante}" height="${kante}" fill="${GRUND}"/>`
    + `<g transform="translate(${rand} ${rand}) scale(${mass / 824})">${inhalt}</g>`
    + '</svg>';
}

function male(svgText, kante, ziel, tmp) {
  const datei = join(tmp, `${kante}.svg`);
  writeFileSync(datei, svgText);
  execFileSync('rsvg-convert', ['-w', String(kante), '-h', String(kante), datei, '-o', ziel]);
  // Alphakanal weg: auf dem Markengrund zusammenrechnen
  execFileSync('sips', ['-s', 'format', 'png', '--padColor', GRUND.slice(1), '-p', String(kante), String(kante), ziel, '--out', ziel], { stdio: 'ignore' });
}

if (!werkzeugDa()) {
  console.error('rsvg-convert fehlt — `brew install librsvg`. Die Bilder im Repo bleiben, wie sie sind.');
  process.exit(1);
}

const tmp = mkdtempSync(join(tmpdir(), 'ios-bilder-'));
try {
  const svg = readFileSync(QUELLE, 'utf8');
  male(randlos(svg), 1024, SYMBOL, tmp);
  console.log(`${SYMBOL} · 1024x1024, ohne Rundung, ohne Alpha`);
  const start = startbild(randlos(svg), 2732);
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    male(start, 2732, join(START, name), tmp);
  }
  console.log(`${START}/splash-2732x2732*.png · Zeichen auf ${GRUND}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
