import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ampelFuerAuslastung, balancePhases, rechneAnschluss } from '../src/renderer/lib/anschlussRechner'
import { eingabeZuHash, hashZuEingabe, STANDARD_EINGABE } from '../src/strom/stromState'

describe('anschlussRechner', () => {
  it('Ampel: gruen bis 80 %, gelb bis 100 %, rot darueber', () => {
    expect(ampelFuerAuslastung(0.8)).toBe('gruen')
    expect(ampelFuerAuslastung(0.81)).toBe('gelb')
    expect(ampelFuerAuslastung(1)).toBe('gelb')
    expect(ampelFuerAuslastung(1.01)).toBe('rot')
  })
  it('Schuko 16 A bei 230 V: 3000 W gelb, 3800 W rot, 2000 W gruen', () => {
    const s = { phases: 1 as const, perPhaseAmps: 16 }
    const r = (w: number) => rechneAnschluss([{ name: 'x', watts: w }], s, 230).ampel
    expect(r(2000)).toBe('gruen')
    expect(r(3000)).toBe('gelb')
    expect(r(3800)).toBe('rot')
  })
  it('Leistungsfaktor erhoeht den Strom', () => {
    const s = { phases: 1 as const, perPhaseAmps: 16 }
    const a = rechneAnschluss([{ name: 'x', watts: 2300 }], s, 230, 1).perPhaseAmps[0]
    const b = rechneAnschluss([{ name: 'x', watts: 2300 }], s, 230, 0.5).perPhaseAmps[0]
    expect(a).toBeCloseTo(10)
    expect(b).toBeCloseTo(20)
  })
  it('verteilt auf drei Phasen', () => {
    const d = [1000, 1000, 1000].map((watts, i) => ({ name: `d${i}`, watts }))
    expect(balancePhases(d, 3).perPhaseWatts).toEqual([1000, 1000, 1000])
  })
  it('Programm und Web-Seite nutzen dieselbe Funktion', () => {
    const dialog = readFileSync('src/renderer/components/Calculators/CalculatorsDialog.tsx', 'utf8')
    const web = readFileSync('src/strom/StromApp.tsx', 'utf8')
    expect(dialog).toContain("lib/anschlussRechner'")
    expect(dialog).not.toMatch(/const balancePhases/)
    expect(web).toContain("lib/anschlussRechner'")
  })
  it('Link-Hash geht hin und zurueck, kaputte Werte fallen auf Voreinstellung', () => {
    const e = { ...STANDARD_EINGABE, pf: 0.8, rows: [{ name: 'Wash; ~x', watts: 450, count: 4 }] }
    expect(hashZuEingabe(eingabeZuHash(e))).toEqual(e)
    const kaputt = hashZuEingabe('#n=nope&a=zzz&pf=7&g=a~-5~0')
    expect(kaputt.standard).toBe('eu-230-1ph')
    expect(kaputt.supply).toBe('schuko')
    expect(kaputt.pf).toBe(1)
    expect(kaputt.rows[0]).toEqual({ name: 'a', watts: 0, count: 1 })
  })
})
