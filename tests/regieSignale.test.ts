import { describe, expect, it } from 'vitest'
import {
  buildRegieFile,
  buildRegieSignals,
  eingangsNummer,
  type RegieErgebnis,
  type RegiePlan,
} from '../src/renderer/lib/regieSignale'
import { signalChains } from '../src/renderer/lib/signalChain'
import { istBildEingang } from '../src/renderer/lib/labelDerivation'
import { beantworteWerkzeug } from '../src/renderer/lib/mcpWerkzeuge'
import type { Cable } from '../src/renderer/types/cable'
import type { EquipmentItem, Port } from '../src/renderer/types/equipment'
import type { IntercomPlan } from '../src/renderer/types/intercomPlan'
import type { CablePlannerProject } from '../src/renderer/types/project'

// ───────────────────────────────────────────────────────────────────────────
// Die Datei steuert spaeter Schnitte: ein falscher Eingang schneidet auf die
// falsche Kamera. Die Tests halten deshalb beides fest, was drinsteht und was
// ausdruecklich NICHT drinsteht.
// ───────────────────────────────────────────────────────────────────────────

const port = (id: string, name: string, connectorType = 'BNC', mehr: Partial<Port> = {}): Port =>
  ({ id, name, type: connectorType, connectorType, ...mehr }) as Port

const reihe = (id: string, wort: string, n: number, connectorType = 'BNC'): Port[] =>
  Array.from({ length: n }, (_, i) => port(`${id}${i + 1}`, `${wort} ${i + 1}`, connectorType))

const geraet = (teil: Partial<EquipmentItem> & { id: string; name: string }): EquipmentItem =>
  ({ category: 'Video', inputs: [], outputs: [], x: 0, y: 0, width: 100, height: 60, ...teil }) as EquipmentItem

/** Kabel aus „geraet.port" nach „geraet.port"; die Geraete-Id steht vor dem Punkt. */
const kabel = (von: string, nach: string, mehr: Partial<Cable> = {}): Cable =>
  ({
    id: `${von}>${nach}`,
    name: `${von}>${nach}`,
    type: 'BNC',
    fromEquipmentId: von.split('.')[0],
    fromPortId: von,
    toEquipmentId: nach.split('.')[0],
    toPortId: nach,
    ...mehr,
  }) as Cable

const kamera = (id: string, name: string, multicamId?: string): EquipmentItem =>
  geraet({
    id,
    name,
    category: 'Cameras',
    outputs: [port(`${id}.out`, 'SDI Out')],
    ...(multicamId ? { importSource: 'multicam' as const, multicamId, multicamProjectId: 'mc-projekt' } : {}),
  })

const atem = (teil: Partial<EquipmentItem> = {}): EquipmentItem =>
  geraet({ id: 'atem', name: 'ATEM 2 M/E', category: 'Video Mixer', inputs: reihe('atem.in', 'SDI In', 10), outputs: [port('atem.pgm', 'PGM')], ...teil })

const hinweise = (r: RegieErgebnis, bereich: string) => r.hinweise.filter((h) => h.bereich === bereich).map((h) => h.satz.key)

/** Eine kleine Show: Kamera direkt, ueber Funk, ueber Wandler und Kreuzschiene. */
const show = (): RegiePlan => ({
  equipment: [
    kamera('c1', 'Kamera 1', 'mc-1'),
    kamera('c2', 'Kamera 2', 'mc-2'),
    kamera('c3', 'Kamera 3', 'mc-3'),
    geraet({ id: 'tx', name: 'Bolt TX', inputs: [port('tx.in', 'SDI In')], outputs: [port('tx.rf', 'Wireless Link', 'Wireless/RF')] }),
    geraet({ id: 'rx', name: 'Bolt RX', inputs: [port('rx.rf', 'Wireless Link', 'Wireless/RF')], outputs: [port('rx.o1', 'SDI Out 1')] }),
    geraet({ id: 'conv', name: 'SDI/HDMI', isConverter: true, inputs: [port('conv.in', 'SDI In')], outputs: [port('conv.out', 'HDMI Out', 'HDMI')] }),
    geraet({
      id: 'hub',
      name: 'Videohub 20x20',
      inputs: reihe('hub.in', 'In', 4),
      outputs: reihe('hub.out', 'Out', 4),
      plannedCrosspoints: { 'hub.out2': 'hub.in4' },
    }),
    atem(),
  ],
  cables: [
    kabel('c1.out', 'atem.in1'),
    kabel('c2.out', 'tx.in'),
    kabel('tx.rf', 'rx.rf', { type: 'Wireless/RF' as never, wireless: true }),
    kabel('rx.o1', 'atem.in2'),
    kabel('c3.out', 'conv.in'),
    kabel('conv.out', 'hub.in4'),
    kabel('hub.out2', 'atem.in7'),
  ],
})

