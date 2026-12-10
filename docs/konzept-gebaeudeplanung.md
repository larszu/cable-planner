# Gebäudeplanung — Konzept (#1352)

Vorbild ist ein iPad-IFC-Viewer (IFC-Modell, PDF-Pläne, beides verknüpft,
BCF-Issues, AR auf der Baustelle) und die Produkte BIMx, Dalux, BIMcollab.
Die sind für Architektur und Bauleitung gemacht. Für AV-Planung zählt ein
kleinerer Ausschnitt: **wo** stehen Geräte, **welchen Weg** nimmt ein Kabel,
**was** ist vor Ort falsch. Alles Weitere ist Luxus und kommt nur, wenn es
diesen drei Fragen dient.

## Was es schon gibt

| Baustein | Wo |
|---|---|
| Räume = Rahmen auf dem Canvas, mit Etage, Raumnummer, Adresse | `types/location.ts` (`LocationFrame`, `Floor`) |
| Etagenliste mit Höhe, Steigschacht als Rahmen | `lib/etagen.ts`, `LocationFrame.steigschacht` |
| Hallenplan je Etage und je Rahmen, Bild oder PDF (Seite wählbar), kalibriert | `lib/grundriss/*`, `Grundriss/GrundrissPanel.tsx` (#984, #1381) |
| Gebäude 3D: Räume, Geräte, Kabel als Schlauch, Kabelweg mit Stützpunkten | `Rack/Gebaeude3DDialog.tsx`, `lib/gebaeudeSzene.ts` (#916, #1190) |
| Fotos mit Ort auf dem Plan | `project.fotos` (Fotomarke) |

Eine Wahrheit: die 3D-Ansicht hat keine eigenen Positionen. Was dort gezogen
wird, landet auf dem Canvas. Daran ändert dieses Konzept nichts.

## Was für AV-Planung zählt — in dieser Reihenfolge

1. **Plan je Etage im 3D** *(gebaut)*. Der PDF- oder Bildplan liegt als Boden
   unter den Räumen seiner Etage, genau an seiner Canvas-Lage. Ist er
   kalibriert, stimmt der Massstab, weil die Kalibrierung `metersPer100px`
   setzt. Kein neues Datenfeld; ein Schalter *Pläne* blendet sie aus.
   **Plan je Rahmen** *(gebaut, #1381)*. Zuerst bewusst weggelassen (der
   Etagenplan liegt ja unter jedem Raum), auf Wunsch doch: oft gibt es für
   einen Raum einen eigenen Detailplan (Regie, Bühne, Technikraum) in
   anderem Massstab und keinen Etagenplan dazu. Bild oder PDF auf den
   Rahmen ziehen oder Rechtsklick → *Plan einfügen*; er wird in den Rahmen
   eingepasst, das Plan-Panel steht danach auf diesem Rahmen. Zwei Punkte
   kalibrieren ihn auf den Canvas-Massstab (`metersPer100px`), damit der
   Raum in echter Grösse liegt; der allgemeine Massstab bleibt unberührt.
   Gespeichert in `project.rahmenGrundrisse[rahmenId]`, **relativ** zur
   linken oberen Ecke des Rahmens: jeder Weg, der einen Rahmen verschiebt
   (Ziehen, Inspektor, MCP, Kollaboration, IFC-Neuimport), nimmt den Plan
   mit, ohne davon zu wissen. Nicht am Rahmen selbst, weil die
   Live-Kollaboration Rahmen abgleicht und ein Bild als data:-URL dort
   nichts verloren hat. Im 3D liegt er auf der Etage des Rahmens knapp über
   dem Etagenplan; ein verborgener Raum nimmt ihn mit. Wird der Rahmen
   gelöscht, geht der Plan mit.
2. **IFC-Import: Etagen und Räume** *(gebaut, Datei → IFC-Gebäude importieren)*. Aus dem Architektenmodell
   kommen `IfcBuildingStorey` (Name, Höhe) als Etagen und `IfcSpace` (Name,
   Nummer, Grundfläche) als Rahmen auf ihrer Etage. Danach ist es ein
   normales Projekt: Geräte hineinziehen, Kabel ziehen, Längen schätzen.
   Das Modell selbst (Wände, Decken) wird nicht gespeichert — die
   Projektdatei bleibt klein, und für AV reicht der Raum als Kasten.
   Ein Raum wird als Hüllrechteck seiner Grundfläche übernommen (ein
   L-förmiger Raum wird also zum umschließenden Rechteck); die GlobalId
   steht am Rahmen (`ifcGuid`), damit ein zweiter Import nichts doppelt
   anlegt und BCF-Punkte (#1356) einen Bezug haben.
   Bibliothek: `web-ifc` 0.0.79 (That Open Company, MPL-2.0) — unverändert
   aus npm eingebunden, nur per `import()` geladen (`lib/ifc/ifcLaden.ts`,
   bewacht von `tests/ifcBundleGrenze.test.ts`). MPL-2.0 ist eine
   Datei-Copyleft-Lizenz: solange wir die web-ifc-Dateien nicht ändern,
   entstehen für den eigenen Code keine Pflichten; der Lizenztext steht in
   `THIRD-PARTY-LICENSES.md`, der Quelltext liegt öffentlich unter
   github.com/ThatOpen/engine_web-ifc. Wer web-ifc ändert, muss die
   geänderten Dateien unter MPL-2.0 veröffentlichen.
3. **Mängel und Notizen am Ort** *(#1356, gebaut)*. Ein Punkt im 3D oder auf
   dem Plan, mit Text, Foto, Zuständigkeit, Status. Austausch als BCF 3.0,
   damit Architekt und Bauleitung sie in BIMcollab/Dalux sehen. Ohne
   BCF-Server-Abgleich zuerst — Datei rein, Datei raus.
   Umsetzung: `project.notizen` (`types/notiz.ts`) zeigt wie ein Foto über
   `zeigtAuf` auf Gerät, Kabel, Raum oder Stelle; Fotos einer Notiz zeigen
   per `FotoZiel.notizId` auf sie. Die Notiz-Id ist die BCF-Topic-Guid, ein
   Rückimport ersetzt statt zu verdoppeln. IFC-Räume tragen ihre
   Modell-Grundfläche (`LocationFrame.ifcBox`), damit die Kamera im
   Viewpoint auf die richtige Stelle im Modell schaut; zusätzlich steht der
   IfcSpace in der Auswahl (`lib/bcf.ts`). Vom Telefon: eine übernommene
   Problem-Meldung wird zur Notiz, offene Notizen lassen sich abhaken
   (Meldung `notiz-erledigt`).
4. **IFC-Modell als Hülle im 3D** *(#1357, gebaut)*. Wände, Böden, Decken,
   Fenster und Türen halbtransparent um die Räume, zum Prüfen von
   Durchbrüchen und Trassen. Entschieden (01.12.2026): das Modell wird
   **verknüpft**, nicht ins Projekt kopiert — `project.ifcModell` trägt nur
   den Pfad relativ zur Projektdatei (`ifcModel:*`,
   `services/ifcModelStore.ts`). Zum Weitergeben packt *Ins Projekt
   einpacken* eine Kopie nach `Modelle/` neben das Projekt.
   Gelesen wird im Worker (`lib/ifc/ifcHuelleWorker.ts`), lazy erst beim
   Öffnen von Gebäude 3D; je Etage und Art ein Netz (wenige Draw-Calls),
   Fenster und Türen als Kasten, zu feine Bauteile und alles über 3 Mio.
   Dreiecke ebenso, keine Normalen im Speicher. Die Lage kommt aus den
   importierten Räumen desselben Modells (`ifcBox`, Median) — keine zweite,
   gespeicherte Lage. Etagen blenden mit der Etagen-Sichtbarkeit aus,
   *Durchsicht* nimmt die Decken weg, und im Modus *Einzelne Kabel* setzt
   ein Klick auf Wand oder Decke einen Stützpunkt.
   Offen: das Abnahmekriterium „reales Architekten-IFC > 20 MB dreht mit
   > 30 fps" ist an einer echten Datei auf echter Hardware zu messen.
5. **AR vor Ort** *(#1358)*. Geräte und Kabelwege im Kamerabild des
   Tablets. WebXR geht nur auf wenigen Geräten; der Nutzen ist hoch, der
   Aufwand auch. Erst nach 3.

Bewusst **nicht**: Raytracing und Sternenhimmel. Für die Frage „wo liegt
das Kabel" bringt ein schöneres Licht nichts. Tageslicht nur als AV-Frage —
wann fällt Sonne auf LED-Wand oder in die Kameraachse (#1359, gebaut:
Gebäude 3D → *Sonne*). Ort aus der Raumadresse, Norden als Projektwert
(`nordDeg`), Fenster je Raumwand (`LocationFrame.fenster`) mit
angenommenem Band 0,9–2,4 m — oder, ist die IFC-Hülle geladen, die echten
Fenster des Raums aus dem Modell (Lage, Breite, Brüstung, Sturz); dann gilt
für diesen Raum nur das Modell. Ein Strahl vom Gerät zur Sonne durch eine
Fensterwand — mehr nicht (`lib/sonnenBlendung.ts`, suncalc).

## Bedienung

- Kein neuer Modus und kein Modul-Schalter: Pläne und Import erweitern
  vorhandene Stellen (Gebäude 3D, Datei → Import). Wer kein IFC hat, sieht
  nur einen Menüeintrag mehr.
- Keine Pflichtfelder. Fehlt einem IFC-Raum die Geometrie, wird er nicht
  geraten, sondern im Ergebnis genannt.
