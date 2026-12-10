# Ist/Soll und Umbauliste (#1382)

Festinstallationen werden umgebaut, nicht neu geplant. Gefragt ist: Was steht
heute (Ist), was soll stehen (Soll), und was ist dafür zu tun.

## Bestand, auf dem das aufsetzt

- **Revisionen** (#412, `revisionSlice`): vollständige Snapshots des Plans in
  `project.revisions`, mit Label, Notiz, As-Built-Flag. Das MCP-Werkzeug
  `list_revisions` liest sie.
- **Vergleichen** (Initiative 5, #1200): `planDiff(vorher, nachher)` schlüsselt
  Geräte und Kabel über ihre `id` auf, klassifiziert jedes Feld
  (inhaltlich/Darstellung/Herkunft/Zugangsdaten) und verschweigt nichts.
- **Festinstallation** (Modul `festinstallation`): Betriebs-Status je Gerät und
  Kabel, Änderungsprotokoll, Übergabe-Unterlagen.
- Räume sind `LocationFrame`s; ein Gerät steht in dem Raum, in dessen Rahmen
  seine Mitte liegt (`locationForEquipment`).

## Entscheidung: keine zweite Versionierung

Ist und Soll sind **zwei Revisionen** mit neuem optionalem Feld
`stage: 'ist' | 'soll'`. Dazu kommt am Projekt ein kleiner Zeiger
`project.umbau` (welche Revisionen, welcher Stand gerade offen ist, optional der
Raum). Mehr nicht.

- Der **offene Plan ist immer der angezeigte Stand.** Alle Werkzeuge (Canvas,
  Listen, Exporte, Prüfungen) arbeiten unverändert darauf.
- **Umschalten** legt den offenen Plan in die Revision seines Stands zurück und
  lädt den anderen. Beide Stände bleiben bearbeitbar: ein Fehler im Ist
  (vor Ort gefunden) gehört korrigiert, nicht verboten.
- Snapshots tragen weder `revisions` noch `umbau` (kein rekursives Wachstum,
  kein Unterschied im Vergleich, der nur aus dem Zeiger kommt).

## Bedienung

1. **Plan oder Raum → „Soll-Stand anlegen“** (Menü Werkzeuge, Raum-Eigenschaften,
   Kontextmenü des Raums). Der jetzige Plan wird als Ist festgeschrieben, der
   offene Plan ist ab jetzt das Soll.
2. Eine Leiste über dem Canvas zeigt den Umbau: **Ist | Soll** zum Umschalten,
   Anzahl der Schritte, „Umbauliste“, „Soll übernehmen“, „Verwerfen“.
3. **Umbauliste** = Unterschied Ist → Soll als Arbeitsschritte, gruppiert:
   - **Abbau** — Gerät oder Kabel nur im Ist
   - **Neu** — Gerät oder Kabel nur im Soll
   - **Umstecken** — dasselbe Kabel (gleiche `id`) mit anderem Ende
   - **Umziehen** — dasselbe Gerät in einem anderen Raum
   - **Ändern** — übrige inhaltliche Änderungen (Typ, Länge, Modell …), damit
     nichts still fehlt. Reine Darstellung (Position, Farbe) erzeugt keinen
     Schritt.
   Bei einem Raum-Umbau enthält die Liste nur Geräte, die im Ist oder Soll in
   dem Raum stehen, und Kabel mit einem Ende dort.
   Export als **CSV** und **PDF**; beide tragen die Fingerabdrücke beider Stände
   (wie der Plan-Vergleich).
4. **Soll übernehmen** (nach dem Umbau): Das Soll wird der neue Plan und als
   As-Built-Revision festgeschrieben; das alte Ist bleibt als gewöhnliche
   Revision („Ist vor Umbau“) in der Historie. Der Umbau-Zeiger verschwindet.
5. **Verwerfen**: zurück zum Ist, die Soll-Revision wird gelöscht.

## Bewusst nicht

- Kein Paaren von „Kabel gelöscht + neu gezogen“ zu „Umstecken“: Das Umziehen
  eines Kabelendes im Canvas behält die `id` und wird erkannt; gelöscht und neu
  gezeichnet bleibt Abbau + Neu (wie `planDiff` es auch sagt).
- Keine mehreren gleichzeitigen Soll-Varianten. Wer Varianten braucht, schreibt
  Revisionen fest und vergleicht sie im Plan-Vergleich.
