import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TraversenSeitenansicht } from '../src/renderer/components/Analysis/TraversenSeitenansicht'

describe('TraversenSeitenansicht', () => {
  it('zeichnet Zuege mit Last und Auslastung', () => {
    const html = renderToStaticMarkup(
      createElement(TraversenSeitenansicht, { ansicht: {
        traegerId: 'T', name: 'T1', laengeM: 8, maxDurchbiegungMm: 12, mindestens: false,
        zuege: [{ id: 'Z0', name: 'Z0', x: 0, hoeheM: 3, kg: 120, auslastung: 0.9, ampel: 'gelb', ausgefallen: false }],
        lasten: [{ x: 4, kg: 300 }],
        biegelinie: [{ x: 0, durchM: 0 }, { x: 4, durchM: 0.01 }, { x: 8, durchM: 0 }],
      } }),
    )
    expect(html).toContain('ansicht-zug-Z0')
    expect(html).toContain('120 kg')
    expect(html).toContain('90 %')
    expect(html).toContain('300 kg')
  })
})
