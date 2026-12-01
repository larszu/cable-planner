import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BLACKMAGIC_CATALOG } from '../src/renderer/lib/blackmagicCatalog'
import {
  FEED_PORT,
  feedOrigin,
  feedUrl,
  fotosInUse,
  inputSourceRef,
  normaliseSwitching,
  parseFeedList,
  setInputSource,
} from '../src/renderer/lib/switching'
import type { EquipmentItem } from '../src/renderer/types/equipment'

// #1376 Stufe 2 — Live-Feeds aus LZ Scopes auf Mischer-Eingaengen.

const atem = (): EquipmentItem => {
  const e = BLACKMAGIC_CATALOG.find((x) => x.template.name === 'Blackmagic ATEM 2 M/E Constellation 4K')
  if (!e) throw new Error('ATEM fehlt im Katalog')
  return {
    ...e.template,
    id: 'atem',
    x: 0,
    y: 0,
    deviceTypeId: e.deviceTypeId,
    inputs: (e.template.inputs ?? []).map((p, i) => ({ ...p, id: `atem-in-${i}` })),
    outputs: (e.template.outputs ?? []).map((p, i) => ({ ...p, id: `atem-out-${i}` })),
  } as unknown as EquipmentItem
}

describe('Adresse der Engine', () => {
  it('leer heisst dieser Rechner, Port ist der von LZ Scopes', () => {
    expect(feedOrigin('')).toBe(`http://127.0.0.1:${FEED_PORT}`)
    expect(feedOrigin(' regie-pc ')).toBe('http://regie-pc:4192')
    expect(feedOrigin('[::1]')).toBe('http://[::1]:4192')
  })

  it('Schema, Port, Pfad oder Fremdes werden abgelehnt', () => {
    for (const h of ['http://x', 'pc:4192', 'pc/out', 'a b', 'pc?x=1', 'evil.com#']) expect(feedOrigin(h)).toBeNull()
  })

  it('Feed-URL nur fuer gueltige Namen', () => {
    expect(feedUrl('http://127.0.0.1:4192', 'Cam_1')).toBe('http://127.0.0.1:4192/out/Cam_1.mjpeg')
    expect(feedUrl('http://127.0.0.1:4192', '../api')).toBeNull()
  })

  it('/api/outputs: nur Namen, doppelt und kaputt faellt weg', () => {
    expect(parseFeedList([{ name: 'A' }, { name: 'A' }, { name: 'b c' }, { url: 'x' }, null, { name: 'Testbild', viewers: 1 }])).toEqual(['A', 'Testbild'])
    expect(parseFeedList({ name: 'A' })).toEqual([])
  })

  it('die Desktop-CSP laesst Bilder und Abfragen zu genau diesem Port zu', () => {
    const main = readFileSync('src/main/index.ts', 'utf8')
    const img = /"img-src ([^;]*);/.exec(main)?.[1] ?? ''
    const connect = /"connect-src ([^;]*);/.exec(main)?.[1] ?? ''
    for (const d of [img, connect]) expect(d).toContain(`http://*:${FEED_PORT}`)
  })
})

describe('Feed am Eingang', () => {
  it('Feed und Bild schliessen sich aus; das Foto wird frei', () => {
    const mitBild = setInputSource(undefined, 'in:1', { fotoId: 'f' })
    const live = setInputSource(mitBild, 'in:1', { feed: 'Cam1' })
    expect(inputSourceRef(live, 'in:1')).toEqual({ feed: 'Cam1' })
    expect(fotosInUse(live).size).toBe(0)
  })

  it('ueberlebt Speichern und Laden; ungueltige Namen fallen weg', () => {
    const s = normaliseSwitching(atem(), { inputSources: { 'in:1': { feed: 'Cam1' }, 'in:2': { feed: '../x' } } })
    expect(s?.inputSources).toEqual({ 'in:1': { feed: 'Cam1' } })
  })
})
