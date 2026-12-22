// #1540 — die uebrigen Pro-Funktionen. Ohne Lizenzpflicht (Katalog) reicht
// jede Schranke durch; mit Lizenzpflicht steht statt des Dialogs der Satz.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PRODUKT, ABGEFRAGT, KAUFEN_URL } from '../src/renderer/lib/lizenz'
import { proSatz } from '../src/renderer/lib/proHinweis'
import { completeWithAI, setApiKey, setSelectedAiProvider } from '../src/renderer/lib/aiSuggestions'
import { ProSchranke } from '../src/renderer/components/shared/ProSchloss'
import { AdernDialog } from '../src/renderer/components/Power/AdernDialog'
import { AiPlanGenDialog } from '../src/renderer/components/Project/AiPlanGenDialog'
import { LizenzTab } from '../src/renderer/components/Settings/tabs/LizenzTab'
import { useUiStore } from '../src/renderer/store/uiStore'
import { de } from '../src/renderer/lib/i18n/de'
import { setzeLizenzpflicht } from '../src/renderer/vendor/lz-lizenz/index.js'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
const zeige = (el: React.ReactElement) => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(el))
}
const hinweis = (f: string) => document.querySelector(`[data-testid="pro-hinweis-${f}"]`)

beforeEach(() => setzeLizenzpflicht(PRODUKT, undefined))
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  setzeLizenzpflicht(PRODUKT, undefined)
  useUiStore.getState().setAdernOpen(false)
  useUiStore.getState().closeAiPlanGen()
  vi.unstubAllGlobals()
})

describe('ProSchranke', () => {
  const kind = (onClose = () => {}) =>
    createElement(ProSchranke, { funktion: 'atem-konfig', offen: true, onClose, children: createElement('i', { id: 'inhalt' }) })

  it('Lizenzpflicht aus: der Dialog erscheint unveraendert', () => {
    zeige(kind())
    expect(document.getElementById('inhalt')).not.toBeNull()
    expect(hinweis('atem-konfig')).toBeNull()
  })

  it('Lizenzpflicht an: Satz statt Inhalt, Weg zur Lizenz schliesst das Fenster', () => {
    setzeLizenzpflicht(PRODUKT, true)
    const zu = vi.fn()
    zeige(kind(zu))
    expect(document.getElementById('inhalt')).toBeNull()
    const h = hinweis('atem-konfig')
    expect(h).not.toBeNull()
    act(() => h!.querySelector('button')!.click())
    expect(zu).toHaveBeenCalledTimes(1)
  })
})

describe('Dialoge mit eigenem Offen-Zustand', () => {
  it('Adern: geschlossen bleibt geschlossen, offen zeigt gesperrt den Satz', () => {
    setzeLizenzpflicht(PRODUKT, true)
    zeige(createElement(AdernDialog))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    act(() => useUiStore.getState().setAdernOpen(true))
    expect(hinweis('stromkreise')).not.toBeNull()
  })

  it('KI-Plan: ohne Lizenzpflicht der echte Dialog', () => {
    zeige(createElement(AiPlanGenDialog))
    act(() => useUiStore.getState().openAiPlanGen())
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(hinweis('ki-assistent')).toBeNull()
  })
})

describe('KI-Anfragen', () => {
  it('gesperrt geht keine Anfrage hinaus', async () => {
    const netz = vi.fn()
    vi.stubGlobal('fetch', netz)
    setSelectedAiProvider('openai')
    setApiKey('openai', 'nur-ein-test')
    setzeLizenzpflicht(PRODUKT, true)
    await expect(completeWithAI('Hallo')).rejects.toThrow(/Pro/)
    expect(netz).not.toHaveBeenCalled()
    setApiKey('openai', '')
  })
})

describe('Saetze und Kaufweg', () => {
  it('jede abgefragte Funktion hat ihren eigenen Satz, auch auf Deutsch', () => {
    const schluessel = ABGEFRAGT.map((f) => {
      let k = ''
      proSatz(f, (key, fb) => ((k = key), fb))
      return k
    })
    expect(new Set(schluessel).size).toBe(ABGEFRAGT.length)
    expect(schluessel).not.toContain('lizenz.satz.allgemein')
    for (const k of schluessel) expect((de as Record<string, string>)[k], k).toBeTruthy()
  })

  it('„Pro kaufen“ erscheint erst mit der Lizenzpflicht', () => {
    zeige(createElement(LizenzTab))
    expect(document.querySelector(`a[href="${KAUFEN_URL}"]`)).toBeNull()
    act(() => setzeLizenzpflicht(PRODUKT, true))
    expect(document.querySelector(`a[href="${KAUFEN_URL}"]`)).not.toBeNull()
  })
})
