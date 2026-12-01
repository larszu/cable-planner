// #1384 — die KI bearbeitet einen BESTEHENDEN Plan: Auswahl als Kontext,
// Bearbeitungen als Vorschlag, Zustimmung, ein Undo-Schritt.
//
// Kein Sprachmodell: der Test spielt die Werkzeugaufrufe, die ein Modell fuer
// Lars' Leitbeispiel machen wuerde, ueber dieselbe Schicht wie der MCP-Weg in
// `App.tsx` (`beantworteKiBearbeitung`) und den echten Store.
import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { useProjectStore } from '../src/renderer/store/projectStore'
import { useUiStore } from '../src/renderer/store/uiStore'
import { projectHistory } from '../src/renderer/store/projectHistory'
import { beantworteKiBearbeitung, uebernehmeKiVorschlag, verwerfeKiVorschlag } from '../src/renderer/lib/kiVorschlag'
import { planeBearbeitung } from '../src/renderer/lib/planBearbeitung'
import { bearbeitungsKontext, leseBearbeitungsAntwort } from '../src/renderer/lib/kiBearbeitungFrage'
import { rasterAus } from '../src/renderer/lib/raster'
import { aktuellesRaster } from '../src/renderer/lib/aktuellesRaster'
import { computeEquipmentLayout } from '../src/renderer/lib/equipmentLayout'
import type { CablePlannerProject } from '../src/renderer/types/project'
import type { Cable } from '../src/renderer/types/cable'

const port = (id: string, name: string, direction: 'in' | 'out') => ({ id, name, type: 'BNC', connectorType: 'BNC', direction })

// Ein kleiner Regieaufbau: Kamera mit vier SDI-Ausgaengen auf den Mischer,
// der Mischer auf den Monitor. K001 ist von Hand verlegt (Wegpunkte), die
// anderen drei laufen frei — genau die Lage aus dem Leitbeispiel.
const geraete = () => [
  { id: 'cam', name: 'Kamera 1', category: 'Camera', x: 0, y: 0, inputs: [], outputs: [1, 2, 3, 4].map((i) => port(`cam-o${i}`, `SDI Out ${i}`, 'out')) },
  {
    id: 'mix',
    name: 'Mischer',
    category: 'Switcher',
    x: 660,
    y: 330,
    inputs: [1, 2, 3, 4, 5, 6].map((i) => port(`mix-i${i}`, `In ${i}`, 'in')),
    outputs: [port('mix-pgm', 'PGM', 'out')],
  },
  { id: 'mon', name: 'Monitor', category: 'Monitor', x: 1100, y: 0, inputs: [port('mon-i1', 'SDI In', 'in')], outputs: [] },
]

const kabel = (id: string, nr: string, von: string, vp: string, nach: string, np: string, waypoints?: Cable['waypoints']): Cable =>
  ({ id, cableNumber: nr, name: '', type: 'BNC', routing: 'curved', fromEquipmentId: von, fromPortId: vp, toEquipmentId: nach, toPortId: np, waypoints }) as Cable

// Die Ecken von K001 liegen auf der Hoehe seiner eigenen Buchsen — so, wie
// ein von Hand rechtwinklig verlegtes Kabel sie hat.
const buchse = (eqId: string, portId: string, seite: 'source' | 'target') =>
  computeEquipmentLayout(geraete().find((e) => e.id === eqId) as never, undefined, aktuellesRaster()).portPos(portId, seite)!
const LEITWEG = [
  { x: 400, y: buchse('cam', 'cam-o1', 'source').y },
  { x: 400, y: buchse('mix', 'mix-i1', 'target').y },
]

const startPlan = (basis: CablePlannerProject): CablePlannerProject =>
  ({
    ...basis,
    status: undefined,
    equipment: geraete(),
    cables: [
      kabel('k1', 'K001', 'cam', 'cam-o1', 'mix', 'mix-i1', LEITWEG),
      kabel('k2', 'K002', 'cam', 'cam-o2', 'mix', 'mix-i2'),
      kabel('k3', 'K003', 'cam', 'cam-o3', 'mix', 'mix-i3'),
      kabel('k4', 'K004', 'cam', 'cam-o4', 'mix', 'mix-i4'),
      kabel('k5', 'K005', 'mix', 'mix-pgm', 'mon', 'mon-i1'),
    ],
  }) as unknown as CablePlannerProject

let leer: CablePlannerProject

beforeEach(() => {
  leer ??= useProjectStore.getState().project
  // Durch `loadProject`, wie ein geoeffneter Plan: geheilt, Wegpunkte eingerastet.
  useProjectStore.getState().loadProject(startPlan(leer), undefined)
  useProjectStore.getState().setSelection(undefined, undefined, undefined)
  useUiStore.getState().setKiVorschlag(null)
  projectHistory.reset()
})

