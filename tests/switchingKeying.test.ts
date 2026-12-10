import { describe, expect, it } from 'vitest'
import { BLACKMAGIC_CATALOG } from '../src/renderer/lib/blackmagicCatalog'
import {
  allRoutes,
  applyKey,
  buildInnerMatrix,
  chromaAlpha,
  composeSource,
  fotosInUse,
  inputSourceRef,
  lumaAlpha,
  normaliseSwitching,
  setInputSource,
  switchingProfileFor,
  type SimState,
  type SwitchingState,
} from '../src/renderer/lib/switching'
import type { EquipmentItem } from '../src/renderer/types/equipment'

// #1376 — echte Bilder auf Eingaengen und Keys, die ueber die Pixel stanzen.

const device = (switching?: SwitchingState): EquipmentItem => {
  const e = BLACKMAGIC_CATALOG.find((x) => x.template.name === 'Blackmagic ATEM 2 M/E Constellation 4K')
  if (!e) throw new Error('ATEM fehlt im Katalog')
  const t = e.template
  return {
    id: 'atem',
    name: t.name,
    category: t.category,
    x: 0,
    y: 0,
    deviceTypeId: e.deviceTypeId,
    inputs: (t.inputs ?? []).map((p, i) => ({ ...p, id: `atem-in-${i}` })),
    outputs: (t.outputs ?? []).map((p, i) => ({ ...p, id: `atem-out-${i}` })),
    switching,
  } as unknown as EquipmentItem
}

const pgm = (switching: SwitchingState) => {
  const d = device(switching)
  const matrix = buildInnerMatrix(d, switchingProfileFor(d), switching)
  const sim: SimState = { switching, runs: {} }
  return composeSource({ matrix, routes: allRoutes(d, matrix, switching), sim }, 'pgm')
}

const px = (...rgba: number[]) => new Uint8ClampedArray(rgba)

describe('Bild am Eingang', () => {
  it('legen, ersetzen, wegnehmen; das Foto bleibt nur, solange es gebraucht wird', () => {
    const s1 = setInputSource(undefined, 'in:3', { fotoId: 'gruen' })
    expect(inputSourceRef(s1, 'in:3')).toEqual({ fotoId: 'gruen' })
    expect([...fotosInUse(s1)]).toEqual(['gruen'])
    const s2 = setInputSource(s1, 'in:3', undefined)
    expect(s2.inputSources).toBeUndefined()
    expect(fotosInUse(s2).size).toBe(0)
  })

  it('ueberlebt Speichern und Laden; Unsinn faellt weg', () => {
    const raw = { inputSources: { 'in:2': { fotoId: 'f' }, 'mp:1': { fotoId: 'x' }, 'in:4': {} } }
    expect(normaliseSwitching(device(), raw)?.inputSources).toEqual({ 'in:2': { fotoId: 'f' } })
  })
})

