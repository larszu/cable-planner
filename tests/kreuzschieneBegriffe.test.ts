import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BLACKMAGIC_CATALOG } from '../src/renderer/lib/blackmagicCatalog'
import { readAtemProfileXml } from '../src/renderer/lib/atemProfileXml'
import { atemEmuTopology, videohubEmuTopology, videohubEmuValues, videohubPatchFromEmu } from '../src/renderer/lib/emulatorState'
import { buildNmosExport } from '../src/renderer/lib/nmos'
import {
  applySalvo,
  applyTiePath,
  bundleSourceOf,
  buildInnerMatrix,
  canDisconnect,
  composeSource,
  findTiePath,
  levelAddress,
  levelFormat,
  levelSize,
  normaliseSwitching,
  releaseTiePath,
  routeBundle,
  routerMatrixOf,
  routerPatch,
  setCrosspoint,
  setLock,
  switchingProfileFor,
  take,
  tieLinesOf,
  type MatrixState,
  type SwitchingProfile,
} from '../src/renderer/lib/switching'
import { allRoutes } from '../src/renderer/lib/switching/internalMatrix'
import { simFrom } from '../src/renderer/lib/switching/simulation'
import type { Cable } from '../src/renderer/types/cable'
import type { EquipmentItem, Port } from '../src/renderer/types/equipment'
import type { CablePlannerProject } from '../src/renderer/types/project'

// #1240 — Kreuzschiene mit den gaengigen Begriffen grosser Anlagen: Ebenen
// mit Matrix-/Ebenennummer und eigener Groesse, Lock/Protect mit Besitzer und
// je Ebene, Trennen als Faehigkeit, Kandidatenlisten, virtuelle Buendel,
// Monitor-Ausgaenge, Tie-Lines. Dazu die abgeleiteten Quellen des Mischers.

const profile: SwitchingProfile = {
  role: 'router',
  manufacturerUrl: 'https://example.invalid',
  blocks: { inputs: 8 },
  outputs: 8,
  levels: [
    { id: 'video', label: 'Video', matrix: 0, level: 0 },
    { id: 'a1', label: 'Audio 1', level: 1, inputs: 16, outputs: 4, format: 'audio' },
    { id: 'tc', label: 'Timecode' },
  ],
  features: { locks: true, protects: true, disconnect: false },
}
const leer: MatrixState = { levels: {}, pending: {}, locks: {} }

describe('Ebenen: Adresse, Groesse, Signalart', () => {
  it('Profil nennt Matrix und Ebene; fehlt sie, gilt der Planer-Eintrag', () => {
    expect(levelAddress(profile, undefined, 'video')).toEqual({ matrix: 0, level: 0 })
    expect(levelAddress(profile, { levelAddress: { a1: { matrix: 2, level: 9 } } }, 'a1')).toEqual({ matrix: 2, level: 1 })
    expect(levelAddress(profile, { levelAddress: { tc: { matrix: 1, level: 3 } } }, 'tc')).toEqual({ matrix: 1, level: 3 })
    expect(levelAddress(profile, undefined, 'tc')).toEqual({})
  })
  it('Groesse je Ebene, sonst die der Kreuzschiene', () => {
    expect(levelSize(profile, 'a1')).toEqual({ inputs: 16, outputs: 4 })
    expect(levelSize(profile, 'video')).toEqual({ inputs: 8, outputs: 8 })
  })
  it('Signalart: ausdruecklich oder Video fuer die Ebene video', () => {
    expect(levelFormat(profile, 'a1')).toBe('audio')
    expect(levelFormat(profile, 'video')).toBe('video')
    expect(levelFormat(profile, 'tc')).toBeUndefined()
  })
})