describe('Kameras auf Mischereingaengen', () => {
  it('findet die Kamera direkt, ueber die Funkstrecke und ueber Wandler und Kreuzschiene', () => {
    const r = buildRegieSignals(show())
    expect(r.signals.inputs).toEqual([
      { cameraId: 'mc-1', label: 'Kamera 1', input: 1 },
      { cameraId: 'mc-2', label: 'Kamera 2', input: 2 },
      { cameraId: 'mc-3', label: 'Kamera 3', input: 7 },
    ])
    expect(r.projectId).toBe('mc-projekt')
    expect(hinweise(r, 'inputs')).toEqual([])
    expect(r.inputPaths.get(7)).toContain('Videohub 20x20')
  })

  it('ohne geplanten Kreuzpunkt fehlt die Kamera, und der Grund steht da', () => {
    const p = show()
    const equipment = p.equipment.map((e) => (e.id === 'hub' ? { ...e, plannedCrosspoints: undefined } : e))
    const r = buildRegieSignals({ ...p, equipment })
    expect(r.signals.inputs?.map((i) => i.input)).toEqual([1, 2])
    expect(hinweise(r, 'inputs')).toEqual(['regie.inputs.broken'])
    expect(r.hinweise.find((h) => h.bereich === 'inputs')?.message).toContain('Kreuzpunkt')
  })

  it('nimmt die ATEM-Quellen-Id, wenn eine gesetzt ist', () => {
    const p = show()
    const equipment = p.equipment.map((e) =>
      e.id === 'atem' ? { ...e, inputs: e.inputs.map((q) => (q.id === 'atem.in1' ? { ...q, atemSourceId: 9 } : q.id === 'atem.in9' ? { ...q, atemSourceId: 1 } : q)) } : e,
    )
    expect(buildRegieSignals({ ...p, equipment }).signals.inputs?.map((i) => i.input)).toEqual([2, 7, 9])
  })

  it('zwei Kameras mit gleichem Namen: mit Id beide, ohne Id keine und ein Hinweis', () => {
    const plan = (a?: string, b?: string): RegiePlan => ({
      equipment: [kamera('c1', 'Kamera', a), kamera('c2', 'Kamera', b), atem()],
      cables: [kabel('c1.out', 'atem.in1'), kabel('c2.out', 'atem.in2')],
    })
    expect(buildRegieSignals(plan('x', 'y')).signals.inputs).toEqual([
      { cameraId: 'x', label: 'Kamera', input: 1 },
      { cameraId: 'y', label: 'Kamera', input: 2 },
    ])
    const ohne = buildRegieSignals(plan())
    expect(ohne.signals.inputs).toBeUndefined()
    expect(hinweise(ohne, 'inputs')).toEqual(['regie.camera.nameTwice'])
  })

  it('eine Id, die zwei Kameras tragen, ist keine', () => {
    const r = buildRegieSignals({
      equipment: [kamera('c1', 'A', 'x'), kamera('c2', 'B', 'x'), atem()],
      cables: [kabel('c1.out', 'atem.in1'), kabel('c2.out', 'atem.in2')],
    })
    expect(r.signals.inputs).toEqual([{ label: 'A', input: 1 }, { label: 'B', input: 2 }])
  })

  it('zwei Kameras auf derselben Buchse: keine von beiden', () => {
    const r = buildRegieSignals({
      equipment: [kamera('c1', 'A', 'a'), kamera('c2', 'B', 'b'), atem()],
      cables: [kabel('c1.out', 'atem.in1'), kabel('c2.out', 'atem.in1')],
    })
    expect(r.signals.inputs).toBeUndefined()
    expect(hinweise(r, 'inputs')).toEqual(['regie.inputs.twoCameras'])
  })

  it('hinter dem ersten Mischer ist es nicht mehr die Kamera', () => {
    const b = geraet({ id: 'b', name: 'Mischer B', category: 'Video Mixer', inputs: reihe('b.in', 'SDI In', 4) })
    const p: RegiePlan = {
      equipment: [kamera('c1', 'A', 'a'), atem({ plannedCrosspoints: { 'atem.pgm': 'atem.in1' } }), b],
      cables: [kabel('c1.out', 'atem.in1'), kabel('atem.pgm', 'b.in1')],
    }
    const r = buildRegieSignals(p, { switcherId: 'b' })
    expect(r.signals.inputs).toBeUndefined()
    expect(hinweise(r, 'inputs')).toEqual(['regie.inputs.otherSwitcher'])
    // Ohne Vorgabe gewinnt der Mischer, an dem die Kamera ankommt.
    expect(buildRegieSignals(p).switcherId).toBe('atem')
  })
})

