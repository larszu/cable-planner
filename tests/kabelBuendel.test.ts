// #1308 — mehrere Kabel entlang des Wegs eines Kabels buendeln.
import { describe, expect, it } from 'vitest'
import { BUENDEL_ABSTAND, buendelWege, trassenEcken, versetzteEcken } from '../src/renderer/lib/kabelBuendel'

// Gezeichneter Weg wie aus `CableEdge`: Quelle, Stummel, Ecken, Stummel, Ziel.
const leitWeg = [
  { x: 344, y: 155 },
  { x: 362, y: 155 },
  { x: 462, y: 155 },
  { x: 462, y: 419 },
  { x: 518, y: 419 },
  { x: 536, y: 419 },
]

describe('trassenEcken', () => {
  it('behaelt nur die Richtungswechsel, nicht Stummel und Zwischenpunkte', () => {
    expect(trassenEcken(leitWeg)).toEqual([
      { x: 462, y: 155 },
      { x: 462, y: 419 },
    ])
  })
})

describe('versetzteEcken', () => {
  it('haelt an einer rechtwinkligen Ecke auf beiden Abschnitten den Abstand', () => {
    const weg = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }]
    // Laufrichtung +x, links ist +y (Bildschirm-Koordinaten: unten).
    expect(versetzteEcken(weg, 8)).toEqual([
      { x: 92, y: 8 },
      { x: 92, y: 108 },
    ])
  })
})

describe('buendelWege', () => {
  // Drei Kabel aus Nachbar-Buchsen (22 px Reihe), das mittlere ist das Leitkabel.
  const kabel = [
    { id: 'oben', quelle: { x: 344, y: 133 }, ziel: { x: 536, y: 397 } },
    { id: 'leit', quelle: { x: 344, y: 155 }, ziel: { x: 536, y: 419 } },
    { id: 'unten', quelle: { x: 344, y: 177 }, ziel: { x: 536, y: 441 } },
  ]

  it('das Leitkabel behaelt seine Ecken, die anderen laufen parallel daneben', () => {
    const wege = buendelWege('leit', leitWeg, kabel)
    expect(wege.get('leit')).toEqual([{ x: 462, y: 155 }, { x: 462, y: 419 }])
    // Gemeinsamer Abschnitt im Abstand versetzt, Ein- und Auslauf auf der
    // Hoehe der eigenen Buchse — kein Haken zurueck zur Hoehe des Leitkabels.
    expect(wege.get('unten')).toEqual([{ x: 462 - BUENDEL_ABSTAND, y: 177 }, { x: 462 - BUENDEL_ABSTAND, y: 441 }])
    expect(wege.get('oben')).toEqual([{ x: 462 + BUENDEL_ABSTAND, y: 133 }, { x: 462 + BUENDEL_ABSTAND, y: 397 }])
  })

  it('die Reihenfolge folgt der Lage der Buchsen, nicht der Auswahl', () => {
    const umgekehrt = buendelWege('leit', leitWeg, [kabel[2], kabel[1], kabel[0]])
    expect(umgekehrt.get('unten')![0].y).toBeGreaterThan(umgekehrt.get('leit')![0].y)
    expect(umgekehrt.get('oben')![0].y).toBeLessThan(umgekehrt.get('leit')![0].y)
  })

  it('ein gerades Leitkabel bekommt eine Trasse aus zwei Punkten', () => {
    const gerade = [{ x: 0, y: 0 }, { x: 18, y: 0 }, { x: 382, y: 0 }, { x: 400, y: 0 }]
    const wege = buendelWege('a', gerade, [
      { id: 'a', quelle: { x: 0, y: 0 }, ziel: { x: 400, y: 0 } },
      { id: 'b', quelle: { x: 0, y: 22 }, ziel: { x: 400, y: 22 } },
    ])
    expect(wege.get('a')!.length).toBe(2)
    expect(wege.get('b')!.every((p) => p.y === 22)).toBe(true)
  })
})

