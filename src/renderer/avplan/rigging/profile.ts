// ───────────────────────────────────────────────────────────────────────────
// Masse und Eigengewicht der Traversen aus `querschnitte.ts`.
//
// Abgeschrieben am 2026-12-22 aus Datenblatt oder Produktseite des Herstellers,
// der Link steht am Eintrag. Ohne Angabe bleibt das Feld weg: Eurotruss nennt
// kein Gewicht je Teil, Global Truss keines je Meter. Global Truss hat je Laenge
// eine eigene Seite, verlinkt ist die fuer 2 m (`F34-150cm/F34150` und so weiter).
// Genommen ist das Gewicht des Teils; das Versandgewicht daneben liegt hoeher
// (2 m: F34 13,58 statt 12 kg, F33 10,30 statt 9,60 kg).
// ───────────────────────────────────────────────────────────────────────────
import type { TraversenProfil } from './typen'

const teile = (zeilen: ReadonlyArray<readonly [laengeM: number, kg: number]>) => zeilen.map(([laengeM, kg]) => ({ laengeM, kg }))

export const TRAVERSEN_PROFILE: readonly TraversenProfil[] = [
  {
    id: 'H30V', name: 'Prolyte H30V', form: 'viereck', breiteMm: 287, hoeheMm: 287,
    gurtrohr: { durchmesserMm: 48, wandMm: 3 }, strebe: { durchmesserMm: 16, wandMm: 2 },
    masseQuelle: 'https://prolyte.com/getmedia/d41813c5-e5c5-46cf-982f-76c17ddea6fb/Product-Data-Sheet-H30V.pdf.aspx',
    kgProM: 6.3, // Spalte „total weight" der Lasttabelle: 3 m 18,9 kg, 10 m 63,0 kg, 20 m 126 kg
    teile: teile([[0.25, 2.7], [0.29, 2.9], [0.5, 4.2], [0.71, 5.4], [0.75, 5.7], [1, 7], [1.5, 10.1], [2, 12.9], [2.5, 15.7], [3, 18.9], [4, 24.6]]),
    gewichtQuelle: 'https://prolyte.com/products/aluminium-truss/square-truss/h30v-l100-square-30-length-100-cm',
  },
  {
    id: 'X30D', name: 'Prolyte X30D', form: 'dreieck', breiteMm: 290, hoeheMm: 258,
    gurtrohr: { durchmesserMm: 51, wandMm: 2 }, strebe: { durchmesserMm: 16, wandMm: 2 },
    masseQuelle: 'https://prolyte.com/getmedia/189b1102-2d0c-4eb3-bf5c-9a32e29723cc/Product-Data-Sheet-X30D.pdf.aspx',
    kgProM: 3.8, // Spalte „total weight" der Lasttabelle: 3 m 11,4 kg, 10 m 38,0 kg, 16 m 60,8 kg
    teile: teile([[0.25, 1.9], [0.29, 2], [0.5, 2.7], [0.71, 3.5], [0.75, 3.7], [1, 4.4], [1.5, 6.1], [2, 7.9], [2.5, 9.5], [3, 11.1], [4, 14.5]]),
    gewichtQuelle: 'https://prolyte.com/products/aluminium-truss/triangular-truss/x30d-triangular-truss-length',
  },
  {
    id: 'FD34', name: 'Eurotruss FD34', form: 'viereck', breiteMm: 290, hoeheMm: 290,
    gurtrohr: { durchmesserMm: 50, wandMm: 2 }, strebe: { durchmesserMm: 20, wandMm: 2 },
    masseQuelle: 'https://cdn.menziebz.ch/media/9f/d9/e5/1725181728/Eurotruss-FD34.pdf?ts=1725306377',
    kgProM: 6, // der Hersteller nennt nur einen gerundeten Wert (~6 kg/m)
    gewichtQuelle: 'https://cdn.menziebz.ch/media/9f/d9/e5/1725181728/Eurotruss-FD34.pdf?ts=1725306377',
  },
  {
    id: 'F34', name: 'Global Truss F34', form: 'viereck', breiteMm: 290, hoeheMm: 290,
    gurtrohr: { durchmesserMm: 50, wandMm: 2 }, strebe: { durchmesserMm: 20, wandMm: 2 },
    masseQuelle: 'https://www.farnell.com/datasheets/3686392.pdf',
    teile: teile([[0.5, 4.9], [1, 7.5], [1.5, 9.7], [2, 12], [2.5, 14], [3, 16], [3.5, 19], [4, 21], [4.5, 23.6], [5, 25.9]]),
    gewichtQuelle: 'https://globaltruss.de/en/F34-200cm/F34200',
  },
  {
    id: 'F33', name: 'Global Truss F33', form: 'dreieck', breiteMm: 290, hoeheMm: 257,
    gurtrohr: { durchmesserMm: 50, wandMm: 2 }, strebe: { durchmesserMm: 20, wandMm: 2 },
    masseQuelle: 'https://im.static-thomann.de/pics/atg/atgdata/document/specs/globaltruss_f33_db_uk.pdf',
    teile: teile([[0.5, 3.5], [1, 5.8], [1.5, 7.5], [2, 9.6], [2.5, 11], [3, 12.7], [3.5, 14.5], [4, 16.2], [4.5, 17], [5, 18.3]]),
    gewichtQuelle: 'https://globaltruss.de/en/F33-200cm/F33200',
  },
]
