/**
 * #427 — Panels in echte separate OS-Fenster auslagern.
 *
 * Ein Popout ist ein zweites Browser-/Electron-Fenster (`window.open`) der
 * gleichen App mit `?popout=<panel>`. Es rendert NUR das jeweilige Panel
 * (Library / Eigenschaften / Anmerkungen) und lässt sich auf einen weiteren
 * Monitor ziehen. Projekt- und Auswahl-Zustand werden über einen
 * `BroadcastChannel` bidirektional zwischen einem Hauptfenster und SEINEN
 * Popouts synchronisiert — Bearbeiten im Popout wirkt sofort im Hauptfenster
 * und umgekehrt.
 *
 * Der Kanal reicht über alle Fenster der Herkunft. Zwei Hauptfenster zeigen
 * aber verschiedene Projekte; deshalb trägt jede Nachricht die Kennung des
 * Hauptfensters, und wer eine andere hat, hört weg.
 */
import { v4 as uuidv4 } from 'uuid'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'

export type PopoutPanel = 'library' | 'properties' | 'annotations' | 'settings'

/** Dockable Panels, die im Hauptfenster verschwinden müssen wenn ausgelagert. */
const DOCKABLE: ReadonlySet<PopoutPanel> = new Set(['library', 'properties', 'annotations'])

/** Sinnvolle Startgröße je Panel (Settings braucht mehr Platz als ein Drawer). */
const POPOUT_SIZE: Record<PopoutPanel, { w: number; h: number }> = {
  library: { w: 440, h: 780 },
  properties: { w: 460, h: 820 },
  annotations: { w: 440, h: 780 },
  settings: { w: 940, h: 760 },
}

const CHANNEL = 'cable-planner:panel-popout'
let channel: BroadcastChannel | null = null
let applying = false

/** Kennung des Hauptfensters, zu dem dieses Fenster gehört. Popouts bekommen sie in der URL. */
let fenster = ''
const FENSTER_PARAM = 'fenster'
/** Die Kennung eines Hauptfensters, das gerade neu lädt. */
const FENSTER_ABLAGE = 'cable-planner:fenster'

/** Nimmt die abgelegte Kennung an sich, damit kein zweites Fenster sie findet. */
const nimmVorige = (): string | null => {
  try {
    const vorige = sessionStorage.getItem(FENSTER_ABLAGE)
    sessionStorage.removeItem(FENSTER_ABLAGE)
    return vorige
  } catch {
    return null
  }
}

const legeKennungAb = (): void => {
  try {
    sessionStorage.setItem(FENSTER_ABLAGE, fenster)
  } catch {
    /* gesperrt — die Popouts bleiben dann ohne Hauptfenster */
  }
}

interface Sel {
  e?: string
  c?: string
  l?: string
  t?: string
}

const currentSel = (): Sel => {
  const s = useProjectStore.getState()
  return {
    e: s.selectedEquipmentId,
    c: s.selectedCableId,
    l: s.selectedLocationId,
    t: s.selectedTemplateName,
  }
}
const sameSel = (a: Sel, b: Sel): boolean => a.e === b.e && a.c === b.c && a.l === b.l && a.t === b.t

/** Welches Panel soll dieses Fenster als Popout rendern (oder null = Haupt-App). */
export const popoutPanel = (): PopoutPanel | null => {
  try {
    const p = new URL(window.location.href).searchParams.get('popout')
    return p === 'library' || p === 'properties' || p === 'annotations' || p === 'settings'
      ? p
      : null
  } catch {
    return null
  }
}

export const isPopout = (): boolean => popoutPanel() != null

/** Offene Popout-Fenster pro Panel (verhindert Doppel-Öffnen). */
const openWindows = new Map<PopoutPanel, Window>()

/**
 * Öffnet ein Panel als separates Fenster (auf weitere Monitore ziehbar).
 * Ist das Panel ein gedocktes Seiten-Panel, wird es im Hauptfenster
 * ausgeblendet (sonst doppelt offen) und beim Schließen des OS-Fensters
 * automatisch wieder eingeblendet. Ein erneuter Klick fokussiert das schon
 * offene Fenster statt ein zweites zu öffnen.
 */
