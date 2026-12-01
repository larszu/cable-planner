import { describe, expect, it } from 'vitest'
import {
  umbauCsv,
  umbauListe,
  umbauStaende,
  umbauStarten,
  umbauTabelle,
  umbauUebernehmen,
  umbauUmschalten,
  umbauVerwerfen,
  umbauZaehlung,
} from '../src/renderer/lib/umbau'
import { planDiff } from '../src/renderer/lib/planDiff'
import { planFingerprint } from '../src/renderer/lib/documentStamp'
import type { CablePlannerProject } from '../src/renderer/types/project'
import type { Cable } from '../src/renderer/types/cable'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import type { LocationFrame } from '../src/renderer/types/location'

// #1382 — Ist/Soll über die vorhandenen Revisionen, Umbauliste aus planDiff.

const eq = (id: string, name: string, x = 0, y = 0): EquipmentItem =>
  ({
    id,
    name,
    category: 'Sonstiges',
    inputs: [
      { id: `${id}-in1`, name: 'IN 1', type: 'port', connectorType: 'BNC' },
      { id: `${id}-in2`, name: 'IN 2', type: 'port', connectorType: 'BNC' },
    ],
    outputs: [{ id: `${id}-out`, name: 'OUT 1', type: 'port', connectorType: 'BNC' }],
    x,
    y,
    width: 100,
    height: 50,
  }) as unknown as EquipmentItem

const kabel = (id: string, from: string, to: string, toPort = `${to}-in1`, over: Partial<Cable> = {}): Cable =>
  ({
    id,
    name: '',
    type: 'SDI',
    length: 10,
    color: '#fff',
    fromEquipmentId: from,
    fromPortId: `${from}-out`,
    toEquipmentId: to,
    toPortId: toPort,
    notes: '',
    ...over,
  }) as Cable

const raum = (id: string, name: string, x: number): LocationFrame =>
  ({ id, name, x, y: 0, width: 1000, height: 1000, color: '#888' }) as LocationFrame

// Zwei Räume nebeneinander: Regie (x 0–1000), Studio (x 2000–3000).
const plan = (over: Partial<CablePlannerProject> = {}): CablePlannerProject =>
  ({
    metadata: { name: 'Saal', description: '', createdAt: '', updatedAt: '' },
    equipment: [eq('cam', 'Kamera 1', 2100, 100), eq('mix', 'Mischer', 100, 100), eq('mon', 'Monitor', 300, 100)],
    cables: [kabel('k1', 'cam', 'mix'), kabel('k2', 'mix', 'mon')],
    locations: [raum('regie', 'Regie', 0), raum('studio', 'Studio', 2000)],
    canvasState: { x: 0, y: 0, zoom: 1 },
    revisions: [],
    ...over,
  }) as CablePlannerProject

let n = 0
const opts = () => ({ now: '2026-12-01T10:00:00.000Z', neueId: () => `id-${++n}` })

