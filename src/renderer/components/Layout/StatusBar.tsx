import { useVisiblePolling } from '../../hooks/useVisiblePolling'
import { useMemo, useState } from 'react'
import { Check, AlertCircle, AlertTriangle, Bot, CheckCircle2 } from 'lucide-react'
import { APP_VERSION } from '../../lib/appInfo'
import { useUiStore } from '../../store/uiStore'
import { useModule } from '../../store/settingsStore'
import { useCollabStore } from '../../store/collabStore'
import { useProjectStore } from '../../store/projectStore'
import { useTranslation, format } from '../../lib/i18n'
import { runDrawingChecks } from '../../lib/drawingChecks'
import { ablaufPruefung, ablaufWarnungen } from '../../lib/ablaufPruefung'
import { autosaveFehlschlag } from '../../store/projectAutosave'
import { cablePlannerApi, hasDesktopBridge } from '../../lib/bridge'
import { fotoMasse } from '../../lib/fotoMasse'
import { buildAddressPlan } from '../../lib/addressPlan'
import { segmentFindings } from '../../lib/networkSegments'
import { actionCounts, actionItems } from '../../lib/actionItems'
import { Icon } from '../shared/Icon'
import { useAusgaben, useBestand } from '../../lager'

interface StatusBarProps {
  projectName: string
  zoom: number
  hasToken: boolean
  equipmentCount: number
  cableCount: number
  locationCount: number
  packedCount?: number
  rentmanProjectName?: string
}

/** H2R-style coarse complexity badge so users get a feel for project
 *  size at a glance. Thresholds are heuristic; the badge is purely
 *  informational. */
const complexityFor = (
  devices: number,
  cables: number,
  t: (key: string, fallback?: string) => string,
): { label: string; tone: string } => {
  const score = devices + cables
  if (score >= 200) return { label: t('statusbar.complexity.xl', 'XL'), tone: 'bg-cp-surface-4 text-cp-text-bright' }
  if (score >= 80) return { label: t('statusbar.complexity.large', 'Large'), tone: 'bg-cp-surface-4 text-cp-text-bright' }
  if (score >= 30) return { label: t('statusbar.complexity.medium', 'Medium'), tone: 'bg-cp-surface-4 text-cp-text-bright' }
  if (score >= 8) return { label: t('statusbar.complexity.small', 'Small'), tone: 'bg-cp-surface-4 text-cp-text-bright' }
  return { label: t('statusbar.complexity.new', 'New'), tone: 'bg-cp-surface-4 text-cp-text-bright' }
}

/** #471 — Macht eine laufende Live-Session im Haupt-UI sichtbar. Klick öffnet
 *  die Einstellungen direkt auf dem Netzwerk-Sync-Tab. */
const CollabStatusBadge = () => {
  const t = useTranslation()
  const status = useCollabStore((s) => s.status)
  const peers = useCollabStore((s) => s.peers)
  if (status !== 'on' && status !== 'connecting') return null
  return (
    <button
      type="button"
      onClick={() => useUiStore.getState().openSettings('sync')}
      title={t('statusbar.collab.title', 'Live collaboration active — click for participants & invite')}
      className="cp-chip-ok flex items-center gap-1 whitespace-nowrap rounded-cp-full px-2 py-0.5 text-cp-xs font-medium"
    >
      <span className="inline-block h-2 w-2 bg-cp-signal" />
      {t('statusbar.collab.live', 'Live')} · {Math.max(peers.length, 1)}
    </button>
  )
}

/**
 * #872 — das Abzeichen fuer den MCP-Server.
 *
 * Es steht NUR da, wenn der Server laeuft — und es sagt, ob gerade jemand
 * fragt. Das ist die Anforderung aus #872 („Anzeige in der Kopfzeile, wenn
 * ein Client verbunden ist"), und sie hat einen Grund: ein Weg, auf dem ein
 * anderes Programm den Plan liest, soll nicht unsichtbar offenstehen.
 *
 * Gefragt wird alle fuenf Sekunden. Ein Ereignis waere sparsamer und
 * unehrlicher: „verbunden" heisst hier „hat vor weniger als zwei Minuten
 * gefragt", und das veraltet von selbst.
 */
