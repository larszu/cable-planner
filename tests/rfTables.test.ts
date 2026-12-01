import { describe, it, expect } from 'vitest'
import { RF_COUNTRY_TABLES, countryTable, rangeForChannel } from '../src/renderer/lib/rfCountryTables'
import { RF_BANDS, selectableBands, bandId } from '../src/renderer/lib/rfBands'

describe('#1002 Frequenztabellen', () => {
  it('jede Laenderzeile hat Quelle und gueltigen Bereich', () => {
    for (const t of RF_COUNTRY_TABLES)
      for (const r of t.ranges) {
        expect(r.source).toMatch(/^https:\/\//)
        expect(r.fromMHz).toBeLessThan(r.toMHz)
      }
  })
  it('enthaelt DE, AT, CH, NL, FR, UK, US', () => {
    expect(RF_COUNTRY_TABLES.map((t) => t.code)).toEqual(['DE', 'AT', 'CH', 'NL', 'FR', 'UK', 'US'])
  })
  it('557 MHz liegt in NL in keinem Bereich, 560 MHz schon', () => {
    const nl = countryTable('NL')
    expect(rangeForChannel(nl, 557)).toBeNull()
    expect(rangeForChannel(nl, 560)).not.toBeNull()
  })
  it('Band-IDs sind eindeutig, waehlbare Baender haben gueltige Grenzen', () => {
    const ids = RF_BANDS.map(bandId)
    expect(new Set(ids).size).toBe(ids.length)
    for (const b of selectableBands()) expect(b.fromMHz).toBeLessThan(b.toMHz)
  })
  it('UK nach IR 2030: 864 MHz frei, 600 MHz nicht (lizenzpflichtig)', () => {
    const uk = countryTable('UK')
    expect(rangeForChannel(uk, 864, 200)).not.toBeNull()
    expect(rangeForChannel(uk, 600)).toBeNull()
  })
  it('Sony- und Wisycom-Baender sind alle mit Herstellerquelle waehlbar', () => {
    const ohne = RF_BANDS.filter((b) => (b.mfr === 'Sony' || b.mfr === 'Wisycom') && !b.source)
    expect(ohne).toEqual([])
    expect(selectableBands().some((b) => b.line === 'DWX')).toBe(true)
  })
})
