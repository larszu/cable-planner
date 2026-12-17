// ---------------------------------------------------------------------------
// ADR-005 Design-Frage 2 — Modell- oder Instanz-Eigenschaft?
//
// DIE FRAGE. Die Template-Rekonstruktion trug 22 der 97 Felder von
// `EquipmentItem` und liess 75 liegen. Der ADR nennt den Schaden: die
// Modell-Gruppe laeuft in Stuecklisten weiter, „eine falsche Zuordnung
// propagiert still falsche Preise".
//
// DIE ANTWORT DES EIGENTUEMERS: *„Alle Modell-Eigenschaften sollten in allen
// Plaenen immer den Geraeten zugeordnet sein — egal ob in der Anwendung
// abgefragt oder nicht."* Ein Template IST ein Geraetetyp (ADR-002), also
// gehoert jede Modell-Eigenschaft hinein, auch die, die keine Maske heute
// zeigt.
//
// DER WIDERSPRUCH, DEN DAS AUFGEDECKT HAT. Die Codebasis enthielt bereits das
// richtige Urteil — an einer anderen Stelle. `healRentmanLibraryFromProject`
// in `projectStore.ts` schreibt seit jeher:
//
//   „Bewusst NICHT uebernommen: ipAddress, macAddress, username, password,
//    gateway, vlans und die uebrige Netz-Identitaet. Die beiden anderen
//    Rekonstruktionen tragen sie, aber eine Library-Vorlage mit fest
//    eingebauter IP erzeugt beim zweiten Herausziehen einen Adresskonflikt."
//
// Genau dieselben Felder traegt `templateFromEquipment` mit. Zwei
// Rekonstruktionen desselben Programms, zwei entgegengesetzte Urteile.
//
// WAS DIESE DATEI TUT UND WAS NICHT. Sie klassifiziert alle 97 Felder und
// macht daraus die Liste, die die Rekonstruktion tragen MUSS. Sie entfernt
// NICHTS, was heute mitgeht: die Netz-Identitaet in Templates ist der
// Ausroll-Nutzen, den Design-Frage 5 ausdruecklich als echt bezeichnet und
// mit „beim Export fragen" beantwortet hat. Ihn hier nebenbei wegzunehmen
// waere dieselbe Sorte Nebenbei-Entscheidung, die der Kommentar oben
// zurueckgewiesen hat.
// ---------------------------------------------------------------------------

