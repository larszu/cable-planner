// #413 — Stufe 4: Lifecycle-Store für die Live-Kollaboration.
//
// Hält den Status der aktuellen Session, die User-Einstellungen (Modus +
// Raumname + Anzeigename + LAN-Signaling) und die Teilnehmerliste (Presence).
// Die UI (CollabPanel) liest hier den Status und löst start/stop aus. Genau
// EINE Session ist gleichzeitig aktiv.

import { create } from 'zustand'
import { startCollaboration, type CollabMode, type CollabSession } from '../lib/crdt/collab'
import { colorForId, type PresencePeer } from '../lib/crdt/presence'
import { parseIceServers } from '../lib/crdt/iceServers'
import { nurLanSignaling } from '../lib/crdt/nurLokal'
import { tr } from '../lib/i18n'
import { turnFromAccount as turnFor } from '../lib/cloud'
import { effectiveServer } from '../lib/deviceLibraryUrl'
import { useSettingsStore } from './settingsStore'
import { cablePlannerApi, hasDesktopBridge, type DiscoveredCollabSession } from '../lib/bridge'
import { useUiStore } from './uiStore'
import { useProjectStore } from './projectStore'
import { setUndoDelegate } from './projectHistory'

export type { CollabMode } from '../lib/crdt/collab'
export type { PresencePeer } from '../lib/crdt/presence'
export type { DiscoveredCollabSession } from '../lib/bridge'
export type CollabStatus = 'off' | 'connecting' | 'on' | 'error'

interface PersistedCollab {
  mode: CollabMode
  room: string
  name: string
  signaling: string
  /** Optionales Raum-Passwort. Leitet in y-webrtc die E2E-Verschlüsselung
   *  der Sync-/Awareness-Updates ab: nur Peers mit demselben Passwort können
   *  das Projekt lesen. Ohne Passwort kann jeder, der Raumname+Signaling
   *  kennt, das gesamte Projekt mitlesen. */
  password: string
  /** „Nur lokal": ignoriert jeden Signaling-, STUN- und TURN-Server außerhalb
   *  des LAN, auch die Vorgaben von y-webrtc und simple-peer, und jede
   *  Gegenstelle mit öffentlicher Adresse. Siehe `lib/crdt/nurLokal.ts`. */
  localOnly: boolean
  /** Eigene STUN-/TURN-Server, Rohtext aus dem Panel (eine Zeile je Server,
   *  `url|benutzer|passwort`). Rohtext und nicht die geparste Liste, damit ein
   *  Tippfehler beim naechsten Oeffnen noch sichtbar ist statt still
   *  verschwunden zu sein. Siehe `lib/crdt/iceServers.ts` (B-37). */
  iceServers: string
}

const COLLAB_KEY = 'cable-planner.collab'

/** Öffentlicher y-webrtc-Default-Server. Wir nutzen ihn nur noch als FALLBACK
 *  hinter dem lokalen LAN-Server (y-webrtc verbindet sich mit allen Servern der
 *  Liste) — so funktioniert auch der manuelle „gleicher Raumname"-Workflow ohne
 *  Discovery weiter, während im LAN der lokale Server gewinnt. */
const PUBLIC_SIGNALING_FALLBACK = 'wss://y-webrtc-eu.fly.dev'

/** #869 — der eigene Relay (Lars Zumpe Medienproduktion, `deploy/relay/`).
 *  Vorgabe, solange niemand einen eigenen eintraegt und „Nur lokal" aus ist.
 *  Er sieht nur Signaling-Metadaten, nie den Plan. Der oeffentliche Server
 *  bleibt als Reserve dahinter, y-webrtc nutzt alle zugleich. */
export const DEFAULT_RELAY = 'wss://relay.zumpelars.de'

/** Welche Signaling-Server gelten — ohne eigenen Eintrag der Vorgabe-Relay. */
export const signalingFor = (manual: string, localOnly: boolean, lanServer?: string): string[] => {
  const list = manual.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
  // Beitretende bekommen die Adresse des Gastgebers als `manual` — sie muss
  // auch im lokalen Modus gelten, solange sie im LAN liegt.
  if (localOnly) return nurLanSignaling([...(lanServer ? [lanServer] : []), ...list])
  if (list.length > 0) return list
  return [...(lanServer ? [lanServer] : []), DEFAULT_RELAY, PUBLIC_SIGNALING_FALLBACK]
}

