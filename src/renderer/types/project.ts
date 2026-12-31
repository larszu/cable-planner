import type { Cable, CableStockEntry, Kabelweg } from './cable'
import type { EquipmentItem } from './equipment'
import type { IntercomPlan } from './intercomPlan'
import type { Floor, LocationFrame } from './location'
import type { VenueAnswer } from './venueAnswer'
import type { HausAuskunft } from './hausAuskunft'
import type { Gebaeude } from '../haus/modell'
import type { VideoFormatId } from './videoFormat'
import type { PowerStandardId } from './powerStandard'
import type { ChangeLogEntry, PendingChange } from './lifecycle'

/**
 * Auto-Kabelnummerierung — Schema fuer automatisch vergebene Kabel-IDs.
 * Wandert mit dem Projekt (in `ProjectMetadata`), damit "Neu nummerieren"
 * reproduzierbar bleibt und ein erneutes Oeffnen die gleiche Logik nutzt.
 *
 * Format der erzeugten Nummer:
 *   - ohne `perLayer`: `{prefix}{separator}{NNN}`  (z.B. "C-001")
 *   - mit `perLayer`:  `{prefix}{layerCode}{separator}{NNN}` (z.B. "V-001")
 * Bei leerem `prefix` faellt der Separator vor der Zahl weg.
 */
export interface CableNumberingScheme {
  /** Master-Schalter. Wenn false, werden beim Anlegen keine Nummern
   *  automatisch vergeben (manuelles "Neu nummerieren" geht trotzdem). */
  enabled: boolean
  /** Festes Praefix vor der Nummer, z.B. "C" oder "CBL". Leer erlaubt. */
  prefix: string
  /** Eigener, bei `start` beginnender Zaehler je Top-Level-Layer
   *  (video/audio/control/network/power) plus Layer-Kuerzel im Code. */
  perLayer: boolean
  /** Trennzeichen zwischen Praefix/Layer und laufender Nummer. Default "-". */
  separator: string
  /** Nullstellen-Breite der laufenden Nummer (3 -> 001). Default 3. */
  padding: number
  /** Start-Nummer des Zaehlers. Default 1. */
  start: number
}

export interface PackTransfer {
  source?: 'stock' | 'rental' | 'venue'
  issued?: boolean
  returned?: boolean
}

