import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('AR-Begleitseite (#1411)', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string>; overrides: Record<string, unknown> }
  it('model-viewer laeuft mit three 0.185 ueber ein Override', () => {
    expect(pkg.dependencies['@google/model-viewer']).toBeDefined()
    expect(pkg.overrides['@google/model-viewer']).toEqual({ three: '$three' })
  })
  it('model-viewer wird nur dynamisch geladen, der Eintritt steht im Build', () => {
    const app = readFileSync('src/ar/ArApp.tsx', 'utf8')
    expect(app).toMatch(/import\('@google\/model-viewer'\)/)
    expect(app).not.toMatch(/from\s+'@google\/model-viewer'/)
    expect(readFileSync('vite.config.ts', 'utf8')).toContain("ar.html")
  })
})
