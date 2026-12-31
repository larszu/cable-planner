import type { ConnectorType } from './equipment'
import type { SignalStandard } from './cableSpec'
import type { InstallStatus, CableTestResult } from './lifecycle'

export type CableType = Exclude<ConnectorType, 'DIN' | 'DisplayPort' | 'USB'> | 'Custom'

export type CableRouting = 'orthogonal' | 'straight' | 'curved'

/** #1180 — was um ein Kabel herum sitzt. */
export type AusstattungsArt = 'braid' | 'conduit' | 'tape' | 'shrink'

/** #1180 — ein Abschnitt der Ausstattung, in Metern ab Ende A. */
export interface KabelAusstattung {
  art: AusstattungsArt
  /** Anfang ab Ende A, m. Fehlt = ab A. */
  vonM?: number
  /** Laenge, m. Fehlt = bis Ende B. */
  laengeM?: number
  /** Produkt/Groesse als Freitext, z. B. „Geflecht 10 mm". */
  material?: string
}

/**
 * Eine verfuegbare Lagerlaenge eines Kabeltyps (#875).
 *
 * WARUM DAS AM PROJEKT HAENGT UND NICHT IM LAGER. ADR-006 hat den Bestand in
 * ein eigenes Werkzeug ausgelagert; der cable-planner kennt kein Lager-Modell
 * und soll keins bekommen. Die verfuegbaren Laengen sind deshalb eine ANGABE
 * AM PROJEKT — von Hand gepflegt oder spaeter aus dem Lager uebernommen.
 *
 * `count` ist eine WARNUNG und keine Schranke: die Rechnung sucht die beste
 * Stueckelung aus den verfuegbaren LAENGEN, und danach wird geprueft, ob der
 * Bestand sie hergibt. Fehlt die Zahl, ist das nicht „keine" — es heisst,
 * dass niemand gezaehlt hat, und dann gibt es keine Warnung, weil es keinen
 * Bestand gibt, gegen den man warnen koennte.
 */
export interface CableStockEntry {
  type: CableType
  /** Laenge eines Stuecks in Metern. */
  lengthM: number
  /** Wie viele davon vorhanden sind. Fehlt die Angabe: nicht gezaehlt. */
  count?: number
}

export interface CableWaypoint {
  x: number
  y: number
}

/**
 * #1190 — ein Stuetzpunkt der Kabelfuehrung im Raum (3D-Plan). Grundriss in
 * Canvas-Koordinaten wie `CableWaypoint` (folgt damit demselben Massstab),
 * dazu die Hoehe in Metern ueber Null des Gebaeudes — dieselbe Hoehe, die die
 * 3D-Ansicht zeichnet (Etagenhoehe + Hoehe im Raum).
 */
export interface Fuehrungspunkt {
  x: number
  y: number
  hoeheM: number
}

/**
 * #1458 — ein Kabelweg: eine Polylinie im Raum mit Hoehe je Stuetzpunkt, die
 * mehrere Kabel gemeinsam nutzen koennen (Traverse, Steigleitung, Kanal).
 * Der Zuschlag gehoert zum Weg und ist eingetragen, nicht geraten: Schleife
 * am Haken, Zugentlastung, Reserve. Keine Zug-, Biegeradius- oder
 * Verlegerechnung — ein Weg ist eine Laenge mit Hoehen.
 */
export interface Kabelweg {
  id: string
  name: string
  /** Stuetzpunkte zwischen den Geraeten (Canvas-px, Hoehe in m). */
  punkte: Fuehrungspunkt[]
  /** Zuschlag in Prozent der Weglaenge. */
  zuschlagProzent?: number
  /** Zuschlag in Metern (je Kabel, zusaetzlich zum Prozentzuschlag). */
  zuschlagM?: number
}