/** Gehoert dem Geraete-MODELL: bei jedem Exemplar dieses Typs gleich. */
export const MODEL_FIELDS = [
  // Identitaet des Typs
  'name',
  'shortName',
  // #1188 — reist mit dem Kurznamen: ein vergebener „CAM 101" in einer
  // Vorlage bleibt so als vergeben erkennbar und wird neu nummeriert.
  'shortNameAuto',
  'subtitle',
  'category',
  'deviceTypeId',
  'categoryProps',
  'libraryRef',
  // Bedarf 19 — wofuer die Adresse in den Alt-Feldern da ist. Ein
  // Datenblatt-Fakt ueber den TYP („dieser Anschluss ist der
  // Dante-Sekundaerweg"), nicht ueber dieses Exemplar; die Adresse selbst
  // steht unten bei den Instanz-Feldern.
  'primaryInterfaceRole',
  'flowLimit',
  'netboxPath',
  'manufacturerUrl',
  // #1063 — Steuerprotokolle sind ein Datenblatt-Fakt ueber den TYP.
  'controlInterfaces',
  // Der Beleg gehoert zum TYP: er sagt, woher die Angaben dieses Modells
  // stammen (Datenblatt, Katalog, oder — der Fall, der ihn noetig machte —
  // ein Modell, das aus dem Geraetenamen geraten hat).
  'specSource',

  // Bestueckung
  'inputs',
  'outputs',
  'portsUnknown',
  'modes',
  // #1393 — Kartenrahmen und Karte: Slots, Budget und die gesteckten Karten
  // gehen mit den Ports, die sie erzeugen (types/kartenrahmen.ts).
  'kartenrahmen',
  'karte',

  // Rolle im Signalfluss — Eigenschaft des Geraets, nicht des Exemplars
  'isConverter',
  'isDistributionAmp',
  'isPatchPanel',
  // #879 — die Frontplatte: Art, Setz-Raster, Streifenhoehe. MODELL und
  // nicht Exemplar, und zwar aus demselben Grund wie `inputs`/`outputs`
  // darueber: die LAGE jedes Steckers steht in den Ports, und die stehen
  // schon im Modell. Beides zu trennen hiesse, eine in die Bibliothek
  // gelegte Wanddose ohne ihre Bohrungen wiederzubekommen.
  'frontplatte',
  // B-46 — die Adapter-Angaben. MODELL und nicht Exemplar: ein
  // „Micro-HDMI auf HDMI, einweg, passiv" ist in jedem Plan derselbe. Die
  // Angaben ins Exemplar zu legen hiesse, sie bei jedem Herausziehen aus
  // der Bibliothek neu eintragen zu muessen — und wer das vergisst, bekommt
  // `unbekannt` und damit keinen Befund dort, wo einer hingehoert.
  'adapter',
  // B-46 — was das Geraet erklaertermassen kann („DisplayPort Alternate
  // Mode"). Ebenfalls MODELL: jedes Exemplar desselben Rechners kann
  // dasselbe. Genau deshalb ist es in der Bibliothek EINMAL einzutragen und
  // gilt dann fuer jedes Geraet, das daraus entsteht.
  'kann',
  // B-47 — das Formatprofil. MODELL: jedes Exemplar desselben Monitors nimmt
  // dieselben Formate an. Genau deshalb wird es in der Bibliothek EINMAL
  // eingetragen — samt Herkunft — und gilt fuer jedes Geraet daraus. Im
  // Exemplar muesste man es bei jedem Herausziehen neu eintragen, und wer das
  // vergisst, bekommt „nicht erklaert" statt der Angabe, die es schon gab.
  'senkenprofil',
  // DMX — die MODI eines Geraetetyps. MODELL und nicht Exemplar: welche
  // Betriebsarten ein Robin MegaPointe kennt und wie viele Kanaele jede
  // belegt, ist eine Eigenschaft des Geraets, nicht dieses einen Kopfes im
  // Rig. Sie ins Exemplar zu legen hiesse, die Modusliste bei jedem
  // Herausziehen aus der Bibliothek neu einzutippen — und wer das vergisst,
  // bekommt „kein Modus" und damit keine Adresse.
  //
  // Die GEWAEHLTE Betriebsart (`dmxModusId`) steht dagegen unten bei den
  // Exemplar-Feldern: welchen Modus DIESER Kopf faehrt, entscheidet der Rig,
  // nicht der Hersteller.
  'dmxProfil',
  'tallyRole',
  'tcRole',
  'embedderRole',
  'sdiCaps',
  'atemMvConfig',
  'atemMvCapabilitiesOverride',
  'atemAudioConfig',
  'resolution',
  'displaySizeInch',

  // Mechanik
  'isRackDevice',
  'isRackShelf',
  'rackAccessory',
  'rackUnits',
  'rackHalfWidth',
  'width',
  'height',
  'widthMm',
  'heightMm',
  'depthMm',
  'weightKg',

  // Strom
  'powerConsumptionWatts',
  'powerStation',
  'powerWatts',
  'voltage',
  'currentAmps',
  'powerPhase',
  // Schaltbild (2026-09-08): Bauart im Stromkreis. MODELL und nicht Instanz —
  // dass ein Artikel ein Wechselschalter IST, ist eine Eigenschaft der Sorte
  // und steht im Katalog, nicht an dem einen verbauten Exemplar. Die
  // Klemmennummern haengen dagegen am Port, also am Exemplar; sie stehen hier
  // nicht, weil `ports` als Ganzes schon eingeordnet ist.
  'circuitKind',

  // Preise — die Gruppe, die der ADR beim Namen nennt: sie laeuft in
  // Stuecklisten weiter, eine falsche Zuordnung propagiert still falsche Zahlen
  'priceEUR',
  'rentPricePerDay',
  'rentCurrency',

  // Darstellung des TYPS (nicht des Exemplars auf dem Canvas)
  'icon',
  'imageUrl',
  'frontPanelImageUrl',
  'rearPanelImageUrl',
  'frontPanelCrop',
  'rearPanelCrop',
  'stlDataUri',
] as const