describe('Funkstrecke in der Signalkette', () => {
  it('ein Empfaenger mit zwei Sendern ist mehrdeutig', () => {
    const p = show()
    const tx2 = geraet({ id: 'tx2', name: 'Bolt TX 2', inputs: [port('tx2.in', 'SDI In')], outputs: [port('tx2.rf', 'Wireless Link', 'Wireless/RF')] })
    const [k] = signalChains([...p.equipment, tx2], [...p.cables, kabel('tx2.rf', 'rx.rf')], { vonEquipmentId: 'c2', auchDirekte: true })
    expect(k.end).toBe('mehrdeutig')
    expect(k.endSatz?.werte?.art).toMatchObject({ key: 'chain.passThrough.radio' })
  })

  it('eine Kamera mit Funk-Ausgang reicht ihr Rueckbild nicht durch', () => {
    const cam = geraet({ id: 'c', name: 'Cam', category: 'Cameras', inputs: [port('c.ret', 'Return In')], outputs: [port('c.rf', 'RF', 'Wireless/RF')] })
    const quelle = geraet({ id: 'q', name: 'Q', outputs: [port('q.o', 'Out')] })
    const rx = geraet({ id: 'rx', name: 'RX', inputs: [port('rx.rf', 'RF', 'Wireless/RF')] })
    const [k] = signalChains([cam, quelle, rx], [kabel('q.o', 'c.ret'), kabel('c.rf', 'rx.rf')], { vonEquipmentId: 'q', auchDirekte: true })
    expect(k.steps).toHaveLength(1)
    expect(k.end).toBe('ziel')
  })
})

describe('eingangsNummer', () => {
  const nummer = (inputs: Port[], id: string, extra = {}) =>
    eingangsNummer(geraet({ id: 'm', name: 'M', inputs }), id, { zaehlt: istBildEingang, ...extra })

  it('Name und Position muessen dasselbe sagen', () => {
    expect(nummer(reihe('s', '12G-SDI In', 4), 's3')).toBe(3)
    // „HDMI In 1" hinter zwei SDI-Eingaengen: 1 oder 3?
    expect(nummer([...reihe('s', 'SDI In', 2), ...reihe('h', 'HDMI In', 2, 'HDMI')], 'h1')).toBeNull()
    // Eingang 2 geloescht: der dritte heisst weiter 3, steht aber an zweiter Stelle.
    expect(nummer([port('a', 'SDI In 1'), port('c', 'SDI In 3')], 'c')).toBeNull()
  })

  it('ein umbenannter Eingang nennt einen Inhalt und keine Nummer', () => {
    expect(nummer([port('a', 'Kamera 4'), port('b', 'Kamera 2')], 'a')).toBe(1)
    expect(nummer([port('a', 'Kamera 4', 'BNC', { originalName: 'SDI In 1' })], 'a')).toBe(1)
  })

  it('Referenz und Netz zaehlen nicht mit; steht eine davor, entscheidet der Name', () => {
    expect(nummer([port('r', 'Ref In'), port('a', 'SDI In 1')], 'a')).toBe(1)
    expect(nummer([port('r', 'Ref In'), port('a', 'Kamera')], 'a')).toBeNull()
  })

  it('eine doppelt vergebene Quellen-Id gilt fuer keinen', () => {
    expect(nummer([port('a', 'A', 'BNC', { atemSourceId: 2 }), port('b', 'B')], 'b', { atem: true })).toBeNull()
  })
})

describe('Multiviewer', () => {
  const mv = { multiViewers: [{ index: 0, layout: 0, quadrants: ['big', 'big', 'small', 'small'], windows: [
    { windowIndex: 0, sourceId: 10011 },
    { windowIndex: 1, sourceId: 10010 },
    { windowIndex: 30, sourceId: 1 },
    { windowIndex: 43, sourceId: 2 },
  ] }] } as unknown as EquipmentItem['atemMvConfig']

  it('gibt jede Kachel als Bildanteil aus, Eingaenge mit Nummer, interne Quellen ohne', () => {
    const p = show()
    const r = buildRegieSignals({ ...p, equipment: p.equipment.map((e) => (e.id === 'atem' ? { ...e, atemMvConfig: mv } : e)) })
    expect(r.signals.multiview).toEqual([
      { label: 'PVW', rect: { x: 0, y: 0, w: 0.5, h: 0.5 } },
      { label: 'PGM', rect: { x: 0.5, y: 0, w: 0.5, h: 0.5 } },
      { label: 'Kamera 1', input: 1, rect: { x: 0, y: 0.5, w: 0.25, h: 0.25 } },
      { label: 'Kamera 2', input: 2, rect: { x: 0.75, y: 0.75, w: 0.25, h: 0.25 } },
    ])
  })

  it('ohne Layout im Plan keine Kacheln', () => {
    const r = buildRegieSignals(show())
    expect(r.signals.multiview).toBeUndefined()
    expect(hinweise(r, 'multiview')).toEqual(['regie.multiview.none'])
  })
})

