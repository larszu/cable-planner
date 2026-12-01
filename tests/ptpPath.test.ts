import { describe, expect, it } from 'vitest'
import { buildMediaTopology } from '../src/renderer/lib/mediaNetwork'
import { buildPtpPath, ptpPathTable } from '../src/renderer/lib/ptpPath'
import { buildPtpPlan } from '../src/renderer/lib/ptpPlan'
import { deviceFlows } from '../src/renderer/lib/flowCount'
import { runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import { aufbau, geraet, kabel, port } from './support/rotBlau'

// #1363 — der Weg von der Uhr durch die Switche, und die Fluesse je Geraet.

const nic = (id: string, extra: object) => ({ id, role: 'unspecified', ...extra }) as never

/** Rot/Blau mit einer Uhr an beiden Spines; `bc` macht die Switche zu Boundary Clocks. */
const mitUhr = (bc: boolean, blau = true) => {
  const p = aufbau(2, 2)
  const uhr = geraet('gm', 'Grandmaster', {
    inputs: [port('gm-a'), port('gm-b')],
    networkInterfaces: [nic('gm#1', { ptpRole: 'grandmaster', ptpDomain: 127, ptpProfile: 'st2059-2' })],
  })
  p.equipment.push(uhr)
  for (const farbe of blau ? ['rot', 'blau'] : ['rot']) {
    const spine = p.equipment.find((e) => e.id === `spine-${farbe}`)!
    spine.inputs.push(port(`spine-${farbe}-gm`))
    p.cables.push(kabel('gm', farbe === 'rot' ? 'gm-a' : 'gm-b', spine.id, `spine-${farbe}-gm`))
  }
  if (bc)
    for (const e of p.equipment)
      if (/^(leaf|spine)-/.test(e.id))
        e.networkInterfaces = [nic(`${e.id}#1`, { ptpRole: 'boundary', ptpDomain: 127 })]
  return p
}
const pfad = (p: { equipment: EquipmentItem[]; cables: ReturnType<typeof aufbau>['cables'] }) =>
  buildPtpPath(p.equipment, p.cables, buildMediaTopology(p.equipment, p.cables))

describe('buildPtpPath', () => {
  it('fuehrt von der Uhr ueber Spine und Leaf, Leader am Uhr-Ende', () => {
    const p = mitUhr(true)
    const rot = pfad(p).hops.filter((h) => h.netId === 'leaf-rot')
    expect(rot.map((h) => [h.hop, h.leaderId, h.followerId, h.followerRole])).toEqual([
      [1, 'gm', 'spine-rot', 'boundary'],
      [2, 'spine-rot', 'leaf-rot', 'boundary'],
      [2, 'spine-rot', 'mix', 'unspecified'],
      [3, 'leaf-rot', 'cam0', 'unspecified'],
      [3, 'leaf-rot', 'cam1', 'unspecified'],
    ])
    expect(rot[0].leaderPort).toBe('gm-a')
    expect(pfad(p).findings).toEqual([])
    expect(ptpPathTable(pfad(p), p.equipment).rows).toHaveLength(10)
  })

  it('meldet Switche ohne PTP-Rolle im Pfad', () => {
    expect(pfad(mitUhr(false)).findings.map((f) => f.kind)).toEqual(Array(4).fill('not-boundary'))
  })

  it('meldet ein Netz, das keine Uhr erreicht', () => {
    const f = pfad(mitUhr(true, false)).findings
    expect(f.map((x) => x.kind)).toEqual(['no-clock'])
    expect(f[0].text).toContain('Switch Leaf blau')
  })

  it('schweigt, solange nirgends eine Uhr erklaert ist', () => {
    const p = aufbau(2, 2)
    expect(pfad(p)).toEqual({ hops: [], findings: [] })
  })

  it('meldet ein Geraet auf anderer Domaene als seine Uhr', () => {
    const p = mitUhr(true)
    p.equipment.find((e) => e.id === 'mix')!.networkInterfaces = [nic('mix#1', { ptpDomain: 0 })]
    const f = pfad(p).findings
    expect(f.map((x) => [x.kind, x.deviceIds])).toEqual([
      ['domain-mismatch', ['mix']],
      ['domain-mismatch', ['mix']],
    ])
    const check = runDrawingChecks(p).findings.filter((x) => x.id.startsWith('ptp-path:'))
    expect(check.map((x) => x.severity)).toEqual(['warning', 'warning'])
    expect(new Set(check.map((x) => x.id)).size).toBe(2)
  })

  it('ST 2110-30 neben -20 auf Domaene 127 ist kein Zusammenstoss', () => {
    const p = mitUhr(true)
    const cam = p.equipment.find((e) => e.id === 'cam0')!
    cam.outputs.push(port('cam0-au', { standard: 'ST2110-30', connectorType: 'Generic' }))
    cam.networkInterfaces = [nic('cam0#1', { ptpDomain: 127, ptpProfile: 'st2059-2' })]
    expect(buildPtpPlan(p.equipment, p.cables).findings.map((f) => f.kind)).not.toContain('domain-clash')
  })

  it('der Zeit-Plan sieht die Essenz am Netz auch ohne Kabel', () => {
    const p = mitUhr(true)
    expect(buildPtpPlan(p.equipment, p.cables).needsPtp).toBe(true)
  })
})

describe('deviceFlows', () => {
  it('zaehlt Sender und Empfaenger je Geraet, Switche nicht', () => {
    const p = aufbau(2, 3)
    const z = deviceFlows(p.equipment, p.cables, '1080p50')
    expect(z.map((x) => [x.name, x.senders, x.receivers])).toEqual([
      ['Kamera 1', 1, 0],
      ['Kamera 2', 1, 0],
      ['Mischer', 0, 3],
    ])
    expect(z[2].receiveMbps).toBeCloseTo(3 * z[0].sendMbps)
  })

  it('meldet mehr Fluesse, als das Geraet traegt', () => {
    const p = aufbau(1, 3)
    p.equipment.find((e) => e.id === 'mix')!.flowLimit = { receivers: 2 }
    const f = runDrawingChecks(p).findings.filter((x) => x.category === 'Flow limit')
    expect(f.map((x) => [x.severity, x.equipmentId])).toEqual([['warning', 'mix']])
    p.equipment.find((e) => e.id === 'mix')!.flowLimit = { receivers: 3 }
    expect(runDrawingChecks(p).findings.filter((x) => x.category === 'Flow limit')).toEqual([])
  })
})
