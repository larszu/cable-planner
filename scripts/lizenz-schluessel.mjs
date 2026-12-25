// ─── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
// Release-Sperre für Free/Pro (Issue #1485): Ein ausgelieferter Bau braucht
// mindestens einen Produktivschlüssel aus lz-lizenz (nur der öffentliche Teil
// steht in src/renderer/lib/lizenz.ts) und darf den öffentlich bekannten
// Testschlüssel nicht enthalten — sonst könnte sich jeder mit dem Testschlüssel
// aus lz-lizenz/testvektoren eine Pro-Lizenz ausstellen. Läuft im
// Release-Workflow vor dem Paketieren und in der CI.
//
// Liest die Datei als Text statt sie zu importieren: lizenz.ts zieht React und
// die Vendor-Kopie nach, das braucht hier niemand.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const QUELLE = new URL('../src/renderer/lib/lizenz.ts', import.meta.url)

// Public fixture key, deliberately not imported by the application. Fixed
// here rather than read from renderer source: renaming its key ID or removing
// a local test table must never make this known test key trusted.
export const TESTSCHLUESSEL = Object.freeze({
  'test-1': 'aBPtOveDiiI5u7i9dyZpcYDzCbBld9yeAWl-JVpIHR0',
})

/** Liest ein `export const NAME … = Object.freeze({ 'id': 'wert', … })` aus dem Quelltext. */
export function leseTabelle(text, name) {
  const m = new RegExp(`export const ${name}\\b[^=]*=\\s*Object\\.freeze\\(\\{([\\s\\S]*?)\\}\\)`).exec(text)
  if (!m) return null
  const tabelle = {}
  for (const e of m[1].matchAll(/['"]([^'"]+)['"]\s*:\s*['"]([^'"]*)['"]/g)) tabelle[e[1]] = e[2]
  return tabelle
}

export function pruefeSchluessel(text = readFileSync(QUELLE, 'utf8')) {
  const fehler = []
  const schluessel = leseTabelle(text, 'SCHLUESSEL')
  if (!schluessel) return ['SCHLUESSEL nicht gefunden (src/renderer/lib/lizenz.ts).']
  const eintraege = Object.entries(schluessel)
  if (!eintraege.length) fehler.push('Kein öffentlicher Produktivschlüssel eingetragen (SCHLUESSEL ist leer).')
  const test = new Set(Object.values(TESTSCHLUESSEL))
  for (const wert of test) {
    if (text.includes(wert)) fehler.push('Bekannter Testschlüssel steht im Renderer-Quelltext.')
  }
  for (const [id, wert] of eintraege) {
    if (/^test/i.test(id) || test.has(wert)) fehler.push(`Testschlüssel „${id}“ darf in keinem Release stehen.`)
    let laenge = -1
    try {
      laenge = Buffer.from(wert, 'base64url').length
    } catch {
      /* unten gemeldet */
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(wert) || laenge !== 32) {
      fehler.push(`Schlüssel „${id}“ ist kein öffentlicher Ed25519-Schlüssel (32 Byte, base64url).`)
    }
  }
  return fehler
}

// Packager additionally checks the actual renderer bytes, not just source.
// Every currently trusted key must survive the build; the known fixture key
// must not survive it at all (even if it would not be selectable).
export function assertBuiltLicenceKeys(projectDir) {
  const renderer = join(projectDir, 'dist', 'renderer')
  const source = readFileSync(join(projectDir, 'src', 'renderer', 'lib', 'lizenz.ts'), 'utf8')
  const fehler = pruefeSchluessel(source)
  if (fehler.length) throw new Error(fehler.join(' '))
  const trusted = Object.values(leseTabelle(source, 'SCHLUESSEL'))
  const files = readdirSync(join(renderer, 'assets')).filter((name) => /\.(?:js|mjs|cjs)$/.test(name))
  const seen = new Set()
  for (const name of files) {
    const bytes = readFileSync(join(renderer, 'assets', name))
    for (const fixture of Object.values(TESTSCHLUESSEL)) {
      if (bytes.includes(fixture)) throw new Error('Known test key is present in the compiled renderer.')
    }
    for (const key of trusted) if (bytes.includes(key)) seen.add(key)
  }
  if (seen.size !== trusted.length) throw new Error('One or more trusted public licence keys are missing from the compiled renderer.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fehler = pruefeSchluessel()
  if (fehler.length) {
    console.error('\nRELEASE GESPERRT – Lizenzschlüssel:\n' + fehler.map((f) => `  • ${f}`).join('\n') + '\n')
    process.exit(1)
  }
  console.log('Lizenzschlüssel ok.')
}
