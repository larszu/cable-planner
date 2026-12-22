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

## Signierung und TestFlight: was Lars braucht

Das kostet Geld und ist deshalb Lars' Entscheidung. Empfehlung: TestFlight.
Eine Mitgliedschaft im Apple Developer Program (99 USD im Jahr) deckt **alle**
LZ-Apps ab — die Entscheidung fällt also einmal, nicht je Planer.

1. **Apple Developer Program** — developer.apple.com/programs.
2. **Team-ID** (10 Zeichen, unter Membership). In Xcode unter Signing &
   Capabilities das Team wählen; für die CI kommt sie als Secret
   `APPLE_TEAM_ID` ins Repo.
3. **App-ID** `de.zumpelars.cableplanner` registrieren und in App Store Connect
   die App „LZ Cable Planner" anlegen (Plattform iOS, ein Build für iPhone und
   iPad).
4. **Signierung in der CI.** Am wenigsten Pflege macht ein
   App-Store-Connect-API-Schlüssel (Users and Access → Integrations → Team
   Keys, Rolle „App Manager"): Xcode signiert damit selbst
   (`-allowProvisioningUpdates` mit `-authenticationKeyPath/-ID/-IssuerID`),
   Zertifikate und Profile muss niemand von Hand pflegen. Secrets:
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (Inhalt der .p8-Datei, Base64),
   `APPLE_TEAM_ID`.
5. **Hochladen** mit `xcodebuild archive`, dann `-exportArchive` (Methode App
   Store Connect, Ziel Upload). Danach in TestFlight die Tester einladen.

Der Upload-Workflow ist nicht gebaut, weil es ohne Konto und Secrets nichts zu
prüfen gibt. Die Schritte 4 und 5 sind deshalb ungeprüft. Mit den Secrets lässt
sich der Workflow nach dem Muster von `release.yml` ergänzen, ausgelöst durch
einen `ios-v*`-Tag.

Vor dem App Store zusätzlich nötig: Datenschutzangaben (Kamera, lokales Netz;
es werden keine Daten erhoben), Bildschirmfotos echter Geräte und eine
Support-URL.
