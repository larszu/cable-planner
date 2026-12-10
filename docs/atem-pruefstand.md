<!--
  lizenzaussage: fremd

  Diese Seite nennt die Lizenz eines FREMDEN Projekts (Swift-Atem, MIT). Das
  LICENSE dieses Repos sagt "proprietär", und der Waechter in
  `tests/lizenzaussage.test.ts` faengt genau die Verwechslung ab, dass ein
  Dokument den Eindruck erweckt, DIESER Code stuende unter einer
  Open-Source-Lizenz. Hier ist die Angabe die Auskunft, die der Leser braucht:
  ob er den Emulator ueberhaupt benutzen darf.
-->

# Der Prüfstand: den Mischer schalten, ohne die Anlage anzufassen

Wer prüfen will, ob ein geschalteter Weg wirklich dort ankommt, wo der Plan ihn
erwartet, braucht einen Mischer, der auf Befehle reagiert. Auf einer laufenden
Anlage ist das eine schlechte Idee, und ein zweiter ATEM steht selten herum.

Diese Seite beschreibt den dritten Weg: einen **Emulator**, der das
ATEM-Protokoll spricht. Er lässt sich sowohl von *ATEM Software Control*
bedienen als auch vom Cable-Planner ansteuern — und beide sehen dasselbe Gerät.

> **Der Satz, auf den es ankommt:** ein Emulator quittiert wie ein Mischer,
> aber hinter dem geschalteten Ausgang liegt **kein Signal**. Eine gelungene
> Probe zeigt, dass der Befehl richtig gebaut ist und ankommt. Sie zeigt
> nichts darüber, ob an der Anlage ein Bild erscheint. Deshalb trägt der Plan
> das Ziel als eigene Angabe und schreibt es in jeden Beleg (S-5).

---

## 0 · Der eingebaute Emulator (seit #1240, Stufe 5)

Die Desktop-App bringt einen eigenen Emulator mit. In der Innenansicht eines
ATEM bzw. Videohub schaltet **Als Gerät im Netz anbieten** ihn ein:

| Gerät | Port | Was er kann |
|---|---|---|
| ATEM | UDP 9910 | Programm, Vorschau, Cut, Auto und T-Bar als zeitlicher Übergang (`TrPs` je Frame, Dauer `TMxP` aus dem Plan, Art `TrSS` Mix/Dip/Wipe), Videomodus (`VidM`, aus dem Videoformat des Projekts), vollständiger Grundzustand (siehe unten), Aux, Keyer an/aus, DSK an/aus und Quellen, SuperSource-Boxen, Eingangsnamen, Tally (`TlSr`, durch SuperSource und M/E hindurch; während eines Übergangs auch die Vorschau) |
| Videohub | TCP 9990 | Vorspiel (Protokoll 2.8), Routing, Ein- und Ausgangsnamen, Sperren (`O`/`L`/`U`/`F`, Besitz je IP-Adresse wie in der Blackmagic-Doku), `PING:`; ein vom Plan gesperrter Ausgang lässt sich nicht schalten; Kandidatenlisten und Ziel-folgt-Ziel des Plans gelten auch hier |

- **Adresse.** Vorgabe ist `127.0.0.1`. Erst *Auch von anderen Rechnern
  erreichbar* bindet an alle Schnittstellen. Die Adresse steht sichtbar unter
  dem Schalter.
- **Keine Verwechslung.** Der Modellname im Pult beginnt immer mit
  „Emulator“ (`_pin` beim ATEM, `Friendly name` beim Videohub).
- **Abgleich.** Planänderungen gehen sofort an alle Pulte. Was ein Pult
  schaltet, landet im Plan. Quellen, für die der Plan keinen Baustein hat,
  bleiben nur im Emulator.
- **Geprüft** ist der ATEM-Teil gegen `atem-connection` (dieselbe Bibliothek
  wie Companion) und gegen den eigenen Treiber mit Ziel *Prüfstand*
  (`tests/emulatorServer.test.ts`), die Grenzen in
  `tests/atemEmulatorGrenzen.test.ts`. Ohne die Desktop-App startet ihn
  `node scripts/switching/atem-emulator.mjs` (nach `npm run build:main`).
