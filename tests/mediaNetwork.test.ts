import { describe, expect, it } from 'vitest'
import { buildMediaTopology, flowPath, linkLoads, reachableReceivers } from '../src/renderer/lib/mediaNetwork'
import { buildMulticastPlan } from '../src/renderer/lib/multicastPlan'
import { drawingCheckInput, runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import pruefQuelle from '../src/renderer/lib/drawingChecks.ts?raw'
import { topLevelKeys } from './support/topLevelKeys'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'
import { aufbau, geraet, kabel, port, sw } from './support/rotBlau'

// #1363 / #1372 — Rot und Blau als zwei Switch-Stapel, je ein Leaf und ein Spine.

describe('buildMediaTopology', () => {
  it('trennt Rot und Blau als zwei Netze, Rot zuerst', () => {
    const { equipment, cables } = aufbau(2, 2)
    const topo = buildMediaTopology(equipment, cables, '1080p50')
    expect(topo.nets.map((x) => [x.role, x.switchIds])).toEqual([
      ['media-primary', ['leaf-rot', 'spine-rot']],
      ['media-secondary', ['leaf-blau', 'spine-blau']],
    ])
    expect(topo.netsOfDevice.get('cam0')).toEqual(['leaf-rot', 'leaf-blau'])
    expect(reachableReceivers(topo, 'cam0', 'ST2110-20').map((p) => p.equipmentId)).toEqual(['mix', 'mix'])
  })

  it('ohne Switch gibt es kein Netz', () => {
    expect(buildMediaTopology([geraet('a', 'Kamera')], []).nets).toEqual([])
  })

  it('ein Steuernetz traegt keine Medien', () => {
    const { equipment, cables } = aufbau(1, 1)
    equipment.push(sw('ctl', 'Switch Control', ['p0'], { primaryInterfaceRole: 'control' }))
    equipment[4].inputs.push(port('cam0-c'))
    cables.push(kabel('cam0', 'cam0-c', 'ctl', 'ctl-p0'))
    const topo = buildMediaTopology(equipment, cables)
    expect(topo.nets.find((x) => x.id === 'ctl')?.media).toBe(false)
    expect(topo.netsOfDevice.get('cam0')).toEqual(['leaf-rot', 'leaf-blau'])
  })

  it('haengt ein Geraet ueber die Schnittstelle an, wenn kein Kabel gezeichnet ist', () => {
    const { equipment } = aufbau(1, 1)
    equipment[4].networkInterfaces = [{ id: 'n1', role: 'media-primary', switchEquipmentId: 'leaf-rot' }]
    const topo = buildMediaTopology(equipment, [])
    expect(topo.netsOfDevice.get('cam0')).toEqual(['leaf-rot'])
    expect(topo.links.find((l) => l.a === 'cam0' || l.b === 'cam0')?.capacityMbps).toBeUndefined()
  })
})

describe('linkLoads', () => {
  it('rechnet den Uplink als das Kleinere aus Sendern und Empfaengern', () => {
    const { equipment, cables } = aufbau(4, 2)
    const topo = buildMediaTopology(equipment, cables, '1080p50')
    const proFluss = topo.ports.find((p) => p.richtung === 'send')!.mbps
    const up = linkLoads(topo).find((l) => l.link.a === 'leaf-rot' && l.link.b === 'spine-rot')!
    expect(up.flows).toBe(2)
    expect(Math.max(up.ab, up.ba)).toBeCloseTo(2 * proFluss)
    expect(up.link.capacityMbps).toBe(25000)
  })

  it('meldet einen ueberbuchten Uplink im Plan-Check, einen ausreichenden nicht', () => {
    const eng = aufbau(8, 8, { connectorType: 'SFP+' })
    const befunde = runDrawingChecks({ ...eng, defaultVideoFormat: '1080p50' }).findings
    expect(befunde.filter((f) => f.id.startsWith('link-oversubscribed')).map((f) => f.severity)).toEqual([
      'warning',
      'warning',
    ])
    const weit = aufbau(8, 8)
    expect(
      runDrawingChecks({ ...weit, defaultVideoFormat: '1080p50' }).findings.filter((f) =>
        f.id.startsWith('link-oversubscribed'),
      ),
    ).toEqual([])
  })
})

describe('Multicast am Netz (#1372)', () => {
  const arten = (p: { equipment: EquipmentItem[]; cables: Cable[] }) =>
    buildMulticastPlan(p).findings.map((f) => f.kind)

  it('loest die Empfaenger hinter dem Switch auf und gibt beide Beine', () => {
    const plan = buildMulticastPlan(aufbau(1, 1))
    expect(plan.flows).toHaveLength(1)
    expect(plan.flows[0].receivers).toEqual(['Mischer'])
    expect(plan.flows[0].legs).toEqual(['a', 'b'])
    expect(plan.findings).toEqual([])
  })

  it('Sender ohne Empfaenger', () => {
    expect(arten(aufbau(2, 0))).toEqual(['no-receiver', 'no-receiver'])
  })

  it('Empfaenger ohne Sender', () => {
    expect(arten(aufbau(0, 3))).toEqual(['no-sender'])
  })

  it('Netz ohne Querier, je Netz einmal', () => {
    const p = aufbau(1, 1)
    for (const e of p.equipment) delete e.igmpQuerier
    expect(arten(p)).toEqual(['no-querier', 'no-querier'])
    expect(
      runDrawingChecks(p).findings.filter((f) => f.category === 'Multicast').map((f) => f.severity),
    ).toEqual(['info', 'info'])
  })

  it('eine doppelt vergebene Gruppe ist im Plan-Check ein Fehler', () => {
    const p = aufbau(2, 2)
    const multicast = {
      pool: '239.100.0.0/16',
      basePort: 5004,
      assignments: [
        { flowKey: 'cam0:cam0-v', leg: 'a' as const, address: '239.100.0.1', port: 5004 },
        { flowKey: 'cam1:cam1-v', leg: 'a' as const, address: '239.100.0.1', port: 5004 },
      ],
    }
    const f = runDrawingChecks({ ...p, multicast }).findings.filter((x) => x.category === 'Multicast')
    expect(f.map((x) => x.severity)).toEqual(['error'])
  })
})

describe('flowPath', () => {
  it('fuehrt vom Sender ueber Leaf und Spine zum Empfaenger, in beiden Netzen', () => {
    const { equipment, cables } = aufbau(2, 1)
    const weg = flowPath(buildMediaTopology(equipment, cables), 'cam0', 'ST2110-20')
    expect(weg.equipmentIds.sort()).toEqual(['cam0', 'leaf-blau', 'leaf-rot', 'mix', 'spine-blau', 'spine-rot'])
    expect(weg.cableIds).toHaveLength(6)
  })
})

describe('drawingCheckInput', () => {
  // Fussleiste, Palette und MCP lesen den Plan ueber diese eine Funktion. Ein
  // Feld, das hier fehlt, kennt die Pruefung nirgends — und rechnet nicht neu,
  // wenn es sich aendert (so fehlte `hausAuskunft` in einer Abhaengigkeitsliste).
  it('reicht jedes Feld von DrawingCheckInput durch', () => {
    expect(Object.keys(drawingCheckInput({ metadata: {}, equipment: [], cables: [] } as never)).sort()).toEqual(
      topLevelKeys(pruefQuelle, 'DrawingCheckInput').sort(),
    )
  })
})
