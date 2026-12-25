import type jsPDF from 'jspdf'
import { GESCHUETZTE_AUSGABE, darfFunktion } from './lizenz'

const marked = new WeakSet<jsPDF>()
/** Mark each finished page, immediately before saving or serializing.
 * Existing public editions and Pro documents remain visually unchanged. */
export function markFreePdf<T extends jsPDF>(pdf: T): T {
  if (!GESCHUETZTE_AUSGABE || darfFunktion('pdf-export') || marked.has(pdf)) return pdf
  const current = pdf.getCurrentPageInfo().pageNumber
  for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
    pdf.setPage(i)
    pdf.saveGraphicsState()
    const scale = pdf.internal.scaleFactor
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(7)
    pdf.setTextColor(110)
    const w = pdf.internal.pageSize.getWidth()
    const h = pdf.internal.pageSize.getHeight()
    pdf.text('LZ Cable Planner FREE', w / 2, h - 9 / scale, { align: 'center' })
    pdf.restoreGraphicsState()
  }
  pdf.setPage(current)
  marked.add(pdf)
  return pdf
}
