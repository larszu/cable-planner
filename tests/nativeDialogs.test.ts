import { describe, expect, it } from 'vitest'
import ts from 'typescript'

// Punkt 41 des UX-Audits: „keine nativen confirm/alert/prompt mehr in
// Komponenten". Der Punkt stand als erledigt abgehakt — und war es nicht:
// `CollabPanel.onJoin` fragte weiter per `window.confirm`, ausgerechnet vor
// der Aktion, die den lokalen Plan ersetzt.
//
// Eine abgehakte Zeile in einem Dokument ist der Kenntnisstand ihres Autors.
// Dieser Test ist der Zustand des Programms: er rechnet die Stellen aus dem
// Quelltext, statt sie aufzuzaehlen, und nennt jede neue namentlich.
//
// Warum ueberhaupt: die drei Ersatz-Dialoge sind nicht bloss huebscher. Sie
// tragen ein Theme, Fokus-Fallen und Tastatur-Bedienung, sie koennen einen
// destruktiven Knopf rot faerben -- und `window.prompt` ist in Electron
// wirkungslos (gibt kommentarlos null zurueck).

const sources = import.meta.glob('../src/renderer/**/*.{ts,tsx}', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

/** Die drei Ersatz-Dialoge selbst duerfen die nativen Namen nennen. */
const ERSATZ = /\/lib\/(confirmDialog|infoDialog|promptDialog)\.tsx$/

// Erst die wenigen Kandidaten finden, dann Aufrufe von Methoden-Deklarationen
// wie confirm(source: string) in lz-scopes unterscheiden (#1599).
function nativeCallsIn(path: string, src: string): string[] {
  const hits: string[] = []
  const name = /^(confirm|alert|prompt)$/
  if (!/\b(?:confirm|alert|prompt)\b/.test(src)) return hits
  const file = ts.createSourceFile(path, src, ts.ScriptTarget.Latest)
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const fn = node.expression
      const id = ts.isIdentifier(fn) ? fn :
        ts.isPropertyAccessExpression(fn) && ts.isIdentifier(fn.expression) &&
        fn.expression.text === 'window' ? fn.name : undefined
      if (id && name.test(id.text)) {
        const { line } = file.getLineAndCharacterOfPosition(id.getStart(file))
        hits.push(`${path.replace('../', '')}:${line + 1} — ${id.text}()`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return hits
}

const nativeCalls = (): string[] =>
  Object.entries(sources)
    .flatMap(([path, src]) => ERSATZ.test(path) ? [] : nativeCallsIn(path, src))
    .sort()

describe('native Browser-Dialoge im Renderer', () => {
  it('findet ueberhaupt Quelltext (sonst prueft der Test nichts)', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(200)
  })

  it('keine Komponente ruft window.confirm/alert/prompt auf', () => {
    expect(nativeCalls()).toEqual([])
  })

  it('unterscheidet Methoden und Text von echten Aufrufen im selben Modul', () => {
    const code = [
      'class Track { confirm(source: string) { window.confirm(source) } }',
      'track.confirm("alert()") // prompt()',
      'alert("test"); window.alert("test"); prompt(); window.prompt(); confirm("ok")',
    ].join('\n')
    expect(nativeCallsIn('probe.ts', code)).toEqual([
      'probe.ts:1 — confirm()', 'probe.ts:3 — alert()', 'probe.ts:3 — alert()',
      'probe.ts:3 — prompt()', 'probe.ts:3 — prompt()', 'probe.ts:3 — confirm()',
    ])
  })

  it('die Ersatz-Dialoge sind vorhanden', () => {
    for (const name of ['confirmDialog', 'infoDialog', 'promptDialog']) {
      expect(
        Object.keys(sources).some((p) => p.endsWith(`/lib/${name}.tsx`)),
        `${name} fehlt`,
      ).toBe(true)
    }
  })
})
