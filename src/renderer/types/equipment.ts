export type ConnectorType =
  | 'XLR'
  | 'BNC'
  | 'HDMI'
  | 'Ethernet/RJ45'
  | 'Fiber'
  | 'SFP'
  | 'SFP+'
  | 'DIN'
  | 'DisplayPort'
  | 'USB'
  | 'USB-C'
  /** Generic Triax-Single-Coax (analoge HDTV-Kamerakabel-Strecke). */
  | 'Triax'
  /** #376 — Triax-Subtypes je System/Hersteller. Mechanisch teilweise
   *  inkompatibel zueinander, deshalb separat gefuehrt damit die
   *  BOM/Patch-Liste den richtigen Stecker zeigt. */
  | 'Triax (Damar & Hagen)'
  | 'Triax (Fischer)'
  /** #376 — SMPTE 304M Hybrid-Fiber-Kamerakabel-Stecker. Mechanisch
   *  unabhaengig vom (analogen) Triax. Lemo 3K.93C/311 ist der EBU-
   *  Industrie-Standard; Neutrik OpticalCON Dragonfly ist eine
   *  Touring/Stage-Variante. */
  | 'LEMO 3K.93C (SMPTE 304M)'
  | 'Neutrik Dragonfly (SMPTE 304M)'
  /**
   * #885 — die beiden Breakout-Buchsen von Neutrik: aussen EIN Stecker,
   * innen zwei bzw. vier Fasern.
   *
   * Sie stehen als eigene Typen und nicht als Freitext in `fiberConnector`,
   * weil die Faserzahl an ihnen haengt: „opticalCON" allein sagt nicht, ob
   * zwei oder vier Fasern durchgehen — und genau danach fragt jede
   * Patchliste. Der Breakout selbst steht in `port.fasern`; diese Typen
   * sagen, was aussen sitzt.
   */
  | 'Neutrik opticalCON DUO'
  | 'Neutrik opticalCON QUAD'
  | 'Wireless/RF'
  | 'VGA'
  | 'DVI'
  | 'DB9'
  | 'DB25'
  /**
   * Klinke ohne Angabe von Groesse und Beschaltung (#832).
   *
   * ─── WARUM DER GENERISCHE WERT BLEIBT ────────────────────────────────────
   *
   * Weil er eine Aussage traegt, die die Untertypen nicht traegen: „hier
   * sitzt eine Klinke, und niemand hat gesagt, welche". Ein bestehender Plan
   * mit `Klinke` sagt genau das — ihn auf `Jack 6.35 mm TRS` zu migrieren
   * waere geraten, und die Zahl saehe danach aus wie eine Angabe des
   * Datenblatts. Dieselbe Regel wie beim Gebaeude-Werkzeug: was nicht
   * angegeben ist, wird nicht gerechnet.
   *
   * Neue Ports sollen einen der Untertypen bekommen. Der Plan-Check meldet
   * den generischen Wert deshalb als „nicht naeher bestimmt", ohne ihn falsch
   * zu nennen.
   */
  | 'Klinke'
  /**
   * #832 — Klinke nach Groesse UND Beschaltung, wie der Eigentuemer es
   * verlangt hat („klinke aufteilen in Mono (trs) Trrs usw. Und 3,5mm und
   * 6,3mm usw.").
   *
   * BEIDE Merkmale gehoeren dazu, und keines allein reicht:
   *   die GROESSE entscheidet, ob der Stecker ueberhaupt hineinpasst
   *   die BESCHALTUNG entscheidet, was ankommt — TS ist unsymmetrisch/mono,
   *   TRS je nach Geraet symmetrisch oder Stereo, TRRS traegt zusaetzlich ein
   *   Mikrofon oder eine Steuerader
   *
   * Wer nur die Groesse fuehrt, steckt ein Mono-Kabel in einen symmetrischen
   * Ausgang und sucht danach den Brumm.
   */
  | 'Jack 6.35 mm TS'
  | 'Jack 6.35 mm TRS'
  | 'Jack 3.5 mm TS'
  | 'Jack 3.5 mm TRS'
  | 'Jack 3.5 mm TRRS'
  | 'Jack 2.5 mm TRS'
  /**
   * Groesse bekannt, Beschaltung nicht (#832).
   *
   * ─── EIN EIGENER ZUSTAND UND KEIN NOTBEHELF ──────────────────────────────
   *
   * „6,3-mm-Klinke, TS oder TRS steht nirgends" ist etwas anderes als
   * „irgendeine Klinke" und etwas anderes als „6,3 mm TRS". Genau in diesem
   * Zustand sind die Datenblatt-Angaben der Kataloge: „Line Out (6.3mm)",
   * „Analog Audio In (3.5mm)" — die Groesse steht da, die Beschaltung nicht.
   *
   * Ohne diesen Wert haette man zwei Moeglichkeiten, und beide waeren
   * schlechter: den Port bei `Klinke` lassen und die Groesse wegwerfen, die
   * das Datenblatt nennt, oder eine Beschaltung dazuerfinden, die es nicht
   * nennt. Die Groesse traegt schon die Antwort auf die Frage, die im Aufbau
   * am haeufigsten gestellt wird — passt mein Stecker hinein.
   */
  | 'Jack 6.35 mm'
  | 'Jack 3.5 mm'
  | 'Mini-XLR'
  | 'HD-BNC'
  | 'Mini-HDMI'
  /** B-46 — HDMI Typ D. Fehlte, obwohl `HDMI` (Typ A) und `Mini-HDMI` (Typ C)
   *  da waren: an jeder kleinen Kamera und jedem Pi sitzt genau dieser
   *  Stecker, und das Beispiel des Eigentuemers („Micro HDMI auf HDMI") liess
   *  sich ohne ihn nicht einmal benennen. */
  | 'Micro-HDMI'
  | 'F-Connector'
  | 'GG45'
  | 'Kleeblatt'
  | 'IEC 230V'
  | 'PowerCON'
  | 'Schuko 230V'
  | 'C7 Eurostecker'
  | 'CEE16'
  | 'CEE32'
  | 'CEE63'
  | 'Powerlock'
  | 'Socapex'
  | 'Harting'
  /** Licht (DMX), Legacy-Analog-Video und Patchbay/Coax-Varianten. */
  | 'DMX 5-pol (XLR)'
  | 'DMX 3-pol (XLR)'
  | 'Cinch/RCA'
  | 'SCART'
  | 'S-Video'
  | 'TT/Bantam'
  | 'Mini-BNC'
  | 'Micro-BNC'
  /** 75-Ohm-Kleinkoax ("mini DIN"), z. B. DeckLink Quad 2 — nicht dasselbe wie Micro-BNC. */
  | 'DIN 1.0/2.3'
  /**
   * ─── DIE 36 STECKER, DIE DER AUSWAHLDIALOG SCHON KANNTE (2026-09-24) ─────
   *
   * `lib/connectorCatalog.ts` fuehrt seit #170 einen nach Funktion gruppierten
   * Stecker-Katalog mit Symbolen — und sein Kopf erklaert, warum das ohne
   * Erweiterung dieser Union ging: „`connectorType` ist eh ein freier String".
   *
   * Das stimmte und war trotzdem ein Auseinanderlaufen. GEMESSEN am
   * 2026-09-24: 36 Stecker-Ids stehen im Katalog und NICHT hier. Der Nutzer
   * konnte sie im Patchblenden-Dialog also waehlen, und der Uebersetzer hat
   * seitdem keinen Tippfehler in ihnen gefunden — weil er sie nicht kannte.
   *
   * Sie stehen jetzt hier, mit den IDENTISCHEN Zeichenketten. Ein neuer,
   * schoenerer Name waere die dritte Vokabel gewesen und haette jeden
   * gespeicherten Plan gebrochen, der die zweite benutzt.
   *
   * ZWEI PAARE MEINEN DASSELBE und bleiben trotzdem beide stehen:
   * `opticalCON DUO`/`QUAD` (Katalog) neben `Neutrik opticalCON DUO`/`QUAD`
   * (Union, #885), und `powerCON Input`/`Output` (Katalog) neben `PowerCON`
   * (Union). Eines davon stillzulegen hiesse, gespeicherte Ports umzuschreiben
   * — `tests/steckerVokabular.test.ts` haelt die Paare fest, damit sie als
   * bekannte Doppelung sichtbar sind statt als Versehen.
   */
  | 'XLR 3 Male'
  | 'XLR 3 Female'
  | 'Combo XLR/Jack'
  | 'speakON 2 Pole'
  | 'speakON 4 Pole'
  | 'Binding Post'
  | 'XLR 4 Male'
  | 'XLR 4 Female'
  | 'XLR 5 Male'
  | 'XLR 5 Female'
  | 'XLR 6 Male'
  | 'XLR 6 Female'
  | 'XLR 7 Male'
  | 'XLR 7 Female'
  | 'MIDI'
  | 'S-VHS'
  | 'USB Type A'
  | 'USB Type B'
  | 'USB 3 Type A'
  | 'USB 3 Type B'
  | 'FireWire 400'
  | 'FireWire 800'
  | 'PS/2'
  | 'Fiber Optic LC'
  | 'Fiber Optic SC'
  | 'Fiber Optic ST'
  | 'Toslink'
  | 'opticalCON DUO'
  | 'opticalCON QUAD'
  | 'powerCON Input'
  | 'powerCON Output'
  | 'Lemo'
  | 'Tourine 25'
  | 'Tourine 37'
  | 'Generic'
  | 'Blanking Panel'
  /**
   * ─── DIE LUECKEN, DIE EIN BLICK IN EINE FREMDE DATENBANK GEZEIGT HAT ─────
   *
   * Aus der EasySchematic-Datenbank sind die NAMEN gelesen worden — welche
   * Steckerarten es in der Installations-AV ueberhaupt gibt. Die Daten der
   * Geraete kommen weiterhin aus den Herstellerblaettern; ein Steckername ist
   * keine Messung, sondern eine Vokabel.
   *
   * ZWEI STECHEN HERAUS. `Phoenix/Euroblock` und `Terminal Block` sind dort
   * mit zusammen 9513 Anschluessen der HAEUFIGSTE Stecker ueberhaupt —
   * Schraubklemmen, das Brot der Festinstallation. Dass wir sie bis heute
   * nicht kannten, sagt mehr ueber unseren bisherigen Zuschnitt (Show und
   * Broadcast) als ueber die Stecker.
   *
   * `DC Barrel` ist der dritte dieser Art: 716 Anschluesse dort, und jedes
   * Miniaturgeraet in unserem eigenen Decimator-Katalog hat einen. Der stand
   * bis heute als `Custom` da.
   *
   * Nicht uebernommen wurden `none`, `other` und `d-hole-insert` — das sind
   * keine Stecker, sondern das Fehlen eines Steckers bzw. ein Blech-Ausschnitt.
   */
  | 'Phoenix/Euroblock'
  | 'Terminal Block'
  | 'Bare Wire'
  | 'etherCON'
  | 'RJ11'
  | 'QSFP'
  | 'QSFP28'
  // 25GbE (PIXERA four RS), 400G-Uplinks und Thunderbolt-Capture: im
  // Event-/Verleihkatalog 2026-10-21 als eigene Bauform gebraucht.
  | 'SFP28'
  | 'QSFP-DD'
  | 'Thunderbolt'
  | 'USB Mini-B'
  | 'USB Micro-B'
  | 'DB15'
  | 'DB37'
  | 'Mini-DIN 4'
  | 'Mini-DIN 7'
  | 'Mini-DIN 8'
  | 'DIN 5-pol'
  | 'Mini-DisplayPort'
  | 'MPO'
  | 'NEMA 5-15 (Edison)'
  | 'NEMA L5-20'
  | 'NEMA L6-20'
  | 'NEMA L6-30'
  | 'NEMA L21-30'
  | 'IEC C15'
  | 'IEC C20'
  | 'powerCON TRUE1'
  | 'Cam-Lok'
  | 'DC Barrel'
  | 'PCIe 6-pin'
  | 'V-Mount'
  | 'D-Tap'
  | 'SMA'
  | 'RP-TNC'
  | 'Multipin'

  | 'Custom'

/**
 * Was eine Port-Gruppe IST (#832).
 *
 * `sonstige` steht mit drin und ist kein Notausgang: eine Anlage hat
 * Paarungen, die keine Liste vorwegnimmt (zwei Adern einer Steuerleitung,
 * Vor- und Ruecklauf einer Regelung). Sie mit einem Namen zu fuehren ist
 * ehrlicher, als sie in `stereo` zu pressen.
 */