export interface ProjectMetadata {
  /** Je realer Position (device:ID bzw. cable:ID). Kopien starten ungebucht. */
  packTransfers?: Record<string, PackTransfer>
  /**
   * BEDARF 127 — welche Show das hier ist.
   *
   *   > A house running roughly 65 events a year cannot have team members
   *   > working concurrently on SEPARATE SHOWS.
   *
   * Beleg: `cpvalente/ontime#1325` (2024).
   *
   * Die Kennung wird beim Laden vergeben (`healProjectPositions`) und wandert
   * mit der Datei. Sie ueberlebt das Umbenennen — ein umbenanntes Projekt ist
   * dieselbe Show —, und sie ist der Anker der LAN-Freigabe: der Rueckweg vom
   * Handy nennt sie, und der Server nimmt nur an, was zu der Show gehoert, die
   * er gerade ausliefert.
   *
   * Optional, weil aeltere Dateien sie nicht haben; nach dem ersten Laden und
   * Speichern traegt sie jede.
   */
  projectId?: string
  /** Aussehen des Schriftfelds im PDF-Export. */
  titleBlock?: import('../lib/titleBlockScale').TitleBlockOptions
  name: string
  description: string
  createdAt: string
  updatedAt: string
  /** Default SDI video format for the project (e.g. 1080p50). */
  defaultVideoFormat?: VideoFormatId
  /** Default mains/power standard for the project (drives the power calculator
   *  voltage — 230 V EU, 120 V North America, …). Default: EU 230 V. */
  defaultPowerStandard?: PowerStandardId
  /** Default lighting-control transport for the project (DMX512 over 5-pin XLR,
   *  Art-Net or sACN over Ethernet). Used as the suggested protocol for new
   *  lighting/control links. Default: DMX512. */
  defaultLightingControl?: 'dmx512' | 'artnet' | 'sacn'
  /** Planner / author of the project file. */
  author?: string
  /** Client name (end customer). */
  client?: string
  /** Contractor / company executing the job. */
  contractor?: string
  /** Optional free-form project number / job code. */
  projectNumber?: string
  /** Company / contractor logo, stored as a data URI (PNG/JPEG) so it travels with the project. */
  companyLogo?: string
  /** Client / project logo, stored as a data URI. */
  clientLogo?: string
  /**
   * Planned cable quantities imported / manually tracked for Rentman.
   * Key format: `${type}|${length}` (e.g. "BNC|1" for SDI 1m cables).
   */
  rentmanCablePlan?: Record<string, number>
  /**
   * Mapping from cable bucket (`${type}|${length}`) to the Rentman equipment
   * id that represents this cable in the Rentman master catalogue. Filled
   * automatically when cable quantities are imported from a Rentman project,
   * and manually when a bucket is mapped via the Rentman cable export dialog.
   * Also remembers the last quantity that was pushed to Rentman so the export
   * can compute deltas.
   *
   * ADR-003 — `lastSentQty` heisst so, weil es genau das ist: die Menge, die
   * abgeschickt wurde. Rentman bestaetigt sie nicht zurueck. Wer hier einen
   * geplanten Wert hineinschreibt, verrechnet jede folgende Differenz.
   */
  rentmanCableMap?: Record<
    string,
    {
      rentmanEquipmentId: string
      lastSentQty?: number
      /**
       * ADR-005 — Die uebrigen Rentman-Positionen, die in denselben Eimer
       * gefallen sind. Ein Eimer ist `typ|laenge`; zwei Marken desselben
       * BNC-10m sind zwei Rentman-Stammartikel, aber ein Eimer. Gebucht wird
       * auf genau eine Id, und das bleibt so — die Menge auf mehrere Artikel
       * aufzuteilen ist eine Entscheidung, die der Nutzer treffen muss, nicht
       * der Import. Bisher wurden die anderen Ids beim Import aber schlicht
       * weggeworfen: `bucket.rows[0]` gewann, der Rest verschwand. Der
       * Export-Dialog konnte deshalb gar nicht sagen, dass er auf einen von
       * mehreren Artikeln bucht — die Information war zu diesem Zeitpunkt
       * nicht mehr da. Sie wird jetzt aufgehoben.
       */
      mergedEquipmentIds?: string[]
    }
  >
  /** Rentman project ID currently linked to this cable planner project. */
  rentmanProjectId?: string
  /** Human-readable name of the linked Rentman project. */
  rentmanProjectName?: string
  /** #597 — Verknüpfte NetBox-Quelle. Wird beim Import gesetzt und vom
   *  „Aktualisieren"-Button wiederverwendet, damit der Nutzer Instanz und
   *  Site/Rack nicht erneut auswählen muss. */
  netboxSourceUrl?: string
  netboxScope?: 'site' | 'rack'
  netboxScopeId?: number
  netboxScopeName?: string
  /** ISO-Zeitpunkt des letzten NetBox-Imports/Abgleichs. */
  netboxLastSyncAt?: string
  /** Auto-Kabelnummerierungs-Schema. Undefined = noch nie konfiguriert
   *  (Defaults siehe `DEFAULT_CABLE_NUMBERING` in `lib/cableNumbering`). */
  cableNumbering?: CableNumberingScheme
  /** #412 — Label der zuletzt festgeschriebenen Revision. Wird beim
   *  Festschreiben gesetzt und im PDF-Titelblock als „Revision" gestempelt. */
  revision?: string
  /** #350 — Längen-Schätzung aus Canvas-Geometrie. */
  lengthEstimation?: LengthEstimationScheme
  /** Festinstallation — Standort/Adresse der Anlage (Übergabe-Doku). */
  siteAddress?: string
  /**
   * Bedarf 85 — was die Haus-IT auf das Anforderungsblatt geantwortet hat.
   *
   * Liegt am Projekt und nicht am Gerät: die Frage ist eine Frage an das Haus,
   * nicht an eine Kiste. Jede Antwort trägt den Ort, für den sie gegeben wurde,
   * eingefroren beim Speichern — damit eine aus einer Vorlage mitgereiste
   * Antwort sagt, aus welchem Haus sie stammt, statt eine Genehmigung zu
   * behaupten, die es hier nie gab.
   */
  venueAnswers?: VenueAnswer[]

  /** Festinstallation — Übergabe-/Abnahme-Datum (ISO). */
  handoverDate?: string
  /** Festinstallation — wartender Dienstleister / Servicekontakt. */
  serviceProvider?: string
  /** Festinstallation — Notfall-/Servicekontakt (Telefon/E-Mail). */
  emergencyContact?: string
  /** Lager (Phase 1) — Beginn des Einsatz-/Miet-Zeitraums (ISO-Datum). Basis
   *  für die spätere projektübergreifende Verfügbarkeits-/Konflikt-Rechnung. */
  eventStart?: string
  /** Lager (Phase 1) — Ende des Einsatz-/Miet-Zeitraums (ISO-Datum). */
  eventEnd?: string
}

/** #350 — Konfiguration für die geometrische Kabellängen-Schätzung. */
export interface LengthEstimationScheme {
  /** Maßstab: wie viele Meter entsprechen 100 px Canvas-Distanz. */
  metersPer100px: number
  /** Reserve-/Slack-Aufschlag in Prozent (z.B. 15 = +15 %). */
  slackPercent: number
  /** Auf ganze Meter aufrunden (true) oder eine Nachkommastelle (false). */
  roundUp: boolean
}

export interface CanvasState {
  x: number
  y: number
  zoom: number
}

/** #871 — siehe `CablePlannerProject.cloud`. */
export interface CloudBinding {
  /** Server, auf dem das Projekt liegt (Geraetebibliothek). */
  server: string
  projectId: string
  rev: number
  syncedAt: string
}