export interface Cable {
  id: string
  name: string
  /** #1458 — dieses Kabel folgt dem Kabelweg mit dieser Id (`Project.kabelwege`).
   *  Eigene `fuehrung3d` des Kabels geht vor. */
  kabelwegId?: string
  reserveProzent?: number
  /**
   * E-1 (2026-09-08) — woher diese VERBINDUNG stammt, wenn nicht aus der
   * Hand des Planers. Gleiche Form wie `EquipmentItem.specSource`: Feld →
   * { value, source }.
   *
   * WARUM EIN KABEL DAS BRAUCHT, UND ZWAR MEHR ALS EIN PORT. Ein erfundener
   * Port ist eine Behauptung ueber ein Geraet; eine erfundene Verbindung ist
   * eine Behauptung ueber die ANLAGE. Sie geht in die Kabelliste, die jemand
   * mit ins Lager nimmt, in die Laengenberechnung und in den Signalfluss —
   * und sie sieht dort aus wie eine, die jemand gesteckt hat. Genau der
   * Zustand, den ADR-003 verbietet: unbestaetigt als Tatsache zeigen.
   *
   * Der Schluessel ist das Feld, dessen Herkunft gemeint ist. Heute setzt nur
   * die Plan-Erzeugung `connection` — „diese Verbindung als solche stammt vom
   * Modell". Wer spaeter eine geratene LAENGE oder einen geratenen Typ
   * kennzeichnen will, nimmt `length` bzw. `type` und muss nichts umbauen.
   */
  specSource?: Record<string, { value: string; source: string }>
  type: CableType
  length?: number
  color: string
  fromEquipmentId: string
  fromPortId: string
  toEquipmentId: string
  toPortId: string
  notes: string
  /** Reference to a CableSpec from the catalog (or custom id). */
  cableSpecId?: string
  /** Chosen signal standard if applicable (e.g. SDI-12G). */
  standard?: SignalStandard
  /**
   * B-45 — welche Leiter DIESE Leitung fuehrt.
   *
   * Ein mehradriges Kabel fuehrt mehrere; eine Powerlock-Leitung genau eine.
   * Leer heisst „nicht eingetragen" und nicht „keine" — die Pruefung sagt
   * genau das, statt eine ungeprüfte Leitung als geprueft zu zeigen.
   */
  /**
   * B-47 — welches Bild ueber DIESE Strecke laufen soll.
   *
   * Ohne Eintrag gilt `project.metadata.defaultVideoFormat`. Der eigene
   * Eintrag ist noetig, weil nicht jede Strecke das Programmformat fuehrt:
   * ein Regie-Monitor haengt oft an einem anderen als der Havariemitschnitt,
   * und ein Plan, der alle gleich rechnet, meldet entweder falsche Fehler
   * oder gar keine.
   */
  videoFormat?: import('./videoFormat').VideoFormatId
  adern?: import('./conductor').Ader[]
  /**
   * B-45 — zu welchem Anschluss diese Leitung gehoert.
   *
   * Powerlock zieht man je Leiter einzeln: fuenf Leitungen bilden EINEN
   * 400-A-Anschluss. Ohne diese Zugehoerigkeit sind es fuenf unabhaengige
   * Kabel, und niemand merkt, dass das vierte fehlt.
   */
  anschlussId?: string
  /** true if the planner flagged this connection as incompatible/needing a converter. */
  needsConverter?: boolean
  /** Line routing style. Defaults to orthogonal. */
  routing?: CableRouting
  /** Stroke width in pixels. */
  strokeWidth?: number
  /** Draw dashed line. */
  dashed?: boolean
  /** Draw arrow marker at start. */
  arrowStart?: boolean
  /** Draw arrow marker at end (default true). */
  arrowEnd?: boolean
  /** Marks the cable as carrying signal in both directions (USB, Ethernet,
   *  Fibre, …). When true the CableEdge renders arrow markers on BOTH
   *  ends regardless of arrowStart/arrowEnd. Auto-enabled for inherently
   *  bidirectional cable types (issue #67). */
  bidirectional?: boolean
  /** Optional user-placed bend points (flow coordinates). */
  waypoints?: CableWaypoint[]
  /**
   * #1190 — Fuehrung im Raum: Stuetzpunkte, im 3D-Plan gesetzt (an der
   * Traverse entlang, am Boden, durch den Kanal). Gesetzt, rechnet die
   * Laengen-Schaetzung die Strecke Geraet → Stuetzpunkte → Geraet in 3D statt
   * des Wegs auf dem Canvas. Leer/fehlend = wie bisher.
   */
  fuehrung3d?: Fuehrungspunkt[]
  /** Where to show the cable label. Defaults to 'center'.
   *  v7.9.112: 'none' hinzugefuegt — Label garnicht rendern. Ersetzt den
   *  separaten labelHidden-Toggle. labelHidden=true wird beim Laden
   *  zu labelPosition='none' geheilt. */
  labelPosition?: 'center' | 'source' | 'target' | 'none'
  /** v7.9.93 — Feinjustierter Label-Slider entlang des Kabels (0..1).
   *  Überschreibt `labelPosition` wenn gesetzt. 0 = Source-Ende,
   *  0.5 = Mitte, 1 = Target-Ende. Erlaubt millimetergenaue Positionierung
   *  wenn die drei Presets center/source/target nicht reichen. */
  labelT?: number
  /** v7.9.93 — Label komplett ausblenden ohne den Namen löschen zu müssen. */
  labelHidden?: boolean
  /** When true, this is a wireless link (no physical cable). */
  wireless?: boolean
  /** RF/WiFi frequency string for wireless links, e.g. "5.8 GHz", "600 MHz". */
  frequency?: string
  /** WiFi/wireless channel, e.g. "6", "36", "149", "100-140 DFS". */
  wifiChannel?: string
  /** v7.9.68 / #182 — Maximale Reichweite des Wireless-Links in Metern.
   *  Ersetzt für wireless-Kabel das `length`-Feld in der UI (Länge ergibt
   *  bei Funk keinen Sinn — Reichweite schon). Optional, weil viele
   *  Bestands-Kabel das nicht gesetzt haben. */
  maxRange?: number
  /** Stable origin id from an imported yEd / GraphML edge. Lets a
   *  re-import correlate the same cable across runs. Set by the GraphML
   *  import flow only. */
  graphmlEdgeId?: string
  /** #597 — `dcim.cable`-ID aus der importierten NetBox-Instanz. Der
   *  Aktualisieren-Lauf legt nur Kabel an, deren ID noch nicht im Plan
   *  ist — bestehende Kabel (inkl. manueller Nacharbeit an Farbe, Route
   *  oder Länge) bleiben unangetastet. */
  netboxId?: number
  /** v7.9.127 — per-cable Override fuer den globalen Endpoint-Labels-
   *  Toggle (Settings -> Editing -> "Endpoint-Labels einblenden").
   *  undefined = global folgen, 'show' = immer zeigen,
   *  'hide' = immer ausblenden. Greift in CableEdge unabhaengig vom
   *  Global-Toggle. */
  endpointLabels?: 'show' | 'hide'
  /** v7.8.7 — per-cable override for the global cable-bumps setting.
   *  v7.9.5: 'auto' wurde entfernt — undefined bedeutet jetzt
   *  "Global folgen", 'on' / 'off' überschreibt explizit für DIESES
   *  Kabel. Legacy-Daten mit bumpStyle: 'auto' werden wie undefined
   *  behandelt. Set via the right-click context menu on the cable. */
  bumpStyle?: 'on' | 'off'
  /** v7.9.54 — Marker für Kabel, die NICHT vom Planer am Desktop, sondern
   *  spontan vor Ort über die Mobile-Viewer-App hinzugefügt wurden (z.B.
   *  weil der Techniker am Gerät steht und merkt dass ein Patch fehlt).
   *  Canvas rendert dafür ein "📱"-Badge, damit der Planer sieht welche
   *  Verbindungen aus dem Feld nachgepflegt wurden. */
  addedFromMobile?: boolean
  /** v7.9.85 / #123 — Layer-Zuordnung für Ebenen-Filter ("nur Netzwerk",
   *  "nur Video" etc.). Top-Level-Layer aus dem AV/Broadcast-Industrie-
   *  Standard: video / audio / control / network / power. User-definierte
   *  Sub-Layer werden als freier String erlaubt (z.B. "video.primary",
   *  "audio.foh"). Undefined = ungrouped / immer sichtbar. */
  layer?: string
  /** Auto-Kabelnummerierung — eindeutige Kabel-ID aus dem Projekt-Schema
   *  (`ProjectMetadata.cableNumbering`). Wird beim Anlegen automatisch
   *  vergeben (wenn das Schema aktiv ist) oder per "Alle Kabel neu
   *  nummerieren" gesetzt. Frei editierbar; undefined = keine Nummer. */
  cableNumber?: string
  /** #363 — Multicore/Snake/Loom/Trunk: mehrere logische Kabel (Adern) teilen
   *  sich ein physisches Bündel. Kabel mit demselben (nicht-leeren)
   *  `multicoreName` gehören zum selben Bündel. Jede Ader bleibt einzeln
   *  adressierbar (eigenes Kabel-Objekt), das Bündel wird in der Patchliste
   *  als eigene Spalte geführt. Freier String (z.B. "Snake-1", "FOH-Loom").
   *  Undefined = Einzelkabel. */
  multicoreName?: string
  /** #368 — Tie-Line / Festverbindung: dauerhaft installierte Verbindung
   *  (Haus-/Dauerleitung zwischen Anschlusskästen/Räumen), kein Show-Kabel.
   *  Wird in der Kabel-Stückliste getrennt ausgewiesen, damit Festverbindungen
   *  nicht mit zu konfektionierenden Kabeln vermischt werden. Undefined =
   *  normales (Show-)Kabel. */
  isTieLine?: boolean
  /** #916/facility#15 — welche Hausstrecke des Gebaeudes (`HausAuskunft.strecken[].id`)
   *  diese Verbindung benutzt. Eine ERKLAERUNG des Plans, wie `hausPunktId` am
   *  Geraet: der Verweis zeigt auf die Auskunft des Hauses oder ins Leere, und
   *  ins Leere zeigt der Plan-Check an. Keine Abschrift von Raeumen und Blenden. */
  hausStreckeId?: string
  /** Welche Ader/welcher Port der Hausstrecke (`adern[].nr`). Fehlt = die
   *  ganze Strecke, ohne Angabe der Ader. */
  hausAder?: string
  /** #1466 — weitere Hausstrecken NACH der ersten (`hausStreckeId`), wenn die
   *  Verbindung ueber mehrere Verteiler laeuft (Trunk, Steigweg, Trunk). */
  hausKette?: Array<{ streckeId: string; ader?: string }>
  /** #221 — Off-Page-/Pfeil-Connector (EAGLE/ECAD-Stil). Wenn true wird das
   *  Kabel NICHT als durchgehende Linie gezeichnet, sondern an jedem Ende als
   *  kompaktes benanntes Connector-Symbol (Pfeil + Netzname + Gegenstück).
   *  Die Verbindung bleibt logisch/datentechnisch dieselbe (from/to-Ports
   *  unverändert) — nur die Darstellung quer über den Plan entfällt. */
  offPage?: boolean
  /** #221 — Netz-/Signalname. Alle Off-Page-Kabel mit identischem `netName`
   *  bilden ein gemeinsames Netz (Highlight, Endpunkt-Zählung, Navigation
   *  zum Gegenstück). Fallback wenn leer: der Kabel-`name`. */
  netName?: string
  /** #507 — Verschiebe-Offset (Flow-Koordinaten) des Off-Page-Symbols
   *  gegenüber seinem Port-Handle, je Kabelende. Erlaubt, den Connector vom
   *  Port wegzuziehen; eine dünne Linie verbindet Port und Symbol. Undefined
   *  = Symbol klebt am Port (Default). */
  offPageFromOffset?: { x: number; y: number }
  offPageToOffset?: { x: number; y: number }
  /** #507 — Optionale Wegpunkte (relativ zum Port-Handle, wie der Offset) für
   *  die Tether-Linie Port → Symbol, je Kabelende. Erlauben, die Off-Page-
   *  Verbindung wie ein Standardkabel zu routen (Punkte ziehen/hinzufügen/
   *  löschen). Undefined/leer = gerade Linie Port → Symbol. */
  offPageFromWaypoints?: { x: number; y: number }[]
  offPageToWaypoints?: { x: number; y: number }[]
  /** Festinstallation — Betriebs-Status der Verbindung (geplant…außer Betrieb).
   *  Geht über den binären Mobile-`checkState` hinaus und überlebt im
   *  As-built als lebender Status. Undefined = nicht gesetzt. */
  installStatus?: InstallStatus
  /** Festinstallation — Mantel-/Brandklasse für Pull-/Schedule-Listen
   *  (CM/CMR/CMP/LSZH). Frei editierbar. */
  jacketRating?: string
  /** Festinstallation — Trassen-/Pfad-Bezeichnung (Conduit-/Tray-ID), in der
   *  das Kabel verläuft. Erscheint in der Pull-Liste. */
  pathway?: string
  /** Festinstallation — Terminierung je Ende (T568A/B, LC/SC/MPO …). */
  terminationFrom?: string
  terminationTo?: string
  /**
   * #885 — WELCHE Faser der Buchse dieses Kabel belegt, je Ende (1-basiert).
   *
   * Sie steht hier und nicht als eigenes Kabel je Faser: der Breakout ist
   * eine Eigenschaft der Buchse (`port.fasern`), das Kabel belegt davon
   * eine. Die Begruendung in voller Laenge im Kopf von `types/fiber.ts`.
   *
   * Undefined heisst „nicht gesagt" — bei einer Buchse ohne Breakout ist
   * das die richtige Antwort, bei einer QUAD eine Luecke, und der Plan-Check
   * sagt welche.
   */
  faserVon?: number
  faserNach?: number
  /** Festinstallation — Mess-/Zertifikats-Ergebnis (TIA-568/1152, OLTS/OTDR). */
  testResult?: CableTestResult
  /** Festinstallation — kurze stabile QR-/Lookup-ID (druckbar, ≥ 1,6 cm).
   *  Verknüpft das physische Etikett mit dem digitalen Datensatz
   *  ("Was ist dieses Kabel? Wo geht es hin?"). */
  qrId?: string
  /**
   * Bedarf 13 — WORAUS die Länge geschätzt wurde.
   *
   * Der Befund benennt genau diese Lücke: „a moved position **silently**
   * invalidates the cable call". `estimateCableLengths` schreibt heute eine
   * Zahl nach `length` und hinterlässt keine Spur — danach sieht eine
   * geschätzte Länge aus wie eine gemessene, und ein verschobenes Gerät
   * macht sie falsch, ohne dass es jemand erfährt.
   *
   * Mit dieser Angabe lässt sich beides trennen: eine Länge OHNE sie ist von
   * Hand eingetragen und geht niemanden etwas an; eine MIT ihr ist abgeleitet
   * und kann veralten. Genau dieselbe Unterscheidung wie beim PTZ-Preset.
   *
   * Undefined = von Hand eingetragen. Das ist der Normalfall und kein Mangel.
   */
  lengthDerivedFrom?: DerivedLengthOrigin
  /**
   * #1181 — welches Steckerteil aus dem Steckerkatalog an diesem Ende sitzt
   * (`lib/steckerKatalog.ts`), samt Konfektion. Fehlt = nicht festgelegt;
   * die Stueckliste zaehlt dann keine Kleinteile fuer dieses Ende.
   */
  steckerVon?: import('./stecker').SteckerWahl
  steckerNach?: import('./stecker').SteckerWahl
  /** #1181 — Aderquerschnitt in AWG; waehlt die passende Konfektion (Kontakte). */
  aderAwg?: number
  /**
   * #1178 — Aussendurchmesser dieses Kabels in mm. Ueberschreibt
   * `CableSpec.outerDiameterMm`; fehlt beides, zaehlt das Kabel im
   * Buendelquerschnitt als „ohne Durchmesser" und wird nicht geschaetzt.
   */
  outerDiameterMm?: number
  /**
   * #1179 — Belegung Ader → Pin mit Signalname (`lib/steckerBelegung.ts`).
   * Fehlt = nicht festgelegt. Aus einer Standardbelegung uebernommen und
   * danach frei abweichend; `vorlageId` sagt, woher sie kam.
   */
  belegung?: import('./stecker').KabelBelegung
  /** #1543 — Durchgangsprüfung Ader für Ader. Fehlt = noch nicht gemessen. */
  adernPruefung?: import('./stecker').AdernPruefung
  /**
   * #1180 — Ausstattung je Abschnitt: Geflecht, Wellrohr, Gewebeband,
   * Schrumpfschlauch (`lib/kabelAusstattung.ts`). Fehlt = nichts drum.
   */
  ausstattung?: KabelAusstattung[]
}

