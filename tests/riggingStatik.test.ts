import { describe, expect, it } from 'vitest'
import { RIGGING_QUERSCHNITTE } from '../src/renderer/lib/riggingQuerschnitte'
import { eiAusTabelle, protokollText, pyniteSkript, rechenprotokoll, riggingStatik, RICHTWERT_SATZ } from '../src/renderer/lib/riggingStatik'
import { runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import type { RaumObjekt } from '../src/renderer/types/raum'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 6 }, ...over })
const aufbau = (lastKg: number, over: Partial<RaumObjekt> = {}, wll = 500): RaumObjekt[] => [
  o('T', 'traverse', { laengeM: 8, profilId: 'H30V', gewicht: { kg: 50, herkunft: 'planned' }, ...over }),
  ...[0, 4, 8].map((s, i) => o(`Z${i}`, 'kettenzug', { traegerId: 'T', versatz: { entlangM: s }, kettenlaengeM: 3, wllKg: wll, gewicht: { kg: 20, herkunft: 'planned' } })),
  o('L', 'geraet', { traegerId: 'T', versatz: { entlangM: 4, gurt: 'unten' }, gewicht: { kg: lastKg, herkunft: 'planned' } }),
]
const opt = { querschnitte: RIGGING_QUERSCHNITTE }

describe('E·I aus der Herstellerdurchbiegung', () => {
  it('H30V 4 m: P L^3 / (48 delta) = 1298,1 kg bei 15 mm', () => {
    const ei = eiAusTabelle(RIGGING_QUERSCHNITTE.find((x) => x.id === 'H30V')!, 4)!
    expect(ei).toBeCloseTo((1298.1 * 9.80665 * 64) / (48 * 0.015), -3)
    expect(ei).toBeGreaterThan(5e5)
    expect(ei).toBeLessThan(2e6)
  })
})

describe('Stufe 3', () => {
  it('drei Ketten: Lastsumme stimmt, Gleichgewicht, Sensitivitaet >= Grundfall', () => {
    const r = riggingStatik(aufbau(300), opt)
    const t = r.traeger[0]!
    const summe = t.zuege.reduce((a, z) => a + z.kg, 0)
    expect(summe).toBeCloseTo(50 + 60 + 300, 0)
    expect(t.gleichgewichtsRestN).toBeLessThan(1e-3)
    for (const z of t.zuege) expect(z.maxKgSensitivitaet).toBeGreaterThanOrEqual(z.kg - 1e-6)
    expect(t.maxDurchbiegungMm).toBeGreaterThan(0)
  })
  it('Mittellast ueber der Zugfaehigkeit: Befund Zuglast; Verlagerung mit Messempfehlung', () => {
    const r = riggingStatik(aufbau(900, {}, 600), opt)
    const keys = r.befunde.map((b) => b.schluessel)
    expect(keys).toContain('rigging.statics.hoistLoad')
    // Aussenzuege nur 36 kg im Grundfall, aber 130 kg, wenn der Nachbar 5 cm zu kurz ist
    const objekte = aufbau(150, {}, 500).map((x) => (x.id === 'Z0' || x.id === 'Z2' ? { ...x, wllKg: 150 } : x))
    const v = riggingStatik(objekte, opt)
    const verl = v.befunde.find((b) => b.schluessel === 'rigging.statics.loadShift')!
    expect(verl.message).toMatch(/measure/)
    expect(v.befunde.some((b) => b.schluessel === 'rigging.statics.hoistLoad')).toBe(false)
  })
  it('ohne Querschnittsdaten oder mit Ecke: Hinweis statt Rechnung', () => {
    expect(riggingStatik(aufbau(100, { profilId: undefined }), opt).befunde[0]!.schluessel).toBe('rigging.statics.noData')
    expect(riggingStatik(aufbau(100, { ecke: true }), opt).traeger).toHaveLength(0)
  })
  it('zwei Zuege: nicht Sache der Stufe 3', () => {
    expect(riggingStatik(aufbau(100).filter((x) => x.id !== 'Z1'), opt).traeger).toHaveLength(0)
  })
  it('im Plan-Check sichtbar', () => {
    const res = runDrawingChecks({ equipment: [], cables: [], raumObjekte: aufbau(900, {}, 600) })
    expect(res.findings.some((x) => x.schluessel === 'rigging.statics.hoistLoad')).toBe(true)
  })
})

describe('Protokoll und Export', () => {
  const objekte = aufbau(900, {}, 600)
  const statik = riggingStatik(objekte, { ...opt, dynamikfaktor: 1.5 })
  const p = rechenprotokoll(objekte, statik, { version: '1.2.3', commit: 'abc1234' })
  it('nennt Programmversion, Normbezug, Gegenprobe, Abweichung und den festen Satz', () => {
    expect(p.programm).toMatchObject({ version: '1.2.3', commit: 'abc1234' })
    expect(p.normbezug).toEqual(expect.arrayContaining(['DIN EN 17115', 'DGUV Information 215-313']))
    expect(p.gegenprobe).toMatch(/PyNite/)
    expect(p.grenzwerte.abweichungVonVorgabe.join()).toMatch(/Dynamikfaktor 1.5 statt 1.2/)
    expect(p.satz).toBe(RICHTWERT_SATZ)
    expect(protokollText(p).at(-1)).toBe(RICHTWERT_SATZ)
  })
  it('Eingaben tragen Herkunft; JSON ist serialisierbar', () => {
    expect(p.eingaben.find((e) => e.id === 'L')).toMatchObject({ kg: 900, herkunft: 'planned' })
    expect(JSON.parse(JSON.stringify(p)).annahmen.length).toBeGreaterThan(0)
  })
  it('nirgends geprueft, freigegeben oder nachgewiesen', () => {
    const alles = [...protokollText(p), ...statik.befunde.map((b) => b.message), JSON.stringify(p)].join('\n')
    expect(alles).not.toMatch(/gepr(ü|ue)ft|freigegeben|nachgewiesen|checked|approved|verified|proven/i)
  })
  it('PyNite-Skript enthaelt Knoten, Staebe und Lasten', () => {
    const s = pyniteSkript(statik.modelle[0]!.modell)
    expect(s).toContain('from Pynite import FEModel3D')
    expect(s).toMatch(/add_member\('Z0'.*tension_only=True/)
    expect(s).toContain("add_node_load(")
    expect(s).toContain(RICHTWERT_SATZ)
  })
})

describe('PDF', () => {
  it('erzeugt ein PDF', async () => {
    const { protokollPdf } = await import('../src/renderer/lib/riggingProtokollPdf')
    const objekte = aufbau(300)
    const buf = await protokollPdf(rechenprotokoll(objekte, riggingStatik(objekte, opt), { version: '1' }))
    expect(new TextDecoder().decode(new Uint8Array(buf).slice(0, 5))).toBe('%PDF-')
  })
})
