# Dokumentation — Übersicht

Diese Seite ist das Inhaltsverzeichnis für `docs/`. Sie existiert, weil bis zum
2026-09-04 **zwölf von dreizehn** Dokumenten in diesem Ordner von keiner
Einstiegsseite aus verlinkt waren — auch nicht
[`self-hosted-relay.md`](self-hosted-relay.md), also ausgerechnet die Seite, die
jemand sucht, wenn die Zusammenarbeit über Mobilfunk nicht zustande kommt. Ein
Dokument, das nur findet, wer den Ordner durchblättert, ist praktisch nicht
vorhanden. `tests/dokuErreichbar.test.ts` hält das jetzt fest: jedes Dokument
unter `docs/` muss von einer Einstiegsseite aus über Links erreichbar sein.

## Benutzerhandbuch

- [`manual/handbuch.de.md`](manual/handbuch.de.md) · [`manual/manual.en.md`](manual/manual.en.md)
  — Bedienung für Anwender, als PDF daneben (`npm run manual:pdf`).
  Quelle sind die [Kapitel](manual/kapitel/README.md); die Bilder nimmt
  `scripts/handbuch/aufnehmen.mjs` aus der laufenden App auf.

## Betrieb & Einrichtung

- [`ios.md`](ios.md) — die iPhone- und iPad-App (Capacitor, `ios/`): was auf dem
  Telefon geht und was nicht, wohin die Exporte gehen, wie man sie baut, und wie die
  App signiert nach TestFlight kommt.

- [`self-hosted-relay.md`](self-hosted-relay.md) — eigener Signaling-Relay und
  eigener TURN-Server für die Live-Zusammenarbeit über Mobilfunk oder zwischen
  zwei Netzen. Enthält die coturn-Einrichtung und das Eingabeformat der
  STUN-/TURN-Zeilen im Collab-Panel.

## Pro / Cloud — die Kette, bevor etwas gemietet wird