- **Grundzustand wie ein echter Mischer (#1348).** Nach der Begrüßung
  schickt der Emulator jeden der 120 Befehle, die ein ATEM 2 M/E
  Constellation HD mit Software 9.6.2 schickt (Mitschnitt aus den Tests von
  `atem-connection`, MIT), in derselben Reihenfolge und Länge: Multiviewer
  (`MvVM`, `MvIn`, `VuMC`, `SaMw` …), Keyer-Einstellungen, Media Pool,
  Makros, HyperDecks, Fairlight-Audio samt Routing, Talkback, Tally je
  Eingang. Anzahl und Nummern folgen der Ausstattung im Plan, alle übrigen
  Werte sind die des Vorbilds; Name, Kennung und Adresse des fremden Geräts
  übernimmt er nicht. `_pin` meldet das Modell nach dem Produktnamen.
  - Vergleich ohne die App: `npm run build:main`, dann
    `node scripts/switching/atem-grundzustand-vergleich.mjs [mitschnitt.data]`
    listet die Differenz (Stand: keine). Den Regressionstest hält
    `tests/atemGrundzustand.test.ts`.
  - Vorlagen neu erzeugen: `node scripts/switching/atem-grundzustand-vorlage.mjs
    <constellation-2me-hd-v9.6.2.data>` (die Datei liegt im Repo von
    atem-connection unter `src/__tests__/connection/`).
  - Fest wie am Vorbild, weil der Plan sie nicht kennt: 10 HyperDecks, zwei
    Talkback-Kanäle, Mikrofon- und TRS-Eingang im Fairlight-Mischer,
    16 Fenster je Multiviewer, mindestens ein Multiviewer.
- **ATEM Software Control: noch nicht an der App geprüft.** Stand
  01.12.2026, ATEM Software Control **10.2** auf macOS:
  - Mit Protokoll 2.30 (bis #1348) meldete die App, sie brauche eine neuere
    Version, und hing in einer Verbindungsschleife (rund 85 GB Speicher).
    Der Emulator meldet seither 2.32 wie der Mitschnitt, den die App annahm.
  - Mit dem alten, kleinen Befehlssatz meldete sie „Failed to synchronize
    with switcher“. Der Grundzustand oben schließt diese Lücke nach dem
    Mitschnitt; ob die App ihn annimmt, ist nur an ihr selbst zu sehen.
  - Seit #1348 begrenzt: nur eine Begrüßung mit Inhalt `0x01` eröffnet eine
    Sitzung, höchstens 8 Pulte, höchstens 5 neue Sitzungen je Adresse in
    10 s, wer 5 s nicht quittiert, fliegt raus. Eine ablehnende App kann
    keine Schleife mehr auslösen.
  - Prüfen nur mit ausdrücklichem Auftrag: die App läuft auf dem Arbeitsplatz.
- **Grundlage:** die Befehlsklassen von `atem-connection` (gespiegelt) und
  der Paketrahmen nach pyAtemSim bzw. Swift-Atem. Der Videohub folgt der
  öffentlichen Blackmagic-Doku. Code: `src/main/services/emulator/`.

Swift-Atem (unten) bleibt der Weg, wenn der Mischer unabhängig vom Plan laufen
soll oder der Media-Pool-Transfer gebraucht wird.

---

## 1 · Was es gibt — nachgesehen, nicht erinnert

Geprüft am 2026-09-08, jeweils an der Quelle:

| Was | Wo | Befund |
|---|---|---|
| **Swift-Atem** | `github.com/Dev1an/Swift-Atem` | Implementiert **beide Seiten** des Protokolls — Steuerpult *und* Mischer. MIT-Lizenz (`LICENSE.txt`, Copyright 2018 Damiaan Dufaux). Swift 5.1 auf Apple NIO, getestet unter macOS und Raspbian. |
| **Der lauffähige Emulator** | `Sources/Simulator/main.swift`, SPM-Target `Simulator` | `swift run Simulator` startet ihn. |
| **Vorgänger in JavaScript** | `github.com/Dev1an/Atem` | Nur die **Steuerpult**-Seite; die README verweist selbst auf Swift-Atem als Nachfolger. Als Prüfstand also nicht geeignet. |
| **npm** | `registry.npmjs.org` | Kein Emulator-Paket. Gesucht nach `atem` + `emulator`/`simulator`/`mock`/`fake`/`proxy`; was es gibt, sind Steuer-Bibliotheken (`atem-connection` und Abkömmlinge). |

**Was der Emulator beantwortet** (aus `Sources/Simulator/main.swift` gelesen,
nicht aus dem Gedächtnis): `ChangeProgramBus`, `ChangePreviewBus`,
`ChangeTransitionPosition`, `ChangeAuxiliaryOutput`, `GetTimecode` sowie den
Datei-Transfer für Media-Pool-Bilder. Jede Änderung wird an **alle**
verbundenen Steuerpulte zurückgemeldet — genau deshalb sehen Software Control
und der Cable-Planner denselben Zustand.

**Was er nicht beantwortet:** alles andere. Ein Schnitt (`cut`) wird vom
Simulator-Beispiel nicht quittiert; Keyer, Übergangs-Arten, Audio und
Multiviewer-Aufteilung ebenfalls nicht. Ob *ATEM Software Control* sich mit
dieser Protokoll-Fassung verbindet, hängt an ihrer Version und ist hier nicht
geprüft — es steht in der Swift-Atem-README als Absicht des Projekts, nicht als
Zusage.

---

## 2 · Ihn starten

```bash
git clone https://github.com/Dev1an/Swift-Atem
cd Swift-Atem
swift run Simulator          # braucht eine Swift-Toolchain (macOS oder Linux)
```

Der Emulator hört auf dem ATEM-Port (UDP 9910) der Maschine, auf der er läuft.
Läuft er auf demselben Rechner wie der Cable-Planner, ist seine Adresse
`127.0.0.1`.

---

## 3 · Den Plan darauf richten

In den Geräte-Eigenschaften unter **Steuerung**:

1. **Steuer-Protokoll** auf `Blackmagic ATEM`.
2. **Ziel** auf `Prüfstand (Emulator)`.
3. **IP-Adresse** auf die des Emulators.
4. Die **Nummern am Gerät** je Anschluss eintragen (Quellen-Nummer für
   Eingänge, Bus-Nummer für Aux, Mix-Effect für Programm/Vorschau). Sie stehen
   nicht in der Position in der Liste — auch beim Emulator nicht.

Danach schaltet „Weg schalten" wie sonst auch. Der Bestätigungs-Dialog zeigt
statt der roten Eingriffs-Warnung den Prüfstand-Hinweis, und der Beleg in
`project.hubSwitches` trägt `target: "simulator"`.

### Warum das Ziel eine eigene Angabe ist und nicht aus der Adresse folgt

Ein Emulator hört auf einer IP wie jedes andere Gerät. `127.0.0.1` mag heute
der Prüfstand sein — ein echter Mischer kann über einen Tunnel genauso dort
liegen, und ein Prüfstand kann mitten im Produktionsnetz stehen. Aus der
Adresse zu schliessen, was am anderen Ende hängt, wäre derselbe Fehler wie der
Namensabgleich, den ADR-002 verbietet. Also wird es erklärt.

### Warum es im Beleg steht

`project.hubSwitches` beantwortet die Frage „wer hat den Ausgang
umgeschaltet?" — gestellt nach einer Sendung, in der etwas Falsches im Bild
war, von jemandem, der nicht dabei war. Ohne das Ziel sieht eine Probe am
Emulator dort aus wie ein Eingriff an der laufenden Anlage: gleiche Uhrzeit,
gleicher Gerätename, gleiche Nummern, gleiches „angenommen". Wer den liest,
sucht die Ursache an einer Stelle, an der nie jemand war.

Auf dem Eingriffs-Protokoll steht deshalb eine eigene Spalte: **Anlage** oder
**Prüfstand**. Ein fehlender Wert heisst „Anlage" — so waren alle Einträge, die
geschrieben wurden, bevor es einen Prüfstand gab.

---

## 4 · Die Grenze der Probe

| Der Prüfstand zeigt | Der Prüfstand zeigt **nicht** |
|---|---|
| Der Befehl wird gebaut und angenommen | Ob am Gerät ein Bild erscheint |
| Die Nummern stimmen mit dem überein, was das Protokoll erwartet | Ob die Nummern zu **diesem** Mischermodell passen |
| Der Weg durch den Plan trifft die richtigen Anschlüsse | Ob die Verkabelung so gesteckt ist wie geplant |

Das ist keine Einschränkung des Emulators, sondern der Unterschied zwischen
einer Befehls-Probe und einer Anlagen-Prüfung. Für das Zweite gibt es den
Prüfbild-Rundgang (`docs/` → Prüfbild, B-42): jemand steht vor dem Monitor und
meldet, was wirklich darauf steht.

---

## 5 · Der andere Weg: Companion

Wer keine Swift-Toolchain will, kann denselben Zweck über **Bitfocus Companion**
erreichen (S-4): Companion spricht das Protokoll, der Plan sagt nur, *was*
geschaltet wird. Ein Prüfstand ist das nicht — dahinter hängt entweder ein
echtes Gerät oder gar keines —, aber für „geht der Befehl richtig raus?" ist es
der kürzere Weg. Auch dort gilt das Ziel-Feld: steht hinter Companion ein
Emulator, gehört `Prüfstand` in die Angabe.
