/**
 * Festinstallation — Listen für Elektro-/AV-Installateure.
 *
 * Installateure arbeiten nicht am Canvas, sondern aus editierbaren Listen
 * (Excel/CSV). Diese reinen Funktionen leiten aus dem Plan die branchen-
 * üblichen Dokumente ab:
 *   - Pull-Liste / Pull-Schedule (die Feld-To-do-Liste pro Kabel)
 *   - Termination-Liste (welcher Leiter/Stecker je Ende)
 *   - Kabel-Schedule (Design-Register aller Kabel)
 *   - Kabel-BOM mit Reserve-Aufschlag
 *
 * Spaltennamen orientieren sich an TIA-568-Pull-Schedule / Cable-Schedule.
 * Alles ist seiteneffektfrei und damit headless testbar.
 */
import { kabelEnden } from './kabelEnden'
import { ortVonGeraet } from './kabelOrt'
import type { CablePlannerProject } from '../types/project'
import type { Cable } from '../types/cable'
import type { EquipmentItem, Port } from '../types/equipment'
import { INSTALL_STATUS_LABEL } from '../types/lifecycle'
import { aderKurz } from '../types/conductor'
import { cableLabelId } from './docIds'
import { rowSplit, shortfallLabel, splitLabel } from './cableSplit'
import type { SplitResult, StockShortfall } from './cableSplit'
import { portDisplayLabel } from './portLabel'
import type { CsvCell, CsvTable } from './csv'
import { csvFromTable, type DocumentStamp } from './documentStamp'
import { kanonisch } from './kanonisch'
import { kabelwegVon, laengenHerkunft } from './kabelweg'

/**
 * ADR-001 Inkrement 2 — hier stand die Aufloesung ein zweites Mal von Hand.
 *
 * Sie war nicht falsch: `contentLabel?.trim() || name` ist wortgleich, was
 * `portDisplayLabel` tut. Der Unterschied lag allein im letzten Ausweg — sie
 * fiel auf die rohe `portId` zurueck. Das bleibt so und ist Absicht: eine
 * leere Zelle sagt einem Installateur weniger als eine Id, und der Docstring
 * von `portDisplayLabel` haelt ausdruecklich fest, dass der Caller diesen
 * Ausweg entscheidet. Die Ausgabe aendert sich durch die Umstellung also
 * NICHT — geprueft in tests/portLabelAdoption.test.ts.
 *
 * Der Gewinn ist trotzdem echt: die Kette steht nur noch an einer Stelle, und
 * ein spaeteres Feld (etwa ein Rollen-Name aus der Identitaets-Spine) erreicht
 * diese Liste jetzt mit.
 */
const portName = (eq: EquipmentItem | undefined, portId: string): string => {
  if (!eq) return ''
  const p =
    eq.outputs.find((x) => x.id === portId) ??
    eq.inputs.find((x) => x.id === portId)
  if (!p) return portId
  return portDisplayLabel(p) || portId
}

const portObj = (eq: EquipmentItem | undefined, portId: string): Port | undefined =>
  eq?.outputs.find((x) => x.id === portId) ?? eq?.inputs.find((x) => x.id === portId)

const statusLabel = (c: Cable): string =>
  c.installStatus ? kanonisch(`lifecycle.status.${c.installStatus}`, INSTALL_STATUS_LABEL[c.installStatus]) : ''

const testLabel = (c: Cable): string => {
  if (!c.testResult) return ''
  const r = c.testResult.result === 'pass' ? 'PASS' : 'FAIL'
  const m =
    typeof c.testResult.marginDb === 'number' ? ` (${c.testResult.marginDb} dB)` : ''
  return `${r}${m}`
}

/** #1458 — Herkunft der Kabellaenge als Listenwort. */
const laengenQuelle = (c: Cable, wege: CablePlannerProject['kabelwege']): string => {
  if (c.wireless) return ''
  const h = laengenHerkunft(c, wege)
  if (h === 'weg') return `Kabelweg ${kabelwegVon(c, wege)?.name ?? ''}`.trim()
  return h === 'fuehrung' ? 'Eigene Stuetzpunkte' : 'Schaltbild (Untergrenze)'
}

