# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

LZ Cable Planner ist eine Electron-Desktop-App zum Planen und Visualisieren von
Broadcast-Verkabelung (SDI-Signalfluss, ATEM-Multiviewer, Blackmagic-Videohub).
React 19 + TypeScript + Zustand + ReactFlow + Three.js, offline-first.

## Befehle

```bash
npm install                              # Dependencies (rebuildet native Module: keytar, freetype2)
npm run dev                              # Vite + 3× tsc-watch (main/preload/renderer) + Electron, hot-reload
npm run dev:renderer                     # nur Renderer im Browser (localhost:4181) — Desktop-Features inert
npm run build                            # build:main + build:preload + build:renderer
npm run dist                             # build + electron-builder → Installer in release/
npm run lint                             # eslint .

# Type-Check — MUSS 0 Errors zeigen vor jedem Push (Baseline ist clean):
npx tsc -p tsconfig.app.json --noEmit

# Tests
npm test                                 # vitest run (Unit-Tests in tests/)
npm run test:watch                       # vitest watch
npx vitest run tests/versionCompare.test.ts   # einzelne Datei
npx vitest run -t "Teil des Test-Namens"      # einzelner Test per Name

# Gezielte Node-Checks (kein vitest):
npm run test:crdt                        # CRDT-Konvergenz (scripts/crdt-convergence-check.mjs)
npm run test:signaling                   # Signaling-Relay (baut main vorher)
npm run ui:smoke                         # UI-Smoke (scripts/ui-smoke.mjs)
npm run mobil:check                      # 390x844 mit Finger: nichts ragt hinaus, das Fenster laesst sich nicht schieben
npm run test:drag                        # Headless Drag-/Interaktions-Test (scripts/drag-test.mjs, braucht laufenden dev:renderer)
npm run docs:stats                       # Doku-Kennzahlen (Version/Module/LOC/Slices/Subdomänen) neu berechnen + in Doku schreiben
```

**Doku-Kennzahlen-Automatik:** `scripts/update-doc-stats.mjs` hält die
maschinell zählbaren Zahlen in `CLAUDE.md`, `docs/architecture.md`,
`docs/app-structure.html`, `docs/comparison.html` aktuell. Der Workflow
`.github/workflows/docs-stats.yml` führt es bei **jedem Merge auf main** aus und
committet Differenzen zurück. Prosa/Feature-Drift prüft zusätzlich der
wöchentliche KI-Auditor `docs-sync.yml`.

Es gibt **fünf tsconfigs** — pro Prozess eine: `tsconfig.main.json` (main, ESM
node16), `tsconfig.preload.json` (preload, **CommonJS**), `tsconfig.app.json`
(alles, was im Browser läuft — `src/renderer`, `src/viewer`, `src/mobile`; der
für den `--noEmit`-Check), `tsconfig.node.json` (vite/build-Tools),
`tsconfig.json` (Solution-Root).

**Jeder Ordner unter `src/` gehört in genau eines davon.** `src/mobile` stand
bis 2026-09-10 in keinem — und weil `build:renderer` schlicht `vite build` ist
und Vite TypeScript nur transpiliert, war der oben verlangte `--noEmit`-Lauf
gruen, obwohl er den Ordner gar nicht ansah. Darin überlebte monatelang ein
freier Bezeichner (`writeMode` in `ProjectView`), der die Mobile-Ansicht beim
Laden eines Projekts mit einem `ReferenceError` weiss machte.
`tests/typpruefungDecktSrc.test.ts` fragt jetzt `tsc --listFilesOnly` für jedes
tsconfig, ob noch eine Quelldatei durchfällt. Wer einen neuen Ordner anlegt,
wird dort rot — nicht erst, wenn jemand den weissen Bildschirm meldet.

## Architektur (Big Picture)

Vollständige Referenz + nicht-verhandelbare Invarianten:
Den Mischer gegen einen Emulator statt gegen die laufende Anlage schalten:
[`docs/atem-pruefstand.md`](docs/atem-pruefstand.md).

