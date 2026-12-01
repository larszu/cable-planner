// #1356 — Notizen am Ort: Store, Telefon-Rueckweg, Maengelliste, 3D, IFC-Grundflaeche.
import { beforeEach, describe, expect, it } from 'vitest'
import type { CablePlannerProject } from '../src/renderer/types/project'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import { maengel } from '../src/renderer/lib/abnahme'
import { gebaeudeSzene } from '../src/renderer/lib/gebaeudeSzene'
import { ifcInsProjekt } from '../src/renderer/lib/ifc/ifcInsProjekt'
import { notizOrt } from '../src/renderer/lib/notizen'

const geraet = (id: string, x: number): EquipmentItem =>
  ({ id, name: id.toUpperCase(), category: 'Sonstiges', inputs: [], outputs: [], x, y: 20, width: 40, height: 20 }) as unknown as EquipmentItem

const projekt = (over: Partial<CablePlannerProject> = {}): CablePlannerProject =>
  ({
    metadata: { name: 'Haus', description: '', createdAt: '', updatedAt: '' },
    equipment: [geraet('a', 0), geraet('b', 200)],
    cables: [{ id: 'k1', fromEquipmentId: 'a', toEquipmentId: 'b', name: 'K1' }],
    locations: [{ id: 'r', name: 'Regie', x: 0, y: 0, width: 400, height: 200, color: '#fff', floor: 'OG' }],
    floors: [{ name: 'OG', elevationM: 4 }],
    canvasState: { x: 0, y: 0, zoom: 1 },
    ...over,
  }) as unknown as CablePlannerProject

describe('notizOrt', () => {
  const p = projekt()
  it('eigene Stelle vor Geraet, Kabelmitte, Raummitte', () => {
    expect(notizOrt({ zeigtAuf: { punkt: { x: 5, y: 6 }, equipmentId: 'a' } }, p)).toEqual({ x: 5, y: 6 })
    expect(notizOrt({ zeigtAuf: { equipmentId: 'a' } }, p)).toEqual({ x: 20, y: 30 })
    expect(notizOrt({ zeigtAuf: { cableId: 'k1' } }, p)).toEqual({ x: 120, y: 30 })
    expect(notizOrt({ zeigtAuf: { locationId: 'r' } }, p)).toEqual({ x: 200, y: 100 })
    expect(notizOrt({ zeigtAuf: { equipmentId: 'weg' } }, p)).toBeUndefined()
  })
})

describe('notizSlice und Telefon-Rueckweg', () => {
  beforeEach(async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    useProjectStore.getState().loadProject(projekt())
  })

  it('anlegen, aendern, Status ueberholt den BCF-Wortlaut, loeschen laesst die Fotos beim Projekt', async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    const s = () => useProjectStore.getState()
    const id = s().addNotiz({ zeigtAuf: { equipmentId: 'a' } })
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    s().updateNotiz(id, { titel: 'Dose fehlt', bcf: { typ: 'Clash', status: 'Resolved' } })
    s().updateNotiz(id, { status: 'erledigt' })
    expect(s().project.notizen![0]).toMatchObject({ titel: 'Dose fehlt', status: 'erledigt', bcf: { typ: 'Clash' } })
    expect(s().project.notizen![0].bcf).not.toHaveProperty('status')
    s().updateNotiz(id, { titel: '' })
    expect(s().project.notizen![0]).not.toHaveProperty('titel')

    s().addFoto({ id: 'f1', dataUri: 'data:image/jpeg;base64,', breite: 1, hoehe: 1, bytes: 1, zeigtAuf: { notizId: id }, quelle: 'planer', hinzugefuegtAm: '' })
    s().removeNotiz(id)
    expect(s().project.notizen).toEqual([])
    expect(s().project.fotos![0]).not.toHaveProperty('zeigtAuf')
  })

  it('ein uebernommenes Problem vom Telefon wird zur offenen Notiz am Geraet; Abhaken vom Telefon erledigt sie', async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    const s = () => useProjectStore.getState()
    s().addPendingChange({ author: 'Tom', source: 'mobile', kind: 'issue', summary: 'Stecker locker', target: { type: 'equipment', id: 'b', name: 'B' } })
    expect(s().applyPendingChange(s().project.pendingChanges![0].id)).toBe(true)
    const n = s().project.notizen![0]
    expect(n).toMatchObject({ titel: 'Stecker locker', von: 'Tom', zeigtAuf: { equipmentId: 'b' } })
    expect(n.status).toBeUndefined()

    s().addPendingChange({ source: 'mobile', kind: 'notiz-erledigt', summary: 'Done', patch: { notizId: n.id } })
    s().applyPendingChange(s().project.pendingChanges![0].id)
    expect(s().project.notizen![0].status).toBe('erledigt')
  })
})

