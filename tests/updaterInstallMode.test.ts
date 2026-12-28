import { describe, expect, it } from 'vitest'
import {
  decideInstallMode,
  macSignatureAllowsAutoUpdate,
  releasePageUrl,
} from '../src/main/util/updateInstallMode'
import { updaterUiAction } from '../src/renderer/lib/updaterStatus'

// #1378 — "Jetzt neu starten" tat nichts. Die Ausgaben unten sind die echte
// Form von `codesign -dv --verbose=2`: ad-hoc so, wie electron-builder mit
// `identity: '-'` signiert, Developer ID so, wie eine notarisierte App aussieht.
const ADHOC = `Executable=/Applications/LZ Cable Planner.app/Contents/MacOS/LZ Cable Planner
Identifier=net.cableplanner.app
Format=app bundle with Mach-O universal (x86_64 arm64)
CodeDirectory v=20400 size=520 flags=0x20002(adhoc,linker-signed) hashes=5+7 location=embedded
Signature=adhoc
Info.plist entries=27
TeamIdentifier=not set
Sealed Resources version=2 rules=13 files=40
Internal requirements count=0 size=12`

const DEVELOPER_ID = `Executable=/Applications/LZ Cable Planner.app/Contents/MacOS/LZ Cable Planner
Identifier=net.cableplanner.app
CodeDirectory v=20500 size=520 flags=0x10000(runtime) hashes=5+7 location=embedded
Authority=Developer ID Application: Lars Zumpe (ABCDE12345)
Authority=Developer ID Certification Authority
Authority=Apple Root CA
Timestamp=01.12.2026 at 10:00:00
TeamIdentifier=ABCDE12345
Runtime Version=15.0.0`

describe('macSignatureAllowsAutoUpdate', () => {
  it('lehnt die ad-hoc-Signatur der Releases ab', () => {
    expect(macSignatureAllowsAutoUpdate(ADHOC)).toBe(false)
  })
  it('lässt eine Developer-ID-Signatur zu', () => {
    expect(macSignatureAllowsAutoUpdate(DEVELOPER_ID)).toBe(true)
  })
  it('lehnt eine unsignierte App ab', () => {
    expect(macSignatureAllowsAutoUpdate('/Applications/X.app: code object is not signed at all')).toBe(false)
  })
})

describe('decideInstallMode', () => {
  it('macOS ad-hoc → manuell', () => {
    expect(decideInstallMode({ platform: 'darwin', portable: false, codesignOutput: ADHOC })).toEqual({
      auto: false,
      reason: 'mac-unsigned',
    })
  })
  it('macOS ohne lesbares codesign → manuell (kein Knopf, der nichts tut)', () => {
    expect(decideInstallMode({ platform: 'darwin', portable: false, codesignOutput: null }).auto).toBe(false)
  })
  it('macOS mit Developer ID → automatisch', () => {
    expect(decideInstallMode({ platform: 'darwin', portable: false, codesignOutput: DEVELOPER_ID }).auto).toBe(true)
  })
  it('Windows installiert → automatisch, portable → manuell', () => {
    expect(decideInstallMode({ platform: 'win32', portable: false, codesignOutput: null }).auto).toBe(true)
    expect(decideInstallMode({ platform: 'win32', portable: true, codesignOutput: null })).toEqual({
      auto: false,
      reason: 'portable',
    })
  })
  it('Linux → automatisch', () => {
    expect(decideInstallMode({ platform: 'linux', portable: false, codesignOutput: null }).auto).toBe(true)
  })
})

describe('releasePageUrl', () => {
  it('zeigt auf den Tag der Version, ohne doppeltes v', () => {
    expect(releasePageUrl('9.4.1')).toBe('https://github.com/larszu/cable-planner/releases/tag/v9.4.1')
    expect(releasePageUrl('v9.4.1')).toBe('https://github.com/larszu/cable-planner/releases/tag/v9.4.1')
  })
  it('fällt ohne Version auf das neueste Release zurück', () => {
    expect(releasePageUrl()).toBe('https://github.com/larszu/cable-planner/releases/latest')
  })
})

describe('updaterUiAction', () => {
  it('zeigt einen Fehler, sobald der Nutzer den Updater angefasst hat', () => {
    expect(updaterUiAction({ state: 'error' }, true)).toEqual({ kind: 'show-error' })
  })
  it('lässt einen Fehler des stillen Start-Checks still', () => {
    expect(updaterUiAction({ state: 'error' }, false)).toEqual({ kind: 'none' })
  })
  it('bietet nach dem Download den Neustart an', () => {
    expect(updaterUiAction({ state: 'downloaded', version: '9.5.0' }, false)).toEqual({
      kind: 'offer-restart',
      version: '9.5.0',
    })
  })
  it('fragt nach dem stillen Start-Check, ob geladen werden soll (#1544)', () => {
    expect(updaterUiAction({ state: 'available', version: '9.5.0', notes: 'Neu' }, false)).toMatchObject({
      kind: 'ask-download',
      version: '9.5.0',
      notes: 'Neu',
    })
    // Nach „Auf Updates prüfen“ fragt schon das Ergebnis der Prüfung.
    expect(updaterUiAction({ state: 'available', version: '9.5.0' }, true)).toEqual({ kind: 'none' })
  })
  it('bietet im manuellen Weg die Download-Seite an', () => {
    expect(updaterUiAction({ state: 'manual-available', version: '9.5.0', reason: 'portable' }, false)).toEqual({
      kind: 'offer-download',
      version: '9.5.0',
      reason: 'portable',
    })
  })
})
