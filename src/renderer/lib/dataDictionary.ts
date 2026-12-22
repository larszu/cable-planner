// ───────────────────────────────────────────────────────────────────────────
// Das Spaltenlexikon (Bedarf 81, P2, erste Haelfte).
//
//   > Separately, PMs spend time explaining their own export columns to other
//   > people.
//
// Die Bedarfs-Datenbank nennt die Massnahme woertlich: „Ship a DATA DICTIONARY
// alongside every export […]. Cheap, and directly requested."
//
// ─── WARUM DAS LEXIKON NACH SPALTENNAME GEHT, NICHT NACH BLATT ─────────────
//
// Naheliegend waere `Record<dokument, Record<spalte, text>>`. Genau das waere
// aber die Krankheit und nicht die Kur: dann duerfte „Ziel" auf dem einen
// Blatt etwas anderes heissen als auf dem anderen, und niemand haette einen
// Ort, an dem der Widerspruch auffiele. Ein Lexikon nach NAMEN erzwingt die
// Frage: bedeutet dieses Wort ueberall dasselbe? Wo es das nicht tut, nennt
// der Eintrag beide Lesarten — statt eine auszusuchen und die andere still
// falsch zu machen.
//
// ─── DAS LEXIKON REIST MIT ─────────────────────────────────────────────────
//
// Es haengt IN der Datei, nicht daneben. Dieselbe Regel wie beim Hinweis im
// NOALBS-Geruest (Bedarf 89): die Datei geht per Mail weiter, der Satz daneben
// bleibt im Chat zurueck.
//
// Es haengt UNTER den Daten und nicht darueber, damit ein Tabellenprogramm
// die erste Zeile weiterhin als Kopfzeile liest — und es aendert den
// Dokument-STAND nicht: der wird aus `headers`/`rows` gerechnet
// (`documentFingerprint`), nicht aus den exportierten Bytes. Ein Lexikon, das
// den Stand veraenderte, meldete jedes gedruckte Exemplar als veraltet.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────

import type { CsvCell } from './csv'

/** Die Zeile, mit der der Lexikon-Block anfaengt. Erkennbar fuer Menschen und
 *  fuer den Guard, der prueft, dass er ueberhaupt drankommt. */
export const DICTIONARY_MARKER = '# Spaltenlexikon — was die Spalten oben bedeuten'

/** Was in der Bedeutungs-Spalte steht, wenn ein Wort noch nicht erklaert ist.
 *  Ein NAME statt einer leeren Zelle: „nicht beschrieben" ist ein Auftrag,
 *  eine leere Zelle sieht aus wie „braucht keine Erklaerung". */
export const UNDESCRIBED = 'nicht beschrieben'

/**
 * Spaltenname → was er bedeutet, in einem Satz.
 *
 * Kanonisches Deutsch, wie bei allen Blatt-Texten: ein Lexikon, das mit der
 * eingestellten Sprache wechselt, aenderte den Inhalt jeder exportierten
 * Datei, ohne dass sich am Plan etwas geaendert haette.
 */