export type PortGroupKind = 'stereo' | 'ms' | 'sum' | 'bridge' | 'powerlock' | 'sonstige'

/** All valid connector type values in display order. */
export const ALL_CONNECTOR_TYPES: ConnectorType[] = [
  'XLR', 'Mini-XLR',
  // #832 — die Untertypen stehen VOR dem generischen `Klinke`, damit die
  // bestimmte Angabe die naheliegende ist und die unbestimmte die Ausnahme.
  'Jack 6.35 mm TS', 'Jack 6.35 mm TRS', 'Jack 6.35 mm',
  'Jack 3.5 mm TS', 'Jack 3.5 mm TRS', 'Jack 3.5 mm TRRS', 'Jack 3.5 mm',
  'Jack 2.5 mm TRS', 'Klinke',
  'BNC', 'HD-BNC', 'HDMI', 'Mini-HDMI', 'Micro-HDMI', 'Ethernet/RJ45', 'GG45', 'Fiber', 'SFP', 'SFP+', 'DIN',
  'DisplayPort', 'VGA', 'DVI', 'USB', 'USB-C',
  'Triax', 'Triax (Damar & Hagen)', 'Triax (Fischer)',
  'LEMO 3K.93C (SMPTE 304M)', 'Neutrik Dragonfly (SMPTE 304M)',
  'Neutrik opticalCON DUO', 'Neutrik opticalCON QUAD',
  'F-Connector', 'DB9', 'DB25', 'Wireless/RF',
  'DMX 5-pol (XLR)', 'DMX 3-pol (XLR)', 'Cinch/RCA', 'SCART', 'S-Video', 'TT/Bantam', 'Mini-BNC', 'Micro-BNC', 'DIN 1.0/2.3',
  'IEC 230V', 'PowerCON', 'Schuko 230V', 'C7 Eurostecker',
  'CEE16', 'CEE32', 'CEE63', 'Powerlock', 'Socapex', 'Harting', 'Kleeblatt',
  // 2026-09-24 — Gleichstand mit `connectorCatalog.ts` (36) und die
  // Vokabel-Luecken aus der Installations-AV (33). Siehe Kopf der Union.
  'XLR 3 Male', 'XLR 3 Female', 'Combo XLR/Jack', 'speakON 2 Pole', 'speakON 4 Pole', 'Binding Post', 'XLR 4 Male', 'XLR 4 Female', 'XLR 5 Male', 'XLR 5 Female', 'XLR 6 Male', 'XLR 6 Female', 'XLR 7 Male', 'XLR 7 Female', 'MIDI', 'S-VHS', 'USB Type A', 'USB Type B', 'USB 3 Type A', 'USB 3 Type B', 'FireWire 400', 'FireWire 800', 'PS/2', 'Fiber Optic LC', 'Fiber Optic SC', 'Fiber Optic ST', 'Toslink', 'opticalCON DUO', 'opticalCON QUAD', 'powerCON Input', 'powerCON Output', 'Lemo', 'Tourine 25', 'Tourine 37', 'Generic', 'Blanking Panel', 'Phoenix/Euroblock', 'Terminal Block', 'Bare Wire', 'etherCON', 'RJ11', 'QSFP', 'QSFP28', 'SFP28', 'QSFP-DD', 'Thunderbolt', 'USB Mini-B', 'USB Micro-B', 'DB15', 'DB37', 'Mini-DIN 4', 'Mini-DIN 7', 'Mini-DIN 8', 'DIN 5-pol', 'Mini-DisplayPort', 'MPO', 'NEMA 5-15 (Edison)', 'NEMA L5-20', 'NEMA L6-20', 'NEMA L6-30', 'NEMA L21-30', 'IEC C15', 'IEC C20', 'powerCON TRUE1', 'Cam-Lok', 'DC Barrel', 'PCIe 6-pin', 'V-Mount', 'D-Tap', 'SMA', 'RP-TNC', 'Multipin',
  'Custom',
]

import type { SignalStandard } from './cableSpec'
import type { AdapterSpec } from './adapter'
import type { SdiCapabilities } from './videoFormat'
import type { InstallStatus, ServiceRecord } from './lifecycle'
import type { CircuitKind } from '../lib/circuitSolver'

