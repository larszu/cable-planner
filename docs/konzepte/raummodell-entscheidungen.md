# Raummodell: festgeschriebene Entscheidungen (Welle 0, #1405)

Gehört zum Epic #1404. Ausführlich begründet in [raumkonzept-statik-repos.md](raumkonzept-statik-repos.md); hier stehen nur die Beschlüsse, auf die Code und Tests sich berufen.

## Rollenmodell

- Jedes Raumobjekt hat eine UUID (MVR-tauglich), eine Lage in Metern, Maße, ein Eigengewicht mit Herkunft und höchstens eine Beziehung `traegerId` plus Versatz.
- Die Rolle (Träger, Verbindung, Last) folgt aus der Beziehung, nicht aus einem Feld.
- Höhen sind immer relativ zum Träger. Position, Unit Number, Z-Höhe und Kettenlänge sind abgeleitet und werden nie eingegeben.
- Ein unbekanntes Gewicht ist nie 0 kg.

## Meter-Wahrheit je Raum

- Der Signal-Canvas bleibt logisch. Ein Gerät ohne Platz behält die Ableitung aus dem Canvas (`lib/gebaeudeSzene.ts`).
- Die Raumlage heißt `{xM, yM, breiteM, tiefeM}` wie im facility-Modell (#1374).

## Eine Szenenrechnung, eine 3D-Komponente

- Eine reine Rechnung `raumSzene` (ohne three.js) nach dem Muster `gebaeudeSzene.ts`. Sichten rechnen nie selbst Gebäude-, Iso- oder 3D-Geometrie.
- Zoomstufen Haus, Etage, Raum, Träger in derselben Komponente. #1373 (Arbeitsplätze), die Hausansicht aus #1374 und lz-facility-planner#25 sind diese Komponente.
- three.js nur hinter der Lazy-Grenze.

## Entscheidungen vom 01.12.2026

1. Stufe 3 ohne externen Prüfer; automatische Gegenprobe gegen PyNite in den Tests. Ergebnisse sind immer „Richtwert, keine Freigabe“, das Protokoll nennt die Gegenprobe. Die Worte „geprüft“ und „nachgewiesen“ kommen nicht vor.
2. Erste Querschnitte: gängige Verleih-Typen (Prolyte H30V/X30D, Global Truss F33/F34, Eurotruss FD34), selbst aus Herstellertabellen erfasst, mit Quellenlink.
3. PyNite ist interne Gegenprobe und Export (Skript oder Datei zum Nachrechnen).
4. Gelb-Schwelle 80 % und Dynamikfaktor 1,2 sind je Projekt einstellbar (Voreinstellung 80 % und 1,2); eine Abweichung steht im Protokoll.
5. Kein BIMcollab-Server-Abgleich; die BCF-Datei (bcfzip 3.0) genügt.

## Paketquelle und Lizenzen

Neue Bausteine kommen aus npm (nicht aus Git-URLs oder kopierten Quellen). Meiden: GPL, AGPL, nichtkommerzielle und source-available Lizenzen (u. a. LibreDWG, xeokit, BIMserver, stabileo, frame3dd, awatif, football-stadium). LGPL-Binärteile, die nur optional für Entwicklungswerkzeuge nachgeladen werden (sharp-libvips), sind ausgenommen. Der Wächter `tests/lizenzwaechter.test.ts` prüft `package-lock.json`.
