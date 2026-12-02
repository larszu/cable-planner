#!/usr/bin/env node
// ───────────────────────────────────────────────────────────────────────────
// Ein Dialog-Konzept (#1387). Lauf: `npm run dialog:check` (Pruefung) oder
// `node scripts/dialog-konzept.mjs --liste` (Bestandsaufnahme als Tabelle).
//
// WARUM ES DAS GIBT. Lars, 01.12.2026: „Die UI muss konsistent sein — Beispiel:
// Schliessen-X immer oben rechts." Die Bestandsaufnahme am selben Tag fand
// neben 60 Dialogen auf `ModalShell` noch 26 Eigenbauten mit eigenem
// Hintergrund, eigenem Kopf und eigener Schliessen-Taste — mal ein X oben
// rechts, mal ein „Schliessen"-Knopf gruen hinterlegt, mal gar keiner (der
// Kabel-Dialog, der PDF-Dialog, die Port-Rueckfrage), dazu acht Rueckfragen
// (`confirmDialog` & Co.) mit Inline-Stilen und ohne X. Jede davon war fuer
// sich vernuenftig; zusammen sah jedes Fenster anders aus.
//
// DIE REGEL. Ein modales Overlay entsteht ueber `ModalShell`. Der Rahmen legt
// fest, was nicht jeder Dialog neu entscheiden soll: Titel oben links, X oben
// rechts als letztes Element im Kopf, Esc schliesst, Fokus-Falle, Klick
// daneben schliesst (mit Schutz fuer ungesicherte Eingaben), Aktionen unten
// rechts ueber `footer` + `DialogActions`.
//
// WAS GEZAEHLT WIRD. Ein „eigenes Overlay" ist ein Element, das selbst den
// ganzen Bildschirm abdunkelt: eine Klassenliste mit `fixed inset-0` UND
// `cp-scrim`/`cp-modal-backdrop`, oder ein Stilobjekt `MODAL_BACKDROP`. Ein
// Popover (`role="dialog"` ohne Abdunklung, etwa der Stecker-Waehler) ist
// keins — er gehoert an sein Ausloese-Element und braucht kein X.
//
// UMFANG ist `src/renderer` (Desktop). `src/mobile` ist ein eigenes Buendel
// mit eigenem Woerterbuch und Bottom-Sheets statt Fenstern; ModalShell zoege
// dort `lib/i18n` (316 KB) nach (`tests/i18nEintrittspunkte.test.ts`).
//
// AUSNAHMEN stehen unten mit Grund und ANZAHL. Die Anzahl ist genau: wer in
// einer Ausnahme-Datei ein zweites Overlay baut, wird rot, und wer eins
// umstellt, auch — dann gehoert die Ausnahme gestrichen. So schrumpft die
// Liste und waechst nicht still.
// ───────────────────────────────────────────────────────────────────────────

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// Unter vitest (jsdom) ist `import.meta.url` keine file:-URL; dort laeuft der
// Test aus der Repo-Wurzel.
const ROOT = import.meta.url.startsWith('file:')
  ? fileURLToPath(new URL('..', import.meta.url))
  : process.cwd()

