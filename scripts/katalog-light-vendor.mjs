#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Licht-Stand fuer `katalog:check`, vendort unter `scripts/katalog-quellen/`.
//
//   npm run katalog:light-sync  -- --light ../lz-planner-suite/apps/light-planner   Stand schreiben
//   npm run katalog:light-sync  -- --light ../lz-planner-suite/apps/light-planner --pruefen   Abweichung melden (Exit 1)
//
// Auch ein Checkout des Originals `larszu/lz-light-planner` geht als Quelle; dort
// stehen berichtigte Werte zuerst, die Kopie in der Suite folgt spaeter.
//
// Bewusst KEIN `*:check`-Skript: `ci:complete` verlangt jeden `*:check` im CI
// dieses Repos, und hier kann er nicht laufen — die Quelle ist privat.
//
// WARUM VENDORT (2026-11-28). Der light-planner liegt in `larszu/lz-planner-suite`,
// und das Repo ist privat. Der `GITHUB_TOKEN` dieses (oeffentlichen) Repos darf es
// nicht lesen, also war der CI-Job `katalog` seit der Umbenennung dauerhaft rot —
// er scheiterte in `actions/checkout`, bevor irgendetwas verglichen wurde. Ein
// PAT waere ein zweites Geheimnis, das ablaeuft. Stattdessen steht hier, was der
// Generator aus dem light-planner braucht, als JSON: die Leuchten- und
// Vorsatz-Bibliothek, die zwei abgeleiteten Antworten (`modesOf` → hat DMX,
// `powerConnectorToCp` → Steckertyp) und die dortige `geraetetypIds.ts`.
//
// WARUM DIE ABLEITUNGEN MIT IM STAND STEHEN. Die Regeln werden im light-planner
// gerechnet, nicht hier nachgebaut (siehe `katalog-uebernahme.mjs`). Im Stand
// steht deshalb ihr ERGEBNIS je Leuchte, nicht eine Kopie der Funktion.
//
// DRIFT. Der Gegenlauf steht in lz-planner-suite (`.github/workflows/
// katalog-stand.yml`): bei jeder Aenderung an den Quelldateien laeuft dort
// `katalog:light-sync --pruefen` gegen dieses Repo und haelt ein Issue offen, solange der
// Stand hier veraltet ist.
// ---------------------------------------------------------------------------
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const NUR_PRUEFEN = args.includes('--pruefen')
const HIER = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const STAND = join(HIER, 'scripts', 'katalog-quellen', 'light-planner.json')
const VENDOR = join(HIER, 'scripts', 'katalog-quellen', 'VENDOR.md')

export const standAusQuelle = async (light) => {
  const src = (...p) => pathToFileURL(join(light, 'src', ...p)).href
  const { fixtureLibrary, attachmentLibrary = [] } = await import(src('core', 'fixtureLibrary.ts'))
  const { powerConnectorToCp } = await import(src('integration', 'equipment.ts'))
  const { modesOf } = await import(src('core', 'patch.ts'))
  const abgeleitet = {}
  for (const f of fixtureLibrary) {
    abgeleitet[f.id] = { hatDmx: modesOf(f).length > 0, stecker: powerConnectorToCp(f.powerConnector) }
  }
  return {
    fixtures: fixtureLibrary,
    attachments: attachmentLibrary,
    abgeleitet,
    geraetetypIds: readFileSync(join(light, 'src', 'core', 'geraetetypIds.ts'), 'utf8'),
  }
}

const main = async () => {
  const light = flag('light')
  if (!light) {
    console.error('--light <Pfad zu apps/light-planner> fehlt')
    process.exit(2)
  }
  const neu = `${JSON.stringify(await standAusQuelle(resolve(light)), null, 2)}\n`
  let alt = null
  try {
    alt = readFileSync(STAND, 'utf8')
  } catch {
    /* noch nicht da */
  }
  if (NUR_PRUEFEN) {
    if (alt === neu) {
      console.log('katalog:light-sync --pruefen — Stand entspricht dem light-planner.')
      return
    }
    console.error('katalog:light-sync --pruefen — scripts/katalog-quellen/light-planner.json ist veraltet. `npm run katalog:light-sync -- --light <Pfad>` laufen lassen.')
    process.exit(1)
  }
  writeFileSync(STAND, neu)
  // Welches Repo die Quelle war, sagt der Checkout selbst: das Original
  // `lz-light-planner` oder die Kopie in `lz-planner-suite`.
  let commit = 'unbekannt'
  let repo = 'unbekannt'
  try {
    const git = (...a) => execFileSync('git', ['-C', resolve(light), ...a], { encoding: 'utf8' }).trim()
    commit = git('rev-parse', 'HEAD')
    repo = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(git('remote', 'get-url', 'origin'))?.[1] ?? repo
  } catch {
    /* kein Git-Checkout */
  }
  writeFileSync(
    VENDOR,
    [
      '# katalog-quellen',
      '',
      'Vendorter Stand des Licht-Katalogs fuer `npm run katalog:check`.',
      'Nicht von Hand aendern — `npm run katalog:light-sync -- --light <Pfad>` schreibt beides.',
      '',
      `- Quelle: \`${repo}@${commit}\``,
      `- Leuchten: ${Object.keys(JSON.parse(neu).abgeleitet).length}`,
      '',
    ].join('\n'),
  )
  console.log(alt === neu ? 'unveraendert' : alt === null ? 'neu' : 'aktualisiert')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