/** Index Equipment-ID → Item für schnelle Endpunkt-Auflösung. */
const indexEquipment = (project: CablePlannerProject) =>
  new Map(project.equipment.map((e) => [e.id, e]))

// --- Pull-Liste -----------------------------------------------------------

export interface PullListRow {
  labelId: string
  cableNumber: string
  name: string
  /** #912 — Etage und Raum je Ende, aus der Lage im Rahmen abgeleitet. */
  fromFloor: string
  fromRoom: string
  fromDevice: string
  fromPort: string
  toFloor: string
  toRoom: string
  toDevice: string
  toPort: string
  type: string
  lengthM: number
  /** #1458 — woher die Laenge stammt (Kabelweg, eigene Fuehrung, Schaltbild). */
  lengthSource: string
  /**
   * B-45 — welche Leiter diese Leitung fuehrt, mit Farbe: „L1 (braun)".
   *
   * Auf der ZIEHLISTE und nicht bloss im Plan, weil die Farbe genau dort
   * gebraucht wird: sie ist die einzige Angabe, an der auf der Baustelle
   * haengt, welcher Leiter wohin gehoert. Ein vertauschter Aussenleiter dreht
   * ein Drehfeld; ein als N gezogener Aussenleiter ist eine Gefahr.
   */
  adern: string
  /**
   * #885 — welche Faser der Buchse dieses Kabel belegt, je Ende.
   *
   * Sie steht neben `adern` und aus demselben Grund: auf der Ziehliste
   * haengt an dieser Angabe, welches Ende an welchen Schwanz des Breakouts
   * kommt. Vertauscht man sie, liegt das Kabel richtig und fuehrt kein
   * Licht. Leer, wo keine Buchse aufgeteilt ist.
   */
  fasern: string
  /** Zu welchem Anschluss die Leitung gehoert — leer, wenn zu keinem. */
  anschluss: string
  layer: string
  pathway: string
  jacket: string
  terminationFrom: string
  terminationTo: string
  status: string
  test: string
  notes: string
}

/**
 * Die Faser-Spalte einer Ziehlisten-Zeile: „2 TX \u2192 2 RX" (#885).
 *
 * Die Rolle steht nur dort, wo sie angegeben ist. Ein angenommenes TX waere
 * auf einer Ziehliste genau die Sorte Zahl, die wie eine Messung aussieht.
 */
const faserSpalte = (
  von: EquipmentItem | undefined,
  vonPortId: string,
  faserVon: number | undefined,
  nach: EquipmentItem | undefined,
  nachPortId: string,
  faserNach: number | undefined,
): string => {
  if (faserVon === undefined && faserNach === undefined) return ''
  const seite = (e: EquipmentItem | undefined, portId: string, pos: number | undefined): string => {
    if (pos === undefined) return '?'
    const rolle = portObj(e, portId)?.fasern?.find((f) => f.position === pos)?.rolle
    return rolle && rolle !== 'unbestimmt' ? `${pos} ${rolle.toUpperCase()}` : String(pos)
  }
  return `${seite(von, vonPortId, faserVon)} \u2192 ${seite(nach, nachPortId, faserNach)}`
}

