// ───────────────────────────────────────────────────────────────────────────
// Nachgesehene Anschluesse fuer die ERZEUGTEN Katalog-Dateien
// (`cameraBodyCatalog.ts`, `lensCatalog.ts`, `rigCatalog.ts`).
//
// ─── WARUM ES DIESE DATEI GIBT ─────────────────────────────────────────────
//
// Die drei erzeugten Kataloge kommen aus dem multicam-planner, und der kennt
// keine Buchsen: 1.237 Eintraege standen deshalb mit `portsUnknown` da — ein
// Drittel des ganzen Katalogs ohne eine einzige Angabe darueber, was hinten
// am Geraet sitzt. Die Quelle nachzuruesten hilft nicht, denn der
// multicam-planner plant Kameras und Optiken und nicht ihre Verkabelung; die
// Angabe gehoert dorthin, wo sie gebraucht wird.
//
// Die Alternative waere gewesen, die nachgesehenen Geraete von Hand nach
// `cameraCatalog.ts` zu verschieben (so steht es im Kopf des Generators).
// Das verschoebe die Eintraege aus der erzeugten Datei heraus und damit auch
// ihre GUIDs, ihre `match`-Formen und ihre Masse — vier Angaben wandern mit,
// damit eine dazukommt. Diese Datei traegt NUR die eine: der Generator holt
// sie sich und setzt sie in den Eintrag, `portsUnknown` faellt dort von
// selbst weg.
//
// ─── DIE REGEL, DIE HIER GILT ──────────────────────────────────────────────
//
// Jeder Eintrag nennt die Quelle, aus der die Buchsen abgelesen sind, und den
// Tag, an dem jemand nachgesehen hat. Ohne Quelle kein Eintrag: eine geratene
// Belegung saehe im Plan genauso autoritativ aus wie eine echte und wanderte
// still in BOM, Patchliste und Verkabelung (dieselbe Begruendung wie bei
// `portsUnknown` selbst, `docs/device-identity-concept.md`).
//
// Was NICHT aufgefuehrt ist, bleibt `portsUnknown` — und das ist eine
// Auskunft und kein Versehen: „hier hat noch niemand nachgesehen" ist etwas
// anderes als „dieses Geraet hat keine Anschluesse".
//
// Aufgefuehrt wird, was am GERAET sitzt, nicht was im Zubehoer liegt: ein
// Netzteil mit Kaltgeraetestecker ist kein Anschluss der Kamera, die
// 12-V-Buchse schon. Nennt das Dokument die Buchse, aber nicht ihre
// Bauform, steht `Generic` da: Funktion belegt, Stecker offen.
//
// Eingetragen ist nur, was zweimal gelesen wurde: einmal abgeschrieben (mit
// woertlichem Zitat je Buchse), einmal unabhaengig gegen die Quelle geprueft.
// ───────────────────────────────────────────────────────────────────────────
import type { ConnectorType } from '../types/equipment.ts'

/** Ein Anschluss, so wie der Generator ihn in den Eintrag schreibt. */
export interface AnschlussSpec {
  name: string
  type: string
  connectorType: ConnectorType
}

/** Was fuer ein Geraet nachgesehen wurde. */
export interface AnschlussBefund {
  /** Modellname, wie er im Katalog steht — nur zum Lesen dieser Datei. */
  geraet: string
  /** Die Adresse(n), aus denen die Buchsen abgelesen sind. */
  quelle: string
  /** Tag, an dem nachgesehen wurde (ISO). */
  geprueft: string
  inputs: AnschlussSpec[]
  outputs: AnschlussSpec[]
  /** Was das Dokument an dieser Stelle offen laesst. */
  hinweis?: string
}

const p = (name: string, type: string, connectorType: ConnectorType): AnschlussSpec => ({ name, type, connectorType })

