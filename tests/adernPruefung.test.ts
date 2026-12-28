// #1543 — Kabel Ader für Ader gegen die Belegung im Plan prüfen.
import { describe, expect, it } from 'vitest'
import { mitMessung, pruefblattHtml, pruefErgebnis, pruefListe } from '../src/renderer/lib/adernPruefung'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { Cable } from '../src/renderer/types/cable'
import type { BelegungsZeile } from '../src/renderer/types/stecker'

const AM = '2026-12-22T10:00:00.000Z'
const kabel = (zeilen: BelegungsZeile[]): Cable => ({ id: 'k1', name: 'Steuerkabel', cableNumber: 'ST-07', belegung: { zeilen } }) as Cable
const miss = (c: Cable, werte: Record<string, string>): Cable =>
  Object.entries(werte).reduce((k, [pin, w]) => ({ ...k, adernPruefung: mitMessung(k, pin, w, AM) }), c)
const gekreuzt = kabel([
  { pin: '1', pinB: '3', signal: 'TX' },
  { pin: '2', pinB: '4', signal: 'RX' },
])

describe('Abnahmetest aus dem Issue', () => {
  it('A1→B3 und A2→B4 besteht bei entsprechender Messung', () => {
    expect(pruefErgebnis(gekreuzt)).toBeNull()
    expect(pruefErgebnis(miss(gekreuzt, { 1: '3', 2: '4' }))).toBe('bestanden')
  })

  it('A1→B1 ist eine Abweichung, auch wenn noch Adern fehlen', () => {
    const c = miss(gekreuzt, { 1: '1' })
    expect(pruefListe(c).map((z) => z.ergebnis)).toEqual(['abweichung', 'offen'])
    expect(pruefErgebnis(c)).toBe('abweichung')
  })

  it('eine ausgelassene Ader ergibt „unvollständig“', () => {
    expect(pruefErgebnis(miss(gekreuzt, { 1: '3' }))).toBe('unvollstaendig')
  })

  it('nach dem Öffnen sind die Einträge noch da', () => {
    const c = { ...miss(gekreuzt, { 1: '3', 2: '4' }), fromEquipmentId: 'a', fromPortId: 'a1', toEquipmentId: 'b', toPortId: 'b1' }
    const geraet = (id: string) => ({ id, name: id, category: 'Video', inputs: [], outputs: [{ id: `${id}1`, name: 'P', type: 'BNC', connectorType: 'BNC' }], x: 0, y: 0, width: 200, height: 100 })
    const p = { ...useProjectStore.getState().project, equipment: [geraet('a'), geraet('b')], cables: [c] }
    useProjectStore.getState().loadProject(JSON.parse(JSON.stringify(p)))
    const geladen = useProjectStore.getState().project.cables[0]
    expect(geladen.adernPruefung).toEqual(c.adernPruefung)
    expect(pruefErgebnis(geladen)).toBe('bestanden')
  })
})

describe('Sonderfälle', () => {
  it('Mehrfachverbindung braucht genau alle Gegenpins', () => {
    const c = kabel([{ pin: '1', pinB: '1' }, { pin: '1', pinB: '5' }])
    expect(pruefListe(c)).toHaveLength(1)
    expect(pruefErgebnis(miss(c, { 1: '5, 1' }))).toBe('bestanden')
    expect(pruefErgebnis(miss(c, { 1: '1' }))).toBe('abweichung')
  })

  it('absichtlich frei: „offen“ stimmt, eine Verbindung ist die Abweichung', () => {
    const c = kabel([{ pin: '4', pinB: '-' }])
    expect(pruefErgebnis(miss(c, { 4: 'offen' }))).toBe('bestanden')
    expect(pruefErgebnis(miss(c, { 4: '4' }))).toBe('abweichung')
    expect(pruefErgebnis(miss(kabel([{ pin: '1' }]), { 1: 'offen' }))).toBe('abweichung')
  })

  it('bloße Trennzeichen gelten nie als explizit offen gemessen', () => {
    const c = kabel([{ pin: '4', pinB: '-' }])
    expect(pruefErgebnis(miss(c, { 4: ', / ; +' }))).toBe('unvollstaendig')
  })

  it('frei benannte Pins werden ohne geerbte Objekteigenschaften gelesen', () => {
    const c = kabel([{ pin: '__proto__', pinB: '7' }])
    expect(pruefListe(c)[0].ist).toBe('')
    expect(pruefErgebnis(miss(c, { ['__proto__']: '7' }))).toBe('bestanden')
  })

  it('unbekannte Belegung wird nicht beurteilt und nie bestanden', () => {
    const c = miss(kabel([{ pin: '1' }, { pin: '2', pinB: '?' }]), { 1: '1', 2: '7' })
    expect(pruefListe(c)[1].ergebnis).toBe('unbekannt')
    expect(pruefErgebnis(c)).toBe('unvollstaendig')
  })

  it('geänderte Belegung verlangt eine neue Prüfung und nimmt alte Werte nicht mit', () => {
    const alt = miss(gekreuzt, { 1: '3', 2: '4' })
    const neu = { ...alt, belegung: { zeilen: [{ pin: '1', pinB: '3', signal: 'TX' }, { pin: '2', pinB: '5', signal: 'RX' }] } }
    expect(pruefErgebnis(neu)).toBe('veraltet')
    expect(mitMessung(neu, '1', '3', AM)!.gemessen).toEqual({ 1: '3' })
  })

  it('ein kopiertes Kabel ist nicht geprüft', () => {
    expect(pruefErgebnis({ ...miss(gekreuzt, { 1: '3', 2: '4' }), id: 'k2' })).toBeNull()
  })

  it('letzten Eintrag löschen entfernt die Prüfung', () => {
    expect(mitMessung(miss(gekreuzt, { 1: '3' }), '1', ' ', AM)).toBeUndefined()
  })
})

it('das Blatt nennt Kabel, Datum, Sollwert und Ergebnis', () => {
  const html = pruefblattHtml({ cable: miss(gekreuzt, { 1: '1' }), von: 'Pult', nach: 'Rack' }, (_k, f) => f)
  for (const s of ['ST-07', '2026-12-22', 'Pult', 'Rack', 'Deviation from the plan', 'not measured']) expect(html).toContain(s)
  expect(html).toMatch(/Pinout state [0-9A-F]{8}/)
})