/**
 * Geometrie und Maßstab zum Zeitpunkt der Schätzung (Bedarf 13).
 *
 * Gespeichert werden die **Geräte-Ursprünge** (`x`/`y`), nicht die
 * Mittelpunkte. Der Grund ist die Raster-Heilung beim Laden: sie snappt `x`
 * und `y` der Geräte auf Vielfache der Rasterweite. Ein Mittelpunkt
 * (`x + width/2`) landet dabei irgendwo zwischen zwei Rasterpunkten, und die
 * gespeicherte Kopie liesse sich nicht auf denselben Wert heilen — ein
 * Projekt, das nur GELADEN wurde, meldete dann seine Schätzungen als
 * überholt. Mit dem Ursprung heilt beides identisch.
 *
 * Es ist ausserdem die Frage, die der Bedarf stellt: „a moved position".
 * Ein Knoten, dessen Breite sich ändert, wurde nicht verschoben.
 */
export interface DerivedLengthOrigin {
  /** Canvas-Ursprung (`x`/`y`) der beiden Endgeräte, als die Länge entstand. */
  fromX: number
  fromY: number
  toX: number
  toY: number
  /** Der Maßstab, mit dem gerechnet wurde. Ändert er sich, ist die Länge
   *  genauso überholt wie nach einem Verschieben — die Zahl hängt an beidem. */
  metersPer100px: number
  slackPercent: number
  /** Die Knickpunkte, ueber die gerechnet wurde. Ein neu gerouteter Weg
   *  macht die Laenge ebenso ueberholt wie ein verschobenes Geraet. Die
   *  Punkte selbst und kein Textschluessel: die Raster-Heilung beim Laden
   *  zieht sie mit den Knickpunkten des Kabels gleich. */
  weg?: CableWaypoint[]
  /** Die Hallenplan-Kalibrierung, mit der gerechnet wurde. */
  massstabSchluessel?: string
  /** #1190 — die Stuetzpunkte im Raum, ueber die gerechnet wurde. Eine
   *  geaenderte Fuehrung macht die Laenge ebenso ueberholt. */
  fuehrung3d?: Fuehrungspunkt[]
}