describe('Ist/Soll über Revisionen', () => {
  it('legt Ist und Soll als zwei Revisionen an; der offene Plan ist das Soll', () => {
    const p = umbauStarten(plan(), opts())
    expect(p.umbau?.offen).toBe('soll')
    const stages = (p.revisions ?? []).map((r) => r.stage)
    expect(stages).toEqual(['ist', 'soll'])
    // Snapshots tragen weder Revisionen noch Zeiger (kein rekursives Wachstum).
    for (const r of p.revisions ?? []) {
      expect('revisions' in r.snapshot).toBe(false)
      expect('umbau' in r.snapshot).toBe(false)
    }
    const s = umbauStaende(p)!
    expect(planDiff(s.ist, s.soll).entities).toEqual([])
  })

  it('startet keinen zweiten Umbau über einen laufenden', () => {
    const p = umbauStarten(plan(), opts())
    expect(umbauStarten(p, opts())).toBe(p)
  })

  it('merkt sich den Raum nur, wenn es ihn gibt', () => {
    expect(umbauStarten(plan(), { ...opts(), locationId: 'regie' }).umbau?.locationId).toBe('regie')
    expect(umbauStarten(plan(), { ...opts(), locationId: 'weg' }).umbau?.locationId).toBeUndefined()
  })

  it('schaltet hin und her, ohne eine Bearbeitung zu verlieren', () => {
    let p = umbauStarten(plan(), opts())
    // Im Soll: Monitor entfällt.
    p = { ...p, equipment: p.equipment.filter((e) => e.id !== 'mon'), cables: p.cables.filter((c) => c.id !== 'k2') }
    p = umbauUmschalten(p, 'ist')
    expect(p.umbau?.offen).toBe('ist')
    expect(p.equipment.map((e) => e.id)).toContain('mon')
    // Im Ist eine Korrektur, die vor Ort gefunden wurde.
    p = { ...p, equipment: p.equipment.map((e) => (e.id === 'mix' ? { ...e, name: 'Mischer alt' } : e)) }
    p = umbauUmschalten(p, 'soll')
    expect(p.equipment.map((e) => e.id)).not.toContain('mon')
    const s = umbauStaende(p)!
    expect(s.ist.equipment.find((e) => e.id === 'mix')?.name).toBe('Mischer alt')
    expect(s.soll.equipment.find((e) => e.id === 'mon')).toBeUndefined()
  })

  it('Soll übernehmen: Soll bleibt Plan, wird As-Built, altes Ist bleibt Historie', () => {
    let p = umbauStarten(plan(), opts())
    p = { ...p, cables: [...p.cables, kabel('k3', 'cam', 'mix', 'mix-in2')] }
    p = umbauUmschalten(p, 'ist')
    const fertig = umbauUebernehmen(p, opts())
    expect(fertig.umbau).toBeUndefined()
    expect(fertig.cables.map((c) => c.id)).toContain('k3')
    const revs = fertig.revisions ?? []
    expect(revs.some((r) => r.stage)).toBe(false)
    expect(revs).toHaveLength(2)
    expect(revs[0].label).toContain('vor Umbau')
    expect(revs[1].asBuilt).toBe(true)
    expect(revs[1].snapshot.cables.map((c) => c.id)).toContain('k3')
    expect(fertig.metadata.revision).toContain('As-Built')
  })

  it('Verwerfen: zurück zum Ist, beide Arbeitsrevisionen weg', () => {
    const vorher = plan({ revisions: [] })
    let p = umbauStarten(vorher, opts())
    p = { ...p, equipment: [] }
    const zurueck = umbauVerwerfen(p)
    expect(zurueck.umbau).toBeUndefined()
    expect(zurueck.revisions).toEqual([])
    expect(zurueck.equipment.map((e) => e.id)).toEqual(['cam', 'mix', 'mon'])
  })
})

