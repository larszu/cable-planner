import { markFreePdf } from './freePdfWatermark'
// Rechenprotokoll Rigging als PDF (#1408). jsPDF wird erst beim Export geladen.
import { protokollText, type Rechenprotokoll } from './riggingStatik'

export async function protokollPdf(p: Rechenprotokoll): Promise<ArrayBuffer> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const breite = 180
  let y = 15
  doc.setFontSize(10)
  for (const zeile of protokollText(p)) {
    const teile = doc.splitTextToSize(zeile || ' ', breite) as string[]
    for (const t of teile) {
      if (y > 282) { doc.addPage(); y = 15 }
      doc.text(t, 15, y)
      y += 5
    }
  }
  return markFreePdf(doc).output('arraybuffer')
}
