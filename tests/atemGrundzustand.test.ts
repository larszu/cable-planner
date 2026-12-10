// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Atem } from 'atem-connection'
import { AtemEmulator, atemInitialCommands } from '../src/main/services/emulator/atemEmulator'
import { atemModelOf } from '../src/main/services/emulator/atemGrundzustand'
import { CONSTELLATION_2ME_HD } from '../scripts/switching/atem-vorbild.mjs'

// #1348 — ATEM Software Control 10.2 meldet „Failed to synchronize with
// switcher“, solange Abschnitte des Grundzustands fehlen. Massstab ist der
// Mitschnitt eines echten ATEM 2 M/E Constellation HD (Software 9.6.2) aus den
// Tests von atem-connection, den die App annahm: der Emulator mit derselben
// Topologie muss jeden Befehl in derselben Anzahl, Laenge und Reihenfolge
// schicken. Die Liste erzeugt scripts/switching/atem-grundzustand-vorlage.mjs.

interface Ref {
  name: string
  count: number
  length: number
}
const REF: Ref[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures/atem/constellation-2me-hd-9.6.2-befehle.json'), 'utf8'),
).befehle
// Laenge haengt am Inhalt (Dateiname, Makroname, Zahl der Frames).
const VARIABLE_LENGTH = new Set(['MPfe', 'MPrp', 'MPfM'])

const summary = (cmds: Buffer[]): Ref[] => {
  const out: Ref[] = []
  for (const c of cmds) {
    const name = c.toString('ascii', 4, 8)
    const last = out[out.length - 1]
    const seen = out.find((r) => r.name === name)
    if (seen && seen !== last) throw new Error(`${name} nicht am Stueck`)
    if (seen) seen.count++
    else out.push({ name, count: 1, length: c.readUInt16BE(0) - 8 })
  }
  return out
}

describe('Grundzustand wie ein echter Mischer (#1348)', () => {
  it('die Vorbild-Topologie hat 57 Quellen wie der Mitschnitt', () => {
    expect(CONSTELLATION_2ME_HD.sources.length).toBe(57)
  })

  it('jeder Befehl des Mitschnitts kommt, in Anzahl, Laenge und Reihenfolge', () => {
    const got = summary(atemInitialCommands(CONSTELLATION_2ME_HD, { 'me.0.pgm': 1, 'me.0.pvw': 2 }))
    const fmt = (r: Ref) => `${r.name} ${r.count}x${VARIABLE_LENGTH.has(r.name) ? '*' : r.length}`
    expect(got.map(fmt)).toEqual(REF.map(fmt))
  })

  it('ein kleiner Mischer bekommt Multiviewer, Audio und Media Pool nach seiner Ausstattung', () => {
    const got = summary(
      atemInitialCommands(
        {
          productName: 'Emulator ATEM Mini',
          mixEffects: 1,
          keyersPerMe: 1,
          downstreamKeyers: 1,
          aux: 1,
          mediaPlayers: 1,
          superSources: 0,
          superSourceBoxes: 0,
          stills: 20,
          macros: 100,
          sources: [1, 2, 3, 4].map((id) => ({ id, longName: `Input ${id}`, shortName: `${id}`, internalPortType: 0 })),
        },
        {},
      ),
    )
    const n = (name: string) => got.find((r) => r.name === name)?.count ?? 0
    expect(n('MvIn')).toBe(16)
    expect(n('VuMC')).toBe(16)
    expect(n('FAIP')).toBe(4 + 1 + 2)
    expect(n('AEBP')).toBe(7 * 6)
    expect(n('MPfe')).toBe(20)
    expect(n('MPCS')).toBe(0)
    expect(n('KeLm')).toBe(1)
    expect(n('SSrc')).toBe(0)
    expect(n('InCm')).toBe(1)
  })

  it('das Modell im Produktnamen', () => {
    expect(atemModelOf('Emulator ATEM 2 M/E Constellation HD')).toBe(19)
    expect(atemModelOf('ATEM 4 M/E Constellation 4K')).toBe(30)
    expect(atemModelOf('ATEM Mini Extreme ISO G2')).toBe(33)
    expect(atemModelOf('ATEM Television Studio HD8 ISO')).toBe(27)
    expect(atemModelOf('Emulator Videomischer')).toBe(0)
  })
})

describe('atem-connection liest den ganzen Grundzustand (#1348)', () => {
  const emu = new AtemEmulator({ host: '127.0.0.1', port: 0, topology: CONSTELLATION_2ME_HD, values: { 'me.0.pgm': 1, 'me.0.pvw': 2 } })
  const atem = new Atem({ disableMultithreaded: true })
  const errors: string[] = []
  atem.on('error', (e) => errors.push(String(e)))
  afterAll(async () => {
    await atem.destroy()
    emu.stop()
  })

  it('verbindet sich ohne Fehler und kennt Multiviewer, Media Pool, Makros und Fairlight', async () => {
    const { port } = await emu.start()
    const connected = new Promise<void>((r) => atem.once('connected', () => r()))
    await atem.connect('127.0.0.1', port)
    await connected
    const s = atem.state!
    expect(errors).toEqual([])
    expect(s.info.model).toBe(19)
    expect(s.info.capabilities?.multiviewers).toBe(2)
    expect(s.settings.multiViewers[1]?.windows[15]).toBeDefined()
    expect(s.media.stillPool.length).toBe(40)
    expect(s.media.clipPool.length).toBe(2)
    expect(s.macro.macroProperties.length).toBe(100)
    expect(Object.keys(s.fairlight?.inputs ?? {}).length).toBe(24)
    expect(s.video.mixEffects[1]?.upstreamKeyers[3]?.lumaSettings).toBeDefined()
  })
})