describe('#1384 — Leitbeispiel Ende zu Ende ueber die Werkzeugschicht', () => {
  it('„Lege alle Kabel von Kamera 1 zum Mischer den Weg des markierten Kabels entlang, leicht versetzt"', () => {
    // Der Mensch markiert K001.
    useProjectStore.getState().setSelection(undefined, 'k1', undefined)

    // 1. Das Modell fragt, was markiert ist.
    const auswahl = beantworteKiBearbeitung('get_selection', {})
    expect(auswahl.text).toContain('K001')
    expect((auswahl.daten.cables as Array<{ cableId: string }>)[0].cableId).toBe('k1')

    // 2. Es schlaegt die Bearbeitung vor. Der Plan bleibt unberuehrt.
    const vorher = useProjectStore.getState().project
    const antwort = beantworteKiBearbeitung('edit_plan', {
      edits: [{ op: 'route_along', leadCable: 'selected', from: 'Kamera 1', to: 'Mischer' }],
    })
    expect(antwort.daten.pendingConfirmation).toBe(true)
    expect(antwort.text).toContain('NOTHING IS CHANGED YET')
    expect(antwort.daten.changes).toEqual([expect.stringContaining('K002, K003, K004')])
    expect(useProjectStore.getState().project).toBe(vorher)
    expect(useUiStore.getState().kiVorschlag).not.toBeNull()

    // 3. Der Mensch uebernimmt.
    uebernehmeKiVorschlag()
    expect(useUiStore.getState().kiVorschlag).toBeNull()
    const leitweg = vorher.cables.find((c) => c.id === 'k1')!.waypoints!
    const nachher = useProjectStore.getState().project.cables
    const weg = (id: string) => nachher.find((c) => c.id === id)!
    expect(weg('k1').waypoints).toEqual(leitweg)
    // Parallel zur Senkrechten von K001, je 8 px weiter innen; Ein- und
    // Auslauf auf der eigenen Buchsenhoehe — kein Haken.
    const xs = ['k2', 'k3', 'k4'].map((id) => weg(id).waypoints!.map((p) => p.x))
    for (const x of xs) expect(x[0]).toBe(x[1])
    expect(new Set([leitweg[0].x, ...xs.map((x) => x[0])]).size).toBe(4)
    const abstaende = xs.map((x) => Math.abs(x[0] - leitweg[0].x)).sort((a, b) => a - b)
    expect(abstaende).toEqual([8, 16, 24])
    for (const id of ['k2', 'k3', 'k4']) expect(weg(id).routing).toBe('orthogonal')
    // Das Kabel zum Monitor gehoert nicht dazu.
    expect(weg('k5')).toEqual(vorher.cables.find((c) => c.id === 'k5'))

    // 4. Ein Strg+Z nimmt alles zurueck.
    projectHistory.undo()
    expect(useProjectStore.getState().project.cables).toEqual(vorher.cables)
  })

  it('verworfen heisst: nichts geaendert', () => {
    useProjectStore.getState().setSelection(undefined, 'k1', undefined)
    const vorher = useProjectStore.getState().project
    beantworteKiBearbeitung('edit_plan', { edits: [{ op: 'route_along', leadCable: 'selected' }] })
    verwerfeKiVorschlag()
    expect(uebernehmeKiVorschlag()).toBeNull()
    expect(useProjectStore.getState().project).toBe(vorher)
  })

  it('ohne Auswahl sagt es das, statt ein Kabel zu raten', () => {
    const a = beantworteKiBearbeitung('edit_plan', { edits: [{ op: 'route_along', leadCable: 'selected' }] })
    expect(a.daten.pendingConfirmation).toBe(false)
    expect((a.daten.refused as string[])[0]).toContain('No cable is selected')
    expect(useUiStore.getState().kiVorschlag).toBeNull()
  })
})

