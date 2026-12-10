/**
 * Issue #73 — Cable-Planner Mobile Companion.
 *
 * A touch-friendly field-tech companion. Connects to the desktop app
 * via LAN (mobileShareServer) or loads a project file directly. Two
 * core flows:
 *
 *  1. CHECK-OFF — Tap a cable or port "gesteckt"; the check syncs live
 *     to the desktop canvas (POST /checks) AND persists locally so the
 *     phone keeps a working copy if the funk drops.
 *  2. ADD CABLE — User vor Ort merkt dass ein Patch fehlt; AddCableModal
 *     mit Von-Gerät / Von-Port / Zu-Gerät / Zu-Port-Dropdowns; POST
 *     /cables → Desktop fügt das Kabel ins Projekt ein, markiert mit
 *     addedFromMobile=true → 📱-Badge im Canvas.
 *
 * Offline-Survival: erfolgreiche /project.json-Pulls werden in
 * localStorage gecached. Bei Connection-Loss läuft die App weiter mit
 * dem Cache (Amber-Banner zeigt das an). Beim Re-Connect wird der
 * lokale CheckState einmal an /checks gepushed damit alles synct.
 *
 * Visual style mirrors the desktop app's dark theme; Tailwind classes
 * carry over from the shared index.css.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Cable,
  Camera,
  Check,
  ChevronLeft,
  FolderOpen,
  KeyRound,
  House,
  Loader2,
  MessageSquareWarning,
  MonitorCheck,
  RotateCcw,
  Send,
  Signal,
  Smartphone,
  X,
  QrCode,
  Search,
} from 'lucide-react'
import { Icon } from '../renderer/components/shared/Icon'
import { styleForLayer } from '../renderer/lib/cableLayers'
import {
  parseQrPayload,
  lookupQrRef,
  parseDocQrPayload,
  docStandStatus,
} from '../renderer/lib/qrPayload'
import { currentStand, findByStand, DOCUMENT_LABELS } from '../renderer/lib/documentRegistry'
import { cableLabelId } from '../renderer/lib/docIds'
// Die Port-Beschriftung kommt aus derselben Engstelle wie ueberall sonst.
// Bis 2026-09-04 rendete diese Datei `port.name` roh: das Telefon zeigte
// "1 SDI 3G PGM (1080p50/60)", wo Canvas, Patchliste, Geraete-PDF und jeder
// Export "PGM" zeigten. Der Guard dagegen globte nur `src/renderer/**` und
// konnte es nicht sehen.
import { portDisplayLabel } from '../renderer/lib/portLabel'
import { keepScreenAwake } from '../renderer/lib/wakeLock'
import type { CablePlannerProject } from '../renderer/types/project'
import { istOffen } from '../renderer/types/notiz'
import { PatternWalk } from './PatternWalk'
import { verkleinere } from './fotoVerkleinern'
import { format, uebersetzer } from './i18n'
import { WASM_TAKT_MS, cameraScanSupported, ladeDecoder } from './qrDecoder'
import { aenderungen, positionsKarte } from '../renderer/lib/rundownCard'
import type { RundownPlan } from '../renderer/types/rundown'

/** Deep-Link beim Laden: `?lookup=cable/C-0001` oder `#cable/C-0001` /
 *  `#C-0001`. Wird einmalig nach dem Projekt-Load aufgelöst und springt
 *  zum Element. Leerstring = kein Deep-Link. */
// Ein Uebersetzer je Modul. Die Sprache kommt aus dem Telefon und wechselt
// waehrend einer Sitzung nicht — ein Hook waere hier nur Zeremonie, und die
// Klassen-freien Helfer weiter unten koennten ihn gar nicht rufen.
const t = uebersetzer()