describe('Sperren mit Besitzer und je Ebene', () => {
  it('Lock haelt jeden ab, auch den Besitzer; Protect nur die anderen', () => {
    let s = setLock(leer, 'o1', { kind: 'lock' }, { by: 'pult-a' }).state
    s = setLock(s, 'o2', { kind: 'protect' }, { by: 'pult-a' }).state
    expect(setCrosspoint(s, profile, { dest: 'o1', source: 'i1', level: 'all', by: 'pult-a' }).refused).toBe('locked')
    expect(setCrosspoint(s, profile, { dest: 'o2', source: 'i1', level: 'all', by: 'pult-b' }).refused).toBe('protected')
    expect(setCrosspoint(s, profile, { dest: 'o2', source: 'i1', level: 'all', by: 'pult-a' }).refused).toBeUndefined()
  })
  it('eine Sperre nur auf einer Ebene laesst die anderen frei', () => {
    const s = setLock(leer, 'o1', { kind: 'lock', levels: ['a1'] }).state
    expect(setCrosspoint(s, profile, { dest: 'o1', source: 'i1', level: 'video' }).refused).toBeUndefined()
    expect(setCrosspoint(s, profile, { dest: 'o1', source: 'i1', level: 'a1' }).refused).toBe('locked')
    expect(setCrosspoint(s, profile, { dest: 'o1', source: 'i1', level: 'all' }).refused).toBe('locked')
  })
  it('nur der Besitzer loest eine Sperre, ausser mit Erzwingen', () => {
    const s = setLock(leer, 'o1', { kind: 'protect' }, { by: 'pult-a' }).state
    expect(setLock(s, 'o1', null, { by: 'pult-b' }).refused).toBe('owned-by-other')
    expect(setLock(s, 'o1', null, { by: 'pult-b', force: true }).state.locks).toEqual({})
    expect(setLock(s, 'o1', null, { by: 'pult-a' }).state.locks).toEqual({})
  })
  it('Take und Salvo pruefen dieselbe Regel wie der einzelne Kreuzpunkt', () => {
    const s: MatrixState = {
      ...leer,
      locks: { o1: { kind: 'protect', owner: 'pult-a' } },
      pending: { video: { o1: 'i2', o2: 'i3' } },
    }
    expect(take(s, 'pult-a').refused).toEqual([])
    expect(take(s, 'pult-b').refused).toEqual(['o1'])
    const salvo = { id: 's', name: 'S', crosspoints: { video: { o1: 'i4' } } }
    expect(applySalvo(s, salvo, false, 'pult-a').refused).toEqual([])
    expect(applySalvo(s, salvo, false, 'pult-b').refused).toEqual(['o1'])
  })
  it('alte Sperren ohne Besitzer werden beim Laden zu Sperren des Plans', () => {
    const d = { id: 'r', name: 'R', inputs: [], outputs: [] } as unknown as EquipmentItem
    const s = normaliseSwitching(d, {
      locks: { a: 'lock', b: 'protect', c: { kind: 'protect', owner: 'pult-a', levels: ['a1', 3] }, d: { kind: 'x' } },
    })
    expect(s?.locks).toEqual({
      a: { kind: 'lock', owner: 'plan' },
      b: { kind: 'protect', owner: 'plan' },
      c: { kind: 'protect', owner: 'pult-a', levels: ['a1'] },
    })
    // Der Plan schaltet sein altes „protect“ weiter, ein Pult nicht.
    const m: MatrixState = { ...leer, locks: s!.locks! }
    expect(setCrosspoint(m, profile, { dest: 'b', source: 'i1', level: 'video' }).refused).toBeUndefined()
    expect(setCrosspoint(m, profile, { dest: 'b', source: 'i1', level: 'video', by: 'pult-a' }).refused).toBe('protected')
  })
})

