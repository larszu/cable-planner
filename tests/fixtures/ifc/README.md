# IFC-Fixtures (#1352)

- `building-architecture-ifc4.ifc` — unverändert aus
  [buildingSMART/Sample-Test-Files](https://github.com/buildingSMART/Sample-Test-Files),
  `IFC 4.0.2.1 (IFC 4 ADD2 TC1)/Simple-Scene/Building-Architecture.ifc`.
  © buildingSMART International Ltd., Lizenz
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Echte
  Exportdatei: Millimeter, Gebäude nicht im Ursprung, Name = LongName.
- `zwei-etagen-mm.ifc` — von Hand geschrieben: zwei Geschosse in
  umgekehrter Reihenfolge, georeferenziert (2 km / 5 km), Raumnummer in
  `Name`, ein Raum ohne Geometrie. Deckt ab, was das Beispiel oben nicht hat.
- `huelle-fenster-mm.ifc` — von Hand geschrieben (#1357): ein Raum 6 × 4 m,
  Ostwand, ein Fenster 1,2 m breit mit Brüstung 0,9 m und Sturz 2,4 m,
  Boden- und Deckenplatte. Das Gelände liegt auf 52 m NN und 2 km/1 km vom
  Ursprung — die Huelle muss die Geschosshöhe aus der Platzierung holen,
  nicht aus `Elevation`, und darf in Float32 keine Zentimeter verlieren.
