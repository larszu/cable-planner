import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * #1226 — An kleinen Geraeten liess sich der Groessen-Griff nicht greifen:
 * er stand ohne z-index im DOM vor den Port-Reihen, die letzte Port-Zeile
 * lag darueber. #1423 — seit Rahmen und Geraete denselben Baustein nutzen,
 * gilt das fuer die ECKEN (dort sitzt keine Buchse). Die KANTEN liegen
 * absichtlich UNTER den Buchsen: an einer Geraetekante ist Kabelziehen die
 * haeufigere Absicht.
 *
 * Die Schichtung ist CSS und laesst sich ohne Browser nicht messen; dieser
 * Test haelt die Angaben fest, an denen sie haengt.
 */
const quelle = readFileSync(join(__dirname, '../src/renderer/components/Canvas/GroessenGriffe.tsx'), 'utf8')

describe('#1226/#1423 — Schichtung der Groessen-Griffe', () => {
  it('Ecken haben einen z-index ueber den Port-Reihen und sitzen halb ausserhalb', () => {
    const ecke = quelle.slice(quelle.indexOf('if (istEcke(g))'), quelle.indexOf('return oben || unten'))
    expect(ecke).toMatch(/zIndex:\s*\d+/)
    expect(ecke).toMatch(/-treffer \/ 2/)
  })
  it('Kanten tragen keinen z-index — Buchsen gewinnen', () => {
    const kante = quelle.slice(quelle.indexOf('return oben || unten'), quelle.indexOf('const ZEIGER'))
    expect(kante).not.toMatch(/zIndex/)
  })
  it('Griffe messen auf dem Bildschirm immer gleich: Flow-Mass = Pixel / Zoom', () => {
    expect(quelle).toMatch(/ECKE_TREFFER_PX \/ zoom/)
    expect(quelle).toMatch(/KANTE_TREFFER_PX \/ zoom/)
  })
})
