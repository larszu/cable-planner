// ───────────────────────────────────────────────────────────────────────────
// Querschnittsdaten gaengiger Verleih-Traversen (Epic #1404, #1407).
//
// Jeder Wert ist aus der Herstellertabelle abgeschrieben, wie sie dort steht;
// die Quelle steht am Eintrag. Was in keiner Tabelle steht, fehlt hier (nie
// geschaetzt, nie extrapoliert: `interpoliere` liefert ausserhalb der
// Stuetzstellen nichts). Keine Hersteller-PDFs im Repo, nur die Zahlen.
//
// Die Tabellen gelten fuer Einfeldtraeger mit Auflagern an beiden Enden und
// statische Last; das Eigengewicht ist laut Hersteller schon enthalten (der
// Rechenkern setzt es zusaetzlich an: das ist die sichere Seite). Richtwert,
// keine Freigabe.
//
// Nicht erfasst, weil keine eigene Herstellertabelle gefunden wurde:
// Eurotruss FD34 fuer Spannweiten ausser 6/9/12/14/15/16 m, Global Truss
// F33/F34 oberhalb 12 m. Siehe Issue #1407.
// ───────────────────────────────────────────────────────────────────────────
import type { Querschnitt, Stuetzstelle } from './rigging'

const LB_KG = 0.45359237
const FT_M = 0.3048

/** Metrische Zeile: Spannweite m, UDL in kg/m, CPL in kg -> Gesamtlast in kg. */
type MetrischeZeile = readonly [spanM: number, udlKgProM: number, cplKg: number]
/** US-Zeile: Spannweite m, UDL in lb/ft, CPL in lb -> Gesamtlast in kg. */
type UsZeile = readonly [spanM: number, udlLbProFt: number, cplLb: number]

const runde = (kg: number) => Number(kg.toFixed(1))

function ausMetrisch(zeilen: readonly MetrischeZeile[], durchMm: readonly number[]): Pick<Querschnitt, 'udl' | 'cpl' | 'cplDurchbiegungMm'> {
  const udl: Stuetzstelle[] = zeilen.map(([spanM, u]) => ({ spanM, kg: runde(u * spanM) }))
  const cpl: Stuetzstelle[] = zeilen.map(([spanM, , c]) => ({ spanM, kg: c }))
  return { udl, cpl, cplDurchbiegungMm: zeilen.map(([spanM], i) => ({ spanM, mm: durchMm[i]! })) }
}

function ausUs(zeilen: readonly UsZeile[], durchIn: readonly number[]): Pick<Querschnitt, 'udl' | 'cpl' | 'cplDurchbiegungMm'> {
  const udl: Stuetzstelle[] = zeilen.map(([spanM, u]) => ({ spanM, kg: runde(u * (LB_KG / FT_M) * spanM) }))
  const cpl: Stuetzstelle[] = zeilen.map(([spanM, , c]) => ({ spanM, kg: runde(c * LB_KG) }))
  return { udl, cpl, cplDurchbiegungMm: zeilen.map(([spanM], i) => ({ spanM, mm: runde(durchIn[i]! * 25.4) })) }
}

// Prolyte H30V, „H30V - Allowable Loading" (UDL kg/m, CPL kg), 3 bis 20 m.
const H30V: MetrischeZeile[] = [
  [3, 649.0, 1667.9], [4, 485.3, 1298.1], [5, 387.1, 1074.2], [6, 321.6, 914.4], [7, 255.6, 794.4],
  [8, 194.4, 700.6], [9, 152.4, 625.2], [10, 122.3, 563.2], [11, 100.1, 511.0], [12, 83.2, 466.5],
  [13, 70.1, 428.0], [14, 59.6, 394.3], [15, 51.2, 364.5], [16, 44.3, 337.8], [17, 38.6, 313.8],
  [18, 33.8, 292.0], [19, 29.8, 272.2], [20, 26.3, 253.9],
]

// Prolyte X30D, „X30D - Allowable Loading" (UDL kg/m, CPL kg), 3 bis 16 m.
const X30D: MetrischeZeile[] = [
  [3, 443.7, 576.3], [4, 248.1, 444.8], [5, 157.6, 360.8], [6, 108.4, 302.2], [7, 78.7, 258.9],
  [8, 59.5, 225.4], [9, 46.3, 198.6], [10, 36.8, 176.6], [11, 29.8, 158.1], [12, 24.5, 142.3],
  [13, 20.4, 128.6], [14, 17.1, 116.5], [15, 14.5, 105.8], [16, 12.3, 96.2],
]