/**
 * Gehoert diesem EINEN Exemplar. Ein Template, das solche Felder traegt,
 * erzeugt beim zweiten Herausziehen einen Konflikt — bei `ipAddress` einen
 * Adresskonflikt, bei `assetTag` zwei Geraete mit derselben Inventarnummer.
 */
export const INSTANCE_FIELDS = [
  // #1355 — welcher PDU-Steckplatz dieses Exemplar versorgt: Instanz.
  'pduSlots',
  // DMX am EXEMPLAR — welcher Modus gefahren wird und wo das Geraet steht.
  //
  // Warum der Modus hier und nicht am Modell: in einem Rig laufen nicht
  // zwangslaeufig alle Koepfe desselben Typs in derselben Betriebsart. Wer
  // ihn ans Modell haengte, koennte zwei Modi im selben Plan nicht abbilden —
  // und wuerde beim Umstellen eines Geraets still alle anderen mitziehen.
  //
  // `dmxAdresseFestgesetzt` gehoert dazu: es sagt, dass ein Mensch DIESE
  // Adresse gesetzt hat. Am Modell waere das sinnlos — eine Adresse gibt es
  // nur im Plan.
  'dmxModusId',
  'dmxUniverse',
  'dmxAdresse',
  'dmxAdresseFestgesetzt',

  // An WELCHER Dose des Hauses dieses Exemplar haengt, und welche Klinke der
  // Haussteuerung es benutzt (facility Issue #2). Am Modell waere beides
  // sinnlos: „der Medienserver" haengt nirgends, DIESER Medienserver haengt
  // an der Wanddose im Foyer. Wer es ans Modell haengte, zoege beim zweiten
  // Geraet desselben Typs still die Dose des ersten mit.
  'hausPunktId',
  'hausKlinkeId',
  'id',

  // #909/#910 — die Kamera aus dem MultiCam-Plan: WELCHE es dort ist und wie
  // DIESES Exemplar eingestellt ist (Objektiv, Brennweite). Ein anderes
  // Exemplar desselben Modells steht mit anderem Objektiv an anderer Stelle.
  'multicamId',
  'multicamProjectId',
  'multicamRemoved',
  'optik',
  // camera-list v3 — die Presets gehoeren zum KOPF dieses Exemplars, nicht
  // zum Modell: zwei baugleiche PTZ an zwei Orten haben zwei Satz Presets.
  'kameraPresets',

  // Wo dieses Exemplar steht
  'x',
  'y',
  'rackInstanceId',
  'rackInstanceLabel',
  'rackInstanceStartUnit',
  'rackInternalSnapshot',

  // Wer dieses Exemplar ist
  'assetTag',
  'internalNumber',
  'serialNumber',
  // Wie die Bruecke DIESES Exemplar erreicht: Steuerweg, Firmware-Familie,
  // Port und der Slot, den der Plan ihm beim Senden gegeben hat. Instanz,
  // weil zwei Koepfe desselben Modells im selben Raum zwei Wege haben.
  'cameraControlPath',
  'cameraControlFamily',
  'cameraControlPort',
  'bridgeCameraNumber',
  // BEDARF 78 — die Einheit aus dem Bestand. Instanz, und zwar besonders
  // deutlich: sie IST das eine Exemplar. In einem Template getragen wuerde sie
  // beim zweiten Herausziehen zwei Plaetze auf dieselbe Kiste zeigen lassen --
  // genau der Befund `unit-double`, nur diesmal vom Werkzeug erzeugt.
  'inventoryUnitId',
  'qrId',
  'sourceIdentityId',
  'installStatus',
  'verifiedBy',

  // Lebenslauf dieses Exemplars
  'purchaseDate',
  'warrantyUntil',
  'maintenanceIntervalDays',
  'serviceHistory',
  'supplier',
  'ownership',
  'stockLocation',
  'packed',

  // Netz-Identitaet: pro Geraet einmalig. Steht heute trotzdem im Template —
  // siehe Kopf dieser Datei, das ist Design-Frage 5 und nicht diese hier.
  'ipAddress',
  'subnetMask',
  'macAddress',
  'gateway',
  'dnsServers',
  'vlans',
  'portVlans',
  'managementVlanId',
  'mgmtUrl',
  'firmware',
  'username',
  'password',
  // Bedarf 19 — die weiteren Schnittstellen gehoeren zur selben Netz-Identitaet
  // wie `ipAddress` darueber und aus demselben Grund hierher: eine Vorlage mit
  // fest eingebauter Dante-Sekundaeradresse erzeugt beim zweiten Herausziehen
  // zwei Adresskonflikte statt einem. Die ROLLE dagegen ist ein Datenblatt-Fakt
  // („dieser Port ist der Dante-Sekundaerweg") und steht deshalb unten bei den
  // Modell-Feldern.
  'networkInterfaces',
  'igmpQuerier',
  'groupInstance',
  // #946 — Streams tragen Adressen DIESES Exemplars (rtsp://10.0.0.5/…); aus
  // der Vorlage gezogen, zeigten zwei Kameras auf denselben Strom.
  'streams',

  // Zustand dieses Exemplars
  'activeModeId',
  'videohubRouting',
  // Die herstellerneutrale Kreuzpunkt-Tabelle gehoert zum EXEMPLAR, nicht zum
  // Modell — sie zeigt auf Anschluss-Ids DIESES Geraets. In eine Bibliothek
  // uebernommen zeigte sie auf Anschluesse, die es dort nicht gibt.
  'plannedCrosspoints',
  // #1240 — Zustand im Inneren (Kreuzpunkte, Keyer, Media-Pool) zeigt auf
  // Bausteine und Anhaenge DIESES Plans; das Profil selbst steht im Katalog.
  'switching',
  // Protokoll und Steuer-Port beschreiben, wie DIESES Geraet erreicht wird —
  // dieselbe Einordnung wie `ipAddress`. In eine Bibliothek uebernommen
  // richteten sie einen Befehl an das Exemplar, von dem abgeschrieben wurde.
  'controlProtocol',
  // S-5 — auch das ZIEL beschreibt dieses Exemplar. In eine Bibliothek
  // uebernommen machte es aus jedem daraus angelegten Geraet einen
  // Pruefstand (oder umgekehrt eine Anlage), und der Beleg loege still.
  'controlTarget',
  'controlPort',
  'controlText',
  'controlCompanion',
  // Welche ATEM-Eingaenge diesem Hub folgen, haengt an den Kabeln DIESES
  // Aufbaus — in einer Bibliothek bedeutete es nichts.
  'labelFollow',
  'notes',

  // Herkunft dieses Exemplars
  'importSource',
  'graphmlId',
  'netboxId',
  'netboxSourceUrl',
  'nmosId',
  'rentmanId',
  'rentmanRemoved',
  // #906 — vor Ort erfasst: gilt fuer DIESES Exemplar und seine Arbeitsliste.
  'erfasst',

  // Oberflaechen-Zustand am Canvas
  'nodeColor',
  'portsFlipped',
  'collapsed',
  // 2026-10-27 — wie gross der Nutzer DIESE Kachel gezogen hat. Instanz und
  // nicht Modell: dass ein Artikel 1 HE hoch ist, gehoert dem Typ; dass
  // jemand ihn in DIESEM Plan auf 150 % gestellt hat, weil dort drei Kabel
  // dicht beieinander enden, gehoert dem einen Exemplar. Am Modell getragen
  // zoege das zweite Geraet desselben Typs die Groesse des ersten still mit.
  'sizeScale',
  // #1423 — der gezogene Kasten, aus demselben Grund Instanz.
  'boxWidth',
  'boxHeight',
  'hidden',
  'favorite',
  'positionLocked',
] as const

export type ModelField = (typeof MODEL_FIELDS)[number]

/**
 * Die Modell-Eigenschaften eines Geraets herausziehen.
 *
 * `undefined` bleibt `undefined` und wird nicht zu einem Schluessel: ein
 * Template mit `priceEUR: undefined` behauptet, der Preis sei bekannt und
 * leer. `mergeDefined`-Disziplin, hier auf die Rekonstruktion angewandt.
 */
export const pickModelFields = (item: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {}
  for (const field of MODEL_FIELDS) {
    if (item[field] !== undefined) out[field] = item[field]
  }
  return out
}