/** Datei (relativ zu src/, mit `/`) → erlaubte Zahl eigener Overlays + Grund. */
export const AUSNAHMEN = {
  'renderer/components/shared/ModalShell.tsx': {
    anzahl: 1,
    grund: 'der gemeinsame Rahmen selbst',
  },
  'renderer/components/Layout/CommandPalette.tsx': {
    anzahl: 1,
    grund: 'Befehlspalette: Suchfeld ist der Kopf, kein Titel und kein X (Esc schliesst) — Muster wie ⌘K in jeder App',
  },
  'renderer/App.tsx': {
    anzahl: 1,
    grund: 'PDF-Fortschritt: nicht abbrechbare Wartesperre, darf kein X haben',
  },
  // ── Noch nicht umgestellt (#1387, folgende PRs) — diese Liste schrumpft ──
  'renderer/components/Atem/AtemAudioRouterDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Atem/AtemMvConfigDialog.tsx': { anzahl: 2, grund: 'offen #1387' },
  'renderer/components/Atem/MultiviewerLayoutView.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Cable/CableDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Canvas/CircuitSuggestDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Canvas/HubSwitchDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Delivery/DeliveryDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/DrumMicing/DrumMicingDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Export/ExportDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Export/GreenGoExportDialog.tsx': { anzahl: 2, grund: 'offen #1387' },
  'renderer/components/Export/VideohubExportDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Import/GraphmlImportDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Library/DeviceLibrarySubmitDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Library/LibraryPanel.tsx': { anzahl: 2, grund: 'offen #1387' },
  'renderer/components/Network/ReconcileDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Rack/Gebaeude3DDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Rack/RackBuilderDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Rack/RackEditorDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Rack/RackImageCropDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Rack/RackInternalWireOverlay.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Rentman/NewRentmanDeviceWizard.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Rentman/RentmanImportDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Settings/SettingsDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/components/Wireless/WirelessRigDialog.tsx': { anzahl: 1, grund: 'offen #1387' },
  'renderer/lager/ui/ScannerModal.tsx': { anzahl: 1, grund: 'offen #1387' },
}

const OVERLAY_KLASSE = /["'`][^"'`]*\bfixed inset-0\b[^"'`]*["'`]/g
const ABDUNKLUNG = /\bcp-scrim\b|\bcp-modal-backdrop\b/
const STIL_OVERLAY = /\bMODAL_BACKDROP\b(?!\s*[:=])/g

const dateien = (dir) => {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...dateien(p))
    else if (/\.tsx$/.test(name)) out.push(p)
  }
  return out
}

/** Kommentarzeilen raus — eine Erklaerung, die `fixed inset-0 cp-scrim`
 *  zitiert, ist kein Overlay. */
const ohneKommentare = (src) =>
  src
    .split('\n')
    .filter((z) => !/^\s*(?:\/\/|\/?\*)/.test(z))
    .join('\n')