export interface Port {
  id: string
  name: string
  /** v7.9.113 / Issue #232 — Original Template-Name. Wird beim Anlegen
   *  vom Library-Template gesetzt und NICHT vom User editiert. Genutzt
   *  beim Cable-Reconnect mit Label-Swap-Feature: alter Port wird auf
   *  seinen originalName zurueckgesetzt, der vom User vergebene Name
   *  wandert mit dem Kabel auf den neuen Port. */
  originalName?: string
  /** v7.9.130 / Issue #251 — Anzeige-Nummer unabhaengig vom Label.
   *  Default ist die Position im Array (1-basiert), kann aber pro
   *  Port ueberschrieben werden. Anwendungsfaelle:
   *  - User loescht Port 3 — die uebrigen behalten ihre Original-
   *    Nummern (4 wird nicht zu 3).
   *  - Videohub-Hardware ist anders nummeriert als unser Slot-Array.
   *  - Doppelte Nummern werden vermeidbar weil der User explizit
   *    festlegt, was angezeigt wird.
   *  WICHTIG: Das Wire-Protokoll (Videohub, ATEM) nutzt weiter den
   *  Array-Index — `portNumber` ist nur fuer die ANZEIGE. */
  portNumber?: number
  /** v7.9.124 / Bug-2 + Bug-3 — Optionale ATEM-Source-ID-Ueberschreibung.
   *  Wenn gesetzt: dieser CP-Port wird im MV-Config-Dialog mit dieser
   *  Source-ID adressiert (statt idx+1). Ermoeglicht offline-Setup
   *  fuer AUX (8001+), Color-Gens (2001+), Media-Player (3010/3020),
   *  PGM (10011) und PVW (10010) — also alles was nicht ein physischer
   *  ATEM-Input ist. Wird ignoriert wenn der ATEM live verbunden ist
   *  (dann gewinnt die echte state.inputs-Liste). */
  atemSourceId?: number
  /**
   * Klemmennummer im Schaltbild (2026-09-08).
   *
   * Eine Wechselschaltung unterscheidet Klemme 1 von Klemme 2 — vertauscht
   * man sie, brennt die Leuchte bei genau den umgekehrten
   * Schalterstellungen. Sie aus der REIHENFOLGE der Ports abzuleiten waere
   * eine stille Umverdrahtung bei jedem Umsortieren (derselbe Befund wie
   * B-33 fuer die Port-Nummerierung), deshalb steht sie am Port.
   *
   * Ohne Angabe gilt Klemme 0. Welche Nummern eine Bauart kennt, steht in
   * `CIRCUIT_KIND_INFO` (`types/circuit.ts`).
   */
  circuitTerminal?: number
  /**
   * Absicherung DIESES Abgangs in Ampere (B-52, 2026-09-08).
   *
   * Am PORT und nicht in einem eigenen Objekt: ein Verteiler mit acht
   * Abgaengen hat acht Absicherungen, und eine Liste daneben waere ein
   * zweiter Ort fuer dieselbe Aussage — beim Umsortieren der Anschluesse
   * laufen die beiden auseinander. Genau dieser Befund steht in B-33 fuer
   * die Port-Nummerierung und ueber `circuitTerminal` fuer die Klemme.
   *
   * ANGEGEBEN, NIE GERATEN. Ohne Wert ist die Absicherung unbekannt und
   * wird auch so genannt; sie aus dem Steckertyp abzuleiten („CEE16 also
   * 16 A") waere ein Namensabgleich fuer eine folgenreiche Aussage
   * (ADR-002) — die Buchse sagt, was hineinpasst, nicht was davor haengt.
   */
  absicherungA?: number
  /**
   * Die Adresse dieses Anschlusses IM STEUER-PROTOKOLL des Geraets (S-2).
   *
   * Nur noetig, wo das Protokoll sie nicht selbst festlegt. Beim Videohub tut
   * es das: „VIDEO OUTPUT ROUTING: <output> <input>" zaehlt beides 0-basiert
   * ueber die Anschluesse des Geraets, also ist die Position die Nummer, und
   * dieses Feld bleibt leer.
   *
   * Beim Mischer nicht. Der ATEM spricht Quellen-Nummern (Eingang 1 ist 1,
   * ein Mediaplayer 3010, ein Aux-Ausgang 8001 aufwaerts) und Busse
   * (Programm ueber den Mix-Effect, Aux ueber eine eigene Zaehlung). Sie aus
   * der Reihenfolge zu erraten ergaebe einen Befehl an den falschen Bus —
   * derselbe Fehler, den `circuitTerminal` oben fuer die Klemmen verhindert,
   * nur dass er hier an eine laufende Anlage geht.
   *
   * Ohne Angabe wird fuer dieses Protokoll NICHT gesendet, und die
   * Oberflaeche nennt den Anschluss, dem die Nummer fehlt.
   */
  control?: import('./switcherControl').PortControl
  /**
   * #1095 — Pin assignment of this connector, as published by the
   * manufacturer. Only set where the connector carries something other than
   * its usual signal (e.g. an RJ45 wired for analog talkback instead of
   * Ethernet). `pinoutSource` names the document it comes from.
   */
  pinout?: { pin: number; signal: string }[]
  pinoutSource?: string
  type: string
  connectorType: ConnectorType
  /** Optional side override on the node (default comes from input/output + mirror). */
  side?: 'left' | 'right'
  /** Optional signal standard declared for this port (e.g. SDI-12G on a camera out). */
  standard?: SignalStandard
  /**
   * #1280 — ST 2110-21 Profil eines ST-2110-20-Ports: am Ausgang das
   * Sendeprofil (N, NL, W), am Eingang der Empfaengertyp (N oder W).
   * Siehe `lib/st2110.ts`.
   */
  st2110_21?: import('../lib/st2110').St2110_21Profil
  /** #286 — Inhaltliches Label fuer das gefuehrte Signal: "PGM", "PVW",
   *  "MV1", "Cam1" etc. Trennt die Information "WAS geht hier durch?"
   *  vom Hardware-Standard (SDI 3G/12G) und vom Hauptnamen. Wenn gesetzt,
   *  wird es auf dem Canvas als Haupt-Label gerendert und in ATEM-/
   *  Videohub-Exports bevorzugt (vor `port.name`). Bleibt undefined wenn
   *  der Port nur einen Standard / Hardware-Anschluss repraesentiert. */
  contentLabel?: string
  /** v7.5.0 — per-port SDI capabilities. A device with a mixed SDI port
   *  layout (e.g. some BNC are 12G level A, others 6G only, others
   *  HD-SDI) can declare each port's spec individually here. The
   *  device-level `equipment.sdiCaps` stays as a fallback default
   *  when the port doesn't override it. */
  sdiCaps?: import('./videoFormat').SdiCapabilities
  /** v7.9.7 — Quad-Link Set: vier BNC-Ports mit gleichem
   *  `quadLinkGroup`-String bilden zusammen ein 4K-Quad-Link-Bündel.
   *  Free text ID (z.B. 'QL-1', 'QL-2'); pro Gerät beliebig viele
   *  Sets möglich. UI warnt wenn eine Gruppe nicht 4 Ports hat. */
  quadLinkGroup?: string
  /** #370 — Dual-Link Set: zwei BNC-Ports mit gleichem `dualLinkGroup`-
   *  String bilden zusammen ein Dual-Link-Paar (HD/3G, SMPTE 372M).
   *  Free text ID (z.B. 'DL-1'); UI warnt wenn eine Gruppe nicht genau
   *  2 Ports hat. Analog zu `quadLinkGroup`. */
  dualLinkGroup?: string
  /**
   * #832 — Ports, die zusammen EINEN Anschluss bilden.
   *
   * Woertlich aus der Meldung des Eigentuemers: „Inputs und Outputs
   * gruppieren. Z.b 2 Mono Klinken als ein Stereo kennzeichnen."
   *
   * ─── WARUM NICHT `dualLinkGroup` MITBENUTZT WIRD ─────────────────────────
   *
   * Weil die beiden verschiedene Dinge behaupten. `quadLinkGroup` und
   * `dualLinkGroup` tragen eine PROTOKOLL-Aussage: vier bzw. zwei BNC fuehren
   * gemeinsam ein SDI-Bild nach SMPTE 425-5 / 372M. Das lesen die ATEM- und
   * Videohub-Ausgaben, und dort haengt Verhalten daran.
   *
   * Diese Gruppe behauptet nichts ueber ein Protokoll. Sie sagt: „diese zwei
   * Buchsen gehoeren zusammen, im Aufbau steckt man beide oder keine". Wer
   * das in `dualLinkGroup` schriebe, meldete ein Stereo-Paar als SDI-
   * Dual-Link — an eine Kreuzschiene, die es zu schalten versucht.
   *
   * ─── DREI FELDER, UND JEDES TRAEGT ETWAS, DAS DIE ANDEREN NICHT TRAGEN ───
   *
   * `portGroup`      die Zugehoerigkeit  (freie Id, wie bei den SDI-Gruppen)
   * `portGroupKind`  was die Gruppe IST  (Stereo, M/S, Summe …)
   * `portGroupRole`  welche Rolle DIESER Port darin hat (L, R, M, S …)
   *
   * Die Rolle steht am Port und nicht in der Reihenfolge der Liste. Das ist
   * dieselbe Lehre wie B-33 (Port-Nummern) und wie die Klemmennummer oben:
   * wer sie aus der Position ableitet, vertauscht links und rechts, sobald
   * jemand die Liste umsortiert — und merkt es erst im Saal.
   */
  portGroup?: string
  portGroupKind?: PortGroupKind
  /** Rolle dieses Ports in seiner Gruppe. Kurz und frei: `L`, `R`, `M`, `S`,
   *  `+`, `-`. Leer heisst „nicht gesagt" und ist erlaubt: eine Gruppe zu
   *  benennen ist schon eine Angabe, auch ohne die Rollen. */
  portGroupRole?: string
  /**
   * #838 — Dieser Name kommt vom Nutzer und wird nicht ueberschrieben.
   *
   * ─── WOGEGEN ER SCHUETZT ─────────────────────────────────────────────────
   *
   * `PortList.renameIfDefault` benennt einen Port um, sobald Steckertyp oder
   * Standard wechseln UND der Name noch dem Vorgabe-Muster entspricht
   * (`Input 1`, `In 3`, `Out 4`): aus `Input 1` wird `SDI 1`. Das ist die
   * ausdrueckliche Entscheidung aus #175 und erspart das Umbenennen bei
   * jedem Typwechsel.
   *
   * Ihr Preis faellt an genau einer Stelle an: WER EINEN PORT BEWUSST `In 5`
   * NENNT, IST VON EINEM VORGABENAMEN NICHT ZU UNTERSCHEIDEN — und verliert
   * ihn beim naechsten Steckertyp-Wechsel. Die Loesung war nicht, die Regel
   * zu kippen (dann kaeme das Umbenennen bei jedem Typwechsel zurueck),
   * sondern die fehlende Angabe nachzureichen: woher der Name stammt.
   *
   * ─── WARUM ES KEINE MIGRATION DAZU GIBT ──────────────────────────────────
   *
   * Weil sie luegen muesste. In einem alten Projekt steht am Port nur der
   * Name, und ihm sieht niemand an, wer ihn geschrieben hat: `SDI 1` kann
   * getippt sein ODER von `renameIfDefault` stammen — das Muster erzeugt
   * genau solche Namen. Ein Migrationslauf, der jeden Nicht-Vorgabenamen als
   * „vom Nutzer" markierte, traege eine Behauptung ins Projekt-File, die es
   * nicht belegen kann.
   *
   * Fehlt das Feld, entscheidet weiter `isDefaultName` allein — also genau
   * das Verhalten von vorher. Alte Projekte werden dadurch nicht schlechter,
   * und der erste getippte Name setzt das Merkmal.
   */
  nameFromUser?: boolean
  /** v7.9.14 — Wenn dieses Equipment ein Black-Box-Rack ist, markiert
   *  jeder externe Port aus welchem internen Rack-Gerät er stammt
   *  (Index in rackInternalSnapshot.items). EquipmentNode nutzt diese
   *  Info um Ports nach Gerät zu gruppieren (Color-Band + aligned
   *  In/Out auf gleicher Höhe). Read-only — bei Nicht-Rack-Items oder
   *  legacy-Rack-Items ohne Snapshot ignoriert. */
  rackOriginDeviceIndex?: number
  rackOriginDeviceName?: string
  /** #1393 — Port einer gesteckten Karte: Id aus `kartenrahmen.karten`. */
  kartenId?: string
  /** v7.9.17 — Ursprünglicher Port-Name im Quell-Gerät (also OHNE
   *  "Device · "-Präfix). Wird genutzt um interne Cable-Endpunkte
   *  aus rackInternalSnapshot.cables (by-name) auf reale Port-Handles
   *  zu mappen. */
  rackOriginPortName?: string
  /** v7.9.17 — Markiert dass dieser Port intern im Rack mit einem
   *  anderen Port verbunden ist (also nicht "extern frei"). Vorher
   *  wurden solche Ports gefiltert; jetzt zeigen wir sie ausgegraut +
   *  non-connectable, damit der User sieht WELCHE Ports intern belegt
   *  sind und WIE die Verkabelung im Rack läuft. */
  rackInternallyConnected?: boolean
  /**
   * Direction of the port. Defaults to the array it lives in (`inputs` → 'in',
   * `outputs` → 'out'). A port marked `bidirectional` (e.g. an RJ45 network
   * port) can be used as both source and target for cables.
   */
  direction?: 'in' | 'out' | 'bidirectional'
  /**
   * #597 — ID der NetBox-Komponente (Interface, FrontPort, PowerPort, …),
   * aus der dieser Port importiert wurde, zusammen mit ihrem NetBox-
   * `object_type` (`interface`, `frontport`, …). Beides zusammen ist der
   * stabile Schlüssel, über den der Aktualisieren-Lauf bereits importierte
   * Ports wiederfindet und Kabel-Endpunkte auflöst. Bidirektionale
   * NetBox-Komponenten erzeugen ein gespiegeltes In/Out-Paar — beide Ports
   * tragen dieselbe `netboxId`.
   */
  netboxId?: number
  netboxObjectType?: string
  /** #1240 — IS-04-Sender- bzw. Receiver-UUID, aus der dieser Port eingelesen wurde. */
  nmosId?: string
  /**
   * #410 — Steckverbinder-Geschlecht (male/female). Optional; alte Projekte
   * heilen zu undefined. Wird als ♂/♀ am Port-Handle gezeigt und in
   * Patchliste/Etiketten durchgereicht — relevant fuer die Kabel-Konfektion
   * (welches Kabelende braucht welchen Stecker). Unabhaengig von `direction`
   * (Signal-Richtung) und `connectorType` (Bauform).
   */
  gender?: 'male' | 'female'
  /**
   * For Fiber ports: SFP module form-factor (e.g. "SFP", "SFP+", "QSFP+", "SFP28").
   * Only shown in the UI when connectorType === 'Fiber'.
   */
  sfpType?: string
  /**
   * For Fiber ports: transceiver standard / reach designation
   * (e.g. "1G-LX", "10G-SR", "10G-LR", "25G-SR").
   */
  sfpStandard?: string
  /**
   * For Fiber ports: wavelength in nm as a string (e.g. "850", "1310", "1550").
   */
  sfpWavelength?: string
  /**
   * For Fiber ports: module vendor (e.g. "Cisco", "Aruba", "Ubiquiti", "FS.com").
   */
  sfpVendor?: string
  /**
   * #362 — Optischer Steckverbinder-Subtyp eines Fiber-Ports/-Kabels
   * (LC / SC / ST / FC / E2000 / MPO-MTP / opticalCON / LEMO). Unabhängig
   * vom SFP-Formfaktor (`sfpType`). Erscheint in Properties + BOM/Etiketten.
   */
  fiberConnector?: string
  /**
   * #362 — Faserklasse: Multimode OM1–OM5 bzw. Singlemode OS1/OS2.
   * Bestimmt die Default-Reichweite/Bandbreite der Faser.
   */
  fiberClass?: string
  /**
   * #885 — der Breakout dieser Buchse: welche Fasern liegen dahinter.
   *
   * Leer/fehlend heisst „nicht aufgeteilt" und ist der Normalfall — eine
   * LC-Duplex-Buchse braucht das nicht. Eine opticalCON QUAD schon: dort
   * haengt an der Faser-Nummer, welches Kabel Licht fuehrt.
   *
   * Warum die Liste hier steht und nicht als vier Kabel im Plan, steht im
   * Kopf von `types/fiber.ts`.
   */
  fasern?: import('./fiber').Faser[]
  /**
   * v7.9.77 / #170 — Manual position override of the port-dot on the
   * device's rack-panel (front oder rear). Normalized 0..1 across the
   * panel face (0=links/oben, 1=rechts/unten). Wenn nicht gesetzt,
   * verteilt der Renderer die Ports gleichmäßig (Default-Layout).
   * Wird interaktiv per Drag in 2D-Rack-Preview / 3D-View gesetzt, damit
   * die Dots zu importierten Front-/Rear-Panel-Fotos passen.
   */
  panelPosX?: number
  panelPosY?: number
  /**
   * #879 — Durchmesser des Ausschnitts in Millimetern, den dieser Stecker
   * in der Frontplatte braucht.
   *
   * EINGETRAGEN, nie geraten. Ein D-Loch misst 24 mm, eine BNC-Durchfuehrung
   * je nach Bauform 10 bis 12,7 mm — welche gilt, steht im Dokument des
   * Herstellers und nicht in diesem Programm. Ohne die Angabe prueft
   * `plattenBefunde` diesen Stecker NICHT auf Ueberschneidung und sagt das:
   * eine Platte ohne Ausschnittmasse ist nicht kollisionsfrei, sie ist
   * ungeprueft.
   */
  ausschnittMm?: number
  /**
   * v7.9.81 / #170 — Auf welcher Rack-Face (Front/Rear) der Port
   * physisch sitzt. Unabhängig davon ob Input/Output (das ist die
   * Signal-Richtung). Default-Annahme bei fehlendem Wert: 'rear' —
   * weil bei den meisten Rack-Geräten ALLE Anschlüsse hinten sind
   * (Patchblenden + 2-seitige Geräte sind die Ausnahme).
   * User kann Ports einzeln oder in Bulk auf die andere Seite flippen
   * (Rack-Builder Placement-Properties).
   */
  rackSide?: 'front' | 'rear'
}

/** v7.5.0 — a named operating mode for a device whose port layout
 *  changes depending on configuration (e.g. media-server boards,
 *  modular processors). Each mode owns its own ports; switching the
 *  active mode on an EquipmentItem rewrites its `inputs`/`outputs`
 *  to the mode's snapshot. */
export interface DeviceMode {
  id: string
  name: string
  /** Optional description that surfaces in the mode picker, e.g.
   *  "12G IN / 4× HDMI OUT" or "Standalone (1× SDI passthrough)". */
  description?: string
  inputs: Port[]
  outputs: Port[]
  /** #124 — Optionale Ressourcen-Werte pro Modus. Wenn gesetzt,
   *  überschreiben sie beim Aktivieren des Modus die gleichnamigen
   *  Geräte-Felder (z. B. höhere Leistung im 4K-Modus). `undefined`
   *  lässt den Geräte-Wert unverändert. */
  powerWatts?: number
  weightKg?: number
}

// ───────────────────────────────────────────────────────────────────────────
// Videohub-Routing (ADR-001, Inkrement 0)
//
// Der Kreuzpunkt-Zustand lag bisher nur im Komponenten-State des Export-
// Dialogs und ging beim Schliessen verloren; benannte Salvos lagen in
// localStorage pro Geraet, also ausserhalb des Projektfiles — nicht
// versioniert, nicht mit dem Projekt teilbar, nicht exportierbar.
//
// exportVideohub.ts sagt es im eigenen Kommentar: "the canvas has no routing
// data yet". Damit ist die Kette Kamera -> Router -> Mischer-Input nicht
// ableitbar, und genau die verlangt die Recherche (Tally-Segment, woertlich:
// "camera-to-input-to-tally-address-to-lamp map"). Deshalb wandert der
// GEPLANTE Routing-Zustand ins Projekt.
//
// Eigentumsregel aus ADR-001: der Videohub besitzt seine echten Kreuzpunkte,
// wir besitzen den PLAN. Deshalb heisst das Feld `planned` und nicht `state` —
// ein spaeter gelesener Ist-Zustand bekommt ein eigenes Feld mit eigener
// Provenienz und ueberschreibt den Plan nicht.
// ───────────────────────────────────────────────────────────────────────────

