# Geschützte Cable-Planner-Ausgabe: lokaler Kandidat, keine Verkaufsfreigabe

Stand: 2026-12-23. Vertrag für geschützte Pakete: larszu/lz-lizenz#23.
Bestehende öffentliche Releases, die Web-App und der Standard im Katalog bleiben unverändert.

## Was bereits prüfbar ist

- Standard-Bau bleibt `public` (alle bisher frei verfügbaren Funktionen bleiben frei).
- Ein lokaler Renderer-Testbau mit `LZ_DISTRIBUTION_CHANNEL=protected` braucht ein explizites gültiges `LZ_RELEASE_DATUM` und schaltet die vorhandenen Pro-Schranken ein. Die gebaute Ausgabe nimmt keine Umgebungsschalter zur Laufzeit an.
- Keine vom Aufrufer gelieferte Schlüssel-Tabelle oder ungeprüfter Vendor-Testzustand kann die geschützte Renderer-Schranke freischalten. Nur das eigene Prüfergebnis der bestehenden Ed25519-Prüfung mit dem eingebauten öffentlichen Produktivschlüssel zählt. Keine privaten Schlüssel in der App.
- Eine gültige Lizenz bleibt für ihr gedecktes Release Pro, auch wenn der Update-Zeitraum später abläuft. Neuere Releases brauchen die entsprechende Verlängerung. Vorhandene Projekte bleiben weiterhin öffnen-/bearbeit-/exportierbar; die erste neue Free-Anlage in einer geschützten Ausgabe wird nicht durch ältere unbeschränkt erstellte Projekte verbraucht.
- Der geschützte Renderer stößt keine GitHub-Updateprüfung oder Installation an. Es gibt noch keinen geschützten Updatepfad.
- CI lehnt den lokalen geschützten/Preview-Bau ab. Der Desktop-Paketierer prüft außerdem den beim Renderer-Bau erzeugten Marker und lehnt geschützte, Preview- oder unmarkierte Ausgaben ab. Keine Möglichkeit, versehentlich diese Testausgabe als normalen Installer zu paketieren.

Lokal (nur Renderer, kein Installer, kein Publish):

```sh
LZ_DISTRIBUTION_CHANNEL=protected LZ_RELEASE_DATUM=2026-12-23 npm run build:renderer
```

Danach für normale öffentliche Pakete wieder ohne diese Variablen bauen.

## Zwingende Freigaben vor Verkauf

1. #23: privater, autorisierter Release-Builder und unveränderliche Paketablage einschließlich Restore; kein GitHub-Fallback. Release-Datum und Artefakt-Hash müssen zur signierten Manifest-/Registry-Wahrheit gehören. Eine lokale Datumsvorgabe ist nur Testmaterial.
2. Native Desktop-Schranke mit unabhängiger Signaturprüfung im Main-Prozess für die Pro-IPC-Wege (u.a. ATEM/Videohub, Rentman, Gerätesteuerung, MCP sowie Pro-Uploads). Renderer/UI und überschriebene LocalStorage-Daten allein sind keine Vertrauensgrenze. Die freie Projektanlage muss im Desktop-Produkt robust gezählt werden, ohne bestehende Projekte zu sperren.
3. PDF-Freigabe #1540: definierter Wasserzeichenumfang und Durchsetzung in allen betreffenden Ausgaben. Der Katalog führt PDF als Pro, seine UI-Abfrage ist noch nicht überall umgesetzt.
4. Signierter geschützter Update-Pfad, eindeutige Release-/Download-Zuordnung, Wiederabruf der zuletzt gedeckten Version und Recovery-Szenarien; keine stillen Installationen.
5. Positiver End-to-End-Nachweis mit einer echten autorisierten Testlizenz aus der produktiven Schlüsselkette, sichere Test-Zahlung/Registry-Integration, echte Paketprüfung auf macOS/Windows/Linux. Die lokalen Tests nutzen ausschließlich einen flüchtigen Wegwerf-Schlüssel; dieser ist in der geschützten Ausgabe nicht vertrauenswürdig.

Der lokale Kandidat macht die normale App-Logik beschränkt, ist aber keine DRM-Garantie gegen Änderungen an einem vom Benutzer kontrollierten lokalen Programm. Er bleibt absichtlich nicht paketierbar. Der Ausgabe-Hold wird erst im gemeinsam geprüften privaten Release-Prozess ersetzt.