export const buildPullListRows = (project: CablePlannerProject): PullListRow[] => {
  const byId = indexEquipment(project)
  // B-45 — Anschluss und Norm einmal aufschlagen. Die Farbe einer Ader kommt
  // aus der Norm DES ANSCHLUSSS, nicht aus einer zweiten Tabelle hier: zwei
  // Auskuenfte ueber dieselbe Farbe waeren `zwei-rechnungen`, und die eine
  // stuende auf der Ziehliste und die andere im Plan.
  const anschlussById = new Map((project.anschlussListe ?? []).map((b) => [b.id, b]))
  const normById = new Map((project.farbnormen ?? []).map((n) => [n.id, n]))
  const anschlussName = (id: string | undefined): string =>
    (id && anschlussById.get(id)?.name) || ''
  const normFuer = (id: string | undefined) => {
    const b = id ? anschlussById.get(id) : undefined
    return b?.farbnormId ? normById.get(b.farbnormId) : undefined
  }
  const locations = project.locations ?? []
  const floors = project.floors ?? []
  return project.cables.map((c) => {
    const from = byId.get(c.fromEquipmentId)
    const to = byId.get(c.toEquipmentId)
    const vonOrt = ortVonGeraet(from, locations, floors)
    const nachOrt = ortVonGeraet(to, locations, floors)
    return {
      labelId: cableLabelId(c),
      cableNumber: c.cableNumber ?? '',
      name: c.name ?? '',
      fromFloor: vonOrt.etage ?? '',
      fromRoom: vonOrt.raum ?? '',
      fromDevice: from?.name ?? '—',
      fromPort: portName(from, c.fromPortId),
      toFloor: nachOrt.etage ?? '',
      toRoom: nachOrt.raum ?? '',
      toDevice: to?.name ?? '—',
      toPort: portName(to, c.toPortId),
      type: c.type,
      lengthM: c.length ?? 0,
      lengthSource: laengenQuelle(c, project.kabelwege),
      adern: (c.adern ?? [])
        .map((a) => aderKurz(a, normFuer(c.anschlussId)))
        .join(' · '),
      fasern: faserSpalte(from, c.fromPortId, c.faserVon, to, c.toPortId, c.faserNach),
      anschluss: anschlussName(c.anschlussId),
      layer: c.layer ?? '',
      pathway: c.pathway ?? '',
      jacket: c.jacketRating ?? '',
      terminationFrom: c.terminationFrom ?? '',
      terminationTo: c.terminationTo ?? '',
      status: statusLabel(c),
      test: testLabel(c),
      notes: c.notes ?? '',
    }
  })
}

export const pullListTable = (project: CablePlannerProject): CsvTable => {
  const rows = buildPullListRows(project)
  const headers = [
    'Label-ID',
    'Kabel-Nr.',
    'Name',
    'Von Etage',
    'Von Raum',
    'Von Gerät',
    'Von Port',
    'Nach Etage',
    'Nach Raum',
    'Nach Gerät',
    'Nach Port',
    'Typ',
    'Länge (m)',
    'Längenquelle',
    'Adern',
    'Faser',
    'Bündel',
    'Ebene',
    'Trasse/Pfad',
    'Mantel/Brandklasse',
    'Term. A',
    'Term. B',
    'Status',
    'Test',
    'Notizen',
  ]
  const body: CsvCell[][] = rows.map((r) => [
    r.labelId,
    r.cableNumber,
    r.name,
    r.fromFloor,
    r.fromRoom,
    r.fromDevice,
    r.fromPort,
    r.toFloor,
    r.toRoom,
    r.toDevice,
    r.toPort,
    r.type,
    r.lengthM,
    r.lengthSource,
    r.adern,
    r.fasern,
    r.anschluss,
    r.layer,
    r.pathway,
    r.jacket,
    r.terminationFrom,
    r.terminationTo,
    r.status,
    r.test,
    r.notes,
  ])
  return { headers, rows: body }
}

export const pullListCsv = (project: CablePlannerProject, stamp?: DocumentStamp): string =>
  csvFromTable(pullListTable(project), stamp, 'pull-liste')

// --- Termination-Liste ----------------------------------------------------

export interface TerminationRow {
  labelId: string
  end: 'A' | 'B'
  device: string
  port: string
  connector: string
  gender: string
  termination: string
}

export const buildTerminationRows = (
  project: CablePlannerProject,
): TerminationRow[] => {
  const byId = indexEquipment(project)
  const rows: TerminationRow[] = []
  const gender = (p?: Port) => (p?.gender === 'male' ? 'm' : p?.gender === 'female' ? 'w' : '')
  for (const c of project.cables) {
    const from = byId.get(c.fromEquipmentId)
    const to = byId.get(c.toEquipmentId)
    const fromPort = portObj(from, c.fromPortId)
    const toPort = portObj(to, c.toPortId)
    rows.push({
      labelId: cableLabelId(c),
      end: 'A',
      device: from?.name ?? '—',
      port: portName(from, c.fromPortId),
      connector: fromPort?.connectorType ?? c.type,
      gender: gender(fromPort),
      termination: c.terminationFrom ?? '',
    })
    rows.push({
      labelId: cableLabelId(c),
      end: 'B',
      device: to?.name ?? '—',
      port: portName(to, c.toPortId),
      connector: toPort?.connectorType ?? c.type,
      gender: gender(toPort),
      termination: c.terminationTo ?? '',
    })
  }
  return rows
}