const defaults: PersistedCollab = { mode: 'broadcast', room: 'cable-planner', name: '', signaling: '', password: '', localOnly: false, iceServers: '' }

/** Stabile Peer-Id pro Fenster/Tab. Bewusst sessionStorage (NICHT
 *  localStorage): mehrere Fenster derselben Maschine teilen sich
 *  localStorage und bekämen sonst dieselbe Id — Presence würde sie als
 *  einen Peer sehen. sessionStorage ist pro Tab und übersteht Reloads. */
const selfId = ((): string => {
  const mk = () => (crypto.randomUUID?.() ?? `id-${Math.random().toString(36).slice(2)}`)
  try {
    const k = 'cable-planner.collab.selfId'
    let v = sessionStorage.getItem(k)
    if (!v) {
      v = mk()
      sessionStorage.setItem(k, v)
    }
    return v
  } catch {
    return mk()
  }
})()

const load = (): PersistedCollab => {
  try {
    const raw = localStorage.getItem(COLLAB_KEY)
    if (!raw) return defaults
    const p = JSON.parse(raw) as Partial<PersistedCollab>
    return {
      mode: p.mode === 'webrtc' || p.mode === 'broadcast' ? p.mode : defaults.mode,
      room: typeof p.room === 'string' && p.room.trim() ? p.room : defaults.room,
      name: typeof p.name === 'string' ? p.name : defaults.name,
      signaling: typeof p.signaling === 'string' ? p.signaling : defaults.signaling,
      password: typeof p.password === 'string' ? p.password : defaults.password,
      localOnly: typeof p.localOnly === 'boolean' ? p.localOnly : defaults.localOnly,
      iceServers: typeof p.iceServers === 'string' ? p.iceServers : defaults.iceServers,
    }
  } catch {
    return defaults
  }
}

/**
 * Einziger Schreibweg der Setter.
 *
 * Vorher wiederholte jeder der sechs Setter die vollstaendige Feldliste. Ein
 * neues Feld haette in allen sechs ergaenzt werden muessen, und genau eine
 * vergessene Stelle faellt niemandem auf: die Einstellung wirkt in der
 * laufenden Sitzung und ist nach dem Neustart weg. Die Liste kommt jetzt aus
 * `defaults` — ein Feld, das dort steht, wird zwangslaeufig mitgeschrieben.
 */
const merkeUndSetze = (
  set: (patch: Partial<CollabState>) => void,
  get: () => CollabState,
  patch: Partial<PersistedCollab>,
) => {
  const zustand = get()
  const raus = {} as PersistedCollab
  for (const key of Object.keys(defaults) as (keyof PersistedCollab)[]) {
    const wert = key in patch ? patch[key] : zustand[key]
    ;(raus as unknown as Record<string, unknown>)[key] = wert
  }
  persist(raus)
  set(patch as Partial<CollabState>)
}

const persist = (s: PersistedCollab) => {
  try {
    localStorage.setItem(COLLAB_KEY, JSON.stringify(s))
  } catch {
    /* ignore */
  }
}

/** Effektiver Anzeigename: explizit gesetzt → Annotation-Autor → "Planner". */
const effectiveName = (name: string): string => {
  const n = name.trim()
  if (n) return n
  const author = useUiStore.getState().annotationAuthor?.trim()
  return author || 'Planner'
}

/** Bewirbt die laufende WebRTC-Session per mDNS, damit andere Instanzen im
 *  LAN sie über „Im Netzwerk suchen" finden. Fire-and-forget; im Web-Build
 *  (kein Desktop-Bridge) ein No-op. */
const advertiseSession = (room: string, name: string, signaling: string): void => {
  const project = useProjectStore.getState().project.metadata.name?.trim() || ''
  void cablePlannerApi.collabDiscovery
    .advertise({ room: room.trim(), project, host: effectiveName(name), signaling: signaling.trim() })
    .catch(() => {})
}

const unadvertiseSession = (): void => {
  void cablePlannerApi.collabDiscovery.unadvertise().catch(() => {})
}

