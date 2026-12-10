// Beispielprojekt „Offene Regie" (#1363): eine IP-Regie nach ST 2110 mit
// rotem und blauem Mediennetz, Steuernetz, PTP-Uhr und NMOS — so, wie sie sich
// im Plan zeichnen laesst. Abnahme des Epics: der Plan-Check meldet darin
// keinen Fehler (`tests/ipRegieBeispiel.test.ts`).
//
// Eigener Aufbau mit generischen Geraeten und einem Steuer-Switch aus dem
// Katalog. Keine Daten und keine Grafik eines fremden Plans, keine Adressen
// einer echten Anlage: die Multicast-Gruppen kommen aus 239.0.0.0/8
// (administrativ begrenzt), Geraete tragen keine IP.
//
// Feste Ids statt UUIDs: das Beispiel ersetzt beim Laden das Projekt, und der
// Test kann Geraete beim Namen nehmen.
import type { Cable } from '../types/cable'
import type { ConnectorType, EquipmentItem, Port } from '../types/equipment'
import type { LocationFrame } from '../types/location'
import type { NetworkInterface } from '../types/network'
import type { CablePlannerProject } from '../types/project'
import type { SignalStandard } from '../types/cableSpec'
import { netgearAvTemplates } from './netgearAvCatalog'
import { collectFlows, allocateMulticast } from './multicastPlan'

const ROT = '#dc2626'
const BLAU = '#2563eb'
const STEUER = '#64748b'

interface Bau {
  equipment: EquipmentItem[]
  cables: Cable[]
  /** Naechster freier Port je Switch. */
  frei: Map<string, number>
}

const p = (id: string, name: string, connectorType: ConnectorType, extra: Partial<Port> = {}): Port =>
  ({ id, name, type: 'Ethernet', connectorType, ...extra }) as Port

/** `n` Essenz-Anschluesse: der Standard steht am Port, ein Kabel brauchen sie nicht. */
const essenz = (dev: string, kurz: string, name: string, n: number, standard: SignalStandard): Port[] =>
  Array.from({ length: n }, (_, i) =>
    p(`${dev}.${kurz}${i + 1}`, n > 1 ? `${name} ${i + 1}` : name, 'Generic', { type: 'IP', standard }),
  )

const nic = (dev: string, n: number, extra: Partial<NetworkInterface>): NetworkInterface => ({
  id: `${dev}#nic${n}`,
  role: 'unspecified',
  ...extra,
})

/** Ein Media-Switch: `n` Steckplaetze einer Sorte, alle beidseitig. */
const mediaSwitch = (
  id: string,
  name: string,
  x: number,
  y: number,
  slots: { n: number; typ: ConnectorType; label: string }[],
  rolle: 'media-primary' | 'media-secondary',
  querier: boolean,
): EquipmentItem => {
  let k = 0
  return {
    id,
    name,
    category: 'Networking',
    inputs: slots.flatMap((s) =>
      Array.from({ length: s.n }, () => p(`${id}.p${++k}`, `${s.label} ${k}`, s.typ, { direction: 'bidirectional' })),
    ),
    outputs: [],
    x,
    y,
    width: 240,
    height: 150,
    nodeColor: rolle === 'media-primary' ? ROT : BLAU,
    isRackDevice: true,
    rackUnits: 1,
    primaryInterfaceRole: rolle,
    ...(querier ? { igmpQuerier: true } : {}),
    networkInterfaces: [nic(id, 1, { label: 'PTP', role: rolle, ptpRole: 'boundary', ptpDomain: 127, ptpProfile: 'st2059-2' })],
  } as EquipmentItem
}

const kabel = (b: Bau, von: [string, string], nach: [string, string], extra: Partial<Cable>): void => {
  b.cables.push({
    id: `k${b.cables.length + 1}`,
    name: '',
    type: 'Fiber',
    color: STEUER,
    fromEquipmentId: von[0],
    fromPortId: von[1],
    toEquipmentId: nach[0],
    toPortId: nach[1],
    notes: '',
    routing: 'orthogonal',
    ...extra,
  } as Cable)
}