describe('Trennen, Kandidaten, Buendel', () => {
  it('ohne Trennen bleibt jede Quelle stehen', () => {
    const s = setCrosspoint(leer, profile, { dest: 'o1', source: 'i1', level: 'video' }).state
    expect(canDisconnect(profile)).toBe(false)
    expect(setCrosspoint(s, profile, { dest: 'o1', level: 'video' }).refused).toBe('no-disconnect')
    expect(canDisconnect({ ...profile, features: {} })).toBe(true)
  })
  it('die Kandidatenliste begrenzt die Quellen eines Ziels', () => {
    const s: MatrixState = { ...leer, candidates: { o1: ['i1', 'v-cam'] } }
    expect(setCrosspoint(s, profile, { dest: 'o1', source: 'i2', level: 'video' }).refused).toBe('not-candidate')
    expect(setCrosspoint(s, profile, { dest: 'o1', source: 'i1', level: 'video' }).refused).toBeUndefined()
    expect(setCrosspoint(s, profile, { dest: 'o2', source: 'i2', level: 'video' }).refused).toBeUndefined()
  })
  it('ein Buendel schaltet jede Ebene, auf der Quelle und Ziel ein Mitglied haben', () => {
    const s: MatrixState = {
      ...leer,
      virtualSources: [{ id: 'v-cam', name: 'Kamera 1', members: { video: 'i3', a1: 'i11' } }],
      virtualDests: [{ id: 'v-mon', name: 'Regie', members: { video: 'o2', a1: 'o4', tc: 'o7' } }],
      candidates: { o2: ['v-cam'] },
    }
    const r = routeBundle(s, profile, { source: 'v-cam', dest: 'v-mon' })
    expect(r.refused).toBeUndefined()
    expect(r.levels).toEqual(['video', 'a1'])
    expect(r.state.levels).toEqual({ video: { o2: 'i3' }, a1: { o4: 'i11' } })
    expect(bundleSourceOf(r.state, 'v-mon')).toBe('v-cam')
    // Eine Sperre auf einem Mitglied verweigert das ganze Buendel.
    const gesperrt = { ...s, locks: { o4: { kind: 'lock' as const, owner: 'plan' } } }
    const g = routeBundle(gesperrt, profile, { source: 'v-cam', dest: 'v-mon' })
    expect(g.refused).toBe('locked')
    expect(g.state).toBe(gesperrt)
  })
})

// ─── Geraete ──────────────────────────────────────────────────────────

const catalog = (name: string, id: string): EquipmentItem => {
  const e = BLACKMAGIC_CATALOG.find((x) => x.template.name === name)
  if (!e) throw new Error(name)
  const t = e.template
  return {
    id,
    name: t.name,
    category: t.category,
    x: 0,
    y: 0,
    deviceTypeId: e.deviceTypeId,
    inputs: (t.inputs ?? []).map((p, i) => ({ ...p, id: `${id}-in-${i}` })),
    outputs: (t.outputs ?? []).map((p, i) => ({ ...p, id: `${id}-out-${i}` })),
  } as unknown as EquipmentItem
}

describe('Monitor-Ausgaenge', () => {
  const vh0 = catalog('Blackmagic Smart Videohub 20x20', 'vh')
  const vh: EquipmentItem = { ...vh0, switching: { blocks: { monitorOutputs: 2 } } }

  it('eigene Ziele mon:n, eigene Tabelle, Video bleibt unberuehrt', () => {
    const r = setCrosspoint(routerMatrixOf(vh), switchingProfileFor(vh), { dest: 'mon:1', source: 'vh-in-4', level: 'all' })
    const e = { ...vh, ...routerPatch(vh, r.state) }
    expect(e.switching?.monitor).toEqual({ 'mon:1': 'vh-in-4' })
    expect(routerMatrixOf(e).levels.video).toEqual({})
    expect(normaliseSwitching(e, e.switching)?.monitor).toEqual({ 'mon:1': 'vh-in-4' })
  })
  it('der Emulator bekommt Zahl, Routing und Sperren; ein Pult schaltet zurueck in den Plan', () => {
    const e: EquipmentItem = { ...vh, switching: { ...vh.switching, monitor: { 'mon:2': 'vh-in-1' }, locks: { 'mon:1': { kind: 'protect', owner: 'plan' } } } }
    expect(videohubEmuTopology(e).monitorOutputs).toBe(2)
    const v = videohubEmuValues(e)
    expect(v['mon.1']).toBe(1)
    expect(v['monlock.0']).toBe(true)
    expect(v['monlock.1']).toBe(false)
    const p = videohubPatchFromEmu(e, { 'mon.1': 6, 'mon.5': 1 })
    expect(p.switching?.monitor).toEqual({ 'mon:2': 'vh-in-6' })
    expect(videohubEmuTopology(vh0).monitorOutputs).toBeUndefined()
  })
  it('Videohub-Profile koennen nicht trennen', () => {
    expect(canDisconnect(switchingProfileFor(vh0))).toBe(false)
  })
})

const port = (id: string, name: string, extra: Partial<Port> = {}): Port => ({ id, name, type: 'SDI', ...extra }) as Port
const cable = (id: string, from: [string, string], to: [string, string], standard?: Cable['standard']): Cable =>
  ({ id, name: id, type: 'sdi', color: '#000', fromEquipmentId: from[0], fromPortId: from[1], toEquipmentId: to[0], toPortId: to[1], notes: '', ...(standard ? { standard } : {}) }) as Cable
