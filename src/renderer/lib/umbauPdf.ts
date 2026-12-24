import { markFreePdf } from './freePdfWatermark'
// #1382 — Die Umbauliste als PDF. Inhalt kommt aus `umbauTabelle`, damit CSV
// und PDF nicht zwei Wahrheiten über denselben Umbau erzählen.

import jsPDF from 'jspdf'
import type { CablePlannerProject } from '../types/project'
import { umbauTabelle } from './umbau'
import { pdfText } from './pdfHelpers'

export const umbauPdf = (
  ist: CablePlannerProject,
  soll: CablePlannerProject,
  opts: { titel: string; locationId?: string },
): Blob => {
  const tabelle = umbauTabelle(ist, soll, opts.locationId)
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 32
  let y = margin + 4

  pdf.setFontSize(14)
  pdfText(pdf, opts.titel, margin, y)
  pdf.setFontSize(8)
  pdf.setTextColor(90)
  pdfText(pdf, new Date().toLocaleString(), pageW - margin, y, { align: 'right' })
  y += 18

  // Spaltenbreiten in Anteilen: Schritt, Art, Objekt, Raum, Vorher, Nachher.
  const anteile = [0.09, 0.07, 0.16, 0.12, 0.28, 0.28]
  const breite = pageW - margin * 2
  const xs: number[] = []
  anteile.reduce((x, a) => {
    xs.push(x)
    return x + a * breite
  }, margin)

  const zeile = (zellen: readonly unknown[], fett = false) => {
    pdf.setFont('helvetica', fett ? 'bold' : 'normal')
    const umbrochen = zellen.map((z, i) =>
      pdf.splitTextToSize(String(z ?? ''), anteile[i] * breite - 6) as string[],
    )
    const hoehe = Math.max(1, ...umbrochen.map((u) => u.length)) * 10 + 3
    if (y + hoehe > pageH - margin) {
      pdf.addPage()
      y = margin
    }
    umbrochen.forEach((u, i) => {
      u.forEach((text, j) => pdfText(pdf, text, xs[i], y + j * 10))
    })
    y += hoehe
  }

  pdf.setTextColor(20)
  pdf.setFontSize(8)
  zeile(tabelle.headers, true)
  pdf.setDrawColor(160)
  pdf.line(margin, y - 8, pageW - margin, y - 8)
  for (const r of tabelle.rows) zeile(r)
  return markFreePdf(pdf).output('blob')
}
