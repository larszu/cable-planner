// ───────────────────────────────────────────────────────────────────────────
// Bedarf 28, zweite Quelle — die Reservierung aus einem CSV-Export.
//
// WARUM ES DAS GIBT. Der Abgleich „was steht im Plan, was steht in der
// Reservierung" konnte bis hierher nur mit Rentman geführt werden. Rentman ist
// aber nicht das einzige System: Current RMS, HireHop, Flex und easyjob machen
// dasselbe, und wer eines davon benutzt, hatte im Cable Planner einen
// Abgleich, der ihn nicht betraf. Der CSV-Import (#354) deckte diese Systeme
// schon ab — aber nur in eine Richtung und nur für die Bibliothek: er legte
// Geräte-Vorlagen an. Die Zahl, auf die es ankommt, lieferte er nicht.
//
// `erpReconcile` braucht dafür gar kein Rentman. Es braucht `ErpLine[]`, und
// das ist eine Handvoll Felder. Diese Datei macht aus einer exportierten
// Reservierung genau das — und damit gilt derselbe Abgleich, dieselben
// Regeln, dieselbe Ausgabe für jedes System, das eine Liste exportieren kann.
//
// ─── WAS „KOMPATIBEL" HIER HEISST ──────────────────────────────────────────
//
// NICHT: eine zweite Abgleich-Logik je Anbieter. Die Regeln, welche Zeile
// nicht zählt (Kommentar, Inhalt einer Kombination, Menge 0, Option), gehören
// zur Sache und nicht zum Anbieter — sie stehen weiter nur in
// `erpReconcile.ts`. Hier steht ausschliesslich die Übersetzung von Spalten
// auf Felder.
//
// ─── KEIN STILLER VERLUST ──────────────────────────────────────────────────
//
// Dieselbe Zusage wie beim CSV-Import (Bedarf 29): was nicht übernommen wird,
// hat einen Namen, eine Liste und eine Zahl. Eine Reservierung mit 120 Zeilen,
// von denen 30 wegen einer unbenannten Spalte verschwinden, erzeugt einen
// Abgleich, der 30 Positionen als „nur im Plan" meldet — und schickt jemanden
// Material suchen, das längst reserviert ist.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { ErpLine } from './erpReconcile'
import { satz, type Satz } from '../../lib/satz'

/**
 * Die Datei, wie `parseCsv` sie liefert: Kopfzeile plus Datenzeilen, roh.
 *
 * Bewusst NICHT `CsvTable` aus `lib/csv` — das ist der Aufbau fuer Dateien,
 * die WIR schreiben (`{ headers, rows }`), und eine gelesene Fremddatei hat
 * keine garantierte Kopfzeile. Hier steht genau das, was hereinkommt.
 */
export type ErpCsvTabelle = readonly (readonly string[])[]

/** Die Felder, die eine Reservierungszeile tragen muss oder kann. */
export type ErpCsvFeld =
  /** Pflicht: der Name der Position. Ohne ihn ist die Zeile nicht zuzuordnen. */
  | 'name'
  /** Die Menge. Fehlt sie, gilt 1 — eine Zeile ohne Menge ist eine Position. */
  | 'qty'
  /**
   * Die Geräte-Id im Quellsystem. Optional. Sie sagt, welche Zeilen DASSELBE
   * Gerät meinen, und deren Mengen werden summiert. Zuordnen lässt sich
   * darüber nicht: am Plan-Gerät steht nur die Rentman-Id, und eine fremde
   * Nummer daneben zu halten träfe zufällig irgendein Gerät.
   */
  | 'equipmentId'
  /** Markiert Options-/Alternativpositionen. */
  | 'option'
  /** Markiert den Inhalt einer Kombination/eines Sets. */
  | 'setChild'
  /** Markiert Kommentar-/Textzeilen. */
  | 'comment'

/**
 * Spaltenüberschriften, die auf ein Feld zeigen — klein geschrieben.
 *
 * Die Liste ist nach Herkunft sortiert und nicht alphabetisch, damit sichtbar
 * bleibt, WOHER ein Alias kommt. Wer ein System ergänzt, hängt seine
 * Schreibweisen an und lässt die anderen stehen: eine Datei aus Flex und eine
 * aus easyjob sollen durch dieselbe Zuordnung gehen, ohne dass der Nutzer
 * vorher sagt, aus welchem System sie kommt.
 */