/** Ein Kreuzpunkt-Satz: `routing[outputIndex] = inputIndex`, beide 0-basiert. */
export type VideohubCrosspoints = Record<number, number>

/** Benannter Routing-Schnappschuss ("Salvo"). */
export interface VideohubSalvo {
  id: string
  name: string
  routing: VideohubCrosspoints
  /** ISO-Zeitstempel. */
  createdAt: string
}

/**
 * Die HERSTELLERNEUTRALE Form derselben Aussage: welcher EINGANGS-ANSCHLUSS
 * speist diesen AUSGANGS-ANSCHLUSS.
 *
 * `plannedCrosspoints[outputPortId] = inputPortId`.
 *
 * Warum es sie neben `VideohubCrosspoints` gibt: die Index-Tabelle passt zum
 * Videohub, weil dessen Protokoll selbst mit genau diesen Indizes spricht.
 * Zu sonst nichts. Ein Mischer schaltet ebenfalls Kreuzpunkte — was auf dem
 * Programm-Ausgang liegt, was auf einem Aux —, aber seine Nummern sind
 * andere (beim ATEM ist der Programm-Bus kein Ausgangs-Index, sondern ein
 * Mix-Effect, und Aux-Busse zaehlen getrennt), und die naechste Kreuzschiene
 * eines anderen Herstellers zaehlt schon wieder anders.
 *
 * Diese Form kennt keine Protokollnummern, sondern die Anschluesse, die im
 * Plan ohnehin stehen. Damit ist ein Weg Kamera -> Mischer -> Aux -> Monitor
 * ueberhaupt erst ableitbar; bis 2026-09-08 endete jeder Weg am Mischer,
 * weil nur ein Videohub weiterleitete.
 *
 * AUSGEWERTET WIRD SIE AN GENAU EINER STELLE: `lib/deviceCrosspoints.ts`.
 * Zwei Leser, die je eine Form kennen, waeren die Defektform
 * `zwei-rechnungen`.
 */
export type PlannedCrosspoints = Record<string, string>

/** Geplantes Routing eines Videohub-Geraets, Teil des Projekts. */
export interface VideohubRouting {
  /** Aktuell geplante Kreuzpunkte. */
  planned: VideohubCrosspoints
  /** Benannte Schnappschuesse, z. B. pro Sendungsteil. */
  salvos: VideohubSalvo[]
}

/**
 * #910 — Objektiv und Einstellung einer Kamera, aus dem MultiCam-Plan
 * (`camera-list` v2). Jedes Feld optional: was der Kameraplan nicht sagt,
 * steht hier nicht — eine fehlende Brennweite ist keine Brennweite von 0.
 */
export interface KameraOptik {
  objektivHersteller?: string
  objektivModell?: string
  /** Zoombereich des Objektivs in mm (bei Festbrennweite min = max). */
  brennweiteMinMm?: number
  brennweiteMaxMm?: number
  /** Mount des Objektivs laut Katalog. */
  objektivMount?: string
  /** Aktiver Mount am Kamerakoerper (kann per Adapter vom Objektiv abweichen). */
  kameraMount?: string
  /** Eingestellte Brennweite in mm. */
  brennweiteMm?: number
  /** Eingeschalteter Extender-Faktor (z. B. 2); fehlt, wenn keiner. */
  extender?: number
  /** Hoehe der Kamera ueber Boden in m, wenn der Kameraplan sie kennt. */
  hoeheM?: number
  /** Horizontaler Bildwinkel in Grad, wenn der Kameraplan ihn gerechnet hat
   *  (in der Suite ueber den Seed). */
  bildwinkelGrad?: number
  /** Sensorbreite in mm laut Kamera-Katalog (`optics/`), nur wenn eindeutig
   *  (ein Sensor-Modus, Objektiv am nativen Mount). Grundlage fuer den
   *  gerechneten Bildwinkel, wenn `bildwinkelGrad` fehlt. */
  sensorBreiteMm?: number
  /** camera-list v3: Ausrichtung in Grad, Konvention des Kameraplans
   *  (Pan 0 = nach rechts im Grundriss). */
  panGrad?: number
  /** camera-list v3: Neigung in Grad, negativ = nach unten. */
  neigungGrad?: number
}

/**
 * Ein gespeichertes PTZ-Preset, wie es der Kameraplan fuehrt (camera-list
 * v3). Der Stand des Speicherns steht dabei: ein Preset ist ein Zustand von
 * damals, nicht der heutige der Kamera.
 */
export interface KameraPreset {
  nummer: number
  name: string
  segment?: string
  panGrad: number
  neigungGrad: number
  brennweiteMm: number
  fokusM: number
  /** ISO — wann das Preset gespeichert wurde. */
  gespeichertAm: string
}

