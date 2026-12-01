import { describe, expect, it } from 'vitest'
import { createIpRegieBeispiel } from '../src/renderer/lib/ipRegieBeispiel'
import { drawingCheckInput, runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import { buildMediaTopology, linkLoads } from '../src/renderer/lib/mediaNetwork'
import { buildMulticastPlan, isMulticastAddress } from '../src/renderer/lib/multicastPlan'
import { buildPtpPath } from '../src/renderer/lib/ptpPath'
import { deviceFlows, flowsOverLimit } from '../src/renderer/lib/flowCount'

// Abnahme von #1363: die „Offene Regie" laesst sich planen, und der Plan-Check
// meldet darin keinen Fehler.

const projekt = createIpRegieBeispiel()
const topo = buildMediaTopology(projekt.equipment, projekt.cables, '1080p50')

describe('Beispielprojekt Offene Regie (#1363)', () => {
  it('der Plan-Check meldet keinen Fehler und keine Warnung', () => {
    const { findings, errorCount, warningCount } = runDrawingChecks(drawingCheckInput(projekt))
    const schwer = findings.filter((f) => f.severity !== 'info').map((f) => `${f.severity} ${f.category}: ${f.message}`)
    expect(schwer).toEqual([])
    expect(errorCount + warningCount).toBe(0)
  })

  it('Rot und Blau sind zwei Mediennetze, das Steuernetz traegt keine Medien', () => {
    expect(topo.nets.map((n) => [n.role, n.media, n.switchIds.length])).toEqual([
      ['media-primary', true, 2],
      ['media-secondary', true, 2],
      ['control', false, 1],
    ])
  })

  it('jedes 2110-Geraet haengt an beiden Mediennetzen', () => {
    const geraete = new Set(topo.ports.map((p) => p.equipmentId))
    expect(geraete.size).toBeGreaterThanOrEqual(15)
    for (const id of geraete) expect(topo.netsOfDevice.get(id), id).toHaveLength(2)
  })

  it('jeder Fluss hat zwei Beine mit verschiedenen Gruppen aus 239/8 und einen Empfaenger', () => {
    const plan = buildMulticastPlan(projekt, topo)
    expect(plan.flows.length).toBeGreaterThan(30)
    expect(plan.open).toEqual([])
    expect(plan.findings).toEqual([])
    for (const f of plan.flows) {
      expect(f.legs, f.label).toEqual(['a', 'b'])
      expect(f.receivers.length, f.label).toBeGreaterThan(0)
    }
    for (const a of plan.assignments) {
      expect(isMulticastAddress(a.address)).toBe(true)
      expect(a.address.startsWith('239.')).toBe(true)
    }
  })

  it('kein Link ist ueberbucht, die Uplinks tragen Last', () => {
    const lasten = linkLoads(topo)
    const uplinks = lasten.filter((l) => l.link.a.startsWith('leaf') && l.link.b.startsWith('spine'))
    expect(uplinks).toHaveLength(2)
    for (const l of lasten) {
      if (l.link.capacityMbps !== undefined) expect(Math.max(l.ab, l.ba), l.link.id).toBeLessThanOrEqual(l.link.capacityMbps)
    }
  })

  it('die Uhr erreicht beide Netze ueber Boundary Clocks', () => {
    const pfad = buildPtpPath(projekt.equipment, projekt.cables, topo)
    expect(pfad.findings).toEqual([])
    expect(new Set(pfad.hops.map((h) => h.netId)).size).toBe(2)
    expect(pfad.hops.filter((h) => h.hop <= 2).map((h) => h.followerRole)).toContain('boundary')
    expect(pfad.hops.filter((h) => h.hop === 1).map((h) => h.followerId)).toEqual(['leaf-red', 'leaf-blue'])
  })

  it('kein Gateway traegt mehr Fluesse als seine Grenze', () => {
    const zeilen = deviceFlows(projekt.equipment, projekt.cables, '1080p50')
    expect(zeilen.filter(flowsOverLimit)).toEqual([])
    expect(zeilen.find((z) => z.name === 'SDI gateway')).toMatchObject({ senders: 4, receivers: 4, maxSenders: 4 })
  })

  it('traegt keine Adresse einer echten Anlage', () => {
    for (const e of projekt.equipment) {
      expect(e.ipAddress, e.name).toBeUndefined()
      for (const n of e.networkInterfaces ?? []) expect(n.ipAddress, e.name).toBeUndefined()
    }
  })

  it('Kabel zeigen auf Anschluesse, die es gibt, und jede Id ist einmalig', () => {
    const ports = new Set(projekt.equipment.flatMap((e) => [...e.inputs, ...e.outputs].map((p) => p.id)))
    expect(ports.size).toBe(projekt.equipment.reduce((n, e) => n + e.inputs.length + e.outputs.length, 0))
    for (const c of projekt.cables) {
      expect(ports.has(c.fromPortId), c.id).toBe(true)
      expect(ports.has(c.toPortId), c.id).toBe(true)
    }
  })
})
