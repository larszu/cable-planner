## Erste Schritte

### Installation

Das Installationsprogramm liegt im
[neuesten Release](https://github.com/larszu/cable-planner/releases/latest):

- **macOS**: `.dmg` für Apple Silicon und Intel
- **Windows**: `.exe` als Installationsprogramm oder als portable Ausgabe
- **Linux**: `.AppImage` oder `.deb`, jeweils für x64 und arm64

Die App läuft vollständig offline. Internet braucht nur die Gerätebibliothek,
die Cloud-Kopie und die Live-Sitzung über Netzgrenzen hinweg.

Ohne Installation läuft die Web-Ausgabe unter
**https://larszu.github.io/cable-planner/** (was sie nicht kann: Kapitel 21).

### Systemanforderungen

| | |
|---|---|
| macOS | 12 Monterey oder neuer, Apple Silicon und Intel (eine Universal-App) |
| Windows | 10 oder neuer, 64 Bit (x64) |
| Linux | x64 oder arm64. Gebaut auf Ubuntu 22.04; laut Electron laufen die Programmdateien ab Ubuntu 18.04, Debian 10 und Fedora 32. Das `.deb` braucht `libsecret-1-0`. |
| Prozessor, Arbeitsspeicher, Grafik | keine festgelegte Mindestausstattung, nicht geprüft. Unter Windows schaltet die App die Grafikbeschleunigung ab und zeichnet in Software. Die 3D-Ansichten nutzen WebGL. |
| Zusatzhardware | keine. Mischer, Kreuzschienen, Kameras und Intercom erreicht die App über das Netzwerk, nur zum Steuern. |
| Web-Ausgabe | ein aktueller Browser; welche Browser und Versionen, ist nicht geprüft |

Die Mindestversionen von macOS und Windows folgen aus der eingebauten Electron-Version (42).

### Lizenz und Edition

Die veröffentlichten Builds sind kostenlos nutzbar, auch für gewerbliche Arbeit. Es gibt in der App keine Free- und Pro-Edition und keine Lizenzdatei. Kostenpflichtig ist nur das Pro-Paket „Cloud“ der Gerätebibliothek (Kapitel Export, Abschnitt „Cloud & Lese-Link“). Die Lizenzbedingungen stehen in `LICENSE`; das Windows-Installationsprogramm zeigt eine Lizenzseite mit einem als Entwurf gekennzeichneten Text. Die Lizenzen der mitgelieferten Fremdpakete stehen in `THIRD_PARTY_NOTICES.md` im Programmordner (`resources/`, auf dem Mac `LZ Cable Planner.app/Contents/Resources/`).

### Wenn die App abstürzt

Stürzt die Programmoberfläche ab, fragt ein Fenster *Die Programmoberfläche wurde unerwartet beendet.* mit *Neu laden* und *Beenden*. *Neu laden* holt den zuletzt automatisch gesicherten Stand des Plans zurück. Fängt die Oberfläche einen Fehler selbst ab, zeigt sie eine Fehlerseite mit Wiederherstellung. Beide schreiben nach `renderer-error.log` im Benutzerordner der App.

### Erstes Projekt

- **Datei → Neues Projekt** beginnt einen leeren Plan. **Öffnen…**,
  **Speichern** und **Speichern unter…** wie gewohnt; die Liste der letzten
  Projekte füllt sich selbst.
- Ein Projekt ist eine einzelne JSON-Datei (`.cableplan`). Sie lässt sich mit
  git versionieren und wie Text vergleichen.
- Während der Arbeit schreibt die App alle paar hundert Millisekunden eine
  Sicherungskopie. Wird das Projekt größer als dieser Speicher (etwa 5 MB),
  zeigt die Statusleiste **„Keine Sicherungskopie"** mit der Projektgröße —
  dann in eine Datei speichern. Der Plan selbst ist davon nicht betroffen.
- Rückgängig und Wiederholen reichen 100 Schritte zurück.

![Der Canvas](../../screenshots/hero.png)