describe('#1384 — die anderen Bearbeitungen', () => {
  const raster = rasterAus(11)
  const plan = () => useProjectStore.getState().project

  it('loeschen und auf den frei gewordenen Eingang neu stecken geht in EINEM Vorschlag', () => {
    const v = planeBearbeitung(plan(), [
      { op: 'delete_cable', cable: 'K004' },
      { op: 'reconnect', cable: 'K003', end: 'to', device: 'Mischer', port: 'In 4' },
      { op: 'add_cable', from: 'Kamera 1', fromPort: 'SDI Out 4', to: 'Mischer', toPort: 'In 3' },
    ], raster)
    expect(v.abgelehnt).toEqual([])
    expect(v.aenderungen.map((a) => a.text)).toEqual([
      'Remove cable K004 (Kamera 1 › SDI Out 4 → Mischer › In 4)',
      'Reconnect K003: Mischer › In 3 → Mischer › In 4',
      'Add cable Kamera 1 › SDI Out 4 → Mischer › In 3',
    ])
  })

  it('umstecken auf einen belegten Eingang wird abgelehnt — mit dem Kabel, das dort steckt', () => {
    const v = planeBearbeitung(plan(), [{ op: 'reconnect', cable: 'K003', end: 'to', device: 'Mischer', port: 'In 1' }], raster)
    expect(v.aenderungen).toEqual([])
    expect(v.abgelehnt[0]).toContain('taken by K001')
  })

  it('ein Ausgang als Empfangsende wird abgelehnt', () => {
    const v = planeBearbeitung(plan(), [{ op: 'reconnect', cable: 'K005', end: 'to', device: 'Kamera 1', port: 'SDI Out 1' }], raster)
    expect(v.abgelehnt[0]).toContain('needs an input')
  })

  it('verschieben und umbenennen, auch ueber die Auswahl, als ein Undo-Schritt', () => {
    useProjectStore.getState().setSelection('mon', undefined, undefined)
    beantworteKiBearbeitung('edit_plan', {
      edits: [
        { op: 'move_device', device: 'selected', dx: 110 },
        { op: 'rename_device', device: 'selected', name: 'Regiemonitor' },
      ],
    })
    uebernehmeKiVorschlag()
    const mon = plan().equipment.find((e) => e.id === 'mon')!
    expect(mon).toMatchObject({ name: 'Regiemonitor', x: 1210, y: 0 })
    projectHistory.undo()
    expect(plan().equipment.find((e) => e.id === 'mon')).toMatchObject({ name: 'Monitor', x: 1100 })
  })

  it('angewendet wird gegen den Plan von JETZT, nicht gegen den beim Vorschlag', () => {
    useProjectStore.getState().setSelection(undefined, 'k1', undefined)
    beantworteKiBearbeitung('edit_plan', { edits: [{ op: 'delete_cable', cable: 'K002' }, { op: 'delete_cable', cable: 'K003' }] })
    // Inzwischen hat der Mensch K002 selbst geloescht.
    useProjectStore.getState().deleteCable('k2')
    uebernehmeKiVorschlag()
    expect(plan().cables.map((c) => c.cableNumber)).toEqual(['K001', 'K004', 'K005'])
  })

  it('eine unbekannte Operation nennt die bekannten', () => {
    const v = planeBearbeitung(plan(), [{ op: 'delete_device', device: 'Mischer' }], raster)
    expect(v.abgelehnt[0]).toContain('route_along')
  })
})

describe('#1384 — KI-Modus: Kontext und Antwort', () => {
  it('der Kontext nennt Kabel mit Kurzzeichen und die Auswahl', () => {
    const k = bearbeitungsKontext(useProjectStore.getState().project, { kabelIds: ['k1'] })
    expect(k).toContain('K001 | @cam SDI Out 1 -> @mix In 1')
    expect(k).toContain('SELECTED ON THE CANVAS: cable @k1')
  })

  it('liest die Antwort auch mit Text drumherum', () => {
    expect(leseBearbeitungsAntwort('Hier:\n{"edits":[{"op":"delete_cable","cable":"selected"}],"newDevices":false}\n')).toEqual({
      edits: [{ op: 'delete_cable', cable: 'selected' }],
      newDevices: false,
    })
  })
})

describe('#1384 — Verdrahtung', () => {
  const lies = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8')

  it('edit_plan gibt es nur mit Schreib-Erlaubnis, get_selection immer', () => {
    const server = lies('src/main/mcp/mcpServer.ts')
    const block = server.slice(server.indexOf('if (state.schreibenErlaubt)'))
    expect(block).toContain("'edit_plan'")
    expect(server.slice(0, server.indexOf('if (state.schreibenErlaubt)'))).toContain("'get_selection'")
  })

  it('App.tsx leitet beide in die Vorschlagsschicht, nicht in den direkten Schreibweg', () => {
    const app = lies('src/renderer/App.tsx')
    const stelle = app.indexOf('KI_BEARBEITUNGS_WERKZEUGE as readonly string[]')
    expect(stelle).toBeGreaterThan(-1)
    expect(stelle).toBeLessThan(app.indexOf('MCP_SCHREIBWERKZEUGE as readonly string[]'))
  })
})