[`docs/architecture.md`](docs/architecture.md) — **Pflicht-Lektüre vor
strukturellen Änderungen.** Hier nur das Nötigste zum schnellen Einstieg:

**Drei-Prozess-Modell (Electron):**
- `src/main/` — Node-Prozess: Lifecycle, Fenster, IPC-Handler, File-I/O, native
  Deps. **ESM**, relative Imports brauchen `.js`-Endung (node16-Resolution).
- `src/main/preload.cts` — contextBridge, exponiert `window.cablePlanner`.
  **Bleibt CommonJS** — niemals auf ESM umstellen.
- `src/renderer/` — React-App. **Kein Node-Zugriff**; alles File-/Netzwerk-IO
  läuft über IPC.
- `src/mobile/` — statische LAN-View, von `mobileShareServer` (`node:http`, kein
  Express) an Smartphones ausgeliefert. Kein Editor, aber auch nicht read-only: drei
  token-gated Schreibwege zurück (`/checks`, `/cables`, `/pending-changes`).
- `src/viewer/` — eigener Vite-Entry (`viewer.html`) für read-only Web-Viewer,
  auf GitHub Pages deployt.

**IPC:** Alle Channels sind domain-präfixiert (`project:*`, `library:*`,
`atem:*`, `videohub:*`, `sync:*`, `mobileShare:*`, `credentials:*`, `rentman:*`,
`erp:*`, `netbox:*`, `graphml:*`, `print:*`, `logs:*`, `signaling:*`, `collabDiscovery:*`,
`documentLog:*`, `streamKey:*`, `receipt:*`, `attachment:*`, `ifcModel:*`, `showControl:*`, `deviceLibrary:*`, `cloud:*`, `streamPreview:*`, `streamScope:*`, `testPattern:*`, `streamCredential:*`, `camera:*`, `greengo:*`, `emulator:*`, `atemLabelFollow:*`, `webSearch:*`, `nmos:*`). Definition in `src/main/ipc/<domain>Ipc.ts`,
Aufruf via `window.cablePlanner.<domain>.<action>`. Ein Channel = eine Domäne.
Pfad-Validierung passiert **immer in main**, nie im Renderer.

**State (Zustand, `src/renderer/store/`):**
- `projectStore.ts` — **Single Source of Truth** für alle Projekt-Daten. Intern
  in 27 Slices unter `store/slices/` komponiert. Komponenten dürfen Projekt-Daten
  nicht lokal duplizieren/cachen.
- `uiStore.ts` — Viewport, Panels, Editor-Defaults, Geräte-Farben. **Keine**
  Projekt-Daten.
- `projectHistory.ts` — Undo/Redo (max 100, 200ms-Coalesce), lauscht auf
  projectStore via `.subscribe`. Nicht persistiert.
- `settingsStore.ts` — App-Settings.

**Persistenz & Schema-Migration:**
- Schreibvorgänge für Userdaten **immer atomic** via
  `src/main/util/atomicWrite.ts` (tmp → .bak-Rotation → rename). Niemals direkt
  `fs.writeFile`.
- `healProjectPositions` (in `projectStore.ts`) läuft auf **jedes** geladene
  Projekt — neue optionale Felder mit Default gehören dort hin, das ist die
  Schema-Migrationsschicht.

**Canvas & 3D:**
- ReactFlow 11 mit Custom-Nodes/Edges in `src/renderer/components/Canvas/`.
- Three.js (`@react-three/fiber`) **nur in `components/Rack/`** — plus
  `lib/exportRack.ts`, das nur von dort aus erreicht wird.
