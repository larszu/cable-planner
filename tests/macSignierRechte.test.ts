// Unter Hardened Runtime sperrt macOS Kamera und Mikrofon ohne passendes
// Entitlement, ohne Rueckfrage und ohne Eintrag in den Systemeinstellungen.
// Der Barcode-Scanner im Lager und die Quellen der Scopes brauchen beides.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..')
const { signierung } = createRequire(join(ROOT, 'package.json'))('./scripts/signierung.cjs')
const konfiguration = readFileSync(join(ROOT, 'electron-builder.js'), 'utf8')
const RECHTE = 'build/entitlements.mac.plist'

describe('macOS-Signierung: Geraeterechte', () => {
  it('gibt die Rechtedatei an den Signier-Baustein', () => {
    expect(konfiguration).toContain(`anwenden(basis, { entitlements: '${RECHTE}' })`)
  })

  it('setzt sie nur mit Zertifikat', () => {
    const mit = signierung({ entitlements: RECHTE }, { CSC_LINK: 'x', CSC_KEY_PASSWORD: 'y' })
    expect(mit.mac).toMatchObject({ hardenedRuntime: true, entitlements: RECHTE, entitlementsInherit: RECHTE })
    expect(signierung({ entitlements: RECHTE }, {}).mac.identity).toBe('-')
  })

  it('erlaubt Kamera, Mikrofon und den JIT von Electron', () => {
    const plist = readFileSync(join(ROOT, RECHTE), 'utf8')
    for (const recht of ['device.camera', 'device.audio-input', 'cs.allow-jit']) {
      expect(plist).toMatch(new RegExp(`<key>com\\.apple\\.security\\.${recht.replace('.', '\\.')}</key>\\s*<true/>`))
    }
  })
})
