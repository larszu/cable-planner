// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { create } from 'zustand'

// ───────────────────────────────────────────────────────────────────────────
// Ausgelagerte Panels: ein Hauptfenster teilt sich das Projekt mit SEINEN
// Popouts und mit niemandem sonst. Zwei Hauptfenster zeigen verschiedene
// Projekte; glichen sie sich ab, laege der Plan des einen unter dem anderen.
//
// Jedes Fenster ist hier eine eigene Instanz des Moduls mit eigenem Store.
// ───────────────────────────────────────────────────────────────────────────
interface Zustand { project: unknown; selectedEquipmentId?: string }

const post: { von: Kanal; daten: unknown }[] = []
const kanaele = new Set<Kanal>()
class Kanal {
  onmessage: ((e: MessageEvent) => void) | null = null
  constructor() { kanaele.add(this) }
  postMessage(daten: unknown) { post.push({ von: this, daten: structuredClone(daten) }) }
}
/** Stellt zu, was unterwegs ist, auch was dadurch erst entsteht. */
const stelleZu = (hoechstens = Infinity) => {
  for (let i = 0; i < hoechstens && post.length > 0; i++) {
    const m = post.shift()!
    for (const k of kanaele) if (k !== m.von) k.onmessage?.({ data: m.daten } as MessageEvent)
  }
}

const HAUPT = 'http://localhost:3000/planner/'
const ablageAus = (inhalt: Record<string, string> = {}) => {
  const m = new Map(Object.entries(inhalt))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    kopie: () => ablageAus(Object.fromEntries(m)),
  }
}

const starte = async (name: string, { url = HAUPT, ablage = ablageAus() } = {}) => {
  vi.resetModules()
  const store = create<Zustand>(() => ({ project: { name } }))
  vi.doMock('../src/renderer/store/projectStore', () => ({ useProjectStore: store }))
  vi.doMock('../src/renderer/store/uiStore', () => ({ useUiStore: { getState: () => ({ setPanelPoppedOut: () => {} }) } }))
  window.history.replaceState(null, '', url)
  vi.stubGlobal('sessionStorage', ablage)
  const beimGehen: (() => void)[] = []
  const hoeren = vi.spyOn(window, 'addEventListener').mockImplementation((art, f) => {
    if (art === 'pagehide') beimGehen.push(f as () => void)
  })
  const modul = await import('../src/renderer/lib/panelPopout')
  const vorher = new Set(kanaele)
  modul.initPanelPopoutSync()
  hoeren.mockRestore()
  const kanal = [...kanaele].find((k) => !vorher.has(k))!
  return {
    ablage,
    zeigt: () => (store.getState().project as { name: string }).name,
    zeichne: (neu: string) => store.setState({ project: { name: neu } }),
    /** Oeffnet ein Popout und gibt seine Adresse zurueck. */
    lagereAus: (panel: 'settings' | 'library' = 'settings') => {
      window.history.replaceState(null, '', url)
      const open = vi.spyOn(window, 'open').mockReturnValue({ closed: false, focus: () => {} } as Window)
      modul.openPanelPopout(panel)
      const adresse = String(open.mock.calls[0][0])
      open.mockRestore()
      return adresse
    },
    schliesse: () => {
      vi.stubGlobal('sessionStorage', ablage)
      beimGehen.forEach((f) => f())
      kanaele.delete(kanal)
    },
  }
}

const echteAdresse = window.location.href
beforeEach(() => {
  post.length = 0
  kanaele.clear()
  vi.stubGlobal('BroadcastChannel', Kanal)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock('../src/renderer/store/projectStore')
  vi.doUnmock('../src/renderer/store/uiStore')
  window.history.replaceState(null, '', echteAdresse)
})