interface CollabState {
  status: CollabStatus
  mode: CollabMode
  room: string
  name: string
  signaling: string
  password: string
  /** Rohtext der eigenen STUN-/TURN-Server (B-37). */
  iceServers: string
  error?: string
  peers: PresencePeer[]
  selfId: string
  session: CollabSession | null
  /** true, wenn DIESE Instanz den lokalen LAN-Signaling-Server gestartet hat
   *  (Host ohne eigenen Server) — dann muss `stop()` ihn wieder schließen. */
  localSignaling: boolean
  /** Signaling-Server der laufenden Session, wie angekündigt. */
  sessionSignaling: string
  /** Im LAN gefundene offene Sessions (nach `discover()`). */
  discovered: DiscoveredCollabSession[]
  /** Läuft gerade eine Netzwerk-Suche? */
  discovering: boolean
  setMode: (mode: CollabMode) => void
  setRoom: (room: string) => void
  setName: (name: string) => void
  setSignaling: (signaling: string) => void
  setPassword: (password: string) => void
  localOnly: boolean
  setLocalOnly: (localOnly: boolean) => void
  setIceServers: (iceServers: string) => void
  /** Startet eine Session. `adopt` (Beitreten): eigenen Plan NICHT seeden, den
   *  Plan des Hosts übernehmen, und keinen eigenen Signaling-Server starten. */
  start: (opts?: { adopt?: boolean }) => Promise<void>
  stop: () => void
  /** Durchsucht das LAN nach offenen Sessions und füllt `discovered`. */
  discover: () => Promise<void>
  /** Tritt einer gefundenen Session bei (Modus/Raum/Signaling übernehmen). */
  joinDiscovered: (s: DiscoveredCollabSession) => Promise<void>
}

const initial = load()