export const terminationListTable = (project: CablePlannerProject): CsvTable => {
  const rows = buildTerminationRows(project)
  const headers = ['Label-ID', 'Ende', 'Gerät', 'Port', 'Steckverbinder', 'Geschlecht', 'Terminierung']
  const body: CsvCell[][] = rows.map((r) => [
    r.labelId,
    r.end,
    r.device,
    r.port,
    r.connector,
    r.gender,
    r.termination,
  ])
  return { headers, rows: body }
}

export const terminationListCsv = (
  project: CablePlannerProject,
  stamp?: DocumentStamp,
): string => csvFromTable(terminationListTable(project), stamp, 'termination-liste')

// --- Kabel-Schedule (Design-Register) -------------------------------------

export const cableScheduleTable = (project: CablePlannerProject): CsvTable => {
  const byId = indexEquipment(project)
  const headers = [
    'Label-ID',
    'Kabel-Nr.',
    'Name',
    'Typ',
    'Standard',
    'Länge (m)',
    'Längenquelle',
    'Von Etage',
    'Von Raum',
    'Von Gerät',
    'Von Port',
    'Nach Etage',
    'Nach Raum',
    'Nach Gerät',
    'Nach Port',
    'Ebene',
    'Tie-Line',
    'Status',
  ]
  const locations = project.locations ?? []
  const floors = project.floors ?? []
  const body: CsvCell[][] = project.cables.map((c) => {
    const from = byId.get(c.fromEquipmentId)
    const to = byId.get(c.toEquipmentId)
    const vonOrt = ortVonGeraet(from, locations, floors)
    const nachOrt = ortVonGeraet(to, locations, floors)
    return [
      cableLabelId(c),
      c.cableNumber ?? '',
      c.name ?? '',
      c.type,
      c.standard ?? '',
      c.length ?? 0,
      laengenQuelle(c, project.kabelwege),
      vonOrt.etage ?? '',
      vonOrt.raum ?? '',
      from?.name ?? '—',
      portName(from, c.fromPortId),
      nachOrt.etage ?? '',
      nachOrt.raum ?? '',
      to?.name ?? '—',
      portName(to, c.toPortId),
      c.layer ?? '',
      c.isTieLine ? 'ja' : '',
      statusLabel(c),
    ]
  })
  return { headers, rows: body }
}

export const cableScheduleCsv = (
  project: CablePlannerProject,
  stamp?: DocumentStamp,
): string => csvFromTable(cableScheduleTable(project), stamp, 'kabel-schedule')

// --- Kabel-BOM mit Reserve ------------------------------------------------

export interface CableBomRow {
  type: string
  /** #1222 — Stecker je Ende („RJ45 ↔ M8"), wenn eingetragen. */
  ends?: string
  lengthM: number
  qty: number
  qtyWithReserve: number
  totalLengthM: number
  tieLine: boolean
  /**
   * #875 — die Stückelung EINES Laufs dieser Zeile in Lagerlängen.
   *
   * Fehlt sie, hat das Projekt für diesen Kabeltyp keine Lagerlängen
   * hinterlegt. Das ist ausdrücklich nicht „passt genau": niemand hat gesagt,
   * welche Trommeln es gibt, und eine Stückelung zu erfinden hiesse, eine
   * Packliste gegen ein Lager zu rechnen, das niemand genannt hat.
   */
  split?: SplitResult
  /**
   * Was der Bestand für die GESAMTE Menge dieser Zeile nicht hergibt.
   *
   * Gerechnet wird gegen `qty` Läufe und nicht gegen einen: wer fünfmal
   * denselben Lauf zieht, braucht fünfmal die Stücke. Leer heisst „reicht"
   * oder „nicht gezählt" — den Unterschied macht `count` am Bestandseintrag,
   * und ohne Zählung gibt es keine Warnung.
   */
  shortfall?: StockShortfall[]
}

