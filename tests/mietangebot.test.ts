// @vitest-environment node
import { expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { angebotLesen, cent, pruefeAngebot, vorschlaege } from '../src/renderer/lib/mietangebot'

it('liest ein lokales, zweiseitiges PDF und vergleicht pro Tag mit der Kostenzeile', async () => {
  const pdf = new jsPDF()
  pdf.text('2 x Sony FX6 125,50 EUR/Tag', 20, 20)
  pdf.addPage()
  pdf.text('1 x Transport 75 EUR pauschal', 20, 20)
  const file = new File([pdf.output('arraybuffer')], 'Kino.pdf')
  const rows = vorschlaege(await angebotLesen(file), file.name)
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatchObject({ name: 'Sony FX6', menge: '2', preis: '125,50', tarif: 'day', waehrung: 'EUR' })
  expect(rows[1]).toMatchObject({ quelle: 'Kino.pdf · 2/1', tarif: 'fixed' })
  const plan = { currency: 'EUR', lines: [{ id: '1', label: 'Sony FX6', anchor: {kind: 'free' as const}, actualSource: 'unstated' as const, estimate: 500 }] }
  expect(pruefeAngebot(rows[0], '2', plan)).toEqual({ gesamt: 50200, differenz: 200, unsicher: false, fremd: false })
  expect(pruefeAngebot(rows[1], '2', plan)).toMatchObject({ gesamt: 7500, unsicher: true })
  expect(plan.lines[0].estimate).toBe(500)
})

it('erkennt im englischen Text Positionen, Fremdwährung und unklare Beträge', async () => {
  const file = new File(['Lighting kit 3 pcs GBP 1,200.20 fixed\nTotal GBP 3600.60\n1x Dolly USD 25 USD 40/day\n2x Lens €30'], 'hire.txt')
  const rows = vorschlaege(await angebotLesen(file), file.name)
  expect(rows).toHaveLength(3)
  expect(rows[0]).toMatchObject({ name: 'Lighting kit', menge: '3', tarif: 'fixed', waehrung: 'GBP' })
  const plan = { currency: 'EUR', lines: [] }
  expect(pruefeAngebot(rows[0], '4', plan)).toMatchObject({ gesamt: 360060, fremd: true, differenz: undefined })
  expect(rows[1].mehrdeutig).toBe(true)
  expect(pruefeAngebot(rows[2], '4', plan).gesamt).toBeUndefined()
})

it('rät keine Tausendertrennung und lehnt ungültige Zahlen ab', () => {
  expect(cent('1.000,25')).toBe(100025)
  for (const wert of ['1.000', '-5', '', '1e9', '0,123', '1,2.3']) expect(cent(wert)).toBeUndefined()
  expect(() => vorschlaege(['1x Lens €1/day\n'.repeat(201)], 'test')).toThrow()
})