const INITIAL_LOOKUP =
  typeof window !== 'undefined'
    ? window.location.hash.replace(/^#/, '') ||
      new URLSearchParams(window.location.search).get('lookup') ||
      ''
    : ''

// The desktop share server gates every data/write route behind a
// per-session token handed to the phone via the QR/URL (`?t=…`). Read it
// once and replay it on every request (query param + header) so the
// desktop accepts us. Without it the server returns 401.
const SHARE_TOKEN =
  typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('t') ?? ''
    : ''

// ── Verbindungs-Modus: Lokal (LAN, same-origin) ODER Remote (Mobilfunk) ──────
// „Umschaltbar": Lokal fetcht relativ zur ausliefernden LAN-Adresse; Remote
// gegen eine vom User hinterlegte öffentliche URL (der eigene Tunnel/Relay auf
// den Desktop — siehe docs/self-hosted-relay.md). Token kommt aus der URL (?t=)
// oder aus der Remote-URL. Persistiert, sofort per Reload wirksam.
const CONN_KEY = 'cable-planner-mobile:conn'
type ConnMode = 'local' | 'remote'
interface ConnConfig {
  mode: ConnMode
  remoteUrl: string
}

const loadConn = (): ConnConfig => {
  try {
    const raw = localStorage.getItem(CONN_KEY)
    if (raw) {
      const p = JSON.parse(raw) as Partial<ConnConfig>
      if (p.mode === 'local' || p.mode === 'remote') {
        return { mode: p.mode, remoteUrl: typeof p.remoteUrl === 'string' ? p.remoteUrl : '' }
      }
    }
  } catch {
    /* ignore */
  }
  return { mode: 'local', remoteUrl: '' }
}

const saveConn = (c: ConnConfig): void => {
  try {
    localStorage.setItem(CONN_KEY, JSON.stringify(c))
  } catch {
    /* ignore */
  }
}

// Aktive Basis + Token — modulweit, aus der gespeicherten Config abgeleitet.
let activeBase = ''
let activeToken = SHARE_TOKEN

const applyConn = (c: ConnConfig): void => {
  if (c.mode === 'remote' && c.remoteUrl.trim()) {
    try {
      const u = new URL(c.remoteUrl.trim())
      const t = u.searchParams.get('t')
      if (t) activeToken = t
      u.search = ''
      u.hash = ''
      activeBase = u.toString().replace(/\/$/, '')
      return
    } catch {
      /* ungültige URL → lokal */
    }
  }
  activeBase = ''
  activeToken = SHARE_TOKEN
}
applyConn(loadConn())

/** fetch() wrapper: hängt den Session-Token an und leitet je nach Verbindungs-
 *  Modus auf die lokale (same-origin) oder die Remote-Basis. Absolute URLs
 *  bleiben unangetastet. */
const apiFetch = (path: string, init?: RequestInit): Promise<Response> => {
  if (/^https?:\/\//i.test(path)) return fetch(path, init)
  const url = activeBase ? `${activeBase}${path.startsWith('/') ? '' : '/'}${path}` : path
  if (!activeToken) return fetch(url, init)
  const sep = url.includes('?') ? '&' : '?'
  const headers = new Headers(init?.headers)
  headers.set('X-CP-Token', activeToken)
  return fetch(`${url}${sep}t=${encodeURIComponent(activeToken)}`, { ...init, headers })
}

/**
 * BEDARF 127 — welche Show ist das hier?
 *
 * Der SCHLUESSEL fuer alles, was dieses Handy lokal ablegt, und die Kennung,
 * die an jedem Rueckweg mitgeht. Vorher stand hier der Projekt-NAME: zwei
 * Shows „Konzert" teilten sich einen Speicher, und die Haken der einen
 * standen in der anderen.
 */
const showIdOf = (project: unknown): string | null => {
  const meta = (project as { metadata?: { projectId?: unknown } } | null)?.metadata
  const id = meta?.projectId
  return typeof id === 'string' && id.trim().length > 0 ? id : null
}

const CHECK_KEY = (showId: string) => `cable-planner-mobile:checks:${showId}`
// v7.9.54 — Offline-Cache des kompletten Projekts. Ein Eintrag pro
// Hostname/Port-Origin, damit verschiedene Geräte-Sessions sich nicht
// gegenseitig überschreiben. So überlebt eine Session den
// Funkverbindungs-Verlust und der Techniker kann lokal weiter haken
// setzen, die beim nächsten Re-Connect automatisch synchronisiert werden.
// BEDARF 127 — und ZUSAETZLICH je Show. Ein Cache je Origin allein hiess:
// wer am Desktop die Show wechselt, bekommt beim naechsten Funkloch den Plan
// der anderen Show angezeigt — mit Zeitstempel, also glaubwuerdig.
const PROJECT_CACHE_KEY = (showId: string | null) => `cable-planner-mobile:project-cache:${
  typeof window !== 'undefined' ? window.location.host : 'unknown'
}${showId ? `:${showId}` : ''}`
interface ProjectCacheEnvelope {
  cachedAt: string
  project: unknown
}

interface CheckState {
  cables: Record<string, boolean>
  ports: Record<string, boolean>
}

const loadChecks = (showId: string): CheckState => {
  try {
    const raw = localStorage.getItem(CHECK_KEY(showId))
    if (!raw) return { cables: {}, ports: {} }
    return JSON.parse(raw) as CheckState
  } catch {
    return { cables: {}, ports: {} }
  }
}

const saveChecks = (showId: string, state: CheckState) => {
  try {
    localStorage.setItem(CHECK_KEY(showId), JSON.stringify(state))
  } catch {
    /* ignore quota */
  }
}

// v7.9.54 — Cache-Helpers für das Offline-Survival des Projekts.
const cacheProject = (project: unknown): void => {
  try {
    const env: ProjectCacheEnvelope = { cachedAt: new Date().toISOString(), project }
    localStorage.setItem(PROJECT_CACHE_KEY(showIdOf(project)), JSON.stringify(env))
    rememberShow(showIdOf(project))
  } catch {
    /* quota / private-mode → einfach skippen, ist nur ein Cache */
  }
}

/**
 * Welche Show dieser Freigabe-Zugang zuletzt ausgeliefert hat.
 *
 * Beim Start ohne Verbindung weiss das Handy noch nicht, um welche Show es
 * geht — der Zeiger sagt es. Er ist eine ERINNERUNG und keine Zusage: steht
 * der Desktop inzwischen auf einer anderen Show, faellt das beim ersten
 * erfolgreichen Abruf auf.
 */
const LAST_SHOW_KEY = `cable-planner-mobile:last-show:${
  typeof window !== 'undefined' ? window.location.host : 'unknown'
}`

const rememberShow = (showId: string | null): void => {
  try {
    if (showId) localStorage.setItem(LAST_SHOW_KEY, showId)
  } catch {
    /* quota / private-mode */
  }
}

const lastShow = (): string | null => {
  try {
    return localStorage.getItem(LAST_SHOW_KEY)
  } catch {
    return null
  }
}

const loadCachedProject = (showId: string | null = lastShow()): { cachedAt: string; project: unknown } | null => {
  try {
    const raw = localStorage.getItem(PROJECT_CACHE_KEY(showId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ProjectCacheEnvelope>
    if (parsed && typeof parsed.cachedAt === 'string' && parsed.project) {
      return { cachedAt: parsed.cachedAt, project: parsed.project }
    }
  } catch {
    /* corrupted cache → ignore */
  }
  return null
}

const portKey = (deviceId: string, portId: string) => `${deviceId}|${portId}`

// ── BEDARF 10: meine Position und der Stand, den ich zuletzt gesehen habe ────
//
// Beides gehoert AUF DIESES GERAET und nicht ins Projekt: „welche Kamera bin
// ich" ist eine Eigenschaft des Handys am Platz, und „was habe ich zuletzt
// gesehen" erst recht. Im Projekt gefuehrt haetten alle Kameras denselben
// Aenderungsbalken — und der leuchtete fuer niemanden richtig.
const POSITION_KEY = (showId: string) => `cable-planner-mobile:position:${showId}`
const GESEHEN_KEY = (showId: string, sourceId: string) =>
  `cable-planner-mobile:rundown-seen:${showId}:${sourceId}`

const ladePosition = (showId: string): string | null => {
  try {
    return localStorage.getItem(POSITION_KEY(showId))
  } catch {
    return null
  }
}

const merkePosition = (showId: string, sourceId: string | null): void => {
  try {
    if (sourceId) localStorage.setItem(POSITION_KEY(showId), sourceId)
    else localStorage.removeItem(POSITION_KEY(showId))
  } catch {
    /* Privater Modus. Dann eben nicht gemerkt. */
  }
}

const ladeGesehen = (showId: string, sourceId: string): RundownPlan | null => {
  try {
    const roh = localStorage.getItem(GESEHEN_KEY(showId, sourceId))
    return roh ? (JSON.parse(roh) as RundownPlan) : null
  } catch {
    return null
  }
}

const merkeGesehen = (showId: string, sourceId: string, plan: RundownPlan): void => {
  try {
    localStorage.setItem(GESEHEN_KEY(showId, sourceId), JSON.stringify(plan))
  } catch {
    /* Quota. Dann zeigt der Balken beim naechsten Mal wieder alles. */
  }
}

const ProjectPicker = ({
  onLoad,
}: {
  onLoad: (project: CablePlannerProject) => void
}) => {
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasted, setPasted] = useState('')
  const [error, setError] = useState<string | null>(null)
  // v7.9.56 — Letzten Cache-Stand aus localStorage anbieten falls vorhanden
  // (z.B. nach App-Reload ohne aktiven Host-Server). Reload-Button am Ende
  // der Startseite versucht den Host erneut zu erreichen, sonst Cache.
  const cached = loadCachedProject()
  const [reloading, setReloading] = useState(false)
  const [reloadError, setReloadError] = useState<string | null>(null)
  const reloadFromHost = async () => {
    setReloading(true)
    setReloadError(null)
    try {
      const info = await apiFetch('/share-info.json', { cache: 'no-store' })
      if (!info.ok) throw new Error(`share-info ${info.status}`)
      const meta = (await info.json()) as { ok: boolean; hasProject: boolean }
      if (!meta.ok || !meta.hasProject) {
        throw new Error(t('mobile.err.noProject', 'The desktop is not sharing a project right now.'))
      }
      const res = await apiFetch('/project.json', { cache: 'no-store' })
      if (!res.ok) throw new Error(`project ${res.status}`)
      const data = (await res.json()) as CablePlannerProject
      if (!data || !Array.isArray(data.equipment)) {
        throw new Error(t('mobile.err.badFormat', 'The response has the wrong format.'))
      }
      cacheProject(data)
      onLoad(data)
    } catch (e) {
      // Host nicht erreichbar → wenn ein Cache da ist, ihn laden.
      if (cached) {
        onLoad(cached.project as CablePlannerProject)
      } else {
        setReloadError(
          e instanceof Error
            ? format(
                t(
                  'mobile.err.hostUnreachable',
                  'Host unreachable ({error}). Choose a file or paste JSON.',
                ),
                { error: e.message },
              )
            : t('mobile.err.hostUnreachableShort', 'Host unreachable.'),
        )
      }
    } finally {
      setReloading(false)
    }
  }

  const tryParse = (text: string) => {
    try {
      const data = JSON.parse(text) as CablePlannerProject
      if (!data || !Array.isArray(data.equipment) || !Array.isArray(data.cables)) {
        setError(
          t(
            'mobile.err.notAProject',
            'This file does not look like an LZ Cable Planner project (equipment/cables missing).',
          ),
        )
        return
      }
      onLoad(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => tryParse(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => setError(t('mobile.err.fileUnreadable', 'The file could not be read.'))
    reader.readAsText(file)
    e.target.value = ''
  }

  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6">
      <header>
        <div className="flex items-center gap-2 border-b border-cp-border pb-2 text-cp-xs font-bold text-cp-text-muted">
          <Icon icon={Cable} size="sm" />
          LZ Cable Planner
        </div>
        <h1 className="mt-4 text-3xl font-black tracking-tight text-cp-text-bright text-balance">
          {t('mobile.picker.title', 'On site')}
        </h1>
        <p className="mt-2 text-sm text-cp-text text-pretty">
          {t(
            'mobile.intro',
            'Tick off ports and cables while you patch them, or add missing patches right ' +
              'on site. Everything syncs live to the desktop. Offline works too — ticks are ' +
              'transferred on reconnect.',
          )}
        </p>
      </header>
      <button
        type="button"
        onClick={reloadFromHost}
        disabled={reloading}
        className="inline-flex min-h-13 w-full items-center justify-center gap-2 bg-cp-accent px-4 text-base font-semibold text-cp-accent-text hover:opacity-90 disabled:opacity-50"
        title={
          cached
            ? format(
                t(
                  'mobile.reload.titleCached',
                  'Load the latest project from the host — falls back to the cache from {time}',
                ),
                { time: new Date(cached.cachedAt).toLocaleString() },
              )
            : t('mobile.reload.title', 'Load the project currently open on the desktop')
        }
      >
        <Icon icon={reloading ? Loader2 : RotateCcw} size="sm" className={reloading ? 'animate-spin' : undefined} />
        {reloading
          ? t('mobile.reload.busy', 'Loading…')
          : cached
            ? format(t('mobile.reload.cached', 'Reload project (cache: {time})'), {
                time: new Date(cached.cachedAt).toLocaleString(),
              })
            : t('mobile.reload.fresh', 'Load project from the desktop')}
      </button>
      {reloadError && (
        <div className="flex items-center gap-1.5 border border-cp-warn bg-cp-warn/10 p-2 text-cp-xs text-cp-text">
          <Icon icon={AlertTriangle} size="xs" />
          {reloadError}
        </div>
      )}
      <div className="text-center text-cp-xs text-cp-text-faint">
        {t('mobile.or', 'or')}
      </div>
      <label className="flex min-h-13 cursor-pointer items-center justify-center border border-cp-border bg-cp-surface-1 px-4 text-center text-sm text-cp-text hover:bg-cp-surface-2">
        <input
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={onFile}
        />
        <span className="inline-flex cursor-pointer items-center justify-center gap-2">
          <Icon icon={FolderOpen} size="sm" />
          {t('mobile.file.pick', 'Choose an LZ Cable Planner file (.json)…')}
        </span>
      </label>
      <div className="text-center">
        <button
          type="button"
          onClick={() => setPasteOpen((v) => !v)}
          className="min-h-11 px-3 text-sm text-cp-text-muted underline hover:text-cp-text"
        >
          {pasteOpen
            ? t('mobile.paste.cancel', 'Cancel pasting')
            : t('mobile.paste.open', 'Or paste JSON…')}
        </button>
      </div>
      {pasteOpen && (
        <div className="space-y-2">
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={8}
            className="w-full border border-cp-border bg-cp-surface-1 p-2 font-mono text-sm text-cp-text"
            placeholder="{ ... cable-planner project json ... }"
          />
          <button
            type="button"
            onClick={() => tryParse(pasted)}
            className="min-h-11 w-full bg-cp-accent px-3 text-sm font-semibold text-cp-accent-text hover:opacity-90"
          >
            {t('mobile.paste.load', 'Load project')}
          </button>
        </div>
      )}
      {error && (
        <div className="border border-cp-danger bg-cp-danger/10 p-3 text-xs text-cp-text">
          {error}
        </div>
      )}
    </div>
  )
}

/** Inputs/Outputs-Detail eines Geräts — wiederverwendet von der Karten-Liste
 *  (DeviceCard) UND von der Planansicht (#180, getipptes Gerät). */
const DevicePortDetail = ({
  device,
  cables,
  checks,
  onTogglePort,
  allEquipment,
  highlightPortId,
}: {
  device: CablePlannerProject['equipment'][number]
  cables: CablePlannerProject['cables']
  checks: CheckState
  onTogglePort: (deviceId: string, portId: string) => void
  allEquipment: CablePlannerProject['equipment']
  /** QR-Lookup: hervorzuhebender Port (Treffer eines Kabel-Scans). */
  highlightPortId?: string
}) => {
  const inputCables = useMemo(
    () => cables.filter((c) => c.toEquipmentId === device.id),
    [cables, device.id],
  )
  const outputCables = useMemo(
    () => cables.filter((c) => c.fromEquipmentId === device.id),
    [cables, device.id],
  )
  return (
    <div className="p-2 text-xs">
      <PortList
        label="Inputs"
        deviceId={device.id}
        ports={device.inputs ?? []}
        cables={inputCables}
        mode="in"
        checks={checks}
        onTogglePort={onTogglePort}
        allEquipment={allEquipment}
        highlightPortId={highlightPortId}
      />
      <PortList
        label="Outputs"
        deviceId={device.id}
        ports={device.outputs ?? []}
        cables={outputCables}
        mode="out"
        checks={checks}
        onTogglePort={onTogglePort}
        allEquipment={allEquipment}
        highlightPortId={highlightPortId}
      />
    </div>
  )
}

const DeviceCard = ({
  device,
  cables,
  checks,
  onTogglePort,
  onOpenChange,
  allEquipment,
  autoOpenKey,
  highlightPortId,
}: {
  device: CablePlannerProject['equipment'][number]
  cables: CablePlannerProject['cables']
  checks: CheckState
  onTogglePort: (deviceId: string, portId: string) => void
  /** User-Request: AddCableModal soll das gerade aufgeklappte Geraet
   *  als "Von Geraet" vorbelegen — der Parent merkt sich die letzte
   *  Open-Aktion via diesem Callback. */
  onOpenChange?: (deviceId: string, open: boolean) => void
  allEquipment: CablePlannerProject['equipment']
  /** QR-Lookup: wenn gesetzt (Nonce), Karte aufklappen, hinscrollen und
   *  kurz hervorheben. Nonce-Wechsel triggert das erneut. */
  autoOpenKey?: number
  /** QR-Lookup: Port, der beim Treffer hervorgehoben werden soll. */
  highlightPortId?: string
}) => {
  const totalPorts = (device.inputs?.length ?? 0) + (device.outputs?.length ?? 0)
  const checkedPorts = [...(device.inputs ?? []), ...(device.outputs ?? [])].filter(
    (p) => checks.ports[portKey(device.id, p.id)],
  ).length

  const detailsRef = useRef<HTMLDetailsElement>(null)
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (autoOpenKey == null) return
    const el = detailsRef.current
    if (el) {
      el.open = true
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    setFlash(true)
    const t = setTimeout(() => setFlash(false), 2400)
    return () => clearTimeout(t)
  }, [autoOpenKey])

  return (
    <details
      ref={detailsRef}
      className={` border bg-cp-surface-1 open:bg-cp-surface-1/80 ${
        flash ? 'border-cp-accent ring-2 ring-cp-accent/70' : 'border-cp-border-muted'
      }`}
      onToggle={(e) => onOpenChange?.(device.id, (e.target as HTMLDetailsElement).open)}
    >
      <summary className="flex min-h-13 cursor-pointer items-center gap-2 px-3 py-2 text-base">
        <span className="min-w-0 flex-1 truncate font-semibold text-cp-text-bright">{device.name}</span>
        <span className="hidden truncate text-cp-xs text-cp-text-muted min-[400px]:inline">
          {device.category}
        </span>
        <span
          className={`shrink-0 px-1.5 py-0.5 text-cp-xs ${
            checkedPorts === totalPorts && totalPorts > 0
              ? 'bg-emerald-700 text-cp-text'
              : 'bg-cp-surface-4 text-cp-text'
          }`}
        >
          {checkedPorts}/{totalPorts}
        </span>
      </summary>
      <div className="border-t border-cp-border-muted">
        <DevicePortDetail
          device={device}
          cables={cables}
          checks={checks}
          onTogglePort={onTogglePort}
          allEquipment={allEquipment}
          highlightPortId={highlightPortId}
        />
      </div>
    </details>
  )
}

/** #180 — Selbst-enthaltene Plan-SVG für die Mobile-Planansicht. Tippbare
 *  Geräte (Highlight des gewählten); kein ReactFlow/Store. */
const MobilePlanSvg = ({
  project,
  selectedId,
  onTapDevice,
}: {
  project: CablePlannerProject
  selectedId: string | null
  onTapDevice: (id: string) => void
}) => {
  const bbox = useMemo(() => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    const add = (x: number, y: number, w: number, h: number): void => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      minX = Math.min(minX, x); minY = Math.min(minY, y)
      maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h)
    }
    for (const e of project.equipment) add(e.x, e.y, e.width ?? 240, e.height ?? 80)
    for (const l of project.locations ?? []) add(l.x, l.y, l.width, l.height)
    if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 1000, h: 700 }
    const pad = 50
    return { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad }
  }, [project])
  const centerById = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>()
    for (const e of project.equipment) m.set(e.id, { x: e.x + (e.width ?? 240) / 2, y: e.y + (e.height ?? 80) / 2 })
    return m
  }, [project])

  // #504 — Pinch-/Wheel-Zoom + Pan NUR für den Plan, ohne dass die ganze
  // Seite (Browser) zoomt. Umsetzung als CSS-Transform auf dem (fit-)SVG;
  // Gesten laufen in Screen-Pixeln im Container. `touch-action: none` +
  // Safari-gesture*-preventDefault verhindern den Seiten-Zoom.
  const containerRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ s: 1, x: 0, y: 0 })
  const viewRef = useRef(view)
  viewRef.current = view
  type Gesture =
    | { mode: 'pan'; startX: number; startY: number; baseX: number; baseY: number }
    | { mode: 'pinch'; d0: number; mx: number; my: number; s0: number; bx: number; by: number }
  const gestureRef = useRef<Gesture | null>(null)
  const movedRef = useRef(false)
  const lastTapRef = useRef(0)
  const MIN_S = 1
  const MAX_S = 8
  const clampS = (s: number): number => Math.min(MAX_S, Math.max(MIN_S, s))
  const rel = (clientX: number, clientY: number): { x: number; y: number } => {
    const r = containerRef.current?.getBoundingClientRect()
    return { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) }
  }
  // Zoom auf einen Container-Punkt (px,py): der darunterliegende Plan-Punkt
  // bleibt fix.
  const zoomAt = (px: number, py: number, nextS: number): void => {
    const v = viewRef.current
    const ns = clampS(nextS)
    const wx = (px - v.x) / v.s
    const wy = (py - v.y) / v.s
    setView({ s: ns, x: px - ns * wx, y: py - ns * wy })
  }
  const dist2 = (a: React.Touch, b: React.Touch): number => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)

  // Native, nicht-passive Listener: Wheel (Desktop) + Safari-Gesten
  // unterdrücken den Seiten-Zoom zuverlässig (touch-action allein reicht in
  // Safari nicht).
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      const p = rel(e.clientX, e.clientY)
      const v = viewRef.current
      const ns = clampS(v.s * Math.exp(-e.deltaY * 0.0015))
      const wx = (p.x - v.x) / v.s
      const wy = (p.y - v.y) / v.s
      setView({ s: ns, x: p.x - ns * wx, y: p.y - ns * wy })
    }
    const prevent = (e: Event): void => e.preventDefault()
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', prevent)
    el.addEventListener('gesturechange', prevent)
    el.addEventListener('gestureend', prevent)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', prevent)
      el.removeEventListener('gesturechange', prevent)
      el.removeEventListener('gestureend', prevent)
    }
  }, [])

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>): void => {
    movedRef.current = false
    if (e.touches.length >= 2) {
      const a = e.touches[0]
      const b = e.touches[1]
      const m = rel((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
      const v = viewRef.current
      gestureRef.current = { mode: 'pinch', d0: dist2(a, b), mx: m.x, my: m.y, s0: v.s, bx: v.x, by: v.y }
    } else if (e.touches.length === 1) {
      const p = rel(e.touches[0].clientX, e.touches[0].clientY)
      const v = viewRef.current
      gestureRef.current = { mode: 'pan', startX: p.x, startY: p.y, baseX: v.x, baseY: v.y }
    }
  }
  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>): void => {
    const g = gestureRef.current
    if (!g) return
    if (g.mode === 'pinch' && e.touches.length >= 2) {
      const a = e.touches[0]
      const b = e.touches[1]
      if (g.d0 <= 0) return
      const ns = clampS(g.s0 * (dist2(a, b) / g.d0))
      const m = rel((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
      const wx = (g.mx - g.bx) / g.s0
      const wy = (g.my - g.by) / g.s0
      setView({ s: ns, x: m.x - ns * wx, y: m.y - ns * wy })
      movedRef.current = true
    } else if (g.mode === 'pan' && e.touches.length === 1) {
      const p = rel(e.touches[0].clientX, e.touches[0].clientY)
      const dx = p.x - g.startX
      const dy = p.y - g.startY
      if (Math.hypot(dx, dy) > 6) movedRef.current = true
      setView({ s: viewRef.current.s, x: g.baseX + dx, y: g.baseY + dy })
    }
  }
  const onTouchEnd = (e: React.TouchEvent<HTMLDivElement>): void => {
    if (e.touches.length === 0) {
      if (!movedRef.current) {
        const now = Date.now()
        if (now - lastTapRef.current < 300) {
          setView({ s: 1, x: 0, y: 0 }) // Doppeltipp = zurück auf Fit
          movedRef.current = true // den folgenden Geräte-Klick schlucken
        }
        lastTapRef.current = now
      }
      gestureRef.current = null
    } else if (e.touches.length === 1 && gestureRef.current?.mode === 'pinch') {
      const p = rel(e.touches[0].clientX, e.touches[0].clientY)
      const v = viewRef.current
      gestureRef.current = { mode: 'pan', startX: p.x, startY: p.y, baseX: v.x, baseY: v.y }
    }
  }
  const handleTap = (id: string): void => {
    // Nach Pan/Pinch keinen Geräte-Tap auslösen.
    if (movedRef.current) {
      movedRef.current = false
      return
    }
    onTapDevice(id)
  }
  const zoomButton = (factor: number | 'fit'): void => {
    const r = containerRef.current?.getBoundingClientRect()
    if (factor === 'fit') {
      setView({ s: 1, x: 0, y: 0 })
      return
    }
    zoomAt((r?.width ?? 0) / 2, (r?.height ?? 0) / 2, viewRef.current.s * factor)
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      style={{ touchAction: 'none', background: '#0f172a' }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <svg
        viewBox={`${bbox.x} ${bbox.y} ${bbox.w} ${bbox.h}`}
        className="h-full w-full"
        preserveAspectRatio="xMidYMid meet"
        style={{ background: '#0f172a', transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, transformOrigin: '0 0' }}
      >
      {(project.locations ?? []).map((l) => (
        <rect key={l.id} x={l.x} y={l.y} width={l.width} height={l.height} rx={10} fill={l.color} fillOpacity={0.06} stroke={l.color} strokeWidth={2} />
      ))}
      {project.cables.map((c) => {
        const a = centerById.get(c.fromEquipmentId); const b = centerById.get(c.toEquipmentId)
        if (!a || !b) return null
        const pts = [a, ...(c.waypoints ?? []).map((wp) => ({ x: wp.x, y: wp.y })), b].map((p) => `${p.x},${p.y}`).join(' ')
        return <polyline key={c.id} points={pts} fill="none" stroke={styleForLayer(c.layer).color} strokeWidth={2.5} opacity={0.8} />
      })}
      {project.equipment.map((e) => {
        const w = e.width ?? 240; const h = e.height ?? 80
        const sel = e.id === selectedId
        const accent = sel ? '#38bdf8' : (e.nodeColor ?? '#334155')
        return (
          <g key={e.id} style={{ cursor: 'pointer' }} onClick={() => handleTap(e.id)}>
            <rect x={e.x} y={e.y} width={w} height={h} rx={6} fill="#1e293b" stroke={accent} strokeWidth={sel ? 4 : 2} />
            <rect x={e.x} y={e.y} width={w} height={22} rx={6} fill={accent} />
            <text x={e.x + 8} y={e.y + 16} fill="#ffffff" fontSize={12} fontFamily="sans-serif" fontWeight={600}>{e.name}</text>
            {e.subtitle && <text x={e.x + 8} y={e.y + 40} fill="#94a3b8" fontSize={11} fontFamily="sans-serif">{e.subtitle}</text>}
          </g>
        )
      })}
      </svg>
      {/* #504 — Zoom-Buttons (für Geräte ohne Pinch und als sichtbarer Hinweis). */}
      <div className="absolute bottom-2 right-2 flex flex-col gap-1">
        <button type="button" aria-label={t('mobile.zoom.in', 'Zoom in')} onClick={() => zoomButton(1.4)} className="h-9 w-9 bg-cp-surface-3/90 text-lg font-bold text-cp-text ring-1 ring-cp-border active:bg-cp-surface-4">+</button>
        <button type="button" aria-label={t('mobile.zoom.out', 'Zoom out')} onClick={() => zoomButton(1 / 1.4)} className="h-9 w-9 bg-cp-surface-3/90 text-lg font-bold text-cp-text ring-1 ring-cp-border active:bg-cp-surface-4">−</button>
        <button type="button" aria-label={t('mobile.zoom.fit', 'Fit')} onClick={() => zoomButton('fit')} className="h-9 w-9 bg-cp-surface-3/90 text-base text-cp-text ring-1 ring-cp-border active:bg-cp-surface-4">⤢</button>
      </div>
    </div>
  )
}

const PortList = ({
  label,
  deviceId,
  ports,
  cables,
  mode,
  checks,
  onTogglePort,
  allEquipment,
  highlightPortId,
}: {
  label: string
  deviceId: string
  ports: CablePlannerProject['equipment'][number]['inputs']
  cables: CablePlannerProject['cables']
  mode: 'in' | 'out'
  checks: CheckState
  onTogglePort: (deviceId: string, portId: string) => void
  allEquipment: CablePlannerProject['equipment']
  /** QR-Lookup: dieser Port wird mit einem Ring hervorgehoben. */
  highlightPortId?: string
}) => {
  if (ports.length === 0) return null
  return (
    <div className="mb-2 last:mb-0">
      <div className="mb-1 text-cp-xs text-cp-text-faint">{label}</div>
      <ul className="space-y-1">
        {ports.map((p) => {
          const cable = cables.find(
            (c) =>
              (mode === 'in' ? c.toPortId : c.fromPortId) === p.id,
          )
          // Resolve the OTHER endpoint of the cable so the field tech
          // sees "what plugs in here", not just the cable type — the
          // user's main mobile-app feedback was that just "BNC 1m"
          // wasn't useful when racking the gear.
          let otherDevice: CablePlannerProject['equipment'][number] | undefined
          let otherPort: CablePlannerProject['equipment'][number]['inputs'][number] | undefined
          // #285 — Wandler-Verfolgung: wenn das direkte Other-Geraet als
          // Konverter markiert ist, folgen wir der Kette weiter bis ein
          // nicht-Wandler-Geraet erreicht ist. Sammelt die durchlaufenen
          // Wandler-Namen fuer ein "via X"-Suffix.
          const bridgeNames: string[] = []
          if (cable) {
            const isFromMe = cable.fromEquipmentId === deviceId
            let otherEqId = isFromMe ? cable.toEquipmentId : cable.fromEquipmentId
            let otherPortId = isFromMe ? cable.toPortId : cable.fromPortId
            otherDevice = allEquipment.find((e) => e.id === otherEqId)
            otherPort =
              otherDevice?.inputs?.find((q) => q.id === otherPortId) ??
              otherDevice?.outputs?.find((q) => q.id === otherPortId)
            // Pass-Through fuer Wandler. Heuristik: genau 1 Folge-Kabel
            // (vorwaerts wenn wir mode='out' sind, rueckwaerts bei 'in').
            const visited = new Set<string>()
            for (let depth = 0; depth < 10; depth++) {
              if (!otherDevice || !otherDevice.isConverter) break
              if (visited.has(otherDevice.id)) break
              visited.add(otherDevice.id)
              const followCables = cables.filter((c2) =>
                mode === 'out'
                  ? c2.fromEquipmentId === otherDevice!.id
                  : c2.toEquipmentId === otherDevice!.id,
              )
              if (followCables.length !== 1) break
              const fc = followCables[0]
              bridgeNames.push(otherDevice.name)
              otherEqId = mode === 'out' ? fc.toEquipmentId : fc.fromEquipmentId
              otherPortId = mode === 'out' ? fc.toPortId : fc.fromPortId
              otherDevice = allEquipment.find((e) => e.id === otherEqId)
              otherPort =
                otherDevice?.inputs?.find((q) => q.id === otherPortId) ??
                otherDevice?.outputs?.find((q) => q.id === otherPortId)
            }
          }
          const checked = !!checks.ports[portKey(deviceId, p.id)]
          const highlighted = highlightPortId === p.id
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onTogglePort(deviceId, p.id)}
                className={`flex min-h-13 w-full items-start gap-3 border px-3 py-2.5 text-left ${
                  checked
                    ? 'border-emerald-700 bg-emerald-600/15 text-cp-text'
                    : 'border-cp-border-muted bg-cp-bg text-cp-text hover:border-cp-border'
                } ${highlighted ? 'ring-2 ring-cp-accent' : ''}`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center ${
                    checked ? 'bg-emerald-600 text-white' : 'border border-cp-border bg-cp-surface-1'
                  }`}
                >
                  {checked ? '✓' : ''}
                </span>
                <span className="flex-1 min-w-0 break-words">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{portDisplayLabel(p)}</span>
                    <span className="text-cp-xs text-cp-text-faint">
                      {p.connectorType}
                    </span>
                    {cable && (
                      <span className="text-cp-xs text-cp-text-muted">
                        {cable.type}{cable.length ? ` · ${cable.length} m` : ''}
                      </span>
                    )}
                  </span>
                  {/* v7.7.3 — Destination call-out: prominent line that
                      shows the field tech which device + port the other
                      end of THIS cable goes to. Was previously truncated
                      and too small to be useful on a phone. */}
                  {cable && otherDevice && (
                    <span className="mt-1 block border-l-2 border-cp-text-bright bg-cp-surface-2 px-2 py-1 text-xs text-cp-text">
                      <span className="inline-flex items-center gap-1 text-cp-xs text-cp-text-muted">
                        <Icon icon={ArrowRight} size="xs" />
                        {t('mobile.port.goesTo', 'goes to')}
                      </span>
                      <span className="ml-1 font-semibold text-cp-text-bright">
                        {otherDevice.name}
                      </span>
                      {otherPort && (
                        <>
                          <span className="mx-1 text-cp-text-muted">·</span>
                          <span>{portDisplayLabel(otherPort)}</span>
                          {otherPort.connectorType && (
                            <span className="ml-1 text-cp-xs text-cp-text-muted">
                              ({otherPort.connectorType})
                            </span>
                          )}
                        </>
                      )}
                      {bridgeNames.length > 0 && (
                        <span className="mt-0.5 block text-cp-xs text-cp-text-muted">
                          {format(t('mobile.port.via', 'via {path}'), {
                            path: bridgeNames.join(' → '),
                          })}
                        </span>
                      )}
                    </span>
                  )}
                  {cable && !otherDevice && (
                    <span className="mt-1 block text-cp-xs italic text-cp-text-faint">
                      {t('mobile.port.openEnd', 'Open end')}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// QR-Scan-Lookup — die Companion läuft im Studio-LAN typisch über http://,
// wo Browser getUserMedia (Kamera) sperren (kein Secure-Context). Wir bieten
// daher IMMER eine Texteingabe (gescannten Code einfügen / ID tippen) und
// blenden den Live-Kamera-Scan nur ein, wenn der Context ihn erlaubt
// (HTTPS/localhost/file:// + BarcodeDetector vorhanden).
// #821 — der Decoder liegt seit 2026-09-10 in `qrDecoder.ts`: nativ, wo es
// `BarcodeDetector` gibt, sonst `zxing-wasm` NACHGELADEN. Bis dahin stand die
// native API hier als Bedingung, und das machte den Scan auf jedem iPhone und
// in jedem Desktop-Browser im LAN zu einem Nein.

/** Vollbild-Overlay: Live-Kamera-Scan (wo möglich) + manuelle Eingabe. */
const QrFindOverlay = ({
  onSubmit,
  onClose,
}: {
  onSubmit: (raw: string) => void
  onClose: () => void
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [text, setText] = useState('')
  const [camError, setCamError] = useState<string | null>(null)
  // Der WASM-Rueckfall bringt 1,09 MB mit. Ein halbe-Sekunde-schwarzes
  // Kamerabild sieht aus wie ein Defekt, deshalb steht der Ladezustand in der
  // Oberflaeche statt verschluckt zu werden.
  const [laedt, setLaedt] = useState(false)
  const canScan = cameraScanSupported()

  // Bedarf 69 — „the phone locks mid-scan and has to be double-tapped"
  // (inventree-app#492). Die Sperre haengt am OVERLAY und nicht an der
  // Kamera: wer im Lager einen Code abtippt, weil der Kamera-Scan im
  // unsicheren LAN-Kontext gesperrt ist, hat dasselbe Problem.
  useEffect(() => {
    const awake = keepScreenAwake()
    return () => awake.release()
  }, [])

  useEffect(() => {
    if (!canScan) return
    let stream: MediaStream | null = null
    let raf = 0
    let timer = 0
    let cancelled = false
    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        })
        if (cancelled) return
        const v = videoRef.current
        if (!v) return
        v.srcObject = stream
        await v.play()
        // ERST JETZT nachladen, nicht beim Seitenaufbau: wer die
        // Mobile-Ansicht nur liest, zieht die 1,09 MB nie.
        setLaedt(true)
        const { decode, nativ } = await ladeDecoder()
        if (cancelled) return
        setLaedt(false)
        const tick = async () => {
          if (cancelled || !videoRef.current) return
          try {
            const hit = await decode(videoRef.current)
            if (hit) {
              onSubmit(hit)
              return
            }
          } catch {
            /* transienter Decode-Fehler — weiter pollen */
          }
          if (cancelled) return
          // Der WASM-Weg laestet ein Telefon bei `rAF` voll aus und leert
          // genau den Akku, der im Aufbau reichen muss.
          if (nativ) raf = requestAnimationFrame(() => void tick())
          else timer = window.setTimeout(() => void tick(), WASM_TAKT_MS)
        }
        void tick()
      } catch (e) {
        setLaedt(false)
        setCamError((e as Error).message || t('mobile.qr.camUnavailable', 'Camera unavailable'))
      }
    }
    void start()
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
    // onSubmit ist stabil (Parent-Closure pro Render); bewusst nur canScan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canScan])

  const submitText = () => {
    const v = text.trim()
    if (v) onSubmit(v)
  }

  return (
    <div className="fixed inset-0 z-[301] flex flex-col overflow-y-auto bg-cp-bg p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-cp-text">
          <Icon icon={QrCode} size="sm" /> {t('mobile.qr.title', 'Find QR / ID')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center bg-cp-surface-3 text-cp-text-secondary hover:bg-cp-surface-4"
          aria-label={t('mobile.close', 'Close')}
        >
          <Icon icon={X} size="sm" />
        </button>
      </div>

      {canScan ? (
        <div className="relative mb-3 overflow-hidden border border-cp-border bg-black">
          <video ref={videoRef} className="aspect-[4/3] max-h-[50dvh] w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-0 m-auto h-40 w-40 border-2 border-white/80" />
          {laedt && (
            <div className="absolute inset-x-0 top-0 bg-cp-surface-1/90 px-2 py-1 text-cp-xs text-cp-text-secondary">
              {t('mobile.qr.loadingDecoder', 'Loading the scanner…')}
            </div>
          )}
          {camError && (
            <div className="absolute inset-x-0 bottom-0 bg-black/70 px-2 py-1 text-cp-xs text-white">
              {camError}
            </div>
          )}
        </div>
      ) : (
        <div className="mb-3 border border-cp-border bg-cp-surface-1 px-3 py-2 text-cp-xs text-cp-text-muted">
          {t(
            'mobile.qr.noScan',
            'Camera scanning is unavailable here (no HTTPS/secure context). Scan the label ' +
              'with your phone camera app and paste the code below — or type the cable/asset ID.',
          )}
        </div>
      )}

      <label className="mb-1 block text-cp-xs text-cp-text-muted">Code / ID</label>
      <div className="flex items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submitText()
          }}
          autoFocus={!canScan}
          placeholder={t('mobile.lookup.placeholder', 'e.g. C-0001, A-0007 or cableplanner://…')}
          className="min-h-11 min-w-0 flex-1 border border-cp-border bg-cp-surface-1 px-3 text-base text-cp-text"
        />
        <button
          type="button"
          onClick={submitText}
          className="flex min-h-11 shrink-0 items-center gap-1 bg-cp-accent px-4 text-sm font-semibold text-cp-accent-text hover:opacity-90"
        >
          <Icon icon={Search} size="sm" /> {t('mobile.qr.find', 'Find')}
        </button>
      </div>
    </div>
  )
}

/**
 * BEDARF 10 — die Karte fuer EINEN Kameraplatz, mit dem Aenderungsbalken.
 *
 *   > The current rundown, live, at the camera — with changes VISIBLY MARKED.
 *
 * Der Beleg beschreibt Buendel gedruckter Ablaufplaene, die bei jeder Aenderung
 * neu gedruckt und neu gemailt werden; am Produktionstag wird der Ausdruck von
 * Hand annotiert, alles Uebrige kommt per Zuruf ueber die Kommandoanlage.
 *
 * DER BALKEN VERGLEICHT GEGEN DAS, WAS ICH ZULETZT GESEHEN HABE — nicht gegen
 * die vorletzte Fassung und nicht gegen irgendeinen Stand aus dem Projekt.
 * Deshalb liegt der Vergleichsstand auf diesem Geraet: er gehoert zu diesem
 * Platz und zu dieser Person. Beim ersten Oeffnen gibt es keinen, und dann
 * steht kein Balken da statt „alles neu" — eine Falschmeldung waere schlimmer
 * als keine Meldung, und beim ersten Blick ist ohnehin alles neu.
 *
 * QUITTIEREN IST EIN GRIFF UND KEIN NEBENEFFEKT. Das Oeffnen der Ansicht setzt
 * den Vergleichsstand NICHT: wer nur kurz nachsieht, ohne die Aenderungen
 * gelesen zu haben, haette sie sonst weggeklickt, ohne es zu merken.
 */
const AblaufKarte = ({
  project,
  showId,
}: {
  project: CablePlannerProject
  showId: string
}) => {
  const rundown = project.rundown
  const identities = project.sourceIdentities ?? []
  const [sourceId, setSourceId] = useState<string | null>(() => ladePosition(showId))
  const [gesehen, setGesehen] = useState<RundownPlan | null>(() => {
    const gemerkt = ladePosition(showId)
    return gemerkt ? ladeGesehen(showId, gemerkt) : null
  })

  const waehle = (id: string | null) => {
    setSourceId(id)
    merkePosition(showId, id)
    setGesehen(id ? ladeGesehen(showId, id) : null)
  }

  const karte = useMemo(
    () => (rundown && sourceId ? positionsKarte(rundown, sourceId) : null),
    [rundown, sourceId],
  )
  const diff = useMemo(
    () => (rundown && gesehen && sourceId ? aenderungen(gesehen, rundown, sourceId) : null),
    [rundown, gesehen, sourceId],
  )
  const artFuer = (segmentId: string) =>
    diff?.zeilen.find((z) => z.segmentId === segmentId)?.art

  if (!rundown) return null

  return (
    <div className="mt-2 space-y-2">
      <label className="block text-cp-xs text-cp-text-secondary">
        <span className="mb-1 block">{t('mobile.rundown.myPlace', 'My position')}</span>
        <select
          value={sourceId ?? ''}
          onChange={(e) => waehle(e.target.value || null)}
          className="w-full border border-cp-border bg-cp-surface-1 px-2 py-1 text-xs text-cp-text"
        >
          <option value="">{t('mobile.pos.choose', '— choose position —')}</option>
          {identities.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </label>

      {!sourceId && (
        <p className="text-cp-xs text-cp-text-muted">
          {t(
            'mobile.rundown.pickHint',
            'Choose your camera position. Without it this view cannot say what YOU are ' +
              'assigned — and a list of everyone else\'s assignments is useless on the floor.',
          )}
        </p>
      )}

      {karte && (
        <>
          <div className="border border-cp-border-muted bg-cp-surface-1 px-2 py-1 text-cp-xs text-cp-text-muted">
            {karte.source}
            {karte.revision ? ` · ${karte.revision}` : ''} ·{' '}
            {format(t('mobile.rundown.withAssignment', '{done}/{total} with assignment'), {
              done: karte.mitAuftrag,
              total: karte.zeilen.length,
            })}
          </div>

          {/* Der Balken. Er steht NUR da, wenn es einen Vergleichsstand gibt
              und wirklich etwas anders ist. */}
          {diff && !diff.unveraendert && (
            <div className="border border-cp-warn bg-cp-warn/10 px-2 py-1 text-cp-xs text-cp-text">
              {t('mobile.rundown.sinceLast', 'Since your last look:')}{' '}
              {[
                diff.geaendert > 0
                  ? format(t('mobile.rundown.changed', '{n} changed'), { n: diff.geaendert })
                  : null,
                diff.neu > 0 ? format(t('mobile.rundown.new', '{n} new'), { n: diff.neu }) : null,
                diff.entfallen > 0
                  ? format(t('mobile.rundown.dropped', '{n} dropped'), { n: diff.entfallen })
                  : null,
                diff.verschoben > 0
                  ? format(t('mobile.rundown.moved', '{n} moved'), { n: diff.verschoben })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              <button
                type="button"
                onClick={() => {
                  merkeGesehen(showId, sourceId!, rundown)
                  setGesehen(rundown)
                }}
                className="ml-2 bg-cp-surface-3 px-2 py-0.5 text-cp-text"
              >
                {t('mobile.rundown.seen', 'seen')}
              </button>
            </div>
          )}
          {!gesehen && (
            <p className="text-cp-xs text-cp-text-muted">
              {t(
                'mobile.rundown.noBaseline',
                'No baseline on this device yet — there is nothing to mark on the first look.',
              )}{' '}
              <button
                type="button"
                onClick={() => {
                  merkeGesehen(showId, sourceId!, rundown)
                  setGesehen(rundown)
                }}
                className="bg-cp-surface-3 px-2 py-0.5 text-cp-text"
              >
                {t('mobile.rundown.rememberBaseline', 'Remember this revision')}
              </button>
            </p>
          )}

          <ul className="flex flex-col gap-1">
            {karte.zeilen.map((z) => {
              const art = artFuer(z.segment.id)
              return (
                <li
                  key={z.segment.id}
                  className={` border px-2 py-1 ${
                    art === 'anders' || art === 'neu'
                      ? 'border-cp-warn bg-cp-warn/10'
                      : 'border-cp-border-muted bg-cp-surface-1'
                  }`}
                >
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-cp-xs text-cp-text-muted">
                      {z.segment.number ?? z.position}
                    </span>
                    <span className="text-xs text-cp-text">{z.segment.title}</span>
                    {art === 'neu' && (
                      <span className="text-cp-xs text-cp-text">
                        {t('mobile.rundown.tagNew', 'new')}
                      </span>
                    )}
                    {art === 'anders' && (
                      <span className="text-cp-xs text-cp-text">
                        {t('mobile.rundown.tagChanged', 'changed')}
                      </span>
                    )}
                  </div>
                  {/* Kein Auftrag heisst NICHT „frei" — siehe
                      `lib/rundownCard.ts`. Der Unterschied entscheidet, ob
                      jemand die Kamera stehen laesst oder nachfragt. */}
                  <div
                    className={`text-xs ${z.coverage ? 'text-cp-text' : 'text-cp-text-faint italic'}`}
                  >
                    {z.coverage
                      ? z.coverage.shot
                      : t('mobile.rundown.noShot', 'no assignment entered')}
                  </div>
                  {z.coverage?.note && (
                    <div className="text-cp-xs text-cp-text-muted">{z.coverage.note}</div>
                  )}
                </li>
              )
            })}
            {/* Entfallene Abschnitte stehen UNTEN und nicht gar nicht: wer sie
                auf dem Ausdruck hat, muss sie streichen koennen. */}
            {diff?.zeilen
              .filter((z) => z.art === 'entfallen')
              .map((z) => (
                <li
                  key={`weg-${z.segmentId}`}
                  className="border border-cp-danger/40 bg-cp-surface-1 px-2 py-1 text-cp-xs text-cp-danger line-through"
                >
                  {format(t('mobile.rundown.droppedItem', 'dropped: {title}'), {
                    title:
                      gesehen?.segments.find((s) => s.id === z.segmentId)?.title ?? z.segmentId,
                  })}
                </li>
              ))}
          </ul>
        </>
      )}
    </div>
  )
}

/** Ein Werkzeug der Patchliste: Symbol ueber Wort, 52 px hoch. */
const WerkzeugKnopf = ({
  icon,
  label,
  title,
  onClick,
  primaer = false,
}: {
  icon: typeof QrCode
  label: string
  title: string
  onClick: () => void
  primaer?: boolean
}) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className={`flex min-h-13 flex-col items-center justify-center gap-1 px-1 py-1.5 text-cp-xs font-semibold ${
      primaer
        ? 'bg-cp-accent text-cp-accent-text hover:opacity-90'
        : 'border border-cp-border-muted bg-cp-surface-1 text-cp-text hover:bg-cp-surface-2'
    }`}
  >
    <Icon icon={icon} size="sm" />
    <span className="max-w-full truncate">{label}</span>
  </button>
)

const ProjectView = ({
  project,
  online,
  cachedAt,
  writeMode,
  onUnload,
  werkzeuge,
}: {
  project: CablePlannerProject
  online?: boolean
  cachedAt?: string | null
  /**
   * BEDARF 109 — darf dieses Handy schreiben? Die Antwort kommt aus
   * `/share-info.json` und wird in `MobileApp` gehalten; hier gebraucht wird
   * sie an vier Stellen (Meldung, +Kabel, der read-only-Hinweis und der
   * Rundgang).
   *
   * SIE STAND HIER SEIT BEDARF 109 GAR NICHT ALS PROP, sondern wurde als
   * freier Bezeichner gelesen — `writeMode === 'contribute'` griff also ins
   * Modul-Scope und fand nichts. Ergebnis war kein falscher Knopf, sondern
   * ein `ReferenceError` beim ersten Rendern mit Projekt: die Mobile-Ansicht
   * war weiss, sobald ein Plan geladen wurde. Gemessen im Browser gegen
   * `dist/renderer/mobile.html`.
   *
   * Warum das monatelang durchging, steht in `tsconfig.app.json`: `src/mobile`
   * war in keinem der fuenf tsconfigs, und Vite transpiliert ohne
   * Typpruefung. Der Ordner ist dort jetzt eingetragen — dieser Defekt ist
   * damit der letzte seiner Art, der nur im Browser auffaellt.
   *
   * Kein Default: `read-only` faellt in `MobileApp` an, und ein zweiter
   * Default hier waere eine zweite Wahrheit darueber, was ein Handy ohne
   * Antwort vom Server darf.
   */
  writeMode: 'read-only' | 'contribute'
  onUnload: () => void
  /** Verbindung + Zugangscodes — stehen im Kopf rechts, im Fluss. */
  werkzeuge?: ReactNode
}) => {
  const projectName = project.metadata?.name || 'cable-planner'
  // BEDARF 127 — die Show, an der dieses Handy gerade haengt. Der Name taugt
  // dafuer nicht: zwei Shows heissen leicht gleich, und dann stehen die Haken
  // der einen in der anderen. Fehlt die Kennung, wird auf den Namen
  // zurueckgefallen — aber der Rueckweg geht dann NICHT raus (der Server
  // weist ihn ohnehin ab), statt in irgendein Projekt zu schreiben.
  const showId = showIdOf(project)
  const speicherKey = showId ?? `name:${projectName}`
  // v7.9.3 — Initial-State kommt jetzt PRIMÄR aus project.checkState
  // (Desktop ist Source-of-Truth) und nur als Fallback aus localStorage
  // (für Offline-Sessions). Nach jedem Toggle wird der State zusätzlich
  // an /checks gepostet, damit das Canvas das Häkchen live rendert.
  const [checks, setChecks] = useState<CheckState>(() => {
    const fromProject = (project as unknown as { checkState?: CheckState }).checkState
    if (fromProject && (fromProject.ports || fromProject.cables)) {
      return {
        ports: fromProject.ports ?? {},
        cables: fromProject.cables ?? {},
      }
    }
    return loadChecks(showId ?? `name:${projectName}`)
  })
  const [filter, setFilter] = useState('')
  const [onlyOpen, setOnlyOpen] = useState(false)
  // Bedarf 10 — der Reiter erscheint nur, wenn ein Ablauf eingelesen ist.
  const hatAblauf = (project.rundown?.segments.length ?? 0) > 0

  useEffect(() => {
    saveChecks(speicherKey, checks)
    // POST to the desktop server so the Cable Planner Canvas shows
    // the green tick at this port immediately. Fire-and-forget; offline
    // Mobile-Sessions fallen auf localStorage zurück (siehe oben).
    //
    // BEDARF 127 — die Show geht MIT. Ohne sie weist der Server den Rueckweg
    // ab, und das ist richtig so: am Desktop kann inzwischen ein anderes
    // Projekt offen sein, und diese Haken gehoeren zu dem, an dem der Kollege
    // in der Halle steht.
    void apiFetch('/checks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...checks, projectId: showId }),
    }).catch(() => {})
  }, [speicherKey, showId, checks])

  // v7.9.54 — Reconnect-Resync. Wenn der Online-Status von false → true
  // wechselt (= Funkverbindung wieder da), schicken wir EINMAL den
  // gesamten lokalen Check-State an /checks damit alle offline
  // gesetzten Häkchen ans Desktop syncen. Ohne diesen explizten Push
  // wären Offline-Toggles nur in localStorage; das Canvas am Desktop
  // würde sie erst beim nächsten regulären Toggle sehen.
  const wasOnlineRef = useRef(online ?? true)
  useEffect(() => {
    const wasOnline = wasOnlineRef.current
    wasOnlineRef.current = online ?? true
    if (online && !wasOnline) {
      void apiFetch('/checks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...checks, projectId: showId }),
      }).catch(() => {})
    }
  }, [online, showId, checks])

  // #180 — Zwei Betriebsmodi: Patchliste (Default) + Planansicht.
  // BEDARF 10 — ein dritter kommt dazu, aber nur, wenn es einen Ablauf gibt:
  // ein leerer Reiter am Kameraplatz ist Laerm, und wo der Ablauf fehlt, ist
  // das am Rechner zu sehen und nicht hier.
  const [viewMode, setViewMode] = useState<'list' | 'plan' | 'ablauf'>('list')
  const [planSelectedId, setPlanSelectedId] = useState<string | null>(null)
  const [showAddCable, setShowAddCable] = useState(false)
  // User-Request: wenn schon eine Geraete-Karte aufgeklappt ist, soll
  // "+Von Geraet" beim Oeffnen von "+Kabel" auf das offene Geraet
  // vorausgewaehlt sein. Wir merken uns die zuletzt aufgeklappte
  // Karte (Last-Open-Wins) — beim Toggle einer Karte wird die ID hier
  // gesetzt (oder geloescht wenn die selbe wieder geschlossen wird).
  const [lastOpenedDeviceId, setLastOpenedDeviceId] = useState<string | null>(null)

  // QR-Scan-Lookup — Overlay-Sichtbarkeit, Treffer-Fokus (Gerät + optional
  // Port, mit Nonce damit erneutes Scannen desselben Geräts neu „blitzt") und
  // eine kurze Status-Meldung.
  const [findOpen, setFindOpen] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [showFoto, setShowFoto] = useState(false)
  // B-42 Inkrement 2b — der Pruefbild-Rundgang. Eigenes Overlay und kein
  // Reiter: er ist ein Vorgang mit Anfang und Ende, kein zweiter Blick auf
  // dieselbe Liste.
  const [walkOpen, setWalkOpen] = useState(false)
  const [focus, setFocus] = useState<{ deviceId: string; portId?: string; nonce: number } | null>(
    null,
  )
  const [lookupMsg, setLookupMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const handleLookup = (raw: string) => {
    setFindOpen(false)

    // ADR-004 — Rueckweg vom Papier. Ein Dokument-Code (oder die acht Zeichen
    // aus der Fussnote, abgetippt) beantwortet eine andere Frage als ein
    // Etikett: nicht "welcher Datensatz", sondern "ist dieses Blatt noch
    // aktuell". Deshalb vor dem Datensatz-Lookup und nicht darin.
    const doc = parseDocQrPayload(raw)
    if (doc) {
      const now = currentStand(doc.docId, project)
      const label = t(`doc.${doc.docId}`, DOCUMENT_LABELS[doc.docId] ?? doc.docId)
      const status = docStandStatus(doc, now)
      setFocus(null)
      setLookupMsg(
        status === 'current'
          ? {
              ok: true,
              text: format(t('mobile.lookup.docCurrent', '{label}: current revision'), { label }),
            }
          : status === 'stale'
            ? {
                ok: false,
                text: format(
                  t('mobile.lookup.docStale', '{label}: OUTDATED — current revision #{stand}'),
                  { label, stand: now ?? '?' },
                ),
              }
            : {
                ok: false,
                text: format(
                  t('mobile.lookup.docUnknown', '{label}: revision cannot be checked'),
                  { label },
                ),
              },
      )
      return
    }
    const typed = findByStand(raw, project)
    if (typed) {
      setFocus(null)
      setLookupMsg({
        ok: true,
        text: format(t('mobile.lookup.docCurrent', '{label}: current revision'), {
          label: t(`doc.${typed.docId}`, typed.label),
        }),
      })
      return
    }
    if (/^#?[0-9a-f]{8}$/i.test(raw.trim())) {
      // Acht Hex-Zeichen, aber kein Dokument passt: das Blatt ist veraltet.
      // Das ist eine Aussage und kein "nicht gefunden" — deshalb eigener Fall.
      setFocus(null)
      setLookupMsg({
        ok: false,
        text: format(
          t('mobile.lookup.standOrphan', 'Revision {stand} does not belong to any current sheet'),
          { stand: raw.trim() },
        ),
      })
      return
    }

    const ref = parseQrPayload(raw)
    const match = ref ? lookupQrRef(ref, project.cables, project.equipment) : null
    if (!match) {
      setFocus(null)
      setLookupMsg({
        ok: false,
        text: format(t('mobile.lookup.noMatch', 'No match for "{raw}"'), {
          raw: raw.slice(0, 40),
        }),
      })
      return
    }
    setViewMode('list')
    setFilter('')
    if (match.kind === 'equipment') {
      setFocus({ deviceId: match.item.id, nonce: Date.now() })
      setLookupMsg({
        ok: true,
        text: format(t('mobile.lookup.device', 'Device: {name}'), { name: match.item.name }),
      })
    } else {
      const c = match.item
      setFocus({ deviceId: c.fromEquipmentId, portId: c.fromPortId, nonce: Date.now() })
      setLookupMsg({
        ok: true,
        text: format(t('mobile.lookup.cable', 'Cable {id}: {name}'), {
          id: cableLabelId(c),
          name: c.name || c.type,
        }),
      })
    }
  }

  // Deep-Link beim ersten Render auflösen (einmalig).
  const initialRan = useRef(false)
  useEffect(() => {
    if (initialRan.current || !INITIAL_LOOKUP) return
    initialRan.current = true
    handleLookup(INITIAL_LOOKUP)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Treffer-Meldung nach ein paar Sekunden ausblenden.
  useEffect(() => {
    if (!lookupMsg) return
    const t = setTimeout(() => setLookupMsg(null), 4000)
    return () => clearTimeout(t)
  }, [lookupMsg])

  // v7.7.3 — Toggling a port toggles BOTH endpoints of the cable that's
  // plugged into it (and the cable itself), because physically plugging
  // in one connector ALWAYS plugs in the other end too. Open-end ports
  // (no cable attached) still toggle individually. Without this the
  // field tech had to remember to find and tick the other device by
  // hand, which defeats the point of the checklist.
  const togglePort = (deviceId: string, portId: string) => {
    setChecks((prev) => {
      const key = portKey(deviceId, portId)
      const newState = !prev.ports[key]
      const cable = project.cables.find(
        (c) =>
          (c.fromEquipmentId === deviceId && c.fromPortId === portId) ||
          (c.toEquipmentId === deviceId && c.toPortId === portId),
      )
      const nextPorts: Record<string, boolean> = { ...prev.ports, [key]: newState }
      const nextCables: Record<string, boolean> = { ...prev.cables }
      if (cable) {
        const isFromMe = cable.fromEquipmentId === deviceId
        const otherKey = portKey(
          isFromMe ? cable.toEquipmentId : cable.fromEquipmentId,
          isFromMe ? cable.toPortId : cable.fromPortId,
        )
        nextPorts[otherKey] = newState
        nextCables[cable.id] = newState
      }
      return { ...prev, ports: nextPorts, cables: nextCables }
    })
  }

  const filteredDevices = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return project.equipment.filter((d) => {
      if (q && !d.name.toLowerCase().includes(q) && !d.category.toLowerCase().includes(q)) {
        return false
      }
      if (onlyOpen) {
        const total = (d.inputs?.length ?? 0) + (d.outputs?.length ?? 0)
        const done = [...(d.inputs ?? []), ...(d.outputs ?? [])].filter(
          (p) => checks.ports[portKey(d.id, p.id)],
        ).length
        if (total === 0 || done === total) return false
      }
      return true
    })
  }, [project.equipment, filter, onlyOpen, checks])

  const totalPorts = useMemo(
    () =>
      project.equipment.reduce(
        (sum, d) => sum + (d.inputs?.length ?? 0) + (d.outputs?.length ?? 0),
        0,
      ),
    [project.equipment],
  )
  const checkedPorts = useMemo(
    () => Object.values(checks.ports).filter(Boolean).length,
    [checks],
  )

  return (
    <div className="mx-auto w-full max-w-2xl px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 -mx-3 mb-3 [@media(max-height:30rem)]:static border-b border-cp-border-muted bg-cp-bg/95 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onUnload}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-cp-text-secondary hover:bg-cp-surface-2"
            title={t('mobile.header.otherProject', 'Load a different project')}
            aria-label={t('mobile.header.otherProject', 'Load a different project')}
          >
            <Icon icon={ChevronLeft} size="md" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-extrabold text-cp-text-bright">{projectName}</h1>
            <div className="truncate text-cp-xs text-cp-text-muted">
              {format(t('mobile.header.counts', '{devices} devices · {cables} cables'), {
                devices: project.equipment.length,
                cables: project.cables.length,
              })}{' '}
              ·{' '}
              <span
                className={
                  checkedPorts === totalPorts
                    ? 'text-cp-text'
                    : checkedPorts > 0
                      ? 'text-cp-text'
                      : 'text-cp-text-faint'
                }
              >
                {format(t('mobile.header.portsDone', '{done}/{total} ports patched'), {
                  done: checkedPorts,
                  total: totalPorts,
                })}
              </span>
            </div>
          </div>
          {werkzeuge}
        </div>
        {/* #180 — Modus-Umschalter: Patchliste ↔ Plan ↔ (Bedarf 10) Ablauf */}
        <div
          role="tablist"
          className={`mt-2 grid gap-1 border border-cp-border-muted bg-cp-surface-3 p-1 ${
            hatAblauf ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {(hatAblauf ? (['list', 'plan', 'ablauf'] as const) : (['list', 'plan'] as const)).map(
            (m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={viewMode === m}
                onClick={() => setViewMode(m)}
                className={`min-h-11 px-2 text-sm font-semibold ${
                  viewMode === m
                    ? 'bg-cp-accent text-cp-accent-text'
                    : 'text-cp-text-secondary hover:bg-cp-surface-2'
                }`}
              >
                {m === 'list'
                  ? t('mobile.view.list', 'Patch list')
                  : m === 'plan'
                    ? t('mobile.view.plan', 'Plan')
                    : t('mobile.view.rundown', 'Rundown')}
              </button>
            ),
          )}
        </div>
        {viewMode === 'list' && (
          <>
            <div className="mt-2 flex items-stretch gap-2">
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t('mobile.search', 'Search…')}
                aria-label={t('mobile.search', 'Search…')}
                className="min-h-11 min-w-0 flex-1 border border-cp-border bg-cp-surface-1 px-3 text-base text-cp-text"
              />
              <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 border border-cp-border px-3 text-sm text-cp-text-secondary has-[:checked]:bg-cp-surface-2 has-[:checked]:text-cp-text-bright">
                <input
                  type="checkbox"
                  checked={onlyOpen}
                  onChange={(e) => setOnlyOpen(e.target.checked)}
                  className="h-5 w-5"
                />
                {t('mobile.filter.open', 'open')}
              </label>
            </div>
            {/* Eine Reihe gleich grosser Werkzeuge, Symbol ueber Wort. Bis
                2026-10-09 standen bis zu sechs 32-px-Knoepfe in EINER Zeile
                mit Suche und Filter; auf 390 px ragte „+ Kabel" ueber den
                Rand und „Pruefbild"/„Meldung" waren abgeschnitten. */}
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-1">
              <WerkzeugKnopf
                icon={QrCode}
                label={t('mobile.find.button', 'Find')}
                title={t('mobile.find.title', 'Jump to a cable or device by QR scan or ID')}
                onClick={() => setFindOpen(true)}
              />
              {/* Der Rundgang steht AUCH im Nur-Lesen-Modus zur Verfuegung: die
                  Erwartung abzulesen ist harmlos, und wer nicht melden darf, sieht
                  das im Rundgang selbst statt einen fehlenden Knopf zu suchen. */}
              <WerkzeugKnopf
                icon={MonitorCheck}
                label={t('mobile.walk.button', 'Pattern')}
                title={t('mobile.walk.title', 'Test-pattern walk: which image should arrive where')}
                onClick={() => setWalkOpen(true)}
              />
              {writeMode === 'contribute' && (
                <WerkzeugKnopf
                  icon={MessageSquareWarning}
                  label={t('mobile.report.button', 'Report')}
                  title={t('mobile.report.title', 'Report a correction or problem (field feedback)')}
                  onClick={() => setShowReport(true)}
                />
              )}
              {/* #884 — Foto vom Telefon in den Plan. Nur im Mitschreib-Modus:
                  ein Bild ist eine Aenderung am Plan wie jede andere. */}
              {writeMode === 'contribute' && (
                <WerkzeugKnopf
                  icon={Camera}
                  label={t('mobile.foto.button', 'Photo')}
                  title={t('mobile.foto.title', 'Add a photo for the documentation')}
                  onClick={() => setShowFoto(true)}
                />
              )}
              {writeMode === 'contribute' && (
                <WerkzeugKnopf
                  icon={Cable}
                  label={t('mobile.addCable.button', '+ Cable')}
                  title={t('mobile.addCable.title', 'Add a cable on site (dropdowns)')}
                  onClick={() => setShowAddCable(true)}
                  primaer
                />
              )}
            </div>
          </>
        )}
        {lookupMsg && (
          <div
            className={`mt-2 px-2 py-1 text-cp-xs ${
              lookupMsg.ok
                ? 'border border-cp-accent/60 bg-cp-accent/30 text-cp-accent'
                : 'border border-cp-warn bg-cp-warn/10 text-cp-text'
            }`}
          >
            {lookupMsg.ok ? '📍 ' : ''}
            {lookupMsg.text}
          </div>
        )}
        {/* v7.9.54 — Offline-Banner. Erscheint sobald der Poll fehlschlägt
            oder der initiale Load aus dem Cache kam. Klar erkennbar in
            Amber, damit der User weiß dass seine Checks gerade nur
            lokal sind und beim Re-Connect automatisch syncen. */}
        {online === false && (
          <div className="mt-2 flex items-start gap-1.5 border border-cp-warn bg-cp-warn/10 px-2 py-1 text-cp-xs text-cp-text">
            <Icon icon={AlertTriangle} size="xs" className="mt-0.5 shrink-0" />
            <span>
              {format(
                t(
                  'mobile.offline.banner',
                  'Offline · cache from {time} · ticks are synced on reconnect',
                ),
                { time: cachedAt ? new Date(cachedAt).toLocaleString() : '?' },
              )}
            </span>
          </div>
        )}
        {/* BEDARF 109 — die Freigabe steht auf „nur lesen". Der Satz steht
            DA und nicht nur im Verzicht auf die Knöpfe: Häkchen lassen sich
            weiter setzen, sie bleiben aber auf diesem Gerät. Ein Häkchen, das
            aussieht wie am Desktop angekommen und es nicht ist, ist genau die
            Sorte Auskunft, wegen der jemand ein Kabel für gesteckt hält. */}
        {writeMode === 'read-only' && (
          <div className="mt-2 flex items-start gap-1.5 border border-cp-border bg-cp-surface-2 px-2 py-1 text-cp-xs text-cp-text-secondary">
            <Icon icon={AlertTriangle} size="xs" className="mt-0.5 shrink-0" />
            <span>
              {t(
                'mobile.readonly.banner',
                'Read only · ticks stay on this device and do not reach the plan · the person ' +
                  'at the computer changes the plan',
              )}{' '}
              {/* #906 — nicht nur sagen, DASS man nicht darf, sondern wie man
                  dahin kommt. Der Schalter sitzt am Rechner, nicht hier. */}
              {t(
                'mobile.readonly.how',
                'To send reports, photos, cables or new devices from here: at the computer, open ' +
                  'Phone access, set "Contribute" and scan the QR code again.',
              )}
            </span>
          </div>
        )}
      </header>
      {showAddCable && (
        <AddCableModal
          project={project}
          initialFromEquipmentId={lastOpenedDeviceId ?? undefined}
          onClose={() => setShowAddCable(false)}
        />
      )}
      {findOpen && (
        <QrFindOverlay onSubmit={handleLookup} onClose={() => setFindOpen(false)} />
      )}
      {showReport && (
        <MobileReportModal project={project} onClose={() => setShowReport(false)} />
      )}
      {showFoto && (
        <MobileFotoModal
          project={project}
          apiFetch={apiFetch}
          initialDeviceId={lastOpenedDeviceId ?? undefined}
          onClose={() => setShowFoto(false)}
        />
      )}
      {walkOpen && (
        <PatternWalk
          apiFetch={apiFetch}
          showId={showId}
          schreibbar={writeMode === 'contribute'}
          onClose={() => setWalkOpen(false)}
        />
      )}
      {viewMode === 'ablauf' ? (
        // BEDARF 10 — eigener Zweig und nicht der `else` der Planansicht:
        // sonst zeichnete der Ablauf-Reiter den Plan darunter mit.
        <AblaufKarte project={project} showId={speicherKey} />
      ) : viewMode === 'list' ? (
        <div className="space-y-2 pb-8">
          {filteredDevices.length === 0 ? (
            <div className="border border-dashed border-cp-border bg-cp-surface-1 p-6 text-center text-xs text-cp-text-faint">
              {t('mobile.list.noMatch', 'No devices match the filter.')}
            </div>
          ) : (
            filteredDevices.map((d) => (
              <DeviceCard
                key={d.id}
                device={d}
                cables={project.cables}
                checks={checks}
                onTogglePort={togglePort}
                autoOpenKey={focus?.deviceId === d.id ? focus.nonce : undefined}
                highlightPortId={focus?.deviceId === d.id ? focus.portId : undefined}
                onOpenChange={(deviceId, open) => {
                  setLastOpenedDeviceId((prev) => {
                    if (open) return deviceId
                    // Beim Schliessen nur die ID raeumen wenn es genau die
                    // war die als letzte offen markiert wurde — sonst koennte
                    // ein gerade-geschlossenes Geraet das gerade-geoeffnete
                    // ueberschreiben (Reihenfolge der onToggle-Events).
                    return prev === deviceId ? null : prev
                  })
                }}
                allEquipment={project.equipment}
              />
            ))
          )}
        </div>
      ) : (
        // #180 — Planansicht: Plan oben (bleibt stehen), getipptes Gerät
        // öffnet darunter seine Patchliste (scrollbar) ohne den Plan
        // wegzuscrollen.
        <PlanModeView
          project={project}
          checks={checks}
          onTogglePort={togglePort}
          selectedId={planSelectedId}
          onSelect={(id) => setPlanSelectedId((prev) => (prev === id ? null : id))}
        />
      )}
    </div>
  )
}

/** #180 — Planansicht-Layout: fixierter Plan oben + scrollbares Geräte-Detail
 *  darunter. */
const PlanModeView = ({
  project,
  checks,
  onTogglePort,
  selectedId,
  onSelect,
}: {
  project: CablePlannerProject
  checks: CheckState
  onTogglePort: (deviceId: string, portId: string) => void
  selectedId: string | null
  onSelect: (id: string) => void
}) => {
  const selected = project.equipment.find((e) => e.id === selectedId) ?? null
  return (
    <div className="-mx-3 flex flex-col" style={{ height: 'calc(100vh - 132px)' }}>
      <div className="h-[42vh] shrink-0 border-y border-cp-border-muted bg-cp-bg">
        <MobilePlanSvg project={project} selectedId={selectedId} onTapDevice={onSelect} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-8 pt-2">
        {!selected ? (
          <div className="border border-dashed border-cp-border bg-cp-surface-1 p-5 text-center text-xs text-cp-text-faint">
            {t('mobile.plan.tapHint', 'Tap a device in the plan to see its patch list.')}
          </div>
        ) : (
          <div className="border border-cp-border bg-cp-surface-1">
            <div className="flex items-center justify-between gap-2 border-b border-cp-border-muted px-3 py-2">
              <span className="truncate text-sm font-medium text-cp-text">{selected.name}</span>
              <span className="shrink-0 text-cp-xs text-cp-text-muted">{selected.category}</span>
            </div>
            <DevicePortDetail
              device={selected}
              cables={project.cables}
              checks={checks}
              onTogglePort={onTogglePort}
              allEquipment={project.equipment}
            />
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * E-3 — die Anlagen-Zugangscodes, hinter einem EIGENEN Code.
 *
 * Der Techniker steht vor der Intercom-Anlage und braucht den Pincode. Bis
 * `cable#656` stand er im ausgelieferten Blatt und damit auf jedem Telefon im
 * WLAN, das den QR-Code abfotografiert hatte; seither steht er nirgends. Der
 * Eigentümer hat am 2026-09-08 den Mittelweg entschieden: abrufbar, aber
 * hinter einem zweiten Code, den jemand am Rechner ausgibt und von Hand
 * weitergibt.
 *
 * DREI DINGE MACHT DIESE ANSICHT BEWUSST NICHT:
 *
 *   * Sie merkt sich den Code nicht. Kein `localStorage`, kein Feld mit
 *     `autocomplete` — er wird bei jedem Abruf neu eingetippt. Ein
 *     gespeicherter Zugangscode auf einem Baustellen-Handy ist derselbe
 *     Fehler wie der Code im Blatt, nur später.
 *   * Sie hält die Werte nicht. Sie fallen weg, sobald das Feld geschlossen
 *     wird — nicht als Schutz gegen einen Angreifer, sondern damit der
 *     nächste Blick aufs Telefon sie nicht mehr zeigt.
 *   * Sie schickt den Code NICHT in der URL. Der Sitzungstoken darf das (er
 *     steht ohnehin im QR-Code), dieser hier nicht: eine URL landet im
 *     Verlauf, im Screenshot und in jedem Server-Log dazwischen.
 *
 * Ein 404 heißt „nicht freigegeben", ein 403 „falscher Code". Der
 * Unterschied steht im Text, weil er entscheidet, was der Techniker als
 * Nächstes tut: nachfragen oder nochmal tippen.
 */
const Zugangscodes = () => {
  const [offen, setOffen] = useState(false)
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState<{ label: string; value: string }[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  const schliessen = () => {
    setOffen(false)
    setCode('')
    setCodes(null)
    setFehler('')
  }

  const hole = async () => {
    setLaeuft(true)
    setFehler('')
    try {
      const r = await apiFetch('/pincodes', { headers: { 'X-CP-Pin-Token': code.trim() } })
      if (r.status === 404) {
        setFehler(
          t(
            'mobile.pin.notShared',
            'Not shared. Someone at the planner has to release the access codes.',
          ),
        )
        return
      }
      if (r.status === 403) {
        setFehler(t('mobile.pin.wrongCode', 'Wrong code.'))
        return
      }
      if (!r.ok) {
        setFehler(format(t('mobile.pin.error', 'Error {status}.'), { status: r.status }))
        return
      }
      const daten = (await r.json()) as { codes?: { label: string; value: string }[] }
      setCodes(daten.codes ?? [])
    } catch {
      setFehler(t('mobile.pin.noConnection', 'No connection to the planner.'))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOffen(true)}
        className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 border border-cp-border px-2.5 text-cp-xs text-cp-text hover:bg-cp-surface-2"
        title={t('mobile.pin.title', 'System access codes')}
        aria-label={t('mobile.pin.button', 'Access codes')}
      >
        <Icon icon={KeyRound} size="sm" />
        <span className="hidden sm:inline">{t('mobile.pin.button', 'Access codes')}</span>
      </button>
      {offen && (
        <div className="fixed inset-0 z-[301] flex items-end justify-center bg-cp-bg/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm" onClick={schliessen}>
          <div
            className="w-full max-w-md border border-cp-border bg-cp-surface-1 p-3 text-cp-text"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 text-sm font-semibold">
              {t('mobile.pin.title', 'System access codes')}
            </div>
            {codes === null ? (
              <>
                <p className="mb-2 text-cp-xs text-cp-text-muted">
                  {t(
                    'mobile.pin.hint',
                    'The code is not in the QR link. It is issued at the planner and handed ' +
                      'over separately.',
                  )}
                </p>
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={t('mobile.pin.placeholder', 'Code from the planner')}
                  className="mb-2 w-full border border-cp-border bg-cp-surface-2 px-2 py-1.5 font-mono text-sm tracking-widest"
                />
                {fehler && <div className="mb-2 text-cp-xs text-cp-text">{fehler}</div>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={schliessen} className="px-3 py-1.5 text-sm">
                    {t('mobile.cancel', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={hole}
                    disabled={laeuft || code.trim() === ''}
                    className="bg-cp-accent px-3 py-1.5 text-sm text-cp-accent-text disabled:opacity-50"
                  >
                    {laeuft ? t('mobile.pin.fetching', 'Fetching…') : t('mobile.pin.show', 'Show')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <ul className="mb-2 space-y-1.5">
                  {codes.length === 0 && (
                    <li className="text-cp-xs text-cp-text-muted">
                      {t('mobile.pin.empty', 'Shared, but no codes are stored.')}
                    </li>
                  )}
                  {codes.map((c) => (
                    <li key={c.label} className="flex items-baseline justify-between gap-2">
                      <span className="text-cp-xs text-cp-text-muted">{c.label}</span>
                      <code className="select-all font-mono text-base tracking-widest">{c.value}</code>
                    </li>
                  ))}
                </ul>
                <p className="mb-2 text-cp-xs text-cp-text-muted">
                  {t(
                    'mobile.pin.logged',
                    'This retrieval is recorded in the planner document register.',
                  )}
                </p>
                <div className="flex justify-end">
                  <button type="button" onClick={schliessen} className="px-3 py-1.5 text-sm">
                    {t('mobile.close', 'Close')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}

// Verbindungs-Umschalter: Lokal (LAN) ↔ Remote (Mobilfunk, eigener Tunnel/Relay).
// Persistiert; „Übernehmen" lädt die App mit der neuen Verbindung neu.
const ConnectionSettings = () => {
  const [open, setOpen] = useState(false)
  const [cfg, setCfg] = useState<ConnConfig>(() => loadConn())

  const apply = () => {
    const next: ConnConfig = { mode: cfg.mode, remoteUrl: cfg.remoteUrl.trim() }
    saveConn(next)
    applyConn(next)
    window.location.reload()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 border border-cp-border px-2.5 text-cp-xs text-cp-text hover:bg-cp-surface-2"
        title={t('mobile.connection', 'Connection')}
        aria-label={t('mobile.connection', 'Connection')}
      >
        <Icon icon={cfg.mode === 'remote' ? Signal : House} size="sm" />
        <span className="hidden sm:inline">
          {cfg.mode === 'remote'
            ? t('mobile.conn.remote', 'Remote')
            : t('mobile.conn.local', 'Local')}
        </span>
      </button>
      {open && (
        <div className="fixed inset-0 z-[301] flex items-end justify-center bg-cp-bg/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md border border-cp-border bg-cp-surface-1 p-3 text-cp-text" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 text-sm font-semibold">
              {t('mobile.connection', 'Connection')}
            </div>
            <div className="mb-3 grid grid-cols-2 gap-1 bg-cp-bg p-0.5">
              <button
                type="button"
                onClick={() => setCfg({ ...cfg, mode: 'local' })}
                className={`inline-flex min-h-11 items-center justify-center gap-1 px-2 text-xs font-medium ${cfg.mode === 'local' ? 'bg-cp-accent text-cp-accent-text' : 'text-cp-text-secondary hover:bg-cp-surface-3'}`}
              >
                <Icon icon={House} size="xs" />
                {t('mobile.conn.localFull', 'Local (LAN)')}
              </button>
              <button
                type="button"
                onClick={() => setCfg({ ...cfg, mode: 'remote' })}
                className={`inline-flex min-h-11 items-center justify-center gap-1 px-2 text-xs font-medium ${cfg.mode === 'remote' ? 'bg-cp-accent text-cp-accent-text' : 'text-cp-text-secondary hover:bg-cp-surface-3'}`}
              >
                <Icon icon={Signal} size="xs" />
                {t('mobile.conn.remoteFull', 'Remote (mobile data)')}
              </button>
            </div>
            {cfg.mode === 'remote' && (
              <label className="block text-xs text-cp-text-secondary">
                {t(
                  'mobile.conn.urlLabel',
                  'Server URL (your tunnel/relay to the desktop, including ?t=token)',
                )}
                <input
                  value={cfg.remoteUrl}
                  onChange={(e) => setCfg({ ...cfg, remoteUrl: e.target.value })}
                  placeholder={t('mobile.host.placeholder', 'https://my-desktop.example.com/?t=…')}
                  className="mt-1 w-full border border-cp-border bg-cp-bg p-2 text-xs"
                />
              </label>
            )}
            <p className="mt-2 text-cp-xs text-cp-text-faint">
              {t(
                'mobile.conn.hint',
                'Local: same Wi-Fi only. Remote: over mobile data via your own tunnel/relay ' +
                  '(see docs/self-hosted-relay.md). Nothing goes through third-party servers.',
              )}
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="min-h-11 bg-cp-surface-3 px-4 text-sm hover:bg-cp-surface-4">
                {t('mobile.cancel', 'Cancel')}
              </button>
              <button type="button" onClick={apply} className="min-h-11 bg-cp-accent px-4 text-sm font-semibold text-cp-accent-text hover:opacity-90">
                {t('mobile.apply', 'Apply')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/** Verbindung + Zugangscodes — eine Gruppe, im Kopf jeder Ansicht. */
const KopfWerkzeuge = () => (
  <div className="flex shrink-0 items-center gap-2">
    <ConnectionSettings />
    <Zugangscodes />
  </div>
)

export const MobileApp = () => {
  const [project, setProject] = useState<CablePlannerProject | null>(null)
  const [autoLoadAttempted, setAutoLoadAttempted] = useState(false)
  const [autoLoadError, setAutoLoadError] = useState<string | null>(null)
  // v7.9.54 — Online/Cache-Status. `online === false` zeigt das Banner
  // "Offline — letzter Cache vom DATE" über der UI. Erste-Load-Versuch
  // setzt online basierend auf dem Ergebnis. Spätere Polls toggeln es.
  const [online, setOnline] = useState(true)
  const [cachedAt, setCachedAt] = useState<string | null>(null)
  // BEDARF 127 — der Desktop steht inzwischen auf einer anderen Show. Der
  // Plan bleibt stehen; die Seite sagt es, und der Wechsel ist ein Neuladen.
  const [showSwitched, setShowSwitched] = useState(false)
  /**
   * BEDARF 109 — darf dieses Gerät zurückschreiben?
   *
   * ANFANGSWERT `read-only`, und zwar auch dann, wenn die Antwort noch
   * unterwegs ist. Wer es umgekehrt anlegt, zeigt für einen Moment Knöpfe,
   * die eine Absage bekommen — und ein Knopf, der einmal funktioniert hat und
   * dann nicht mehr, ist schlimmer als einer, der nie da war.
   */
  const [writeMode, setWriteMode] = useState<'read-only' | 'contribute'>('read-only')

  // When loaded via the desktop app's LAN share server, a sibling
  // /project.json endpoint serves the live project. Auto-fetch on
  // mount; bei Fehlschlag fallback auf den lokalen Offline-Cache damit
  // der Techniker auch ohne Funkverbindung weiter haken setzen kann.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await apiFetch('/share-info.json', { cache: 'no-store' })
        if (!res.ok) throw new Error(`share-info ${res.status}`)
        const info = (await res.json()) as {
          ok: boolean
          hasProject: boolean
          writeMode?: 'read-only' | 'contribute'
        }
        // Alles ausser `contribute` heisst nur lesen — dieselbe Richtung wie
        // im Server: ein unbekannter Wert faellt nie in den erlaubenden Zustand.
        if (!cancelled) setWriteMode(info.writeMode === 'contribute' ? 'contribute' : 'read-only')
        if (!info.ok || !info.hasProject) {
          setAutoLoadAttempted(true)
          return
        }
        const projectRes = await apiFetch('/project.json', { cache: 'no-store' })
        if (!projectRes.ok) throw new Error(`project ${projectRes.status}`)
        const data = (await projectRes.json()) as CablePlannerProject
        if (!cancelled && data && Array.isArray(data.equipment)) {
          setProject(data)
          setOnline(true)
          cacheProject(data)
          setCachedAt(new Date().toISOString())
        }
      } catch {
        // Live-Server nicht erreichbar — Offline-Cache versuchen damit
        // die App nicht komplett tot ist.
        const cached = loadCachedProject()
        if (!cancelled && cached) {
          const data = cached.project as CablePlannerProject
          if (data && Array.isArray(data.equipment)) {
            setProject(data)
            setOnline(false)
            setCachedAt(cached.cachedAt)
          }
        } else if (!cancelled) {
          // Kein Cache → manueller File-Picker. autoLoadError nur setzen
          // wenn wir zumindest weiter versucht haben (kein hard error).
          setAutoLoadError(null)
        }
      } finally {
        if (!cancelled) setAutoLoadAttempted(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Refresh every 5 s. Erfolgreiche Pulls aktualisieren den Cache UND
  // den Online-Status; Fehler markieren als offline (UI zeigt Banner).
  useEffect(() => {
    if (!project) return
    const id = window.setInterval(async () => {
      try {
        const r = await apiFetch('/project.json', { cache: 'no-store' })
        if (!r.ok) throw new Error(`project ${r.status}`)
        const next = (await r.json()) as CablePlannerProject
        if (next && Array.isArray(next.equipment)) {
          // BEDARF 127 — der Show-Wechsel wird BEMERKT und nicht vollzogen.
          //
          // Bisher tauschte dieser Abruf den Plan wortlos aus: wer am Desktop
          // eine andere Show oeffnete, hatte auf jedem Handy in der Halle
          // dieselbe URL, dasselbe Token und eine andere Show — mitten im
          // Aufbau, ohne ein Wort. Jetzt bleibt der Plan stehen und die Seite
          // sagt, was passiert ist; der Wechsel ist ein Neuladen, also eine
          // Handlung des Nutzers.
          // `project` ist hier die Show, mit der diese Seite geladen wurde:
          // der Effekt haengt an `project !== null` und laeuft beim Wechsel
          // des Inhalts nicht neu. Genau das ist gemeint — verglichen wird
          // gegen das, was dieses Handy bekommen hat, nicht gegen den
          // vorletzten Abruf.
          const jetzt = showIdOf(next)
          const bisher = showIdOf(project)
          if (bisher !== null && jetzt !== null && jetzt !== bisher) {
            setShowSwitched(true)
            setOnline(true)
            return
          }
          setProject(next)
          setOnline(true)
          cacheProject(next)
          setCachedAt(new Date().toISOString())
        }
      } catch {
        setOnline(false)
      }
    }, 5000)
    return () => window.clearInterval(id)
  }, [project !== null])

  return (
    <div className="min-h-dvh overflow-x-clip bg-cp-bg pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-cp-text">
      {/* Verbindung und Zugangscodes standen bis 2026-10-09 FEST oben rechts
          (`fixed`, z-300) — ueber Projekttitel, Reitern und jedem Dialog,
          inklusive dessen Schliessen-Knopf. Sie stehen jetzt im Kopf der
          jeweiligen Ansicht und damit im Fluss. */}
      {!project && (
        <div className="flex justify-end gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <KopfWerkzeuge />
        </div>
      )}
      {/* BEDARF 127 — am Desktop steht jetzt eine andere Show. Der Plan auf
          diesem Handy bleibt der, mit dem es geladen wurde: ein stiller Tausch
          mitten im Aufbau ist genau der Schaden, den `ontime#1325` beschreibt.
          Der Wechsel ist ein Neuladen und damit eine Entscheidung. */}
      {showSwitched && (
        <div className="mx-auto w-full max-w-2xl p-3">
          <div className="border border-cp-warn bg-cp-warn/10 p-2 text-cp-xs text-cp-text">
            <b>{t('mobile.showSwitched', 'A different show is now open on the desktop.')}</b>{' '}
            {t(
              'mobile.showSwitched.body',
              'This plan stays as it is — it belongs to the show this page was loaded with. ' +
                'Ticks and reports no longer get through until you reload.',
            )}
            <button
              type="button"
              className="mt-2 block min-h-11 border border-cp-warn px-3 text-sm"
              onClick={() => window.location.reload()}
            >
              {t('mobile.showSwitched.reload', 'Switch to the new show (reload)')}
            </button>
          </div>
        </div>
      )}
      {!autoLoadAttempted ? (
        <div className="grid min-h-[60dvh] place-items-center p-4 text-sm text-cp-text-muted" role="status">
          <div className="animate-pulse">
            {t('mobile.loading', 'Loading project from the desktop…')}
          </div>
        </div>
      ) : project ? (
        <ProjectView
          project={project}
          online={online}
          cachedAt={cachedAt}
          writeMode={writeMode}
          onUnload={() => setProject(null)}
          werkzeuge={<KopfWerkzeuge />}
        />
      ) : (
        <>
          <ProjectPicker onLoad={setProject} />
          {autoLoadError && (
            <div className="mx-auto mt-2 max-w-md border border-cp-warn bg-cp-warn/10 p-2 text-cp-xs text-cp-text">
              {format(
                t(
                  'mobile.autoLoadError',
                  'Note: a desktop share server appears to be running, but loading failed ({error}).',
                ),
                { error: autoLoadError },
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

// v7.9.54 — Add-Cable-Modal für den Mobile-Viewer.
//
// Use-Case: Techniker steht vor Ort am Gerät, sieht dass das Patch im
// Plan fehlt, will es schnell nachpflegen ohne zum Planer-Laptop zu
// rennen. UI ist bewusst kein Canvas (= 2D-Drag würde am Phone tap-
// freundlich nicht funktionieren) sondern 4 sequentielle Dropdowns:
// Von Gerät → Von Port → Zu Gerät → Zu Port. Optional Name + Typ +
// Länge. POST /cables → Renderer fügt es mit addedFromMobile=true ein.
const AddCableModal = ({
  project,
  initialFromEquipmentId,
  onClose,
}: {
  project: CablePlannerProject
  /** Vorbelegung fuer "Von Geraet". Wird gesetzt wenn beim Oeffnen des
   *  Dialogs bereits eine Geraete-Karte aufgeklappt war (User-Request). */
  initialFromEquipmentId?: string
  onClose: () => void
}) => {
  const [fromEqId, setFromEqId] = useState(initialFromEquipmentId ?? '')
  const [fromPortId, setFromPortId] = useState('')
  const [toEqId, setToEqId] = useState('')
  const [toPortId, setToPortId] = useState('')
  const [name, setName] = useState('')
  const [nameDirty, setNameDirty] = useState(false)
  const [cableType, setCableType] = useState('')
  const [length, setLength] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const sortedEquipment = useMemo(
    () => [...project.equipment].sort((a, b) => a.name.localeCompare(b.name)),
    [project.equipment],
  )
  const fromEq = sortedEquipment.find((e) => e.id === fromEqId)
  const toEq = sortedEquipment.find((e) => e.id === toEqId)
  const fromPorts = fromEq ? [...fromEq.outputs, ...fromEq.inputs] : []
  const toPorts = toEq ? [...toEq.inputs, ...toEq.outputs] : []

  // v7.9.88 / #210 — Set aller Port-IDs die schon irgendwo verkabelt
  // sind. Wird in den Port-Dropdowns benutzt um belegte Ports als
  // "(belegt)" zu markieren, damit der Techniker nicht versehentlich
  // einen schon gepatchten Port auswählt.
  const occupiedPortIds = useMemo(() => {
    const set = new Set<string>()
    for (const c of project.cables) {
      if (c.fromPortId) set.add(c.fromPortId)
      if (c.toPortId) set.add(c.toPortId)
    }
    return set
  }, [project.cables])

  // v7.9.55 — Kabel-Typen aus dem aktuellen Projekt extrahieren
  // (deduped + sortiert), plus immer-vorhandene Defaults. So sieht der
  // User vor Ort dieselben Optionen die im Plan schon verwendet werden,
  // ohne dass wir hier die komplette CableType-Enum hardcoden müssen.
  const cableTypeOptions = useMemo(() => {
    const used = new Set<string>()
    for (const c of project.cables) {
      if (c.type) used.add(String(c.type))
    }
    // Standard-Typen die der Techniker fast immer braucht — wenn das
    // Projekt noch nichts davon hat, kriegt er sie trotzdem im Dropdown.
    const defaults = ['SDI', 'BNC', 'HDMI', 'XLR', 'Ethernet/RJ45', 'Fiber', 'Wireless/RF', 'PowerCON', 'IEC 230V', 'Custom']
    for (const d of defaults) used.add(d)
    return [...used].sort((a, b) => a.localeCompare(b))
  }, [project.cables])

  // Längen aus dem Projekt + Standard-Patches damit auch ein leeres
  // Projekt sofort sinnvolle Auswahl bietet.
  const lengthOptions = useMemo(() => {
    const used = new Set<number>()
    for (const c of project.cables) {
      if (typeof c.length === 'number' && c.length > 0) used.add(c.length)
    }
    for (const d of [0.5, 1, 2, 3, 5, 10, 15, 20, 30, 50, 100]) used.add(d)
    return [...used].sort((a, b) => a - b)
  }, [project.cables])

  // Auto-Suggest für Name: "<Type> <FromDevice> → <ToDevice>". Aktiv
  // solange der User nicht selbst was getippt hat (nameDirty=false).
  // Sobald er manuell editiert, ist die Auto-Logik aus damit wir seine
  // Eingabe nicht überschreiben.
  useEffect(() => {
    if (nameDirty) return
    const parts: string[] = []
    if (cableType) parts.push(cableType)
    if (fromEq && toEq) parts.push(`${fromEq.name} → ${toEq.name}`)
    setName(parts.join(' ').trim())
  }, [cableType, fromEqId, toEqId, nameDirty])

  const canSubmit =
    !!fromEqId && !!fromPortId && !!toEqId && !!toPortId && !busy

  const submit = async () => {
    if (!canSubmit) return
    setBusy(true)
    setErr(null)
    try {
      const res = await apiFetch('/cables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // BEDARF 127 — welche Show. Ohne sie weist der Server ab.
          projectId: showIdOf(project),
          fromEquipmentId: fromEqId,
          fromPortId,
          toEquipmentId: toEqId,
          toPortId,
          name: name.trim() || undefined,
          type: cableType.trim() || undefined,
          length: length ? Number(length) : undefined,
          notes: notes.trim() || undefined,
        }),
      })
      if (!res.ok) throw new Error(`Server ${res.status}`)
      setDone(true)
      window.setTimeout(onClose, 1200)
    } catch (e) {
      setErr(
        e instanceof Error
          ? format(
              t(
                'mobile.addCable.sendFailed',
                'Could not send the cable: {error}. Check the connection to the desktop.',
              ),
              { error: e.message },
            )
          : t('mobile.addCable.sendFailedShort', 'Could not send the cable.'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[301] flex items-end justify-center bg-cp-bg/70 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md border border-cp-border bg-cp-surface-1 text-cp-text">
        <header className="flex items-center justify-between border-b border-cp-border px-3 py-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Icon icon={Smartphone} size="sm" />
            {t('mobile.addCable.heading', 'Add cable')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-xs text-cp-text-muted hover:bg-cp-surface-3"
          >
            <Icon icon={X} size="sm" />
          </button>
        </header>
        <div className="space-y-3 p-3 text-xs">
          {done ? (
            <div className="border border-emerald-700 bg-emerald-600/15 p-3 text-center text-cp-text">
              {/* ADR-005, Regel 4 — hier stand „wird am Desktop mit
                  📱-Marker eingefügt". Das konnte diese Seite nicht wissen:
                  der Server bestätigt den Empfang des JSON, der Desktop
                  entscheidet erst danach und lehnt in vier Fällen ab
                  (Plan gesperrt, Gerät oder Port weg, Dublette). Ein
                  Versprechen im Futur von der Seite, die es nicht einlösen
                  kann. Jetzt steht hier nur, was tatsächlich passiert ist. */}
              <span className="inline-flex items-center gap-1">
                <Icon icon={Check} size="sm" />
                {t('mobile.addCable.sent', 'Sent to the desktop')}
              </span>
              <div className="mt-1 text-cp-xs font-normal text-cp-text">
                {t(
                  'mobile.addCable.sentHint',
                  'Whether it lands in the plan is the desktop\'s decision — it then shows ' +
                    'there with a 📱 marker.',
                )}
              </div>
            </div>
          ) : (
            <>
              <p className="text-cp-xs italic text-cp-text-muted">
                {t(
                  'mobile.addCable.badgeHint',
                  'Marked in the plan with a 📱 badge so the planner sees that this cable was ' +
                    'added on site.',
                )}
              </p>
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.fromDevice', 'From device')}
                </span>
                <select
                  value={fromEqId}
                  onChange={(e) => {
                    setFromEqId(e.target.value)
                    setFromPortId('')
                  }}
                  className="w-full border border-cp-border bg-cp-bg p-2"
                >
                  <option value="">{t('mobile.choose', '— choose —')}</option>
                  {sortedEquipment.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.fromPort', 'From port')}
                </span>
                <select
                  value={fromPortId}
                  onChange={(e) => setFromPortId(e.target.value)}
                  disabled={!fromEq}
                  className="w-full border border-cp-border bg-cp-bg p-2 disabled:opacity-40"
                >
                  <option value="">{t('mobile.choose', '— choose —')}</option>
                  {fromPorts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {portDisplayLabel(p)} ({p.connectorType}){occupiedPortIds.has(p.id) ? t('mobile.port.occupied', ' • occupied') : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.toDevice', 'To device')}
                </span>
                <select
                  value={toEqId}
                  onChange={(e) => {
                    setToEqId(e.target.value)
                    setToPortId('')
                  }}
                  className="w-full border border-cp-border bg-cp-bg p-2"
                >
                  <option value="">{t('mobile.choose', '— choose —')}</option>
                  {sortedEquipment.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.toPort', 'To port')}
                </span>
                <select
                  value={toPortId}
                  onChange={(e) => setToPortId(e.target.value)}
                  disabled={!toEq}
                  className="w-full border border-cp-border bg-cp-bg p-2 disabled:opacity-40"
                >
                  <option value="">{t('mobile.choose', '— choose —')}</option>
                  {toPorts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {portDisplayLabel(p)} ({p.connectorType}){occupiedPortIds.has(p.id) ? t('mobile.port.occupied', ' • occupied') : ''}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-cp-text-secondary">
                    {t('mobile.type', 'Type')}
                  </span>
                  <select
                    value={cableType}
                    onChange={(e) => setCableType(e.target.value)}
                    className="w-full border border-cp-border bg-cp-bg p-2"
                  >
                    <option value="">{t('mobile.choose', '— choose —')}</option>
                    {cableTypeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-cp-text-secondary">
                    {t('mobile.length', 'Length (m)')}
                  </span>
                  <select
                    value={length}
                    onChange={(e) => setLength(e.target.value)}
                    className="w-full border border-cp-border bg-cp-bg p-2"
                  >
                    <option value="">{t('mobile.choose', '— choose —')}</option>
                    {lengthOptions.map((l) => (
                      <option key={l} value={l}>
                        {l} m
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.name', 'Name')}
                </span>
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    setNameDirty(true)
                  }}
                  placeholder={t('mobile.name.placeholder', "Auto: '<type> device A → device B'")}
                  className="w-full border border-cp-border bg-cp-bg p-2"
                />
                {nameDirty && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDirty(false)
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-cp-xs text-cp-accent hover:underline"
                    title={t(
                      'mobile.name.regenerate',
                      'Generate again automatically from type + devices',
                    )}
                  >
                    <Icon icon={RotateCcw} size="xs" />
                    {t('mobile.name.reset', 'Reset auto name')}
                  </button>
                )}
              </label>
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.notes', 'Notes (opt.)')}
                </span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder={t(
                    'mobile.notes.placeholder',
                    "e.g. 'Emergency patch — please route it properly later'",
                  )}
                  className="w-full resize-none border border-cp-border bg-cp-bg p-2"
                />
              </label>
              {err && (
                <div className="flex items-center gap-1.5 border border-cp-danger bg-cp-danger/10 p-2 text-cp-xs text-cp-text">
                  <Icon icon={AlertTriangle} size="xs" />
                  {err}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-cp-surface-4 px-3 py-1.5 text-xs text-cp-text hover:bg-cp-surface-5"
                >
                  {t('mobile.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSubmit}
                  className="inline-flex items-center gap-1 bg-cp-accent px-3 py-1.5 text-xs font-medium text-cp-accent-text hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {!busy && <Icon icon={Send} size="xs" />}
                  {busy
                    ? t('mobile.sending', 'Sending…')
                    : t('mobile.addCable.send', 'Send to the desktop')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// Feld-Rückkanal — Light-Editor für Korrekturen/Problem-Meldungen.
//
// Use-Case: Techniker bemerkt vor Ort eine Abweichung (z.B. Kabel ist
// kürzer/länger als geplant) oder einen Defekt. Statt direkt den Plan zu
// ändern (das darf nur der Planer), meldet er es: POST /pending-changes →
// Review-Queue am Desktop. Beim Übernehmen mergt der Planer den Patch und
// es wird ins Änderungsprotokoll geschrieben.
type ReportKind = 'cable-edit' | 'issue' | 'note' | 'new-device'
const REPORTER_KEY = 'cable-planner-mobile:reporter'

const MobileReportModal = ({
  project,
  onClose,
}: {
  project: CablePlannerProject
  onClose: () => void
}) => {
  const [kind, setKind] = useState<ReportKind>('cable-edit')
  const [deviceId, setDeviceId] = useState('')
  const [cableId, setCableId] = useState('')
  const [lengthVal, setLengthVal] = useState('')
  const [note, setNote] = useState('')
  // #906 — ein Geraet, das im Plan fehlt: Name, Raum, vermutete Verbindung.
  const [neuName, setNeuName] = useState('')
  const [neuRaum, setNeuRaum] = useState('')
  const [neuVerbindung, setNeuVerbindung] = useState('')
  const [reporter, setReporter] = useState(() => {
    try {
      return localStorage.getItem(REPORTER_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const cablesForDevice = useMemo(
    () =>
      deviceId
        ? project.cables.filter(
            (c) => c.fromEquipmentId === deviceId || c.toEquipmentId === deviceId,
          )
        : project.cables,
    [project.cables, deviceId],
  )
  const selCable = project.cables.find((c) => c.id === cableId)

  const canSubmit =
    !busy &&
    (kind === 'cable-edit'
      ? !!cableId && (!!lengthVal || !!note.trim())
      : kind === 'new-device'
        ? !!neuName.trim()
        : !!note.trim())

  const submit = async () => {
    if (!canSubmit) return
    setBusy(true)
    setErr(null)
    try {
      let target: { type: 'cable' | 'equipment'; id?: string; name?: string } | undefined
      let patch: Record<string, unknown> | undefined
      let summary = note.trim()

      if (kind === 'cable-edit' && selCable) {
        target = { type: 'cable', id: selCable.id, name: cableLabelId(selCable) }
        const parts: string[] = []
        if (lengthVal) {
          patch = { length: Number(lengthVal) }
          parts.push(
            format(t('mobile.report.lengthPart', 'length → {n} m'), { n: Number(lengthVal) }),
          )
        }
        if (note.trim()) parts.push(note.trim())
        summary = parts.join(' · ') || t('mobile.report.cableEdit', 'Cable correction')
      } else if (kind === 'new-device') {
        // Kein Ziel: das Geraet gibt es im Plan noch nicht. Es entsteht erst,
        // wenn der Planer die Meldung annimmt.
        summary = format(t('mobile.report.newDeviceSummary', 'New device: {name}'), { name: neuName.trim() })
        patch = {
          name: neuName.trim(),
          ...(neuRaum.trim() ? { raum: neuRaum.trim() } : {}),
          ...(neuVerbindung.trim() ? { verbindung: neuVerbindung.trim() } : {}),
          ...(note.trim() ? { notiz: note.trim() } : {}),
        }
      } else {
        const dev = project.equipment.find((e) => e.id === deviceId)
        if (dev) target = { type: 'equipment', id: dev.id, name: dev.name }
      }

      const res = await apiFetch('/pending-changes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // BEDARF 127 — welche Show. Ohne sie weist der Server ab.
          projectId: showIdOf(project),
          author: reporter.trim() || undefined,
          kind,
          summary,
          target,
          patch,
        }),
      })
      if (!res.ok) throw new Error(`Server ${res.status}`)
      try {
        if (reporter.trim()) localStorage.setItem(REPORTER_KEY, reporter.trim())
      } catch {
        /* localStorage evtl. gesperrt — egal */
      }
      setDone(true)
      window.setTimeout(onClose, 1300)
    } catch (e) {
      setErr(
        e instanceof Error
          ? format(
              t(
                'mobile.report.sendFailed',
                'Could not send the report: {error}. Check the connection to the desktop.',
              ),
              { error: e.message },
            )
          : t('mobile.report.sendFailedShort', 'Could not send the report.'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[301] flex items-end justify-center bg-cp-bg/70 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md border border-cp-border bg-cp-surface-1 text-cp-text">
        <header className="flex items-center justify-between border-b border-cp-border px-3 py-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Icon icon={AlertTriangle} size="sm" />
            {t('mobile.report.heading', 'Report to the planner')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-xs text-cp-text-muted hover:bg-cp-surface-3"
          >
            <Icon icon={X} size="sm" />
          </button>
        </header>
        <div className="space-y-3 p-3 text-xs">
          {done ? (
            <div className="border border-emerald-700 bg-emerald-600/15 p-3 text-center text-cp-text">
              <span className="inline-flex items-center gap-1">
                <Icon icon={Check} size="sm" />
                {t(
                  'mobile.report.sent',
                  'Report sent — appears on the desktop under "Field feedback"',
                )}
              </span>
            </div>
          ) : (
            <>
              <p className="text-cp-xs italic text-cp-text-muted">
                {t(
                  'mobile.report.hint',
                  'Nothing is changed directly — the planner accepts or discards your report ' +
                    'on the desktop (it then goes into the change log).',
                )}
              </p>

              <MobileOffeneNotizen project={project} reporter={reporter} />

              <div className="grid grid-cols-2 gap-1 bg-cp-bg p-0.5">
                {(
                  [
                    ['cable-edit', t('mobile.report.cableEdit', 'Cable correction')],
                    ['issue', t('mobile.report.kindIssue', 'Problem')],
                    ['note', t('mobile.report.kindNote', 'Note')],
                    ['new-device', t('mobile.report.kindNewDevice', 'New device')],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={` px-2 py-1 text-cp-xs font-medium ${
                      kind === k ? 'bg-cp-accent text-cp-accent-text' : 'text-cp-text-secondary hover:bg-cp-surface-3'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {kind === 'new-device' && (
                <>
                  <label className="block">
                    <span className="mb-1 block text-cp-text-secondary">
                      {t('mobile.report.newDeviceName', 'Device (not in the plan yet)')}
                    </span>
                    <input
                      value={neuName}
                      onChange={(e) => setNeuName(e.target.value)}
                      placeholder={t('mobile.report.newDeviceNamePlaceholder', 'e.g. Projector ceiling front')}
                      className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-cp-text-secondary">{t('mobile.report.room', 'Room')}</span>
                    <input
                      value={neuRaum}
                      onChange={(e) => setNeuRaum(e.target.value)}
                      className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-cp-text-secondary">
                      {t('mobile.report.connection', 'Connected to (assumed)')}
                    </span>
                    <input
                      value={neuVerbindung}
                      onChange={(e) => setNeuVerbindung(e.target.value)}
                      placeholder={t('mobile.report.connectionPlaceholder', 'e.g. lectern, HDMI at the back?')}
                      className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                    />
                  </label>
                </>
              )}

              {kind !== 'new-device' && (
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.device.context', 'Device (context)')}
                </span>
                <select
                  value={deviceId}
                  onChange={(e) => {
                    setDeviceId(e.target.value)
                    setCableId('')
                  }}
                  className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                >
                  <option value="">{t('mobile.choose', '— choose —')}</option>
                  {project.equipment.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              )}

              {kind === 'cable-edit' && (
                <>
                  <label className="block">
                    <span className="mb-1 block text-cp-text-secondary">
                      {t('mobile.cable', 'Cable')}
                    </span>
                    <select
                      value={cableId}
                      onChange={(e) => setCableId(e.target.value)}
                      className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                    >
                      <option value="">{t('mobile.choose', '— choose —')}</option>
                      {cablesForDevice.map((c) => (
                        <option key={c.id} value={c.id}>
                          {cableLabelId(c)} · {c.name || c.type}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-cp-text-secondary">
                      {t('mobile.report.correctedLength', 'Corrected length (m)')}
                      {selCable
                        ? format(t('mobile.report.currentLength', ' · currently {n} m'), {
                            n: selCable.length ?? '?',
                          })
                        : ''}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={lengthVal}
                      onChange={(e) => setLengthVal(e.target.value)}
                      placeholder={t('mobile.report.lengthPlaceholder', 'e.g. 7.5')}
                      className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                    />
                  </label>
                </>
              )}

              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {kind === 'cable-edit'
                    ? t('mobile.report.remark', 'Remark (optional)')
                    : t('mobile.report.description', 'Description')}
                </span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder={
                    kind === 'issue'
                      ? t('mobile.report.issuePlaceholder', 'What is the problem?')
                      : kind === 'note'
                        ? t('mobile.report.notePlaceholder', 'Note for the planner…')
                        : t('mobile.report.optionalPlaceholder', 'optional…')
                  }
                  className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.report.yourName', 'Your name (optional)')}
                </span>
                <input
                  value={reporter}
                  onChange={(e) => setReporter(e.target.value)}
                  placeholder={t('mobile.report.placeholder', 'for attributing the log entry')}
                  className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                />
              </label>

              {err && (
                <div className="border border-rose-700 bg-rose-900/30 p-2 text-rose-200">
                  {err}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-cp-surface-4 px-3 py-1.5 text-xs text-cp-text hover:bg-cp-surface-5"
                >
                  {t('mobile.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSubmit}
                  className="inline-flex items-center gap-1 bg-cp-accent px-3 py-1.5 text-xs font-medium text-cp-accent-text hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {!busy && <Icon icon={Send} size="xs" />}
                  {busy
                    ? t('mobile.sending', 'Sending…')
                    : t('mobile.report.send', 'Send report')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * #1356 — die offenen Notizen des Plans, vor Ort abzuhaken.
 *
 * Abhaken ist eine Meldung wie jede andere (`notiz-erledigt`): der Planer
 * uebernimmt sie am Desktop. Ein Problem, das hier gemeldet wird, wird beim
 * Uebernehmen selbst zur Notiz — so entsteht ein Punkt vor Ort.
 */
const MobileOffeneNotizen = ({ project, reporter }: { project: CablePlannerProject; reporter: string }) => {
  const [gesendet, setGesendet] = useState<Set<string>>(() => new Set())
  const [fehler, setFehler] = useState(false)
  const offen = (project.notizen ?? []).filter(istOffen)
  if (offen.length === 0) return null
  const ort = (n: (typeof offen)[number]) =>
    project.equipment.find((e) => e.id === n.zeigtAuf?.equipmentId)?.name ??
    project.locations?.find((l) => l.id === n.zeigtAuf?.locationId)?.name ??
    ''
  const erledigt = async (n: (typeof offen)[number]) => {
    setFehler(false)
    try {
      const res = await apiFetch('/pending-changes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: showIdOf(project),
          author: reporter.trim() || undefined,
          kind: 'notiz-erledigt',
          summary: format(t('mobile.notes.doneSummary', 'Done: {title}'), { title: n.titel || n.text || n.id }),
          patch: { notizId: n.id },
        }),
      })
      if (!res.ok) throw new Error(String(res.status))
      setGesendet((g) => new Set(g).add(n.id))
    } catch {
      setFehler(true)
    }
  }
  return (
    <div className="space-y-1">
      <div className="font-semibold text-cp-text-secondary">{t('mobile.notes.open', 'Open notes')}</div>
      {offen.map((n) => (
        <div key={n.id} className="flex items-center gap-2 border border-cp-border bg-cp-bg px-2 py-1.5">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-cp-text">{n.titel || n.text || '—'}</span>
            {ort(n) && <span className="block truncate text-cp-text-muted">{ort(n)}</span>}
          </span>
          {gesendet.has(n.id) ? (
            <span className="text-cp-text-muted">{t('mobile.notes.sent', 'reported')}</span>
          ) : (
            <button
              type="button"
              onClick={() => void erledigt(n)}
              className="inline-flex min-h-11 items-center gap-1 bg-cp-surface-4 px-3 text-cp-text hover:bg-cp-surface-5"
            >
              <Icon icon={Check} size="xs" />
              {t('mobile.notes.done', 'Done')}
            </button>
          )}
        </div>
      ))}
      {fehler && <p className="text-cp-warn">{t('mobile.report.sendFailedShort', 'Could not send the report.')}</p>}
    </div>
  )
}

// ───────────────────────────────────────────────────────────────────────────
// #884 — ein Foto vom Telefon in den Plan.
//
// ─── WARUM DAS FOTO NICHT DURCH DIE MELDUNG GEHT ───────────────────────────
//
// Eine Meldung (`/pending-changes`) ist ein VORSCHLAG: der Planer uebernimmt
// oder verwirft sie. Ein Foto ist keiner — es behauptet nichts ueber den
// Plan, es zeigt, wie es aussah. Es durch die Pruefschlange zu schicken
// hiesse, dass eine Dokumentation erst nach einem Haekchen am Desktop
// existiert, und der Rundgang ist dann laengst vorbei.
//
// ─── WAS ES MITBRINGT UND WAS NICHT ────────────────────────────────────────
//
// Es zeigt AUF ein Geraet oder ein Kabel, wenn eines gewaehlt ist — sonst
// gehoert es dem Projekt. Einen Aufnahmezeitpunkt schickt es NICHT: die
// Datei aus der Kamera traegt `lastModified`, das ist auf vielen Telefonen
// der Zeitpunkt des Speicherns und nicht der der Aufnahme. Der Planer setzt
// `hinzugefuegtAm`, und das ist ehrlich.
// ───────────────────────────────────────────────────────────────────────────
const MobileFotoModal = ({
  project,
  apiFetch,
  initialDeviceId,
  onClose,
}: {
  project: CablePlannerProject
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>
  initialDeviceId?: string
  onClose: () => void
}) => {
  const [deviceId, setDeviceId] = useState(initialDeviceId ?? '')
  const [cableId, setCableId] = useState('')
  const [notiz, setNotiz] = useState('')
  const [bild, setBild] = useState<{ dataUri: string; breite: number; hoehe: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const cablesForDevice = useMemo(
    () =>
      deviceId
        ? project.cables.filter(
            (c) => c.fromEquipmentId === deviceId || c.toEquipmentId === deviceId,
          )
        : project.cables,
    [project.cables, deviceId],
  )

  const waehle = async (datei: File | undefined) => {
    if (!datei) return
    setErr(null)
    setBusy(true)
    try {
      const klein = await verkleinere(datei)
      if (!klein) {
        setErr(t('mobile.foto.notAnImage', 'This file could not be read as an image.'))
        return
      }
      setBild(klein)
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    if (!bild || busy) return
    setBusy(true)
    setErr(null)
    try {
      const res = await apiFetch('/fotos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: showIdOf(project),
          dataUri: bild.dataUri,
          breite: bild.breite,
          hoehe: bild.hoehe,
          zeigtAuf: cableId
            ? { cableId }
            : deviceId
              ? { equipmentId: deviceId }
              : undefined,
          notiz: notiz.trim() || undefined,
        }),
      })
      if (!res.ok) throw new Error(`Server ${res.status}`)
      setDone(true)
      window.setTimeout(onClose, 1300)
    } catch (e) {
      setErr(
        e instanceof Error
          ? format(
              t(
                'mobile.foto.sendFailed',
                'Could not send the photo: {error}. Check the connection to the desktop.',
              ),
              { error: e.message },
            )
          : t('mobile.foto.sendFailedShort', 'Could not send the photo.'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[301] flex items-end justify-center bg-cp-bg/70 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md border border-cp-border bg-cp-surface-1 text-cp-text">
        <header className="flex items-center justify-between border-b border-cp-border px-3 py-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Icon icon={Camera} size="sm" />
            {t('mobile.foto.heading', 'Photo for the plan')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-xs text-cp-text-muted hover:bg-cp-surface-3"
          >
            <Icon icon={X} size="sm" />
          </button>
        </header>
        <div className="space-y-3 p-3 text-xs">
          {done ? (
            <div className="border border-emerald-700 bg-emerald-600/15 p-3 text-center text-cp-text">
              <span className="inline-flex items-center gap-1">
                <Icon icon={Check} size="sm" />
                {t('mobile.foto.sent', 'Photo sent — it is in the plan on the desktop')}
              </span>
            </div>
          ) : (
            <>
              <p className="text-cp-xs italic text-cp-text-muted">
                {t(
                  'mobile.foto.hint',
                  'The photo goes straight into the plan and is scaled down on this phone ' +
                    'before it is sent. Pick a device or cable and it is filed there.',
                )}
              </p>

              {/* `capture="environment"`: auf dem Telefon oeffnet das direkt
                  die Ruecksekamera, am Rechner bleibt es ein Dateidialog. */}
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.foto.pick', 'Photo')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    void waehle(e.target.files?.[0])
                    e.target.value = ''
                  }}
                  className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                />
              </label>

              {bild && (
                <div className="space-y-1">
                  <img
                    src={bild.dataUri}
                    alt=""
                    className="max-h-48 w-full border border-cp-border object-contain"
                  />
                  <div className="text-cp-xs text-cp-text-muted">
                    {format(t('mobile.foto.size', '{w} x {h} px · {kb} KB'), {
                      w: bild.breite,
                      h: bild.hoehe,
                      kb: Math.round(bild.dataUri.length / 1024),
                    })}
                  </div>
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.device.context', 'Device (context)')}
                </span>
                <select
                  value={deviceId}
                  onChange={(e) => {
                    setDeviceId(e.target.value)
                    setCableId('')
                  }}
                  className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                >
                  <option value="">{t('mobile.choose', '— choose —')}</option>
                  {project.equipment.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.cable', 'Cable')}
                </span>
                <select
                  value={cableId}
                  onChange={(e) => setCableId(e.target.value)}
                  className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                >
                  <option value="">{t('mobile.choose', '— choose —')}</option>
                  {cablesForDevice.map((c) => (
                    <option key={c.id} value={c.id}>
                      {cableLabelId(c)} · {c.name || c.type}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('mobile.foto.note', 'Note (optional)')}
                </span>
                <textarea
                  value={notiz}
                  onChange={(e) => setNotiz(e.target.value)}
                  rows={2}
                  placeholder={t('mobile.foto.notePlaceholder', 'e.g. patch field after rigging')}
                  className="w-full border border-cp-border bg-cp-bg px-2 py-2 text-cp-text"
                />
              </label>

              {err && (
                <div className="border border-cp-warn bg-cp-warn/10 px-2 py-1 text-cp-xs text-cp-text">
                  {err}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs text-cp-text-secondary hover:bg-cp-surface-3"
                >
                  {t('mobile.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={!bild || busy}
                  className="inline-flex items-center gap-1 bg-cp-accent px-3 py-1.5 text-xs font-medium text-cp-accent-text hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {!busy && <Icon icon={Send} size="xs" />}
                  {busy ? t('mobile.sending', 'Sending…') : t('mobile.foto.send', 'Send photo')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