// Eurotruss FD34, „Metric loading charts" (UDL kg/m, CPL kg), nur die sechs genannten Spannweiten.
const FD34: MetrischeZeile[] = [
  [6, 254, 761], [9, 110, 494], [12, 59, 356], [14, 42, 296], [15, 36, 271], [16, 31, 249],
]

// Global Truss F34, „Limited based on Strength and L/180 Deflections" (UDL lb/ft, CPL lb), 2 bis 12 m.
const F34: UsZeile[] = [
  [2, 270, 1600], [2.5, 238, 1490], [3, 205, 1375], [3.5, 173, 1260], [4, 140, 1150], [4.5, 126, 1060],
  [5, 111, 975], [5.5, 97, 890], [6, 82, 800], [6.5, 72, 750], [7, 63, 700], [7.5, 53, 650],
  [8, 43, 600], [8.5, 38, 570], [9, 34, 535], [9.5, 29, 500], [10, 24, 470], [10.5, 21, 435],
  [11, 19, 395], [11.5, 16, 360], [12, 13, 320],
]

// Global Truss F33, dieselbe Tabellenart (UDL lb/ft, CPL lb), 2 bis 12 m.
const F33: UsZeile[] = [
  [2, 285, 1500], [2.5, 243, 1325], [3, 201, 1150], [3.5, 159, 975], [4, 117, 800], [4.5, 101, 730],
  [5, 85, 660], [5.5, 68, 590], [6, 52, 520], [6.5, 45, 490], [7, 38, 460], [7.5, 31, 430],
  [8, 24, 400], [8.5, 21, 360], [9, 18, 315], [9.5, 15, 275], [10, 12, 230], [10.5, 10, 205],
  [11, 9, 185], [11.5, 7, 160], [12, 6, 135],
]

// Durchbiegung unter der CPL der Tabelle (Feld „DEFLECTION" neben CPL); mm bzw. Zoll wie dort.
const H30V_MM = [8, 15, 23, 33, 45, 58, 74, 91, 110, 131, 154, 178, 205, 233, 263, 295, 328, 364]
const X30D_MM = [10, 19, 29, 42, 57, 75, 94, 117, 141, 168, 197, 228, 262, 298]
const FD34_MM = [28, 63, 114, 157, 181, 208]
const F34_IN = [0.10, 0.17, 0.23, 0.29, 0.36, 0.46, 0.56, 0.66, 0.76, 0.90, 1.05, 1.19, 1.33, 1.55, 1.76, 1.97, 2.19, 2.30, 2.41, 2.52, 2.63]
const F33_IN = [0.17, 0.25, 0.32, 0.39, 0.47, 0.59, 0.71, 0.83, 0.96, 1.15, 1.35, 1.55, 1.75, 1.86, 1.97, 2.08, 2.19, 2.30, 2.41, 2.52, 2.63]

export const RIGGING_QUERSCHNITTE: readonly Querschnitt[] = [
  {
    id: 'H30V', name: 'Prolyte H30V (Vierpunkt)',
    quelle: 'https://www.prolyte.com/getmedia/b6bcb893-6107-46d3-884c-b8f8215f10f0/LOADING-TABLE-TRUSS-TYPE-H30V-LENGTHS-EN-20153_1.pdf.aspx?ext=.pdf',
    ...ausMetrisch(H30V, H30V_MM),
  },
  {
    id: 'X30D', name: 'Prolyte X30D (Dreipunkt)',
    quelle: 'https://www.prolyte.com/getmedia/ad384ac9-ef69-4b22-95cd-0e9dd5c6c9e0/LOADING-TABLE-TRUSS-TYPE-X30D-LENGTHS-EN-20153.pdf.aspx?ext=.pdf',
    ...ausMetrisch(X30D, X30D_MM),
  },
  {
    id: 'FD34', name: 'Eurotruss FD34 (Vierpunkt, 290 mm)',
    quelle: 'https://cdn.menziebz.ch/media/9f/d9/e5/1725181728/Eurotruss-FD34.pdf?ts=1725306377',
    ...ausMetrisch(FD34, FD34_MM),
  },
  {
    id: 'F34', name: 'Global Truss F34 (Vierpunkt, Tabelle Festigkeit und L/180)',
    quelle: 'https://www.globaltruss.com/pub/media/categorycustomlink/pdf/F34_Truss_Load_Span_Tables.pdf',
    ...ausUs(F34, F34_IN),
  },
  {
    id: 'F33', name: 'Global Truss F33 (Dreipunkt, Tabelle Festigkeit und L/180)',
    quelle: 'https://www.globaltruss.com/pub/media/cpsdownloads/downloads/f/3/f33_load_tables.pdf',
    ...ausUs(F33, F33_IN),
  },
]