/** Ans Steuernetz: der naechste freie Kupferport des Steuer-Switches. */
const anSteuer = (b: Bau, id: string, portId: string): void => {
  const n = b.frei.get('ctl')!
  b.frei.set('ctl', n + 1)
  kabel(b, [id, portId], ['ctl', `ctl.o${n + 1}`], { type: 'Ethernet/RJ45', layer: 'control', length: 5 })
}

/** Den naechsten freien Port eines Switches belegen. */
const steck = (b: Bau, sw: string, ab = 1): [string, string] => {
  const n = Math.max(b.frei.get(sw) ?? 1, ab)
  b.frei.set(sw, n + 1)
  return [sw, `${sw}.p${n}`]
}

/**
 * Ein 2110-Geraet: zwei 25G-Anschluesse (rot, blau), ein Steueranschluss, dazu
 * seine Essenz-Anschluesse. Haengt sich selbst an Leaf rot, Leaf blau und den
 * Steuer-Switch.
 */
const ipGeraet = (
  b: Bau,
  id: string,
  name: string,
  category: string,
  x: number,
  y: number,
  io: { inputs?: Port[]; outputs?: Port[]; extra?: Partial<EquipmentItem> },
): EquipmentItem => {
  const e = {
    id,
    name,
    category,
    inputs: [
      p(`${id}.a`, '25G A (red)', 'SFP28', { direction: 'bidirectional' }),
      p(`${id}.b`, '25G B (blue)', 'SFP28', { direction: 'bidirectional' }),
      p(`${id}.c`, 'CTRL', 'Ethernet/RJ45', { direction: 'bidirectional' }),
      ...(io.inputs ?? []),
    ],
    outputs: io.outputs ?? [],
    x,
    y,
    width: 220,
    height: 70 + 16 * Math.max((io.inputs?.length ?? 0) + 3, io.outputs?.length ?? 0),
    networkInterfaces: [
      nic(id, 1, { label: 'Media A', role: 'media-primary', portId: `${id}.a`, ptpDomain: 127, ptpProfile: 'st2059-2', ptpRole: 'slave' }),
      nic(id, 2, { label: 'Media B', role: 'media-secondary', portId: `${id}.b`, ptpDomain: 127, ptpProfile: 'st2059-2', ptpRole: 'slave' }),
      nic(id, 3, { label: 'Control', role: 'control', portId: `${id}.c` }),
    ],
    ...io.extra,
  } as EquipmentItem
  b.equipment.push(e)
  kabel(b, [id, `${id}.a`], steck(b, 'leaf-red'), { color: ROT, layer: 'network', length: 5 })
  kabel(b, [id, `${id}.b`], steck(b, 'leaf-blue'), { color: BLAU, layer: 'network', length: 5 })
  anSteuer(b, id, `${id}.c`)
  return e
}

