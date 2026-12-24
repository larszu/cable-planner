import { describe, expect, it } from 'vitest'
import { huelle, gepatcht } from '../scripts/lz-scopes-vendor.mjs'

describe('Scopes-Vendor: transitive Javascript imports', () => {
  it('includes the whole relative JS/MJS closure, declarations and JSON', () => {
    const source = new Map(Object.entries({
      'src/index.ts': "export { test } from '../server/lizenz.mjs';",
      'server/lizenz.mjs': "export { test } from './vendor/index.js';",
      'server/lizenz.d.mts': 'export declare const test: number;',
      'server/vendor/index.js': "export { test } from './check.js';",
      'server/vendor/index.d.ts': "export { test } from './check.ts';",
      'server/vendor/check.d.ts': 'export declare const test: number;',
      'server/vendor/check.js': "import './format.mjs'; import cfg from './config.json'; export const test = cfg.x;",
      'server/vendor/format.mjs': "import './check.js';",
      'server/vendor/config.json': '{"x":1}',
    }))
    const closure = huelle((rel: string) => source.get(rel) ?? null)
    expect([...closure.keys()].sort()).toEqual([...source.keys()].sort())
    expect(gepatcht('server/vendor/check.js', source.get('server/vendor/check.js'))).toBe(source.get('server/vendor/check.js'))
    expect(gepatcht('server/vendor/config.json', source.get('server/vendor/config.json'))).toBe(source.get('server/vendor/config.json'))
  })

  it('moves the segmented-control radius into an exact vendor token, without changing its calculation', () => {
    const tokens = ':root { --radius: 6px; --radius-lg: 10px; }'
    const components = '.seg { border-radius: calc(var(--radius) + 2px); }'
    expect(gepatcht('src/ui/tokens.css', tokens)).toBe(':root { --radius: 6px; --radius-lg: 10px; --radius-segment: calc(var(--radius) + 2px); }')
    expect(gepatcht('src/ui/components.css', components)).toBe('.seg { border-radius: var(--radius-segment); }')
    expect(() => gepatcht('src/ui/components.css', '.seg { border-radius: var(--radius-lg); }')).toThrow('Patch passt nicht mehr')
  })

  it('cleans only the exact pinned graticule statement whitespace and fails on upstream drift', () => {
    const context = '    // the top line belongs to channel names and unit: a mark up there is labelled below its line'
    const source = `    ctx.fillStyle = m.color; \n${context}\n    ctx.stroke(); \n`
    const transformed = gepatcht('src/graticule.ts', source)
    expect(transformed).toBe(`// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)\n    ctx.fillStyle = m.color;\n${context}\n    ctx.stroke(); \n`)
    expect(() => gepatcht('src/graticule.ts', source.replace('m.color; ', 'm.color;'))).toThrow('Patch passt nicht mehr')
    expect(() => gepatcht('src/graticule.ts', source.replace('top line', 'upper line'))).toThrow('Patch passt nicht mehr')
  })

  it('fails rather than silently dropping a missing module in the JS closure', () => {
    const source = new Map([
      ['src/index.ts', "import '../server/index.mjs';"],
      ['server/index.mjs', "export * from './missing.js';"],
    ])
    expect(() => huelle((rel: string) => source.get(rel) ?? null)).toThrow('upstream fehlt server/missing.js')
  })
})