export interface EquipmentItem {
  id: string
  name: string
  /** Stabile Geraetetyp-Identitaet (GDTF/DIN-SPEC-15800-analog: FixtureTypeID)
   *  — opake, versionsstabile GUID des Geraete-MODELLS (nicht dieser Instanz;
   *  die Instanz-Identitaet ist `id`). Erlaubt es, ein Geraet ueber App-Grenzen
   *  (`.avplan`/camera-list) autoritativ auf sein Datenblatt/Ports aufzuloesen,
   *  statt ueber Namens-Substrings zu raten. Optional — manuell angelegte oder
   *  aus Rentman/GraphML importierte Geraete ohne Katalog-Zuordnung haben es
   *  nicht. */
  deviceTypeId?: string
  /** v7.9.127 — Optional Short-Form-Name fuer platzbegrenzte Kontexte
   *  wie Cable-Endpoint-Labels und Patchlisten. Wenn nicht gesetzt,
   *  wird er bei Bedarf aus `name` per `generateShortName()` abgeleitet.
   *  User kann ihn in den Properties ueberschreiben. Beispiel:
   *  "ATEM Constellation 8K" -> Auto "ATEM8K", User-Override frei. */
  shortName?: string
  /** #1188 — `shortName` wurde von „Kennungen neu vergeben" gesetzt
   *  (`lib/geraeteKennung.ts`) und darf beim naechsten Durchlauf neu vergeben
   *  werden. Fehlt die Marke bei gesetztem Kurznamen, ist er von Hand
   *  gesetzt und bleibt. */
  shortNameAuto?: boolean
  /** Optional subtitle shown below the device name (e.g. "PGM Monitor", "Cam 1"). */
  subtitle?: string
  /** Optional background/accent color for the node header (CSS hex, e.g. "#0f4c81"). */
  nodeColor?: string
  /** When true, inputs appear on the right side and outputs on the left side. */
  portsFlipped?: boolean
  category: string
  inputs: Port[]
  outputs: Port[]
  /** Explizit-Unbekannt-Marker fuer die Port-Belegung. Wird gesetzt, wenn ein
   *  Geraet aus einer fremden Domaene (z.B. MultiCam-Kamera-Import) uebernommen
   *  wurde, dessen reale I/O wir NICHT aus einem Datenblatt kennen. Statt eine
   *  plausible-aber-falsche Belegung zu erfinden (die still in BOM/Patchliste/
   *  Verkabelung eingeht), fuehren wir die Ports als leer + markiert und der
   *  Plan-Check fordert die Datenblatt-Ergaenzung ein. Sobald der User Ports
   *  ergaenzt, entfernt die Properties-Sektion das Flag. */
  portsUnknown?: boolean
  /** #906 — vor Ort erfasst, noch nicht ausgearbeitet: Name, Raum, vermutete
   *  Verbindung und Notiz stehen in `notes`, die Ports fehlen (`portsUnknown`).
   *  Die Marke haelt das Geraet in der Liste „Bestandsaufnahme", bis jemand
   *  es als erledigt abhakt. */
  erfasst?: { am: string; quelle: 'planer' | 'handy' }
  /** v7.5.0 — operating-mode-dependent port layouts (media servers,
   *  modular processors like Pixelhue P20 / Parco S3 / Brompton Tessera).
   *  Each mode carries its own `inputs` + `outputs`. When `activeModeId`
   *  is set to a mode's id, the equipment's live `inputs`/`outputs`
   *  arrays are replaced with that mode's port set — switching mode in
   *  the UI swaps the visible ports on the canvas. Cables that no
   *  longer find their port id are left orphaned (the user can
   *  re-route them). */
  modes?: DeviceMode[]
  activeModeId?: string
  /** Explicit flag: true when this is a 19" rack device. */
  isRackDevice?: boolean
  /** Optional rack height in HE/U for future 2D rack layouts. */
  rackUnits?: number
  /** #1051 — Half 19" width: two such devices share one U side by side. */
  rackHalfWidth?: boolean
  /** v7.9.9 — Snapshot der internen Rack-Verkabelung wenn das Item
   *  durch "Black-Box-Einfügen" auf das Canvas gelegt wurde. Wird vom
   *  EquipmentNode genutzt um die internen Verbindungen als Overlay
   *  im Karten-Body zu zeichnen, damit der User auf einen Blick sieht
   *  was im Rack passiert ohne die GroupPreset zu öffnen.
   *
   *  Items + Cables-Format ist eine vereinfachte Version der
   *  GroupPreset-Strukturen. Read-only — die echte Quelle ist nach wie
   *  vor der GroupPreset im projectStore. */
  rackInternalSnapshot?: {
    /** #335 — `rentmanId` pro Inhalt: ein als Rack importiertes Black-Box-Rack
     *  behält die individuellen Rentman-IDs seiner Geräte im Snapshot. */
    items: Array<{ name: string; startUnit: number; rackUnits: number; rentmanId?: string; bay?: number }>
    cables: Array<{
      fromItemIndex: number
      fromPortName: string
      toItemIndex: number
      toPortName: string
      color?: string
    }>
    totalUnits: number
    /** #1351 — racks of a rack set; missing for a single rack. */
    bays?: Array<{ name: string; totalUnits: number; depthMm?: number }>
    /** #1351 — case type of the set (lib/rackCaseTypes.ts). */
    enclosure?: string
  }
  /** Issue #61: Sub-canvas-per-rack. When a GroupPreset with `rack`
   *  metadata is placed via `placeGroupPreset`, every equipment item
   *  spawned by that placement is tagged with the same fresh
   *  `rackInstanceId`. The sub-canvas Rack-Editor uses this tag to
   *  filter the main project down to a single rack's contents while
   *  the underlying data lives in the same project store (so undo/
   *  redo and autosave keep working). `rackInstanceLabel` is set on
   *  every member so the editor can show a human title without
   *  consulting the originating preset (which may have been deleted). */
  rackInstanceId?: string
  rackInstanceLabel?: string
  /** Position inside a rack instance — measured in rack-units from the
   *  rack's top rail. Used by the Rack-Editor to render the 19" guide
   *  rails and snap devices to whole-HU rows. Only meaningful when
   *  `rackInstanceId` is set. */
  rackInstanceStartUnit?: number
  /** Optional source path from NetBox device-type-library. */
  netboxPath?: string
  /** Optional raw image URL for the front panel asset. */
  frontPanelImageUrl?: string
  /** Optional raw image URL for the rear panel asset. */
  rearPanelImageUrl?: string
  /** Optional crop meta for front panel images (normalized 0..1 values). */
  frontPanelCrop?: { x: number; y: number; width: number; height: number }
  /** Optional crop meta for rear panel images (normalized 0..1 values). */
  rearPanelCrop?: { x: number; y: number; width: number; height: number }
  rentmanId?: string
  /** Set to true when a Rentman re-fetch no longer finds this item in the project. */
  rentmanRemoved?: boolean
  /** #597 — `dcim.device`-ID aus der importierten NetBox-Instanz. Stabile
   *  Identität über Import-Läufe hinweg: der Aktualisieren-Lauf erkennt
   *  daran, welche Geräte bereits im Plan sind, und fügt nur Neues hinzu. */
  netboxId?: number
  /** #597 — Basis-URL der NetBox-Instanz, aus der das Gerät stammt. Trennt
   *  Geräte gleicher ID aus verschiedenen Instanzen (Test vs. Produktion). */
  netboxSourceUrl?: string
  /** Stable origin id from an imported yEd / GraphML node. Lets a
   *  re-import correlate the same device across runs even when names or
   *  positions change. Set by the GraphML import flow only. */
  graphmlId?: string
  /** Tracks how the device entered the project — used by the import
   *  dialog's diff view and by Rentman / GraphML re-imports so we know
   *  which subset of devices is replaceable. */
  importSource?: 'graphml' | 'rentman' | 'netbox' | 'multicam' | 'nmos' | 'manual'
  /** #1240 — IS-04-Device-UUID aus einer eingelesenen NMOS-Registry. Ein
   *  zweiter Import erkennt daran, was schon im Plan steht. */
  nmosId?: string
  /** #909 — Id der Kamera im MultiCam-Plan (`camera-list`). Stabile
   *  Identitaet ueber Import-Laeufe: der naechste Import aktualisiert dieses
   *  Geraet, statt ein zweites anzulegen. */
  multicamId?: string
  /** #909 — Projekt-Id des MultiCam-Plans, aus dem die Kamera stammt. Trennt
   *  `cam-1` aus zwei verschiedenen Plaenen; fehlt sie (Altdatei v1), gilt
   *  die Kamera-Id allein. */
  multicamProjectId?: string
  /** #909 — der letzte Import fand diese Kamera im MultiCam-Plan nicht mehr.
   *  Markiert statt geloescht: sie kann verkabelt sein, und das Kabel waere
   *  sonst still weg. */
  multicamRemoved?: boolean
  /** #910 — Optik der Kamera, wie der MultiCam-Plan sie gesetzt hat. */
  optik?: KameraOptik
  /** camera-list v3 — die PTZ-Presets aus dem Kameraplan. */
  kameraPresets?: KameraPreset[]
  x: number
  y: number
  width: number
  height: number
  /**
   * Wie gross der Nutzer dieses Geraet auf der Flaeche gezogen hat — ein
   * FAKTOR auf die Vorgabe-Groesse, Vorgabe 1 (fehlt also an Altdateien und
   * an jedem nie angefassten Geraet).
   *
   * Ausdruecklich ein eigenes Feld neben `width`/`height`: die beiden sind ein
   * Abbild der zuletzt GEMESSENEN Groesse, das `CanvasArea` nachfuehrt, und
   * koennen deshalb keine Absicht ausdruecken — die ganze Begruendung steht in
   * `lib/equipmentLayout.ts`. Dieses Feld entscheidet, jene beiden berichten.
   *
   * Grenzen und Stufung in `lib/raster.ts` (`skalaGrenzen`); dort wird daraus
   * das Layout gerechnet, und zwar so, dass die Buchsen in jeder Groesse auf
   * Gitterpunkten bleiben.
   */
  sizeScale?: number
  /**
   * #1423 — der an den Griffen gezogene Kasten in Flow-Pixeln, wie beim
   * Rahmen. Fehlt er, ist das Geraet so gross, wie sein Inhalt es braucht;
   * kleiner als der Inhalt wird es nie (`kastenMass` in
   * `lib/equipmentLayout.ts`). Wie `sizeScale` eine Absicht, getrennt von
   * `width`/`height`, die nur berichten.
   */
  boxWidth?: number
  boxHeight?: number
  /** Optional network/access info for devices that have it (cameras, switches, servers).
   *
   *  **Diese vier Felder SIND Schnittstelle 0** (Bedarf 19, siehe
   *  `types/network.ts`). Weitere Schnittstellen stehen in
   *  `networkInterfaces`; wer ALLE braucht, nimmt die Engstelle
   *  `lib/networkInterfaces.ts#deviceInterfaces` und nicht diese Felder
   *  direkt. Sie hier zu lassen ist Absicht: `ipAddress` steht an 95 Stellen
   *  in 36 Dateien, und jede uebersehene liest nach einem Umzug still
   *  `undefined` statt einer Adresse. */
  ipAddress?: string
  subnetMask?: string
  macAddress?: string
  /**
   * Bedarf 19 — die WEITEREN Netzwerk-Schnittstellen (Dante sekundaer,
   * ST 2110 blau, getrennte Steuerung). Schnittstelle 0 sind die Felder
   * darueber; hier stehen 1..n, damit es je Adresse genau ein Zuhause gibt.
   * Optional → alte Projekte heilen zu [].
   */
  networkInterfaces?: import('./network').NetworkInterface[]
  /** #946 — Streams, die das Geraet sendet oder empfaengt (RTSP, SRT, NDI …).
   *  Begruendung und Grenzen in `types/stream.ts`. */
  streams?: import('./stream').StreamEndpoint[]
  /**
   * Steuerung am Geraet (Kameras): der Weg, auf dem die LZ Camera Bridge
   * diesen Kopf faehrt, und die Nummer des Slots, den die Bruecke ihm gegeben
   * hat, nachdem der Raum an sie geschickt wurde. Das Steuern selbst passiert
   * in der Bruecke; hier steht nur, WIE sie das Geraet erreicht — so wie
   * `controlProtocol` es fuer Kreuzschiene und Mischer tut.
   */
  cameraControlPath?: import('../optics/types').ControlPath
  /** HTTP-CGI: welche Firmware-Familie (Vissonic/PTZOptics oder Sony SRG). */
  cameraControlFamily?: 'vissonic' | 'sony'
  /** Steuer-Port, wenn er vom Standard des Wegs abweicht. */
  cameraControlPort?: number
  /** Slot-Nummer in der Bruecke; vergeben beim Senden des Raums. */
  bridgeCameraNumber?: number
  /**
   * Wofuer die Adresse in den Alt-Feldern da ist. Ohne Angabe gilt
   * `unspecified` — geraten wird nicht: ob die eine IP einer Kamera ihre
   * Steuerung oder ihr Medienweg ist, weiss der Plan nicht, und eine geratene
   * Rolle erschiene in jeder Liste als Aussage.
   */
  primaryInterfaceRole?: import('./network').NetworkInterfaceRole
  /** #1372 — dieser Switch ist IGMP-Querier seines Netzes. */
  igmpQuerier?: boolean
  /** #1363 — wie viele Fluesse das Geraet traegt (Kanaele, Lizenz). Fehlt = keine Angabe. */
  flowLimit?: { senders?: number; receivers?: number }
  /** #1363 — aus welcher Geraetegruppe dieses Geraet platziert wurde: die Kopie, die
   *  Gruppe und sein Platz darin. Damit laesst sich ein neuer Stand der Gruppe uebernehmen. */
  groupInstance?: { id: string; presetId: string; index: number }
  username?: string
  password?: string
  notes?: string
  /** #373 — Kategorie-spezifische Fachdaten (Brennweite, PoE-Budget,
   *  Lichtstrom, Phasen, …). Schema je Kategorie in `lib/categorySchemas.ts`;
   *  hier nur die rohen Werte, damit sie mit Projekt-Datei und Library-Template
   *  mitwandern. Optional — Bestands-Geräte haben es nicht. */
  categoryProps?: Record<string, string | number | boolean>
  /**
   * DMX — Betriebsmodus, Universe und Startadresse dieses Geraets.
   *
   * ─── WARUM DAS NICHT IN `categoryProps` BLEIBT ───────────────────────────
   *
   * Dort standen bis 2026-09-10 zwei freie Felder, `dmxChannels` und
   * `dmxAddress` (`lib/categorySchemas.ts`, Kategorie „Licht"). Beide tippt
   * ein Mensch, und gerechnet wurde mit keinem von beiden — es gab weder eine
   * Universe-Nummer noch eine Pruefung auf Ueberschneidung.
   *
   * Vor allem aber kannte `dmxChannels` KEINEN MODUS. Ein Moving Head hat
   * nicht einen Fussabdruck, sondern je Modus einen: derselbe Robe-Kopf
   * belegt in Mode 1 etwas anderes als in Mode 2. Wer im Pult den einen faehrt
   * und im Plan mit der Zahl des anderen rechnet, bekommt ab dem ZWEITEN
   * Geraet lauter falsche Adressen — und zwar um genau die Differenz der
   * beiden Modi. Das faellt nicht beim Patchen auf, sondern wenn ein Geraet
   * auf einen Befehl reagiert, der seinem Nachbarn galt.
   *
   * Die Modi stehen deshalb am PROFIL (`dmxProfil`), nicht als lose Zahl, und
   * gerechnet wird in `lib/dmx/` — derselbe Code wie im light-planner, damit
   * dieselbe Buehne in beiden Planern dieselben Adressen ergibt.
   *
   * Die beiden Alt-Felder bleiben lesbar: `healProjectPositions` uebernimmt
   * `dmxAddress` als Startadresse in Universe 1 und `dmxChannels` als Modus
   * mit der Herkunft `geschaetzt` — sichtbar als solcher, statt still zu
   * einer belegten Zahl zu werden.
   */
  /**
   * An welchem Anschlusspunkt des HAUSES dieses Geraet haengt
   * (`HausAuskunft.punkte[].id`).
   *
   * ─── WARUM EIN VERWEIS UND KEINE KOPIE ──────────────────────────────────
   *
   * Absicherung, Dauerleistung und „haengt an einem Lichtschalter" sind
   * Auskuenfte des Hauses. Sie hier abzuschreiben hiesse, sie im Plan zu
   * fuehren — und beim naechsten Export des Betreibers haette der Plan eine
   * Zahl, die das Haus so nicht mehr sagt, ohne dass es jemandem auffaellt.
   * Der Verweis dagegen zeigt entweder auf eine Auskunft oder ins Leere, und
   * ins Leere zeigt der Plan-Check an.
   *
   * Dieselbe Regel wie bei `deviceTypeId` (ADR-002): eine Zuordnung ist eine
   * ERKLAERUNG und kein Namensvergleich.
   */
  hausPunktId?: string
  /**
   * Welche Steuerklinke des Hauses dieses Geraet benutzt
   * (`HausAuskunft.klinken[].id`).
   *
   * Beispiel: ein Medienserver, der zum Showstart ueber KNX das Saallicht
   * dimmt. Was dabei passiert, steht in der `bedeutung` der Klinke — im Plan
   * steht nur, DASS sie benutzt wird.
   */
  hausKlinkeId?: string
  dmxProfil?: import('../lib/dmx/types').DmxProfil
  /** Welcher Modus gefahren wird (Id aus `dmxProfil.modi`). */
  dmxModusId?: string
  /** Universe, 1-basiert. */
  dmxUniverse?: number
  /** Startadresse 1..512. */
  dmxAdresse?: number
  /**
   * Diese Adresse hat ein Mensch gesetzt — die Automatik fasst sie nicht an.
   *
   * Dieselbe Bauform und derselbe Grund wie `Port.nameFromUser` (#838): eine
   * von Hand gesetzte Adresse ist von einer vergebenen nicht zu
   * unterscheiden, und still verschoben zu werden ist das, was im Saal am
   * teuersten ist.
   */
  dmxAdresseFestgesetzt?: boolean
  /**
   * Schaltbild-Bauart dieses Geräts (Strom-Schaltbild, 2026-09-08).
   *
   * ANGEGEBEN, NIE GERATEN. Ohne dieses Feld ist das Gerät für den
   * Schaltbild-Rechner nicht vorhanden — es taucht weder als Leuchte noch
   * als Klemmstelle auf. Aus der Kategorie zu schliessen („Leuchte" →
   * `lamp`) wäre der Namensabgleich, gegen den ADR-001/ADR-002 stehen, und
   * hier faellt er in die gefaehrliche Richtung: eine „Wandleuchte" bekaeme
   * keinen Knoten, und der Rechner saegte „brennt nicht" — was aussieht wie
   * eine Antwort und in Wahrheit heisst „niemand hat es angegeben".
   *
   * Begruendung ausfuehrlich in `types/circuit.ts`.
   */
  circuitKind?: CircuitKind
  /** Optional network-device config (switches, routers). */
  vlans?: VlanDef[]
  managementVlanId?: number
  gateway?: string
  dnsServers?: string
  mgmtUrl?: string
  firmware?: string
  /** Per-port VLAN assignments, keyed by port id. */
  portVlans?: Record<string, PortVlanAssignment>
  /** SDI capabilities (Level A/B, Quad Link 3G, single-link max). */
  sdiCaps?: SdiCapabilities
  /**
   * Stored ATEM Multiviewer configuration. Only meaningful for ATEM devices.
   * Lets the user design MV window assignments offline; the same structure is
   * pushed to a live ATEM when connected. Shape mirrors the fields we get back
   * in the live state (see `AtemMvConfig`).
   */
  atemMvConfig?: AtemMvConfig
  /** v7.9.4 — User-Override für die Modell-Heuristik bzgl.
   *  Multiviewer-Capabilities. Wenn gesetzt, überschreibt es die
   *  Auto-Erkennung in getMvCapabilities(name). Use Case: User hat
   *  ein Modell wo unsere Regex nicht greift oder ATEM-Firmware-Update
   *  hat neue Layouts hinzugefügt. UI in EquipmentProperties. */
  atemMvCapabilitiesOverride?: {
    mvCount: number
    supportedLayouts: number[]
    maxWindowsPerMv: number
  }
  /**
   * Issue #45: offline-editable audio router matrix for ATEM Fairlight.
   * `sources[].mainGain` = master fader contribution in dB (-INF..+6),
   * `sources[].balance` = -100..+100, `sources[].onAir` = whether the source
   * routes to the main bus. Future work pushes this to a live ATEM via the
   * same bridge as atemMvConfig. Stored even when no ATEM is connected so
   * the user can plan audio routing offline (Fairlight-style).
   */
  atemAudioConfig?: AtemAudioConfig
  /** Geplantes Videohub-Routing (ADR-001). Nur bei Videohub-Geraeten gesetzt. */
  videohubRouting?: VideohubRouting
  /**
   * #1240 — geplanter Zustand im Inneren eines Mischers oder einer
   * Kreuzschiene: interne Kreuzpunkte, Keyer, Media-Pool, Ebenen, Salvos.
   * Modell in `lib/switching/`. Optional: nur Geraete, an denen jemand in
   * der Innenansicht etwas gesetzt hat, tragen das Feld.
   */
  switching?: import('../lib/switching/types').SwitchingState
  /** Die geplante Schaltung in herstellerneutraler Form:
   *  `plannedCrosspoints[outputPortId] = inputPortId`. Fuer JEDES Geraet, das
   *  schaltet — Mischer eingeschlossen, deren Bus-Nummern nicht zu einer
   *  Index-Tabelle passen. Ausgewertet ausschliesslich ueber
   *  `lib/deviceCrosspoints.ts`, wo sie mit `videohubRouting.planned`
   *  zusammengefuehrt wird (die ausdrueckliche Angabe gewinnt je AUSGANG,
   *  nicht je Geraet). Optional -> alte Projekte bleiben unveraendert; eine
   *  Zeile auf einen geloeschten Anschluss wird beim Laden verworfen, weil
   *  daraus im Schaltbefehl eine geratene Nummer wuerde. */
  plannedCrosspoints?: PlannedCrosspoints
  /** S-2 — WELCHES Protokoll dieses Geraet spricht, wenn aus dem Plan heraus
   *  geschaltet wird. DEKLARIERT, nie aus dem Namen erkannt: `detectDeviceKind`
   *  raet die Geraeteart aus dem Namen, und fuer eine Beschriftung ist das in
   *  Ordnung — fuer einen BEFEHL nicht. Ein Geraet namens „Videohub Ersatz"
   *  bekaeme sonst einen Videohub-Befehl auf Port 9990, und was dort in
   *  Wahrheit horcht, weiss niemand (ADR-002). Ohne Angabe wird nichts
   *  gesendet, und die Oberflaeche sagt, dass sie fehlt. */
  /**
   * WOHIN gesteuert wird: an die Anlage oder an einen Pruefstand (S-5).
   *
   * Fehlt = Anlage. Das ist die vorsichtigere Lesart, und sie ist zugleich
   * die Tatsache ueber alle Projekte, die vor diesem Feld entstanden sind:
   * einen Pruefstand gab es dort nicht.
   */
  controlTarget?: import('./switcherControl').ControlTarget
  controlProtocol?: import('./switcherControl').ControlProtocol
  /** Abweichender Steuer-Port. Ohne Angabe gilt der des Protokolls; wo das
   *  Protokoll den Port selbst festlegt (ATEM), wird das Feld ignoriert. */
  controlPort?: number
  /** S-3 — die erklaerte Form der Befehlszeile, wenn `controlProtocol` auf
   *  `'text'` steht. Sie kommt aus dem HANDBUCH des Geraets und nicht aus
   *  einer Vermutung: Zeilenform, Zeilenende, Zaehlweise und ein moegliches
   *  Vorzeichen sind vier Angaben, die dort stehen. Damit ist jedes
   *  textgesteuerte Geraet bedienbar, ohne dass ein Byte erfunden wird. */
  controlText?: import('../lib/textProtocol').TextProtocolConfig
  /** S-4 — die Companion-Anbindung, wenn `controlProtocol` auf `'companion'`
   *  steht: welche Schaltflaeche gedrueckt wird und in welche beiden
   *  Custom-Variablen vorher Ausgang und Eingang geschrieben werden.
   *  Companion (MIT, ~500 gepflegte Hersteller-Module) spricht dann das
   *  Protokoll; hier wird keines nachgebaut (Invariante 18). */
  controlCompanion?: import('../lib/companionControl').CompanionConfig
  /** Nur am Videohub: ob ATEM-Eingänge, die an seinen Ausgängen hängen, den
   *  Namen der jeweils geschalteten Quelle übernehmen. Fehlt = aus. */
  labelFollow?: import('../lib/atemLabelFollow').LabelFollowConfig
  /** ADR-001 — Rolle, die dieses Geraet realisiert („Kamera 1"). Zeigt auf
   *  `CablePlannerProject.sourceIdentities`. Mehrere Geraete duerfen dieselbe
   *  Rolle tragen: das Haupt-/Backup-Paar ist EINE Rolle, nicht zwei. */
  sourceIdentityId?: string
  /** Mark equipment as favorite in the library (sorted to the top). */
  favorite?: boolean
  /** Hide from the library unless "Ausgeblendete zeigen" is active. */
  hidden?: boolean
  /** Pack-status checkbox used during build-up / pack-down. When true,
   *  the device is considered physically packed and ready to ship.
   *  Visualised on the canvas with a small ✓ marker on the header and
   *  surfaced as a column in the equipment BOM. (H2R parity.) */
  packed?: boolean
  /** Roadmap #76 follow-up: rated power consumption in watts (continuous).
   *  Fed into the Power-Consumption calculator and the equipment BOM
   *  totals row. Optional — only the user/data-sheet fills this in.
   *  The Properties panel can auto-derive this from `voltage` × `currentAmps`
   *  when both are supplied — but the user can also enter W directly. */
  powerConsumptionWatts?: number
  /** #1459 — Gerät ist eine Powerstation/Akku als Stromquelle (optional).
   *  Energie (Wh), Dauer- und Spitzenleistung (W) aus dem Datenblatt. */
  powerStation?: { energyWh: number; continuousW: number; peakW?: number }
  /** Nominal supply voltage in volts. Optional. When both this and
   *  `currentAmps` are present, `powerConsumptionWatts` is auto-
   *  computed (V × A) so the BOM stays accurate without manual maths. */
  voltage?: number
  /** Nominal current draw in amperes (continuous, at the rated voltage). */
  currentAmps?: number
  /** #345 — Feste Phasen-Zuordnung (L1/L2/L3) für die Stromverteilung.
   *  Wenn gesetzt, wird das Gerät im Strom-Rechner auf diese Phase
   *  fixiert; nicht gesetzte Geräte verteilt der Balancer automatisch. */
  powerPhase?: 1 | 2 | 3
  /** #1355 — Netzkabel an benannten PDU-Steckplaetzen (optional). Mehrere
   *  Eintraege = redundante Netzteile. Phase kommt aus `powerPhase`. */
  pduSlots?: { pdu: string; slot?: number; circuit?: string; /** Eingangsphase der PDU (sonst powerPhase) */ phase?: 1 | 2 | 3; /** Kreis-Limit in A (sonst 16 A) */ limitA?: number }[]
  /**
   * Native display resolution (for monitors, multiviewers, displays).
   * Format example: "1920x1080", "3840x2160".
   */
  resolution?: string
  /** Display diagonal size in inches (monitors / displays). */
  displaySizeInch?: number
  /**
   * Optional single emoji or 1-2 character glyph rendered in the top-left
   * corner of the equipment node (issue #46). Lets users tag categories of
   * device at a glance — camera 📷, monitor 🖥, converter ⇄, etc. Empty
   * string suppresses the icon; missing means "auto" (derived from kind).
   */
  icon?: string
  /**
   * Generic reference image for the device — port layout photo, manual
   * snippet, etc. Stored as a data URI so it travels with the project file.
   * Shown as a thumbnail in the properties panel; opens fullscreen on click
   * (issue #38). For 19" rack devices, the front/rearPanelImageUrl above is
   * preferred so the rack builder can render it in-place.
   */
  imageUrl?: string
  /** Optional manufacturer / product page URL (issue #38). */
  manufacturerUrl?: string
  /** #1063 — "Steuerung über": control protocols, ports and interfaces from
   *  the manufacturer documentation (see `lib/steuerprotokolle.ts`). */
  controlInterfaces?: import('../lib/steuerprotokolle').ControlInterface[]
  /**
   * Woher einzelne Angaben stammen — Feldname -> Beleg.
   *
   * DER BEFUND, DER DAS FELD NOETIG MACHT. `PortAiSuggestButton` laesst ein
   * Modell aus dem GERAETENAMEN Ports erraten und schrieb sie ununterscheidbar
   * neben von Hand eingetragene. Das ist genau das, was `portsUnknown`
   * verhindern soll — dessen Begruendung in `DECLARED_PROVENANCE` lautet:
   * „Die Ports sind leer, weil keine erfunden wurden."
   *
   * Der Schaden ist konkret: Pruefung 18 in `drawingChecks` warnt, solange ein
   * Geraet ohne Datenblatt-Treffer keine Ports hat („reale Anschluesse aus dem
   * Datenblatt ergaenzen"). Ein Klick auf den AI-Vorschlag fuellte Ports ein
   * und brachte die Warnung damit zum Schweigen — die Pruefung, die einen
   * Menschen zu belegten Daten zwingen soll, wurde von einer Vermutung
   * beantwortet. Ports tragen die ganze Verkabelung: ein erfundener Port ist
   * ein Kabel, das es nicht gibt.
   *
   * GLEICHE FORM WIE IN DEN ANDEREN PLANERN. `Fixture.specSource`
   * (light-planner) und `Camera.specSource` (multicam-planner) fuehren
   * dasselbe Feld. Eine Idee, ein Vokabular — der Suite-Guard
   * `scripts/spec-source-vocabulary.mjs` haelt die Kopien zusammen.
   */
  specSource?: Record<string, { value: string; source: string }>
  /** Issue #39: physical serial number, surfaces in location/frame BOM exports. */
  serialNumber?: string
  /**
   * BEDARF 78 — WELCHE Kiste diesen Platz füllt (`InventoryUnit.id`).
   *
   * Zwei baugleiche Stageboxen sind im Plan dasselbe Kästchen, im Lager zwei
   * Einheiten und im Netz zwei verschiedene Geräte: jede trägt ihren eigenen
   * eingebrannten Dante-Namen und ihre eigene MAC. Ohne dieses Feld ist ein
   * Tausch am Ladetag für beide Seiten unsichtbar und fällt erst in der Probe
   * auf, wenn ein Kanal stumm bleibt.
   *
   * OPTIONAL, und das bleibt es. Die meisten Plätze im Plan sind kein
   * Netz-Gerät und brauchen keine Einheit; ein Pflichtfeld würde den halben
   * Plan mit Warnungen füllen. `assessAssetIdentity` meldet nur die Plätze,
   * an denen überhaupt eine Netz-Identität hängt.
   *
   * `serialNumber` daneben bleibt, wo es ist: es ist FREITEXT, den jemand
   * abgetippt hat, und die beiden gegeneinander zu halten ist genau der
   * Befund, den der Bedarf will (`serial-mismatch`).
   */
  inventoryUnitId?: string
  /**
   * When true, render the equipment node as a compact label-only badge
   * (icon + name only, ports as dots on the edges) instead of the full
   * port-list card. Issue #37 — useful for converters and other devices
   * where the port list is just visual noise on the canvas.
   */
  collapsed?: boolean
  /**
   * v7.9.33 — Reference to the central library file this equipment was
   * placed from. The project compares this against the library folder
   * on open and offers updates if the folder has a newer revision.
   * `kind` discriminates: 'device' = single .cpdevice, 'group' = part
   * of a placed .cpgroup (all items spawned by one placeGroupPreset
   * call share the same group ref).
   * `name` is the template/preset name at placement time — that's the
   * lookup key against the live library; the on-disk file name is
   * derived via sanitization and may differ from this string.
   * Equipment without a libraryRef is a standalone canvas-only item
   * (e.g. typed directly, imported from Rentman, etc.).
   */
  libraryRef?: {
    kind: 'device' | 'group'
    name: string
    fileVersion: number
    modifiedAt: string
  }
  /** v7.9.67 / #178 — When true the canvas drag handle is disabled for
   *  this device. Toggled per device via Rechtsklick → "Position sperren".
   *  Persists in the project file, independent of the global toolbar-mode
   *  lock from #177. */
  positionLocked?: boolean
  /** v7.9.70 / #167 — Engineering-Daten aus dem Rentman-Katalog (oder
   *  manuell gepflegt). Alle Werte sind optional, damit alte Datenstände
   *  kompatibel bleiben.
   *
   *  WAS HIER FRÜHER STAND, WAR FALSCH (nachgemessen 2026-09-04). Der
   *  Kommentar behauptete, beide Felder würden „in den Properties angezeigt
   *  und vom 3D-Rack-Builder (#170) für die Tiefen-Visualisierung genutzt".
   *  Gemessen: `components/Rack/` enthält weder `powerWatts` noch `weightKg`
   *  kein einziges Mal — die Tiefe kommt aus `depthMm`
   *  (`RackPlacementProperties.tsx:276`). Eine Typ-Doku, die Konsumenten
   *  nennt, die es nicht gibt, ist schlimmer als keine: sie lässt ein Feld
   *  benutzt aussehen und hält damit genau die Nachfrage ab, die den Defekt
   *  finden würde.
   *
   *  WAS TATSÄCHLICH LIEST:
   *  - `weightKg` — Properties über `categorySchemas.ts` (Kategorie-Feld
   *    „Eigengewicht"), dazu `AnalysisDialog`, `LocationBomDialog`
   *    (Logistik-Zeile), `InventoryDialog`, CSV-Import.
   *  - `powerWatts` — SEIT E-8 (2026-09-08) die dritte Stufe der
   *    Leistungskette (`wattsWithSource` in `lib/equipmentSelectors.ts`).
   *    Bis dahin: geschrieben von Rentman-Import und Template-Merge,
   *    persistiert, gediffed, gecacht — und von keiner Anzeige und keiner
   *    Summe gelesen.
   *
   *  DIE KETTE, und warum sie so herum steht: Modus → `powerConsumptionWatts`
   *  (#76) → `powerWatts` → V × A. Der geplante Wert schlägt den importierten,
   *  weil wer geplant hat, entschieden hat. Der importierte schlägt V × A,
   *  weil er eine genannte Zahl ist und V × A eine Rechnung aus zwei Feldern,
   *  die oft Typenschild-Nennwerte tragen.
   *
   *  Hier stand, die Aufnahme sei eine Eigentümer-Entscheidung, weil sie „die
   *  Zahlen bestehender Projekte verändern" würde. Sie tut es — und genau das
   *  war der Grund, sie zu treffen: Ein Gerät, dessen Leistung im Projekt
   *  steht und das mit 0 W in die Summe geht, fällt aus Phasenverteilung und
   *  Überlast-Warnung heraus. Die Änderung ist eine Berichtigung.
   *
   *  Bedingung, die zur Entscheidung gehört: die Zahl kommt nie ohne ihre
   *  Herkunft heraus. `wattsWithSource` gibt beides zurück, und der
   *  Stromrechner zeigt die Herkunft in derselben Zeile wie die Zahl. */
  powerWatts?: number
  weightKg?: number
  /** #354 — Optionaler Stückpreis bzw. Tagesmietpreis in EUR. Wird im
   *  Angebots-Export (BOM × Preis) genutzt. Kein Pflichtfeld — alte
   *  Projekte und Geräte ohne Preis bleiben gültig. */
  priceEUR?: number
  /** Tiefe in mm. Wird vom 3D-Rack genutzt um zu prüfen ob ein Patchblende
   *  noch hinter das Gerät passt. Default beim Rendering: 400 mm. */
  depthMm?: number
  /** #420 — Mietpreis (pro Tag). Wird beim Rentman-Import aus dem
   *  Equipment-Endpoint gezogen (Felder `price`, `rentprice`,
   *  `rental_price`, `price_per_day`) — kann manuell ueberschrieben
   *  werden. Waehrung optional; Default ist EUR wenn aus Rentman ohne
   *  Currency-Tag kommt. */
  rentPricePerDay?: number
  rentCurrency?: string
  /** v7.9.80 / #170 — Physische Breite in mm (für Non-19″-Geräte auf
   *  Rack-Shelves). Wird vom 3D-Renderer als reale Box-Breite genutzt.
   *  Unterscheidet sich von `width` (Pixel-Größe für Canvas-Rendering). */
  widthMm?: number
  /** v7.9.80 / #170 — Physische Höhe in mm (für Non-19″-Geräte auf Shelves). */
  heightMm?: number
  /** v7.9.73 / #170 — Optionale STL-Datei (als data:application/octet-stream
   *  base64-URI) für das 3D-Modell des Geräts. Wenn vorhanden, rendert der
   *  3D-Rack-Builder die echte Geometrie statt einer prozeduralen Box.
   *  Größenbegrenzung: ~5 MB damit der Projekt-Save nicht explodiert. */
  stlDataUri?: string
  /** v7.9.75 / #170 — Patchblende-Marker. Wird vom Rack-Builder gesetzt
   *  wenn das Template über den "Patchblende anlegen"-Dialog erzeugt wurde.
   *  Beeinflusst die Darstellung (kleines "PP"-Badge, thin-depth in 3D
   *  default) und das Filtering in den View-Modi. */
  isPatchPanel?: boolean
  /**
   * #879 — dieses Geraet IST eine Frontplatte (Anschlussfeld, Wanddose,
   * Stagebox).
   *
   * Das Mass der Platte steht in `widthMm`/`heightMm` (v7.9.80) und die Lage
   * jedes Steckers in `panelPosX/Y` (#170) — beides gab es schon, und ein
   * zweites Positionsfeld waere eine zweite Wahrheit ueber dieselbe Bohrung.
   * Neu ist nur die Aussage, DASS es eine Platte ist, samt Art und
   * Streifenhoehe.
   */
  frontplatte?: import('./frontplatte').Frontplatte
  /** v7.9.75 / #170 — Rack-Shelf-Marker. Geräte mit diesem Flag rendern
   *  als flache Plattform im Rack; auf sie können Non-19"-Items "gestellt"
   *  werden. Die HE-Höhe bleibt die volle Höhe (1HU = klassisches Single-
   *  Shelf), die echte Plattform liegt oben in dieser HE-Range. */
  isRackShelf?: boolean
  /** #1351 — Generic rack accessory: drawer, slide-out keyboard drawer or work
   *  surface. Occupies rack units like any rack part; the case facts count
   *  them from the populated rack. */
  rackAccessory?: 'drawer' | 'keyboardDrawer' | 'workSurface'
  /** #1393 — dieses Geraet ist ein Kartenrahmen (openGear o. a.) mit Slots. */
  kartenrahmen?: import('./kartenrahmen').Kartenrahmen
  /** #1393 — diese Vorlage ist eine steckbare Karte fuer einen Kartenrahmen. */
  karte?: import('./kartenrahmen').Karte
  /** #285 — Wandler-Marker. Geraete mit diesem Flag werden in der
   *  Patchliste "durchgereicht": statt Kabel-A endet-bei-Wandler zu
   *  zeigen, folgt die Patchliste dem Output-Kabel des Wandlers und
   *  zeigt das naechste echte Gerät an ("Kamera -> Konverter -> ATEM").
   *  Heuristik: nur eindeutige 1-In/1-Out-Wandler werden auto-verfolgt;
   *  bei mehrdeutigen Out-Kabeln zeigt die Patchliste den Wandler weiter
   *  als normales Ziel. Optional — bleibt undefined fuer normale Geraete. */
  isConverter?: boolean
  /**
   * #359 — Timecode-Rolle: 'source' = TC-Generator/Master, 'sink' = Gerät
   * das TC empfängt (Kamera/Recorder/Pult). Der Plan-Check warnt, wenn es
   * TC-Senken, aber keine TC-Quelle im Projekt gibt.
   */
  tcRole?: 'source' | 'sink'
  /**
   * #360 — Tally-Rolle: 'source' = Mischer/Tally-Hub, 'sink' = Kamera/
   * Monitor/CCU. Plan-Check warnt bei Tally-Senken ohne Tally-Quelle.
   */
  tallyRole?: 'source' | 'sink'
  /**
   * #366 — Embedder/De-Embedder-Rolle für in SDI eingebettetes Audio
   * (SMPTE ST 299/272). Informativ — kennzeichnet, wo Audio ins SDI
   * eingebettet bzw. herausgelöst wird (Patch-/Audio-Input-Liste).
   */
  embedderRole?: 'embedder' | 'deembedder'
  /**
   * #372 — Verteilverstärker (Distribution Amplifier): 1 Eingang wird aktiv
   * auf N Ausgänge derselben Quelle verteilt. Marker analog zu isConverter;
   * der Plan-Check warnt, wenn ein als DA markiertes Gerät <2 Ausgänge hat
   * (verteilt dann faktisch nichts).
   */
  isDistributionAmp?: boolean
  /**
   * B-46 — die Angaben eines ADAPTERS: Steckerseiten, Richtung, Speisung,
   * Bandbreiten-Grenze und was er an der Quelle voraussetzt.
   *
   * Warum ein eigenes Feld und kein `isAdapter`-Haekchen wie oben: die
   * anderen Marker sagen nur, WAS ein Geraet ist — beim Adapter ist das die
   * uninteressante Haelfte. Was ihn brauchbar macht, sind die Angaben, und
   * die kann keine Heuristik aus dem Namen holen (siehe `types/adapter.ts`).
   * Gesetzt heisst „ist ein Adapter"; nicht gesetzt heisst, dass keiner da
   * ist — nicht, dass einer ohne Angaben da waere.
   */
  adapter?: AdapterSpec
  /**
   * B-47 — das virtuelle EDID: welche Formate dieses Geraet als SENKE
   * annimmt, in welchen Farbtiefen, Farbraeumen und Dynamik-Fassungen.
   *
   * Neben `resolution` und nicht statt seiner: `resolution` ist eine
   * Zeichenkette fuer die Anzeige („3840x2160"), mit der nichts gerechnet
   * wird. Aus ihr die Faehigkeiten abzuleiten waere derselbe Fehlschluss wie
   * ein Namensabgleich — zwei Monitore mit derselben Aufloesung koennen
   * verschiedene Bildwiederholraten, Farbtiefen und HDR-Fassungen annehmen,
   * und die falsche Antwort ist ein gruener Haken auf einer schwarzen
   * Strecke.
   *
   * Nicht gesetzt heisst „nicht erklaert" und ausdruecklich weder „kann
   * alles" noch „kann nichts". Der Plan sagt genau das (Invariante 21).
   */
  senkenprofil?: import('./displayCapability').Senkenprofil
  /**
   * B-46 — was dieses Geraet ERKLAERTERMASSEN kann, als freie Merkmale.
   *
   * Der Fall: „USB-C auf DisplayPort" arbeitet nur an einem Anschluss mit
   * DisplayPort-Alternate-Mode. Zwei USB-C-Buchsen sehen gleich aus, und aus
   * dem Modellnamen darauf zu schliessen waere genau der Namensabgleich, den
   * ADR-002 fuer folgenreiche Entscheidungen verbietet — die falsche Antwort
   * ist hier ein gruener Haken auf einer Strecke, die schwarz bleibt.
   *
   * Leer heisst „nicht erklaert" und nicht „kann nicht". Der Plan sagt dann
   * genau das.
   */
  kann?: string[]
  /** #580 — Namen der Personen, die bestätigt haben, dass die eingetragenen
   *  Ports/Daten dieses Geräts korrekt sind (Community-Verifizierung). Beim
   *  Zusammenführen geteilter Bibliotheken werden die Listen vereinigt, sodass
   *  sich "von N Personen verifiziert" über mehrere Nutzer aufbaut. Ein
   *  nicht-leeres Array zeigt auf dem Canvas ein Verifiziert-Badge. */
  verifiedBy?: string[]
  /** Festinstallation — Betriebs-Status des Geräts (geplant…außer Betrieb). */
  installStatus?: InstallStatus
  /** Festinstallation — Inventar-/Asset-Nummer für das Asset-Register. */
  assetTag?: string
  /** #960 — die INTERNE Nummer des Betreibers oder Verleihers neben dem
   *  Asset-Tag: das Etikett am Geraet und die Nummer im Haus sind oft zwei
   *  verschiedene Zahlen (Anlagenbuchhaltung vs. Technik). Welche am Knoten
   *  steht, waehlt `uiStore.kennungAmKnoten`. */
  internalNumber?: string
  /** Festinstallation — kurze stabile QR-/Lookup-ID (Etikett → Datensatz). */
  qrId?: string
  /** Festinstallation — Garantie-Ablauf (ISO-Datum) für die Betreiber-Doku. */
  warrantyUntil?: string
  /** Festinstallation — Wartungsintervall in Tagen (preventive maintenance). */
  maintenanceIntervalDays?: number
  /** Festinstallation — zeitgestempelte Service-/Wartungs-Historie. Macht aus
   *  der Doku ein CMMS-artiges Asset-Register. Undefined/[] = keine Einträge. */
  serviceHistory?: ServiceRecord[]
  /** Lager (Phase 0) — Eigentumsverhältnis: eigenes Gerät, angemietet oder
   *  Sub-Hire (von Dritten weitervermietet). Steuert später die
   *  Verfügbarkeits-/Mietkalkulation; schon jetzt für Asset-Register/BOM. */
  ownership?: 'owned' | 'rented' | 'subhire'
  /** Lager (Phase 0) — Lagerort/Stellplatz (z.B. „Lager A · Regal 3.2"). */
  stockLocation?: string
  /** Lager (Phase 0) — Anschaffungsdatum (ISO) für Inventar/Abschreibung. */
  purchaseDate?: string
  /** Lager (Phase 0) — Lieferant/Bezugsquelle (Inventar-Herkunft). */
  supplier?: string
}