describe('Umbauliste', () => {
  const ist = plan()

  it('ordnet Ab- und Zugang, Umstecken und Umziehen den Handgriffen zu', () => {
    const soll = plan({
      equipment: [
        eq('cam', 'Kamera 1', 2100, 100),
        eq('mix', 'Mischer', 100, 100),
        // Monitor zieht ins Studio.
        eq('mon', 'Monitor', 2300, 100),
        eq('rec', 'Recorder', 500, 100),
      ],
      cables: [
        // k1 auf einen anderen Eingang umgesteckt (gleiche id = im Canvas umgezogen).
        kabel('k1', 'cam', 'mix', 'mix-in2'),
        kabel('k2', 'mix', 'mon'),
        kabel('k4', 'mix', 'rec'),
      ],
    })
    const liste = umbauListe(ist, soll)
    const z = umbauZaehlung(liste)
    expect(z).toEqual({ abbau: 0, neu: 2, umstecken: 1, umziehen: 1, aendern: 0 })
    const umstecken = liste.find((s) => s.aktion === 'umstecken')!
    expect(umstecken.vorher).toBe('Kamera 1 · OUT 1 → Mischer · IN 1')
    expect(umstecken.nachher).toBe('Kamera 1 · OUT 1 → Mischer · IN 2')
    const umziehen = liste.find((s) => s.aktion === 'umziehen')!
    expect([umziehen.vorher, umziehen.nachher]).toEqual(['Regie', 'Studio'])
  })

  it('verschiebt nichts in die Liste, was nur Darstellung ist', () => {
    // Monitor im selben Raum zurechtgerückt: keine Arbeit.
    const soll = plan({
      equipment: [eq('cam', 'Kamera 1', 2100, 100), eq('mix', 'Mischer', 100, 100), eq('mon', 'Monitor', 600, 400)],
    })
    expect(umbauListe(ist, soll)).toEqual([])
  })

  it('verschweigt inhaltliche Änderungen nicht, die kein Handgriff sind', () => {
    const soll = plan({ cables: [kabel('k1', 'cam', 'mix', 'mix-in1', { length: 25 }), kabel('k2', 'mix', 'mon')] })
    const liste = umbauListe(ist, soll)
    expect(liste).toHaveLength(1)
    expect(liste[0]).toMatchObject({ aktion: 'aendern', vorher: 'length: 10', nachher: 'length: 25' })
  })

  it('macht aus „fehlt“ → false keinen Schritt (reconnectCable setzt bidirectional)', () => {
    const soll = plan({
      cables: [kabel('k1', 'cam', 'mix', 'mix-in2', { bidirectional: false } as Partial<Cable>), kabel('k2', 'mix', 'mon')],
    })
    expect(umbauListe(ist, soll).map((s) => s.aktion)).toEqual(['umstecken'])
  })

  it('nimmt Abbau mit dem Weg aus dem Ist auf', () => {
    const soll = plan({ equipment: ist.equipment.filter((e) => e.id !== 'mon'), cables: [ist.cables[0]] })
    const liste = umbauListe(ist, soll)
    expect(liste.map((s) => [s.aktion, s.art, s.label])).toEqual([
      ['abbau', 'cable', expect.any(String)],
      ['abbau', 'equipment', 'Monitor'],
    ])
    expect(liste[0].vorher).toBe('Mischer · OUT 1 → Monitor · IN 1')
  })

  it('beschränkt sich beim Raum auf dessen Geräte und Kabel mit einem Ende dort', () => {
    const soll = plan({
      equipment: [eq('cam', 'Kamera 2', 2100, 100), eq('mix', 'Mischer', 100, 100)],
      cables: [kabel('k1', 'cam', 'mix')],
    })
    // Studio: Kamera umbenannt (Ändern) und k1 hat ein Ende dort, ist aber unverändert.
    const studio = umbauListe(ist, soll, 'studio')
    expect(studio.map((s) => s.label)).toEqual(['Kamera 2'])
    // Regie: Monitor und k2 entfallen, die Kamera steht nicht dort.
    const regie = umbauListe(ist, soll, 'regie')
    expect(regie.every((s) => s.aktion === 'abbau')).toBe(true)
    expect(regie).toHaveLength(2)
  })

  it('trägt beide Stände auf dem Blatt und schreibt kanonisches Deutsch', () => {
    const soll = plan({ equipment: [...ist.equipment, eq('rec', 'Recorder', 500, 100)] })
    const t = umbauTabelle(ist, soll)
    expect(t.headers).toEqual(['Schritt', 'Art', 'Objekt', 'Raum', 'Vorher', 'Nachher'])
    expect(t.rows[0]).toEqual(['Stand', 'Ist', planFingerprint(ist), '', '', ''])
    expect(t.rows[1]).toEqual(['Stand', 'Soll', planFingerprint(soll), '', '', ''])
    expect(t.rows[2]).toEqual(['Neu', 'Gerät', 'Recorder', 'Regie', '', 'Regie'])
    expect(umbauCsv(ist, soll)).toContain('Recorder')
  })

  it('zeigt bei Zugangsdaten nur das Feld, nie den Wert', () => {
    const soll = plan({
      equipment: ist.equipment.map((e) => (e.id === 'mix' ? ({ ...e, password: 'geheim' } as EquipmentItem) : e)),
    })
    const liste = umbauListe(ist, soll)
    expect(JSON.stringify(liste)).not.toContain('geheim')
    expect(liste[0]).toMatchObject({ aktion: 'aendern', vorher: 'password', nachher: 'password' })
  })
})
