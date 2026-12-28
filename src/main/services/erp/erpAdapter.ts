// ───────────────────────────────────────────────────────────────────────────
// Mietsoftware ausser Rentman: die gemeinsame Form.
//
// ─── WARUM ES DAS GIBT ─────────────────────────────────────────────────────
//
// Der Abgleich „was steht in meinem Plan, das die Reservierung nicht hat"
// hing an Rentman. Current RMS (heute OnRent Events), HireHop, easyjob und
// Flex machen dasselbe; wer eines davon benutzt, hatte eine Funktion, die ihn
// nicht betraf. Der CSV-Weg (`lager/lib/erpCsv.ts`) hat das ueberbrueckt,
// aber eine Datei von Hand zu exportieren ist kein Anschluss: sie ist in dem
// Moment alt, in dem sie entsteht.
//
// ─── WAS HIER NICHT STEHT ──────────────────────────────────────────────────
//
// Keine zweite Abgleich-Logik je Anbieter. Die Regeln, welche Zeile nicht
// zaehlt (Kommentar, Inhalt einer Kombination, Menge 0, Option), gehoeren
// zur Sache und nicht zum Anbieter -- sie stehen weiter nur in
// `renderer/lager/lib/erpReconcile.ts`. Jeder Adapter hier macht genau eine
// Sache: aus der Antwort SEINES Systems `ErpApiLine[]` machen.
//
// ─── DIE LEHRE AUS RENTMAN (PR #1572) ──────────────────────────────────────
//
// Fuenf von acht Rentman-Schreibpfaden gab es nicht. Zwoelf Patch-Versionen
// lang wurde an Token-Rechten gesucht, weil ein 403 auf einen nicht
// existierenden Pfad wie ein Rechteproblem aussieht. Daraus folgt die Regel
// fuer JEDEN Adapter in diesem Ordner:
//
//   Ein Pfad wird nur aufgerufen, wenn er belegt ist -- aus der Doku des
//   Anbieters oder aus Code, der nachweislich gegen die echte API laeuft.
//   Wo nichts belegt ist, wird nichts geraten.
//
// Wie gut jeder Anbieter belegt ist, steht im Kopf seiner Datei. Das ist
// kein Schmuck, sondern die Begruendung dafuer, welche Aufrufe drinstehen.
// `tests/erpApi.test.ts` haelt die Pfade gegen die Belege.
//
// ─── GEHEIMNISSE ───────────────────────────────────────────────────────────
//
// Alle Zugangsdaten liegen im Schluesselbund und bleiben im Main-Prozess.
// Der Renderer erfaehrt nur, OB eines hinterlegt ist -- dieselbe Regel, die
// nach der Sicherheitsmeldung vom 22.12.2026 fuer Rentman gilt und die
// `tests/zugangsdatenAusgaenge.test.ts` fuer jeden IPC-Kanal haelt.
// ───────────────────────────────────────────────────────────────────────────

/** Die Anbieter, die ueber ihre API angeschlossen sind. */
export type ErpVendor = 'hirehop' | 'currentrms' | 'easyjob' | 'flex'

/** Ein Feld, das der Anbieter zum Verbinden braucht. Beschriftung und Hinweis
 *  stehen im Renderer (`lib/erpTexte.ts`) -- dort liegt die Uebersetzung. */
export interface ErpVendorFeld {
  readonly key: string
  /** Ein Geheimnis wandert in den Schluesselbund und kommt nie zurueck. */
  readonly geheim: boolean
}

/**
 * Eine Position aus einer Reservierung, anbieterfrei.
 *
 * FELDGLEICH MIT `ErpLine` aus `renderer/lager/lib/erpReconcile.ts`. Die
 * beiden koennen nicht dieselbe Datei teilen -- `tsconfig.main.json` sieht
 * `src/renderer` nicht, und das soll auch so bleiben. Damit die Form nicht
 * auseinanderlaeuft, prueft `tests/erpApi.test.ts` die
 * Feldlisten beider Seiten.
 */
export interface ErpApiLine {
  /** Die Geraete-Id des Anbieters, nicht die Zeilen-Id. Leer, wenn die
   *  Zeile auf keinen Katalogartikel zeigt (freier Text). */
  equipmentId: string
  name: string
  qty: number
  kind: 'device' | 'virtual' | 'physical' | 'comment'
  isSetChild: boolean
  isOption?: boolean
}

/** Ein Auftrag, so weit er fuer die Auswahl gebraucht wird. */
export interface ErpApiProjekt {
  id: string
  name: string
  /** Auftragsnummer, wenn der Anbieter eine getrennt von der Id fuehrt. */
  nummer?: string
  /** ISO-Datum des Auszugs, wenn bekannt -- sortiert die Auswahl. */
  start?: string
  status?: string
}

/** Die Auswahlliste -- mit der Auskunft, ob sie vollstaendig ist. Eine still
 *  abgeschnittene Liste sieht aus wie „den Auftrag gibt es nicht". */