/** Lager (Phase 0) — Eigentumsverhältnis eines Geräts. */
export type EquipmentOwnership = 'owned' | 'rented' | 'subhire'

/** Anzeige-Reihenfolge + deutsche Default-Labels (UI heilt EN via i18n). */
export const EQUIPMENT_OWNERSHIPS: EquipmentOwnership[] = ['owned', 'rented', 'subhire']
export const EQUIPMENT_OWNERSHIP_LABEL: Record<EquipmentOwnership, string> = {
  owned: 'Eigenbestand',
  rented: 'Angemietet',
  subhire: 'Sub-Hire',
}

/**
 * Offline-editable ATEM Multiviewer configuration. The `layout` value maps to
 * the `MultiViewerLayout` enum documented in the ATEM protocol XML (from the
 * peschuster/LibAtem project and mirrored by `atem-connection`). `windows`
 * holds, per multiviewer, the ATEM input id that should be shown in each
 * window slot (0-based window index).
 */
/** v7.9.4 — Pro Quadrant: groß oder 4 klein. Unabhängig von ATEM's
 *  festen Patterns, damit der User jeden Quadranten einzeln togglen
 *  kann. Beim Übertragen an die echte ATEM wird das auf den nächst-
 *  besten ATEM-Layout abgebildet. */