export interface CablePlannerProject {
  metadata: ProjectMetadata
  equipment: EquipmentItem[]
  cables: Cable[]
  canvasState: CanvasState
  locations?: LocationFrame[]
  /** Hallenplan unter dem Canvas, mit Massstab. */
  grundriss?: import('./grundriss').Grundriss
  /** #984 — Hallenplan je Etage, Schluessel `etagenSchluessel(name)`. */
  etagenGrundrisse?: Record<string, import('./grundriss').Grundriss>
  /** #1381 — Plan je Rahmen (Raum/Ort), Schluessel = Rahmen-Id. Lage und
   *  Kalibrierpunkte RELATIV zur linken oberen Ecke des Rahmens, damit der
   *  Plan mit dem Rahmen wandert; lesen ueber `grundrissVon` (etagenPlaene). */
  rahmenGrundrisse?: Record<string, import('./grundriss').Grundriss>
  /** Symbole auf dem Canvas. */
  symbole?: import('./symbol').PlatziertesSymbol[]
  /** Eigene Symbol-Definitionen dieses Projekts (importiert, per KI erzeugt).
   *  Reisen in der Datei mit, damit der Plan auf einem anderen Rechner
   *  dieselben Zeichen zeigt. */
  symbolDefs?: import('./symbol').SymbolDef[]
  /** #911 — die Etagen, von unten nach oben. Siehe `Floor`. */
  floors?: Floor[]
  /**
   * Der Intercom-Slot (E-2, Schritt 1).
   *
   * HIER STAND `greengoConfig?: GreenGoConfig` — die Konfiguration EINES
   * Herstellers als Wahrheit des Projekts. Wer die Anlage bei Riedel oder
   * Clear-Com aufbaute, fing damit bei null an, obwohl der fachliche Inhalt
   * derselbe ist: welche Konferenzen es gibt, wer auf welcher spricht, wer
   * nur mithoert, welche Konferenz auf welcher Taste liegt.
   *
   * Seit E-2 fuehrt das Projekt den herstellerneutralen Slot, und
   * `GreenGoConfig` ist seine Ausgabe-Projektion (`lib/intercomPlan.ts`).
   * Alte Projekte werden beim Laden umgestellt — siehe `healProjectPositions`.
   *
   * Was der Slot NICHT traegt: alles, was der Plan schon weiss. Geraet, Port
   * und Rolle stehen dort als Verweis ueber `equipmentId` und nie als Kopie
   * (ADR-001).
   */
  intercom?: IntercomPlan
  /**
   * Die Auskunft des GEBAEUDES, gegen die geplant wurde
   * (`larszu-facility-planner` Issue #2).
   *
   * Sie kommt als `.avfacility`-Datei herein und wird hier MITGESPEICHERT —
   * nicht, weil der Plan das Haus verwaltet, sondern damit ein Plan von
   * gestern noch sagen kann, worauf er sich stuetzte. Zwischen Export und
   * Aufbau kann der Betreiber eine Dose stillgelegt haben; `gelesenAm` und
   * `quelle` machen den Stand nachvollziehbar, statt ihn als heutigen
   * Zustand auszugeben.
   *
   * Niemand aendert sie direkt. Fuehrt das Projekt das Gebaeude selbst
   * (`gebaeude`, #1374), ist sie dessen Ableitung.
   */
  hausAuskunft?: HausAuskunft
  /**
   * Das GEBAEUDE selbst, wenn dieses Projekt es fuehrt (#1374 — der
   * lz-facility-planner ist hier aufgegangen): Etagen, Raeume,
   * Anschlusspunkte, Verteilungen, Stromkreise, Klinken, Hausstrecken,
   * Trassen, Schaltstellen, Maengel.
   *
   * Traegt das Projekt ein Gebaeude, ist `hausAuskunft` daraus ABGELEITET
   * (`haus/uebernahme.ts`) und wird nicht daneben gepflegt. Ohne Gebaeude
   * bleibt `hausAuskunft` die eingelesene Abschrift wie bisher.
   */
  gebaeude?: Gebaeude
  /**
   * Objekte des Raummodells (Epic #1404, #1406): Traversen, Podeste, Racks ...
   * mit Lage in Metern und hoechstens einem `traegerId`. Optional; beim Laden
   * geheilt (`lib/raumHeilung.ts`).
   */
  raumObjekte?: import('./raum').RaumObjekt[]
  /** Rigging-Grenzwerte dieses Projekts (#1407); fehlt ein Wert, gilt die Voreinstellung 80 % / 1,2. */
  riggingGrenzen?: { gelbSchwelle?: number; dynamikfaktor?: number }
  /**
   * Die LZ Camera Bridge dieses Raums — der Prozess, der die PTZ-Koepfe
   * faehrt, die Mischer schaltet und die Livebilder liefert. Eine Adresse je
   * Projekt: die Bruecke steht bei den Kameras, nicht bei jedem Geraet.
   */
  cameraBridge?: { host: string; port: number }
  /** v7.9.3 — Aufbau-Status: welche Ports / Kabel der Field-Tech bereits
   *  physikalisch gesteckt hat. Wird vom Mobile-Viewer (handy.html) via
   *  POST /checks zurückgespielt und im Haupt-Canvas als kleines Häkchen
   *  am Port angezeigt. Port-Key: `${deviceId}|${portId}`, Cable-Key:
   *  Cable-ID. Optional damit alte Projekte beim Laden nicht crashen. */
  checkState?: {
    ports: Record<string, boolean>
    cables: Record<string, boolean>
    /** B-9 — WANN dieser Stand hereinkam (ISO). Gesetzt von `setCheckState`,
     *  also in dem Moment, in dem der Desktop die Meldung des Handys
     *  entgegennimmt.
     *
     *  Das ist nicht die Sekunde, in der jemand auf der Leiter getippt hat —
     *  die kennt dieser Plan nicht und soll sie auch nicht behaupten. Es ist
     *  der fruehestmoegliche Zeitpunkt, den er WEISS, und genau darum steht
     *  er hier: das As-built-Blatt verlangt zu jeder Ablesung einen
     *  Zeitpunkt, und ein Haken ohne Zeitpunkt ist keine Ablesung, sondern
     *  eine Behauptung (`lib/asBuilt.ts`).
     *
     *  Optional und OHNE Default in `healProjectPositions`: eine Zeit zu
     *  erfinden waere schlimmer als keine zu haben. Ein Projekt aus der Zeit
     *  vor diesem Feld hat Haken, deren Alter niemand kennt — und das
     *  As-built-Blatt sagt dann „nicht nachgesehen" statt „stimmt". */
    receivedAt?: string
  }
  /** v7.9.3 — Lock-Status des Projekts:
   *   - 'editing' (Default): voll bearbeitbar
   *   - 'finalized': "Planung abgeschlossen", Canvas read-only,
   *     kann vom Planer wieder auf 'editing' zurückgesetzt werden
   *   - 'viewer': permanent read-only (entstanden durch Import einer
   *     .cpviewer-Datei); nur Annotations können hinzugefügt werden */
  mode?: 'editing' | 'finalized' | 'viewer'
  /** v7.9.3 — Anmerkungen von externen Reviewern (z.B. Freelancer beim
   *  Aufbau). Werden im Viewer-Modus erstellt und können vom Planer
   *  zurück ins Original gemerged werden. */
  annotations?: ProjectAnnotation[]
  /** v7.9.3 — Im Viewer-Modus gespeicherter Reviewer-Name. Wird beim
   *  Öffnen der .cpviewer-Datei einmalig abgefragt und ist Author für
   *  alle in dieser Session erstellten Anmerkungen. */
  viewerSession?: {
    author: string
    startedAt: string
  }
  /** #412 — Benannte Projekt-Stände (Revisionen/Snapshots). Jede Revision
   *  hält einen vollständigen Snapshot des Plans, sodass ein früherer Stand
   *  wiederhergestellt werden kann. Optional → alte Projekte laden sauber. */
  revisions?: ProjectRevision[]
  /** #1464 — Abnahmen für feste Revisionen (Crew-Bestätigung, Kundenfreigabe). */
  abnahmen?: import('../lib/abnahmeFreigabe').Abnahme[]
  /** #1382 — Laufender Umbau: welche zwei Revisionen Ist und Soll halten und
   *  welcher Stand gerade offen ist. Fehlt, wenn kein Umbau läuft. Siehe
   *  docs/konzept-ist-soll-umbau.md. */
  umbau?: UmbauZeiger
  /** #871 — Verbindung zu einem Cloud-Projekt. Nur gesetzt, wenn jemand das
   *  Projekt ausdruecklich in die Cloud gelegt hat. `rev` ist der Stand, auf
   *  dem die lokale Datei beruht — Grundlage fuer die Konfliktpruefung. */
  cloud?: CloudBinding
  /** Festinstallation — attribuiertes Änderungsprotokoll (MAC/IMACD). Jede
   *  Move/Add/Change/Service-Aktion landet hier mit wer/was/wann, sodass der
   *  Plan ein nachvollziehbares lebendes Dokument bleibt. Optional → alte
   *  Projekte heilen zu []. */
  changelog?: ChangeLogEntry[]
  /** Feld-Rückkanal — vom Mobile-Companion/Viewer gemeldete, noch nicht
   *  übernommene Änderungen (Längen-Korrektur, Problem-Meldung …). Der
   *  Planer übernimmt/verwirft sie am Desktop; beim Übernehmen wandert die
   *  Änderung ins `changelog`. Optional → alte Projekte heilen zu []. */
  pendingChanges?: PendingChange[]
  /** Festinstallation — Anhänge neben dem Projekt (Messprotokolle,
   *  Herstellerunterlagen, Konfig-Sicherungen). Nur Verweise; die Dateien
   *  liegen in `Anhaenge/`. Optional → leer heilt zu `undefined`. */
  anhaenge?: import('./anhang').ProjektAnhang[]
  /** .avplan-Passthrough — fremde Domaenen (geteilter Raum + Kamera- + Licht-
   *  Planung), die der Cable-Planner nicht bearbeitet, aber verlustfrei sowohl
   *  in der gemeinsamen .avplan als auch im eigenen Projektfile aufbewahrt,
   *  damit beim App-uebergreifenden Austausch nichts verloren geht. Optional. */
  /**
   * Fremde `.avplan`-Domaenen, die diese App nicht selbst bearbeitet, hier
   * aber aufbewahrt, damit sie ein natives `.cp`-Speichern ueberleben.
   *
   * `unknownDomains` sind Slots, die das FORMAT nicht benennt — eine
   * kuenftige Audio- oder Rigging-Domaene, eine App, die es noch nicht gibt.
   * Sie werden beim Import ausdruecklich abgefragt (siehe
   * `lib/unknownDomainsDialog`) und standardmaessig unveraendert
   * mitgefuehrt; vorher gingen sie in jeder Richtung still verloren.
   */
  avForeign?: {
    venue?: unknown
    cameras?: unknown
    lighting?: unknown
    unknownDomains?: Record<string, unknown>
  }
  /** Drum-Mikrofonierung — visuelles Schlagzeug mit platzierten Mikrofonen.
   *  Optional → alte Projekte laden sauber. Verlustfrei in der .avplan. */
  drumKit?: import('./drumKit').DrumKitPlan
  /** Wireless-Rig — Funkstrecken-Kanalplan (Body + Kapsel/Headset + Frequenz).
   *  Optional → alte Projekte laden sauber. Verlustfrei in der .avplan. */
  wirelessRig?: import('./wirelessRig').WirelessRigPlan
  /**
   * Bedarf 114 — wer traegt in WELCHER Vorstellung welche Strecke.
   *
   * Getrennt vom `wirelessRig`, und das ist der ganze Punkt: der Rig-Plan
   * gehoert der PRODUKTION (Kanal, Sender, Kapsel, Frequenz), die Zuordnung
   * der VORSTELLUNG. Der Beleg nennt sie „the only audio artefact that
   * recurs per performance rather than per production". Beides in ein Objekt
   * zu legen hiesse, den Kanalplan je Vorstellung zu kopieren — und die
   * Kopien laufen auseinander, sobald jemand am Plan etwas aendert.
   *
   * Optional → alte Projekte heilen zu einem leeren Plan.
   */
  micPlot?: import('./micAssignment').MicPlot
  /**
   * Bedarf 10 — der GELESENE Ablauf plus die Zuordnung „welche Position macht
   * in welchem Abschnitt was".
   *
   * Der Ablauf gehoert der Redaktion, nicht diesem Programm — der Bedarf sagt
   * ausdruecklich „do not build a rundown editor". Was hier steht, ist die
   * Kopie mit ihrer Herkunft (`source`, `revision`, `importedAt`) plus die
   * Zuordnung, die kein Ablauf-System kennt, weil es die Kamerapositionen
   * nicht kennt. Begruendung im Kopf von `types/rundown.ts`.
   *
   * Optional → alte Projekte laden sauber. `undefined` heisst „kein Ablauf
   * eingelesen" und ist etwas anderes als ein Ablauf ohne Abschnitte.
   */
  rundown?: import('./rundown').RundownPlan
  /** ADR-001 — Signalquellen als Rollen („Kamera 1"), an denen die Anker
   *  haengen, die keine Runtime besitzt (heute: die TSL-UMD-Adresse). Geraete
   *  verweisen ueber `EquipmentItem.sourceIdentityId` darauf. Optional → alte
   *  Projekte heilen zu []. */
  sourceIdentities?: import('./sourceIdentity').SourceIdentity[]
  /** Bedarf 105 — das Tally JE POSITION: ueber welchen Weg es kommt, wo die
   *  Lampe sitzt, und was bei der letzten Sichtpruefung zu sehen war. Haengt
   *  an der Rolle und nicht am Geraet, weil die Lampe am Platz haengt.
   *  Optional -> alte Projekte heilen zu []. Ein Datensatz ohne passende
   *  Rolle wird beim Laden verworfen: er zeigte ins Leere und saehe auf dem
   *  Blatt aus wie eine gepruefte Position. */
  tallyPositions?: import('./tallyPosition').TallyPosition[]
  /** B-42 — die Sichtpruefungen vom Pruefbild-Rundgang: was jemand VOR DEM
   *  MONITOR gesehen hat. Sie stehen im Projekt und nicht im fluechtigen
   *  `patternStore`, weil sie ein BELEG sind: Zeitpunkt, Pruefer, Ergebnis —
   *  die Antwort auf „habt ihr das abgenommen?". Dieselbe Einordnung wie
   *  `TallyCheck`. Die WAHL der Pruefquelle ist dagegen ein Vorgang und
   *  bleibt draussen. Optional -> alte Projekte heilen zu []; ein Datensatz
   *  auf ein geloeschtes Geraet wird beim Laden verworfen, weil er sonst als
   *  gepruefter Ankunftsort im Blatt staende. */
  patternChecks?: import('./patternCheck').PatternCheck[]
  /** B-42 Inkrement 3 — die EINGRIFFE: welcher Kreuzpunkt wurde wann und von
   *  wem an eine laufende Kreuzschiene geschickt. Weder Rechnung noch
   *  Beobachtung, sondern etwas Getanes — und deshalb ein Beleg, der die
   *  Sitzung ueberlebt (das Ereignis-Protokoll tut das nicht). Sie aendern
   *  `videohubRouting.planned` NICHT: der Plan ist die Absicht, der Hub ein
   *  Zustand, und sie gleichzuziehen machte die Abweichung unsichtbar
   *  (ADR-001). Optional -> alte Projekte heilen zu []. */
  hubSwitches?: import('./hubSwitch').HubSwitch[]
  /** B-45 — die Farbnormen, die fuer DIESE Anlage gelten. Eingebaut sind
   *  KEINE: die deutsche Neuinstallation, die aeltere Farbgebung und die
   *  nordamerikanische Zuordnung sind drei verschiedene Saetze, und welcher
   *  gilt, steht nicht im Programm. Eine geratene Vorgabe saehe wie eine
   *  gepruefte Angabe aus und faerbte jede Ader — an einer Stelle, an der
   *  jemand mit Strom arbeitet. Jede Norm traegt ihre `herkunft` im Klartext
   *  (dieselbe Regel wie bei den Protokoll-Vorlagen, Invariante 18).
   *  Optional -> alte Projekte heilen zu []. */
  /** E-23 — ob und wo dieses PROJEKT auf OSC lauscht. Aus als Vorgabe, und
   *  je Projekt: eine App-weite Einstellung erbte ein zweites Projekt mit,
   *  und dann lauschte ein Port, den fuer dieses Projekt niemand wollte. */
  oscLauscher?: import('./showControl').OscLauscherConfig
  /**
   * #875 — die verfuegbaren Lagerlaengen je Kabeltyp.
   *
   * Sie stehen am PROJEKT und nicht im Lager: ADR-006 hat den Bestand in ein
   * eigenes Werkzeug ausgelagert, und der Planer soll kein Lager-Modell
   * bekommen. Was hier steht, ist die Angabe „mit diesen Trommeln fahren wir
   * diese Produktion" — von Hand gepflegt oder spaeter uebernommen.
   * Optional -> alte Projekte heilen zu [].
   */
  cableStock?: CableStockEntry[]
  /**
   * #1178 — lichter Innendurchmesser (mm) des Rohrs/Kanals je Trasse, nach
   * dem Trassennamen (`Cable.pathway`). Fehlt der Eintrag, gibt es fuer die
   * Trasse keinen Fuellgrad — nur Buendeldurchmesser und Querschnitt.
   */
  pathwayDuctMm?: Record<string, number>
  /** #1458 — Kabelwege (Polylinien mit Hoehe je Stuetzpunkt), von Kabeln ueber
   *  `Cable.kabelwegId` genutzt. Optional; fehlt = keine. */
  kabelwege?: Kabelweg[]
  /**
   * #881 — die Panel-TYPEN, mit denen dieses Projekt rechnet.
   *
   * Sie stehen am Projekt und nicht app-weit: welche Kacheln im Haus liegen,
   * ist eine Angabe der Produktion, und ein zweites Projekt erbte sie sonst
   * mit. Optional -> alte Projekte heilen zu [].
   */
  ledPanelTypes?: import('./ledWall').LedPanelType[]
  /**
   * #881 — die geplanten LED-Waende. Jede verweist auf ihren Typ und traegt
   * die ANZAHL, nie die Masse: die stehen am Typ (ADR-001).
   * Optional -> alte Projekte heilen zu [].
   */
  ledWalls?: import('./ledWall').LedWall[]
  /**
   * #884 — Fotos zur Dokumentation. Vom Planer aus aufgenommen oder vom
   * Handy hereingeschickt.
   *
   * EINE Liste am Projekt, und die Fotos zeigen ueber `zeigtAuf` auf Geraet
   * oder Kabel (ADR-001). Am Geraet gespeichert waeren sie beim Kopieren
   * mitkopiert, und der Abgleich mit dem Kollab-Modell (`projectCrdt`
   * spiegelt Geraete als GANZE Objekte) schoebe bei jeder Beruehrung des
   * Geraets das Bild ueber die Leitung.
   *
   * Die Bilddaten stehen NICHT in der Sicherungskopie im Browser — die
   * Rechnung dazu steht in `lib/fotoMasse.ts`. Optional -> alte Projekte
   * heilen zu [].
   */
  fotos?: import('./foto').Foto[]
  /**
   * #1359 — wohin Norden auf dem Plan zeigt, in Grad im Uhrzeigersinn von
   * Plan-oben (90 = Norden rechts). Fehlt = oben. Dieselbe Konvention wie
   * `avplan/scene3d/sonne.ts` und der light-planner.
   */
  nordDeg?: number
  /**
   * #1357 — das IFC-Modell, als halbtransparente Huelle im Gebaeude 3D.
   * Nur der Verweis (Pfad relativ zur Projektdatei), nie der Inhalt: ein
   * Architektenmodell hat 20–500 MB. Siehe `types/ifcModell.ts`.
   */
  ifcModell?: import('./ifcModell').IfcModellVerweis
  /** #1356 — Maengel und Notizen am Ort (`types/notiz.ts`). */
  notizen?: import('./notiz').Notiz[]
  /**
   * #880 — Berichts-Vorlagen, die mit DIESEM Plan reisen.
   *
   * Neben den globalen in den Einstellungen: „so sieht die Ziehliste dieser
   * Produktion aus" gehoert in die Plandatei, „so sieht meine Ziehliste aus"
   * in die Installation. Optional -> heilt zu [].
   */
  berichtsvorlagen?: import('./bericht').Berichtsvorlage[]
  /**
   * #873 — was ueber den MCP-Server am Plan geaendert wurde.
   *
   * Im Projekt und nicht in den Einstellungen: wer die Datei weitergibt, gibt
   * mit, was daran nicht von Hand entstanden ist. Gedeckelt auf 50 Zeilen.
   * Optional -> heilt zu [].
   */
  mcpLog?: import('./mcpLog').McpEintrag[]
  farbnormen?: import('./conductor').Farbnorm[]
  /**
   * #885 — die Polaritaets-Methoden dieser Anlage (TIA-568 A/B/C …).
   *
   * Eingebaut ist KEINE, und das ist eine Entscheidung: die Begruendung in
   * voller Laenge im Kopf von `types/fiber.ts`. Wie bei den Farbnormen wird
   * eine GEWAEHLT und traegt ihre Herkunft. Optional -> heilt zu [].
   */
  polaritaetsnormen?: import('./fiber').Polaritaetsnorm[]
  /** #885 — welche der Methoden fuer dieses Projekt gilt. Ohne sie bleibt
   *  die Polaritaet ungeprueft, und der Plan-Check sagt das. */
  polaritaetsnormId?: string
  /** B-45 — die Anschluss: welche Leitungen zusammen einen Anschluss bilden
   *  und welche Leiter er haben MUSS. Powerlock zieht man je Leiter einzeln;
   *  ein 400-A-Anschluss sind fuenf Leitungen. Ohne das `soll` koennte die
   *  Pruefung nur zaehlen, was da ist, und nie merken, dass die vierte fehlt
   *  — und genau dieser Fehler muss auffallen. Optional -> heilt zu []. */
  anschlussListe?: import('./conductor').Anschluss[]
  /** Bedarf 116 — die Segmente: welche VLAN wofuer da ist, welche Zeit darin
   *  laeuft und wie man hineinkommt. Die VLAN-Id steht seit Bedarf 19/24 an
   *  jeder Schnittstelle; hier bekommt sie eine Bedeutung. Optional -> alte
   *  Projekte heilen zu []. Ein Segment mit einem Gateway-Zeiger ins Leere
   *  verliert den Zeiger beim Laden: er saehe auf dem Blatt aus wie ein Weg
   *  hinein. */
  networkSegments?: import('./networkSegment').NetworkSegment[]
  /** Bedarf 20 — die schichtbaren Adressbereiche: der stehende Plan des
   *  Wagens und die Ueberlagerung des Hauses. Sie sagen, WOHIN eine Adresse
   *  gehoert; vergeben wird trotzdem nichts von allein (siehe
   *  `types/addressTemplate.ts`). Optional -> alte Projekte heilen zu [].
   *  Ein Bereich ohne rechenbaren CIDR wird beim Laden verworfen: er ist kein
   *  Bereich, und jede Pruefung muesste ihn sonst einzeln ueberspringen. */
  addressLayers?: import('./addressTemplate').AddressLayer[]
  /** Initiative 9 — die Ausspielung: wohin gesendet wird, mit welchen
   *  Parametern, und welcher Weg der Ausweichweg ist. Optional → alte
   *  Projekte heilen zu []. **Ohne Stream-Keys** — die liegen im
   *  OS-Schluesselbund, siehe `types/delivery.ts`. */
  deliveryDestinations?: import('./delivery').DeliveryDestination[]
  /**
   * Bedarf 90 — die Antwort auf „wo liegt die unabhängige Archiv-Aufzeichnung
   * und wovon ist sie getrennt".
   *
   * Am Projekt und nicht am Ziel: die Archiv-Kopie gehört der Show, nicht
   * einer einzelnen Ausspielung. Zwei Ziele teilen sich dieselbe Aufzeichnung.
   */
  archiveRecording?: import('./delivery').ArchiveRecording
  /**
   * Bedarf 88 — die Angaben zur Veranstaltung (Titel, Beschreibung, Beginn,
   * Sichtbarkeit, Vorschaubild) einmal, plus die ausdrücklichen Abweichungen
   * je Ziel.
   *
   * Am Projekt und nicht am Ziel: der Bedarf ist „entered ONCE and reconciled
   * across platforms". Ein Feld je Ziel wäre genau das Retippen, das eine
   * ganze Produktkategorie als Kaufgrund verkauft.
   */
  eventMetadata?: import('./eventMetadata').EventMetadataPlan
  /**
   * Bedarf 87 — der Sendebericht: was die Übertragung getan hat, soweit ein
   * Mensch es aufgeschrieben hat.
   *
   * Ausdrücklich KEINE Telemetrie. Der Bedarf zieht die Grenze selbst
   * („not live telemetry capture"), und jede Zeile trägt deshalb ihre
   * Herkunft — siehe `types/transmissionRecord.ts`.
   */
  transmissionRecord?: import('./transmissionRecord').TransmissionRecord
  /**
   * Bedarf 79 — der Vergleich Plan gegen Ist: Kostenpositionen mit Schätzung
   * und Ist-Wert, plus Währung und Toleranz.
   *
   * KEINE Projektsumme. Sie wird gerechnet (`costTotals`), nicht gespeichert —
   * eine gespeicherte Summe ist genau der Defekt aus dem Beleg
   * (frappe/erpnext#34127): sie wird einmal eingetippt, die Positionen wandern
   * weiter, und ab da widersprechen sich zwei Zahlen im selben System.
   */
  costPlan?: import('./costLines').CostPlan
  /**
   * Bedarfe 40/41/42/83 — die Crew-Seite dieses Jobs: Saetze, Schichten,
   * Auslagen und die festgehaltenen Zusagen.
   *
   * IM PROJEKT UND NICHT IM LAGER-STORE: sie gehoert zu diesem Job, faehrt
   * mit ihm per Mail und muss beim Empfaenger aufloesbar sein — dieselbe
   * Begruendung wie beim Kostenplan. Und wie dort steht hier KEINE Summe: die
   * rechnet `labourCost`, minutenweise, an genau einer Stelle.
   */
  crewPlan?: import('./labour').CrewPlan
  /**
   * Bedarf 74 — die Namensregel dieses Projekts (Rolle-Ort-Nummer).
   *
   * Am Projekt und nicht in den App-Einstellungen: eine Namenskonvention
   * gehört der Show und reist mit ihr. Zwei Trucks derselben Firma benennen
   * verschieden, und die Datei muss beim Empfänger dieselben Namen ergeben
   * wie beim Absender.
   */
  namingScheme?: import('./namingScheme').NamingScheme
  /**
   * Bedarf 100 — das Namensschema der Aufzeichnungen samt Take-Nummer.
   *
   * Aus demselben Grund am Projekt wie `namingScheme`: die Take-Nummer
   * gehoert der Show. Der Schaden aus dem Beleg ist gerade, dass sie an
   * zehn bis sechzehn Deck-Konfigurationsseiten einzeln hochgezaehlt wird —
   * eine Nummer je Rechner oder je Geraet baute ihn nach.
   */
  recordNaming?: import('./recordNaming').RecordNamingScheme
  /**
   * Bedarf 72 — der Multicast-Adressplan: aus welchem Pool vergeben wird und
   * welche Gruppe welcher Sende-Port belegt.
   *
   * Nur die VERGABEN stehen hier. Welche Flüsse es gibt, leitet
   * `collectFlows` aus dem Kabelgraph ab — ein zweites Feld dafür wäre ab dem
   * ersten umgesteckten Kabel falsch. Die Adresse dagegen muss stehen
   * bleiben: sie ist verteilt worden, und eine, die sich beim nächsten Öffnen
   * neu berechnet, sieht aus wie die alte und ist es nicht.
   */
  multicast?: import('./multicast').MulticastConfig
  /**
   * Bedarf 89 — das Sicherheitsnetz: Schwellen, Szenennamen, welches Ziel
   * geschützt wird, und wo der Wächter läuft.
   *
   * Am Projekt und nicht am Ziel: die Szenenliste des Encoders und die
   * Maschine, auf der der Wächter steht, gelten für die ganze Show. Ein Feld
   * je Ziel müsste sie vervielfachen — und der Namensabgleich verglich dann
   * gegen die falsche Kopie.
   */
  fallback?: import('./fallback').FallbackPlan
}