const McpBadge = () => {
  const t = useTranslation()
  const [status, setStatus] = useState<{ running: boolean; verbunden: boolean; schreiben: boolean }>({
    running: false,
    verbunden: false,
    schreiben: false,
  })
  // Nur bei sichtbarem Fenster. Laeuft der Dienst nicht, reicht ein Blick
  // alle 30 s (gestartet wird er in den Einstellungen, und die fragen
  // selbst). `setStatus` nur bei echter Aenderung.
  useVisiblePolling(
    async () => {
      const s = await cablePlannerApi.mcp.status()
      setStatus((alt) =>
        alt.running === s.running && alt.verbunden === s.verbunden && alt.schreiben === s.schreibenErlaubt
          ? alt
          : { running: s.running, verbunden: s.verbunden, schreiben: s.schreibenErlaubt },
      )
    },
    status.running ? 5000 : 30_000,
    { enabled: hasDesktopBridge },
  )
  if (!status.running) return null
  return (
    <button
      type="button"
      onClick={() => useUiStore.getState().openSettings('mcp')}
      title={t(
        'statusbar.mcp.title',
        'The local MCP server is running - Claude can READ this plan. Click for the switch and the token.',
      )}
      className={`flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 text-cp-xs font-medium ${
        status.verbunden
          ? 'bg-cp-accent text-cp-accent-text'
          : 'bg-cp-surface-3 text-cp-text-secondary hover:bg-cp-surface-4'
      }`}
    >
      <Icon icon={Bot} size="xs" />
      {status.verbunden ? t('statusbar.mcp.asking', 'MCP · asking') : t('statusbar.mcp.on', 'MCP')}
      {/* #1068 — der Schreibmodus steht auch hier, nicht nur im Reiter. */}
      <span className="opacity-70">
        {status.schreiben ? t('statusbar.mcp.write', '· can edit') : t('statusbar.mcp.read', '· read only')}
      </span>
    </button>
  )
}

/**
 * BEDARF 108 — das Abzeichen, das den taeglichen Rundgang ersetzt.
 *
 * Der Bedarf sagt es in einem Satz: „users ask to be TOLD something rather
 * than to go and check". Deshalb steht die Zahl in der Statuszeile und nicht
 * hinter zwei Klicks — und deshalb steht sie NUR DA, WENN ES ETWAS ZU SAGEN
 * GIBT. Ein Abzeichen, das jeden Tag „0" zeigt, ist der Anfang davon, dass
 * niemand mehr hinsieht.
 *
 * Gezaehlt wird, was heute oder frueher faellig ist. Das Anstehende und das
 * Undatierte stehen auf der Seite selbst: sie brauchen keinen Alarm, sie
 * brauchen einen Blick.
 */
const AufgabenBadge = () => {
  const t = useTranslation()
  const project = useProjectStore((s) => s.project)
  const inventory = useBestand()
  const checkouts = useAusgaben()
  const dringend = useMemo(() => {
    const z = actionCounts(
      actionItems({ today: new Date().toISOString().slice(0, 10), project, inventory, checkouts }),
    )
    return z.overdue + z.today
  }, [project, inventory, checkouts])
  if (dringend === 0) return null
  return (
    <button
      type="button"
      onClick={() => useUiStore.getState().openAnalysis('todo')}
      className="inline-flex shrink-0 items-center gap-1 bg-red-700 px-1.5 py-0.5 text-cp-xs font-bold text-red-50 hover:bg-red-600"
      title={t(
        'statusbar.todo.title',
        'Overdue or due today: returns, check-outs, hours, receipts, costs. Click opens the analyses on "What is due".',
      )}
    >
      <Icon icon={AlertCircle} size="xs" />
      {format(t('statusbar.todo.counts', 'Due {count}'), { count: dringend })}
    </button>
  )
}

/** #1186 — Zaehlzeile: die Dokumente am Projekt, Klick oeffnet die Ablage. */
const DokumenteZahl = () => {
  const t = useTranslation()
  const n = useProjectStore((s) => s.project.anhaenge?.length ?? 0)
  return (
    <button
      type="button"
      onClick={() => useUiStore.getState().setDokumenteOpen(true)}
      title={t('statusbar.documents.title', 'Open the documents of the project')}
      className="hidden whitespace-nowrap hover:text-[var(--cp-text)] lg:inline"
    >
      {format(t('statusbar.documents', '{count} documents'), { count: n })}
    </button>
  )
}

