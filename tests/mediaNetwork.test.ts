import { describe, expect, it } from 'vitest'
import { buildMediaTopology, flowPath, linkLoads, reachableReceivers } from '../src/renderer/lib/mediaNetwork'
import { buildMulticastPlan } from '../src/renderer/lib/multicastPlan'
import { drawingCheckInput, runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import pruefQuelle from '../src/renderer/lib/drawingChecks.ts?raw'
import { topLevelKeys } from './support/topLevelKeys'
import type { EquipmentItem, Port } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'

// #1363 / #1372 — Rot und Blau als zwei Switch-Stapel, je ein Leaf und ein Spine.

const port = (id: string, extra: Partial<Port> = {}): Port =>
  ({ id, name: id, type: 'network', connectorType: 'SFP28', ...extra }) as Port

const geraet = (id: string, name: string, extra: Partial<EquipmentItem> = {}): EquipmentItem =>
  ({ id, name, category: 'Video', x: 0, y: 0, inputs: [], outputs: [], ...extra }) as unknown as EquipmentItem

const sw = (id: string, name: string, ports: string[], extra: Partial<EquipmentItem> = {}) =>
  geraet(id, name, { category: 'Netzwerk', inputs: ports.map((p) => port(`${id}-${p}`)), ...extra })

let n = 0
const kabel = (from: string, fromPort: string, to: string, toPort: string, extra: Partial<Cable> = {}): Cable =>
  ({ id: `c${++n}`, fromEquipmentId: from, fromPortId: fromPort, toEquipmentId: to, toPortId: toPort, ...extra }) as unknown as Cable

/** `kameras` Sender an Leaf, ein Mischer mit `eingaenge` Empfaengern am Spine. */
const aufbau = (kameras: number, eingaenge: number, uplink: Partial<Port> = {}) => {
  const equipment: EquipmentItem[] = []
  const cables: Cable[] = []
  for (const farbe of ['rot', 'blau']) {
    const leafPorts = [...Array.from({ length: kameras }, (_, i) => `p${i}`), 'up']
    equipment.push(
      sw(`leaf-${farbe}`, `Switch Leaf ${farbe}`, leafPorts, {
        primaryInterfaceRole: farbe === 'rot' ? 'media-primary' : 'media-secondary',
        igmpQuerier: true,
      }),
      sw(`spine-${farbe}`, `Switch Spine ${farbe}`, ['down', 'mix']),
    )
    equipment.find((e) => e.id === `leaf-${farbe}`)!.inputs.find((p) => p.id.endsWith('-up'))!.connectorType =
      (uplink.connectorType ?? 'QSFP28') as Port['connectorType']
    cables.push(kabel(`leaf-${farbe}`, `leaf-${farbe}-up`, `spine-${farbe}`, `spine-${farbe}-down`))
  }
  for (let i = 0; i < kameras; i++) {
    equipment.push(
      geraet(`cam${i}`, `Kamera ${i + 1}`, {
        inputs: [port(`cam${i}-a`), port(`cam${i}-b`)],
        outputs: [port(`cam${i}-v`, { name: 'IP OUT', standard: 'ST2110-20', connectorType: 'Generic' })],
      }),
    )
    cables.push(
      kabel(`cam${i}`, `cam${i}-a`, 'leaf-rot', `leaf-rot-p${i}`),
      kabel(`cam${i}`, `cam${i}-b`, 'leaf-blau', `leaf-blau-p${i}`),
    )
  }
  equipment.push(
    geraet('mix', 'Mischer', {
      inputs: [
        port('mix-a'),
        port('mix-b'),
        ...Array.from({ length: eingaenge }, (_, i) =>
          port(`mix-in${i}`, { standard: 'ST2110-20', connectorType: 'Generic' }),
        ),
      ],
    }),
  )
  cables.push(kabel('mix', 'mix-a', 'spine-rot', 'spine-rot-mix'), kabel('mix', 'mix-b', 'spine-blau', 'spine-blau-mix'))
  return { equipment, cables }
}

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