/**
 * Aggregiert Kabel nach (Typ, Länge) und schlägt einen Reserve-Prozentsatz
 * auf (typisch ~10 %). Multicore-Adern mit gleichem `multicoreName` werden zu
 * einem physischen Strang gezählt. Tie-Lines (Festverbindungen) werden
 * separat ausgewiesen.
 */
export const buildCableBomRows = (
  project: CablePlannerProject,
  reservePercent = 10,
): CableBomRow[] => {
  const factor = 1 + Math.max(0, reservePercent) / 100
  const buckets = new Map<string, CableBomRow>()
  const countedBundles = new Set<string>()
  for (const c of project.cables) {
    if (c.wireless) continue
    // Multicore: pro Bündel nur einmal zählen.
    if (c.multicoreName) {
      const bundleKey = `${c.multicoreName}`
      if (countedBundles.has(bundleKey)) continue
      countedBundles.add(bundleKey)
    }
    const len = c.length ?? 0
    const ends = kabelEnden(c)
    const key = `${c.type}|${ends ?? ''}|${len}|${c.isTieLine ? 'tie' : 'show'}`
    const existing = buckets.get(key)
    if (existing) {
      existing.qty += 1
      existing.qtyWithReserve = Math.ceil(existing.qty * factor)
      existing.totalLengthM = +(existing.qty * len).toFixed(2)
    } else {
      buckets.set(key, {
        type: c.type,
        ...(ends ? { ends } : {}),
        lengthM: len,
        qty: 1,
        qtyWithReserve: Math.ceil(1 * factor),
        totalLengthM: len,
        tieLine: !!c.isTieLine,
      })
    }
  }
  // #875 — die Stückelung je Zeile. Sie wird NACH dem Aggregieren gerechnet
  // und nicht je Kabel: zehn gleich lange Läufe werden zehnmal gleich
  // gestückelt, und zehnmal dieselbe Rechnung zu führen wäre nur langsamer.
  //
  // Der Fehlbestand dagegen zählt die ganze Zeile: wer fünfmal denselben Lauf
  // zieht, braucht fünfmal die Stücke. Eine Warnung, die nur einen Lauf
  // prüft, meldete Entwarnung für ein Lager, das beim zweiten leer ist.
  const bestand = project.cableStock ?? []
  for (const row of buckets.values()) {
    const { split, shortfall } = rowSplit(bestand, row.type, row.lengthM, row.qty)
    if (split) row.split = split
    if (shortfall) row.shortfall = shortfall
  }

  return Array.from(buckets.values()).sort(
    (a, b) => a.type.localeCompare(b.type) || (a.ends ?? '').localeCompare(b.ends ?? '') || a.lengthM - b.lengthM,
  )
}

export const cableBomTable = (
  project: CablePlannerProject,
  reservePercent = 10,
): CsvTable => {
  const rows = buildCableBomRows(project, reservePercent)
  // Die drei Stückelungs-Spalten erscheinen nur, wenn das Projekt überhaupt
  // Lagerlängen führt. Drei leere Spalten in jedem Blatt wären eine Frage an
  // den Leser, auf die das Werkzeug die Antwort hat: es gibt keine.
  const mitStueckelung = rows.some((r) => r.split)
  const headers = [
    'Typ',
    'Länge (m)',
    'Menge',
    `Menge inkl. ${reservePercent}% Reserve`,
    'Gesamtlänge (m)',
    'Festverbindung',
    ...(mitStueckelung ? ['Stückelung', 'Kupplungen', 'Fehlbestand'] : []),
  ]
  const body: CsvCell[][] = rows.map((r) => [
    r.ends ? `${r.type} (${r.ends})` : r.type,
    r.lengthM,
    r.qty,
    r.qtyWithReserve,
    r.totalLengthM,
    r.tieLine ? 'ja' : '',
    ...(mitStueckelung
      ? [
          r.split ? splitLabel(r.split) : '',
          r.split ? r.split.couplers * r.qty : '',
          r.shortfall && r.shortfall.length > 0 ? shortfallLabel(r.shortfall) : '',
        ]
      : []),
  ])
  return { headers, rows: body }
}

export const cableBomCsv = (
  project: CablePlannerProject,
  reservePercent = 10,
  stamp?: DocumentStamp,
): string => csvFromTable(cableBomTable(project, reservePercent), stamp, 'kabel-bom')