describe('Maengelliste und 3D', () => {
  const p = projekt({
    notizen: [
      { id: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b', titel: 'Tank fehlt', angelegtAm: '2026-12-01T09:00:00Z', von: 'L', zeigtAuf: { locationId: 'r' } },
      { id: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', titel: 'alt', angelegtAm: '', status: 'erledigt', zeigtAuf: { punkt: { x: 10, y: 10 } } },
    ],
  })

  it('nur offene Notizen stehen in der Maengelliste, mit Raum', () => {
    const m = maengel(p).filter((x) => x.schluessel.startsWith('n:'))
    expect(m).toEqual([
      expect.objectContaining({ art: 'meldung', betrifft: 'Regie', gemeldet: '2026-12-01', von: 'L', beschreibung: { typ: 'meldung', text: 'Tank fehlt' } }),
    ])
  })

  it('jede Notiz steht als Nadel auf dem Boden ihrer Etage; ein verborgener Raum verbirgt sie', () => {
    const daten = { equipment: p.equipment, cables: p.cables, locations: p.locations!, floors: p.floors!, notizen: p.notizen }
    const sz = gebaeudeSzene(daten, { metersPer100px: 1, geschosshoeheM: 4 })
    expect(sz.notizen).toHaveLength(2)
    expect(sz.notizen[0]).toMatchObject({ offen: true, pos: { x: 2, y: 5.6, z: 1 } })
    expect(sz.notizen[1].offen).toBe(false)
    const verborgen = gebaeudeSzene(daten, { metersPer100px: 1, geschosshoeheM: 4, verborgeneRahmen: new Set(['r']) })
    expect(verborgen.notizen).toHaveLength(0)
  })
})

describe('IFC-Grundflaeche am Rahmen', () => {
  const g = {
    schema: 'IFC4',
    etagen: [{ name: 'EG', elevationM: 0 }],
    raeume: [{ name: 'Saal', etage: 'EG', guid: 'G1', minX: 10, maxX: 20, minZ: -30, maxZ: -25 }],
    ohneGeometrie: [],
  }
  it('neuer Rahmen traegt die Flaeche in IFC-Achsen (Y nach Norden = -z)', () => {
    const e = ifcInsProjekt(g, {}, 1)
    expect(e.neueRahmen[0].ifcBox).toEqual({ minX: 10, maxX: 20, minY: 25, maxY: 30 })
  })
  it('ein schon importierter Rahmen ohne Flaeche bekommt sie beim zweiten Import nachgetragen', () => {
    const vorhanden = { id: 'x', name: 'Saal', x: 0, y: 0, width: 1000, height: 500, color: '#fff', ifcGuid: 'G1' }
    const e = ifcInsProjekt(g, { locations: [vorhanden] }, 1)
    expect(e.neueRahmen).toEqual([])
    expect(e.ergaenzt).toEqual([{ id: 'x', ifcBox: { minX: 10, maxX: 20, minY: 25, maxY: 30 } }])
  })
})
