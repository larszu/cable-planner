// #1305 — „Custom-Kabel bearbeiten" liess sich nicht scrollen, „Speichern" war
// unerreichbar. Ursache: `position: fixed` bezieht sich auf den naechsten
// Vorfahren mit `transform` (bzw. `filter`, `backdrop-filter`, `contain`),
// nicht auf das Fenster. Das Einstellungs-Panel traegt zum Verschieben immer
// `transform: translate(...)` und `overflow: hidden` — der Editor darin war
// so gross wie das Panel und wurde an dessen Kante abgeschnitten.
//
// Die Zusicherung ist deshalb nicht „der Editor hat eine max-h", sondern: jedes
// Overlay haengt am <body>. Dann gibt es keinen Vorfahren, der es einsperrt —
// egal, aus welchem verschobenen Panel heraus es geoeffnet wird.
import { afterEach, describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ModalShell } from '../src/renderer/components/shared/ModalShell'
import { CableTypeEditor } from '../src/renderer/components/Cable/CableTypeEditor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const RENDERER = resolve(__dirname, '..', 'src', 'renderer')

const dateien = (dir: string): string[] =>
  readdirSync(dir).flatMap((e) => {
    const voll = join(dir, e)
    return statSync(voll).isDirectory() ? dateien(voll) : /\.tsx$/.test(e) ? [voll] : []
  })

describe('Overlays haengen am <body>', () => {
  it('jede Datei mit einem `fixed inset-0`-Overlay rendert es ueber ein Portal', () => {
    const ohne = dateien(RENDERER)
      .filter((f) => {
        const src = readFileSync(f, 'utf8')
          .split('\n')
          .filter((z) => !/^\s*(\/\/|\*|\/\*)/.test(z))
          .join('\n')
        return /className="[^"]*\bfixed inset-0\b/.test(src) && !/BodyPortal|createPortal/.test(src)
      })
      .map((f) => relative(RENDERER, f))
    expect(
      ohne,
      'Dieses Overlay sitzt dort im DOM, wo es im Baum steht. Liegt darueber ' +
        'ein verschobenes Panel (transform) mit overflow:hidden, wird es ' +
        'abgeschnitten (#1305). In <BodyPortal> einwickeln oder ModalShell nehmen.',
    ).toEqual([])
  })
})

describe('Dialog in einem verschobenen Panel', () => {
  let root: Root | undefined
  afterEach(() => {
    act(() => root?.unmount())
    document.body.innerHTML = ''
  })

  const imVerschobenenPanel = (kind: ReturnType<typeof createElement>) => {
    const host = document.createElement('div')
    host.style.transform = 'translate(0px, 0px)'
    host.style.overflow = 'hidden'
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => root!.render(kind))
    return host
  }

  it('ModalShell rendert ausserhalb des Panels', () => {
    const host = imVerschobenenPanel(
      createElement(ModalShell, { open: true, onClose: () => {}, title: 'x' }, 'Inhalt'),
    )
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(host.contains(dialog)).toBe(false)
  })

  it('der Kabeltyp-Editor: Speichern liegt in der festen Fusszeile, der Koerper scrollt', () => {
    const host = imVerschobenenPanel(
      createElement(CableTypeEditor, {
        open: true,
        initial: null,
        existingNames: [],
        onCancel: () => {},
        onSave: () => {},
      }),
    )
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(host.contains(dialog)).toBe(false)
    expect(dialog.className).toMatch(/max-h-\[90vh\]/)
    const footer = dialog.querySelector('footer')!
    const knoepfe = Array.from(footer.querySelectorAll('button')).map((b) => b.textContent)
    expect(knoepfe).toContain('Create')
    const koerper = footer.previousElementSibling as HTMLElement
    expect(koerper.className).toMatch(/overflow-y-auto/)
    expect(koerper.querySelector('textarea')).not.toBeNull()
  })
})