const router = (id: string, n = 3): EquipmentItem =>
  ({
    id,
    name: id.toUpperCase(),
    category: 'Router',
    x: 0,
    y: 0,
    inputs: Array.from({ length: n }, (_, i) => port(`${id}-i${i + 1}`, `IN ${i + 1}`)),
    outputs: Array.from({ length: n }, (_, i) => port(`${id}-o${i + 1}`, `OUT ${i + 1}`)),
  }) as unknown as EquipmentItem

describe('Tie-Lines', () => {
  // A -> B ueber zwei Tie-Lines, B -> C ueber eine; A -> C direkt nicht.
  const eq = [router('a'), router('b'), router('c')]
  const cables = [
    cable('t1', ['a', 'a-o1'], ['b', 'b-i1']),
    cable('t2', ['a', 'a-o2'], ['b', 'b-i2']),
    cable('t3', ['b', 'b-o1'], ['c', 'c-i1']),
  ]
  const isRouter = () => true
  const apply = (list: EquipmentItem[], patches: Record<string, Partial<EquipmentItem>>) =>
    list.map((e) => (patches[e.id] ? { ...e, ...patches[e.id] } : e))

  it('findet die Tie-Lines im Plan', () => {
    expect(tieLinesOf(eq, cables, isRouter).map((t) => t.from.port)).toEqual(['a-o1', 'a-o2', 'b-o1'])
  })
  it('sucht den kuerzesten Weg, schaltet jede Stufe und reserviert die Leitungen', () => {
    const path = findTiePath(eq, cables, { eq: 'a', port: 'a-i3' }, { eq: 'c', port: 'c-o2' }, { isRouter })!
    expect(path.hops).toEqual([
      { eq: 'a', source: 'a-i3', dest: 'a-o1' },
      { eq: 'b', source: 'b-i1', dest: 'b-o1' },
      { eq: 'c', source: 'c-i1', dest: 'c-o2' },
    ])
    const r = applyTiePath(eq, path, { eq: 'c', port: 'c-o2' })
    expect(r.refused).toBeUndefined()
    const next = apply(eq, r.patches)
    expect(routerMatrixOf(next[0]).levels.video).toEqual({ 'a-o1': 'a-i3' })
    expect(routerMatrixOf(next[2]).levels.video).toEqual({ 'c-o2': 'c-i1' })
    expect(next[0].switching?.tieLines).toEqual({ 'a-o1': { owner: 'plan', for: 'c:c-o2' } })
    expect(next[1].switching?.tieLines).toEqual({ 'b-o1': { owner: 'plan', for: 'c:c-o2' } })

    // Eine zweite Quelle nimmt die freie Tie-Line a-o2 — aber b -> c ist belegt.
    expect(findTiePath(next, cables, { eq: 'a', port: 'a-i1' }, { eq: 'c', port: 'c-o3' }, { isRouter })).toBeNull()
    // Nach B kommt sie ueber die zweite Leitung.
    expect(findTiePath(next, cables, { eq: 'a', port: 'a-i1' }, { eq: 'b', port: 'b-o3' }, { isRouter })?.ties).toEqual([{ eq: 'a', port: 'a-o2' }])
    // Dieselbe Quelle auf ein zweites Ziel teilt sich die belegte Leitung.
    expect(findTiePath(next, cables, { eq: 'a', port: 'a-i3' }, { eq: 'c', port: 'c-o3' }, { isRouter })?.ties).toHaveLength(2)
    // Ein anderer Besitzer teilt nicht.
    expect(findTiePath(next, cables, { eq: 'a', port: 'a-i3' }, { eq: 'c', port: 'c-o3' }, { isRouter, by: 'pult-b' })).toBeNull()

    // Freigeben macht die Leitungen wieder frei.
    const frei = apply(next, releaseTiePath(next, { eq: 'c', port: 'c-o2' }))
    expect(frei.every((e) => !e.switching?.tieLines)).toBe(true)
    expect(findTiePath(frei, cables, { eq: 'a', port: 'a-i1' }, { eq: 'c', port: 'c-o3' }, { isRouter })).not.toBeNull()
  })
  it('ein gesperrter Ausgang ist keine freie Tie-Line', () => {
    const locked = eq.map((e) => (e.id === 'b' ? { ...e, switching: { locks: { 'b-o1': { kind: 'lock' as const, owner: 'x' } } } } : e))
    expect(findTiePath(locked, cables, { eq: 'a', port: 'a-i1' }, { eq: 'c', port: 'c-o1' }, { isRouter })).toBeNull()
  })
})