describe('Auswahl und Buendeln im Store', () => {
  it('Umschalt-Klick sammelt, das zuerst gewaehlte Kabel fuehrt', async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    const s = useProjectStore.getState()
    s.setSelection(undefined, 'k1', undefined)
    s.toggleKabelAuswahl('k2')
    s.toggleKabelAuswahl('k3')
    expect(useProjectStore.getState().kabelAuswahl).toEqual(['k1', 'k2', 'k3'])
    expect(useProjectStore.getState().selectedCableId).toBe('k1')
    s.toggleKabelAuswahl('k2')
    expect(useProjectStore.getState().kabelAuswahl).toEqual(['k1', 'k3'])
    // Ein normaler Klick beendet die Mehrfachauswahl.
    s.setSelection(undefined, 'k3', undefined)
    expect(useProjectStore.getState().kabelAuswahl).toBeUndefined()
  })

  it('buendleKabel schreibt alle Wege in einem Schritt und fuehrt rechtwinklig', async () => {
    const { useProjectStore } = await import('../src/renderer/store/projectStore')
    const vorher = useProjectStore.getState().project
    useProjectStore.setState({
      project: {
        ...vorher,
        cables: [
          { id: 'a', routing: 'curved', waypoints: undefined },
          { id: 'b', routing: 'straight', waypoints: [{ x: 1, y: 1 }] },
          { id: 'c', routing: 'curved' },
        ] as never,
      },
    })
    useProjectStore.getState().buendleKabel(
      new Map([
        ['a', [{ x: 10, y: 0 }]],
        ['b', [{ x: 18, y: 8 }]],
      ]),
    )
    const cables = useProjectStore.getState().project.cables
    expect(cables.find((c) => c.id === 'a')).toMatchObject({ routing: 'orthogonal', waypoints: [{ x: 10, y: 0 }] })
    expect(cables.find((c) => c.id === 'b')).toMatchObject({ routing: 'orthogonal', waypoints: [{ x: 18, y: 8 }] })
    expect(cables.find((c) => c.id === 'c')).toMatchObject({ routing: 'curved' })
    useProjectStore.setState({ project: vorher })
  })
})

describe('buendelWegeAusProjekt (ohne Zeichenflaeche, fuer KI/MCP)', () => {
  it('rechnet die Buchsen aus dem Projekt und buendelt entlang der gespeicherten Wegpunkte', async () => {
    const { buendelWegeAusProjekt } = await import('../src/renderer/lib/kabelBuendel')
    const { rasterAus } = await import('../src/renderer/lib/raster')
    const { computeEquipmentLayout } = await import('../src/renderer/lib/equipmentLayout')
    const raster = rasterAus(11)
    const geraet = (id: string, x: number, y: number) => ({
      id, name: id, category: 'Other', x, y,
      inputs: [0, 1, 2].map((i) => ({ id: `${id}-in${i}`, name: `In ${i}`, type: 'BNC', connectorType: 'BNC', direction: 'in' })),
      outputs: [0, 1, 2].map((i) => ({ id: `${id}-out${i}`, name: `Out ${i}`, type: 'BNC', connectorType: 'BNC', direction: 'out' })),
    })
    const equipment = [geraet('a', 0, 0), geraet('b', 600, 330)] as never[]
    const q0 = computeEquipmentLayout(equipment[0], undefined, raster).portPos('a-out0', 'source')!
    const z0 = computeEquipmentLayout(equipment[1], undefined, raster).portPos('b-in0', 'target')!
    const kabel = (i: number, waypoints?: { x: number; y: number }[]) => ({
      id: `k${i}`, fromEquipmentId: 'a', fromPortId: `a-out${i}`, toEquipmentId: 'b', toPortId: `b-in${i}`, waypoints,
    })
    const cables = [
      kabel(0, [{ x: 400, y: q0.y }, { x: 400, y: z0.y }]),
      kabel(1),
      { id: 'kaputt', fromEquipmentId: 'a', fromPortId: 'gibts-nicht', toEquipmentId: 'b', toPortId: 'b-in2' },
    ] as never[]
    const { wege, uebersprungen } = buendelWegeAusProjekt({ cables, equipment }, 'k0', ['k1', 'kaputt'], raster)
    expect(uebersprungen).toEqual(['kaputt'])
    expect(wege.get('k0')).toEqual([{ x: 400, y: q0.y }, { x: 400, y: z0.y }])
    const q1 = computeEquipmentLayout(equipment[0], undefined, raster).portPos('a-out1', 'source')!
    // k1 liegt unter k0 -> innen, also links der gemeinsamen Senkrechten.
    expect(wege.get('k1')![0]).toEqual({ x: 400 - 8, y: q1.y })
  })
})
