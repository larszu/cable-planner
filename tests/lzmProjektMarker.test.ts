import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { findeProjektNummer, mitProjektNummer, MARKER_NAME } from '../src/main/util/lzmProjektMarker'

let root: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lzm-marker-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const marker = (dir: string, content: string) => writeFileSync(path.join(dir, MARKER_NAME), content)

describe('lzm Projektmarker', () => {
  it('findet den Marker im Ordner und weiter oben', () => {
    marker(root, JSON.stringify({ nummer: '2026_007' }))
    const tief = path.join(root, 'a', 'b')
    mkdirSync(tief, { recursive: true })
    expect(findeProjektNummer(path.join(root, 'plan.cableplan'))).toBe('2026_007')
    expect(findeProjektNummer(path.join(tief, 'plan.cableplan'))).toBe('2026_007')
  })
  it('der naechste Marker gewinnt', () => {
    marker(root, JSON.stringify({ nummer: '2026_001' }))
    const sub = path.join(root, 'x')
    mkdirSync(sub)
    marker(sub, JSON.stringify({ nummer: '2026_002' }))
    expect(findeProjektNummer(path.join(sub, 'p.json'))).toBe('2026_002')
  })
  it('liest auch das Altformat und Softwarenummern', () => {
    marker(root, JSON.stringify({ nummer: 'P2026-009' }))
    expect(findeProjektNummer(path.join(root, 'p.json'))).toBe('P2026-009')
    marker(root, JSON.stringify({ nummer: 'S2026_001' }))
    expect(findeProjektNummer(path.join(root, 'p.json'))).toBe('S2026_001')
  })
  it('ignoriert kaputte und fremde Marker', () => {
    marker(root, '{kaputt')
    expect(findeProjektNummer(path.join(root, 'p.json'))).toBeNull()
    marker(root, JSON.stringify({ nummer: 'quatsch' }))
    expect(findeProjektNummer(path.join(root, 'p.json'))).toBeNull()
  })
  it('traegt ein, ueberschreibt aber nie', () => {
    marker(root, JSON.stringify({ nummer: '2026_003' }))
    const f = path.join(root, 'p.cableplan')
    expect(mitProjektNummer({ metadata: { name: 'x' } }, f).metadata).toMatchObject({ projectNumber: '2026_003' })
    const vorhanden = { metadata: { projectNumber: '4711' } }
    expect(mitProjektNummer(vorhanden, f)).toBe(vorhanden)
    expect(mitProjektNummer(null, f)).toBeNull()
  })
})
