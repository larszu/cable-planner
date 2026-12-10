import { describe, expect, it } from 'vitest'
import { BLACKMAGIC_CATALOG } from '../src/renderer/lib/blackmagicCatalog'
import { deviceCrosspoints } from '../src/renderer/lib/deviceCrosspoints'
import { videohubEmuValues, videohubPatchFromEmu } from '../src/renderer/lib/emulatorState'
import {
  isCandidate,
  normaliseSwitching,
  routerMatrixOf,
  routerPatch,
  setCrosspoint,
  setFollow,
  switchingProfileFor,
} from '../src/renderer/lib/switching'
import type { EquipmentItem } from '../src/renderer/types/equipment'

// #1347 — Ziel folgt Ziel und Kandidatenlisten je Bedienpult.

const vh = (switching: EquipmentItem['switching'] = {}, planned: Record<number, number> = {}): EquipmentItem => {
  const e = BLACKMAGIC_CATALOG.find((x) => x.template.name === 'Blackmagic Smart Videohub 20x20')!
  const t = e.template
  return {
    id: 'h',
    name: 'VH',
    category: t.category,
    x: 0,
    y: 0,
    deviceTypeId: e.deviceTypeId,
    inputs: (t.inputs ?? []).map((p, i) => ({ ...p, id: `in-${i}` })),
    outputs: (t.outputs ?? []).map((p, i) => ({ ...p, id: `out-${i}` })),
    switching,
    videohubRouting: { planned, salvos: [] },
  } as unknown as EquipmentItem
}

const apply = (d: EquipmentItem, patch: Partial<EquipmentItem>): EquipmentItem => ({ ...d, ...patch })

describe('Ziel folgt Ziel', () => {
  it('der folgende Ausgang traegt die Quelle des fuehrenden, auch in Ketten und im Signalweg', () => {
    const d = vh({ follows: { 'out-1': 'out-0', 'out-2': 'out-1' } }, { 0: 3 })
    const xp = deviceCrosspoints(d)
    expect(xp.get('out-1')).toBe('in-3')
    expect(xp.get('out-2')).toBe('in-3')
  })

  it('schaltet der fuehrende um, folgt der andere; direkt schalten wird abgelehnt', () => {
    let d = vh({ follows: { 'out-1': 'out-0' } })
    const profile = switchingProfileFor(d)
    const r = setCrosspoint(routerMatrixOf(d), profile, { dest: 'out-0', source: 'in-5', level: 'all' })
    d = apply(d, routerPatch(d, r.state))
    // Auch die Index-Tabelle des Videohub-Exports traegt den Folgeausgang.
    expect(d.videohubRouting?.planned).toMatchObject({ 0: 5, 1: 5 })
    expect(setCrosspoint(routerMatrixOf(d), profile, { dest: 'out-1', source: 'in-2', level: 'all' }).refused).toBe('follows')
  })

  it('ein gesperrter Folgeausgang bleibt stehen', () => {
    const d = vh({ follows: { 'out-1': 'out-0' }, locks: { 'out-1': { kind: 'lock', owner: 'plan' } } }, { 0: 3, 1: 7 })
    expect(deviceCrosspoints(d).get('out-1')).toBe('in-7')
  })

  it('ein Monitor-Ausgang folgt dem Programm', () => {
    const d = vh({ blocks: { monitorOutputs: 1 }, follows: { 'mon:1': 'out-0' } }, { 0: 4 })
    expect(routerMatrixOf(d).monitor?.['mon:1']).toBe('in-4')
    expect(videohubEmuValues(d)['mon.0']).toBe(4)
  })

  it('Kreise werden abgelehnt und beim Laden verworfen; „eigenstaendig“ hebt das Folgen auf', () => {
    const d = vh({ follows: { 'out-1': 'out-0' } })
    const m = routerMatrixOf(d)
    expect(setFollow(m, 'out-0', 'out-1').refused).toBe('cycle')
    expect(setFollow(m, 'out-0', 'out-0').refused).toBe('cycle')
    const frei = setFollow(m, 'out-1', null)
    expect(frei.state.follows).toBeUndefined()
    expect(routerPatch(d, frei.state).switching?.follows).toBeUndefined()
    expect(normaliseSwitching(d, { follows: { a: 'b', b: 'a', c: 'a' } })?.follows).toEqual({ a: 'b', c: 'a' })
  })

  it('folgt auf jeder Ebene', () => {
    const d = vh({ follows: { 'out-1': 'out-0' }, levels: { a1: { 'out-0': 'in-9' } } }, { 0: 2 })
    const m = routerMatrixOf(d)
    expect(m.levels.a1['out-1']).toBe('in-9')
    expect(m.levels.video['out-1']).toBe('in-2')
  })
})

describe('Kandidatenlisten je Bedienpult', () => {
  const sw = {
    candidates: { 'out-0': ['in-0', 'in-1', 'in-2'] },
    panels: [{ id: 'p1', name: 'Regie', candidates: { 'out-0': ['in-1', 'in-5'] } }],
  }

  it('als Pult gelten beide Listen, als Plan nur die des Ausgangs', () => {
    expect(isCandidate(sw, 'out-0', 'in-0')).toBe(true)
    expect(isCandidate(sw, 'out-0', 'in-0', undefined, 'p1')).toBe(false)
    expect(isCandidate(sw, 'out-0', 'in-1', undefined, 'p1')).toBe(true)
    // Die Pultliste erweitert nicht: in-5 fehlt in der Liste des Ausgangs.
    expect(isCandidate(sw, 'out-0', 'in-5', undefined, 'p1')).toBe(false)
    // Ein Ausgang ohne Pultliste ist fuer das Pult frei.
    expect(isCandidate(sw, 'out-3', 'in-7', undefined, 'p1')).toBe(true)
  })

  it('setCrosspoint lehnt fuer das Pult ab, was der Plan darf', () => {
    const d = vh(sw)
    const m = routerMatrixOf(d)
    const p = switchingProfileFor(d)
    expect(setCrosspoint(m, p, { dest: 'out-0', source: 'in-2', level: 'all', by: 'p1' }).refused).toBe('not-candidate')
    expect(setCrosspoint(m, p, { dest: 'out-0', source: 'in-2', level: 'all' }).refused).toBeUndefined()
  })

  it('bleibt beim Laden erhalten, kaputte Eintraege fallen weg', () => {
    const n = normaliseSwitching(vh(), { panels: [...sw.panels, { id: 'x' }, { id: 'p2', name: 'Leer', candidates: { 'out-1': [3, 'in-4', 'in-4'] } }] })
    expect(n?.panels).toEqual([sw.panels[0], { id: 'p2', name: 'Leer', candidates: { 'out-1': ['in-4'] } }])
  })

  it('der Videohub-Emulator haelt sich an Kandidaten und Folgeziele', () => {
    const d = vh({ candidates: { 'out-0': ['in-1'] }, follows: { 'out-2': 'out-1' } }, { 0: 1 })
    expect(videohubPatchFromEmu(d, { 'route.0': 4 })).toEqual({})
    expect(videohubPatchFromEmu(d, { 'route.2': 4 })).toEqual({})
    const e = apply(d, videohubPatchFromEmu(d, { 'route.1': 6 }))
    expect(deviceCrosspoints(e).get('out-2')).toBe('in-6')
  })
})