export const ERP_CSV_ALIASES: Record<ErpCsvFeld, string[]> = {
  name: [
    // allgemein / Excel
    'name',
    'bezeichnung',
    'artikel',
    'beschreibung',
    'description',
    'item',
    'gerät',
    'geraet',
    'device',
    // Rentman-Export
    'displayname',
    // Current RMS / HireHop
    'product',
    'product name',
    'stock item',
    'title',
    // easyjob
    'artikelbezeichnung',
    'caption',
  ],
  qty: [
    'menge',
    'anzahl',
    'stück',
    'stueck',
    'stk',
    'qty',
    'quantity',
    'quantity_total',
    'quantity total',
    'count',
    'anz',
    // HireHop. `number` steht hier mit Absicht NICHT: in easyjob und HireHop
    // ist „Number" die Artikel- bzw. Auftragsnummer, keine Menge.
    'ordered',
  ],
  equipmentId: [
    'equipment',
    'equipment id',
    'equipmentid',
    'equipment_id',
    'geräte-id',
    'geraete-id',
    'artikelnummer',
    'artikel-nr',
    'artikel-nr.',
    'product id',
    'product_id',
    'stock id',
    'code',
    'id',
  ],
  option: ['option', 'is_option', 'is option', 'optional', 'alternative'],
  setChild: [
    'is_set_child',
    'is set child',
    'setchild',
    'parent',
    'teil von',
    'gehört zu',
    'gehoert zu',
    'in kombination',
    'combination',
    'kit parent',
  ],
  comment: ['kommentar', 'comment', 'remark', 'bemerkung', 'text', 'hinweis'],
}

/** Eine Zeile, die nicht zur Reservierung wurde, mit Grund. */
export interface ErpCsvUebersprungen {
  /** Zeilennummer in der Datei, 1-basiert und MIT Kopfzeile gezählt —
   *  so, wie der Nutzer sie in seinem Tabellenprogramm sieht. */
  zeile: number
  reason: Satz
}

export interface ErpCsvErgebnis {
  lines: ErpLine[]
  /** Feld → Spaltenindex. Was hier fehlt, stand nicht in der Datei. */
  mapping: Partial<Record<ErpCsvFeld, number>>
  /** Spaltenüberschriften, die auf kein Feld zeigen. */
  unmapped: string[]
  /** Nicht verwertbare Zeilen: ohne Name oder mit unlesbarer Menge. */
  uebersprungen: ErpCsvUebersprungen[]
}

const normHeader = (h: string): string => h.trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Ein Häkchen in einer Tabellenzelle.
 *
 * Tabellen schreiben „ja", „x", „1", „true", „WAHR" — und ein leeres Feld
 * heisst nein. `0`, `nein`, `-` heissen AUCH nein: die naive Prüfung „Feld
 * nicht leer" würde eine Spalte `Option` mit lauter `nein` als lauter
 * Optionen lesen und die halbe Reservierung aus dem Abgleich werfen.
 *
 * Alles andere (irgendein Text in einer Flag-Spalte) heisst ebenfalls nein.
 * Das ist die vorsichtige Richtung: eine Position, die fälschlich als Option
 * gilt, VERSCHWINDET aus dem Abgleich; eine, die fälschlich als Gerät gilt,
 * taucht darin auf und wird gesehen.
 */
const istHaken = (zelle: unknown): boolean => {
  const v = String(zelle ?? '').trim().toLowerCase()
  if (!v) return false
  return /^(1|ja|yes|true|wahr|x|j|y)$/.test(v)
}

/**
 * Eine Zelle, die auf etwas VERWEIST, statt ein Häkchen zu tragen.
 *
 * Die Spalte hinter `setChild` heisst je nach System `is_set_child` (ein
 * Häkchen) oder `parent` / „gehört zu" (der Name der Kombination). Beide
 * sagen dasselbe: diese Zeile ist Inhalt und im Elternteil schon gezählt.
 * Deshalb zählt hier auch ein ausgefüllter Verweis als „ja" — aber nur für
 * dieses eine Feld, und nicht als allgemeine Regel für jede Flag-Spalte.
 */
const istVerweisGesetzt = (zelle: unknown): boolean => {
  const v = String(zelle ?? '').trim().toLowerCase()
  if (!v) return false
  if (/^(0|nein|no|false|falsch|n|-)$/.test(v)) return false
  return true
}

/**
 * Menge aus einer Zelle.
 *
 * ─── EIN KOMMA IST ZWEIDEUTIG, UND ES KOSTET DREI NULLEN ───────────────────
 *
 * `1,000` heisst in einem deutschen Export eins Komma null, in einem
 * englischen eintausend. Dieselbe Datei kann aus beiden Welten kommen, und
 * die Spalte sagt nicht, aus welcher. Wer hier falsch rät, meldet 1 statt
 * 1000 reservierte Kabelbinder — oder umgekehrt.
 *
 * ENTSCHIEDEN WIRD AN DER ZIFFERNZAHL HINTER DEM TRENNER, nicht an einer
 * Spracheinstellung: genau drei Ziffern sind eine Tausendergruppe (`1,000`,
 * `12,500`), eine oder zwei sind ein Dezimalteil (`1,5`, `2,25`). Das ist die
 * übliche Regel und sie liest beide Welten richtig, weil niemand eine Menge
 * mit drei Nachkommastellen schreibt.
 *
 * Gebrochene Mengen gibt es im Lager nicht — gerundet wird kaufmännisch. `0`
 * bleibt `0`: das ist die gestrichene Zeile, die `erpReconcile` mit
 * Begründung aussortiert.
 */
