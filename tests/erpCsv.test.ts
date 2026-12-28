import { describe, expect, it } from 'vitest'
import { erpLinesAusCsv, mengeAusZelle } from '../src/renderer/lager/lib/erpCsv'
import { reconcileErp } from '../src/renderer/lager/lib/erpReconcile'
import type { DemandLine } from '../src/renderer/lager/lib/inventoryCoverage'
import type { EquipmentItem } from '../src/renderer/types/equipment'

// ───────────────────────────────────────────────────────────────────────────
// Die Reservierung aus einem CSV-Export — der Abgleich für alle, die kein
// Rentman benutzen (Current RMS, HireHop, Flex, easyjob, Excel).
//
// Geprüft wird das, was bei einer falschen Übersetzung ECHTES GELD kostet:
// eine Position, die aus dem Abgleich verschwindet, meldet sich als „nur im
// Plan" und schickt jemanden Material suchen, das längst reserviert ist.
// ───────────────────────────────────────────────────────────────────────────

const tabelle = (zeilen: string[][]) => zeilen

describe('mengeAusZelle', () => {
  it('liest, was Tabellen tatsächlich schreiben', () => {
    expect(mengeAusZelle('3')).toBe(3)
    expect(mengeAusZelle(' 12 ')).toBe(12)
    // „3 Stk" — die Einheit steht in derselben Zelle.
    expect(mengeAusZelle('3 Stk')).toBe(3)
    // Deutscher Dezimaltrenner.
    expect(mengeAusZelle('1,5')).toBe(2)
    expect(mengeAusZelle('2,4')).toBe(2)
  })

  it('löst das zweideutige Komma an der Ziffernzahl auf', () => {
    // Drei Ziffern hinter dem Trenner = Tausendergruppe. Zwei oder eine =
    // Dezimalteil. Beide Welten lesen damit richtig, ohne dass der Nutzer
    // vorher sagen muss, aus welchem System die Datei kommt.
    expect(mengeAusZelle('1,000')).toBe(1000)
    expect(mengeAusZelle('12,500')).toBe(12500)
    expect(mengeAusZelle('1.000')).toBe(1000)
    expect(mengeAusZelle('1,5')).toBe(2)
    expect(mengeAusZelle('2,25')).toBe(2)
    // Gemischt: der LETZTE Trenner ist der Dezimaltrenner.
    expect(mengeAusZelle('1.234,56')).toBe(1235)
    expect(mengeAusZelle('1,234.56')).toBe(1235)
  })

  it('eine leere Zelle ist eine Position, keine null', () => {
    // Eine Zeile OHNE Menge ist eine Position. Sie auf 0 zu setzen hiesse,
    // sie als gestrichen zu behandeln -- `erpReconcile` wirft Menge 0 raus,
    // und die Position waere still aus dem Abgleich verschwunden.
    expect(mengeAusZelle('')).toBe(1)
    expect(mengeAusZelle(null)).toBe(1)
    expect(mengeAusZelle('keine Zahl')).toBe(1)
  })

  it('eine ausgeschriebene 0 bleibt 0', () => {
    // Die gestrichene Zeile. `erpReconcile` sortiert sie MIT BEGRUENDUNG aus.
    expect(mengeAusZelle('0')).toBe(0)
  })
})

