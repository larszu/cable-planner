import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Raummodell Welle 0 (#1405): keine Copyleft- oder Nicht-kommerziell-Abhaengigkeit im Buendel.
interface LockPaket {
  license?: string
  dev?: boolean
  optional?: boolean
}
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, LockPaket> }

const VERBOTEN = /(^|[^L])GPL|AGPL|SSPL|BUSL|PolyForm|CC-BY-NC|Commons-Clause/i
const MEIDEN_NAMEN = ['libredwg', 'libredwg-web', 'xeokit-sdk', 'bimserver', 'stabileo', 'frame3dd', 'awatif', 'football-stadium']

describe('Lizenzwaechter (#1405)', () => {
  const pakete = Object.entries(lock.packages).filter(([k]) => k !== '')

  it('liefert keine GPL/AGPL/nicht-kommerzielle Lizenz im Buendel', () => {
    const treffer = pakete
      .filter(([, v]) => !v.dev || !v.optional)
      .filter(([, v]) => VERBOTEN.test(String(v.license ?? '')))
      .map(([k, v]) => `${k}: ${v.license}`)
    expect(treffer).toEqual([])
  })

  it('enthaelt keines der als „meiden“ festgelegten Pakete', () => {
    const namen = pakete.map(([k]) => k.split('node_modules/').pop() ?? k)
    expect(namen.filter((n) => MEIDEN_NAMEN.includes(n))).toEqual([])
  })

  it('haelt die Entscheidungen im Konzept fest', () => {
    const doc = readFileSync('docs/konzepte/raummodell-entscheidungen.md', 'utf8')
    for (const s of ['traegerId', 'Meter-Wahrheit', 'raumSzene', 'PyNite', '80 %', 'bcfzip 3.0', 'keine Freigabe']) {
      expect(doc).toContain(s)
    }
  })
})