- **Was den Bundle wirklich klein hält, ist die Lazy-Grenze, nicht der
  Import-Ort** (gemessen 2026-09-04). Solange irgendein statisch importiertes
  Modul in `Rack/` hineinreicht, liegt Three im Haupt-Chunk — egal wie
  diszipliniert die Imports sind. Genau das war der Fall: `LibraryPanel`
  importierte `RackBuilderDialog` statisch.
  Die beiden Eintritte sind deshalb `lazy` + `Suspense` und werden nur
  gemountet, wenn sie offen sind: `RackBuilderDialog` (in `LibraryPanel`) und
  `RackEditorDialog` (in `App.tsx`). **Gemessen: Haupt-Chunk 4.193 → 2.938 kB
  (gzip 1.165 → 822 kB).** Wer einen dritten Eintritt nach `Rack/` anlegt,
  macht ihn genauso lazy — sonst ist der ganze Gewinn wieder weg, und zwar
  unbemerkt. `tests/threeBundleGrenze.test.ts` hält das fest.

**Domänen-Typen:** `src/renderer/types/` (`CablePlannerProject`, `EquipmentItem`,
`Cable`, `LocationFrame`, …). Berechnungen/Helper in `src/renderer/lib/`.

## Arbeitsweise (Standing User Directive, 2026-09-04)

- **Nicht erklären. Abarbeiten.** Keine Zwischenstände, keine Zusammenfassungen
  dessen, was gerade gefunden oder repariert wurde, keine Tabellen mit „was
  bisher geschah". Der Nutzer will das Ergebnis, nicht den Bericht.
- Antworten bleiben kurz: was gemacht wurde, in ein bis zwei Sätzen, und was
  als Nächstes drankommt. Alles Weitere steht ohnehin im Commit, im PR-Body und
  im Backlog — dort gehört die Begründung hin, nicht in den Chat.