describe('erpLinesAusCsv', () => {
  it('ordnet deutsche und englische Kopfzeilen demselben Feld zu', () => {
    const de = erpLinesAusCsv(
      tabelle([
        ['Bezeichnung', 'Menge', 'Artikelnummer'],
        ['Sony HDC-3500', '4', '1021'],
      ]),
    )
    const en = erpLinesAusCsv(
      tabelle([
        ['Product Name', 'Quantity', 'Product ID'],
        ['Sony HDC-3500', '4', '1021'],
      ]),
    )
    expect(de.lines).toEqual(en.lines)
    expect(de.lines[0]).toMatchObject({
      name: 'Sony HDC-3500',
      qty: 4,
      equipmentId: '1021',
      kind: 'device',
      isSetChild: false,
      isOption: false,
    })
  })

  it('ohne Id-Spalte bleibt die Id leer statt erfunden', () => {
    const r = erpLinesAusCsv(tabelle([['Name', 'Menge'], ['Kamera', '2']]))
    expect(r.lines[0].equipmentId).toBe('')
    expect(r.mapping.equipmentId).toBeUndefined()
  })

  it('eine Flag-Spalte voller „nein" markiert nichts', () => {
    // Der Fehler, gegen den `istHaken` steht: „Feld nicht leer" hiesse, eine
    // Spalte `Option` mit lauter `nein` als lauter Optionen zu lesen -- und
    // `erpReconcile` wirft Optionen aus dem Abgleich. Die halbe Reservierung
    // waere weg.
    const r = erpLinesAusCsv(
      tabelle([
        ['Name', 'Menge', 'Option'],
        ['Kamera', '2', 'nein'],
        ['Stativ', '2', '0'],
        ['Ersatzkamera', '1', 'ja'],
      ]),
    )
    expect(r.lines.map((l) => l.isOption)).toEqual([false, false, true])
  })

  it('„gehört zu" mit einem Namen darin ist ein Kombi-Inhalt', () => {
    // Je nach System ist die Spalte ein Haekchen (`is_set_child`) oder der
    // Name der Kombination (`parent`, „gehört zu"). Beide sagen dasselbe.
    const r = erpLinesAusCsv(
      tabelle([
        ['Name', 'Menge', 'gehört zu'],
        ['Kamerazug', '1', ''],
        ['Sucher', '1', 'Kamerazug'],
      ]),
    )
    expect(r.lines.map((l) => l.isSetChild)).toEqual([false, true])
  })

  it('nennt die Spalten, die auf kein Feld zeigen', () => {
    // Bedarf 29: was nicht uebernommen wird, hat einen Namen.
    const r = erpLinesAusCsv(
      tabelle([
        ['Name', 'Menge', 'Tagespreis', 'Lagerplatz'],
        ['Kamera', '2', '120,00', 'Regal 4'],
      ]),
    )
    expect(r.unmapped).toEqual(['tagespreis', 'lagerplatz'])
    expect(r.lines).toHaveLength(1)
  })

  it('eine Zeile ohne Namen wird gemeldet, nicht verschluckt', () => {
    const r = erpLinesAusCsv(
      tabelle([
        ['Name', 'Menge'],
        ['Kamera', '2'],
        ['', '5'],
      ]),
    )
    expect(r.lines).toHaveLength(1)
    expect(r.uebersprungen).toHaveLength(1)
    // Zeilennummer wie im Tabellenprogramm: Kopfzeile ist 1, die Zeile ist 3.
    expect(r.uebersprungen[0].zeile).toBe(3)
  })

  it('eine leere Zeile ist Formatierung und kein Befund', () => {
    // Exporte haengen gern eine leere Zeile an. Sie zu melden setzte unter
    // jeden Abgleich einen Befund, der nichts bedeutet.
    const r = erpLinesAusCsv(
      tabelle([
        ['Name', 'Menge'],
        ['Kamera', '2'],
        ['', ''],
      ]),
    )
    expect(r.lines).toHaveLength(1)
    expect(r.uebersprungen).toEqual([])
  })

  it('ohne Namensspalte kommt kein stilles Nichts, sondern die Kopfzeile zurück', () => {
    // „0 Positionen" waere die unbrauchbare Antwort: der Nutzer sieht nicht,
    // dass bloss die Spalte anders heisst.
    const r = erpLinesAusCsv(tabelle([['Spalte A', 'Spalte B'], ['x', 'y']]))
    expect(r.lines).toEqual([])
    expect(r.unmapped).toEqual(['spalte a', 'spalte b'])
    expect(r.mapping.name).toBeUndefined()
  })

  it('eine Mengenzelle ohne Ziffern wird gemeldet statt als 1 gezählt', () => {
    const r = erpLinesAusCsv(tabelle([['Name', 'Menge'], ['Kamera', 'n. V.'], ['Stativ', '']]))
    expect(r.lines.map((l) => [l.name, l.qty])).toEqual([['Stativ', 1]])
    expect(r.uebersprungen.map((u) => u.zeile)).toEqual([2])
  })

  it('„Number" ist eine Artikelnummer, keine Menge', () => {
    // easyjob: Number 1000001.00, Caption „Barco UDM-4K15".
    const r = erpLinesAusCsv(tabelle([['Number', 'Caption', 'Qty'], ['1000001.00', 'Barco UDM-4K15', '2']]))
    expect(r.lines).toMatchObject([{ name: 'Barco UDM-4K15', qty: 2 }])
    expect(r.unmapped).toEqual(['number'])
  })

  it('eine leere Datei wirft nicht', () => {
    expect(erpLinesAusCsv([]).lines).toEqual([])
  })
})

describe('die CSV-Reservierung läuft durch denselben Abgleich', () => {
  const geraet = (id: string, name: string, erpId?: string): EquipmentItem =>
    ({
      id,
      name,
      category: 'Kamera',
      inputs: [],
      outputs: [],
      x: 0,
      y: 0,
      width: 200,
      height: 100,
      ...(erpId ? { rentmanId: erpId } : {}),
    }) as unknown as EquipmentItem

  const bedarf = (label: string, quantity: number, equipmentIds: string[] = []): DemandLine =>
    ({
      key: label.toLowerCase(),
      label,
      quantity,
      equipmentIds,
      zuweisbareIds: equipmentIds,
    }) as unknown as DemandLine

  it('findet dieselbe Abweichung wie mit Rentman-Daten', () => {
    // Plan: 4 Kameras. Reservierung laut CSV: 2. Das ist der Befund, um den
    // es geht -- und er muss derselbe sein, egal aus welchem System die
    // Liste kommt.
    const { lines } = erpLinesAusCsv(
      tabelle([
        ['Product Name', 'Quantity', 'Product ID'],
        ['Sony HDC-3500', '2', '1021'],
      ]),
    )
    const report = reconcileErp(
      [bedarf('Sony HDC-3500', 4, ['a'])],
      [geraet('a', 'Sony HDC-3500', '1021')],
      lines,
      'fremd',
    )
    expect(report.differing).toBe(1)
    const zeile = report.rows.find((r) => r.verdict === 'quantity-differs')
    expect(zeile).toBeDefined()
    expect(zeile?.planQty).toBe(4)
    expect(zeile?.erpQty).toBe(2)
    // Ueber den Namen. Die Nummer aus der Datei ist keine Rentman-Id, auch
    // wenn sie hier zufaellig gleich lautet.
    expect(zeile?.basis).toBe('name')
  })

  it('eine Option aus der CSV zählt nicht als reserviert', () => {
    const { lines } = erpLinesAusCsv(
      tabelle([
        ['Name', 'Menge', 'Option'],
        ['Sony HDC-3500', '4', 'ja'],
      ]),
    )
    const report = reconcileErp(
      [bedarf('Sony HDC-3500', 4, ['a'])],
      [geraet('a', 'Sony HDC-3500')],
      lines,
    )
    // Die Option ist MIT BEGRUENDUNG aussortiert und der Plan-Bedarf steht
    // als offen da -- genau richtig: angeboten ist nicht reserviert.
    expect(report.ignored).toHaveLength(1)
    expect(report.onlyInPlan).toBe(1)
  })
})