/** Mikrofon → Stagebox → Pult → Rechner, einmal passiv, einmal digital. */
const ton = (stagebox: Partial<EquipmentItem>, verbindung: Cable): RegiePlan => ({
  equipment: [
    geraet({ id: 'voc', name: 'Lead Vocal', category: 'Microphones', outputs: [port('voc.o', 'XLR Out', 'XLR')] }),
    geraet({ id: 'git', name: 'DI Gitarre', category: 'Audio', outputs: [port('git.o', 'XLR Out', 'XLR')] }),
    geraet({ id: 'sb', name: 'Stagebox', category: 'Audio', inputs: reihe('sb.in', 'Mic In', 16, 'XLR'), outputs: [...reihe('sb.out', 'Out', 16, 'XLR'), port('sb.net', 'AES50', 'Ethernet/RJ45')], ...stagebox }),
    geraet({ id: 'pult', name: 'Pult', category: 'Audio', inputs: [...reihe('pult.in', 'Mic In', 32, 'XLR'), port('pult.aes', 'AES50 A', 'Ethernet/RJ45')], outputs: [port('pult.usb', 'USB', 'USB'), port('pult.main', 'Main L', 'XLR')] }),
    geraet({ id: 'pc', name: 'Regie-PC', category: 'PC', inputs: [port('pc.usb', 'USB', 'USB'), ...reihe('pc.in', 'Line In', 2, 'XLR')] }),
  ],
  cables: [kabel('voc.o', 'sb.in3', { type: 'XLR' as never }), kabel('git.o', 'sb.in5'), verbindung, kabel('pult.usb', 'pc.usb')],
})

describe('Tonkanaele', () => {
  const digital = ton({}, kabel('sb.net', 'pult.aes'))

  it('welcher Eingang auf welchem USB-Kanal liegt, steht nicht im Plan: ohne Angabe kein Kanal', () => {
    const r = buildRegieSignals(digital)
    expect(r.signals.audio).toBeUndefined()
    expect(r.einsZuEinsMoeglich).toBe(true)
    expect(hinweise(r, 'audio')).toEqual(['regie.audio.viaDesk'])
  })

  it('mit der 1:1-Angabe ueber digitale Stagebox und Pult', () => {
    const r = buildRegieSignals(digital, { einsZuEins: true })
    expect(r.signals.audio).toEqual([
      { channel: 3, label: 'Lead Vocal', role: 'voice' },
      { channel: 5, label: 'DI Gitarre', role: 'instrument' },
    ])
    expect(hinweise(r, 'audio')).toEqual([])
  })

  it('mit der 1:1-Angabe ueber passive Stagebox: es zaehlt der Eingang am Pult', () => {
    const passiv = ton({ frontplatte: { art: 'stagebox' } as never, outputs: reihe('sb.out', 'Out', 16, 'XLR') }, kabel('sb.out3', 'pult.in12'))
    const r = buildRegieSignals(passiv, { einsZuEins: true })
    expect(r.signals.audio).toEqual([{ channel: 12, label: 'Lead Vocal', role: 'voice' }])
  })

  it('Pult-Ausgang direkt am Rechner ist die Mischung, ohne jede Angabe', () => {
    const r = buildRegieSignals({ ...digital, cables: [...digital.cables, kabel('pult.main', 'pc.in1')] })
    expect(r.signals.audio).toEqual([{ channel: 1, label: 'Pult · Main L', role: 'mix' }])
  })

  it('derselbe Kanal aus zwei Wegen: keiner von beiden', () => {
    const snare = geraet({ id: 'sn', name: 'Snare', category: 'Microphones', outputs: [port('sn.o', 'XLR Out', 'XLR')] })
    const r = buildRegieSignals({ equipment: [...digital.equipment, snare], cables: [...digital.cables, kabel('sn.o', 'pult.in3')] }, { einsZuEins: true })
    expect(r.signals.audio?.map((a) => a.channel)).toEqual([5])
    expect(hinweise(r, 'audio')).toEqual(['regie.audio.channelTwice'])
  })
})