export interface ErpApiProjektListe {
  projekte: readonly ErpApiProjekt[]
  /** Es gibt mehr, als geholt wurde: Suche eingrenzen. */
  abgeschnitten: boolean
  /** Der abgefragte Zeitraum (JJJJ-MM-TT), wenn der Anbieter einen verlangt. */
  zeitraum?: { von: string; bis: string }
}

/** Was der Verbindungstest zurueckgibt. Nie ein Geheimnis. */
export interface ErpApiTest {
  ok: boolean
  /** Ein Satz fuer den Nutzer. */
  meldung: string
  /** Pfade, die der Adapter braucht, die dieser Server aber nicht kennt.
   *  Leer heisst: alles, was aufgerufen wird, gibt es auch. */
  fehlendePfade?: readonly string[]
}

export interface ErpAdapter {
  readonly vendor: ErpVendor
  /** Anzeigename, wie der Anbieter sich selbst schreibt. */
  readonly name: string
  readonly felder: readonly ErpVendorFeld[]
  /** `true`: ohne Suchbegriff liefert der Anbieter keine Auftragsliste. */
  readonly sucheNoetig: boolean
  /**
   * Wohin das Geheimnis geschickt wird, aus den offenen Feldern berechnet.
   * Wirft, wenn die Adresse nicht zulaessig ist. Beim Speichern merkt sich
   * main dieses Ziel; ein anderes bekommt das Geheimnis nicht (`erpIpc.ts`).
   */
  ziel(cfg: ErpConfig): string
  test(cfg: ErpConfig): Promise<ErpApiTest>
  projekte(cfg: ErpConfig, suche: string): Promise<ErpApiProjektListe>
  zeilen(cfg: ErpConfig, projektId: string): Promise<readonly ErpApiLine[]>
}

/** Die zusammengesetzte Konfiguration: offene Felder plus Geheimnisse,
 *  beides nur innerhalb des Main-Prozesses. */
export type ErpConfig = Readonly<Record<string, string>>

/**
 * Eine Zahl aus einer API-Antwort, sonst `null`.
 *
 * STRENGER ALS `mengeAusZelle` in `erpCsv.ts`, und mit Absicht: dort steht,
 * was ein Mensch in eine Tabelle getippt hat, hier, was ein Server
 * serialisiert hat. Der schreibt einen Punkt. `"1,000"` als 1 zu lesen waere
 * geraten -- also ist es keine Zahl.
 */
export const zahl = (wert: unknown): number | null => {
  if (typeof wert === 'number') return Number.isFinite(wert) ? wert : null
  if (typeof wert === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(wert)) return Number(wert)
  return null
}

/**
 * Die Menge einer Position. Wirft, wenn keine dasteht.
 *
 * Weder 0 noch 1 ist eine brauchbare Annahme: 0 heisst „storniert" und nimmt
 * die Zeile aus dem Abgleich, 1 meldet eine Reservierung, die niemand so
 * gebucht hat. Fehlt das Feld, hat sich die Antwort geaendert -- und das soll
 * man sehen, statt mit falschen Zahlen zu disponieren.
 */
export const menge = (wert: unknown, anbieter: string, name: string): number => {
  const n = zahl(wert)
  if (n === null) throw new Error(`${anbieter}: „${name}“ kommt ohne lesbare Menge. Der Abgleich wäre geraten.`)
  return n
}

/** Ein Kalendertag in Ortszeit (JJJJ-MM-TT), `versatz` Tage von heute. */
export const tag = (versatz: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + versatz)
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
}

/**
 * Der Zeitraum, aus dem Auftraege angeboten werden, wo der Anbieter danach
 * filtern kann. Geplant wird nach vorn; der Monat zurueck deckt laufende und
 * gerade beendete Auftraege ab. Die Oberflaeche nennt ihn unter der Liste.
 */
export const auftragsZeitraum = (): { von: string; bis: string } => ({ von: tag(-30), bis: tag(365) })

/** Enthaelt Name oder Nummer den Suchbegriff? Fuer Anbieter, deren eigene
 *  Suche nicht belegt ist. */
export const passtZurSuche = (p: ErpApiProjekt, suche: string): boolean => {
  const s = suche.trim().toLowerCase()
  return !s || `${p.nummer ?? ''} ${p.name}`.toLowerCase().includes(s)
}

/** Eine Id als String, egal ob der Anbieter Zahl oder Text schickt. */
export const idText = (wert: unknown): string => {
  if (typeof wert === 'number' && Number.isFinite(wert)) return String(wert)
  if (typeof wert === 'string') return wert.trim()
  return ''
}

/** Ein Textfeld, auf eine Zeile gebracht. */
export const text = (wert: unknown): string =>
  typeof wert === 'string' ? wert.replace(/\s+/g, ' ').trim() : ''