/** Befunde je Geraetetyp-Id (`deviceTypeId`). */
export const ANSCHLUESSE_RECHERCHIERT: Record<string, AnschlussBefund> = {
  'c090371a-f52d-51d0-a9d4-84084c7c29e2': {
    geraet: 'AVer TR311',
    quelle: 'https://www.averusa.com/pro-av/downloads/user-manual/TR310_311HN_311_313_333_User_Manual%20EN_2020.08.02.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('PoE+ IEEE 802.3AT (LAN)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS232 Port (Mini DIN9)', 'RS-232', 'Multipin'),
      p('RS422 Port', 'RS-422', 'Ethernet/RJ45'),
      p('Audio In (MIC/Line)', 'Analog Audio', 'Generic'),
      p('USB 3.0 Port (Type C)', 'USB', 'USB-C'),
      p('DC Power Jack (12V)', 'Power', 'Generic'),
    ],
    outputs: [
      p('HDMI Port', 'HDMI', 'HDMI'),
      p('3G-SDI Port', 'SDI', 'Generic'),
    ],
    hinweis: 'Die Spezifikation S. 51 nennt fuer RS-232 \'DIN8\'; massgeblich ist die Pinbelegung der Kamerabuchse (Mini DIN9), eine passende Auswahl fuer Mini-DIN 9 fehlt in der Liste. LAN: RJ45 folgt aus der Norm 10/100/1000 Base-T. Bauform von SDI, Audio In und DC-Buchse nennt der Text nicht.',
  },
  '67638959-9024-5ef0-884f-69883dad1c05': {
    geraet: 'AVer TR313',
    quelle: 'https://www.averusa.com/pro-av/downloads/user-manual/TR310_311HN_311_313_333_User_Manual%20EN_2020.08.02.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('PoE+ IEEE 802.3AT (LAN)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS232 Port (Mini DIN9)', 'RS-232', 'Multipin'),
      p('RS422 Port', 'RS-422', 'Ethernet/RJ45'),
      p('Audio In (MIC/Line)', 'Analog Audio', 'Generic'),
      p('USB 3.0 Port (Type C)', 'USB', 'USB-C'),
      p('DC Power Jack (12V)', 'Power', 'Generic'),
    ],
    outputs: [
      p('HDMI Port', 'HDMI', 'HDMI'),
      p('3G-SDI Port', 'SDI', 'Generic'),
    ],
    hinweis: 'Die Spezifikation S. 55 nennt fuer RS-232 \'DIN8\'; massgeblich ist die Pinbelegung der Kamerabuchse (Mini DIN9), eine passende Auswahl fuer Mini-DIN 9 fehlt in der Liste. Das TR313-Datenblatt nennt unter Control Interface nur \'RS-422 / Ethernet\', zeigt die RS232-Buchse aber in der Rueckansicht. LAN: RJ45 folgt aus der Norm 10/100/1000 Base-T. Bauform von SDI, Audio In und DC-Buchse nennt der Text nicht.',
  },
  '3d9e8799-259a-5622-8898-63f672c15070': {
    geraet: 'BirdDog A300',
    quelle: 'https://birddog.tv/wp-content/uploads/2022/01/BD_A300_user-guide_parts-1and2-1.pdf ; https://birddog.tv/a300-overview/a300-techspecs/',
    geprueft: '2026-12-22',
    inputs: [
      p('Audio Input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('RS422 Connector', 'RS-422', 'Generic'),
      p('RS485/RS422 Connector', 'RS-485', 'Generic'),
      p('Upgrade Interface', 'USB', 'Generic'),
      p('Alarm Input (x2)', 'Custom', 'Generic'),
      p('RJ45 Ethernet Port (PoE)', 'Ethernet', 'Ethernet/RJ45'),
      p('AC Power Connector (24V AC)', 'Power', 'Phoenix/Euroblock'),
    ],
    outputs: [
      p('3G-SDI video output', 'SDI', 'BNC'),
      p('Analog video output', 'Custom', 'BNC'),
      p('Audio Output', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('AUX DC12V Output', 'Power', 'Generic'),
      p('Alarm Output', 'Custom', 'Generic'),
    ],
    hinweis: 'Alle Anschluesse liegen an einer Kabelpeitsche. RS422 (3) und RS485/RS422 (11) gehoeren laut Handbuch zusammen (\'Combine with\'). Dass \'Upgrade Interface\' USB ist, folgt nur aus \'Firmware upgrade via USB2.0 or IP.\' Teil 2 des Handbuchs nennt einmal 24 V DC, sonst 24 V AC.',
  },
  'a589a1c7-c88e-5fac-84d0-e01a2533213b': {
    geraet: 'BirdDog P200',
    quelle: 'https://birddog.tv/wp-content/uploads/2022/01/BirdDog_P200_User-Guide_NDI-5.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('12VDC PowerPort', 'Power', 'DC Barrel'),
      p('USB 2.0 Port (Firmware)', 'USB', 'Generic'),
      p('RS232 Control Port', 'RS-232', 'Ethernet/RJ45'),
      p('RS-422 Control Port', 'RS-422', 'Ethernet/RJ45'),
      p('RJ45 Port (LAN, NDI, PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('Audio Input', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('Audio Output', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('HDMI Port (HDMI 1.4)', 'HDMI', 'HDMI'),
      p('CVBS Video Output', 'Custom', 'Cinch/RCA'),
      p('3G-SDI Video Output', 'SDI', 'Generic'),
    ],
    hinweis: 'DC Barrel ist aus der Normangabe \'JEITA type4\' des mitgelieferten Netzteils abgeleitet, Cinch bei CVBS aus dem vorgeschriebenen RCA-Kabel. Bauform von SDI und USB nennt das Dokument nicht.',
  },
  'ed7de4cc-1369-5260-9d93-b5b9e1f7d6ee': {
    geraet: 'Canon CR-N100',
    quelle: 'https://gdlp01.c-wss.com/gds/4/0300047884/03/crn100-ig-en.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('USB (Type-C)', 'USB', 'USB-C'),
      p('MIC', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('DC IN 24V', 'Power', 'Generic'),
    ],
    outputs: [
      p('HDMI OUT', 'HDMI', 'HDMI'),
    ],
    hinweis: 'SDI, Timecode, Genlock und Input 1/2 stehen auf der Spezifikationsseite mit Strich, gibt es also nicht. Bauform des DC-Eingangs nicht genannt. Erdungsklemme (GND terminal) nicht aufgenommen.',
  },
  'a20cb559-6476-5d87-95cc-cfee95e2d359': {
    geraet: 'Canon CR-N700',
    quelle: 'https://gdlp01.c-wss.com/gds/2/0300045442/06/crn700-ig-en.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('LAN (PoE++)', 'Ethernet', 'Ethernet/RJ45'),
      p('TIME CODE', 'Timecode', 'BNC'),
      p('GEN-LOCK/SYNC', 'Genlock', 'BNC'),
      p('INPUT 1 (XLR 3-pin)', 'Analog Audio', 'XLR'),
      p('INPUT 2 (XLR 3-pin)', 'Analog Audio', 'XLR'),
      p('MIC', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('DC IN 12V (XLR 4-pin)', 'Power', 'XLR'),
    ],
    outputs: [
      p('12G-SDI OUT', 'SDI', 'BNC'),
      p('3G-SDI OUT', 'SDI', 'BNC'),
      p('HDMI OUT', 'HDMI', 'HDMI'),
    ],
    hinweis: 'GEN-LOCK/SYNC: Handbuch sagt input/output, die Spezifikationsseite \'input only\'. Geschlecht der XLR-Buchsen nicht genannt, daher nur \'XLR\'. USB steht auf der Spezifikationsseite mit Strich. Erdungsklemme (GND terminal) nicht aufgenommen.',
  },
  '2d66cbe0-c988-5d83-b968-49feecae23eb': {
    geraet: 'Fujifilm GFX100 II',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/gfx100-ii/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone & Remote Release', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN Terminal', 'Ethernet', 'Ethernet/RJ45'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Lieferumfang nennt Abdeckungen fuer Luefter- und Hochformatgriff-Anschluss; als Zubehoerkontakte weggelassen.',
  },
  '998779b7-41eb-575c-b9fc-51130b35802f': {
    geraet: 'Fujifilm GFX100RF',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/gfx100rf/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone & Remote Release', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
  },
  '49961008-4b8e-5c4c-9d91-b71b443a2e9b': {
    geraet: 'Fujifilm GFX100S',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/gfx100s/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht.',
  },
  '503cf829-f01b-5c77-b992-b536dfb2b48c': {
    geraet: 'Fujifilm GFX50S II',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/gfx50s-ii/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht.',
  },
  '8fb9cbd8-e22a-5cc8-8ef4-db6272665bbb': {
    geraet: 'Fujifilm X-H1',
    quelle: 'https://fujifilm-dsc.com/en/manual/x-h1/technical_notes/spec/index.html , https://fujifilm-dsc.com/en/manual/x-h1/about_this_camera/parts/index.html',
    geprueft: '2026-12-22',
    inputs: [
      p('Micro USB (Micro-B)', 'USB', 'USB Micro-B'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Sync terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht. USB ist Micro-B fuer USB 3.0/2.0.',
  },
  'cc943945-82ce-5094-9eaa-36bfafbd7819': {
    geraet: 'Fujifilm X-H2',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-h2/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht. Lieferumfang nennt Abdeckungen fuer Luefter- und Hochformatgriff-Anschluss; als Zubehoerkontakte weggelassen.',
  },
  'f5d3d754-afa0-5e9e-897e-18a4c591bd21': {
    geraet: 'Fujifilm X-H2S',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-h2s/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht. Lieferumfang nennt Abdeckungen fuer Luefter- und Hochformatgriff-Anschluss; als Zubehoerkontakte weggelassen.',
  },
  'cf864377-299f-5043-b26b-4ae5b63ae053': {
    geraet: 'Fujifilm X-Pro3',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-pro3/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone / shutter release input (ø2.5 mm)', 'Analog Audio', 'Generic'),
    ],
    outputs: [],
    hinweis: 'HDMI output steht im Datenblatt als "-" (nicht vorhanden). Polzahl der 2,5-mm-Buchse nicht genannt.',
  },
  'a06cdd44-b04d-5df7-81b7-19366698bb82': {
    geraet: 'Fujifilm X-S20',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-s20/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone & Remote Release', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Lieferumfang nennt Abdeckung fuer Luefteranschluss; als Zubehoerkontakt weggelassen.',
  },
  '76d5282a-2292-5eed-90bb-63123341e384': {
    geraet: 'Fujifilm X-T3',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-t3/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht.',
  },
  '9d23efa6-6746-585f-ab29-fef9c681e2f3': {
    geraet: 'Fujifilm X-T4',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-t4/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht. Keine Kopfhoererbuchse, Kopfhoereradapter liegt bei.',
  },
  '18e6ca7c-0214-5bc5-a778-4876b2035b0e': {
    geraet: 'Fujifilm X-T5',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-t5/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote Release Connector (ø2.5 mm)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Synchronized terminal (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Remote Release: nur Durchmesser 2,5 mm genannt, Polzahl nicht. Keine Kopfhoererbuchse, Kopfhoereradapter liegt bei.',
  },
  'd95fc703-320c-54ad-854a-ef65c857a983': {
    geraet: 'Fujifilm X-T50',
    quelle: 'https://www.fujifilm-x.com/global/products/cameras/x-t50/specifications/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB Type-C', 'USB', 'USB-C'),
      p('Microphone & Remote Release', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
    ],
    hinweis: 'Keine Kopfhoererbuchse, Kopfhoereradapter liegt bei.',
  },
  'a93cc9e2-5231-5c26-bfc4-98fe0f726e22': {
    geraet: 'Hasselblad 907X & CFV 100C',
    quelle: 'https://cdn.hasselblad.com/f/77891/3674f473f2/907x_cfv_100c_datasheet_multi_202610.pdf , https://www.adorama.com/col/productManuals/HS907XCFV100.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('USB-C Port', 'USB', 'USB-C'),
      p('Shutter Control Port', 'Custom', 'Generic'),
      p('Flash Sync Input', 'Custom', 'Generic'),
    ],
    outputs: [
      p('Flash Sync Output', 'Custom', 'Generic'),
      p('ELX Output (2.5 mm)', 'Custom', 'Generic'),
    ],
    hinweis: 'Alle Buchsen sitzen am Digitalrueckteil CFV 100C. Bauform der Sync- und Shutter-Buchsen nicht genannt, bei ELX nur 2,5 mm ohne Polzahl.',
  },
  '3b17d3db-2240-5a37-b000-2dbe861c65cd': {
    geraet: 'Hasselblad X2D 100C',
    quelle: 'https://cdn.hasselblad.com/f/77891/7939b7a6d0/x2d_100c_datasheet_en.pdf , https://lensrentals.com/product-assets/70ecfc2c-7442-4d55-9ff0-498145e5312b/X2D_100C_User_Manual_V1.6_EN.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('USB-C Port', 'USB', 'USB-C'),
    ],
    outputs: [],
    hinweis: 'Teileuebersicht im Handbuch (Original-PDF beim Verleiher) nennt ausser USB-C keine weitere Buchse.',
  },
  '07a72d5e-5d9a-5fe8-b9d1-7357dd317923': {
    geraet: 'Ikegami UHK-430',
    quelle: 'https://www.ikegami.com/product/detail/765/ ; https://www.ikegami.com/dl/_en/3e524044280b268fc2afb2f1edeb9ded',
    geprueft: '2026-12-22',
    inputs: [
      p('CAMERA (Fiber zur CCU)', 'Fiber', 'LEMO 3K.93C (SMPTE 304M)'),
      p('SDI I/O 4', 'SDI', 'BNC'),
      p('MIC 1', 'Analog Audio', 'XLR 3 Female'),
      p('MIC 2', 'Analog Audio', 'XLR 3 Female'),
      p('INTERCOM 1', 'Intercom', 'XLR'),
      p('INTERCOM 2', 'Intercom', 'XLR'),
      p('GL IN/SYNC OUT', 'Genlock', 'Generic'),
      p('REMOTE (8-pin, PRC05-R8F)', 'Custom', 'Multipin'),
      p('TRACKER (20-pin, HR10A-13R-20SB)', 'Custom', 'Multipin'),
      p('GbE TRK (Gigabit Ethernet Trunk)', 'Ethernet', 'Ethernet/RJ45'),
      p('USB', 'USB', 'USB Type A'),
      p('SE Interface (24-pin, QR/P4-24S-C)', 'Custom', 'Multipin'),
      p('DC IN 11-17V (XLR 4-pin)', 'Power', 'XLR'),
      p('LENS (12-pin, HR10A-10R-12SC)', 'Custom', 'Multipin'),
      p('VF (HDR-EA26LMYPG1-SLE+)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('SDI OUT 1', 'SDI', 'BNC'),
      p('SDI OUT 2', 'SDI', 'BNC'),
      p('SDI OUT 3', 'SDI', 'BNC'),
      p('SDI OUT (Front)', 'SDI', 'BNC'),
      p('EARPHONE', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('DC OUT 12V 1A (4-pin, HR10A-7R-4SC)', 'Power', 'Multipin'),
      p('D-Tap 12V 1.5A', 'Power', 'D-Tap'),
    ],
    hinweis: 'Nur Kamera, ohne CCU-430. Faserbuchse laut Handbuch alternativ Bauform OPS-R. Intercom je nach Headset-Typ 7-, 5- oder 4-polige XLR, daher nur \'XLR\'. MIC: Produktseite sagt female, das Handbuch zeigt zusaetzlich eine Variante mit male. DC IN: Geschlecht offen, weil das Handbuch kamera- und kabelseitig widerspruechlich ist; Spannung laut Handbuch 11 bis 17 V, laut Produktseite 11 bis 16 V. Bauform von GL IN/SYNC OUT nennt der Text nicht. Der vordere SDI OUT gibt laut Handbuch dasselbe Signal wie SDI OUT 3 aus.',
  },
  'd87c5bf0-933a-5399-bc2d-4baed20bdcd5': {
    geraet: 'Ikegami UHL-43',
    quelle: 'https://www.ikegami.com/product/detail/772/ ; https://www.ikegami.com/dl/_en/29161198c249f4df4183c5d43209ba95',
    geprueft: '2026-12-22',
    inputs: [
      p('GL IN/SYNC OUT', 'Genlock', 'BNC'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('REMOTE (Option, 8-pin, PRC05-R8F)', 'Custom', 'Multipin'),
      p('USB', 'USB', 'USB Type A'),
      p('I/O (Tally, HR10A 10-pin)', 'Tally', 'Multipin'),
      p('DC IN (XLR 4-pin)', 'Power', 'XLR'),
      p('MIC (XLR 3-pin)', 'Analog Audio', 'XLR 3 Female'),
      p('LENS (12-pin, HR10A-10R-12SC)', 'Custom', 'Multipin'),
      p('12G-SDI fiber link (Option)', 'Fiber', 'Generic'),
    ],
    outputs: [
      p('SDI (Main Output)', 'SDI', 'BNC'),
      p('MONITOR', 'SDI', 'BNC'),
      p('QUAD LINK 1 (Option)', 'SDI', 'BNC'),
      p('QUAD LINK 2 (Option)', 'SDI', 'BNC'),
      p('QUAD LINK 3 (Option)', 'SDI', 'BNC'),
      p('QUAD LINK 4 (Option)', 'SDI', 'BNC'),
    ],
    hinweis: 'Mit \'(Option)\' benannte Buchsen gibt es nur mit der jeweiligen Zusatzausstattung. Laut Zeichnung S. 5 sitzt die Option REMOTE an der Stelle der LAN-Buchse (beide tragen Nummer 8), vermutlich also entweder LAN oder REMOTE; der Text sagt das nicht ausdruecklich. Nicht aufgenommen: D-Tap und VF-Anschluss, sie sitzen am optionalen Handgriff. LAN ist nicht PoE-faehig. Geschlecht der DC-IN-Buchse nicht genannt, daher nur \'XLR\'.',
  },
  '0cb179c2-f102-566e-9272-4dbad6a6a8f3': {
    geraet: 'Marshall CV605',
    quelle: 'https://marshall-usa.com/pdf/CV605-BK-WH-manual.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('Audio Input (Line/Mic)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Ethernet (IP) Port (PoE)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS232', 'RS-232', 'Ethernet/RJ45'),
      p('DC12V Input (HEC380)', 'Power', 'Generic'),
    ],
    outputs: [
      p('3GSDI', 'SDI', 'BNC'),
    ],
    hinweis: 'Handbuch gilt fuer CV605-BK und CV605-WH. LAN: RJ45 folgt aus der Norm 100BASE-TX, das Wort RJ45 steht nur bei RS232. DC-Buchse heisst im Handbuch \'HEC380 outlet\', keine Bauform aus der Auswahlliste.',
  },
  '1d53046f-248b-54f6-9f6a-c9dc0d1505d8': {
    geraet: 'Marshall CV612',
    quelle: 'https://www.marshall-usa.com/pdf/CV612-TBI-WI-manual.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('DC12V input', 'Power', 'DC Barrel'),
      p('Ethernet interface (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS232 interface', 'RS-232', 'Ethernet/RJ45'),
      p('Audio input interface', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB3.0 Type-C interface', 'USB', 'USB-C'),
    ],
    outputs: [
      p('HDMI output interface', 'HDMI', 'HDMI'),
      p('3G-SDI output interface', 'SDI', 'Generic'),
    ],
    hinweis: 'Handbuch CV612-TWI/TBI, S. 3 (Rueckseite, Nr. 8-14), S. 5-7 (Technische Daten; Seiten sind Bilder ohne Textebene) und Textstelle zur RS232-Buchse. SDI-Bauform nirgends genannt, die Zeichnung zeigt eine runde Koaxbuchse. RS232 ist laut Handbuch RJ45, also zwei RJ45-Buchsen am Geraet. Ethernet mit PoE+.',
  },
  '2e46e7ee-3517-5a4e-b155-9c48865fdfb7': {
    geraet: 'Marshall CV730',
    quelle: 'https://www.marshall-usa.com/pdf/CV730-Manual.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V power connector', 'Power', 'DC Barrel'),
      p('Network port (PoE++)', 'Ethernet', 'Generic'),
      p('RS-232 input', 'RS-232', 'Generic'),
      p('RS-422 port', 'RS-422', 'Generic'),
      p('Audio input (Line In/Mic In)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('USB 3.0 port', 'USB', 'Generic'),
    ],
    outputs: [
      p('12G-SDI output', 'SDI', 'Generic'),
      p('HDMI 2.0 output', 'HDMI', 'HDMI'),
      p('RS-232 output', 'RS-232', 'Generic'),
    ],
    hinweis: 'Buchsenliste: Handbuch S. 7. Bauform von Strom (EIAJ-04) und Audio (3.5mm TRS) nur in https://www.marshall-usa.com/pdf/CV730-cutsheet.pdf und auf https://www.marshall-usa.com/cameras/CV730/ . Der dortige Zusatz \'over I/O cable\' passt nicht zur Rueckseitenzeichnung mit eigener Buchse AUDIO IN. Die Zeichnung zeigt fuer die Generic-Buchsen: USB 3.0 Typ B, SDI BNC, Ethernet RJ45, RS-232 IN/OUT 8-polig rund, RS-422 9-polige steckbare Schraubklemme (S. 19 beschreibt Abziehen und Festschrauben der Adern). Netzwerkport mit PoE++.',
  },
  '4ad5a307-31ac-5083-9d6d-1f53bc6bd018': {
    geraet: 'Marshall CV730-NDI',
    quelle: 'https://www.marshall-usa.com/pdf/CV730-NDI-manual.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V power connector', 'Power', 'DC Barrel'),
      p('Network port (NDI, PoE++)', 'Ethernet', 'Generic'),
      p('RS-232 input', 'RS-232', 'Generic'),
      p('RS-422 port', 'RS-422', 'Generic'),
      p('Audio input (Line In/Mic In)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('USB 3.0 port (reserved)', 'USB', 'Generic'),
    ],
    outputs: [
      p('12G-SDI output', 'SDI', 'Generic'),
      p('HDMI 2.0 output', 'HDMI', 'HDMI'),
      p('RS-232 output', 'RS-232', 'Generic'),
    ],
    hinweis: 'Buchsenliste: Handbuch S. 8. Bauform von Strom (EIAJ-04) und Audio (3.5mm TRS) aus https://www.marshall-usa.com/pdf/CV730-NDI-cutsheet.pdf ; deren Zusatz \'over I/O cable\' passt nicht zur Rueckseitenzeichnung mit eigener Buchse AUDIO IN. USB 3.0 laut Handbuch und Cutsheet reserviert und ohne Funktion. Die Spezifikationstabelle der Produktseite (RS485, 7 bis 15 V, breakout cable, 1.95 lbs) gehoert erkennbar zu einer anderen Kamera und wurde nicht verwendet. Die Zeichnung zeigt fuer die Generic-Buchsen: USB 3.0 Typ B, SDI BNC, Ethernet RJ45, RS-232 IN/OUT 8-polig rund, RS-422 9-polige steckbare Schraubklemme.',
  },
  'aae97ab9-f8d6-5f85-81a2-5d9dfcacf606': {
    geraet: 'Nikon D500',
    quelle: 'https://imaging.nikon.com/imaging/lineup/dslr/d500/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB Micro-B'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Ten-pin remote terminal (10-polig)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Sync terminal (ISO 519, Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'USB ist die breite Bauform USB 3.0 Micro-B.',
  },
  'c4eea56e-832d-5608-b1c7-dc79b468cd20': {
    geraet: 'Nikon D6',
    quelle: 'https://onlinemanual.nikonimglib.com/d6/en/18_technical_notes_09.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Ethernet', 'Ethernet', 'Ethernet/RJ45'),
      p('Ten-pin remote terminal (10-polig)', 'Custom', 'Multipin'),
      p('Peripheral connector (WT-6)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Sync terminal (ISO 519, Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Bauform des Peripheral connector nicht genannt.',
  },
  '2d253686-3e37-5ec0-b97c-fc1eb533ea7b': {
    geraet: 'Nikon D780',
    quelle: 'https://onlinemanual.nikonimglib.com/d780/en/16_technical_notes_08.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Accessory terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Bauform des Accessory terminal nicht genannt. Blitz-Synchronbuchse nur ueber Adapter AS-15.',
  },
  '669d5f77-7507-50ce-93ea-3e08b7940671': {
    geraet: 'Nikon D850',
    quelle: 'https://onlinemanual.nikonimglib.com/d850/en/19_technical_notes_11.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB Micro-B'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Ten-pin remote terminal (10-polig)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Sync terminal (ISO 519, Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'USB ist die breite Bauform USB 3.0 Micro-B.',
  },
  '073039a0-717a-53ca-9eec-be0d8ddd5387': {
    geraet: 'Nikon Z30',
    quelle: 'https://imaging.nikon.com/imaging/lineup/mirrorless/z_30/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
    ],
  },
  '5eb0e391-774b-56f7-8eff-bc80324e8aa5': {
    geraet: 'Nikon Z5',
    quelle: 'https://www.nikonusa.com/p/z-5/1641/overview',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Accessory terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Bauform des Accessory terminal nicht genannt.',
  },
  '1f95d135-b925-5626-ba10-0fdbf8f0bdce': {
    geraet: 'Nikon Z5 II',
    quelle: 'https://www.nikonusa.com/p/z5ii/2020/overview',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Audio Output / remote cord', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
    ],
    hinweis: 'Kopfhoererbuchse ist laut Spezifikationsseite zugleich Fernausloeserbuchse (MC-DC3), daher bidirektional unter inputs.',
  },
  '4b7451c3-06ea-54ab-ba70-22741f21f3c1': {
    geraet: 'Nikon Z50 II',
    quelle: 'https://onlinemanual.nikonimglib.com/z50II/en/15-08.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('External audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Audio output/remote cord', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
    ],
    hinweis: 'Kopfhoererbuchse ist laut Handbuch zugleich Fernausloeserbuchse (MC-DC3), daher bidirektional unter inputs.',
  },
  '5e36f99f-7f44-5975-96c5-0c888698fb23': {
    geraet: 'Nikon Z6',
    quelle: 'https://imaging.nikon.com/imaging/lineup/mirrorless/z_6/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Accessory terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Bauform des Accessory terminal nicht genannt.',
  },
  'eec57243-ad2b-57b6-b45a-3c58f615dea9': {
    geraet: 'Nikon Z6 II',
    quelle: 'https://www.nikonusa.com/p/z-6ii/1659/overview',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Accessory terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Bauform des Accessory terminal nicht genannt.',
  },
  '719a5ae2-c193-571d-ab72-453c7aafcd12': {
    geraet: 'Nikon Z6 III',
    quelle: 'https://www.nikonusa.com/p/z6iii/1890/overview',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Accessory terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Bauform des Accessory terminal nicht genannt.',
  },
  'dd9af209-c611-5635-8365-fa6a25680fe0': {
    geraet: 'Nikon Z7',
    quelle: 'https://imaging.nikon.com/imaging/lineup/mirrorless/z_7/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Accessory terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Bauform des Accessory terminal nicht genannt.',
  },
  'e8562a22-7eb3-51a8-9389-9f176a531b37': {
    geraet: 'Nikon Z7 II',
    quelle: 'https://www.nikonusa.com/p/z-7ii/1653/overview',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Accessory terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Mini-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Bauform des Accessory terminal nicht genannt.',
  },
  '6436c610-094a-5363-be04-9395f98e8296': {
    geraet: 'Nikon Z8',
    quelle: 'https://onlinemanual.nikonimglib.com/z8/en/specifications_384.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB data connector', 'USB', 'USB-C'),
      p('USB Power Delivery connector', 'Power', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Ten-pin remote terminal (10-polig)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Nikon-USA-Seite nennt "Flash Sync Terminal: Yes", das Online-Handbuch fuehrt unter Interface keine Blitzbuchse; daher weggelassen.',
  },
  '53d3e623-7219-5469-b660-867f12b4b4ae': {
    geraet: 'Nikon Z9',
    quelle: 'https://onlinemanual.nikonimglib.com/z9/en/specifications_348.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Ethernet', 'Ethernet', 'Ethernet/RJ45'),
      p('Ten-pin remote terminal (10-polig)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Sync terminal (ISO 519, Blitz)', 'Custom', 'Generic'),
    ],
  },
  '0c0995ff-eb98-5252-aaa9-5e5c279f4f0f': {
    geraet: 'Nikon ZR (RED-Cinema)',
    quelle: 'https://onlinemanual.nikonimglib.com/zr/en/15-08.html , https://onlinemanual.nikonimglib.com/zr/en/09-04-28.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('External audio input (Mic/Line, LTC)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Audio output/remote cord', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
    ],
    hinweis: 'Kopfhoererbuchse ist laut Handbuch zugleich Fernausloeserbuchse (MC-DC3), daher bidirektional unter inputs. LTC-Timecode wird ueber die Mikrofon-/Line-Buchse eingespeist, keine eigene Timecode-Buchse.',
  },
  '12428b48-76cb-5443-92e1-d8c4876c0c87': {
    geraet: 'Nikon Zf',
    quelle: 'https://onlinemanual.nikonimglib.com/zf/en/specifications_354.html',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Audio output', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
  },
  '2a63b0fc-aa09-5b39-990a-957e00eb7696': {
    geraet: 'Nikon Zfc',
    quelle: 'https://imaging.nikon.com/imaging/lineup/mirrorless/z_fc/',
    geprueft: '2026-12-22',
    inputs: [
      p('USB', 'USB', 'USB-C'),
      p('Audio input', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
    ],
  },
  '904f7c26-6db2-5173-839d-f96affddd684': {
    geraet: 'OM System OM-1 Mark II',
    quelle: 'https://my.omsystem.com/consumer/manuals/cameras/OM-1_Mark_II_MANUAL_EN.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('USB connector (Type C)', 'USB', 'USB-C'),
      p('Microphone jack', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote cable terminal (ø2.5 mm mini-jack)', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone jack', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('External flash terminal', 'Custom', 'Generic'),
    ],
    hinweis: 'Polzahl der 2,5-mm-Buchse und Bauform des Blitzanschlusses nicht genannt.',
  },
  'c45e04ed-2d3b-5aef-be6f-17d5f0389c64': {
    geraet: 'OM System OM-3',
    quelle: 'https://my.omsystem.com/consumer/manuals/cameras/OM-3_MANUAL_EN.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('USB connector (Type C)', 'USB', 'USB-C'),
      p('Microphone jack', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone jack', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    hinweis: 'Produktseite nennt "Synchrobuchse: Ausgestattet", das Handbuch fuehrt unter External connector keine auf; daher weggelassen.',
  },
  '56f610bf-2739-5397-a180-d5e3490932c5': {
    geraet: 'OM System OM-5',
    quelle: 'https://my.omsystem.com/consumer/manuals/cameras/OM-5_MANUAL_EN.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('Micro-USB connector', 'USB', 'USB Micro-B'),
      p('Microphone jack', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('Remote cable terminal', 'Custom', 'Generic'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
    ],
    hinweis: 'Bauform des Remote cable terminal nicht genannt; Handbuch schreibt "Micro-USB" ohne den Zusatz B.',
  },
  '15a42c65-047c-50ec-bceb-0c59500001c4': {
    geraet: 'PTZOptics Link 4K',
    quelle: 'https://docs.ptzoptics.com/docs/cameras/link-4k/technical-specs',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12V Power', 'Power', 'DC Barrel'),
      p('Dante AV-H LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-232 Input', 'RS-232', 'Mini-DIN 8'),
      p('RS-485 Interface', 'RS-485', 'Phoenix/Euroblock'),
      p('3.5mm Audio Input', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB 2.0', 'USB', 'USB Type A'),
    ],
    outputs: [
      p('3G-SDI', 'SDI', 'BNC'),
      p('HDMI 2.0 Output', 'HDMI', 'HDMI'),
      p('RS-232 Output', 'RS-232', 'Mini-DIN 8'),
      p('3.5mm Audio Output', 'Analog Audio', 'Jack 3.5 mm'),
    ],
    hinweis: 'Abschnitte \'Link 4K Connection List\' und \'Connections\'. Zitate setzen Feature- und Specification-Spalte derselben Tabellenzeile zusammen. LAN mit PoE+ (802.3at). Die Netzwerkbuchse traegt Dante AV-H, kein NDI.',
  },
  '5ff0dbfb-6fd7-5820-bd8f-86f2370b313a': {
    geraet: 'PTZOptics Move 4K',
    quelle: 'https://docs.ptzoptics.com/docs/cameras/move-4k/technical-specs',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12V Power', 'Power', 'DC Barrel'),
      p('NDI HX LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-232 Input', 'RS-232', 'Mini-DIN 8'),
      p('RS-485 Interface', 'RS-485', 'Phoenix/Euroblock'),
      p('3.5mm Audio Input', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB 2.0', 'USB', 'USB Type A'),
    ],
    outputs: [
      p('3G-SDI', 'SDI', 'BNC'),
      p('HDMI 2.0 Output', 'HDMI', 'HDMI'),
      p('RS-232 Output', 'RS-232', 'Mini-DIN 8'),
      p('3.5mm Audio Output', 'Analog Audio', 'Jack 3.5 mm'),
    ],
    hinweis: 'Abschnitte \'Move 4K Connection List\' und \'Connections\'; gilt laut SKU-Liste fuer 12X, 20X und 30X. LAN mit PoE+ (802.3at).',
  },
  '97f205b4-522f-52e2-82a7-633c97038065': {
    geraet: 'PTZOptics Move 4K 12x',
    quelle: 'https://docs.ptzoptics.com/docs/cameras/move-4k/technical-specs',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12V Power', 'Power', 'DC Barrel'),
      p('NDI HX LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-232 Input', 'RS-232', 'Mini-DIN 8'),
      p('RS-485 Interface', 'RS-485', 'Phoenix/Euroblock'),
      p('3.5mm Audio Input', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB 2.0', 'USB', 'USB Type A'),
    ],
    outputs: [
      p('3G-SDI', 'SDI', 'BNC'),
      p('HDMI 2.0 Output', 'HDMI', 'HDMI'),
      p('RS-232 Output', 'RS-232', 'Mini-DIN 8'),
      p('3.5mm Audio Output', 'Analog Audio', 'Jack 3.5 mm'),
    ],
    hinweis: 'Das Dokument nennt die 12X-Variante ausdruecklich (SKU PT12X-4K-GY-G3, PT12X-4K-WH-G3) mit gemeinsamer Anschlussliste fuer alle Move 4K. LAN mit PoE+ (802.3at).',
  },
  '04a35d47-b793-501f-9b18-daa808e124a1': {
    geraet: 'PTZOptics Move 4K 20x',
    quelle: 'https://docs.ptzoptics.com/docs/cameras/move-4k/technical-specs',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12V Power', 'Power', 'DC Barrel'),
      p('NDI HX LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-232 Input', 'RS-232', 'Mini-DIN 8'),
      p('RS-485 Interface', 'RS-485', 'Phoenix/Euroblock'),
      p('3.5mm Audio Input', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB 2.0', 'USB', 'USB Type A'),
    ],
    outputs: [
      p('3G-SDI', 'SDI', 'BNC'),
      p('HDMI 2.0 Output', 'HDMI', 'HDMI'),
      p('RS-232 Output', 'RS-232', 'Mini-DIN 8'),
      p('3.5mm Audio Output', 'Analog Audio', 'Jack 3.5 mm'),
    ],
    hinweis: 'Das Dokument nennt die 20X-Variante ausdruecklich (SKU PT20X-4K-GY-G3, PT20X-4K-WH-G3, PT20X-4K-RD-G3) mit gemeinsamer Anschlussliste fuer alle Move 4K. LAN mit PoE+ (802.3at).',
  },
  '257f71c7-4322-55d4-8658-f5ace1e8a7ca': {
    geraet: 'PTZOptics Move 4K 30x',
    quelle: 'https://docs.ptzoptics.com/docs/cameras/move-4k/technical-specs',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12V Power', 'Power', 'DC Barrel'),
      p('NDI HX LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-232 Input', 'RS-232', 'Mini-DIN 8'),
      p('RS-485 Interface', 'RS-485', 'Phoenix/Euroblock'),
      p('3.5mm Audio Input', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB 2.0', 'USB', 'USB Type A'),
    ],
    outputs: [
      p('3G-SDI', 'SDI', 'BNC'),
      p('HDMI 2.0 Output', 'HDMI', 'HDMI'),
      p('RS-232 Output', 'RS-232', 'Mini-DIN 8'),
      p('3.5mm Audio Output', 'Analog Audio', 'Jack 3.5 mm'),
    ],
    hinweis: 'Das Dokument nennt die 30X-Variante ausdruecklich (SKU PT30X-4K-GY-G3, PT30X-4K-WH-G3) mit gemeinsamer Anschlussliste fuer alle Move 4K. LAN mit PoE+ (802.3at).',
  },
  'ac001ff1-2f6c-5f68-90d7-3a4b8680b168': {
    geraet: 'PTZOptics Move 4K SDI',
    quelle: 'https://docs.ptzoptics.com/docs/cameras/move-4k/technical-specs',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12V Power', 'Power', 'DC Barrel'),
      p('NDI HX LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-232 Input', 'RS-232', 'Mini-DIN 8'),
      p('RS-485 Interface', 'RS-485', 'Phoenix/Euroblock'),
      p('3.5mm Audio Input', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB 2.0', 'USB', 'USB Type A'),
    ],
    outputs: [
      p('3G-SDI', 'SDI', 'BNC'),
      p('HDMI 2.0 Output', 'HDMI', 'HDMI'),
      p('RS-232 Output', 'RS-232', 'Mini-DIN 8'),
      p('3.5mm Audio Output', 'Analog Audio', 'Jack 3.5 mm'),
    ],
    hinweis: 'Das Dokument kennt kein eigenes Modell \'Move 4K SDI\', nur \'Move 4K\' (12X/20X/30X), das serienmaessig 3G-SDI hat. Vermutlich ein doppelter Katalogeintrag zu \'PTZOptics Move 4K\'; die Buchsen sind die des Move 4K aus der im Katalog hinterlegten Quelle. LAN mit PoE+ (802.3at).',
  },
  'c72aa4c3-ac58-5498-bd52-905116781ff3': {
    geraet: 'PTZOptics Move SE',
    quelle: 'https://docs.ptzoptics.com/docs/cameras/move-se/technical-specs',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12V Power', 'Power', 'DC Barrel'),
      p('NDI HX LAN (PoE)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-232 Input', 'RS-232', 'Mini-DIN 8'),
      p('RS-485 Interface', 'RS-485', 'Phoenix/Euroblock'),
      p('3.5mm Audio Input', 'Analog Audio', 'Jack 3.5 mm'),
      p('USB 3.0 Type-C', 'USB', 'USB-C'),
      p('USB 2.0', 'USB', 'Generic'),
    ],
    outputs: [
      p('3G-SDI', 'SDI', 'BNC'),
      p('HDMI Output', 'HDMI', 'HDMI'),
      p('RS-232 Output', 'RS-232', 'Mini-DIN 8'),
      p('3.5mm Audio Output', 'Analog Audio', 'Jack 3.5 mm'),
    ],
    hinweis: 'Abschnitte \'Move SE Connection List\' und \'Connections\'. Zwei USB-Buchsen: USB 3.0 Type-C und zusaetzlich USB 2.0 (auch die Produktseite nennt \'USB 2.0, USB-C\'), deren Bauform kein Dokument nennt. LAN mit PoE (802.3af).',
  },
  '912c6e2a-913b-587e-888b-be9e132767f3': {
    geraet: 'Panasonic AK-HC5000',
    quelle: 'https://pro-av.panasonic.net/en/products/ak-hc5000/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN (XLR 4-pin)', 'Power', 'XLR'),
      p('OPT FIBER (Optical composite connector, LEMO/Tajimi)', 'Fiber', 'Generic'),
      p('G/L IN/PROMPTER OUT', 'Genlock', 'BNC'),
      p('AUX (HD TRUNK/PROMPTER2)', 'SDI', 'BNC'),
      p('MIC 1 (XLR 3-pin)', 'Analog Audio', 'XLR'),
      p('MIC 2 (XLR 3-pin)', 'Analog Audio', 'XLR'),
      p('MIC front (XLR 3-pin)', 'Analog Audio', 'XLR'),
      p('INTERCOM1 (XLR 5-pin)', 'Intercom', 'XLR'),
      p('INTERCOM2 (XLR 5-pin)', 'Intercom', 'XLR'),
      p('LENS (12-pin)', 'Custom', 'Multipin'),
      p('VF (20-pin)', 'Custom', 'Multipin'),
      p('VF rear (29-pin)', 'Custom', 'Multipin'),
      p('RET CTRL (6-pin)', 'Custom', 'Multipin'),
      p('EXT I/O (20-pin)', 'Custom', 'Multipin'),
      p('REMOTE (10-pin)', 'Custom', 'Multipin'),
      p('TRUNK (12-pin)', 'RS-422', 'Multipin'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('USB2.0 (host)', 'USB', 'USB Type A'),
      p('Build-up Terminal (20-pin)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HD SDI1', 'SDI', 'BNC'),
      p('HD SDI2', 'SDI', 'BNC'),
      p('EARPHONE', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('DC OUT 12 V 1 A (4-pin)', 'Power', 'Multipin'),
      p('DC OUT 12 V 2.5 A (2-pin)', 'Power', 'Generic'),
    ],
    hinweis: 'OPT FIBER je nach Modell LEMO (AK-HC5000GSJ) oder Tajimi (AK-HC5000GJ), daher Generic. AUX ist per Menue HD-TRUNK-Eingang oder Prompter-2-Ausgang, G/L IN/PROMPTER OUT ohne CCU Genlock-Eingang, mit CCU Prompter-Ausgang; beide stehen deshalb bei den Eingaengen. TRUNK laut Handbuch: \'input/output terminal for the CCU trunk data (RS-422 × 2 or RS-232C × 2)\'. Handbuch: https://pro-av.panasonic.net/manual/html/AK-HC5000G_GS(VQT5M26A-6(E))/chapter02_04.htm. RET CTRL: Spezifikation sagt 6-pin, die Steckerliste im Handbuch (chapter07_02) nennt HR10A-10R-10SB mit 6 belegten Kontakten. Geschlecht der XLR nennt die Spezifikation nicht. EARPHONE: \'Stereo mini jack\' ohne mm-Angabe.',
  },
  'e8044f7f-dc57-5404-87cb-49c777c53509': {
    geraet: 'Panasonic AK-PLV100',
    quelle: 'https://pro-av.panasonic.net/en/products/ak-plv100gsj/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN (XLR 4-pin)', 'Power', 'XLR'),
      p('OPT FIBER (Optical composite connector, LEMO)', 'Fiber', 'Lemo'),
      p('AUX (GL/RET IN / HD TRUNK / PROMPTER)', 'SDI', 'BNC'),
      p('MIC 2', 'Analog Audio', 'XLR 3 Female'),
      p('MIC (front)', 'Analog Audio', 'XLR 3 Female'),
      p('INTERCOM1', 'Intercom', 'XLR 5 Female'),
      p('LENS (12-pin)', 'Custom', 'Multipin'),
      p('VF (20-pin)', 'Custom', 'Multipin'),
      p('VF rear (29-pin)', 'Custom', 'Multipin'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
    ],
    outputs: [
      p('SDI OUT1', 'SDI', 'BNC'),
      p('SDI OUT2', 'SDI', 'BNC'),
    ],
    hinweis: 'Das Dokument fuehrt nur das LEMO-Modell AK-PLV100GSJ. AUX ist per Menue GL/RET IN, HD TRUNK oder PROMPTER und steht deshalb bei den Eingaengen. Eine Buchse MIC 1 nennt das Dokument nicht. Geschlecht der DC-IN-XLR nicht genannt.',
  },
  '5f95e418-afd7-5cd7-a02c-5a3956d4d33c': {
    geraet: 'Panasonic AK-UB300',
    quelle: 'https://eu.connect.panasonic.com/gb/en/broadcast-proav/ak-ub300gj',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN (XLR 4-pin)', 'Power', 'XLR'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('I/F (D-SUB 15-pin)', 'RS-422', 'DB15'),
      p('LAN', 'Ethernet', 'Generic'),
      p('IRIS (12-pin)', 'Custom', 'Multipin'),
      p('ZOOM/FOCUS (12-pin)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HD-SDI OUT 1', 'SDI', 'BNC'),
      p('HD-SDI OUT 2', 'SDI', 'BNC'),
      p('UHD/HD-SDI OUT 1', 'SDI', 'BNC'),
      p('UHD/HD-SDI OUT 2', 'SDI', 'BNC'),
      p('UHD/HD-SDI OUT 3', 'SDI', 'BNC'),
      p('UHD/HD-SDI OUT 4', 'SDI', 'BNC'),
      p('TALLY OUT (4-pin)', 'Tally', 'Multipin'),
    ],
    hinweis: 'Gegengelesen mit der Bedienungsanleitung https://eu.connect.panasonic.com/sites/default/files/media/document/2024-04/AK-UB300G%20Operating%20Manual.pdf (Rueckseite S. 21, Technische Daten S. 114, Steckersignale ab S. 115). LAN: nur 100BASE-TX/10BASE-T genannt, keine Bauform. I/F fuehrt laut Handbuch EIA422/EIA232-Steuerung und einen Genlock-Eingang. Geschlecht der DC-IN-XLR nicht genannt.',
  },
  '84f79cb4-f3f6-5061-8178-16e3878b3ac9': {
    geraet: 'Panasonic AK-UC3300',
    quelle: 'https://pro-av.panasonic.net/en/products/ak-uc3300/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN (XLR 4-pin)', 'Power', 'XLR'),
      p('OPT FIBER (Optical composite connector, LEMO/Tajimi)', 'Fiber', 'Generic'),
      p('G/L IN/PROMPTER OUT', 'Genlock', 'BNC'),
      p('AUX (HD TRUNK/PROMPTER2)', 'SDI', 'BNC'),
      p('MIC 1', 'Analog Audio', 'XLR 3 Female'),
      p('MIC 2', 'Analog Audio', 'XLR 3 Female'),
      p('MIC (front)', 'Analog Audio', 'XLR 3 Female'),
      p('INTERCOM1', 'Intercom', 'XLR 5 Female'),
      p('INTERCOM2', 'Intercom', 'XLR 5 Female'),
      p('LENS (12-pin)', 'Custom', 'Multipin'),
      p('VF (20-pin)', 'Custom', 'Multipin'),
      p('VF rear (29-pin)', 'Custom', 'Multipin'),
      p('RET CTRL (6-pin)', 'Custom', 'Multipin'),
      p('EXT I/O (20-pin)', 'Custom', 'Multipin'),
      p('REMOTE (10-pin)', 'Custom', 'Multipin'),
      p('TRUNK (12-pin)', 'RS-422', 'Multipin'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
    ],
    outputs: [
      p('HD-SDI1', 'SDI', 'BNC'),
      p('HD-SDI2', 'SDI', 'BNC'),
      p('EARPHONE', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('DC OUT 12 V 1 A (4-pin)', 'Power', 'Multipin'),
      p('DC OUT 12 V 2.5 A (2-pin)', 'Power', 'Generic'),
    ],
    hinweis: 'OPT FIBER je nach Modell LEMO oder Tajimi, daher Generic. AUX ist per Menue HD-TRUNK-Eingang oder Prompter-2-Ausgang, G/L IN/PROMPTER OUT ohne CCU Eingang, mit CCU Ausgang; beide stehen deshalb bei den Eingaengen. TRUNK laut Handbuch: \'input/output terminal for the CCU trunk data (RS‑422 × 2 or RS‑232C × 2)\'. Handbuch: https://pro-av.panasonic.net/manual/html/AK-UC3300G.GJ.GS.GSJ(DVQP2421ZA)_E/chapter02_04.htm. USB und Build-up-Terminal nennen Spezifikation und Handbuch bei diesem Modell nicht. EARPHONE: \'Stereo mini jack\' ohne mm-Angabe.',
  },
  '8c48eea6-8b3d-5d7b-9a20-3d68a2188252': {
    geraet: 'Panasonic AK-UC4000',
    quelle: 'https://pro-av.panasonic.net/en/products/ak-uc4000/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN (XLR 4-pin)', 'Power', 'XLR'),
      p('OPT FIBER (Optical composite connector, LEMO/Tajimi)', 'Fiber', 'Generic'),
      p('G/L IN/PROMPTER OUT', 'Genlock', 'BNC'),
      p('AUX (HD TRUNK/PROMPTER2)', 'SDI', 'BNC'),
      p('MIC 1', 'Analog Audio', 'XLR 3 Female'),
      p('MIC 2', 'Analog Audio', 'XLR 3 Female'),
      p('MIC (front)', 'Analog Audio', 'XLR 3 Female'),
      p('INTERCOM1', 'Intercom', 'XLR 5 Female'),
      p('INTERCOM2', 'Intercom', 'XLR 5 Female'),
      p('LENS (12-pin)', 'Custom', 'Multipin'),
      p('VF (20-pin)', 'Custom', 'Multipin'),
      p('VF rear (29-pin)', 'Custom', 'Multipin'),
      p('RET CTRL (6-pin)', 'Custom', 'Multipin'),
      p('EXT I/O (20-pin)', 'Custom', 'Multipin'),
      p('REMOTE (10-pin)', 'Custom', 'Multipin'),
      p('TRUNK (12-pin)', 'RS-422', 'Multipin'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('USB2.0 (host)', 'USB', 'USB Type A'),
      p('Build-up Terminal (20-pin)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HD-SDI1', 'SDI', 'BNC'),
      p('HD-SDI2', 'SDI', 'BNC'),
      p('EARPHONE', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('DC OUT 12 V 1 A (4-pin)', 'Power', 'Multipin'),
      p('DC OUT 12 V 2.5 A (2-pin)', 'Power', 'Generic'),
    ],
    hinweis: 'OPT FIBER je nach Modell LEMO oder Tajimi, daher Generic. AUX ist per Menue HD-TRUNK-Eingang oder Prompter-2-Ausgang, G/L IN/PROMPTER OUT ohne CCU Eingang, mit CCU Ausgang; beide stehen deshalb bei den Eingaengen. TRUNK laut Handbuch: \'input/output terminal for the CCU trunk data (RS-422 × 2 or RS-232C × 2)\'. Handbuch: https://pro-av.panasonic.net/manual/html/AK-UC4000G_GS(DVQP1727XA)_E/chapter02_04.htm. EARPHONE: \'Stereo mini jack\' ohne mm-Angabe.',
  },
  'dfd168a5-d9e7-568e-8102-2d213e53b59c': {
    geraet: 'Panasonic AW-HE145',
    quelle: 'https://pro-av.panasonic.net/en/products/aw-he145/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN (XLR)', 'Power', 'XLR'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('3G-SDI OUT', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'Bauform DC IN (XLR) bestaetigt durch die Bedienungsanleitung https://pro-av.panasonic.net/manual/pdf/AW-HE145P.PJ.E.EJ_simple(DVQX2205XA)_E.pdf: \'DC IN connector <12 V IN> (XLR connector)\', dort mit 4 Kontakten gezeichnet; Geschlecht nicht genannt. LAN nimmt auch PoE++ auf.',
  },
  '1023b032-a74d-5710-add5-bc16c93c598d': {
    geraet: 'Panasonic AW-HE38',
    quelle: 'https://eu.connect.panasonic.com/global/en/broadcast-proav/aw-he38h',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('RS-232C IN', 'RS-232', 'Mini-DIN 8'),
      p('USB', 'USB', 'USB Mini-B'),
    ],
    outputs: [
      p('HDMI', 'HDMI', 'HDMI'),
      p('RS-232C OUT', 'RS-232', 'Mini-DIN 8'),
    ],
    hinweis: 'Gegengelesen mit https://pro-av.panasonic.net/manual/pdf/AW-HE38HPC_E_Basics(DVQX1551ZA)_E.pdf. Bauform der DC-Buchse nicht genannt. RS-232C OUT ist die Durchschleifbuchse zur naechsten Kamera (elektrisch bidirektional), nach der Beschriftung bei den Ausgaengen gefuehrt. LAN nimmt auch PoE+ auf.',
  },
  '9d5b8296-1fd2-547b-8eef-fee43dce0334': {
    geraet: 'Panasonic AW-HE40',
    quelle: 'https://eu.connect.panasonic.com/gb/en/broadcast-proav/aw-he40s',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('RS-232C IN', 'RS-232', 'Mini-DIN 8'),
      p('USB', 'USB', 'USB Mini-B'),
    ],
    outputs: [
      p('SDI OUT', 'SDI', 'BNC'),
      p('RS-232C OUT', 'RS-232', 'Mini-DIN 8'),
    ],
    hinweis: 'Gilt fuer das SDI-Modell AW-HE40S (SW/SK), auf das die Adresse zeigt. Das HDMI-Modell AW-HE40H (HW/HK) hat statt SDI OUT eine HDMI-Buchse; laut https://pro-av.panasonic.net/manual/pdf/AW-HE40PE_Basics(SQW0459)_E.pdf: \'HDMI connector [HDMI] (AW-HE40H only)\' und \'SDI OUT connector [SDI OUT] (AW-HE40S only)\'. Die Spezifikation nennt die 3,5-mm-Buchse zweimal (AUDIO INPUT und MIC/LINE Input), laut Handbuch gibt es nur eine: AUDIO IN. Bauform der DC-Buchse nicht genannt. RS-232C OUT ist elektrisch bidirektional, nach Beschriftung bei den Ausgaengen gefuehrt. LAN nimmt auch PoE+ auf.',
  },
  '0fc2612f-b51e-57b2-b03f-4190559785ea': {
    geraet: 'Panasonic AW-HE42',
    quelle: 'https://eu.connect.panasonic.com/gb/en/broadcast-proav/aw-he42',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('RS-232C IN', 'RS-232', 'Mini-DIN 8'),
      p('USB', 'USB', 'USB Mini-B'),
    ],
    outputs: [
      p('3G-SDI OUT', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
      p('RS-232C OUT', 'RS-232', 'Mini-DIN 8'),
    ],
    hinweis: 'Gegengelesen mit https://pro-av.panasonic.net/manual/pdf/AW-HE42P.PJ.E.EJ_simple(DVQX1917ZA)_E.pdf. Bauform der DC-Buchse nicht genannt. RS-232C OUT ist elektrisch bidirektional, nach Beschriftung bei den Ausgaengen gefuehrt. LAN nimmt auch PoE+ auf.',
  },
  '2342f661-a930-5f1b-aaec-e7a369b85fab': {
    geraet: 'Panasonic AW-UE100',
    quelle: 'https://pro-av.panasonic.net/en/products/aw-ue100/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
    ],
    outputs: [
      p('12G-SDI OUT', 'SDI', 'BNC'),
      p('3G-SDI OUT', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'Gegengelesen mit https://pro-av.panasonic.net/manual/pdf/AW-UE100P.PJ_simple(DVQX2119ZA)_E.pdf. Bauform der DC-Buchse nicht genannt. LAN nimmt auch PoE++ auf.',
  },
  '7a15a7da-3f17-59cb-896d-8741e61723bb': {
    geraet: 'Panasonic AW-UE150',
    quelle: 'https://pro-av.panasonic.net/manual/pdf/AW-UE150P.PJ.E.EJ_full(DVQP1812YA)_E.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN 12 V', 'Power', 'XLR'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN (PoE++)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
    ],
    outputs: [
      p('12G SDI OUT', 'SDI', 'BNC'),
      p('3G SDI OUT', 'SDI', 'BNC'),
      p('MONI OUT', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
      p('OPTICAL (SFP+)', 'Fiber', 'SFP+'),
    ],
    hinweis: 'Gilt fuer AW-UE150WP/KP/WE/KE; das Nachfolgemodell AW-UE150A hat andere Buchsennamen (3G SDI OUT 1/2 statt 3G SDI OUT/MONI OUT). DC-Eingang laut Pinbild vierpolige XLR (Hirose HA16RA-4P), Geschlecht im Text nicht genannt. Speisung alternativ per PoE++ ueber LAN. Masseanschluss nicht als Buchse aufgenommen.',
  },
  'a36842c2-aaca-5ff8-949c-215cdc71c4a2': {
    geraet: 'Panasonic AW-UE160',
    quelle: 'https://pro-av.panasonic.net/manual/pdf/AW-UE160PJ.PC.EJ.ED_full(DVQP2861XA)_E.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN 12 V', 'Power', 'XLR'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('AUDIO INPUT 1', 'Analog Audio', 'XLR 3 Female'),
      p('AUDIO INPUT 2', 'Analog Audio', 'XLR 3 Female'),
      p('LAN (PoE++)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('SFP+ (SDI optisch / ST 2110)', 'Fiber', 'SFP+'),
      p('USB3.0 HOST', 'USB', 'Generic'),
    ],
    outputs: [
      p('12G SDI OUT', 'SDI', 'BNC'),
      p('3G SDI OUT 1', 'SDI', 'BNC'),
      p('3G SDI OUT 2/PM', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'BNC-Bauform von G/L IN steht nicht im Handbuch, sondern in der Herstellerbroschuere https://pro-av.panasonic.net/en/download/brochure/pdf/aw-ue160.pdf. DC-Eingang laut Pinbild vierpolig, Geschlecht nicht genannt. SFP+ ist nur mit Zusatzschluessel AW-SFU60 (ST 2110) bidirektional, sonst reiner SDI-Ausgang. USB3.0 HOST ist fuer einen 5G-Mobilrouter, Bauform nicht ausdruecklich genannt. Speisung alternativ per PoE++ ueber LAN.',
  },
  '88b115e9-fc7e-5388-938f-a2aa62ed683c': {
    geraet: 'Panasonic AW-UE160W',
    quelle: 'https://pro-av.panasonic.net/manual/pdf/AW-UE160PJ.PC.EJ.ED_full(DVQP2861XA)_E.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN 12 V', 'Power', 'XLR'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('AUDIO INPUT 1', 'Analog Audio', 'XLR 3 Female'),
      p('AUDIO INPUT 2', 'Analog Audio', 'XLR 3 Female'),
      p('LAN (PoE++)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('SFP+ (SDI optisch / ST 2110)', 'Fiber', 'SFP+'),
      p('USB3.0 HOST', 'USB', 'Generic'),
    ],
    outputs: [
      p('12G SDI OUT', 'SDI', 'BNC'),
      p('3G SDI OUT 1', 'SDI', 'BNC'),
      p('3G SDI OUT 2/PM', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'W ist die Farbvariante (Pearl White) des AW-UE160; Spezifikationsseite und Handbuch gelten fuer W und K gemeinsam. BNC-Bauform von G/L IN stammt aus der Herstellerbroschuere https://pro-av.panasonic.net/en/download/brochure/pdf/aw-ue160.pdf. DC-Eingang laut Pinbild vierpolig, Geschlecht nicht genannt. SFP+ ist nur mit Zusatzschluessel AW-SFU60 (ST 2110) bidirektional, sonst reiner SDI-Ausgang. USB3.0 HOST: Bauform nicht ausdruecklich genannt. Speisung alternativ per PoE++ ueber LAN.',
  },
  '5b15ba72-e7bc-55b7-b222-39d2163815b4': {
    geraet: 'Panasonic AW-UE20',
    quelle: 'https://pro-av.panasonic.net/en/products/aw-ue20/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('AUDIO IN (Mic/Line)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('USB', 'USB', 'USB-C'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('RS-232C IN', 'RS-232', 'Mini-DIN 8'),
    ],
    outputs: [
      p('HDMI', 'HDMI', 'HDMI'),
      p('3G SDI OUT', 'SDI', 'BNC'),
      p('RS-232C OUT', 'RS-232', 'Mini-DIN 8'),
    ],
    hinweis: 'Gegengelesen mit dem Handbuch AW-UE20 Basic (DVQX2245XA). Bauform des 12-V-Eingangs (mitgeliefertes Netzteil) nennt kein Dokument. Speisung alternativ per PoE+ ueber LAN. RS-232C OUT dient zum Durchschleifen.',
  },
  '953a92b5-8c16-5358-962b-1ac7b2e6710c': {
    geraet: 'Panasonic AW-UE4',
    quelle: 'https://pro-av.panasonic.net/en/products/aw-ue4/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('LAN (PoE)', 'Ethernet', 'Ethernet/RJ45'),
      p('USB (Daten und 5 V Speisung)', 'USB', 'USB-C'),
    ],
    outputs: [
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'Teileliste im Handbuch AW-UE4 Basic (DVQX1992WA) nennt ebenfalls nur LAN, HDMI und USB. Kein eigener DC-Eingang: Strom kommt ueber USB (5 V) oder PoE am LAN. Ton nur ueber eingebautes Mikrofon.',
  },
  '5ee79e22-ea14-55eb-87ba-52f13c9c9bcb': {
    geraet: 'Panasonic AW-UE40',
    quelle: 'https://pro-av.panasonic.net/en/products/aw-ue50-40/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('USB', 'USB', 'USB-C'),
    ],
    outputs: [
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'Die hinterlegte Produktseite enthaelt keine Anschluesse; gelesen auf der gemeinsamen Spezifikationsseite AW-UE50/UE40/UE30, gegengelesen mit dem Handbuch DVQP2618YA. Kein SDI: 3G-SDI OUT ist dort ausdruecklich nur AW-UE50. Bauform des 12-V-Eingangs nicht genannt. Speisung alternativ per PoE+ ueber LAN.',
  },
  '9711122c-0d40-5f24-bd37-3aac93d35f8f': {
    geraet: 'Panasonic AW-UE50',
    quelle: 'https://pro-av.panasonic.net/en/products/aw-ue50-40/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN (PoE+)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
      p('USB', 'USB', 'USB-C'),
    ],
    outputs: [
      p('3G-SDI OUT', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'Gegengelesen mit dem Handbuch DVQP2618YA. Bauform des 12-V-Eingangs (mitgeliefertes Netzteil) nicht genannt. Speisung alternativ per PoE+ ueber LAN.',
  },
  'e7ed4134-c1b3-5530-ac97-89d01db52bec': {
    geraet: 'Panasonic AW-UE80',
    quelle: 'https://pro-av.panasonic.net/en/products/aw-ue80/spec.html',
    geprueft: '2026-12-22',
    inputs: [
      p('DC 12 V IN', 'Power', 'Generic'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('AUDIO IN (MIC/LINE)', 'Analog Audio', 'Jack 3.5 mm TRS'),
      p('LAN (PoE++)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
    ],
    outputs: [
      p('3G-SDI OUT', 'SDI', 'BNC'),
      p('HDMI', 'HDMI', 'HDMI'),
    ],
    hinweis: 'Gegengelesen mit dem Handbuch-Auszug DVQX2241YA. Bauform des 12-V-Eingangs (mitgeliefertes Netzteil) nicht genannt. Speisung alternativ per PoE++ ueber LAN. Kein USB genannt.',
  },
  'ff05ec10-bf37-5d89-8d3e-5df9f8cf0aab': {
    geraet: 'Panasonic AW-UR100',
    quelle: 'https://pro-av.panasonic.net/manual/pdf/AW-UR100GJ_full(DVQP3033ZA)_E.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('DC IN 12 V', 'Power', 'XLR'),
      p('G/L IN', 'Genlock', 'BNC'),
      p('AUDIO/EXT (Mic/Line 1+2, Washer)', 'Analog Audio', 'DB9'),
      p('LAN (PoE++)', 'Ethernet', 'Ethernet/RJ45'),
      p('RS-422', 'RS-422', 'Ethernet/RJ45'),
    ],
    outputs: [
      p('12G SDI OUT', 'SDI', 'BNC'),
      p('3G SDI OUT', 'SDI', 'BNC'),
      p('SFP+', 'Fiber', 'SFP+'),
    ],
    hinweis: 'BNC-Bauform von G/L IN stammt aus der Herstellerbroschuere https://pro-av.panasonic.net/en/download/brochure/pdf/aw-ur100.pdf. DC-Eingang laut Pinbild vierpolig, Geschlecht nicht genannt. AUDIO/EXT ist eine einzige 9-polige D-Sub-Buchse fuer zwei symmetrische Mic/Line-Eingaenge und den Relaisausgang der Waschanlage. Kein HDMI genannt. Speisung alternativ per PoE++ ueber LAN.',
  },
  'b321c43a-02ff-538a-9f53-7da21868ed06': {
    geraet: 'Pentax K-1 Mark II',
    quelle: 'https://www.ricoh-imaging.co.jp/english/products/k-1-2/spec/ , https://www.ricoh-imaging.co.jp/english/support/man-pdf/k-1-2.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('USB terminal (micro B)', 'USB', 'USB Micro-B'),
      p('DC input terminal', 'Power', 'Generic'),
      p('Cable switch terminal', 'Custom', 'Generic'),
      p('Microphone terminal', 'Analog Audio', 'Jack 3.5 mm TRS'),
    ],
    outputs: [
      p('HDMI output', 'HDMI', 'Micro-HDMI'),
      p('Headphone terminal', 'Analog Audio', 'Generic'),
      p('X-sync socket (Blitz)', 'Custom', 'Generic'),
    ],
    hinweis: 'Bauform von DC-Eingang, Kabelausloeser, Kopfhoerer und X-Sync nicht genannt.',
  },
  '600900e2-487c-5747-8532-2d0b30e109ea': {
    geraet: 'Phase One XT / IQ4',
    quelle: 'https://www.captureintegration.com/wp-content/uploads/2020/06/xt-camera-system-user-guide.pdf',
    geprueft: '2026-12-22',
    inputs: [
      p('Gigabit Ethernet Port (PoE)', 'Ethernet', 'Ethernet/RJ45'),
      p('USB-C Port', 'USB', 'USB-C'),
      p('12-pin Multi-connector Port (IQ4)', 'Custom', 'Multipin'),
    ],
    outputs: [
      p('HDMI C Port', 'HDMI', 'Mini-HDMI'),
      p('Flash Sync Port IQ4', 'Custom', 'Generic'),
    ],
    hinweis: 'Alle Buchsen sitzen am Digitalrueckteil IQ4. Der 12-polige Port dient Strom, Fernausloesung und Sync. Ein Nebensatz im Handbuch erwaehnt einen 12-poligen Anschluss auch am XT-Gehaeuse, die Teileuebersicht zeigt dort keinen. Bauform des Blitzanschlusses nicht genannt.',
  },
}
