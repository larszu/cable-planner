// @vitest-environment node
import jsPDF from 'jspdf'
import { describe, expect, it, vi } from 'vitest'
const gate = vi.hoisted(() => ({ protected: true, pro: false }))
vi.mock('../src/renderer/lib/lizenz', () => ({
  get GESCHUETZTE_AUSGABE() { return gate.protected },
  darfFunktion: () => gate.pro,
}))
import { markFreePdf } from '../src/renderer/lib/freePdfWatermark'
describe('real serialized jsPDF output watermark', () => {
  it('marks each finished page exactly once and preserves existing text', () => {
    const pdf = new jsPDF({ compress: false, unit: 'mm' })
    pdf.text('Existing plan', 20, 20); pdf.addPage(); pdf.text('Existing labels', 20, 20)
    markFreePdf(pdf); markFreePdf(pdf)
    const raw = pdf.output()
    expect(raw.match(/LZ Cable Planner FREE/g)).toHaveLength(2)
    expect(raw).toContain('Existing plan'); expect(raw).toContain('Existing labels')
  })
  it('leaves legacy public and licensed Pro documents unmarked', () => {
    gate.protected = false
    expect(markFreePdf(new jsPDF()).output()).not.toContain('LZ Cable Planner FREE')
    gate.protected = true; gate.pro = true
    expect(markFreePdf(new jsPDF()).output()).not.toContain('LZ Cable Planner FREE')
  })
})
