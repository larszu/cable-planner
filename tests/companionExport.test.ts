// #1558 — Companion-Tasten aus dem Plan. Der gefährlichste Fehler ist die
// Zählweise: eine Taste um eins daneben schaltet den Nachbar-Eingang.
import { describe, expect, it } from 'vitest'
import {
  baueCompanionExport,
  companionModulFuer,
  companionMoeglich,
  ohneCompanionModul,
} from '../src/renderer/lib/companionExport'
import type { EquipmentItem, Port } from '../src/renderer/types/equipment'
import type { Cable } from '../src/renderer/types/cable'

const ports = (id: string, art: 'in' | 'out', n: number): Port[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${id}-${art}${i + 1}`, name: `SDI ${i + 1}`, connectorType: 'BNC' }) as Port)

const geraet = (id: string, name: string, ein: number, aus: number, extra: Partial<EquipmentItem> = {}): EquipmentItem =>
  ({ id, name, category: 'Video', type: 'device', inputs: ports(id, 'in', ein), outputs: ports(id, 'out', aus), x: 0, y: 0, width: 200, height: 100, ...extra }) as EquipmentItem

let nr = 0
const kabel = (von: string, vonPort: number, nach: string, nachPort: number): Cable =>
  ({ id: `k${(nr += 1)}`, name: 'SDI', fromEquipmentId: von, fromPortId: `${von}-out${vonPort}`, toEquipmentId: nach, toPortId: `${nach}-in${nachPort}` }) as Cable

type Knopf = {
  type: string
  style?: { text: string }
  feedbacks: { definitionId: string; options: Record<string, unknown>; connectionId: string }[]
  steps: Record<number, { action_sets: { down: { definitionId: string; options: Record<string, unknown>; connectionId: string; upgradeIndex: number }[] } }>
}
type Datei = {
  version: number
  type: string
  pages: Record<number, { name: string; controls: Record<number, Record<number, Knopf>> }>
  instances: Record<string, { instance_type: string; label: string; enabled: boolean; lastUpgradeIndex: number; config: Record<string, unknown> }>
}
const datei = (equipment: EquipmentItem[], cables: Cable[] = [], nur?: Set<string>) =>
  baueCompanionExport({ equipment, cables }, nur).datei as unknown as Datei
const druck = (k: Knopf) => k.steps[0].action_sets.down[0]

describe('Gerät → Modul', () => {
  it('kennt ATEM, Videohub und HyperDeck', () => {
    expect(companionModulFuer(geraet('a', 'ATEM Constellation HD', 10, 6))).toBe('bmd-atem')
    expect(companionModulFuer(geraet('v', 'Smart Videohub 12x12', 12, 12))).toBe('bmd-videohub')
    expect(companionModulFuer(geraet('h', 'HyperDeck Studio HD Plus', 1, 2))).toBe('bmd-hyperdeck')
  })

  it('gibt einer fremden Kreuzschiene kein Videohub-Modul, außer das Protokoll ist erklärt', () => {
    const fremd = geraet('f', 'Kreuzschiene 16x16', 16, 16, { ipAddress: '192.0.2.9' })
    expect(companionModulFuer(fremd)).toBeNull()
    expect(ohneCompanionModul([fremd])).toEqual([fremd])
    expect(companionModulFuer({ ...fremd, controlProtocol: 'videohub' })).toBe('bmd-videohub')
  })

  it('eine Kamera erzeugt nichts', () => {
    const kamera = geraet('c', 'Kamera 1', 0, 1)
    expect(companionMoeglich([kamera])).toBe(false)
    expect(datei([kamera]).pages).toEqual({})
  })
})

describe('ATEM', () => {
  const plan = () => {
    const atem = geraet('a', 'ATEM 2 M/E', 10, 6, { ipAddress: '192.0.2.10' })
    atem.inputs[4].atemSourceId = 7
    return {
      eq: [geraet('c1', 'Kamera 1', 0, 1), geraet('c2', 'Kamera 2', 0, 1), atem],
      k: [kabel('c1', 1, 'a', 3), kabel('c2', 1, 'a', 5)],
    }
  }

  it('nur verkabelte Eingänge, mit Quellen-Nummer und Name der Kamera', () => {
    const { eq, k } = plan()
    const seite = datei(eq, k).pages[1]
    const pgm = seite.controls[0]
    expect([pgm[1].style!.text, pgm[2].style!.text]).toEqual(['Kamera 1', 'Kamera 2'])
    expect(pgm[3]).toBeUndefined()
    expect(druck(pgm[1])).toMatchObject({ definitionId: 'program', options: { mixeffect: 0, input: 3 } })
    // Die gesetzte Quellen-ID gewinnt gegen die Position.
    expect(druck(pgm[2]).options.input).toBe(7)
    expect(pgm[1].feedbacks[0]).toMatchObject({ definitionId: 'program_bg', options: { mixeffect: 0, input: 3 } })
    expect(druck(seite.controls[1][1]).definitionId).toBe('preview')
    expect([druck(seite.controls[2][1]).definitionId, druck(seite.controls[2][2]).definitionId]).toEqual(['cut', 'auto'])
  })

  it('mehr als sieben Quellen gehen auf die nächste Seite, keine fällt weg', () => {
    const atem = geraet('a', 'ATEM Constellation', 10, 6)
    const kameras = Array.from({ length: 9 }, (_, i) => geraet(`c${i + 1}`, `Kamera ${i + 1}`, 0, 1))
    const d = datei([...kameras, atem], kameras.map((c, i) => kabel(c.id, 1, 'a', i + 1)))
    expect(Object.keys(d.pages)).toEqual(['1', '2'])
    const eingaenge = Object.values(d.pages).flatMap((s) =>
      Object.values(s.controls[0]).filter((b) => b.type === 'button').map((b) => druck(b).options.input),
    )
    expect(eingaenge).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
})

describe('Videohub', () => {
  it('Ziel und Quelle zählen ab 0, mit dem Stand VOR der Umrechnung im Modul', () => {
    const hub = geraet('v', 'Videohub 12x12', 12, 12, { ipAddress: '192.0.2.20' })
    const d = datei([geraet('c1', 'Kamera 1', 0, 1), hub, geraet('m', 'Monitor Regie', 1, 0)], [kabel('c1', 1, 'v', 2), kabel('v', 4, 'm', 1)])
    const s = d.pages[1].controls
    expect(s[0][1].style!.text).toBe('Monitor Regie')
    expect(druck(s[0][1])).toMatchObject({ definitionId: 'select_destination', options: { destination: 3 }, upgradeIndex: 0 })
    expect(s[0][1].feedbacks[0].options).toEqual({ output: 3 })
    expect(s[2][1].style!.text).toBe('Kamera 1')
    expect(druck(s[2][1])).toMatchObject({ definitionId: 'route_source', options: { source: 1 } })
    // bmd-videohub 3.0 rechnet ab Skript 1 um; Index 0 heißt „noch nicht gelaufen“.
    expect(d.instances['cp-v']).toMatchObject({ instance_type: 'bmd-videohub', lastUpgradeIndex: 0, config: { inputCount: 12, outputCount: 12 } })
  })
})

describe('Datei', () => {
  it('jede Taste zeigt auf eine Verbindung der Datei, Kennungen sind eindeutig', () => {
    const d = datei([geraet('a', 'ATEM', 8, 2), geraet('h', 'HyperDeck', 1, 1)])
    // Companion v4.0.0 ImportExport/Controller.ts FILE_VERSION=7 rejects raw file version 8.
    expect(d).toMatchObject({ version: 7, type: 'full' })
    const tasten = Object.values(d.pages).flatMap((s) => Object.values(s.controls).flatMap((z) => Object.values(z))).filter((b) => b.type === 'button')
    expect(tasten.length).toBe(5)
    for (const b of tasten) for (const e of [druck(b), ...b.feedbacks]) expect(d.instances[e.connectionId]).toBeDefined()
    const ids = tasten.map((b) => (druck(b) as unknown as { id: string }).id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('gleiche und reservierte Namen werden gültige, eindeutige Verbindungsnamen', () => {
    const d = datei([geraet('a', 'HyperDeck Süd', 1, 1), geraet('b', 'HyperDeck Süd', 1, 1)])
    expect(Object.values(d.instances).map((i) => i.label)).toEqual(['HyperDeck_S_d', 'HyperDeck_S_d_2'])
  })

  it('alle Verbindungen auch mit IP abgeschaltet; abgewählte Geräte fehlen', () => {
    const eq = [geraet('a', 'HyperDeck A', 1, 1), geraet('b', 'HyperDeck B', 1, 1, { ipAddress: '192.0.2.30' })]
    const d = datei(eq)
    expect([d.instances['cp-a'].enabled, d.instances['cp-b'].enabled]).toEqual([false, false])
    expect(baueCompanionExport({ equipment: eq, cables: [] }).zeilen[0].hinweise.map((h) => h.key)).toEqual(['companionExport.noIp'])
    expect(Object.keys(datei(eq, [], new Set(['b'])).instances)).toEqual(['cp-b'])
  })
})
