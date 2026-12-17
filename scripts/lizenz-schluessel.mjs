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
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const QUELLE = new URL('../src/renderer/lib/lizenz.ts', import.meta.url)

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
  const testschluessel = leseTabelle(text, 'TESTSCHLUESSEL') ?? {}
  if (!schluessel) return ['SCHLUESSEL nicht gefunden (src/renderer/lib/lizenz.ts).']
  const eintraege = Object.entries(schluessel)
  if (!eintraege.length) fehler.push('Kein öffentlicher Produktivschlüssel eingetragen (SCHLUESSEL ist leer).')
  const test = new Set(Object.values(testschluessel))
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fehler = pruefeSchluessel()
  if (fehler.length) {
    console.error('\nRELEASE GESPERRT – Lizenzschlüssel:\n' + fehler.map((f) => `  • ${f}`).join('\n') + '\n')
    process.exit(1)
  }
  console.log('Lizenzschlüssel ok.')
}
