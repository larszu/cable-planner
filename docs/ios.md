# iPhone- und iPad-App

Die App ist dieselbe Web-App wie im Browser und in der Desktop-App, mit
[Capacitor](https://capacitorjs.com) (MIT) in `ios/` verpackt. Es gibt keinen
zweiten Code und keinen zweiten Funktionsumfang: Was der Browser-Bau kann, kann
die App — abzüglich dessen, was WKWebView nicht anbietet.

**Stand:** baut in der CI und startet im iOS-Simulator (iPhone und iPad,
Bildschirmfotos als Artefakt des Workflows `iOS`). **Auf echter Hardware ist
nichts geprüft:** Kamera, ATEM und Videohub im Hallennetz, die Zusammenarbeit
über WebRTC, die Leistung des Plans mit vielen Knoten und Stage Manager.

## Was die App kann

| | iPhone | iPad | Weg |
|---|---|---|---|
| Plan zeichnen, Geräte, Ports, Kabel, Längen | ja | ja | wie im Browser |
| Listen: Patch, Kabel-BOM, Crew, Rigging, Etiketten, Regieblatt | ja | ja | wie im Browser |
| Rack in 3D, Raum- und Gebäudeansicht | ja | ja | WebGL2 in WKWebView; der iOS-Lauf fällt durch, wenn die WebView kein WebGL2 hat |
| Projekt, Grundriss, IFC, Gerätebibliothek öffnen | ja | ja | Dateiauswahl des Systems, auch iCloud Drive |
| QR-Etiketten scannen | ja | ja | `getUserMedia`, das Bild bleibt auf dem Gerät |
| Export (Plan-PDF, PNG, Rack-STL, CSV, Etiketten, Viewer-Datei, Inventar) | ja | ja | nach `Documents/`, dann das Teilen-Blatt — siehe unten |
| Gerätebibliothek (devices.zumpelars.de), Cloud-Abgleich | ja | ja | HTTPS wie gewohnt |
| ATEM, Videohub, GreenGo, NMOS, Kamerasteuerung | nein | nein | rohe TCP-/UDP-Sockets; das ist Electrons Seite |
| Mobile-Freigabe als Server, Signaling-Relay | nein | nein | dieselbe Grenze — die App ist der Gast, nicht der Wirt |
| Zurück in die geöffnete Datei speichern | nein | nein | WKWebView hat keine File System Access API; jedes Sichern ist ein neuer Export |

Bedienung: Das Fenster ist die Anwendung — der Plan scrollt, die Seite nicht.
Kneifen vergrößert den Plan, nicht die Seite (`touch-action: none` auf dem
React-Flow-Bereich, dazu `user-scalable=no`; beide Hälften misst
`npm run mobil:check` im Browser). Auf 390 px scrollt die Kopfleiste waagerecht,
statt mitten im Wort abgeschnitten zu werden. Split View, Slide Over und Stage
Manager gehen auf dem iPad (`UIRequiresFullScreen` ist false).

## Wohin die Exporte gehen

In einer iOS-App gibt es keinen Download-Ordner. Jeder Export wird in den
Ordner `Documents/` der App geschrieben, und darüber öffnet sich das
iOS-Teilen-Blatt: von dort geht die Datei nach „Dateien", in eine Mail, per
AirDrop oder in jede App, die den Typ annimmt. `Documents/` ist über
`UIFileSharingEnabled` auch in der Dateien-App sichtbar („Auf meinem iPhone →
LZ Cable Planner"), ein weggewischtes Blatt verliert also nichts.

Das steht an einer Stelle: `downloadBlob` in
`src/renderer/lib/downloadBlob.ts`. Browser und Desktop-App behalten den
gewohnten Download.

## Bauen

Voraussetzung: Mac mit Xcode 26 oder neuer (Capacitor 8).

```bash
npm ci
npm run ios:sync      # build:renderer + cap sync ios
npm run ios:open      # öffnet ios/App/App.xcodeproj in Xcode
```

In Xcode Ziel „App", einen Simulator oder ein angeschlossenes Gerät, dann Run.
Für ein eigenes Gerät unter Signing & Capabilities das Team wählen. Mit einem
kostenlosen Apple-Konto geht das nur für eigene Geräte, und die App läuft dann
nur einige Tage.

App-Symbol und Startbild entstehen aus `public/favicon.svg`:
`npm run ios:bilder` (braucht `rsvg-convert`, `brew install librsvg`). Nötig nur,
wenn sich das Zeichen oder die Markenfarbe ändert; die Bilder liegen im Repo.
Das Zeichen selbst kommt aus [larszu/lz-icons](https://github.com/larszu/lz-icons)
und wird hier nur kopiert, nie neu gezeichnet.

CI: `.github/workflows/ios.yml` baut auf `macos-26` ohne Signierung für den
Simulator, startet die App auf einem iPhone und einem iPad und lädt
Bildschirmfotos und die Konsole hoch. In der Konsole muss die Zeile
`[cp-ios] … WebGL2 ja` aus `src/renderer/native/ios.ts` stehen — ein
Bildschirmfoto allein könnte auch das Startbild sein.

## Signierung und TestFlight

Die App ist mit einem Apple-Distribution-Zertifikat signiert und wird als
„LZ Cable Planner“ (`de.zumpelars.cableplanner`, ein Build für iPhone und iPad) über TestFlight verteilt.
Im App Store ist sie nicht.

Ein neuer Build entsteht auf dem Mac, nicht in der CI; in diesem Repo liegen
deshalb keine Secrets dafür. Das Skript liegt im privaten Repo
`larszu/lz-regeln` unter `werkzeuge/ios`: `release.sh cable-planner` baut aus einem
frischen Klon von `main`, nimmt die Version vom letzten `v*`-Tag, prüft
Signatur, Version und Web-Stand im Paket und lädt erst dann hoch. Ein
TestFlight-Build läuft nach 90 Tagen ab.

Vor dem App Store zusätzlich nötig: Datenschutzangaben (Kamera, lokales Netz;
es werden keine Daten erhoben), Bildschirmfotos echter Geräte und eine
Support-URL.
