import { describe, expect, it } from 'vitest'
import { hatSichBewegt } from '../src/renderer/lib/ziehEnde'
import canvasSrc from '../src/renderer/components/Canvas/CanvasArea.tsx?raw'

// #1431 — ein Klick auf einen Rahmen rastete die Lage nur im Store ein.
describe('Klick ohne Bewegung (#1431)', () => {
  it('gleiche Lage = nicht bewegt, auch bei krummen Kommazahlen', () => {
    expect(hatSichBewegt({ x: 281.82, y: -180.71 }, { x: 281.82, y: -180.71 })).toBe(false)
  })
  it('jede Abweichung = bewegt; ohne Startwert gilt der Zug als bewegt', () => {
    expect(hatSichBewegt({ x: 0, y: 0 }, { x: 0.01, y: 0 })).toBe(true)
    expect(hatSichBewegt(undefined, { x: 1, y: 1 })).toBe(true)
  })
  it('onNodeDragStop rastet nur nach einem echten Zug ein und gleicht den Rahmen in der Anzeige ab', () => {
    const stop = canvasSrc.slice(canvasSrc.indexOf('const onNodeDragStop'), canvasSrc.indexOf('const onEdgesChange'))
    expect(stop).toMatch(/bewegt && Number\.isFinite\(px\)/)
    expect(stop).toMatch(/hatSichBewegt\(dragStartPositionsRef\.current\.get\(node\.id\), node\.position\)/)
    // Store und Anzeige des Rahmens gemeinsam
    const rahmen = stop.slice(stop.indexOf("node.type === 'location'"))
    expect(rahmen.match(/setRfNodes/g)?.length).toBeGreaterThanOrEqual(2)
  })
})

import { useProjectStore } from '../src/renderer/store/projectStore'
import { useUiStore } from '../src/renderer/store/uiStore'

describe('Rahmen um Geraete liegt auf dem Raster (#1431)', () => {
  it('Lage und Kanten sind Vielfache des Rasters und umschliessen die Geraete', () => {
    useUiStore.setState({ snapToGrid: true, gridSize: 11 })
    // Absichtlich neben dem Raster: ein Geraet, das nach Vielfachen von 11 liegt,
    // haette den Fehler nie gezeigt.
    const eq = { id: 'g1', x: 77.5, y: 53.3, width: 123, height: 77 } as never as { id: string; x: number; y: number }
    useProjectStore.setState((s) => ({ project: { ...s.project, equipment: [eq as never], locations: [] } }))
    const st = useProjectStore.getState()
    st.addLocationAroundEquipment([eq.id])
    const l = useProjectStore.getState().project.locations!.at(-1)!
    expect(l.x + l.width).toBeGreaterThanOrEqual(77.5 + 123)
    for (const v of [l.x, l.y, l.x + l.width, l.y + l.height]) expect(Math.abs(v % 11)).toBe(0)
    expect(l.x).toBeLessThanOrEqual(eq.x)
    expect(l.y).toBeLessThanOrEqual(eq.y)
  })
})

describe('addLocation rastet auf das Raster (#1431)', () => {
  it('krumme Lage und Groesse werden Vielfache des Rasters; ohne Raster bleibt alles', () => {
    useProjectStore.setState((s) => ({ project: { ...s.project, locations: [] } }))
    useUiStore.setState({ snapToGrid: true, gridSize: 11 })
    useProjectStore.getState().addLocation({ x: 281.82, y: -180.71, width: 363, height: 241 })
    const l = useProjectStore.getState().project.locations!.at(-1)!
    for (const v of [l.x, l.y, l.width, l.height]) expect(Math.abs(v % 11)).toBe(0)
    useUiStore.setState({ snapToGrid: false })
    useProjectStore.getState().addLocation({ x: 281.82, y: 5 })
    expect(useProjectStore.getState().project.locations!.at(-1)!.x).toBe(281.82)
    useUiStore.setState({ snapToGrid: true })
  })
})
