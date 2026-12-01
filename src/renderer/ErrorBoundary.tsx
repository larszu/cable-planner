import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ClipboardCopy, RotateCcw, Trash2, CircleCheck } from 'lucide-react'
import { cablePlannerApi } from './lib/bridge'
import { confirmDialog } from './lib/confirmDialog'
import { translate, format } from './lib/i18n'
import { Icon } from './components/shared/Icon'
import { Button } from './components/shared/Button'
import { useUiStore } from './store/uiStore'

interface State {
  error: Error | null
  errorInfo: ErrorInfo | null
  autoRecovered: boolean
  /** Did the auto-recovery actually save the project? Shown to the user
   *  so they know their work is safe. */
  projectBackedUp: boolean
  /** Ort von renderer-error.log vom Main-Prozess; `undefined` solange er
   *  noch nicht da ist, `null` im Browser (keine Datei). */
  logPath?: string | null
}

interface Props {
  children: ReactNode
}

/** Boot-loop tracker — persists across the auto-reload. */
import { STORAGE_KEYS } from './lib/storageKeys'

const BOOT_ERROR_KEY = STORAGE_KEYS.bootErrorTs
const RECOVERY_WINDOW_MS = 10_000

/** v7.8.3 — keys whose values are USER DATA and must NEVER be wiped
 *  automatically. Wiping these previously caused the user to lose their
 *  in-progress canvas without any chance to save. The auto-recovery now
 *  only resets UI state (panel positions, theme, hotkeys) — anything
 *  carrying actual content is preserved. */
const PROTECTED_KEY_PATTERNS: RegExp[] = [
  /^cable-planner:projectAutosave$/,
  /^cable-planner:customLibrary$/,
  /^cable-planner:knownCategories$/,
  /^cable-planner:groupPresets$/,
  /^cable-planner:rack-builder:draft/,
  /^cable-planner:cachedRentmanTemplates$/,
  /^cable-planner-mobile:/,
  /^cable-planner:projectBackup:/,
]

const isProtectedKey = (k: string): boolean =>
  PROTECTED_KEY_PATTERNS.some((re) => re.test(k))

/** Snapshot every cable-planner key (with size) for the crash log so we
 *  can see what state the renderer was in when it died. Truncates values
 *  larger than 200 chars to keep the log readable. */
const snapshotLocalStorage = (): string => {
  const lines: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith('cable-planner')) continue
      const v = localStorage.getItem(k) ?? ''
      const size = v.length
      const preview =
        v.length > 200 ? `${v.slice(0, 200)}… (${size} bytes total)` : v
      lines.push(`  ${k} (${size}b): ${preview}`)
    }
  } catch (e) {
    lines.push(`  [snapshot failed: ${e instanceof Error ? e.message : String(e)}]`)
  }
  return lines.length > 0 ? lines.join('\n') : '  (no cable-planner keys)'
}

/** Copy projectAutosave to a timestamped backup slot before any wipe so
 *  the user can recover their work even if the auto-recovery decides
 *  the autosave itself was the trigger. Returns true if a backup was
 *  written. Backups never expire automatically — better to leak a few
 *  KB of localStorage than to lose hours of work. */
const backupProjectAutosave = (): boolean => {
  try {
    const auto = localStorage.getItem('cable-planner:projectAutosave')
    if (!auto) return false
    const ts = new Date().toISOString().replace(/[:.]/g, '-')
    localStorage.setItem(`cable-planner:projectBackup:${ts}`, auto)
    return true
  } catch {
    return false
  }
}

/** Wipe ONLY non-protected entries. */
const wipeNonProtectedState = () => {
  try {
    const drop: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('cable-planner') && !isProtectedKey(k)) drop.push(k)
    }
    for (const k of drop) localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

/** Total nuclear wipe — only used by the manual button on the error
 *  screen, after explicit user confirmation. Backs up the project
 *  first so even the manual reset preserves their data. */