const rahmen = (name: string, x: number, y: number, width: number, height: number, color: string): LocationFrame => ({
  id: `rahmen-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  name,
  x,
  y,
  width,
  height,
  color,
})

export const createIpRegieBeispiel = (): CablePlannerProject => {
  const now = new Date().toISOString()
  const b: Bau = { equipment: [], cables: [], frei: new Map([['ctl', 0]]) }

  // ── Netze ────────────────────────────────────────────────────────────────
  const leaf = [{ n: 40, typ: 'SFP28' as const, label: '25G' }, { n: 4, typ: 'QSFP28' as const, label: '100G' }]
  const spine = [{ n: 16, typ: 'QSFP28' as const, label: '100G' }]
  b.equipment.push(
    mediaSwitch('spine-red', 'Spine switch red', 900, 60, spine, 'media-primary', true),
    mediaSwitch('leaf-red', 'Leaf switch red', 900, 260, leaf, 'media-primary', false),
    mediaSwitch('spine-blue', 'Spine switch blue', 1220, 60, spine, 'media-secondary', true),
    mediaSwitch('leaf-blue', 'Leaf switch blue', 1220, 260, leaf, 'media-secondary', false),
  )
  // Zwei 100G-Uplinks je Farbe, als Verbund.
  for (const farbe of ['red', 'blue'] as const)
    for (const i of [41, 42])
      kabel(b, [`leaf-${farbe}`, `leaf-${farbe}.p${i}`], steck(b, `spine-${farbe}`), {
        color: farbe === 'red' ? ROT : BLAU,
        layer: 'network',
        length: 3,
      })

  const netgear = netgearAvTemplates.find((t) => t.name.includes('M4250-40G8XF'))!
  b.equipment.push({
    ...netgear,
    id: 'ctl',
    name: 'Control switch',
    inputs: netgear.inputs.map((x, i) => ({ ...x, id: `ctl.i${i + 1}` })),
    outputs: netgear.outputs.map((x, i) => ({ ...x, id: `ctl.o${i + 1}` })),
    x: 1540,
    y: 60,
    width: 240,
    height: 150,
    primaryInterfaceRole: 'control',
  } as EquipmentItem)

  // ── Control + PTP, NMOS ──────────────────────────────────────────────────
  b.equipment.push({
    id: 'gm',
    name: 'PTP grandmaster',
    category: 'Sync',
    inputs: [
      p('gm.a', '25G A (red)', 'SFP28', { direction: 'bidirectional' }),
      p('gm.b', '25G B (blue)', 'SFP28', { direction: 'bidirectional' }),
      p('gm.c', 'CTRL', 'Ethernet/RJ45', { direction: 'bidirectional' }),
    ],
    outputs: [],
    x: 1540,
    y: 260,
    width: 220,
    height: 120,
    networkInterfaces: [
      nic('gm', 1, { label: 'PTP A', role: 'media-primary', portId: 'gm.a', ptpRole: 'grandmaster', ptpDomain: 127, ptpProfile: 'st2059-2' }),
      nic('gm', 2, { label: 'PTP B', role: 'media-secondary', portId: 'gm.b', ptpRole: 'grandmaster', ptpDomain: 127, ptpProfile: 'st2059-2' }),
    ],
  } as EquipmentItem)
  kabel(b, ['gm', 'gm.a'], steck(b, 'leaf-red'), { color: ROT, layer: 'network', standard: 'PTP', length: 3 })
  kabel(b, ['gm', 'gm.b'], steck(b, 'leaf-blue'), { color: BLAU, layer: 'network', standard: 'PTP', length: 3 })
  const steuer = (id: string, name: string, x: number, y: number) => {
    b.equipment.push({
      id,
      name,
      category: 'Control',
      inputs: [p(`${id}.c`, 'CTRL', 'Ethernet/RJ45', { direction: 'bidirectional' })],
      outputs: [],
      x,
      y,
      width: 220,
      height: 90,
      networkInterfaces: [nic(id, 1, { label: 'Control', role: 'control', portId: `${id}.c` })],
    } as EquipmentItem)
    anSteuer(b, id, `${id}.c`)
  }
  anSteuer(b, 'gm', 'gm.c')
  steuer('nmos-reg', 'NMOS registry', 1820, 60)
  steuer('bc', 'Broadcast controller', 1820, 170)

  // ── Quellen: Kamera ↔ CCU als eine Kette, die CCU spricht 2110 ───────────
  for (let i = 1; i <= 4; i++) {
    const y = 60 + (i - 1) * 190
    b.equipment.push({
      id: `cam${i}`,
      name: `Camera ${i}`,
      category: 'Cameras',
      inputs: [],
      outputs: [p(`cam${i}.f`, 'SMPTE fibre', 'Lemo', { type: 'Fiber', direction: 'bidirectional' })],
      x: 40,
      y,
      width: 180,
      height: 90,
    } as EquipmentItem)
    ipGeraet(b, `ccu${i}`, `CCU ${i}`, 'Cameras', 300, y, {
      inputs: [
        p(`ccu${i}.f`, 'SMPTE fibre', 'Lemo', { type: 'Fiber', direction: 'bidirectional' }),
        ...essenz(`ccu${i}`, 'ret', 'Return', 1, 'ST2110-20'),
      ],
      outputs: [
        ...essenz(`ccu${i}`, 'v', 'Video', 1, 'ST2110-20'),
        ...essenz(`ccu${i}`, 'au', 'Audio', 1, 'ST2110-30'),
        ...essenz(`ccu${i}`, 'anc', 'ANC', 1, 'ST2110-40'),
      ],
    })
    kabel(b, [`cam${i}`, `cam${i}.f`], [`ccu${i}`, `ccu${i}.f`], { layer: 'video', length: 50, name: `CAM ${i} ↔ CCU ${i}` })
  }

  // ── Mischer, Gateway, Displays, LED, Replay/Streaming, Audio ─────────────
  ipGeraet(b, 'mix', 'Vision mixer', 'Mixer', 620, 60, {
    inputs: essenz('mix', 'in', 'IP IN', 12, 'ST2110-20'),
    outputs: [
      ...essenz('mix', 'pgm', 'PGM', 1, 'ST2110-20'),
      ...essenz('mix', 'cln', 'Clean', 1, 'ST2110-20'),
      ...essenz('mix', 'aux', 'Aux', 4, 'ST2110-20'),
    ],
  })
  ipGeraet(b, 'gw', 'SDI gateway', 'Converter', 620, 420, {
    inputs: [
      ...Array.from({ length: 4 }, (_, i) => p(`gw.sdi-in${i + 1}`, `SDI IN ${i + 1}`, 'BNC', { type: 'BNC', direction: 'in' })),
      ...essenz('gw', 'rx', 'IP RX', 4, 'ST2110-20'),
    ],
    outputs: [
      ...Array.from({ length: 4 }, (_, i) => p(`gw.sdi-out${i + 1}`, `SDI OUT ${i + 1}`, 'BNC', { type: 'BNC', direction: 'out' })),
      ...essenz('gw', 'tx', 'IP TX', 4, 'ST2110-20'),
    ],
    extra: { flowLimit: { senders: 4, receivers: 4 } },
  })
  ipGeraet(b, 'mv', 'Multiviewer', 'Monitors', 620, 760, {
    inputs: essenz('mv', 'in', 'IP IN', 8, 'ST2110-20'),
    outputs: [p('mv.hdmi', 'HDMI OUT', 'HDMI', { type: 'HDMI', direction: 'out' })],
  })
  b.equipment.push({
    id: 'mon',
    name: 'Multiview monitor',
    category: 'Monitors',
    inputs: [p('mon.hdmi', 'HDMI IN', 'HDMI', { type: 'HDMI', direction: 'in' })],
    outputs: [],
    x: 300,
    y: 860,
    width: 200,
    height: 90,
  } as EquipmentItem)
  kabel(b, ['mv', 'mv.hdmi'], ['mon', 'mon.hdmi'], { type: 'HDMI', layer: 'video', length: 3 })
  ipGeraet(b, 'led', 'LED processor', 'LED', 900, 480, {
    inputs: essenz('led', 'in', 'IP IN', 2, 'ST2110-20'),
  })
  ipGeraet(b, 'replay', 'Replay server', 'Recorders', 900, 660, {
    inputs: [...essenz('replay', 'in', 'IP IN', 6, 'ST2110-20'), ...essenz('replay', 'anc', 'ANC IN', 4, 'ST2110-40')],
    outputs: essenz('replay', 'out', 'IP OUT', 2, 'ST2110-20'),
  })
  ipGeraet(b, 'enc', 'Streaming encoder', 'Streaming', 900, 900, {
    inputs: [...essenz('enc', 'v', 'Video IN', 1, 'ST2110-20'), ...essenz('enc', 'au', 'Audio IN', 1, 'ST2110-30')],
  })
  ipGeraet(b, 'pult', 'Audio console', 'Audio', 1220, 480, {
    inputs: essenz('pult', 'in', 'Audio IN', 16, 'ST2110-30'),
    outputs: essenz('pult', 'out', 'Audio OUT', 8, 'ST2110-30'),
  })
  ipGeraet(b, 'stage', 'Stagebox', 'Audio', 1220, 860, {
    inputs: essenz('stage', 'in', 'Audio IN', 2, 'ST2110-30'),
    outputs: essenz('stage', 'out', 'Audio OUT', 4, 'ST2110-30'),
  })

  // ── Breakout 1–3: dieselbe Einheit dreimal ───────────────────────────────
  for (let i = 1; i <= 3; i++) {
    const x = 1540 + (i - 1) * 300
    ipGeraet(b, `bo${i}-gw`, `Breakout ${i} gateway`, 'Converter', x, 620, {
      inputs: essenz(`bo${i}-gw`, 'rx', 'IP RX', 1, 'ST2110-20'),
      outputs: [p(`bo${i}-gw.hdmi`, 'HDMI OUT', 'HDMI', { type: 'HDMI', direction: 'out' })],
      extra: { flowLimit: { receivers: 1 } },
    })
    b.equipment.push({
      id: `bo${i}-mon`,
      name: `Breakout ${i} display`,
      category: 'Monitors',
      inputs: [p(`bo${i}-mon.hdmi`, 'HDMI IN', 'HDMI', { type: 'HDMI', direction: 'in' })],
      outputs: [],
      x,
      y: 800,
      width: 200,
      height: 90,
    } as EquipmentItem)
    kabel(b, [`bo${i}-gw`, `bo${i}-gw.hdmi`], [`bo${i}-mon`, `bo${i}-mon.hdmi`], { type: 'HDMI', layer: 'video', length: 3 })
  }

  // ── Multicast: aus dem Pool vergeben, wie es der Knopf in der Analyse tut ─
  const flows = collectFlows(b.equipment, b.cables)
  const multicast = { pool: '239.20.0.0/16', basePort: 5004, assignments: [] }
  const vergabe = allocateMulticast(flows, multicast)

  return {
    metadata: {
      name: 'Example: open control room (ST 2110)',
      description:
        'IP control room with a red and a blue media network, control network, PTP grandmaster and NMOS. ' +
        'Every 2110 device hangs on both networks; flows, multicast groups, link load and the PTP path follow from the plan.',
      createdAt: now,
      updatedAt: now,
      defaultVideoFormat: '1080p50',
      defaultPowerStandard: 'eu-230-1ph',
    },
    equipment: b.equipment,
    cables: b.cables,
    locations: [
      rahmen('Sources', 20, 20, 520, 780, '#34d399'),
      rahmen('Mixer / Gateway / Displays', 600, 20, 260, 1180, '#a78bfa'),
      rahmen('Red', 880, 20, 280, 400, ROT),
      rahmen('Blue', 1200, 20, 280, 400, BLAU),
      rahmen('Control + PTP / NMOS', 1520, 20, 540, 560, STEUER),
      rahmen('LED / Replay / Streaming', 880, 440, 280, 700, '#f472b6'),
      rahmen('Audio', 1200, 440, 280, 700, '#fbbf24'),
      rahmen('Breakout 1', 1520, 600, 260, 320, '#38bdf8'),
      rahmen('Breakout 2', 1820, 600, 260, 320, '#38bdf8'),
      rahmen('Breakout 3', 2120, 600, 260, 320, '#38bdf8'),
    ],
    multicast: { ...multicast, assignments: vergabe.assignments },
    ledPanelTypes: [
      // Planwert fuer das Beispiel, kein Datenblatt.
      { id: 'beispiel-p26', name: 'Example panel P2.6 (plan value)', pitchMm: 2.6, pixels: { x: 192, y: 192 }, sizeMm: { w: 500, h: 500 } },
    ],
    ledWalls: [{ id: 'wand', name: 'LED wall 10 × 10', panelTypeId: 'beispiel-p26', columns: 10, rows: 10 }],
    canvasState: { x: 0, y: 0, zoom: 0.5 },
  } as CablePlannerProject
}
