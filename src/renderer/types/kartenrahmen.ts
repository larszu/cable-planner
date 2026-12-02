// ───────────────────────────────────────────────────────────────────────────
// #1393 — Kartenrahmen (openGear, spaeter Evertz 7800/3080, Cobalt, AJA FS).
//
// Ein Rahmen ist ein gewoehnliches Geraet mit `kartenrahmen`; eine Karte ist
// ein gewoehnliches Geraet (Vorlage) mit `karte`. Beim Stecken wandern die
// Anschluesse der Karte — die ihres Rear-Moduls, denn nur die sind
// erreichbar — als Ports in die Port-Listen des RAHMENS, markiert mit
// `Port.kartenId`. Dadurch gilt alles, was an Ports haengt (Kabel,
// Patchliste, Signalverfolgung, Etiketten), ohne zweite Wahrheit auch fuer die
// gesteckten Karten; das Muster ist dasselbe wie beim Black-Box-Rack
// (`rackOriginDeviceIndex`), nur ohne Snapshot.
//
// Modell-Eigenschaft (lib/modelFields): ein bestueckter Rahmen, der in die
// Bibliothek gelegt wird, behaelt seine Karten — die Ports tut er ohnehin.
// ───────────────────────────────────────────────────────────────────────────

/** Eine gesteckte Karte im Rahmen. */
export interface GesteckteKarte {
  /** Exemplar-Id; dieselbe steht an jedem ihrer Ports (`Port.kartenId`). */
  id: string
  /** Erster (linker) belegter Slot, 1-basiert. */
  slot: number
  /** Belegte Slots ab `slot` (Doppel-Slot-Karten: 2). */
  slotBreite: number
  name: string
  deviceTypeId?: string
  /** Leistungsaufnahme der Karte aus dem Rahmen-Netzteil. */
  leistungW?: number
  manufacturerUrl?: string
}

/** Was ein Geraet zum Rahmen macht. */
export interface Kartenrahmen {
  /** Anzahl der Karten-Slots. */
  slots: number
  /** Leistung, die das Netzteil den Karten bereitstellt (Datenblatt). */
  budgetW?: number
  /** Leistungsgrenze je Slot (Datenblatt; openGear: 15 W). Eine Karte, die
   *  `slotLeistungW` x Slotbreite ueberschreitet, gibt der Plan-Check als Hinweis aus. */
  slotLeistungW?: number
  /** Rear-Modul-Raster in Slots: breite Karten beginnen auf einem Vielfachen
   *  davon (+1). OG3-FR: 2 — ein volles Rear-Modul deckt zwei Slots ab,
   *  eine Doppelkarte faengt also nie in einem geraden Slot an. */
  raster?: number
  /** Kartensystem, z. B. `openGear`. Karten einer anderen Familie passen nicht. */
  familie?: string
  karten?: GesteckteKarte[]
}

/** Was eine Vorlage zur steckbaren Karte macht. */
export interface Karte {
  familie?: string
  /** Belegte Slots; fehlt = 1. */
  slotBreite?: number
  leistungW?: number
  /** Bezeichnung des Rear-Moduls, dessen Anschluesse die Ports sind. */
  rearModul?: string
}