const wipeEverything = () => {
  backupProjectAutosave()
  try {
    const drop: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      // Keep backup keys so user can restore later via the picker.
      if (k && k.startsWith('cable-planner') && !/^cable-planner:projectBackup:/.test(k)) {
        drop.push(k)
      }
    }
    for (const k of drop) localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

/** Render-loop errors (React #185 / #310 / "Maximum update depth")
 *  cause a deep stack of re-renders that crashes before the
 *  componentDidCatch handler can mark a second-crash timestamp. */
const isRenderLoopError = (error: Error): boolean => {
  const msg = `${error.name ?? ''} ${error.message ?? ''}`
  return (
    /Minified React error #1?(85|85;|85 )/.test(msg) ||
    /Minified React error #310/.test(msg) ||
    /Maximum update depth exceeded/i.test(msg)
  )
}

/**
 * Catches any uncaught render-time errors so the user sees a readable
 * message instead of a black screen, and reports details to the main
 * process for `renderer-error.log`.
 *
 * v7.8.3 changes vs v7.8.1:
 *   - Auto-recovery NEVER touches user data. Only UI state (panel
 *     positions, theme, hotkeys, etc.) is reset. The autosaved
 *     project, custom library, group presets, rack drafts, mobile
 *     check-list progress and Rentman cache are preserved.
 *   - The autosaved project is also COPIED to a timestamped backup
 *     slot (`cable-planner:projectBackup:<ISO>`) before any wipe so
 *     the user can roll back even if a follow-up bug corrupts it.
 *   - Detailed crash diagnostics are written to renderer-error.log:
 *     full stack + componentStack + appVersion + userAgent + a
 *     snapshot of every cable-planner localStorage key with size +
 *     truncated value preview. Makes it possible to chase the React
 *     #185 root cause from a single user report.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    error: null,
    errorInfo: null,
    autoRecovered: false,
    projectBackedUp: false,
  }

  static getDerivedStateFromError(error: Error): State {
    return { error, errorInfo: null, autoRecovered: false, projectBackedUp: false, logPath: undefined }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Build a rich diagnostic blob first — same content goes to the
    // main-process log and to React state so the error screen can
    // surface it for the user to copy-paste back to us.
    const diagnostic = this.buildDiagnostic(error, info)

    // Always log to renderer-error.log via the bridge. Wrapped in a
    // try because the bridge IPC might fail when the renderer is
    // mid-crash.
    try {
      cablePlannerApi.logs.rendererError({
        message: error.message,
        stack: diagnostic,
        source: 'ErrorBoundary',
      })
    } catch {
      /* ignore */
    }

    // Console too — DevTools users see the full picture even if the
    // bridge call dropped.
    try {
      console.error('[Cable Planner ErrorBoundary]', error, info, '\nDIAGNOSTIC:\n', diagnostic)
    } catch {
      /* ignore */
    }

    this.setState({ errorInfo: info })

    // Render-loop short-circuit: backup, wipe NON-PROTECTED state,
    // reload. User data (project autosave, library, etc.) survives.
    if (isRenderLoopError(error)) {
      const projectBackedUp = backupProjectAutosave()
      try {
        wipeNonProtectedState()
        localStorage.removeItem(BOOT_ERROR_KEY)
      } catch {
        /* ignore */
      }
      this.setState({ autoRecovered: true, projectBackedUp })
      // Longer delay so the user can READ the recovery banner before
      // the page reloads.
      window.setTimeout(() => location.reload(), 2500)
      return
    }

    // Generic two-strike boot-loop fallback (other render errors).
    try {
      const now = Date.now()
      const previousStr = localStorage.getItem(BOOT_ERROR_KEY)
      const previous = previousStr ? parseInt(previousStr, 10) : 0
      if (previous && now - previous < RECOVERY_WINDOW_MS) {
        const projectBackedUp = backupProjectAutosave()
        wipeNonProtectedState()
        localStorage.removeItem(BOOT_ERROR_KEY)
        this.setState({ autoRecovered: true, projectBackedUp })
        window.setTimeout(() => location.reload(), 2500)
        return
      }
      localStorage.setItem(BOOT_ERROR_KEY, String(now))
    } catch {
      /* ignore */
    }
  }

  /** Compose the full crash diagnostic. Goes into both the renderer
   *  log and the on-screen <pre> so the user can copy-paste it back. */
  private buildDiagnostic(error: Error, info: ErrorInfo): string {
    const parts: string[] = []
    const appVersion =
      typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'unknown'
    parts.push(`App version: ${appVersion}`)
    parts.push(`Time: ${new Date().toISOString()}`)
    try {
      parts.push(`User-Agent: ${navigator.userAgent}`)
    } catch {
      /* ignore */
    }
    try {
      parts.push(`Window: ${window.innerWidth}x${window.innerHeight}`)
    } catch {
      /* ignore */
    }
    parts.push('')
    parts.push(`Error: ${error.name}: ${error.message}`)
    parts.push('')
    parts.push('Stack:')
    parts.push(error.stack ?? '(no stack)')
    parts.push('')
    parts.push('Component stack:')
    parts.push(info.componentStack ?? '(no component stack)')
    parts.push('')
    parts.push('localStorage snapshot (cable-planner keys only):')
    parts.push(snapshotLocalStorage())
    return parts.join('\n')
  }

  /** Hat der Baum unter der Grenze schon einmal vollstaendig gerendert?
   *  Davon haengt der Titel ab: „beim Start“ stimmt nur, wenn die App nie
   *  stand (#1422 — ein Rack-Dialog, der waehrend der Arbeit nicht nachladen
   *  konnte, stand als Startfehler da). Gesetzt von `<Gestartet>` hinter den
   *  Kindern: scheitert der erste Render, wird er nie gemountet. */
  private gestartet = false

  private holeLogPfad() {
    try {
      void cablePlannerApi.logs
        .path()
        .then((logPath) => this.setState({ logPath }))
        .catch(() => this.setState({ logPath: null }))
    } catch {
      this.setState({ logPath: null })
    }
  }

  // Scheitert schon der erste Render, montiert die Grenze direkt mit dem
  // Fehler — dann laeuft `componentDidMount`, nicht `componentDidUpdate`.
  componentDidMount() {
    if (this.state.error) this.holeLogPfad()
  }

  componentDidUpdate(_p: Props, prev: State) {
    if (this.state.error && !prev.error) this.holeLogPfad()
  }

  render() {
    if (this.state.error) {
      // KEIN Hook: eine Klassen-Komponente hat keinen. Die Sprache kommt
      // deshalb direkt aus dem Store — und zwar erst HIER, im Fehlerfall.
      // Wer sie im Konstruktor liest, friert sie beim Erzeugen ein und zeigt
      // nach einem Sprachwechsel die alte.
      //
      // Und mit `try`, weil dies der ABSTURZ-SCHIRM ist: wenn der Store selbst
      // das Kaputte war, darf die Uebersetzung nicht die einzige Seite
      // mitreissen, die dem Nutzer noch sagt, was los ist. Faellt sie aus,
      // steht dort die Quellsprache — unschoen, aber lesbar.
      let lang: 'de' | 'en' = 'en'
      try {
        lang = useUiStore.getState().language
      } catch {
        /* Quellsprache ist besser als ein zweiter Absturz. */
      }
      const tr = (key: string, fallback: string) => translate(lang, key, fallback)
      const err = this.state.error
      const diagnostic = this.state.errorInfo
        ? this.buildDiagnostic(err, this.state.errorInfo)
        : `${err.name}: ${err.message}\n\n${err.stack ?? ''}`
      const { logPath } = this.state
      return (
        <div className="min-h-screen overflow-auto bg-cp-bg p-4 text-cp-text sm:p-8">
          <div
            role="alert"
            className="mx-auto flex max-w-3xl flex-col rounded-cp-modal border border-cp-border bg-cp-surface-1 shadow-cp-3"
          >
            <header className="cp-panel-head">
              <h1 className="text-cp-xl font-semibold text-cp-text-bright">
                {this.gestartet
                  ? tr('errorBoundary.titleRuntime', 'LZ Cable Planner – unexpected error')
                  : tr('errorBoundary.title', 'LZ Cable Planner – error on startup')}
              </h1>
            </header>
            <div className="flex flex-col gap-3 px-5 py-cp-3 text-cp-sm">
              {this.state.autoRecovered && (
                <div className="rounded-cp-control border border-cp-ok bg-cp-surface-2 p-3">
                  <div className="mb-1 font-semibold">
                    {tr('errorBoundary.bootLoop', 'Boot loop detected — UI settings were reset automatically.')}
                  </div>
                  <div className="leading-normal">
                    <Icon icon={CircleCheck} size="sm" className="mr-1 inline text-cp-ok" />
                    <strong>{tr('errorBoundary.dataSafeHead', 'Your project data is safe')}</strong>
                    {tr('errorBoundary.dataSafeBody', ': the autosave, the local library, saved groups and rack drafts were NOT deleted.')}
                    {this.state.projectBackedUp && (
                      // EIN Schluessel fuer den ganzen Satz. Der Speicher-Schluessel
                      // steht als Platzhalter darin und nicht als eigenes <code>:
                      // ein Satz, der aus zwei Bausteinen zusammengesetzt wird,
                      // laesst sich nicht uebersetzen, ohne die Wortstellung der
                      // Quellsprache mitzuschleppen.
                      <>
                        {' '}
                        {format(
                          tr('errorBoundary.projectBackedUp', 'A safety copy of the autosave was also created ({key} in localStorage).'),
                          { key: 'cable-planner:projectBackup:<time>' },
                        )}
                      </>
                    )}
                    <br />
                    {tr('errorBoundary.reloading', 'The app reloads in 2 s — you land straight back in your project.')}
                  </div>
                </div>
              )}
              <p>
                {logPath
                  ? format(tr('errorBoundary.loggedTo', 'An unexpected error occurred. Details were written to {path}.'), {
                      path: logPath,
                    })
                  : logPath === null
                    ? tr('errorBoundary.loggedConsole', 'An unexpected error occurred. Details are in the developer console.')
                    : tr('errorBoundary.unexpectedShort', 'An unexpected error occurred.')}
              </p>
              <p className="text-cp-xs text-cp-text-muted">
                {tr('errorBoundary.pleaseCopy', 'Please copy the full text below and pass it to the developer — that helps track the bug down for good.')}
              </p>
              <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-cp-control bg-cp-surface-2 p-3 text-cp-xs">
                {diagnostic}
              </pre>
            </div>
            <footer className="flex flex-wrap justify-end gap-2 px-5 pb-4 pt-cp-3">
              <Button
                variant="ghost"
                leftIcon={Trash2}
                onClick={async () => {
                  if (
                    !(await confirmDialog(tr('errorBoundary.resetTitle', 'Reset local data?'), {
                      body: tr(
                        'errorBoundary.resetBody',
                        'A safety backup of your project will be created first (cable-planner:projectBackup:<time> in localStorage).\n\nReally reset and reload?',
                      ),
                      okLabel: tr('common.reset', 'Reset'),
                      destructive: true,
                    }))
                  ) {
                    return
                  }
                  wipeEverything()
                  location.reload()
                }}
              >
                {tr('errorBoundary.resetLocal', 'Reset local data (with backup)')}
              </Button>
              <Button
                variant="secondary"
                leftIcon={ClipboardCopy}
                onClick={() => {
                  try {
                    void navigator.clipboard.writeText(diagnostic)
                  } catch { /* ignore */ }
                }}
              >
                {tr('errorBoundary.copy', 'Copy diagnostics')}
              </Button>
              <Button variant="primary" leftIcon={RotateCcw} onClick={() => location.reload()}>
                {tr('errorBoundary.reloadOnly', 'Reload only (delete nothing)')}
              </Button>
            </footer>
          </div>
        </div>
      )
    }
    return (
      <>
        {this.props.children}
        <Gestartet onMount={() => { this.gestartet = true }} />
      </>
    )
  }
}

/** Steht hinter den Kindern der Grenze: sein `componentDidMount` laeuft nur,
 *  wenn der erste Render des ganzen Baums durchgekommen ist. */
class Gestartet extends Component<{ onMount: () => void }> {
  componentDidMount() {
    this.props.onMount()
  }
  render() {
    return null
  }
}