export type AtemMvQuadrantState = 'big' | 'small'
export type AtemMvQuadrants = [
  AtemMvQuadrantState, // TL
  AtemMvQuadrantState, // TR
  AtemMvQuadrantState, // BL
  AtemMvQuadrantState, // BR
]

export interface AtemMvConfig {
  multiViewers: AtemMvDefinition[]
}

export interface AtemMvDefinition {
  /** 0-based multiviewer index on the switcher. */
  index: number
  /** MultiViewerLayout enum value (0 = Default). Wird beim Senden an
   *  die ATEM aus `quadrants` abgeleitet wenn dieses gesetzt ist. */
  layout: number
  programPreviewSwapped?: boolean
  /** window index → ATEM input id. Non-listed windows are left unchanged.
   *  v7.9.4 — neues Indexing-Schema mit quadrants-Field:
   *  - 0/1/2/3 = große Fenster für TL/TR/BL/BR
   *  - 10-13/20-23/30-33/40-43 = die 4 kleinen Zellen pro Quadrant
   *  Bei legacy-Daten ohne `quadrants` gilt das alte Schema
   *  (windowIndex 0/1 sind die big-Slots, 2-9 die small cells). */
  windows: { windowIndex: number; sourceId: number }[]
  /** v7.9.4 — Pro-Quadrant-Zustand. Wenn gesetzt ist DAS die Quelle
   *  der Wahrheit für die Darstellung; `layout` wird daraus für die
   *  ATEM-Übertragung abgeleitet. Wenn null/undefined, derives from
   *  `layout` (legacy compat). */
  quadrants?: AtemMvQuadrants
}