describe('ein Hauptfenster und sein Popout', () => {
  it('das Popout uebernimmt den Stand, danach wirkt jede Seite auf die andere', async () => {
    const haupt = await starte('A')
    const popout = await starte('Sicherung', { url: haupt.lagereAus() })
    stelleZu()
    expect(popout.zeigt()).toBe('A')
    haupt.zeichne('A2'); stelleZu()
    expect(popout.zeigt()).toBe('A2')
    popout.zeichne('A3'); stelleZu()
    expect(haupt.zeigt()).toBe('A3')
  })

  it('findet sich nach dem Neuladen des Popouts wieder', async () => {
    const haupt = await starte('A')
    const url = haupt.lagereAus()
    const erstes = await starte('Sicherung', { url })
    stelleZu()
    erstes.schliesse()
    haupt.zeichne('A2'); stelleZu()
    const neu = await starte('Sicherung', { url })
    stelleZu()
    expect(neu.zeigt()).toBe('A2')
  })

  it('folgt dem Hauptfenster ueber dessen Neuladen, auch noch nach dem eigenen', async () => {
    const haupt = await starte('A')
    const popout = await starte('Sicherung', { url: haupt.lagereAus() })
    stelleZu()
    haupt.schliesse()
    const neu = await starte('B', { ablage: haupt.ablage })
    window.history.replaceState(null, '', HAUPT + '?popout=settings')
    stelleZu()
    expect(popout.zeigt()).toBe('B')
    popout.zeichne('B2'); stelleZu()
    expect(neu.zeigt()).toBe('B2')

    const nachgeladen = window.location.href
    popout.schliesse()
    const wieder = await starte('Sicherung', { url: nachgeladen })
    stelleZu()
    expect(wieder.zeigt()).toBe('B2')
  })

  it('beim Neuladen zaehlt das Hauptfenster, nicht was seine Popouts noch zeigen', async () => {
    const haupt = await starte('A')
    const eines = await starte('Sicherung', { url: haupt.lagereAus() })
    const anderes = await starte('Sicherung', { url: haupt.lagereAus('library') })
    stelleZu()
    haupt.schliesse()
    eines.zeichne('A, ohne Hauptfenster'); stelleZu()
    const neu = await starte('B', { ablage: haupt.ablage })
    // Die Popouts wissen schon vom neuen Hauptfenster, seinen Stand haben sie noch nicht.
    stelleZu(1)
    eines.zeichne('A, vor der Antwort'); stelleZu()
    expect([neu.zeigt(), eines.zeigt(), anderes.zeigt()]).toEqual(['B', 'B', 'B'])
  })
})

describe('zwei Hauptfenster', () => {
  it('gleichen sich nie ab', async () => {
    const eins = await starte('A')
    const zwei = await starte('B')
    stelleZu()
    expect([eins.zeigt(), zwei.zeigt()]).toEqual(['A', 'B'])
    zwei.zeichne('B2'); eins.zeichne('A2'); stelleZu()
    expect([eins.zeigt(), zwei.zeigt()]).toEqual(['A2', 'B2'])
  })

  it('auch nicht, wenn jedes ein Popout hat', async () => {
    const eins = await starte('A')
    const zwei = await starte('B')
    const popEins = await starte('Sicherung', { url: eins.lagereAus() })
    const popZwei = await starte('Sicherung', { url: zwei.lagereAus() })
    stelleZu()
    popZwei.zeichne('B2'); stelleZu()
    expect([eins.zeigt(), popEins.zeigt(), zwei.zeigt(), popZwei.zeigt()]).toEqual(['A', 'A', 'B2', 'B2'])
  })

  it('eine verdoppelte Registerkarte nimmt dem Original sein Popout nicht weg', async () => {
    const eins = await starte('A')
    const popout = await starte('Sicherung', { url: eins.lagereAus() })
    stelleZu()
    const doppelt = await starte('A', { ablage: eins.ablage.kopie() })
    stelleZu()
    doppelt.zeichne('B'); stelleZu()
    expect([eins.zeigt(), popout.zeigt()]).toEqual(['A', 'A'])
    popout.zeichne('A2'); stelleZu()
    expect([eins.zeigt(), doppelt.zeigt()]).toEqual(['A2', 'B'])
  })

  it('erben beide dieselbe Kennung, folgt das Popout nur einem', async () => {
    const eins = await starte('A')
    const popout = await starte('Sicherung', { url: eins.lagereAus() })
    stelleZu()
    eins.schliesse()
    const kopie = eins.ablage.kopie()
    const zurueck = await starte('A', { ablage: eins.ablage })
    const doppelt = await starte('B', { ablage: kopie })
    stelleZu()
    popout.zeichne('A2'); stelleZu()
    expect([zurueck.zeigt(), doppelt.zeigt()]).toEqual(['A2', 'B'])
  })

  it('ein Popout ohne sein Hauptfenster schreibt in kein anderes', async () => {
    const eins = await starte('A')
    const popout = await starte('Sicherung', { url: eins.lagereAus() })
    stelleZu()
    eins.schliesse()
    const spaeter = await starte('B')
    stelleZu()
    popout.zeichne('A2'); stelleZu()
    expect(spaeter.zeigt()).toBe('B')
  })
})
