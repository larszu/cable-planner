// #1422 — ein abgebrochener `import()` (Dev-Server beendet, Chunk nach Update
// weg) riss ueber die ErrorBoundary an der Wurzel die ganze App mit. Hier wird
// der Import wirklich verweigert, nicht ein freundlicher Ersatz gebaut.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Suspense, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { lazyMitWiederholung, WIEDERHOLUNG_MS } from '../src/renderer/lib/lazyMitWiederholung'
import { ErrorBoundary } from '../src/renderer/ErrorBoundary'
import { cablePlannerApi } from '../src/renderer/lib/bridge'
import { stripComments } from './support/stripComments'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const importFehler = () =>
  new TypeError('Failed to fetch dynamically imported module: http://localhost:4181/src/renderer/components/Rack/RackBuilderDialog.tsx')

const Dialog = ({ onClose }: { onClose: () => void }) =>
  createElement('div', null, createElement('span', null, 'Rack Builder'), createElement('button', { onClick: onClose }, 'zu'))

let root: Root | undefined
let host: HTMLDivElement
const mount = async (el: ReturnType<typeof createElement>) => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root!.render(el))
}
const warteBis = async (bedingung: () => boolean) => {
  for (let i = 0; i < 50 && !bedingung(); i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, WIEDERHOLUNG_MS / 4))
    })
  }
  expect(bedingung()).toBe(true)
}

beforeEach(() => {
  try { localStorage.clear() } catch { /* ignore */ }
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('lazyMitWiederholung', () => {
  it('versucht einen gescheiterten Import einmal erneut', async () => {
    const laden = vi.fn()
      .mockRejectedValueOnce(importFehler())
      .mockResolvedValue({ default: Dialog })
    const Lazy = lazyMitWiederholung(laden)
    await mount(createElement(Suspense, { fallback: null }, createElement(Lazy, { onClose: () => {} })))
    await warteBis(() => document.body.textContent!.includes('Rack Builder'))
    expect(laden).toHaveBeenCalledTimes(2)
  })

  it('scheitert er zweimal, zeigt nur der Dialog den Fehler — das Projekt bleibt stehen', async () => {
    const melden = vi.spyOn(cablePlannerApi.logs, 'rendererError')
    const laden = vi.fn().mockRejectedValue(importFehler())
    const onClose = vi.fn()
    const Lazy = lazyMitWiederholung(laden)
    await mount(
      createElement(ErrorBoundary, null,
        createElement('main', null, 'Projekt offen'),
        createElement(Suspense, { fallback: null }, createElement(Lazy, { onClose }))),
    )
    await warteBis(() => document.body.textContent!.includes('Could not be loaded'))
    expect(document.body.textContent).toContain('Projekt offen')
    expect(document.body.textContent).not.toContain('error on startup')
    expect(document.body.textContent).not.toContain('unexpected error')
    expect(laden).toHaveBeenCalledTimes(2)
    expect(melden).toHaveBeenCalledWith(expect.objectContaining({ source: 'lazyMitWiederholung' }))

    // „Neu laden“ holt das Modul, sobald es wieder da ist.
    laden.mockResolvedValue({ default: Dialog })
    const knopf = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Reload')!
    await act(async () => knopf.click())
    await warteBis(() => document.body.textContent!.includes('Rack Builder'))
    expect(document.body.textContent).toContain('Projekt offen')
  })

  it('das Schliessen-X des Fehlers schliesst den Dialog ueber dessen onClose', async () => {
    const onClose = vi.fn()
    const Lazy = lazyMitWiederholung(() => Promise.reject(importFehler()))
    await mount(createElement(Suspense, { fallback: null }, createElement(Lazy, { onClose })))
    await warteBis(() => document.body.textContent!.includes('Could not be loaded'))
    const x = document.body.querySelector('button[aria-label="Close"]') as HTMLButtonElement
    await act(async () => x.click())
    expect(onClose).toHaveBeenCalled()
  })

  it('im Renderer laedt niemand mehr mit blankem lazy()', () => {
    const wurzel = join(process.cwd(), 'src', 'renderer')
    const dateien = (dir: string): string[] =>
      readdirSync(dir).flatMap((e) => {
        const p = join(dir, e)
        return statSync(p).isDirectory() ? dateien(p) : /\.(ts|tsx)$/.test(p) ? [p] : []
      })
    const funde = dateien(wurzel)
      .map((f) => relative(wurzel, f).split(sep).join('/'))
      .filter((rel) => rel !== 'lib/lazyMitWiederholung.tsx' && !rel.startsWith('vendor/'))
      .filter((rel) => /(^|[^\w.])lazy\(/.test(stripComments(readFileSync(join(wurzel, rel), 'utf8'))))
    expect(funde).toEqual([])
  })
})

describe('ErrorBoundary — Fehlerseite (#1422)', () => {
  const Bombe = ({ sofort }: { sofort: boolean }) => {
    const [kaputt, setKaputt] = useState(sofort)
    useEffect(() => {
      if (!sofort) setTimeout(() => setKaputt(true), 0)
    }, [sofort])
    if (kaputt) throw importFehler()
    return createElement('span', null, 'laeuft')
  }

  it('Fehler im ersten Render: Titel „beim Start“', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await mount(createElement(ErrorBoundary, null, createElement(Bombe, { sofort: true })))
    await warteBis(() => document.body.textContent!.includes('error on startup'))
  })

  it('Fehler waehrend der Arbeit: Laufzeit-Titel und echter Log-Pfad mit Leerzeichen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const pfad = '/Users/lars/Library/Application Support/cable-planner/renderer-error.log'
    vi.spyOn(cablePlannerApi.logs, 'path').mockResolvedValue(pfad)
    await mount(createElement(ErrorBoundary, null, createElement(Bombe, { sofort: false })))
    await warteBis(() => document.body.textContent!.includes('unexpected error'))
    await warteBis(() => document.body.textContent!.includes(pfad))
    expect(document.body.textContent).not.toContain('error on startup')
    expect(document.body.textContent).toContain(`Details were written to ${pfad}.`)
    expect(document.body.textContent).not.toContain('APPDATA')
  })

  it('im Browser ohne Logdatei: kein erfundener Pfad', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await mount(createElement(ErrorBoundary, null, createElement(Bombe, { sofort: true })))
    await warteBis(() => document.body.textContent!.includes('developer console'))
  })
})