export const COLUMN_GLOSSARY: Readonly<Record<string, string>> = {
  // #1467 — Waerme- und Materialbilanz je Rack (`lib/rackWaerme.ts`).
  Devices: 'Anzahl der Geräte, die diesem Rack zugeordnet sind.',
  'Power (W)': 'Summe der Leistung der Geräte im Rack in Watt. Geräte ohne Angabe zählen als 0 W.',
  'Heat (BTU/h)': 'Wärmelast des Racks: Leistung in W mal 3,412, als Näherung für die Verlustleistung.',
  'No power data': 'Geräte im Rack ohne Leistungsangabe. Ihre Wärme fehlt in der Summe.',
  'Estimated (V x A)': 'Geräte, deren Leistung aus Spannung mal Strom errechnet ist, oft ein Nennwert und keine Messung.',
  Cables: 'Anzahl der Kabel, die an mindestens einem Gerät dieses Racks enden.',
  'Cables (m)': 'Summe der Kabellängen in Metern. Kabel ohne Längenangabe zählen als 0 m.',
  'Cables leaving rack': 'Kabel, deren anderes Ende außerhalb dieses Racks liegt.',
  'Cost (EUR)': 'Summe der Gerätepreise im Rack in Euro. Geräte ohne Preis fehlen.',
  'Devices without price': 'Geräte im Rack ohne Preisangabe. Die Kosten sind dadurch eher zu niedrig.',
  // #912 — Etage und Raum je Kabelende (Ziehliste, Kabel-Schedule).
  'Von Etage':
    'Etage des Rahmens, in dem das Quellgerät liegt. Leer heißt: der Rahmen hat keine Etage oder das Gerät liegt in keinem Rahmen — nicht „Erdgeschoss“.',
  'Von Raum': 'Der Rahmen (Raum, Bereich), in dem das Quellgerät auf dem Plan liegt. Leer heißt: in keinem Rahmen.',
  'Nach Etage':
    'Etage des Rahmens, in dem das Zielgerät liegt. Leer heißt: der Rahmen hat keine Etage oder das Gerät liegt in keinem Rahmen.',
  'Nach Raum': 'Der Rahmen (Raum, Bereich), in dem das Zielgerät auf dem Plan liegt. Leer heißt: in keinem Rahmen.',
  // #1001 — Drum-Patchliste und Drum-Etiketten (`lib/drumMicing.ts`).
  Source: 'Was am Schlagzeug abgenommen wird (Kessel, Becken, Overhead), so beschriftet wie der Kanal.',
  Mic: 'Das Mikrofon an dieser Quelle. Leer heißt: noch kein Mikrofon zugeordnet.',
  Subsnake: 'Name der Subsnake am Schlagzeug, auf die der Kanal gesteckt wird.',
  Input: 'Eingang an der Subsnake. Leer heißt: der Kanal passt nicht mehr auf die Subsnake.',
  '48V': '„yes“, wenn das Mikrofon laut Datenblatt Phantomspeisung braucht.',
  Stereo: 'Kennung des Stereopaars; gleiche Kennung heißt L/R-Paar.',
  Label1: 'Große Zeile des Etiketts: Kanalnummer und Quelle.',
  Label2: 'Zweite Zeile: wohin dieses Kabelende führt.',
  // #879 — die Frontplatten-Liste (`lib/frontplattenListe.ts`). Sie geht an
  // den, der bohrt, und der hat den Plan nicht auf dem Schirm.
  Plate: 'Das Gerät, das diese Frontplatte IST — so benannt, wie es im Plan heißt.',
  Kind: 'Was für eine Platte es ist: Wandanschlussfeld, Stagebox, Rack-Blende oder sonstige — im Nachweis-Deckblatt die Art des Nachweises (Qualifikation, Versicherung, Unterweisung, Ausweis, Sonstiges).',
  'Width (mm)': 'Breite der Platte in Millimetern. Leer heißt: am Gerät ist kein Maß eingetragen.',
  'Height (mm)': 'Höhe der Platte in Millimetern. Leer heißt: am Gerät ist kein Maß eingetragen.',
  Connector: 'Der Stecker, wie er im Plan heißt — er IST ein Port des Geräts und keine Zeichnung daneben.',
  Type: 'Die Bauform des Steckers (XLR, BNC, opticalCON …).',
  'X (mm)': 'Abstand der Ausschnitt-MITTE vom linken Rand der Platte. Leer heißt: dieser Stecker hat noch keine Lage — nicht, dass er in der Ecke sitzt.',
  'Y (mm)': 'Abstand der Ausschnitt-MITTE vom oberen Rand der Platte. Leer heißt: keine Lage gesetzt.',
  'Cutout (mm)': 'Durchmesser des Ausschnitts, aus dem Dokument des Herstellers. LEER heißt „nicht angegeben“ — dieser Stecker wurde dann NICHT gegen die anderen auf Überschneidung geprüft, und das Programm rät das Maß nicht.',
  Gender: 'Stift oder Buchse, soweit am Port eingetragen. Leer heißt: nicht angegeben.',
  // Bedarf 136 — der Quittungs-Block (`lib/handoverSignature.ts`).
  Vorgang: 'Welches Bein des Ausgabe-Vorgangs quittiert wird: die Ausgabe oder die Rückgabe.',
  Datum:
    'Der Tag, auf den sich die Zeile bezieht — bei einer geleisteten Unterschrift ihr Datum, sonst der Tag der Ausgabe bzw. der Rückgabe.',
  Bemerkung: 'Was beim Unterschreiben gesagt wurde („unter Vorbehalt“, „Deckel fehlt“).',
  Unterschrift:
    'Die Strichlinie für den Stift. Sie steht nur da, wo NICHT unterschrieben ist — wo jemand quittiert hat, steht sein Name in der Spalte „Name“, und die Anwendung führt KEIN Bild der Unterschrift.',
  // Bedarf 126 — das As-Built-Blatt (`lib/asBuilt.ts`).
  Gegenstand:
    'Worum die Zeile geht — ein Gerät, ein Anschluss oder ein Ausgang, so benannt, wie er im Plan heißt.',
  'Wie geplant': 'Was der Plan für dieses Feld vorsieht. „keine Angabe“ heißt: der Plan sagt dazu nichts.',
  'Wie gebaut':
    'Was am Gerät ABGELESEN wurde. „keine Angabe“ heißt: niemand hat nachgesehen oder das Gerät hat dazu nichts gemeldet — nicht, dass es leer wäre.',
  'Abgelesen von':
    'Woher die Ablesung stammt (Netz-Scan, Mischer, Router, Vermietung, von Hand). Ohne Ablesung steht in der Urteils-Spalte „nicht nachgesehen“.',
  'Abgelesen am':
    'Der Tag der Ablesung. Fehlt er, gilt die Zeile als ungeprüft — ein Verify-Lauf von gestern ist kein Verify-Lauf.',
  // Bedarf 150 — der Scanner ist der schnelle Weg, nie der einzige.
  'Wie erfasst':
    'Womit die Inventur-Zeile belegt ist: „gescannt“ heißt, jemand hat das Etikett AM OBJEKT gelesen; „aus der Liste“ heißt, jemand hat eine Zeile der Erwartungsliste angehakt (der Weg, der bleibt, wenn der Scanner leer oder das Etikett ab ist). Ein Strich steht bei „Nicht gefunden“ — dort wurde weder gescannt noch angehakt. Die Spalte trennt eine Ablesung von einer Behauptung; sie zusammenzuwerfen wäre dieselbe stille Lüge, die das Lexikon an anderen Stellen verhindert.',
  // Bedarf 125 — das Multiviewer-Bild (`lib/mvSheet.ts`).
  Multiviewer:
    'Welcher Multiviewer des Mischers gemeint ist — Gerätename plus laufende Nummer, ab 1 gezählt wie am Gerät.',
  Fenster:
    'Der interne Fenster-Index im Bild (große Fenster 0–3, kleine Zellen 10–43). Er steht auf dem Blatt, damit sich eine Zeile eindeutig einem Fenster zuordnen lässt — die POSITION ist die Angabe, nach der man auf dem Schirm sucht.',
  'Größe': 'Ob das Fenster groß oder klein ist — im Multiviewer der Unterschied zwischen Haupt- und Neben-Bild.',
  'Quelle (ATEM)':
    'Die Quell-Nummer, wie der Mischer sie führt. Steht daneben „keine Rolle im Plan“, kennt der Plan zu dieser Nummer keine Signalquelle — meist eine interne Quelle des Mischers (Farbfläche, Media Player).',
  // Bedarf 121 — der Umbau-Zettel (`lib/salvoSheet.ts`).
  'Ziel (Beschriftung)':
    'Wie der Ausgang beschriftet ist — derselbe Text, den auch der Videohub bekommt (Rolle vor Port-Inhalt vor Portname). „ohne Beschriftung“ heißt: am Port steht nichts.',
  'Neue Quelle':
    'Die Beschriftung des Eingangs, der nach dem Umbau auf diesem Ausgang liegt. Steht hier „nicht gesetzt“, sagt der Ziel-Satz zu diesem Ausgang nichts — dann ist beim Umbau ungeklärt, ob er bleiben oder sich ändern soll.',
  // Bedarf 116 — die Segmente (`lib/networkSegments.ts`).
  Segment:
    'Der Name des VLAN im Haus („Dante Prim“, „Steuerung“). „ohne Namen“ heißt: die Id ist in Gebrauch, aber niemand hat gesagt, wofür.',
  Zweck:
    'Wofür das Segment da ist — dieselbe Vokabel wie die Rolle an der Schnittstelle (Medien primär/sekundär, Steuerung, Management). „nicht angegeben“ ist kein Fehler, sondern eine offene Entscheidung.',
  'PTP-Domäne (geplant)':
    'Die Zeit, die in diesem Segment laufen SOLL — der Entwurf, nicht die Messung am Gerät. Weicht ein Gerät davon ab, ist das ein Befund.',
  'Weg hinein':
    'Das Gerät, das in dieses Segment routet (das Mgmt-Gateway). „nur direkt am Segment“ ist eine Auskunft und keine Lücke: nicht jedes Segment soll von außen erreichbar sein.',
  Schnittstellen: 'Wie viele Netz-Schnittstellen aus dem Plan in diesem Segment liegen.',
  'Gerät':
    'Das Gerät, dem die Zeile gehört — mit seinem Namen aus dem Plan, nicht mit einer Kurzform.',
  // Prüfbild-Liste (`lib/patternRouting.ts`) — die Liste zum Abgehen.
  Anschluss:
    'Der Anschluss, an dem das Prüfbild ankommen müsste — mit seiner Beschriftung aus dem Plan. Ohne ihn stünde nur das Gerät da, und bei einem Monitor-Verteiler mit acht Eingängen ist das die halbe Auskunft.',
  // Bedarf 101 — die Vorschau auf eine Umbenennung (`lib/renameImpact.ts`).
  Zielsystem:
    'Das System, das den Namen speichert (ATEM, Videohub, TSL-UMD, Dante) — samt Feld, weil derselbe Name dort in mehreren Feldern mit verschiedenen Budgets landet.',
  Ort:
    'Wo im Plan der Text ankommt — Gerät und, wo es eines gibt, der Anschluss („ATEM 1 · In 3“).',
  Hinweis:
    'Was beim Zielsystem NICHT so ankommt wie gemeint: gekürzt, nicht darstellbare Zeichen, oder „kommt hier NICHT an“ — dann speichert das Ziel nach der Umbenennung denselben Text wie vorher.',
  // Bedarf 105 — die Vor-Show-Liste fuer das Tally (`lib/tallyPosition.ts`).
  Weg:
    'Je nach Blatt: in der Tally-Karte, über welchen Weg das Tally an diese Position kommt (TSL UMD v3.1, GPIO, NDI, der Mischer selbst; „nicht festgelegt“ heißt: niemand hat es entschieden); in den Signalwegen die ganze Kette mit Ort, Gerät und Port an jeder Station; bei den Hausstrecken, von welchem Raum zu welchem sie laut Gebäude führt.',
  Adresse:
    'Adresse, Host oder Pin, wie es AM GERÄT eingetragen ist. Der Plan prüft den Wert nicht — was gültig ist, hängt am Weg; geprüft wird an der Lampe.',
  Lampe: 'Wo die Lampe sitzt, die diese Position anzeigt („Kamerakopf“, „Box am Stativ“).',
  Programm:
    'Was an der Lampe zu sehen war, während die Position auf PROGRAMM lag. „nicht geprüft“ heißt: niemand hat hingesehen — nicht, dass sie aus war.',
  Vorschau:
    'Was an der Lampe zu sehen war, während die Position auf VORSCHAU lag. Rot ist hier ein Fehler: der Operator glaubt dann, er sei auf Sendung.',
  'Geprüft am':
    'Tag der letzten Sichtprüfung an dieser Lampe. Ohne Datum gilt die Position als ungeprüft — der Plan sagt nie von sich aus, dass ein Tally funktioniert.',
  Abweichung:
    'Ist minus Schätzung. „unbekannt“ heißt: eine der beiden Zahlen fehlt — nicht, dass die Abweichung null wäre.',
  'Abweichung %':
    'Die Abweichung im Verhältnis zur Schätzung. Bei einer Schätzung von 0 gibt es keinen Prozentsatz.',
  Abgehakt: 'Wie viele Positionen des Containers beim Ein- oder Auschecken bestätigt wurden.',
  // Bedarf 110 — dieser Eintrag sagte „ob der Kanal bei der Probe abgenommen
  // wurde". Die Spalte trug aber nie eine Abnahme im Sinne einer Freigabe,
  // sondern den Port der Quelle: eine Erklaerung, die etwas anderes beschreibt
  // als die Spalte, ist schlimmer als keine — sie wird geglaubt. Die Spalte
  // fuehrt jetzt die Abnahme im Wortsinn (womit abgenommen wird), und die
  // Erklaerung sagt das.
  Abnahme:
    'Womit die Quelle abgenommen wird — Mikrofon-Art, DI, Line. Gehört der Band und steht in keiner Pult-Datei.',
  'Abnahme (Band)':
    'Womit die Quelle abgenommen wird — Mikrofon-Art, DI, Line. Gehört der Band und steht in keiner Pult-Datei.',
  'Anschluss an der Quelle':
    'Die Buchse am abnehmenden Gerät selbst (etwa der XLR-Ausgang des Mikrofons). Nicht der Stagebox-Port.',
  'Ch (bandintern)':
    'Die laufende Nummer dieser Liste. Sie ist bandintern und bedeutet am Haus-Pult nichts — deshalb steht sie auf dem Haus-Blatt nicht.',
  'Name (Band)':
    'Der Name des Kanals, wie er auf Pult, Etikett und Multitrack stehen soll. Eine bloße Nummer gilt nicht als Name.',
  'Port (Haus)':
    'Der Stagebox-/Pult-Eingang, in dem das Signal steckt. Gehört dem Haus und ist draußen die einzige Nummer, die etwas bedeutet.',
  'Stecker (Band)': 'Der Steckertyp an diesem Ende.',
  Abschnitt: 'Der Themenblock des Merkblatts (Zugang, Adressen, Verbote, Ansprechpartner) bzw. der Programmpunkt des Ablaufs.',
  'Abweichung begründet':
    'Warum dieses Ziel andere Veranstaltungsangaben trägt als das Projekt. „—" heißt: es weicht nicht ab.',
  'Alter Name': 'Wie das Gerät heute heißt.',
  'Am Dante-Netz':
    'Ob das Gerät eine Dante-Schnittstelle führt. Nur dort gilt die 31-Zeichen-Grenze, und nur dort brechen Subscriptions beim Umbenennen.',
  An: 'An wen der Container ausgegeben wurde.',
  'Änderungen seither':
    'Wie viele inhaltliche Änderungen seit dem festgeschriebenen As-Built dazugekommen sind.',
  'Angesagt in':
    'Die Zeitzone, in der der Beginn angesagt wurde — nicht dasselbe wie der Offset im Zeitpunkt.',
  Anker:
    'Woran die Netz-Identität des Geräts hängt (IP, MAC, Dante-Name, PTP). Ohne Anker ist ein Tausch unsichtbar.',
  Anmerkung: 'Freitext des Planers zu dieser Zeile.',
  Anteil:
    'Wie groß dieser Teil am Ganzen ist — immer MIT Nenner („3 von 12 (25 %)"), nie als nackter Prozentsatz.',
  Antwort: 'Was das Haus auf die Frage geantwortet hat — gewährt, abgelehnt oder mit Auflage.',
  Anzahl: 'Wie viele Geräte, Positionen oder Kabel diese Zeile betrifft.',
  Art: 'Die Sorte des Eintrags — je nach Blatt Ereignis-, Kanal-, Container-, Anforderungs-, Durchgangs- oder Mangelart.',
  'As-Built': 'Die Revision, die als Bauzustand festgeschrieben wurde.',
  Audio: 'Die geplanten Audio-Parameter des Ziels (Codec, Abtastrate, Bitrate).',
  'Auflage / Umweg':
    'Unter welcher Bedingung das Haus zugestimmt hat, oder welcher Umweg vereinbart wurde.',
  'Aus dem Plan':
    'Der Wert, den der Plan für diesen Punkt vorsieht — die Frage- oder Vergleichsseite.',
  Ausgang:
    'Der Ausgang, auf den etwas geht — je nach Blatt der Pult-Ausgang eines Kanals oder der Router-Ausgang eines Kreuzpunkts. Auf dem Umbau-Zettel steht die Nummer, wie sie am Gerät aufgedruckt ist (ab 1), nicht die interne ab 0.',
  Ausgegeben: 'Wann der Container ausgegeben wurde.',
  'Ausgegeben an': 'An wen die beschädigte Einheit zuletzt ausgegeben war.',
  'Backup von': 'Für welches Ziel dieses Ziel der Ausweichweg ist.',
  'Show-Control':
    'Unter welcher OSC-Adresse oder Companion-Position dieses Ziel bedient wird. Der Plan BENENNT sie und druckt sie — er schickt nichts. Bei einer Companion-Position steht dabei, dass deren Schnittstelle ab Werk aus ist: sonst zeigte das Blatt einen Weg, den es beim Kunden nicht gibt.',
  // Das Stunden- und Auslagenblatt (Bedarfe 40/41/83). „Person" und „Art"
  // stehen schon oben; die sieben hier kommen mit diesem Blatt dazu.
  Firma:
    'Für wen die Person auf diesem Job arbeitet — die eigene Firma, eine andere, oder „freiberuflich". Steht so da, wie sie eingetragen wurde.',
  Tätigkeit:
    'Wofür der Satz gilt („Kamera", „Ton", „Fahrer"). Dieselbe Person kann mehrere haben, und sie werden getrennt gezählt.',
  Stunden: 'Die geleistete Zeit als Stunden:Minuten, nicht als Dezimalzahl.',
  'davon Mehrarbeit':
    'Der Teil der Stunden jenseits der Tagesschwelle des Satzes. Leer heißt: keine Mehrarbeit, nicht „keine Schwelle vereinbart".',
  Arbeitsbetrag:
    'Die Stunden mit ihren Zuschlägen, ohne Pauschale. Überlappende Bänder stapeln nicht — auf jeder Minute gilt der höchste.',
  'Pauschale / Beleg':
    'Auf einer Arbeitszeile die Einsatzpauschale (einmal je Person und Tag), auf einer Auslagenzeile die Belegnummer.',
  Summe:
    'Arbeitsbetrag plus Pauschale. Auf einer Auslagenzeile der Betrag — in Klammern, wenn er NICHT an den Kunden weitergeht.',
  // Die Stueckliste und die Kommissionier-Liste (Bedarf 64/80). Acht Spalten,
  // die dieser Guard bis heute nicht gesehen hat: `planBomCsv` und
  // `pickListCsv` uebergeben ihre Spalten POSITIONELL an `toCsv`, ohne
  // `headers:` und ohne `_HEADERS` — die beiden Formen, nach denen der Scan
  // suchte. Der Scan kennt jetzt auch die dritte.
  'Auf offener Ausgabe':
    'Wie viel von diesem Modell gerade auf einem anderen Vorgang draußen ist. Auf welchem, steht in „Grund“.',
  Bestand:
    'Wie viel von diesem Modell im Lager liegt — ohne Rücksicht auf offene Ausgaben. Was davon wirklich einplanbar ist, steht in „Verfügbar“.',
  Deckung:
    'Wie die Zeile im Lager gedeckt ist: „gedeckt“ über die Typ-Identität, „VORSCHLAG“ nur über den Modellnamen, oder „nicht im Lager“.',
  Fehlmenge: 'Wie viele Stück zur Bedarfsmenge fehlen.',
  Grund:
    'Warum die Fehlmenge besteht, soweit bekannt — im Regelfall der Vorgang, der die Stücke gerade hält.',
  Kategorie: 'Die Kategorie, unter der das Modell im Plan geführt wird.',
  'Nicht einsatzbereit':
    'Einheiten, die als defekt, in Reparatur oder ausgemustert geführt sind. Aus „Verfügbar“ bereits herausgerechnet.',
  'Verfügbar':
    'Der Bestand abzüglich nicht einsatzbereiter Einheiten und abzüglich dessen, was auf einer offenen Ausgabe steht — die Zahl, mit der geplant werden darf.',
  Bereich: 'Der Themenblock der Übersicht (Geräte, Kabel, Ausspielung, Aufbau).',
  Befund:
    'Was die Prüfung an dieser Zeile beanstandet. Leer heißt: nichts beanstandet, nicht „nicht geprüft".',
  Beginn: 'Der geplante Beginn der Veranstaltung, so wie er eingetragen wurde.',
  Bein: 'Welcher der beiden 2022-7-Wege (a oder b) diese Vergabe ist.',
  'Beobachtet von': 'Wer den Eintrag im Sendebericht gemacht hat.',
  Beschreibung: 'Der Klartext zu dieser Zeile.',
  // #946 — die Stream-Liste der Geräte.
  Richtung: 'Ob das Gerät den Stream sendet, empfängt oder beides (Transcoder, Gateway).',
  Protokoll: 'Das Protokoll des Streams (RTSP, SRT, NDI, HLS, ST 2110 …), mit denselben Wörtern wie am Kabel.',
  'Stream-Adresse':
    'Adresse oder Name des Streams, gegebenenfalls mit Port. Zugangsdaten stehen nie darin — sie liegen im Schlüsselbund des Rechners, nicht im Plan.',
  Codec: 'Der Codec des Streams, wie eingetragen (etwa H.264, HEVC, JPEG XS, L24).',
  Format: 'Auflösung und Bildrate des Streams, wie eingetragen (etwa 1920x1080p50).',
  Bezeichnung: 'Wie der Container im Lager heißt.',
  Bild: 'Die geplanten Bild-Parameter des Ziels (Auflösung, Bildrate, Codec).',
  'Bezug im Plan':
    'Woran die Kostenposition im Plan hängt — ein Gerät, ein Ausspielziel, oder ausdrücklich nichts (Fahrt, Personal).',
  Ch: 'Die Kanalnummer am Pult.',
  'Ch (Pult)': 'Die Kanalnummer, die in der Szenendatei des Pults steht.',
  'Ch (Plan)':
    'Die Kanalnummer der Kanalliste aus dem Plan. „nicht zugeordnet" heißt: dieser Pult-Kanal findet im Plan keine Entsprechung.',
  Code: 'Der Etiketten- oder Barcode, mit dem die Einheit gescannt wird.',
  Container: 'Der Container (Case, Kiste), zu dem diese Zeile gehört.',
  Dienste:
    'Welche Dienste ein Fehler mitgenommen hat. Ein SMPTE-/Fiber-Strang trägt sie gemeinsam, deshalb ist die Angabe mehrwertig.',
  'Dienste auf dem Strang':
    'Welche Dienste über denselben Kabelstrang laufen — die Grundlage der Trennungs-Prüfung.',
  'Domäne': 'Die PTP-Domänennummer der Schnittstelle.',
  // #1363 — PTP-Pfad und Flüsse je Gerät.
  'Netz': 'Das Switch-Netz: die Switche, die untereinander verkabelt sind, benannt nach dem ersten.',
  'Uhr': 'Der Grandmaster, von dem dieser Pfad ausgeht.',
  'Sprung': 'Abstand zur Uhr in Links, ab 1.',
  'Leader': 'Das Gerät am Ende des Links, das der Uhr zugewandt ist.',
  'Leader-Anschluss': 'Der Anschluss am Leader, an dem der Link steckt. Leer, wenn die Verbindung nur über die Schnittstelle erklärt ist.',
  'Follower': 'Das Gerät am anderen Ende des Links; es nimmt die Zeit vom Leader.',
  'Follower-Anschluss': 'Der Anschluss am Follower, an dem der Link steckt.',
  'Sendet (Flüsse)': 'Anzahl der Flüsse, die das Gerät sendet: seine Ausgänge mit einem Essenz-Standard.',
  'Empfängt (Flüsse)': 'Anzahl der Flüsse, die das Gerät empfangen kann: seine Eingänge mit einem Essenz-Standard.',
  'Max. Sender': 'Wie viele Flüsse das Gerät senden kann (Kanalzahl oder Lizenz). Leer heißt: keine Angabe.',
  'Max. Empfänger': 'Wie viele Flüsse das Gerät empfangen kann (Kanalzahl oder Lizenz). Leer heißt: keine Angabe.',
  'Sendet Mbit/s': 'Summe der gesendeten Flüsse, gerechnet aus Standard und Videoformat.',
  'Empfängt Mbit/s': 'Summe der empfangbaren Flüsse, gerechnet aus Standard und Videoformat.',
  Eingang: 'Der physische Eingang am Gerät oder Mischer.',
  Einheit: 'Die einzelne, mit Seriennummer unterscheidbare Kiste — nicht das Modell.',
  Empfänger: 'Wer den Multicast-Fluss empfängt.',
  Empfangskanal:
    'Der Eingang am empfangenden Dante-Gerät. Jeder kann genau ein Abo haben — steht er zweimal, ist eine der Zeilen falsch.',
  Encoder: 'Das Gerät im Plan, das dieses Ziel beliefert.',
  Ergebnis: 'Wie die Inventur-Prüfung dieser Position ausgegangen ist.',
  'Erwartet in': 'Wo die Position laut Plan liegen müsste.',
  Essenz: 'Die Sorte Nutzlast — Video, Audio, ANC oder Licht.',
  'Etiketten-Code': 'Der aufgeklebte Code, unter dem die Einheit gescannt wird.',
  'Fehler gesamt':
    'Alle je gemeldeten Fehler an dieser Einheit, auch die behobenen. Die Zahl daneben zählt nur die offenen.',
  Farbe:
    'Die Farbe des Kanals am Pult. Sie ist dort die Gruppierung — Drums rot, Vocals gelb.',
  Feld: 'Das benannte Feld des Übergabe-Dokuments.',
  Fluss: 'Ein einzelner Sende-Strom, aus dem Kabelgraph abgeleitet (Gerät und Port).',
  'Frage an das Haus':
    'Was die Haus-IT beantworten oder freigeben muss, im Wortlaut des Anforderungsblatts.',
  'Frequenz (MHz)': 'Die belegte Funkfrequenz in Megahertz.',
  Gateway: 'Das Standard-Gateway des Netzsegments.',
  'Gefundene IP': 'Die Adresse, die vor Ort tatsächlich angetroffen wurde.',
  'Gekürzt': 'Ob der Name für das Ziel-Gerät gekürzt werden musste, und wie.',
  'Geplant (kbit/s)': 'Die im Plan hinterlegte Gesamt-Bitrate des Ziels (Bild plus Ton).',
  'Geprüft an': 'Wann diese Position zuletzt geprüft wurde.',
  'Gerät(e)': 'Die Geräte, die dieser Zeile zugeordnet sind.',
  'Geräte': 'Die Geräte, die an diesem Punkt hängen.',
  Recorder: 'Das Aufnahmegerät, das diese Rolle aufzeichnet. „kein Recorder im Plan“ heißt: die Rolle erreicht keinen.',
  Dateiname: 'Der Dateiname, den das Schema für diese Aufnahme ergibt.',
  Grundlage:
    'Woraus dieses Blatt spricht: aus dem festgeschriebenen As-Built, aus einem veralteten As-Built oder aus dem Plan (also im Zweifel dem Angebot).',
  Gruppe: 'Die vergebene Multicast-Gruppenadresse.',
  // #1187 — Fotodokumentation
  Foto: 'Kennung des Fotos im Plan; das Bild selbst steht auf dem Blatt, nicht in der Liste.',
  Bildunterschrift: 'Der Text unter dem Foto, wie er am Foto eingetragen ist.',
  'Marke im Plan': 'Die Stelle im Plan (Canvas-Koordinaten x,y), an der das Foto aufgenommen wurde; leer ohne Marke.',
  // Bedarf 112 — der Scan vor Ort.
  'Was funkt': 'Der geplante Träger — ein Rig-Kanal oder eine drahtlose Strecke aus dem Kabelgraph.',
  'Pegel (dBm)': 'Der gemessene Pegel an diesem Punkt.',
  Urteil:
    'Was die Messung über diesen Träger sagt: frei gemessen, belegt gemessen — oder „nicht gemessen“, wenn er außerhalb des gescannten Bereichs liegt. Das dritte ist keine Entwarnung.',
  'Spitzenpegel (dBm)':
    'Der höchste gemessene Pegel im Fenster um diese Frequenz. „nicht gemessen“ heißt: der Scan reicht dort nicht hin.',
  // Bedarf 114 — die Spalten des Session-Blatts.
  Akku:
    'Wie lange der Akku schon eingelegt ist. Keine Restlaufzeit — die hängt an Typ, Alter, Sendeleistung und Temperatur und steht nirgends im Plan.',
  Frequenz: 'Die Sendefrequenz des Kanals, aus dem Funkstrecken-Plan.',
  Funktion: 'Die Rolle der Person („Moderation“, „Pfarrer“). Steht auch da, wo kein Klarname gepflegt ist.',
  Band: 'Das Hersteller-Frequenzband des Senders mit seinen Grenzen laut Datenblatt. „AUSSERHALB“ heißt: die eingetragene Frequenz samt Bandbreite liegt nicht ganz im Band.',
  'Bandbreite (kHz)': 'Die belegte Bandbreite des Senders laut Datenblatt. Leer heißt: nicht eingetragen, geprüft wird dann nur die Mittenfrequenz.',
  Zulassung:
    'Der Bereich der Länder-Frequenztabelle (amtliche Quelle), in dem der Kanal liegt. „nicht in …-Tabelle“ heißt: dort nicht zugeteilt. Leer heißt: kein Land oder keine Frequenz gewählt.',
  Kanal: 'Der Kanal aus dem Funkstrecken-Plan. „Kanal entfernt“ heißt: der Plan führt ihn nicht mehr.',
  Kapsel:
    'Abweichende Kapsel oder Headset für diese Session. „wie im Kanalplan“ heißt: keine Abweichung eingetragen.',
  Person: 'Wer die Strecke in dieser Session trägt. „ohne Namen“ heißt: weder Name noch Funktion gepflegt.',
  Haus: 'Der Ort, für den die Antwort gegeben wurde — eingefroren beim Speichern.',
  Herkunft:
    'Woher die Angabe stammt. Im Sendebericht: gesehen, aus einem Log abgetippt oder gemeldet. Auf anderen Blättern: aus welcher Quelle im Plan der Wert kommt.',
  'Herkunft (Ist)':
    'Woher der Ist-Wert stammt — aus dem ERP, von der Rechnung oder von Hand geschätzt.',
  'Im Klartext im Plan':
    'Wie oft der alte Name in Notizen oder Antworten als Text vorkommt. Diese Stellen bricht ein Umbenennen still.',
  Herstellernummer:
    'Die Seriennummer des Herstellers. Sie zählt außerhalb des Hauses — Versicherung, Sub-Vermietung, Wartung.',
  Hausreferenz:
    'Die Nummer, unter der dieses Haus die Einheit führt. Sie klebt auf dem Case und ist die, die der Lagerist ruft.',
  Anschaffungspreis:
    'Was diese Einheit gekostet hat. Eine Tatsache mit Kaufdatum — sie ändert sich nie und wird nie fortgeschrieben.',
  Versicherungswert:
    'Wofür diese Einheit versichert ist. Eine eigene Angabe, NICHT aus dem Anschaffungspreis abgeschrieben: nach welcher Regel abgewertet wird, entscheidet der Versicherer.',
  Stand:
    'Wann der Versicherungswert zuletzt so gemeldet wurde. Ohne ihn ist der Wert einer ohne Zeitpunkt — und niemand darf ihn für aktuell halten.',
  'Gewicht (kg)':
    'Das Gewicht des Artikels, wie es am Modell hinterlegt ist. Für das Carnet-Datenblatt gebraucht; ohne Angabe steht dort „nicht angegeben".',
  Ursprungsland:
    'Das Ursprungsland des Modells (ISO 3166-1, „DE", „JP"). Eine Carnet-Position verlangt es; die Anwendung leitet es aus nichts ab.',
  Aussteller:
    'Wer den Nachweis ausgestellt hat — Kammer, Versicherer, Schulungsbetrieb.',
  'Gültig bis':
    'Bis wann der Nachweis gilt. Fehlt die Angabe, heisst das NICHT „unbefristet", sondern „keine Frist angegeben" — die Spalte „Lage" sagt es.',
  Lage:
    'Ob der Nachweis am Stichtag gilt, abgelaufen ist oder gar keine Frist trägt. Drei Zustände, weil eine fehlende Frist keine Zusage ist.',
  // Zwei Lesarten: der Scan im Nachweis-Paket, die abgelegte Datei im
  // Anhänge-Verzeichnis.
  Datei:
    'Der Dateiname des Scans, der beiliegen soll (steht dort „keine Datei benannt", ist nichts beigelegt) — im Anhänge-Verzeichnis der Ort der Datei relativ zum Projektordner (`Anhaenge/…`), leer in einer Zeile, die ein fehlendes Protokoll meldet.',
  // Nachweis-Deckblatt in der Quellsprache (en); auf Deutsch heissen die
  // Spalten Art/Bezeichnung/Aussteller/Nummer/Gültig bis/Lage/Datei.
  Title: 'Wie der Nachweis heisst („Sachkundenachweis PSAgA").',
  Issuer: 'Wer den Nachweis ausgestellt hat — Kammer, Versicherer, Schulungsbetrieb.',
  Number: 'Nummer oder Zeichen auf dem Nachweis.',
  'Valid until':
    'Bis wann der Nachweis gilt. Fehlt die Angabe, heisst das NICHT „unbefristet", sondern „keine Frist angegeben" — die Spalte „Status" sagt es.',
  File: 'Der Dateiname des Scans, der beiliegen soll (steht dort „no file named", ist nichts beigelegt).',
  'Im Plan': 'Was der Plan an dieser Stelle vorsieht — die Soll-Seite des Abgleichs.',
  'Ingest-URL': 'Die Adresse, an die gesendet wird. Ohne Stream-Key — der steht nie in einer Datei.',
  IP: 'Die IP-Adresse der Schnittstelle.',
  Ist: 'Der tatsächlich angefallene Betrag. Wird nie gerechnet und nie geraten.',
  Kabel: 'Das Kabel — oder die Kabel, mit Nummer —, um die es in dieser Zeile geht.',
  Kennung: 'Die interne Kennung des Datensatzes, für den Rückbezug.',
  Kennzahl: 'Der Name der Kennzahl im Übergabe-Dokument.',
  'Key hinterlegt':
    'Ob für dieses Ziel ein Stream-Key im Schlüsselbund DIESES Rechners liegt. Der Wert selbst steht nirgends in der Datei.',
  Keyframe: 'Der geplante Keyframe-Abstand in Sekunden.',
  Konto: 'Das Konto oder der Kanal auf der Plattform.',
  'L2-MAC':
    'Die Ethernet-Adresse, auf die diese Gruppe abgebildet wird. 32 Gruppen fallen auf dieselbe — daran erkennt man einen Alias.',
  'Länge (m)': 'Die Länge in Metern.',
  'Längenquelle': 'Woher die Länge stammt: gezeichneter Kabelweg, eigene Führung des Kabels oder das Schaltbild (dann nur eine Untergrenze).',
  Lagerort: 'Wo der Container im Lager steht.',
  MAC: 'Die Ethernet-Adresse der Schnittstelle.',
  Maske: 'Die Subnetzmaske des Segments.',
  Menge: 'Die Stückzahl dieser Position.',
  Miettage: 'Für wie viele Tage gemietet werden soll.',
  'Preis je Tag (netto)': 'Trägt der Verleiher ein: sein Preis je Stück und Tag ohne Umsatzsteuer.',
  'Anmerkung des Verleihers': 'Trägt der Verleiher ein, etwa Verfügbarkeit oder ein Ersatzgerät.',
  Mischer: 'Der Bildmischer, auf den sich die Eingangsnummer bezieht.',
  'Mischer-Eingang':
    'Die 1-basierte Eingangsnummer am Mischer — dieselbe, mit der er den ' +
    'Eingang auf dem Draht adressiert (Tally, UMD, ISO-Kanal).',
  'Karten-Präfix':
    'Unter welchem Kürzel die Post die Karten dieser Rolle wiederfindet. ' +
    'NUR das Präfix: Drehtag und Kartennummer entstehen am Set und stehen ' +
    'nicht im Plan.',
  Aufzeichnung:
    'Wo die Aufzeichnung dieser Rolle landet — ein Mischer mit ISO-Kanal ' +
    'oder ein eigener Recorder mit seinem Eingang. Steht im Plan keiner, ' +
    'sagt die Zelle genau das.',
  Modell: 'Der Gerätetyp — nicht die einzelne Einheit.',
  Nachher:
    'Der Stand NACH der Änderung: beim Vergleich zweier Importe der zweite Stand, auf dem Umbenennungs-Blatt der Text nach der Umbenennung, auf dem Umbau-Zettel der Eingang, der auf diesen Ausgang kommt.',
  Name: 'Der Name, unter dem der Datensatz im Plan geführt wird.',
  'Neuer Name': 'Der Name, den die Regel für dieses Gerät ergibt.',
  'Name (Pult)': 'Der Name, den jemand am Pult eingetippt hat.',
  'Niedrige Bitrate': 'Die Szene, auf die bei niedriger Bitrate geschaltet werden soll.',
  Normalbetrieb: 'Die Szene für den Normalbetrieb — der Rückweg aus der Ausweichszene.',
  Notiz: 'Freitext zu diesem Ziel.',
  // #1182 — Regie-Blatt
  Wege: 'Die Kabel (Wege), die der Abschnitt des Ablaufs braucht.',
  Prüfung: 'Stand der Prüfung vor dem Abschnitt: OK, Zahl der Befunde, oder leer, wenn nichts verknüpft ist.',
  'Nr.': 'Die laufende Nummer auf diesem Blatt.',
  Objekt: 'Die Sache, um die es geht — Einheit, Container, Position, auf der Umbauliste Gerät oder Kabel.',
  'Offene Fehler':
    'Wie viele gemeldete Fehler an dieser Einheit noch nicht als behoben nachgetragen sind. Ein Eintrag ohne Angabe zählt als offen.',
  Offline: 'Die Szene, auf die geschaltet wird, wenn nichts mehr ankommt.',
  Plan: 'Die Menge oder der Wert, den der Plan vorsieht.',
  'Plan-IP': 'Die Adresse, die der Plan für dieses Gerät vorsieht.',
  Plattform: 'Die Zielplattform (YouTube, Twitch, eigenes Ziel …).',
  Platz: 'Der Platz im Rack oder Case, an dem die Einheit sitzt.',
  Port: 'Der Port am Switch oder am Gerät.',
  // Drei Lesarten. Die zweite kam mit Bedarf 105 (die Vor-Show-Liste fuehrt
  // die KAMERA-Position), die dritte mit Bedarf 125 (das MV-Blatt fuehrt den
  // Ort auf dem SCHIRM) — und der Eintrag beschrieb bis dahin weiter nur die
  // Listenzeile. Genau die Art Erklaerung, die geglaubt wird und falsch ist.
  Position:
    'Je nach Blatt dreierlei: die Listenzeile einer Liste oder Buchung; die Kamera-Position (die Rolle, an der die Tally-Lampe hängt); oder der Ort auf dem Schirm („oben links, Zelle 2“).',
  Positionen: 'Wie viele Positionen der Container enthält.',
  Profil: 'Das PTP-Profil (ST 2059-2, AES67 …).',
  'Programm-Eingang': 'Der Eingang, an dem das Programm-Signal in den Ausspielweg eintritt.',
  Pult: 'Das Mischpult, auf das sich der Kanal bezieht.',
  Punkt: 'Der Punkt des Anforderungsblatts, auf den sich die Zeile bezieht.',
  Quelle:
    'Woher das Signal oder die Angabe kommt — je nach Blatt das speisende Gerät, der Kanal oder die Fundstelle.',
  'Quelle (Plan)': 'Die Quelle, die der Plan für den zugeordneten Kanal führt.',
  Reservierung: 'Die Menge, die im Warenwirtschaftssystem reserviert ist.',
  Rolle: 'Wofür das Gerät oder die Schnittstelle in diesem Zusammenhang steht.',
  Nummer: 'Die redaktionelle Nummer der Rolle — die Zahl, die in der Regie gesprochen wird.',
  'Schätzung': 'Der geschätzte Betrag dieser Position.',
  Schaden: 'Was an der Einheit beschädigt ist.',
  // #1382 — Umbauliste (Ist → Soll).
  Schritt: 'Der Handgriff beim Umbau: Abbau, Umstecken, Umziehen, Neu oder Ändern. „Stand“ in dieser Spalte heißt: die Zeile nennt den Fingerabdruck des Ist- bzw. Soll-Stands.',
  Raum: 'Der Rahmen (Raum, Bereich), in dem das Gerät bzw. ein Ende des Kabels steht, im Soll — beim Abbau im Ist. Leer heißt: in keinem Rahmen.',
  Schlagworte: 'Die Schlagworte: bei Aufnahmen für die Plattform-Formulare, bei Anhängen zum Wiederfinden der Datei.',
  Schnittstelle: 'Die Netzwerk-Schnittstelle des Geräts (erste, Dante-Sekundär, ST 2110 blau …).',
  'Schwelle niedrig (kbit/s)': 'Ab welcher Bitrate der Wächter „niedrig" annehmen soll.',
  'Schwelle offline (kbit/s)': 'Ab welcher Bitrate der Wächter „offline" annehmen soll.',
  Sender:
    'Das sendende Dante-Gerät. „nichts“ heißt: dieser Empfangskanal ist nicht abonniert — ein gültiger Zustand, kein Fehler.',
  Sendekanal: 'Der Ausgang am sendenden Dante-Gerät.',
  'Sender (Einheit)':
    'Die konkrete Lager-Einheit des Funksenders, die in dieser Session am Körper hängt — nicht der Typ aus dem Kanalplan.',
  'Serie (Einheit)': 'Die Seriennummer, die an der Lager-Einheit steht.',
  'Serie (Platz)': 'Die Seriennummer, die am Platz im Plan hinterlegt ist.',
  Show: 'Das Projekt oder die Show, zu der die Zeile gehört.',
  Sichtbarkeit: 'Wie die Veranstaltung auf der Plattform sichtbar ist.',
  'Sichtbarkeit aus': 'Ob die Sichtbarkeit vom Projekt kommt, aus einer Abweichung oder nirgendwo.',
  Standard: 'Der Signalstandard des Flusses (ST 2110-20, AES67, sACN …).',
  Status: 'Der Zustand der Zeile.',
  Stecker: 'Der Steckertyp an diesem Ende.',
  'Stream-Key':
    'Nur der VERWEIS auf den Schlüsselbund-Eintrag, nie der Wert. Ein Blatt geht per Mail.',
  Stumm: 'Ob der Kanal stummgeschaltet gespeichert wurde.',
  Text: 'Der Klartext dieser Zeile.',
  Thumbnail: 'Der Dateiname des Vorschaubilds — das Bild selbst steckt nicht im Projekt.',
  Titel:
    'Der Titel, unter dem die Veranstaltung läuft — im Anhänge-Verzeichnis der Name des Anhangs, sonst sein Dateiname.',
  'Titel aus': 'Ob der Titel vom Projekt kommt, aus einer Abweichung oder nirgendwo.',
  Transport: 'Über welchen Transport gesendet wird (SRT, RTMP, HLS).',
  'UDP-Port': 'Der Sende-Port. Adresse und Port zusammen müssen je Sender eindeutig sein.',
  'UMD-Adresse': 'Die TSL-Adresse, unter der der Multiviewer diese Quelle beschriftet.',
  Video: 'Die geplanten Video-Parameter des Ziels.',
  VLAN: 'Das VLAN, in dem die Schnittstelle liegt.',
  // Bedarf 20 — die vier Spalten des Adressbereichs-Blatts.
  Ebene:
    'Je nach Blatt: in den Kabellisten die Kabelebene (etwa Video, Audio, Netz, Strom), nach der der Plan Kabel ein- und ausblendet; im Spektrum-Plan, aus welcher Schicht der Bereich stammt — „stehend“ ist der Plan, der am Wagen hängt, „Haus“ die Überlagerung vor Ort, und die Haus-Ebene gewinnt.',
  'Schlüssel':
    'Der Schlüssel, an dem sich die Ebenen treffen: die Haus-Ebene ersetzt den stehenden Bereich mit DEMSELBEN Schlüssel und lässt alle anderen stehen. Ein Tippfehler hier heisst, dass die gemeinte Ersetzung nicht stattfindet.',
  CIDR:
    'Der Adressbereich in CIDR-Schreibweise, immer kanonisch auf seine Netz-Adresse gerundet („10.0.5.7/24“ wird zu „10.0.5.0/24“).',
  ersetzt:
    'Welcher stehende Bereich durch diesen hier abgelöst wurde. Leer heisst: dieser Bereich löst nichts ab — er gilt so, wie er geplant war.',
  // Drei Lesarten, und der Eintrag nennt alle drei — genau dafuer geht das
  // Lexikon nach NAMEN und nicht nach Blatt. Bis zum Bedarf 121 stand hier
  // nur der Import, waehrend die Spalte laengst auch auf dem
  // Umbenennungs-Blatt (Bedarf 101) stand: eine Erklaerung, die etwas anderes
  // beschreibt als die Spalte, ist schlimmer als keine — sie wird geglaubt.
  Vorher:
    'Der Stand VOR der Änderung: beim Vergleich zweier Importe der erste Stand, auf dem Umbenennungs-Blatt der Text, den das Zielsystem heute speichert, auf dem Umbau-Zettel der Eingang, der jetzt auf diesem Ausgang liegt.',
  Vorgefunden: 'Was vor Ort tatsächlich angetroffen wurde — die Ist-Seite des Abgleichs.',
  Wann: 'Wann die Angabe gemacht oder die Antwort gegeben wurde.',
  Was: 'Worum es in dieser Zeile geht.',
  'Währung': 'Das Währungskürzel des Projekts. Wird nicht geraten, auch nicht „EUR“.',
  'Was gilt': 'Die Regel, die für diesen Abschnitt gilt.',
  Wer: 'Wer die Angabe gemacht hat.',
  'Wer / wo': 'Wer die Frequenz benutzt und an welcher Position.',
  Wert: 'Der Wert der Kennzahl.',
  Widerspruch:
    'Wo sich zwei Angaben zu demselben Port widersprechen — die Schnittstelle sagt das eine, das Kabel das andere.',
  X: 'Die X-Position auf der Bühnenfläche.',
  Y: 'Die Y-Position auf der Bühnenfläche.',
  Zeit: 'Der Zeitpunkt des Eintrags, wie ihn ein Mensch eingetragen hat.',
  Zeichen: 'Wie viele Zeichen der neue Name hat.',
  Zeitpunkt: 'Wann der Vorgang stattgefunden hat (ISO-Zeitstempel).',
  Von: 'Wo das Objekt vor dem Umräumen lag. „nicht mehr im Lager" heißt: der Lagerort existiert nicht mehr.',
  Nach: 'Wohin es gebucht wurde — im Klartext des Zeitpunkts, damit die Auskunft auch nach einer Umbenennung stimmt.',
  Ziel:
    'Wohin es geht. Bei der Ausspielung das Ausspielziel (Plattform-Adresse), sonst das empfangende Gerät oder der empfangende Kanal.',
  'Zugeordnet über': 'Woran das vorgefundene Gerät dem geplanten zugeordnet wurde.',
  Zuordnung: 'Wie die Plan-Position dem Artikel im Warenwirtschaftssystem zugeordnet ist.',
  'Zurück am': 'Wann die Einheit oder der Container zurückgegeben wurde.',
  'Zurück bis': 'Bis wann die Rückgabe zugesagt ist.',
  Zuletzt: 'Wann der jüngste Fehler an dieser Einheit gemeldet wurde.',
  Zwischenstationen:
    'Die Geräte, die zwischen Quelle und Ziel im Weg liegen — im Ausspielweg zwischen Programm-Eingang und Ziel, in den Signalwegen die durchleitenden Stationen (Wandfeld, Patchfeld, Blende).',

  // ── Die Festinstallations-Listen (2026-09-27) ─────────────────────────────
  //
  // Diese Spalten standen seit ihren Blättern ohne Eintrag da, und der Guard
  // in tests/dataDictionary.test.ts war grün: er las `headers: [...]`,
  // `…_HEADERS = [...]` und `toCsv([...])`, aber nicht `const headers = [...]`
  // — die Form, in der Pull-Liste, Termination-Liste, Kabel-Schedule,
  // Stückliste, Asset-Register und Hausstrecken ihre Spalten schreiben. 42
  // Spalten gingen so ohne Erklärung an den Installateur. Gefunden beim
  // Anlegen der Durchgangsliste; der Guard kennt die Form jetzt.
  'Asset-Tag':
    'Die Inventar-Nummer des Geräts. Fehlt sie, steht die QR-Kennung oder eine Kurzform der internen Id da — dann ist noch keine Nummer vergeben.',
  Standort: 'Der Raum, in dem das Gerät im Plan steht, mit der Etage in Klammern. Leer, wenn es in keinem Raum liegt.',
  'Interne Nr.':
    'Die interne Nummer des Hauses oder Verleihers, unabhängig vom Etikett am Gerät (#960). Leer ohne Eintrag.',
  'Serien-Nr.': 'Die Seriennummer, wie sie am Gerät eingetragen ist. Freitext, nicht gegen den Hersteller geprüft.',
  Zone: 'Die Zone (Raumrahmen im Plan), in der das Gerät steht; bei Kabeln die Zone des Anfangs-Geräts.',
  'Job-ID': 'Die Job-ID der Zone, sonst die Projektnummer. Leer, wenn keine eingetragen ist.',
  Aufbautag: 'Der Aufbautag der Zone. Leer, wenn keiner eingetragen ist.',
  Veranstaltungstag: 'Der Veranstaltungstag der Zone. Leer, wenn keiner eingetragen ist.',
  Gepackt: 'Wie viele dieser Geräte am Gerät als gepackt abgehakt sind. Kabel haben keinen Haken.',
  'Weitere Zonen': 'Andere Zonen, in denen derselbe Typ gebraucht wird. Ob es dasselbe Gerät ist, das umzieht, steht nicht im Plan.',
  Firmware: 'Der eingetragene Firmware-Stand des Geräts.',
  Eigentum: 'Eigenbestand, angemietet oder Sub-Hire.',
  Lieferant: 'Bei wem das Gerät bezogen wurde.',
  Anschaffung: 'Das Anschaffungsdatum.',
  'Garantie bis': 'Bis zu welchem Datum die Garantie läuft.',
  'Wartungsintervall (Tage)':
    'Wie viele Tage zwischen zwei Wartungen liegen sollen. Leer heißt: kein Intervall angegeben — nicht „wartungsfrei“.',
  'Letzter Service': 'Das Datum des jüngsten Eintrags in der Service-Historie des Geräts.',
  'Service-Einträge': 'Wie viele Einträge die Service-Historie des Geräts hat.',
  Strecke: 'Die Bezeichnung der festen Hausstrecke, wie das Gebäude sie führt.',
  Ader: 'Die Ader der Hausstrecke (Koax, Paar, Faser), mit der Nummer aus der Gebäude-Datei.',
  Signal: 'Welches Signal das Gebäude für diese Ader angibt.',
  'Belegt durch': 'Die Kabel im Plan, die diese Ader benutzen. Leer heißt: die Ader ist frei.',
  'Etage von': 'Die Etage des Raums am Anfang der Strecke laut Gebäude-Datei. Leer heißt: das Gebäude nennt keine.',
  'Etage nach': 'Die Etage des Raums am Ende der Strecke laut Gebäude-Datei. Leer heißt: das Gebäude nennt keine.',
  Signalweg: 'Die Kette aller Teilstrecken und Fasern, über die das belegende Kabel läuft (Trunk, Steigweg, Trunk).',
  'Länge m': 'Die Länge der Strecke in Metern: Angabe des Gebäudes, sonst aus dem Verlauf auf der Karte gerechnet. Leer heißt: unbekannt, nie geschätzt.',
  'Label-ID':
    'Die Kennung auf dem Etikett: die Kabelnummer, sonst die QR-Kennung, sonst eine Kurzform der internen Id.',
  'Kabel-Nr.': 'Die Kabelnummer aus dem Nummernschema des Plans.',
  'Von Gerät': 'Das Gerät am A-Ende des Kabels.',
  'Von Port': 'Der Anschluss am A-Ende, mit Inhaltsnamen, wo einer vergeben ist.',
  'Nach Gerät': 'Das Gerät am B-Ende des Kabels.',
  'Nach Port': 'Der Anschluss am B-Ende, mit Inhaltsnamen, wo einer vergeben ist.',
  Typ:
    'Je nach Blatt: in Kabellisten und Stückliste der Kabeltyp (etwa BNC, RJ45, XLR); im Plan-Vergleich, welche Sorte Objekt sich geändert hat (Kabel, Gerät, Raum).',
  Adern: 'Welche Leiter die Leitung führt, mit Farbe laut Farbnorm — etwa „L1 (braun)“. Leer, wo nichts angegeben ist.',
  Faser:
    'Welche Faser der Buchse das Kabel je Ende belegt, mit Rolle, wo angegeben: „2 TX → 2 RX“. Leer, wo keine Buchse aufgeteilt ist.',
  'Bündel': 'Zu welchem Anschluss die Leitung gehört. Leer, wenn zu keinem.',
  'Trasse/Pfad':
    'Die Trasse, der Kanal oder das Rohr, in dem das Kabel läuft — wie am Kabel eingetragen. In der Durchgangsliste alle Trassen der Kabel, die den Übergang passieren.',
  'Mantel/Brandklasse':
    'Die Mantel- oder Brandklasse des Kabels (etwa LSZH, CPR B2ca). In der Durchgangsliste je Klasse gezählt; „ohne Angabe“ sind die Kabel, bei denen sie fehlt.',
  'Term. A': 'Die Terminierung am A-Ende (etwa T568B, LC).',
  'Term. B': 'Die Terminierung am B-Ende (etwa T568B, LC).',
  Test: 'Das Mess-Ergebnis des Kabels: PASS oder FAIL, mit der Reserve in dB, wo gemessen.',
  Notizen: 'Die freie Notiz am Kabel.',
  Ende:
    'Je nach Blatt: in der Termination-Liste A oder B, also welches Ende des Kabels die Zeile beschreibt; in den Signalwegen, warum die Kette nicht an einem Ziel endet (leer, wenn sie es tut).',
  Steckverbinder: 'Der Stecker am Port dieses Endes, aus dem Datenblatt — sonst der Kabeltyp.',
  Geschlecht: 'm (Stecker) oder w (Buchse) am Port, wo angegeben.',
  Terminierung: 'Wie dieses Ende konfektioniert wird (etwa T568B, LC).',
  'Tie-Line': '„ja“ bei einer Festverbindung, die im Gebäude liegt und nicht zur Show gehört.',
  'Gesamtlänge (m)': 'Menge mal Länge: die Meter, die diese Zeile braucht, ohne Reserve.',
  Festverbindung: '„ja“, wenn die Zeile Festverbindungen zusammenfasst — sie werden getrennt von den Show-Kabeln gezählt.',
  'Stückelung': 'Wie die Länge aus vorhandenen Lagerlängen zusammengesetzt wird: „2 × 100 m + 1 × 50 m“.',
  Kupplungen: 'Wie viele Kupplungen die Stückelung für alle Kabel dieser Zeile braucht.',
  Fehlbestand: 'Welche Lagerlängen fehlen: „100 m: 5/3“ heißt 5 gebraucht, 3 da.',
  Klasse:
    'Im Plan-Vergleich, welcher Art die Feldänderung ist: Identität, inhaltlich, Darstellung, Herkunft oder Zugangsdaten.',
  Kette: 'Die laufende Nummer des Signalwegs auf diesem Blatt.',
  'Von (Etage · Raum)': 'Wo die Quelle steht: Etage und Raum aus der Lage im Rahmen.',
  'Nach (Etage · Raum)': 'Wo das Ziel steht: Etage und Raum aus der Lage im Rahmen.',
  Hausstrecken: 'Die festen Hausstrecken im Weg, mit der benutzten Ader in Klammern.',
  Durchgang:
    'Wo Kabel eine Grenze im Gebäude passieren: zwischen zwei Räumen, in einen Steigschacht hinein oder durch eine Geschossdecke im Schacht. Wie viele Wände zwischen zwei Räumen liegen, sagt der Plan nicht.',
  Etage: 'Die Etage aus der Etagenliste des Plans; bei einer Geschossdecke die Etage darunter und darüber.',

  // ── Die Betreiber-Blätter der Übergabe (2026-09-27) ─────────────────────
  Betrifft: 'Das Gerät (Name) oder Kabel (Nummer), an dem der Punkt festgestellt wurde. Leer, wenn die Feld-Meldung kein Ziel nennt.',
  Gemeldet:
    'Der Tag, an dem der Punkt in den Plan kam — bei einer Messung ihr Datum, bei einer Feld-Meldung ihr Eingang. Leer bei einem Status: der Plan weiß nicht, seit wann er gilt.',
  'Gemeldet von': 'Wer den Punkt eingetragen hat — Prüfer der Messung oder Melder vor Ort.',
  Basis:
    'Worauf die nächste Fälligkeit rechnet: der jüngste Service-Eintrag am Gerät, sonst das Übergabe-Datum. Leer, wenn es keines von beiden gibt.',
  'Nächste Wartung':
    'Ausgangsdatum plus Wartungsintervall, als Tag. Leer, wenn Intervall oder Ausgangsdatum fehlt — der Befund sagt, welches.',
  Switch: 'Der Switch, an dem die Schnittstelle hängt — eingetragen an der Schnittstelle oder aus dem Kabel gefolgert (siehe Quelle).',
  'Über': 'Die Blenden (Patchfelder, Wanddosen) zwischen Switch und Gerät, in Reihenfolge. Leer bei direkter Verkabelung.',
  'Web-Oberfläche': 'Die Adresse der Bedien-Oberfläche des Geräts, wie sie im Plan eingetragen ist.',

  // ── Das Anhänge-Verzeichnis (2026-09-27) ────────────────────────────────
  'Größe (KB)': 'Die Dateigröße beim Anhängen, auf volle Kilobyte aufgerundet.',
  'SHA-256':
    'Die Prüfsumme des Inhalts beim Anhängen. Ergibt dieselbe Datei im Ordner heute eine andere, ist es nicht mehr dieselbe Datei.',
  Angehängt: 'Der Tag, an dem die Datei in den Projektordner kam.',
  // ─── DIE SPALTEN DER ANSCHLUSSLISTE (`lib/portTrace.ts`, 2026-09-23) ──────
  //
  // „Maske", „IP", „VLAN", „Segment", „Rolle", „Quelle", „Widerspruch",
  // „Switch" und „Weg" stehen schon oben und werden bewusst WEITERVERWENDET
  // statt neu erfunden: eine zweite Vokabel fuer dieselbe Sache waere genau
  // die Krankheit, gegen die dieses Lexikon geschrieben ist.
  Rack: 'Das Rack, in dem das Gerät steht — die Beschriftung aus dem Rack-Editor. Leer heißt: das Gerät ist keinem Rack zugeordnet, nicht dass es frei steht.',
  Seriennummer: 'Die Seriennummer, wie sie am Gerät steht. Freitext — der Plan prüft sie nicht.',
  'Netz (CIDR)':
    'Das Netz aus IP und Maske in Kurzschreibweise (10.0.0.0/24). Gerechnet, nicht eingetragen: fehlt eine der beiden Angaben, bleibt die Spalte leer statt eine Maske anzunehmen.',
  'Anschluss am Gerät':
    'Die Buchse am Gerät selbst, an der der verfolgte Weg beginnt — so beschriftet, wie sie im Plan heißt.',
  Kabeltyp: 'Der Typ des ersten Kabels (Cat6, OS2 …), wie er am Kabel im Plan steht.',
  Patchfeld:
    'Das ERSTE Patchfeld auf dem Weg zum Switch. Liegen mehrere dazwischen, stehen sie vollständig in „Weg“; wie viele es sind, sagt „Stationen“.',
  'Patchfeld-Rack': 'Das Rack, in dem dieses Patchfeld steht.',
  'Port hinten':
    'Die Buchse des Patchfelds, an der der Weg ankommt — in einer Festinstallation die fest verlegte Seite.',
  'Port vorn':
    'Die gleichnummerige Buchse auf der anderen Seite desselben Patchfelds, auf der es weitergeht. Abgeleitet aus der Bauart (Position n auf Position n), nicht aus einem Betriebszustand: ein gestecktes Rangierkabel, das die Normalisierung aufhebt, weiß der Plan nicht.',
  Stationen:
    'Wie viele Zwischenstationen (Patchfelder, Wandler, Adapter) zwischen Gerät und Switch liegen. 0 heißt: direkt gesteckt.',
  'Kabel zum Switch':
    'Das letzte Kabel des Weges — das, was im Switch steckt. Ohne Zwischenstation ist es dasselbe wie „Kabel“.',
  'Switch-Port': 'Der Port am Switch, so beschriftet, wie er dort aufgedruckt ist.',
}