describe('Intercom', () => {
  const mit = (memberships: { channelId: string; talk: boolean; listen: boolean }[]): RegiePlan => {
    const intercom: IntercomPlan = {
      systemName: 'A',
      channels: [{ id: 'k', name: 'Kamera' }, { id: 'r', name: 'Regie' }],
      stations: [
        { id: 's1', name: 'Beltpack 7', equipmentId: 'c1', memberships },
        { id: 's2', name: 'kamera 2', memberships: [{ channelId: 'k', talk: true, listen: true }] },
      ],
    }
    return { ...show(), intercom }
  }

  it('Kanal ueber das verknuepfte Geraet oder den gleichen Namen', () => {
    const r = buildRegieSignals(mit([{ channelId: 'k', talk: false, listen: true }, { channelId: 'r', talk: true, listen: false }]))
    expect(r.signals.intercom).toEqual([
      { cameraId: 'mc-1', label: 'Kamera 1', channel: 'Kamera' },
      { cameraId: 'mc-2', label: 'Kamera 2', channel: 'Kamera' },
    ])
    expect(hinweise(r, 'intercom')).toEqual(['regie.intercom.noStation'])
  })

  it('hoert der Operator auf mehreren, entscheidet der Mensch', () => {
    const p = mit([{ channelId: 'k', talk: true, listen: true }, { channelId: 'r', talk: true, listen: true }])
    const offen = buildRegieSignals(p)
    expect(offen.signals.intercom?.map((i) => i.label)).toEqual(['Kamera 2'])
    expect(offen.cueChannels.map((c) => c.id)).toEqual(['k', 'r'])
    expect(buildRegieSignals(p, { cueChannelId: 'r' }).signals.intercom?.[0]).toEqual({ cameraId: 'mc-1', label: 'Kamera 1', channel: 'Regie' })
  })
})

describe('Vertrag avplan-regie v1', () => {
  const ERLAUBT: Record<string, string[]> = {
    inputs: ['cameraId', 'label', 'input'],
    multiview: ['label', 'input', 'rect'],
    audio: ['channel', 'label', 'subjectId', 'role'],
    intercom: ['cameraId', 'label', 'channel'],
  }

  it('Kopf, Abschnitte und Feldnamen', () => {
    const p = ton({}, kabel('sb.net', 'pult.aes'))
    const s = show()
    const r = buildRegieSignals(
      {
        equipment: [...s.equipment, ...p.equipment],
        cables: [...s.cables, ...p.cables],
        intercom: { systemName: 'A', channels: [{ id: 'k', name: 'Kamera' }], stations: [{ id: 's', name: 'Kamera 1', memberships: [{ channelId: 'k', talk: true, listen: true }] }] },
      },
      { einsZuEins: true },
    )
    const datei = JSON.parse(JSON.stringify(buildRegieFile(r, { appVersion: '1.2.3', exportedAt: '2026-12-22T10:00:00.000Z' })))
    expect({ ...datei, signals: undefined }).toEqual({
      kind: 'avplan-regie',
      formatVersion: 1,
      app: 'cable-planner',
      appVersion: '1.2.3',
      exportedAt: '2026-12-22T10:00:00.000Z',
      projectId: 'mc-projekt',
    })
    expect(Object.keys(datei.signals).sort()).toEqual(['audio', 'inputs', 'intercom'])
    for (const [abschnitt, zeilen] of Object.entries(datei.signals as Record<string, object[]>)) {
      for (const zeile of zeilen) for (const feld of Object.keys(zeile)) expect(ERLAUBT[abschnitt]).toContain(feld)
    }
  })

  it('ein leerer Plan behauptet nichts', () => {
    expect(buildRegieSignals({ equipment: [], cables: [] }).signals).toEqual({})
  })
})

describe('MCP camera_signal_map', () => {
  const projekt = { ...show(), metadata: { name: 'Show' } } as unknown as CablePlannerProject

  it('antwortet mit derselben Rechnung und nennt die Luecken englisch', () => {
    const a = beantworteWerkzeug(projekt, 'camera_signal_map')
    expect(a.daten.signals).toEqual(buildRegieSignals(show()).signals)
    expect(a.daten.gaps).toContainEqual({ section: 'intercom', message: 'The plan has no intercom stations.' })
    expect(a.text).toContain('3 switcher inputs')
  })

  it('sagt, wenn es den genannten Mischer nicht gibt', () => {
    expect(beantworteWerkzeug(projekt, 'camera_signal_map', { switcher: 'Gibt es nicht' }).text).toContain('Not found, default used: Gibt es nicht')
  })
})