/** Zahl der eigenen, abdunkelnden Overlays in einem Quelltext. */
export const zaehleOverlays = (roh) => {
  const src = ohneKommentare(roh)
  let n = 0
  for (const m of src.matchAll(OVERLAY_KLASSE)) if (ABDUNKLUNG.test(m[0])) n++
  // `style={MODAL_BACKDROP}` / `{...MODAL_BACKDROP}` — die Definition in
  // modalRoot.tsx (`export const MODAL_BACKDROP =`) und Importe zaehlen nicht.
  for (const m of src.matchAll(STIL_OVERLAY)) {
    const vor = src.slice(Math.max(0, m.index - 12), m.index)
    if (/style=\{\s*$|\.\.\.\s*$/.test(vor)) n++
  }
  return n
}

const zaehle = (src, re) => (src.match(re) ?? []).length

/** Eine Zeile der Bestandsaufnahme je Datei mit Dialog oder Popover. */
export const bestand = (root = ROOT) => {
  const src = join(root, 'src')
  const zeilen = []
  for (const datei of dateien(join(src, 'renderer'))) {
    const text = readFileSync(datei, 'utf8')
    const rel = relative(src, datei).split(sep).join('/')
    const shell = zaehle(text, /<(?:ModalShell|RueckfrageShell)\b/g)
    const eigen = zaehleOverlays(text)
    const popover = shell === 0 && eigen === 0 && /role="(?:dialog|alertdialog)"/.test(text) ? 1 : 0
    if (!shell && !eigen && !popover) continue
    const esc = shell > 0 || /useDialogA11y\(|useModalKeyboard\(|'Escape'|"Escape"/.test(text)
    const enter = /onSubmit|'Enter'|"Enter"|useModalKeyboard\((?:[^()]|\([^()]*\))*,/.test(text)
    const aktionen = /footer=|actions=|<DialogActions/.test(text)
      ? 'unten rechts (footer)'
      : /justify-end/.test(text)
        ? 'im Inhalt'
        : '—'
    const x = eigen === 0 && shell > 0
      ? 'oben rechts (ModalShell)'
      : popover
        ? 'Popover, kein X'
        : /common\.close|aria-label=\{[^}]*[Cc]lose/.test(text)
          ? 'eigenes'
          : 'fehlt'
    zeilen.push({ datei: rel, shell, eigen, popover, x, esc, enter, aktionen })
  }
  return zeilen.sort((a, b) => a.datei.localeCompare(b.datei))
}

/** Verstoesse gegen die Regel; leer heisst gruen. */
export const pruefe = (root = ROOT) => {
  const verstoesse = []
  const zeilen = bestand(root)
  const gesehen = new Set()
  for (const z of zeilen) {
    if (z.eigen === 0) continue
    gesehen.add(z.datei)
    const erlaubt = AUSNAHMEN[z.datei]?.anzahl ?? 0
    if (z.eigen > erlaubt) {
      verstoesse.push(
        `${z.datei}: ${z.eigen} eigene(s) Overlay(s) ohne ModalShell (erlaubt ${erlaubt}). ` +
          'Dialoge entstehen ueber shared/ModalShell — Titel links, X oben rechts, Aktionen per footer/DialogActions.',
      )
    } else if (z.eigen < erlaubt) {
      verstoesse.push(
        `${z.datei}: Ausnahme erlaubt ${erlaubt}, gefunden ${z.eigen} — Ausnahme in scripts/dialog-konzept.mjs verkleinern oder streichen.`,
      )
    }
  }
  for (const datei of Object.keys(AUSNAHMEN)) {
    if (!gesehen.has(datei)) verstoesse.push(`${datei}: Ausnahme ohne Overlay — streichen.`)
  }
  // Der Rahmen selbst: das X ist das LETZTE Element im Kopf. Wer Kopf-Aktionen
  // dahinter einschiebt, schiebt das X aus der Ecke.
  const shell = readFileSync(join(root, 'src/renderer/components/shared/ModalShell.tsx'), 'utf8')
  const kopf = shell.slice(shell.indexOf('<header'), shell.indexOf('</header>'))
  const xPos = kopf.indexOf('data-dialog-close')
  if (xPos < 0 || /<(?:button|div|span)\b/.test(kopf.slice(kopf.indexOf('</button>', xPos) + 9))) {
    verstoesse.push('ModalShell.tsx: das Schliessen-X ist nicht mehr das letzte Element im Kopf.')
  }
  return { zeilen, verstoesse }
}

const ja = (b) => (b ? 'ja' : '—')

if (import.meta.url.startsWith('file:') && process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { zeilen, verstoesse } = pruefe()
  if (process.argv.includes('--liste')) {
    console.log('| Datei | ModalShell | eigene Overlays | X | Esc | Enter | Aktionen | Ausnahme |')
    console.log('|---|---|---|---|---|---|---|---|')
    for (const z of zeilen) {
      console.log(
        `| ${z.datei} | ${z.shell || '—'} | ${z.eigen || (z.popover ? 'Popover' : '—')} | ${z.x} | ${ja(z.esc)} | ${ja(z.enter)} | ${z.aktionen} | ${AUSNAHMEN[z.datei]?.grund ?? ''} |`,
      )
    }
    const summe = (k) => zeilen.reduce((s, z) => s + z[k], 0)
    console.log(`\n${summe('shell')} Dialoge auf ModalShell, ${summe('eigen')} eigene Overlays, ${summe('popover')} Popover.`)
  }
  if (verstoesse.length) {
    console.error(verstoesse.map((v) => `✗ ${v}`).join('\n'))
    process.exit(1)
  }
  if (!process.argv.includes('--liste')) console.log(`✓ dialog:check — ${zeilen.length} Dateien, ein Dialog-Konzept`)
}