export const StatusBar = ({
  projectName,
  zoom,
  hasToken,
  equipmentCount,
  cableCount,
  locationCount,
  packedCount,
  rentmanProjectName,
}: StatusBarProps) => {
  const t = useTranslation()
  const complexity = complexityFor(equipmentCount, cableCount, t)
  // #411 — Live-Plan-Check-Badge. Findings direkt aus dem Store (Equipment +
  // Cables); ein Klick oeffnet/schliesst die Plan-Check-Palette.
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const drumKit = useProjectStore((s) => s.project.drumKit)
  const sourceIdentities = useProjectStore((s) => s.project.sourceIdentities)
  const anschlussListe = useProjectStore((s) => s.project.anschlussListe)
  const farbnormen = useProjectStore((s) => s.project.farbnormen)
  // #885 — die Polaritaets-Methoden. Ohne gewaehlte urteilt die Pruefung
  // nicht, sie sagt nur, dass die Polaritaet ungeprueft ist.
  const polaritaetsnormen = useProjectStore((s) => s.project.polaritaetsnormen)
  const polaritaetsnormId = useProjectStore((s) => s.project.polaritaetsnormId)
  // #881 — die LED-Waende. Ihre Last haengt am Anschlusspunkt des Hauses.
  const ledWalls = useProjectStore((s) => s.project.ledWalls)
  const ledPanelTypes = useProjectStore((s) => s.project.ledPanelTypes)
  const defaultVideoFormat = useProjectStore((s) => s.project.metadata.defaultVideoFormat)
  // Die Auskunft des Gebaeudes speist die Haus-Checks (facility Issue #2).
  // Fehlt sie, schweigen sie vollstaendig.
  const hausAuskunft = useProjectStore((s) => s.project.hausAuskunft)
  const pathwayDuctMm = useProjectStore((s) => s.project.pathwayDuctMm)
  const networkSegments = useProjectStore((s) => s.project.networkSegments)
  const togglePlanCheck = useUiStore((s) => s.togglePlanCheck)
  // Beim Rendern gefragt und nicht abonniert: die Fussleiste rendert ohnehin
  // bei jeder Projektaenderung, und der Autosave laeuft aus jedem Slice — ein
  // Store, der beim Schreiben einen anderen Store schreibt, waere eine
  // Schleife, auf die niemand gefasst ist.
  const autosaveWeg = autosaveFehlschlag()
  // #884 — wie schwer die Fotos den Plan machen. Nicht die Grenze des
  // Browsers (in der Sicherungskopie stehen die Bilder gar nicht), sondern
  // die der DATEI: ab etwa 40 MB wird eine `.cableplan` unhandlich zum
  // Verschicken, und das erfaehrt man sonst am Mailserver.
  const fotos = useProjectStore((s) => s.project.fotos)
  const fotoLast = useMemo(() => fotoMasse(fotos), [fotos])
  // Memoisiert, weil die StatusBar bei jeder Viewport-Aenderung rendert, die
  // Check-Engine aber ueber den ganzen Plan laeuft (seit ADR-001 auch ueber
  // den Kabelgraph). Abhaengigkeiten sind Store-Referenzen, wechseln also nur
  // bei echter Projekt-Aenderung.
  const { errorCount, warningCount, findings } = useMemo(
    () => runDrawingChecks({ equipment, cables, drumKit, sourceIdentities, anschlussListe, farbnormen, polaritaetsnormen, polaritaetsnormId, ledWalls, ledPanelTypes, defaultVideoFormat, hausAuskunft, pathwayDuctMm }),
    [equipment, cables, drumKit, sourceIdentities, anschlussListe, farbnormen, polaritaetsnormen, polaritaetsnormId, ledWalls, ledPanelTypes, defaultVideoFormat, hausAuskunft, pathwayDuctMm],
  )
  // #1182 — der Ablauf: dieselben Befunde, auf die verknuepften Geraete und
  // Wege je Abschnitt bezogen. Kein zweiter Plan-Check.
  const rundown = useProjectStore((s) => s.project.rundown)
  const ablauf = useMemo(
    () => ablaufPruefung({ rundown, equipment, cables, befunde: findings }),
    [rundown, equipment, cables, findings],
  )
  const ablaufZahl = ablaufWarnungen(ablauf)
  // ── DIE NETZ-BEFUNDE, NEBEN DEN PLAN-CHECK (2026-09-07) ────────────────
  //
  // Der Plan-Check steht seit #411 hier; die Befunde der ANALYSEN standen
  // nirgends. Wer nicht von selbst den Netzwerk-Reiter aufmachte, erfuhr nie,
  // dass zwei Geraete dieselbe IP tragen.
  //
  // ICH HATTE DAS ALS ZU TEUER ZURUECKGESTELLT — nachgemessen stimmt das
  // nicht. Auf einem Plan mit 800 Geraeten und 799 Kabeln:
  //
  //     runDrawingChecks   12,68 ms   (steht laengst hier)
  //     buildAddressPlan    8,02 ms
  //     segmentFindings     0,35 ms
  //
  // Das Dazugekommene kostet weniger als das, was ohnehin schon laeuft. Und
  // es laeuft NICHT bei jeder Viewport-Aenderung: `useMemo` haengt an
  // Store-Referenzen, die nur bei echter Projekt-Aenderung wechseln.
  //
  // ZWEI ABZEICHEN UND NICHT EINES. Ein Abzeichen, dessen Klick woanders
  // landet als das, was es gezaehlt hat, ist dieselbe Sorte Luege wie eine
  // Zahl ohne Deckung: der Plan-Check-Knopf oeffnet die Plan-Check-Palette,
  // der Netz-Knopf die Analysen auf dem Netzwerk-Reiter.
  const netzBefunde = useMemo(() => {
    const plan = buildAddressPlan(equipment)
    const adressen = plan.withIssues.length
    const segmente = segmentFindings(equipment, networkSegments ?? []).length
    return adressen + segmente
  }, [equipment, networkSegments])

  const checkTone =
    errorCount > 0
      ? 'cp-chip-danger'
      : warningCount > 0
        ? 'cp-chip-warn'
        : 'cp-chip-ok'
  const checkIcon = errorCount > 0 ? AlertCircle : warningCount > 0 ? AlertTriangle : CheckCircle2
  return (
    <footer className="cp-statusbar justify-between gap-3 text-cp-xs">
      <div className="flex min-w-0 items-center gap-3 overflow-hidden">
        <span className="truncate font-medium text-[var(--cp-text)]">{projectName}</span>
        <span className="text-[var(--cp-text-faint)]" aria-hidden="true">|</span>
        <span className="whitespace-nowrap">{format(t('statusbar.equipment', '{count} devices'), { count: equipmentCount })}</span>
        <span className="whitespace-nowrap">{format(t('statusbar.cables', '{count} cables'), { count: cableCount })}</span>
        <span className="hidden whitespace-nowrap lg:inline">{format(t('statusbar.locations', '{count} frames'), { count: locationCount })}</span>
        <DokumenteZahl />
        {packedCount !== undefined && equipmentCount > 0 && (
          <span
            className={`hidden shrink-0 items-center gap-1 whitespace-nowrap xl:inline-flex ${
              packedCount === equipmentCount
                ? 'text-emerald-300'
                : packedCount > 0
                  ? 'text-amber-300'
                  : 'text-cp-text-faint'
            }`}
            title={t('statusbar.packedTitle', 'Devices marked as "packed" in their properties')}
          >
            <Icon icon={Check} size="xs" />
            {format(t('statusbar.packed', '{packed}/{total} packed'), {
              packed: packedCount,
              total: equipmentCount,
            })}
          </span>
        )}
        <span
          className={`shrink-0 rounded-cp-full px-2 py-0.5 text-cp-xs font-semibold ${complexity.tone}`}
          title={t(
            'statusbar.complexity.title',
            'Complexity: heuristic from (devices + cables) count. Helps gauge readability + performance.',
          )}
        >
          {complexity.label}
        </span>
        <button
          type="button"
          onClick={() => togglePlanCheck()}
          className={`inline-flex items-center gap-1 rounded-cp-full px-2 py-0.5 text-cp-xs font-semibold ${checkTone}`}
          title={t('statusbar.planCheck.title', 'Open plan check: live validation (errors/warnings)')}
        >
          <Icon icon={checkIcon} size="xs" />
          {errorCount > 0 || warningCount > 0
            ? format(t('statusbar.planCheck.counts', '{errors}'), { errors: errorCount + warningCount })
            : t('statusbar.planCheck.ok', 'OK')}
        </button>
        {ablaufZahl > 0 && (
          <button
            type="button"
            onClick={() => useUiStore.getState().openRundownAt(ablauf.find((p) => p.befunde.length > 0)?.segment.id ?? null)}
            className="inline-flex shrink-0 items-center gap-1 bg-amber-600 px-1.5 py-0.5 text-cp-xs font-bold text-amber-50"
            title={t('statusbar.runOfShow.title', 'Segments of the rundown whose devices or paths are not in order. Click jumps to the first one.')}
          >
            <Icon icon={AlertTriangle} size="xs" />
            {format(t('statusbar.runOfShow.label', 'Rundown {n}'), { n: ablaufZahl })}
          </button>
        )}
        {netzBefunde > 0 && (
          <button
            type="button"
            onClick={() => useUiStore.getState().openAnalysis('network')}
            className="inline-flex shrink-0 items-center gap-1 bg-amber-600 px-1.5 py-0.5 text-cp-xs font-bold text-amber-50"
            title={t(
              'statusbar.network.title',
              'Network findings: missing or duplicate addresses, masks, segments. Click opens the analyses on the network tab.',
            )}
          >
            <Icon icon={AlertTriangle} size="xs" />
            {format(t('statusbar.network.counts', 'Network {count}'), { count: netzBefunde })}
          </button>
        )}
        {/* Die Sicherungskopie im Browser. Sie schwieg bis 2026-09-18, wenn
            sie nicht mehr geschrieben werden konnte — `localStorage` fasst
            5–10 MB, und der `catch` war leer. Wer weiterplant und dann den
            Rechner verliert, hat den Stand von damals, und niemand hat ihm
            gesagt, ab wann. */}
        {autosaveWeg && (
          <span
            className="inline-flex shrink-0 items-center gap-1 bg-amber-600 px-1.5 py-0.5 text-cp-xs font-bold text-amber-50"
            title={format(
              t(
                'statusbar.autosave.title',
                'The browser refused the recovery copy — the project is {mb} MB and the browser store holds about 5. Save to a file; the plan itself is not affected.',
              ),
              { mb: (autosaveWeg.bytes / 1_000_000).toFixed(1) },
            )}
          >
            <Icon icon={AlertTriangle} size="xs" />
            {t('statusbar.autosave.label', 'No recovery copy')}
          </span>
        )}
        {fotoLast.ueberBudget && (
          <span
            className="inline-flex shrink-0 items-center gap-1 bg-amber-600 px-1.5 py-0.5 text-cp-xs font-bold text-amber-50"
            title={format(
              t(
                'statusbar.fotos.title',
                '{n} photos carry {mb} MB in this plan. The file still opens, but it gets hard to send by mail.',
              ),
              { n: fotoLast.anzahl, mb: (fotoLast.bytes / 1_000_000).toFixed(0) },
            )}
          >
            <Icon icon={AlertTriangle} size="xs" />
            {format(t('statusbar.fotos.label', 'Photos {mb} MB'), {
              mb: (fotoLast.bytes / 1_000_000).toFixed(0),
            })}
          </span>
        )}
        <AufgabenBadge />
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {/* v7.9.4 — Rentman-Badge nur sichtbar wenn die Integration
            in den Einstellungen aktiviert ist. */}
        <CollabStatusBadge />
        <McpBadge />
        {useModule('rentman') && (
          <span className={`hidden whitespace-nowrap lg:inline ${rentmanProjectName ? 'text-orange-300' : hasToken ? 'text-[var(--cp-text-muted)]' : 'text-[var(--cp-text-faint)]'}`}>
            {t('statusbar.rentman.label', 'Rentman:')}{' '}
            {rentmanProjectName ??
              (hasToken
                ? t('statusbar.rentman.tokenReady', 'Token ready')
                : t('statusbar.rentman.standalone', 'Standalone'))}
          </span>
        )}
        <span>
          {t('statusbar.zoom', 'Zoom:')} {(zoom * 100).toFixed(0)}%
        </span>
        <button
          type="button"
          onClick={() => useUiStore.getState().openAboutDialog()}
          className="bg-[var(--cp-surface-2)] px-1.5 py-0.5 font-mono text-cp-xs text-[var(--cp-text-muted)] hover:bg-[var(--cp-border)] hover:text-[var(--cp-text)]"
          title={t('statusbar.aboutTitle', 'About LZ Cable Planner')}
        >
          v{APP_VERSION}
        </button>
      </div>
    </footer>
  )
}