export const mengeAusZelle = (zelle: unknown): number => {
  const roh = String(zelle ?? '').trim()
  if (!roh) return 1
  // Nur Ziffern, Komma, Punkt und Vorzeichen behalten ("3 Stk" -> "3").
  const ziffern = roh.replace(/[^0-9,.-]/g, '')
  if (!ziffern) return 1

  // Der LETZTE Trenner entscheidet: in `1.234,56` wie in `1,234.56` steht der
  // Dezimaltrenner hinten.
  const letzterTrenner = Math.max(ziffern.lastIndexOf(','), ziffern.lastIndexOf('.'))
  let normalisiert: string
  if (letzterTrenner < 0) {
    normalisiert = ziffern
  } else {
    const nachkomma = ziffern.length - letzterTrenner - 1
    if (nachkomma === 3) {
      // Tausendergruppe — alle Trenner raus.
      normalisiert = ziffern.replace(/[,.]/g, '')
    } else {
      // Dezimaltrenner — der letzte wird zum Punkt, die davor fliegen raus.
      normalisiert =
        ziffern.slice(0, letzterTrenner).replace(/[,.]/g, '') +
        '.' +
        ziffern.slice(letzterTrenner + 1)
    }
  }

  const n = Number(normalisiert)
  if (!Number.isFinite(n)) return 1
  return Math.max(0, Math.round(n))
}

/**
 * Eine exportierte Reservierung in `ErpLine[]` übersetzen.
 *
 * `table[0]` ist die Kopfzeile. Eine Datei ohne erkennbare Namensspalte
 * liefert ein leeres Ergebnis MIT der Liste der nicht zugeordneten Spalten —
 * damit der Dialog sagen kann, was fehlt, statt „0 Positionen" zu melden.
 */
export const erpLinesAusCsv = (table: ErpCsvTabelle): ErpCsvErgebnis => {
  const leer: ErpCsvErgebnis = { lines: [], mapping: {}, unmapped: [], uebersprungen: [] }
  if (!table || table.length === 0) return leer

  const kopf = (table[0] ?? []).map((c) => normHeader(String(c ?? '')))
  const mapping: Partial<Record<ErpCsvFeld, number>> = {}
  const belegt = new Set<number>()

  // Reihenfolge: die erste passende Spalte gewinnt. Eine zweite Spalte auf
  // dasselbe Feld wird nicht stillschweigend übernommen -- sie landet unter
  // `unmapped` und ist damit sichtbar.
  for (const feld of Object.keys(ERP_CSV_ALIASES) as ErpCsvFeld[]) {
    const aliase = ERP_CSV_ALIASES[feld]
    const index = kopf.findIndex((h, i) => !belegt.has(i) && h !== '' && aliase.includes(h))
    if (index >= 0) {
      mapping[feld] = index
      belegt.add(index)
    }
  }

  const unmapped = kopf
    .map((h, i) => ({ h, i }))
    .filter(({ h, i }) => h !== '' && !belegt.has(i))
    .map(({ h }) => h)

  if (mapping.name === undefined) {
    return { ...leer, mapping, unmapped: kopf.filter((h) => h !== '') }
  }

  const nameIdx = mapping.name
  const lines: ErpLine[] = []
  const uebersprungen: ErpCsvUebersprungen[] = []

  for (let r = 1; r < table.length; r++) {
    const zeile = table[r] ?? []
    // Eine komplett leere Zeile ist Formatierung, kein Verlust -- Exporte
    // hängen gern eine an. Sie wird NICHT gemeldet, sonst steht unter jedem
    // Abgleich ein Befund, der nichts bedeutet.
    if (zeile.every((c) => String(c ?? '').trim() === '')) continue

    const name = String(zeile[nameIdx] ?? '').trim()
    if (!name) {
      uebersprungen.push({
        zeile: r + 1,
        reason: satz('erpCsv.skipped.noName', 'No name in the name column — cannot be matched'),
      })
      continue
    }

    // Leer heisst „eine Position" (siehe `mengeAusZelle`). Steht dagegen
    // etwas da, das keine Zahl ist, waere jede Menge geraten.
    const mengenZelle = mapping.qty !== undefined ? String(zeile[mapping.qty] ?? '').trim() : ''
    if (mengenZelle && !/\d/.test(mengenZelle)) {
      uebersprungen.push({
        zeile: r + 1,
        reason: satz('erpCsv.skipped.badQty', 'Quantity is not a number — cannot be compared'),
      })
      continue
    }

    const kommentar = mapping.comment !== undefined && istHaken(zeile[mapping.comment])
    const equipmentId =
      mapping.equipmentId !== undefined
        ? String(zeile[mapping.equipmentId] ?? '').trim()
        : ''

    lines.push({
      // Ohne Id-Spalte bleibt das Feld leer. `erpReconcile` ordnet dann über
      // den Namen zu und weist das als Vorschlag aus -- es RAET nicht und
      // behauptet keine Id, die in der Datei nicht steht.
      equipmentId,
      name,
      qty: mapping.qty !== undefined ? mengeAusZelle(zeile[mapping.qty]) : 1,
      kind: kommentar ? 'comment' : 'device',
      isSetChild:
        mapping.setChild !== undefined && istVerweisGesetzt(zeile[mapping.setChild]),
      isOption: mapping.option !== undefined && istHaken(zeile[mapping.option]),
    })
  }

  return { lines, mapping, unmapped, uebersprungen }
}