export const openPanelPopout = (panel: PopoutPanel): void => {
  try {
    // Bereits offen? → nur fokussieren.
    const existing = openWindows.get(panel)
    if (existing && !existing.closed) {
      existing.focus()
      return
    }

    const url = new URL(window.location.href)
    url.searchParams.set('popout', panel)
    url.searchParams.set(FENSTER_PARAM, fenster)
    url.hash = ''
    const { w, h } = POPOUT_SIZE[panel]
    const win = window.open(
      url.toString(),
      `cable-planner-${panel}`,
      `width=${w},height=${h},menubar=no,toolbar=no,location=no,status=no`,
    )
    if (!win) return // Popup blockiert
    openWindows.set(panel, win)

    if (DOCKABLE.has(panel)) {
      // Im Hauptfenster ausblenden.
      const ui = useUiStore.getState()
      ui.setPanelPoppedOut(panel as 'library' | 'properties' | 'annotations', true)
      // Schließen des OS-Fensters erkennen → im Hauptfenster wieder einblenden.
      const timer = window.setInterval(() => {
        if (win.closed) {
          window.clearInterval(timer)
          openWindows.delete(panel)
          useUiStore
            .getState()
            .setPanelPoppedOut(panel as 'library' | 'properties' | 'annotations', false)
        }
      }, 700)
    }
  } catch {
    /* Popup blockiert o. Ä. — ignorieren */
  }
}

/**
 * Startet die Cross-Fenster-Synchronisation. In JEDEM Fenster (Haupt + Popout)
 * aufrufen. Broadcastet lokale Projekt-/Auswahl-Änderungen und wendet
 * eingehende an (ohne Echo-Schleife). Popouts fordern beim Start den
 * aktuellen Stand an.
 *
 * Jeder Start eines Hauptfensters bekommt eine neue Kennung. Lädt es neu,
 * nennt es dazu die vorige, und seine Popouts folgen ihm. Die Kennung liegt
 * nur zwischen Gehen und Wiederkommen in der `sessionStorage`: dort wird sie
 * beim Verdoppeln einer Registerkarte mitkopiert.
 */
export const initPanelPopoutSync = (): void => {
  if (channel || typeof BroadcastChannel === 'undefined') return
  channel = new BroadcastChannel(CHANNEL)
  const istPopout = popoutPanel() != null
  if (istPopout) {
    fenster = new URL(window.location.href).searchParams.get(FENSTER_PARAM) || uuidv4()
  } else {
    fenster = uuidv4()
    window.addEventListener('pagehide', legeKennungAb)
  }
  let lastProject = useProjectStore.getState().project
  let lastSel = currentSel()
  // Solange kein anderes Fenster mithört, NICHT bei jeder Mutation das ganze
  // Projekt klonen/senden. Das Haupt-Fenster lernt seinen Peer, sobald ein
  // Popout sich meldet. Ein Popout schweigt, bis es den Stand seines
  // Haupt-Fensters hat: vorher zeigt es die Sicherungskopie oder den Plan von
  // vor dem Neuladen.
  let hasPeer = false

  const sende = (nachricht: { type: 'request' | 'sync'; project?: unknown; sel?: Sel }): void =>
    channel?.postMessage({ ...nachricht, fenster })

  const broadcastNow = (): void =>
    sende({ type: 'sync', project: useProjectStore.getState().project, sel: currentSel() })

  useProjectStore.subscribe((s) => {
    if (applying || !hasPeer) return
    const sel = currentSel()
    if (s.project === lastProject && sameSel(sel, lastSel)) return
    lastProject = s.project
    lastSel = sel
    sende({ type: 'sync', project: s.project, sel })
  })

  channel.onmessage = (ev: MessageEvent) => {
    const m = ev.data as {
      type?: string
      fenster?: string
      vorige?: string
      project?: unknown
      sel?: Sel
    } | null
    if (!m) return
    if (istPopout && m.type === 'nachfolge' && m.fenster && m.vorige === fenster) {
      fenster = m.fenster
      hasPeer = false
      sende({ type: 'request' })
      // Auch ein Neuladen des Popouts soll das neue Haupt-Fenster finden.
      const url = new URL(window.location.href)
      url.searchParams.set(FENSTER_PARAM, fenster)
      window.history.replaceState(window.history.state, '', url)
      return
    }
    if (m.fenster !== fenster) return
    if (m.type === 'request') {
      // Nur das Haupt-Fenster gibt Auskunft. Ein zweites Popout kennt nach
      // einem Neuladen womöglich noch den Plan von davor.
      if (istPopout) return
      hasPeer = true
      broadcastNow()
      return
    }
    if (m.type === 'sync' && m.project) {
      hasPeer = true
      applying = true
      try {
        useProjectStore.setState({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          project: m.project as any,
          selectedEquipmentId: m.sel?.e,
          selectedCableId: m.sel?.c,
          selectedLocationId: m.sel?.l,
          selectedTemplateName: m.sel?.t,
        })
        lastProject = useProjectStore.getState().project
        lastSel = m.sel ?? {}
      } finally {
        applying = false
      }
    }
  }

  // Initialen Stand vom Haupt-Fenster anfordern.
  if (istPopout) {
    sende({ type: 'request' })
    return
  }
  const vorige = nimmVorige()
  if (vorige) channel.postMessage({ type: 'nachfolge', fenster, vorige })
}