describe('Key-Vorschrift aus dem Zustand', () => {
  const basis: SwitchingState = { routes: { 'me:1/pgm': 'in:1', 'me:1/key:1/fill': 'in:2' } }

  it('ein frischer Keyer stanzt Luma mit dem Fill selbst', () => {
    const ops = pgm({ ...basis, keyers: { 'me:1/key:1': { onAir: true } } })
    expect(ops.find((o) => o.leaf === 'in:2')?.key).toEqual({ type: 'luma', clip: 0.1, gain: 0.5 })
    expect(ops.find((o) => o.leaf === 'in:1')?.key).toBeUndefined()
  })

  it('Luma mit eigener Key-Quelle nimmt deren Helligkeit', () => {
    const ops = pgm({
      routes: { ...basis.routes, 'me:1/key:1/key': 'in:5' },
      keyers: { 'me:1/key:1': { onAir: true, clip: 0.3, gain: 0.9 } },
    })
    expect(ops.find((o) => o.leaf === 'in:2')?.key).toEqual({ type: 'luma', matte: 'in:5', clip: 0.3, gain: 0.9 })
  })

  it('Chroma traegt Farbton und Bereich, Pattern und DVE stanzen nicht ueber Pixel', () => {
    const chroma = pgm({ ...basis, keyers: { 'me:1/key:1': { onAir: true, type: 'chroma', hue: 240 } } })
    expect(chroma.find((o) => o.leaf === 'in:2')?.key).toEqual({ type: 'chroma', hue: 240, range: 60 })
    const dve = pgm({ ...basis, keyers: { 'me:1/key:1': { onAir: true, type: 'dve' } } })
    expect(dve.find((o) => o.leaf === 'in:2')?.key).toBeUndefined()
  })

  it('Mediaplayer: ohne Key-Quelle und mit „MP Key“ zaehlt der Alphakanal des PNG', () => {
    const r = { 'me:1/pgm': 'in:1', 'me:1/key:1/fill': 'mp:1', 'mp:1/still': 'still:1' }
    const selbst = pgm({ routes: r, keyers: { 'me:1/key:1': { onAir: true } } })
    expect(selbst.find((o) => o.leaf === 'mp:1')?.key).toEqual({ type: 'alpha', matte: 'mp:1' })
    const mpKey = pgm({ routes: { ...r, 'me:1/key:1/key': 'mpkey:1' }, keyers: { 'me:1/key:1': { onAir: true } } })
    expect(mpKey.find((o) => o.leaf === 'mp:1')?.key).toEqual({ type: 'alpha', matte: 'mp:1' })
  })

  it('ein DSK stanzt wie ein Luma-Keyer', () => {
    const ops = pgm({ routes: { 'me:1/pgm': 'in:1', 'dsk:1/fill': 'in:4' }, keyers: { 'dsk:1': { onAir: true } } })
    expect(ops.find((o) => o.leaf === 'in:4')?.key?.type).toBe('luma')
  })

  it('Regler aus der Datei werden auf ihren Bereich begrenzt', () => {
    const s = normaliseSwitching(device(), { keyers: { 'me:1/key:1': { type: 'chroma', clip: 4, hue: -30, range: 999 } } })
    expect(s?.keyers?.['me:1/key:1']).toEqual({ type: 'chroma', clip: 1, hue: 330, range: 180 })
  })
})

describe('Pixel', () => {
  it('Luma: Schwarz faellt weg, Weiss bleibt, Clip verschiebt die Schwelle', () => {
    expect(lumaAlpha(0, 0, 0, 0.1, 0.5)).toBe(0)
    expect(lumaAlpha(255, 255, 255, 0.1, 0.5)).toBe(1)
    expect(lumaAlpha(128, 128, 128, 0.1, 0.5)).toBeGreaterThan(lumaAlpha(128, 128, 128, 0.4, 0.5))
  })

  it('Chroma: Studio-Gruen faellt weg, Haut, Grau und Blau bleiben', () => {
    expect(chromaAlpha(40, 180, 60, 120, 60)).toBe(0)
    expect(chromaAlpha(220, 170, 140, 120, 60)).toBe(1)
    expect(chromaAlpha(128, 128, 128, 120, 60)).toBe(1)
    expect(chromaAlpha(30, 60, 200, 120, 60)).toBe(1)
    // Blauer Hintergrund mit Blau als Stanzfarbe.
    expect(chromaAlpha(30, 60, 200, 225, 60)).toBe(0)
  })

  it('applyKey: Luma ueber eine eigene Key-Quelle, PNG-Transparenz bleibt erhalten', () => {
    const fill = px(200, 0, 0, 255, 200, 0, 0, 128)
    applyKey(fill, px(255, 255, 255, 255, 255, 255, 255, 255), { type: 'luma', matte: 'in:5', clip: 0.1, gain: 0.5 })
    expect([fill[3], fill[7]]).toEqual([255, 128])
    const schwarz = px(200, 0, 0, 255)
    applyKey(schwarz, px(0, 0, 0, 255), { type: 'luma', matte: 'in:5', clip: 0.1, gain: 0.5 })
    expect(schwarz[3]).toBe(0)
  })

  it('applyKey: Alpha ersetzt den Kanal statt ihn zu quadrieren', () => {
    const fill = px(255, 255, 255, 128)
    applyKey(fill, null, { type: 'alpha', matte: 'mp:1' })
    expect(fill[3]).toBe(128)
  })

  it('applyKey: Chroma stanzt Gruen aus dem Fill selbst', () => {
    const fill = px(40, 180, 60, 255, 220, 170, 140, 255)
    applyKey(fill, null, { type: 'chroma', hue: 120, range: 60 })
    expect([fill[3], fill[7]]).toEqual([0, 255])
  })
})