/**
 * Issue #45 — ATEM Profile audio configuration.
 *
 * The shape of the audio section in an ATEM Profile XML differs by switcher
 * model. We detect what's present and expose whichever (or both) the user can
 * edit:
 *
 * - `matrix` — the <AudioMapping> section (newer Fairlight-capable models, e.g.
 *   Constellation / 4 M/E). Outputs × Sources crosspoint grid: each output
 *   stores exactly ONE sourceId (0 = "No Audio").
 * - `classicMixer` — the <AudioMixer> section (older Production Studio models,
 *   e.g. ATEM 2 M/E Production Studio 4K). Per-input mixOption (Off/On/AFV)
 *   plus gain (dB) and balance (-100..+100). No routing matrix; every input
 *   bus into the program out, controlled by mixOption.
 * - `inputLabels` — friendly short/long names from <Settings><Inputs>, used
 *   by both UIs so the user sees "Cam1 / Cam1 - Jan" instead of bare ids.
 *
 * `rawXml` retains the original full Profile XML so Save can patch only the
 * attributes the user changed and round-trip every other section byte-for-byte.
 */
export interface AtemAudioConfig {
  matrix?: AtemAudioMatrix
  classicMixer?: AtemClassicMixer
  inputLabels?: Record<number, AtemInputLabel>
  rawXml?: string
}

export interface AtemAudioMatrix {
  sources: AtemAudioSource[]
  outputs: AtemAudioOutput[]
}

export interface AtemClassicMixer {
  programOutGain: number
  programOutBalance: number
  programOutFollowFadeToBlack: boolean
  audioFollowVideoCrossfadeTransition: boolean
  inputs: AtemClassicAudioInput[]
}

export interface AtemClassicAudioInput {
  id: number
  mixOption: 'Off' | 'On' | 'AudioFollowVideo'
  /** Channel-strip gain, dB. ATEM stores -inf as the literal string "-inf"
   *  in XML; we encode it as null on the JS side. */
  gain: number | null
  balance: number
}

export interface AtemAudioSource {
  /** ATEM audio source id (huge numbers like 150798336 — handled by JS Number). */
  id: number
  name: string
}

export interface AtemAudioOutput {
  id: number
  /** sourceId currently routed to this output. 0 = "No Audio". */
  sourceId: number
  name: string
}

export interface AtemInputLabel {
  shortName: string
  longName: string
  externalPortType?: string
}

export interface VlanDef {
  id: number
  name: string
  notes?: string
}

export interface PortVlanAssignment {
  /** Untagged / access / native VLAN id. */
  untagged?: number
  /** Comma-separated tagged VLAN ids, kept as string for easier UI editing. */
  tagged?: string
}

export type EquipmentTemplate = Omit<EquipmentItem, 'id' | 'x' | 'y'> & {
  /**
   * Set to the Rentman project-ID string when this template was imported from
   * Rentman. Used to filter the library to "Rentman" items only.
   */
  rentmanSource?: string
  /**
   * Human-readable name of the Rentman project this template was imported
   * from. Used by the library UI to group templates by project even when
   * multiple Rentman projects have been imported.
   */
  rentmanProjectName?: string
  /**
   * Herkunft eines Geraets, das die GEMEINSCHAFT in der Geraetebibliothek
   * angelegt hat und das `scripts/library-fetch.mjs` in den eingebauten
   * Katalog geholt hat (`gemeinschaftsKatalog.ts`). Nicht zu verwechseln mit
   * `libraryRef` — das zeigt auf die lokale Geraeteliste dieser
   * Installation. Hier steht, dass der Eintrag NICHT aus diesem Repo kommt,
   * und wo er in der Bibliothek steht.
   */
  gemeinschaft?: { slug: string; version: number; status: string; url: string }
}

/**
 * A named set of pre-wired equipment items that can be placed as a unit.
 * Positions are stored as offsets from the bounding-box top-left corner.
 * Cables are recorded by item-index + port-name so they can be recreated with
 * new IDs when the group is instantiated.
 */
export interface GroupPreset {
  id: string
  name: string
  /** Optional rack metadata when this group was authored in the 2D rack builder. */
  rack?: {
    totalUnits: number
    /** #335 — Rentman-Equipment-ID der physischen Kombination, aus der dieses
     *  Rack importiert wurde. Das Rack als Einheit trägt die Kombi-ID; die
     *  einzelnen Inhalte behalten ihre eigene `rentmanId` (siehe items). */
    rentmanId?: string
    /** v7.9.73 / #170 — Rack-Tiefe in mm (Default 800 mm beim Rendering).
     *  Wird vom 3D/Split-Builder genutzt um zu prüfen ob Patchblenden hinter
     *  full-depth-Geräten passen. */
    depthMm?: number
    placements: Array<{
      itemIndex: number
      startUnit: number
      heightUnits: number
      /** v7.9.73 / #170 — Wo das Gerät montiert ist: 'front' = nur Frontschienen
       *  (z.B. 1HE Patchblende vorne), 'rear' = nur Rückschienen (z.B.
       *  Patchblende hinter einem vorderen Gerät), 'full' = beide Tiefen
       *  belegt (Default für klassische Server). Fehlt → 'full'. */
      mountSide?: 'front' | 'rear' | 'full'
      /** v7.9.82 / #170 — Shelf-Devices: horizontale Position innerhalb der
       *  Rack-Mount-Breite (mm vom linken Rail, 0 = ganz links). Default 0. */
      shelfOffsetX?: number
      /** v7.9.82 / #170 — Shelf-Devices: Tiefen-Position innerhalb des Racks
       *  (mm von der Front, 0 = ganz vorne). Default 0. */
      shelfOffsetZ?: number
      /** #1051 — Haelfte eines Halbbreiten-Geraets (Vorderansicht). Fehlt → 'left'. */
      rackHalf?: 'left' | 'right'
      /** #1351 — Index into `bays` of a rack set. Missing → 0. */
      bay?: number
    }>
    /** #1351 — Rack set: two or more racks side by side, saved and placed as
     *  one unit. Missing = a single rack described by `totalUnits`/`depthMm`.
     *  When present, `totalUnits`/`depthMm` hold the largest bay so readers
     *  that predate sets still get a rack every device fits into. */
    bays?: Array<{ name: string; totalUnits: number; depthMm?: number }>
    /** #1351 — case type id from lib/rackCaseTypes.ts; missing = open rack. */
    enclosure?: string
    /** v7.9.14 — Canvas-Positionen für den RackInternalCanvas. Wird
     *  vom Rack-Builder beim Speichern befüllt, falls der User Geräte
     *  in der Internal-Verkabelungs-Ansicht frei verschoben hat.
     *  Keyed by itemIndex. Wenn ein Eintrag fehlt, fällt der Canvas
     *  auf die Default-Position aus startUnit zurück. */
    internalCanvasPositions?: Record<number, { x: number; y: number }>
  }
  items: Array<
    EquipmentTemplate & {
      offsetX: number
      offsetY: number
      /** #335 — Rentman-ID dieses Rack-Inhalts. Beim Platzieren (placeGroupPreset)
       *  per Spread auf das EquipmentItem übernommen, sodass jedes Gerät im Rack
       *  seine individuelle Rentman-ID behält. */
      rentmanId?: string
    }
  >
  cables: Array<{
    fromItemIndex: number
    fromPortName: string
    toItemIndex: number
    toPortName: string
    name: string
    type: string
    length: number
    color?: string
    standard?: string
    /** v7.9.115 / Issue #223 — User-Waypoints im internen Rack-Canvas.
     *  Vorher wurden Waypoints beim Save in den Preset verloren →
     *  beim Re-Open hat A* alles neu geroutet und der User merkte
     *  'Kabel verlieren ihre Position'. Optional — Presets ohne
     *  Waypoints behalten ihr Auto-Routing-Verhalten. */
    waypoints?: Array<{ x: number; y: number }>
  }>
}

