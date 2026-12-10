// #1317 — „Manchmal muss man eine Stufe rein oder raus zoomen, damit man ein
// Kabel verschieben kann." Kanten liegen in ReactFlow UNTER den Knoten; am
// Kabelende lag der Port-Griff obenauf (Zielende immer, Quellende unter 75 %
// Zoom, weil dort die Griff-Trefferflaeche waechst). In der Greifzonen-Szene
// nachgestellt: Kabel auswaehlen, Zielende auf einen freien Port ziehen —
// vorher oeffnete sich bei 50 % und 100 % „Neues Kabel", nachher steckt das
// Ende um.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Edge } from 'reactflow'
import { AUSGEWAEHLTES_KABEL_Z, hebeAusgewaehltesKabel } from '../src/renderer/lib/kantenEbene'
import { RASTER_MINDEST } from '../src/renderer/lib/raster'

const kante = (id: string): Edge => ({ id, source: 'a', target: 'b', type: 'cable' })

describe('das ausgewaehlte Kabel liegt ueber den Geraeten', () => {
  it('hebt nur das ausgewaehlte, die anderen behalten ihre Identitaet', () => {
    const kanten = [kante('k1'), kante('k2'), kante('k3')]
    const neu = hebeAusgewaehltesKabel(kanten, 'k2')
    expect(neu[1].zIndex).toBe(AUSGEWAEHLTES_KABEL_Z)
    expect(neu[0]).toBe(kanten[0])
    expect(neu[2]).toBe(kanten[2])
    expect(hebeAusgewaehltesKabel(kanten, undefined)).toBe(kanten)
  })

  it('ueber den Geraeten (z 0), unter den Fotomarken (z 1000)', () => {
    expect(AUSGEWAEHLTES_KABEL_Z).toBeGreaterThan(0)
    expect(AUSGEWAEHLTES_KABEL_Z).toBeLessThan(1000)
  })

  it('der Canvas gibt ReactFlow die gehobenen Kanten', () => {
    const src = readFileSync('src/renderer/components/Canvas/CanvasArea.tsx', 'utf8')
    expect(src).toMatch(/edges=\{kantenMitAuswahl\}/)
    expect(src).toMatch(/hebeAusgewaehltesKabel\(angezeigteKanten, selectedCableId\)/)
  })

  it('der Umsteck-Griff reicht nicht in den Nachbar-Port', () => {
    const src = readFileSync('src/renderer/components/Canvas/CanvasArea.tsx', 'utf8')
    const r = Number(src.match(/const EDGE_UPDATER_RADIUS = (\d+)/)?.[1])
    expect(r).toBeGreaterThan(0)
    expect(r).toBeLessThan(RASTER_MINDEST.PORT_ROW / 2)
  })
})