export const useCollabStore = create<CollabState>((set, get) => ({
  status: 'off',
  mode: initial.mode,
  room: initial.room,
  name: initial.name,
  signaling: initial.signaling,
  password: initial.password,
  localOnly: initial.localOnly,
  iceServers: initial.iceServers,
  error: undefined,
  peers: [],
  selfId,
  session: null,
  localSignaling: false,
  sessionSignaling: '',
  discovered: [],
  discovering: false,

  setMode: (mode) => merkeUndSetze(set, get, { mode }),
  setRoom: (room) => merkeUndSetze(set, get, { room }),
  setName: (name) => merkeUndSetze(set, get, { name }),
  setSignaling: (signaling) => merkeUndSetze(set, get, { signaling }),
  setPassword: (password) => merkeUndSetze(set, get, { password }),
  setLocalOnly: (localOnly) => merkeUndSetze(set, get, { localOnly }),
  setIceServers: (iceServers) => merkeUndSetze(set, get, { iceServers }),

  start: async (opts) => {
    const adopt = opts?.adopt === true
    const { status, mode, room, name, signaling, password, session, localOnly, iceServers } = get()
    if (status === 'connecting' || status === 'on') return
    if (session) session.stop()
    set({ status: 'connecting', error: undefined, session: null, sessionSignaling: '', peers: [] })
    const self = { id: selfId, name: effectiveName(name), color: colorForId(selfId) }
    const manual = signaling.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
    let signalingList = signalingFor(signaling, localOnly)
    // #413 — Host ohne eigenen Signaling-Server: lokalen LAN-Server starten und
    // dessen Adresse bewerben, damit Beitretende sich OHNE den (oft toten)
    // öffentlichen y-webrtc-Default-Server finden. Beim Beitreten (adopt)
    // NICHT — dort kommt die Signaling-Adresse des Hosts aus der mDNS-Discovery.
    let localSignaling = false
    // „Nur lokal" startet ihn auch bei eigenem Eintrag: der kann ein Relay im
    // Internet sein, das hier nicht zählt.
    if (mode === 'webrtc' && !adopt && (manual.length === 0 || localOnly) && hasDesktopBridge) {
      try {
        const { url } = await cablePlannerApi.signaling.start()
        // Lokaler Server zuerst (LAN); Vorgabe-Relay und öffentlicher Default
        // nur, wenn NICHT „nur lokal" gewählt ist.
        signalingList = signalingFor(signaling, localOnly, url)
        localSignaling = true
      } catch {
        /* Kein lokaler Server möglich → Vorgabe-Relay und öffentliche Reserve
           bzw. bei „nur lokal" die Meldung unten. */
      }
    }
    if (mode === 'webrtc' && localOnly && signalingList.length === 0) {
      if (localSignaling) void cablePlannerApi.signaling.stop().catch(() => {})
      set({
        status: 'error',
        error: tr(
          'err.collab.noLanServer',
          'Local only: no signaling server on the LAN. Start the session in the desktop app or enter a LAN address, e.g. ws://192.168.1.10:4444.',
        ),
      })
      return
    }

    const pw = password.trim()
    // B-37: eigene STUN-/TURN-Server. Sie gehen NUR an den lokalen Provider —
    // weder in den Einladungslink noch in die mDNS-Ankündigung (siehe
    // `lib/crdt/iceServers.ts`): ein Einladungslink wird in einen Chat
    // gepastet, und ein TURN-Passwort, das dort mitfährt, ist veröffentlicht.
    let ice = localOnly ? [] : parseIceServers(iceServers)
    // #869 — kein eigener STUN/TURN eingetragen: mit Konto der
    // Geraetebibliothek kurzlebige Zugangsdaten fuer den eigenen coturn
    // holen. Ohne Konto oder ohne Netz bleibt es bei den y-webrtc-Defaults.
    if (mode === 'webrtc' && ice.length === 0 && !localOnly) ice = await turnFor(effectiveServer(useSettingsStore.getState().deviceLibraryUrl))
    // Nur ein WebRTC-Options-Objekt bauen, wenn es etwas zu setzen gibt
    // (Signaling, Passwort und/oder ICE-Server). Das Passwort verschlüsselt den
    // Raum E2E — nur Peers mit demselben Passwort können das Projekt lesen.
    const webrtcOpts =
      signalingList.length > 0 || pw || ice.length > 0
        ? {
            ...(localOnly ? { nurLokal: true } : {}),
            ...(signalingList.length > 0 ? { signaling: signalingList } : {}),
            ...(pw ? { password: pw } : {}),
            ...(ice.length > 0 ? { iceServers: ice } : {}),
          }
        : undefined
    try {
      const s = await startCollaboration({
        mode,
        room,
        self,
        // Beitreten: eigenen Plan nicht ins Doc seeden → Host-Plan wird übernommen.
        seedDoc: !adopt,
        onPeers: (peers) => set({ peers }),
        webrtc: webrtcOpts,
      })
      // Falls der User zwischenzeitlich gestoppt/gewechselt hat: verwerfen.
      if (get().status !== 'connecting') {
        s.stop()
        if (localSignaling) void cablePlannerApi.signaling.stop().catch(() => {})
        return
      }
      // Die effektive Signaling-Adresse: im lokalen Modus und mit eigenem
      // LAN-Server die Liste, sonst die manuelle Eingabe.
      const sessionSignaling = localSignaling || localOnly ? signalingList.join(',') : signaling
      set({ session: s, status: 'on', localSignaling, sessionSignaling })
      // #413 — Undo/Redo im Collab-Modus an den Session-UndoManager delegieren
      // (nimmt nur die eigenen Edits zurück). Wird in stop() wieder gelöst.
      setUndoDelegate({
        undo: s.undo,
        redo: s.redo,
        canUndo: s.canUndo,
        canRedo: s.canRedo,
      })
      // Nur der Host bewirbt die Session.
      if (mode === 'webrtc' && !adopt) {
        advertiseSession(room, name, sessionSignaling)
      }
    } catch (err) {
      if (localSignaling) void cablePlannerApi.signaling.stop().catch(() => {})
      set({
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
        session: null,
        peers: [],
        localSignaling: false,
      })
    }
  },

  stop: () => {
    const { session, localSignaling } = get()
    setUndoDelegate(null) // #413 — zurück auf lokale History
    session?.stop()
    unadvertiseSession()
    if (localSignaling) void cablePlannerApi.signaling.stop().catch(() => {})
    set({ session: null, status: 'off', error: undefined, peers: [], localSignaling: false })
  },

  discover: async () => {
    if (get().discovering) return
    set({ discovering: true })
    try {
      const found = await cablePlannerApi.collabDiscovery.browse({ timeoutMs: 3000 })
      // Eigene, gerade beworbene Session aus der Liste filtern (gleicher Raum
      // + WebRTC läuft schon) — man tritt sich nicht selbst bei.
      const self = get()
      const list =
        self.status === 'on' && self.mode === 'webrtc'
          ? found.filter((f) => f.room !== self.room)
          : found
      set({ discovered: list })
    } catch {
      set({ discovered: [] })
    } finally {
      set({ discovering: false })
    }
  },

  joinDiscovered: async (s) => {
    if (get().status === 'on' || get().status === 'connecting') get().stop()
    get().setMode('webrtc')
    get().setRoom(s.room)
    get().setSignaling(s.signaling)
    set({ discovered: [] })
    // Beitreten = Plan des Hosts übernehmen (eigenen Plan nicht ins Doc seeden;
    // der eingehende Host-Stand ersetzt den lokalen Plan).
    await get().start({ adopt: true })
  },
}))