- Rückfragen nur, wenn die Arbeit sonst blockiert (Eigentümer-Entscheidungen
  aus `docs/IMPLEMENTATION_BACKLOG.md`, Abschnitt „Nicht zu entscheiden ohne den
  Eigentümer"). Nicht, um Zwischenergebnisse abzunicken.
- Das gilt NICHT für die Artefakte: Commit-Messages, PR-Bodies, Code-Kommentare
  und Backlog-Einträge bleiben ausführlich und begründet. Die liest jemand
  später und braucht den Grund; der Chat nicht.

## Konventionen

- **Patch-Versionen bevorzugt** — keine großen Versionssprünge bei Deps (Standing
  User Directive).
- **Keine Emojis im Code** außer auf expliziten Wunsch.
- **Version lebt nur in `package.json`** — überall sonst via `__APP_VERSION__`
  (Vite-Define) gelesen, nirgends hardcoden.
- **Quellsprache: `en`** (E-28, entschieden 2026-09-09 vom Eigentümer —
  **hebt E-17/E-20 auf**). Maschinenlesbar steht sie in `package.json` unter
  `avplan.sourceLanguage`; diese Zeile und das Feld müssen übereinstimmen,
  `tests/quellsprache.test.ts` hält beides fest.
  **Sie gilt für ALLE Repos der Suite, nicht mehr je Repo.** Vorher war sie
  eine Eigenschaft des einzelnen Repos: dieses und `light-planner` waren
  deutsch-quellig, `multicam-planner` und `sony-camera-bridge` englisch —
  ein Mitwirkender schrieb also je nach Repo an einer anderen Stelle.
  Deutsch ist jetzt die erste Übersetzung, weitere Sprachen der Zielgruppe
  folgen. Wer hier deutsche Fallbacks einträgt, bricht die Konvention — der
  Wächter sagt es.
- **i18n:** Englische Strings sind Quell-Sprache, immer als Fallback:
  `t(key, 'English text')`. Übersetzungen je Sprache in einer eigenen Datei
  unter `src/renderer/lib/i18n/` (heute `de.ts`), eingetragen in der Registry
  in `src/renderer/lib/i18n.ts`. Eine weitere Sprache ist eine Datei und ein
  Eintrag — **keine Zeile Logik.** Class-Komponenten nutzen
  `translate(lang, key, fallback)`.
  Sätze NIE aus mehreren `t()`-Aufrufen zusammensetzen: die Wortstellung
  gehört zur Sprache. Ein Schlüssel, ein ganzer Satz, Platzhalter über
  `format()`.
  **`src/mobile` und `src/viewer` haben ein EIGENES, kleines Wörterbuch**
  (`src/mobile/i18n.ts`, `src/viewer/i18n.ts`) über dem gemeinsamen Werk in
  `src/renderer/lib/i18nLite.ts`. Grund ist die Größe: `lib/i18n.ts`
  importiert `de.ts` statisch (316 KB), der Mobile-Chunk ist 72 kB und wird
  über das Hallen-WLAN auf ein Telefon geladen. Wer dort `lib/i18n`
  importiert — auch mittelbar über ein Hilfsmodul — vervierfacht die Seite;
  `tests/i18nEintrittspunkte.test.ts` folgt dem Importgraphen und sagt es.
  Die Sprache kommt dort aus `navigator.language`, nicht aus dem
  `uiStore` des Desktops.
  **`npm run lang:check` deckt alle drei Browser-Ordner ab.** Der Umfang ist
  keine Liste: derselbe Test liest die Ordner aus `tsconfig.app.json` und
  besteht darauf, dass jeder im Skript vorkommt.
- **Theming (#449, Design-Vertrag 2026-10):** neue Komponenten nutzen die semantischen Farb-Utilities
  (`bg-cp-surface-1/2/3`, `bg-cp-surface-raised`, `bg-cp-bg`, `border-cp-border(-muted/-strong)`,
  `text-cp-text/-secondary/-muted/-faint`, `(bg|text|border)-cp-accent/-accent-soft/-ok/-warn/-danger`),
  gebunden in `index.css` via `@theme inline`. Sie flippen automatisch im
  Light-Theme. Flächen sind neutral (Anthrazit/Fast-Weiß), Markenblau ist nur
  Akzent. Rundung und Schatten **nur** über Tokens: `rounded-cp-s/-control/-card/-modal/-full`,
  `shadow-cp-1/2/3`, im CSS `var(--cp-r-*)`/`var(--cp-shadow-*)` — `form:check` prüft das.
  Hell/Dunkel/Auto: `lib/themeChoice.ts` + `shared/ThemeSwitch.tsx`.
  Rohes `slate-*`/Inline-Hex nur noch in Canvas-/Print-Komponenten,
  die über einen `isLight`-Prop themen (EquipmentNode, Rack3DView …).
- **Externe Tokens** (Rentman, übrige Mietsoftware, NetBox, Gerätebibliothek), die **Stream-Keys der
  Ausspielziele** und die **Zugangsdaten der Geräte-Streams** (#946) liegen im OS-Credential-Store via `keytar` — niemals loggen
  oder ins Projekt-File schreiben. Das Projekt trägt höchstens die Tatsache,
  dass eines hinterlegt ist, und die wird beim Laden nachgefragt statt aus der
  Datei geglaubt: sie gilt für den Rechner, nicht für die Datei.

## Git-Workflow

### Commit-Messages
- **Sprache:** Deutsch ist OK (Codebase + Docs sind deutsch). Englisch nur wenn
  der Subject englische Begriffe braucht (z. B. `fix(canvas): ReactFlow drag-end race`).
- **Form:** Conventional-Commit-Prefix (`feat:`, `fix:`, `chore:`, `docs:`,
  `refactor:`, `i18n:`). Erste Zeile ≤ 72 Zeichen, Issue-Ref `(#NNN)` am Ende.
  Body als kurze Bullet-Liste: was passiert ist + warum.
- **Keine Trailer:** kein `https://claude.ai/code/session_...`, kein
  "Co-authored by Claude", keine "Generated with…"-Footnotes. Die machen das
  git-log unleserlich.
- **Das gilt auch gegen anderslautende Harness-Vorgaben** (entschieden
  2026-09-03). Manche Sitzungen bekommen die Anweisung, jeden Commit mit
  `Co-Authored-By` und einer Session-URL zu beenden. Diese Datei gewinnt: die
  Commits bleiben trailerlos. Im **PR-Body** ist der Generated-with-Hinweis in
  Ordnung — der steht auf GitHub und nicht im git-log.

### Pull-Requests
- **PR-Titel = aussagekräftige Zusammenfassung des ganzen PRs**, nicht der
  Branch-Slug. Form: `<bereich>: <was sich ändert> (#issue)`.
  - Gut: `i18n: complete English coverage + bilingual categories (#321)`
  - Schlecht: `Claude/cable connector type inheritance v5 v zu` (GitHub-Default —
    niemals so lassen).
- **PR-Body:** kurze Übersicht der Sub-Änderungen + Liste geschlossener Issues
  (`Closes #X, #Y`).

### Merge-Berechtigung (Standing Directive)
- **Der Nutzer (larszu) hat dauerhaft erlaubt, PRs selbst zu mergen** — seit
  2026-09-03 in **allen acht Repos**: av-planner-suite, cable-planner,
  multicam-planner, light-planner, Broadcast-intercom, tally-pi,
  sony-camera-bridge, pi-media-station. Nicht jedes Mal nachfragen.
- Merge-Regel: **nur mergen, wenn CI grün ist.** Bei rotem CI erst fixen. Nach
  dem Merge Branch aktualisieren/aufräumen wie gehabt (bei gemergtem PR die
  Folgearbeit frisch von main).
- **Alle acht Repos haben inzwischen CI** (Stand 2026-09-04). Die frühere
  Ausnahme für Broadcast-intercom, sony-camera-bridge und pi-media-station ist
  damit hinfällig — und sie stehenzulassen wäre schlimmer als nutzlos: sie
  sagte „CI grün ist dort nicht erfüllbar", was jemanden dazu brächte, eine
  vorhandene Prüfung zu überspringen. Nachgesehen: alle drei Workflows lösen
  auf `pull_request` aus (`Broadcast-intercom#6`, `sony-camera-bridge#11`,
  `pi-media-station#3`).
- Es gibt damit **keinen** Fall mehr, in dem „nur mergen, wenn CI grün ist"
  nicht anwendbar wäre. Wer künftig ein Repo ohne Checks anlegt, trägt die
  Ausnahme hier wieder ein — mit Datum und Begründung, nicht stillschweigend.

### Author-Identität
Bot-Commits sind unter `Claude <noreply@anthropic.com>` authored (Harness setzt
das global). Änderbar nur via `git config user.name/email` im Container, nicht
über CLAUDE.md.

## Wo was hingehört (Quick Reference)

| Aufgabe | Hierhin |
|---|---|
| Neue IPC-Funktion | `src/main/ipc/<domain>Ipc.ts` + `src/main/preload.cts` |
| Neuer Service (HTTP, DB, Native) | `src/main/services/` |
| File-I/O-Helper | `src/main/util/` |
| Neuer Renderer-State-Concern | eigener Slice in `src/renderer/store/slices/` |
| Neuer Canvas-Knoten/-Edge | `src/renderer/components/Canvas/` |
| Neue 3D-Visualisierung | `src/renderer/components/Rack/` (Three.js-Grenze) |
| Neuer Domänen-Typ | `src/renderer/types/<thema>.ts` |
| Neue Schema-Migration | `healProjectPositions` in `projectStore.ts` |
| Neue Berechnung (Length, Power, …) | `src/renderer/lib/` |
| Neue UI-Texte | `t('domain.key', 'Deutsche Fallback')` + EN-Entry in `lib/i18n.ts` |
| Neue Property-Section | `src/renderer/components/Properties/sections/` |
| Neuer Settings-Tab | `src/renderer/components/Settings/tabs/` |