describe('Mischer: abgeleitete Quellen', () => {
  const XML = readFileSync(resolve(__dirname, 'fixtures/atem/setup-2me.xml'), 'utf8')
  const d0 = catalog('Blackmagic ATEM 2 M/E Constellation HD', 'atem')

  it('M/E-Vorschau und Mediaplayer-Key gibt es immer, Clean Feed und Masken aus der Datei', () => {
    const m = buildInnerMatrix(d0, switchingProfileFor(d0), undefined)
    expect(m.byId.get('pvw:me:2')).toMatchObject({ kind: 'derived', tap: 'preview', sourceId: 10021, parent: 'me:2' })
    expect(m.byId.get('mpkey:1')).toMatchObject({ tap: 'mediaKey', sourceId: 3011 })
    expect(m.byId.has('cf:1')).toBe(false)
    const m2 = buildInnerMatrix(d0, switchingProfileFor(d0), { atemProfile: { rawXml: '', extraSources: [7002, 4020, 5010, 4011] } })
    expect(m2.byId.get('cf:2')?.sourceId).toBe(7002)
    expect(m2.byId.get('mask:4020')).toMatchObject({ tap: 'keyMask', index: 2 })
    expect(m2.byId.get('mask:5010')).toMatchObject({ tap: 'dskMask', index: 1 })
    expect(m2.byId.has('mask:4011')).toBe(false)
  })

  it('die Setup-Datei landet ohne unzugeordnete Vorschau, Clean Feed und MP-Key; die Heilung behaelt sie', () => {
    const r = readAtemProfileXml(d0, XML, 'setup-2me.xml')
    for (const id of [3011, 7001, 10011]) expect(r.unmapped).not.toContain(id)
    const d = { ...d0, ...r.patch }
    const healed = normaliseSwitching(d, JSON.parse(JSON.stringify(d.switching)))
    expect(healed?.routes?.['aux:3']).toBe('pvw:me:1')
    expect(healed?.routes?.['me:2/pvw']).toBe('cf:1')
    expect(healed?.atemProfile?.extraSources).toEqual([7001])
  })

  it('der Emulator meldet sie mit ihren Nummern, ohne Doppelte', () => {
    const ids = atemEmuTopology(d0).sources.map((s) => s.id)
    expect(ids).toEqual(expect.arrayContaining([3011, 3021, 10011, 10021]))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('die Simulation zeigt auf Aux die Vorschau bzw. den Clean Feed', () => {
    const state = { routes: { 'me:1/pgm': 'in:1', 'me:1/pvw': 'in:2', 'aux:1': 'pvw:me:1', 'aux:2': 'cf:1' }, atemProfile: { rawXml: '', extraSources: [7001] } }
    const d = { ...d0, switching: state }
    const matrix = buildInnerMatrix(d, switchingProfileFor(d), state)
    const input = { matrix, routes: allRoutes(d, matrix, state), sim: simFrom(state) }
    expect(composeSource(input, 'aux:1').map((o) => o.leaf)).toEqual(['in:2'])
    expect(composeSource(input, 'aux:2').map((o) => o.leaf)).toEqual(['in:1'])
  })
})

describe('NMOS: IS-05 je Ebene', () => {
  const ULTRIX = '37276fa0-ee91-4334-98e7-b9a34e97b005'
  const V = 'ST2110-20' as const
  const A = 'ST2110-30' as const
  const p = (id: string, name: string, standard: Port['standard']) => port(id, name, { standard, type: 'SFP' })
  const dev = (id: string, name: string, inputs: Port[], outputs: Port[], extra: Partial<EquipmentItem> = {}) =>
    ({ id, name, category: 'Other', x: 0, y: 0, inputs, outputs, ...extra }) as unknown as EquipmentItem
  const project = {
    metadata: { projectId: 'p-lv', name: 'Ebenen', description: '', createdAt: '', updatedAt: '' },
    equipment: [
      dev('src1', 'Quelle 1', [], [p('s1v', 'Video', V), p('s1a', 'Audio', A)]),
      dev('src2', 'Quelle 2', [], [p('s2v', 'Video', V), p('s2a', 'Audio', A)]),
      dev('rt', 'Ultrix', [p('i1', 'IN 1', V), p('i2', 'IN 2', V), p('i3', 'IN 3', A), p('i4', 'IN 4', A)], [p('o1', 'OUT 1', V), p('o2', 'OUT 2', A)], {
        deviceTypeId: ULTRIX,
        plannedCrosspoints: { o1: 'i1', o2: 'i3' },
        switching: {
          levels: { audio: { o2: 'i4' } },
          salvos: [{ id: 's', name: 'Tausch', crosspoints: { video: { o1: 'i2' }, audio: { o2: 'i3' } } }],
        },
      }),
      dev('mon', 'Monitor', [p('mv', 'IP IN', V)], []),
      dev('desk', 'Pult', [p('da', 'AES67', A)], []),
    ],
    cables: [
      cable('c1', ['src1', 's1v'], ['rt', 'i1']),
      cable('c2', ['src2', 's2v'], ['rt', 'i2']),
      cable('c3', ['src1', 's1a'], ['rt', 'i3']),
      cable('c4', ['src2', 's2a'], ['rt', 'i4']),
      cable('c5', ['rt', 'o1'], ['mon', 'mv']),
      cable('c6', ['rt', 'o2'], ['desk', 'da']),
    ],
  } as unknown as CablePlannerProject

  it('ein Audio-Receiver folgt der Audio-Ebene, ein Video-Receiver der Video-Ebene; Salvos je Ebene', () => {
    expect(levelFormat(switchingProfileFor(project.equipment[2]), 'audio')).toBe('audio')
    const out = buildNmosExport(project, new Date('2026-11-28T12:00:00Z'))
    const sender = (dev: string, label: string) =>
      out.is04.senders.find((s) => s.label === label && s.device_id === out.is04.devices.find((d) => d.label === dev)!.id)!.id
    const receiver = (dev: string) => out.is04.receivers.find((r) => r.device_id === out.is04.devices.find((d) => d.label === dev)!.id)!.id
    const senderOf = (list: { id: unknown; params: unknown }[], rx: unknown) =>
      (list.find((b) => b.id === rx)?.params as { sender_id?: string } | undefined)?.sender_id
    expect(senderOf(out.is05.bulkReceivers, receiver('Monitor'))).toBe(sender('Quelle 1', 'Video'))
    expect(senderOf(out.is05.bulkReceivers, receiver('Pult'))).toBe(sender('Quelle 2', 'Audio'))
    const s = out.is05.salvos[0]
    expect(senderOf(s.bulkReceivers, receiver('Monitor'))).toBe(sender('Quelle 2', 'Video'))
    expect(senderOf(s.bulkReceivers, receiver('Pult'))).toBe(sender('Quelle 1', 'Audio'))
  })

  it('MS-05-02 fuehrt Sperren mit Besitzer und die Ebenen mit Nummer und Groesse', () => {
    const rt = { ...project.equipment[2], switching: { ...project.equipment[2].switching, locks: { o1: { kind: 'protect' as const, owner: 'pult-a', levels: ['video'] } }, levelAddress: { audio: { matrix: 1, level: 4 } } } }
    const out = buildNmosExport({ ...project, equipment: [rt] } as CablePlannerProject, new Date('2026-11-28T12:00:00Z'))
    const tree = out.ms0502.find((t) => t.equipmentId === 'rt')!
    const xp = tree.root.members!.find((m) => m.role === 'Crosspoints')!
    const val = (name: string) => xp.properties.find((x) => x.name === name)?.value
    expect(val('locks')).toEqual([{ destination: 'OUT 1', kind: 1, owner: 'pult-a', levels: 'video' }])
    expect(val('levels')).toEqual([
      { id: 'video', label: 'Video', matrix: -1, level: -1, inputs: 36, outputs: 36 },
      { id: 'audio', label: 'Audio', matrix: 1, level: 4, inputs: 36, outputs: 36 },
    ])
  })
})
