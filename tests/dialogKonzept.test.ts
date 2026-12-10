// #1387 — ein Dialog-Konzept. Der Waechter steht in scripts/dialog-konzept.mjs
// (dort die Begruendung); hier laeuft er mit, damit `npm test` ihn kennt.
import { describe, expect, it } from 'vitest'
import { pruefe, zaehleOverlays } from '../scripts/dialog-konzept.mjs'

describe('Dialog-Konzept (#1387)', () => {
  it('jedes modale Overlay entsteht ueber ModalShell oder steht begruendet in den Ausnahmen', () => {
    expect(pruefe().verstoesse).toEqual([])
  })

  it('erkennt ein selbstgebautes Overlay — Klassenliste und Stilobjekt', () => {
    expect(zaehleOverlays('<div className="fixed inset-0 z-50 flex cp-scrim p-4">')).toBe(1)
    expect(zaehleOverlays('<div style={MODAL_BACKDROP} onMouseDown={x}>')).toBe(1)
    expect(zaehleOverlays('<div style={{ ...MODAL_BACKDROP, zIndex: 3 }}>')).toBe(1)
  })

  it('zaehlt weder Kommentare noch Vollflaechen ohne Abdunklung', () => {
    expect(zaehleOverlays('// alter Rahmen: "fixed inset-0 z-50 cp-scrim"')).toBe(0)
    expect(zaehleOverlays('<div className="pointer-events-none fixed inset-0 z-40">')).toBe(0)
    expect(zaehleOverlays('export const MODAL_BACKDROP = {}')).toBe(0)
  })
})