/**
 * Das Lexikon fuer genau die Spalten, die auf diesem Blatt vorkommen.
 *
 * Nicht das ganze Lexikon: 134 Zeilen unter einer siebenspaltigen Liste waeren
 * kein Nachschlagewerk, sondern Ballast, und der Leser gaebe nach der dritten
 * Zeile auf.
 */
export const dictionaryRows = (headers: string[]): CsvCell[][] =>
  headers.map((h) => [h, COLUMN_GLOSSARY[h] ?? UNDESCRIBED])

/** Die Spalten dieses Blatts, fuer die noch kein Eintrag existiert. */
export const undescribedColumns = (headers: string[]): string[] =>
  headers.filter((h) => !(h in COLUMN_GLOSSARY))

/**
 * Der Lexikon-Block, wie er unter die Daten gehaengt wird.
 *
 * Als Zeilen und nicht als fertiger Text, damit der CSV-Bauer sie genauso
 * maskiert wie alle anderen — eine Bedeutung mit einem Semikolon darin haette
 * sonst die Spalten verschoben.
 */
export const dictionaryBlock = (headers: string[], columns: number): CsvCell[][] => {
  const pad = (row: CsvCell[]): CsvCell[] => {
    const out = [...row]
    while (out.length < Math.max(1, columns)) out.push('')
    return out
  }
  return [pad([]), pad([DICTIONARY_MARKER]), ...dictionaryRows(headers).map(pad)]
}