/** #412 — Ein festgeschriebener Projekt-Stand. */
export interface ProjectRevision {
  id: string
  /** Kurzes Label wie "A", "B", "Rev 2" oder "As-Built". */
  label: string
  /** Freitext-Notiz: was sich gegenüber dem vorigen Stand geändert hat. */
  note: string
  createdAt: string
  /** Markiert diese Revision als As-Built (gebauter Endzustand). */
  asBuilt: boolean
  /** #1382 — Arbeitsstand eines laufenden Umbaus. Anders als eine gewöhnliche
   *  Revision wird ihr Snapshot beim Umschalten Ist/Soll fortgeschrieben. */
  stage?: UmbauStand
  /** Vollständiger Snapshot des Plans zum Zeitpunkt des Festschreibens.
   *  Enthält selbst KEINE `revisions` (kein rekursives Wachstum). */
  snapshot: RevisionSnapshot
}

/** Der in einer Revision gespeicherte Plan-Stand (Project ohne `revisions`). */
export type RevisionSnapshot = Omit<CablePlannerProject, 'revisions'>

/** #1382 — Die beiden Stände eines Umbaus. */
export type UmbauStand = 'ist' | 'soll'

/** #1382 — Zeiger auf einen laufenden Umbau (Ist/Soll). */
export interface UmbauZeiger {
  istRevisionId: string
  sollRevisionId: string
  /** Welcher Stand gerade der offene Plan ist. */
  offen: UmbauStand
  /** Gesetzt, wenn der Umbau einen Raum betrifft statt den ganzen Plan. */
  locationId?: string
  startedAt: string
}

/** v7.9.3 — Anmerkung eines Reviewers an einem Canvas-Element. */
export interface ProjectAnnotation {
  id: string
  author: string
  createdAt: string
  text: string
  status: 'open' | 'built' | 'resolved'
  anchor:
    | { type: 'device'; deviceId: string }
    | { type: 'port'; deviceId: string; portId: string }
    | { type: 'cable'; cableId: string }
    | { type: 'free'; x: number; y: number }
}
