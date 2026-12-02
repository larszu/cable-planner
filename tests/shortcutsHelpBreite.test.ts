// Die Tastatur-Ansicht der Kuerzeluebersicht darf im Dialog nicht abgeschnitten werden.
// Gemessen im Electron-Build (2026-12-02): Dialog 512 px, Tastatur min. 34rem = 544 px,
// `overflow-x-auto` mit ausgeblendeter Leiste -> rechte Tasten unsichtbar.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const REM_PX = 16
const MAX_BREITE_REM: Record<string, number> = { sm: 24, md: 28, lg: 32, xl: 36, '2xl': 42, '3xl': 48, '4xl': 56, '5xl': 64, '6xl': 72 }

describe('ShortcutsHelp Breite', () => {
  it('der Dialog ist breiter als die Mindestbreite der Tastatur (plus Rand)', () => {
    const src = readFileSync('src/renderer/components/Layout/ShortcutsHelp.tsx', 'utf8')
    const tastatur = Number(/min-w-\[(\d+(?:\.\d+)?)rem\]/.exec(src)?.[1])
    const dialog = MAX_BREITE_REM[/maxWidth="([^"]+)"/.exec(src)?.[1] ?? '']
    expect(tastatur).toBeGreaterThan(0)
    expect(dialog).toBeDefined()
    // 3 rem = Innenabstand links/rechts im Dialog
    expect((dialog - 3) * REM_PX).toBeGreaterThanOrEqual(tastatur * REM_PX)
  })
})
