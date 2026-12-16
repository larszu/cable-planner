import { describe, expect, it } from 'vitest'
import { formatRuntime, powerStationAmpel, powerStationReading } from '../src/renderer/lib/powerStation'

describe('powerStation (#1459)', () => {
  const spec = { energyWh: 1000, continuousW: 1000, peakW: 2000 }
  it('Laufzeit = Energie / Last', () => {
    expect(powerStationReading(spec, 500).runtimeMin).toBe(120)
    expect(powerStationReading(spec, 0).runtimeMin).toBeUndefined()
  })
  it('Ampel: gruen bis 80 %, gelb bis 100 %, rot darueber; Spitze zaehlt nicht', () => {
    expect(powerStationAmpel(800, 1000)).toBe('green')
    expect(powerStationAmpel(801, 1000)).toBe('yellow')
    expect(powerStationAmpel(1000, 1000)).toBe('yellow')
    expect(powerStationAmpel(1001, 1000)).toBe('red')
    expect(powerStationReading(spec, 1500).ampel).toBe('red')
  })
  it('ohne Dauerleistung ist Last rot, keine Last gruen', () => {
    expect(powerStationAmpel(10, 0)).toBe('red')
    expect(powerStationAmpel(0, 0)).toBe('green')
  })
  it('formatRuntime', () => {
    expect(formatRuntime(45)).toBe('45 min')
    expect(formatRuntime(125)).toBe('2 h 5 min')
  })
})