- [`cloud/nachfragetest.md`](cloud/nachfragetest.md) — die Schwelle des
  Nachfragetests (#866), aufgeschrieben **bevor** gemessen wurde: 20 zahlende
  Vorbestellungen in drei Monaten, und was bei Nichterreichen passiert. Dazu
  die zweite Kennzahl (Download-Zahlen, `npm run downloads:zaehlen`).
- [`cloud/recht-und-betrieb.md`](cloud/recht-und-betrieb.md) — Merkliste für
  das Gespräch mit Steuerberater und Anwalt (#867). Kein Rechtsrat: die
  Fragen sortiert, und die Teile ausgefüllt, die sich aus dem Code ergeben —
  vor allem, **welche Daten welcher Dienst berührt**.

## Gerätekatalog

- [`katalog-luecken.md`](katalog-luecken.md) — wo der Katalog dünn ist und
  warum dort noch keine Einträge stehen (#878). Die Zahlen rechnet
  `lib/katalogLuecken.ts`, dieses Papier begründet sie und nennt die
  Arbeitsliste.
- [`katalog-arbeitsliste.md`](katalog-arbeitsliste.md) — die Rechercheschlange:
  3932 Gerätenamen, die uns fehlen, je Hersteller. **Die Namen kommen aus der
  EasySchematic-Datenbank, die Daten aus den Herstellerblättern** — samt der
  Messung, welche Hersteller-Domänen direkt erreichbar sind.
- [`vergleich-easyschematic-nmos-2110.md`](vergleich-easyschematic-nmos-2110.md) —
  Exporte und Signaltypen gegen EasySchematic, ST 2110 (-10 bis -40, 2022-7, PTP)
  und NMOS gegen das, was der Planner kennt (#1200). Tabelle je Thema mit Lücke.
- [`katalog-luecken-easyschematic.md`](katalog-luecken-easyschematic.md) —
  dieselbe Frage von außen: was führt EasySchematic (4053 Einträge,
  AGPL-3.0), das uns fehlt. **Eine Lückenliste, keine Übernahme** — die
  Werte kommen aus dem Herstellerdatenblatt, weil kopierte Datendateien
  cable-planner als Ganzes unter AGPL-3.0 zwängen.
- [`geraetedaten-speicher.md`](geraetedaten-speicher.md) — JSON oder SQLite:
  wo die Geräte der Suite heute liegen, ab welcher Größe eine Datenbank lohnt,
  wie die gemeinsame Bibliothek ohne Server weiterarbeitet, und was noch der
  Eigentümer entscheidet (Katalog im Installer, externe Kopie, inventory-planner
  auf SQLite).

## Für Entwicklung

- [`architecture.md`](architecture.md) — Drei-Prozess-Modell, IPC-Domänen,
  Store-Aufbau, Build/Release und die nicht-verhandelbaren Invarianten.
  **Pflicht-Lektüre vor strukturellen Änderungen.**
- [`app-structure.html`](app-structure.html) — interaktive Modulübersicht
  (im Browser öffnen).
- [`comparison.html`](comparison.html) — Strukturvergleich mit kommerziellen und
  frei verfügbaren Alternativen.
- [`monorepo-plan.md`](monorepo-plan.md) — die Begründung hinter
  `av-planner-suite`; der Monorepo ist inzwischen umgesetzt.

## Domänen-Konzepte

- [Ist/Soll und Umbauliste](konzept-ist-soll-umbau.md) — Bestandsplan und Zielzustand vergleichen und die Arbeiten für den Umbau ableiten.
- [`konzepte/geschuetzte-ausgabe.md`](konzepte/geschuetzte-ausgabe.md) — isolierter Lizenz- und Auslieferungskandidat; keine Verkaufsfreigabe.

- [`konzept-mischer-kreuzschienen-simulation.md`](konzept-mischer-kreuzschienen-simulation.md)
  — ein Funktionsmodell für alle Mischer und Kreuzschienen (Ebenen, Breakaway,
  M/E, Keyer, SuperSource, Mediaplayer), Innenansicht am Gerät, Simulation mit
  Ergebnisbild, Setup-Dateien zum Aufspielen, Emulator-Server und NMOS IS-04/05/08/12.
- [`konzept-gebaeudeplanung.md`](konzept-gebaeudeplanung.md) — was aus BIM
- [`konzepte/raumkonzept-statik-repos.md`](konzepte/raumkonzept-statik-repos.md) — Raumkonzept zum Epic #1404: ein Raummodell, Träger/Verbindung/Last, Traversenstatik, BIM, Repo-Entscheidungen (verbindlich)
- [`konzepte/raummodell-entscheidungen.md`](konzepte/raummodell-entscheidungen.md) — Raummodell Welle 0 (#1405): Rollenmodell, Meter-Wahrheit, eine Szene, Entscheidungen vom 01.12., Lizenzwächter
- [`konzepte/raumkonzept-v1.md`](konzepte/raumkonzept-v1.md) — erste Fassung ohne Statik (überholt)
  (IFC, PDF-Pläne, BCF, AR) für AV-Planung zählt und in welcher Reihenfolge:
  Plan je Etage im 3D, IFC-Etagen und -Räume, Mängel am Ort.

Diese Dokumente begründen, warum ein Bereich so gebaut ist, wie er gebaut ist.
Der Status steht jeweils im Kopf des Dokuments — mehrere sind vollständig
umgesetzt und stehen hier als Begründung, nicht als Vorhaben.

- [`device-identity-concept.md`](device-identity-concept.md) — stabile
  Gerätetyp-Identität (Datenblatt-GUID) statt Namens-Heuristik.
- [`inventory-rental-readiness.md`](inventory-rental-readiness.md) — Lager- und
  Inventarverwaltung für Festinstallation und Vermietung.
- [`festinstallation-readiness.md`](festinstallation-readiness.md) — was fehlt,
  damit der Planer dauerhafte Festinstallationen dokumentiert statt nur
  Show-Verkabelung.
- [`drum-micing-and-field-builder-concept.md`](drum-micing-and-field-builder-concept.md)
  — Drum-Mikrofonierung und der Feld-Builder der Audio-Domäne.
- [`modular-ui-concept.md`](modular-ui-concept.md) — wie die Oberfläche mitwächst,
  ohne zur eierlegenden Wollmilchsau zu werden.

## Bestandsaufnahmen

Momentaufnahmen mit Datum. Sie werden nicht fortgeschrieben — wer sie liest,
liest den Stand des genannten Tages.

- [`ui-audit.md`](ui-audit.md) — UI/UX-Bestandsaufnahme und Härtungs-Tracker.
- [`ux-audit.md`](ux-audit.md) — Renderer-weite UX-Durchsicht (2026-05-29).
- [`issue-verification-2026-06.md`](issue-verification-2026-06.md) — 320
  geschlossene Issues gegen den Quellcode nachgeprüft (2026-06-22).

## Material

- [`screenshots/README.md`](screenshots/README.md) — Benennung und Aufnahme der
  README-Bilder.
- [`suite-mockup/README.md`](suite-mockup/README.md) — frühe Design-Studie einer
  gemeinsamen App-Shell.
