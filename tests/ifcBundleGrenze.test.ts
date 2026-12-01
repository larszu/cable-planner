// #1352 — web-ifc (~6 MB JS + 1,6 MB WASM) bleibt hinter einem dynamischen
// import(). Ein einziger statischer Import, auch mittelbar ueber
// lib/ifc/ifcLaden.ts, legte es bei jedem Start in den Haupt-Chunk.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stripComments } from './support/stripComments'

const dateien = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? dateien(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
  })

const quellen = ['src/renderer', 'src/viewer', 'src/mobile'].flatMap(dateien).map((p) => ({ p, c: stripComments(readFileSync(p, 'utf8')) }))

describe('web-ifc bleibt lazy', () => {
  it('nur lib/ifc/ifcLaden.ts und der Huellen-Worker (#1357) importieren web-ifc', () => {
    const treffer = quellen.filter(({ c }) => /from\s+'web-ifc(\/[^']*)?'|import\('web-ifc'\)/.test(c)).map(({ p }) => p).sort()
    expect(treffer).toEqual(['src/renderer/lib/ifc/ifcHuelleWorker.ts', 'src/renderer/lib/ifc/ifcLaden.ts'])
  })

  it('der Huellen-Worker wird nur als Worker erzeugt, nie importiert', () => {
    const importiert = quellen.filter(({ c }) => /from\s+'[^']*ifcHuelleWorker'|import\('[^']*ifcHuelleWorker'\)/.test(c)).map(({ p }) => p)
    expect(importiert).toEqual([])
    const erzeugt = quellen.filter(({ c }) => /new Worker\(new URL\('\.\/ifcHuelleWorker\.ts', import\.meta\.url\)/.test(c)).map(({ p }) => p)
    expect(erzeugt).toEqual(['src/renderer/lib/ifc/huelleLaden.ts'])
  })

  it('huelleLaden wird nirgends statisch importiert', () => {
    const statisch = quellen.filter(({ c }) => /^import[^;]*from\s+'[^']*ifc\/huelleLaden'/m.test(c)).map(({ p }) => p)
    expect(statisch).toEqual([])
  })

  it('ifcLaden wird nirgends statisch importiert', () => {
    const statisch = quellen.filter(({ c }) => /^import[^;]*from\s+'[^']*ifc\/ifcLaden'/m.test(c)).map(({ p }) => p)
    expect(statisch).toEqual([])
    expect(quellen.some(({ c }) => /import\('[^']*ifc\/ifcLaden'\)/.test(c))).toBe(true)
  })
})
