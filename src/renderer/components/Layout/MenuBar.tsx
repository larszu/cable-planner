import { sollStandAnlegen } from '../Project/umbauAktion'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react'
import {
  BarChart3,
  Boxes,
  BoxSelect,
  Cable,
  Calculator,
  Check,
  Clapperboard,
  ClipboardCheck,
  Command,
  Copy,
  Drum,
  Eye,
  Cloud,
  FileDown,
  FileText,
  FolderOpen,
  GitCompare,
  HardDrive,
  Headphones,
  History,
  Image as ImageIcon,
  Import as ImportIcon,
  Info,
  Keyboard,
  MessageCircleQuestion,
  Lightbulb,
  Maximize,
  Maximize2,
  MessageSquare,
  Monitor,
  MonitorPlay,
  PackageCheck,
  Paperclip,
  Pencil,
  Plug,
  Radio,
  Redo2,
  RefreshCw,
  Ruler,
  Save,
  SaveAll,
  Scan,
  Server,
  Building2,
  Network,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tag,
  Undo2,
  Upload,
  Users,
  ZoomIn,
  ZoomOut,
  ListOrdered,
  Grid3x3,
  Table2,
  LayoutGrid,
  ChevronDown,
  ClipboardList,
  FileStack,
  GitBranch,
  Lock,
  KeyRound,
} from 'lucide-react'
import { Icon } from '../shared/Icon'
import { setThemeChoice, useThemeChoice } from '../../lib/themeChoice'
import { ThemeHeaderButton } from '../shared/ThemeSwitch'
import { useGrundrissUi } from '../../store/grundrissUiStore'
import {
  triggerCanvasDuplicate,
  triggerCanvasSelectAll,
  triggerCanvasFitView,
  triggerCanvasZoomIn,
  triggerCanvasZoomOut,
  triggerCanvasResetZoom,
} from '../../lib/canvasViewport'
import { SharedSyncPanel } from '../Sync/SharedSyncPanel'
import { useTranslation, format } from '../../lib/i18n'
import { projectHistory } from '../../store/projectHistory'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { companionMoeglich } from '../../lib/companionExport'
import { toolsInPlan } from '../../lib/deviceTools'
import { useModule } from '../../store/settingsStore'
import { exportStagePlotSvg } from '../../lib/exportStagePlot'
import { downloadBlob } from '../../lib/downloadBlob'
import { abgleichKameras, parseCameraList, pruefeCameraList, type KameraAbgleich } from '../../lib/multicamCameraImport'
import {
  cableToAvPlan,
  parseAvPlan,
  pickUnknownDomains,
  unknownDomainSlots,
  KNOWN_DOMAIN_SLOTS,
} from '../../lib/avplan'
import { unknownDomainsDialog } from '../../lib/unknownDomainsDialog'
import { projectCredentialBearers, stripCredentials } from '../../lib/credentialKeys'
import { credentialChoiceDialog, type CredentialChoice } from '../../lib/credentialChoiceDialog'
import { buildSourceMap, mergeSourceMap, parseSourceMap } from '../../lib/sourceMap'
import { summarizeForeign, hasForeign } from '../../lib/foreignView'
import type { CablePlannerProject } from '../../types/project'
import { buildExportFilename } from '../../lib/exportFilename'
import { buildNmosExport, nmosExportIsEmpty } from '../../lib/nmos'
import { NmosImportDialog } from '../Import/NmosImportDialog'
import { hasDesktopBridge, cablePlannerApi } from '../../lib/bridge'
import { infoDialog } from '../../lib/infoDialog'
import { confirmDialog } from '../../lib/confirmDialog'
import { updaterUiAction } from '../../lib/updaterStatus'
import { LzmLogo } from '../Brand/LzmLogo'
import { satzText } from '../../lib/satz'
import { acceptFuerGeraet } from '../../lib/pickFile'
import { darfNeuAnlegen, GESCHUETZTE_AUSGABE, updateDeckt, useGesperrt, useLizenzStand } from '../../lib/lizenz'
import { zeigeProHinweis } from '../../lib/proHinweis'

interface MenuBarProps {
  onNewProject: () => void
  onOpenProject: () => void
  onSaveProject: () => void
  onSaveProjectAs: () => void
  onOpenSettings: () => void
  /** v7.9.0 / Issue #110 — unified Export-Dialog opener. Replaces the
   *  former three separate menu entries (PDF / PNG / JPEG) with a
   *  single "Exportieren…" item that opens a dialog where the user
   *  picks the format. */
  onOpenExportDialog?: () => void
  /** Legacy direct triggers — kept for backwards compatibility with
   *  callers that still want individual menu items. When
   *  onOpenExportDialog is provided we hide these. */
  onExportPdf: () => void
  onExportPng?: () => void
  onExportJpeg?: () => void
  /** Open the GraphML / yEd import dialog. */
  onOpenGraphmlImport?: () => void
  onEditProjectMeta?: () => void
  onOpenCableBom?: () => void
  /** Roadmap-Initiative 5 — zweiten Plan-Stand gegen den offenen halten. */
  onOpenPlanCompare?: () => void
  /** Roadmap-Initiative 5 — welche ausgegebenen Blaetter gelten noch? */
  onOpenDocumentLog?: () => void
  /** v7.9.3 — Plan als .cpviewer-Datei exportieren (read-only für Reviewer). */
  onExportViewer?: () => void
  /** v7.9.3 — Annotations aus einer .cpviewer-Datei zurück importieren. */
  onImportAnnotations?: () => void
  /** Attach the current plan as a PDF to the linked Rentman project. */
  onAttachPdfToRentman?: () => void
  /** Open the Rentman cable export dialog. */
  onOpenRentmanCableExport?: () => void
  /** Whether a Rentman project is currently linked (controls Rentman menu items). */
  hasRentmanLink?: boolean
  /** Open the onboarding tour (also reachable from a help icon). */
  onOpenTour?: () => void
  projectName?: string
}

/**
 * Top application menu bar.
 *
 * Replaces the previous flat row of mini-buttons (Neu / Öffnen / Speichern /
 * Speichern unter / Projektdaten / PDF / Kabel-BOM / …) with two compact
 * dropdown menus ("Datei ▾", "Export ▾") plus inline project name + format
 * + a settings icon. This matches how desktop apps usually expose these
 * actions and gives plenty of room for new entries without crowding the bar.
 */
export const MenuBar = ({
  onNewProject,
  onOpenProject,
  onSaveProject,
  onSaveProjectAs,
  onOpenSettings,
  onOpenExportDialog,
  onExportViewer,
  onImportAnnotations,
  onExportPdf,
  onExportPng,
  onExportJpeg,
  onOpenGraphmlImport,
  onEditProjectMeta,
  onOpenCableBom,
  onOpenPlanCompare,
  onOpenDocumentLog,
  onAttachPdfToRentman,
  onOpenRentmanCableExport,
  hasRentmanLink = false,
  onOpenTour,
  projectName,
}: MenuBarProps) => {
  const t = useTranslation()

  // MultiCam-Planner-Kameras (.cameras.json) als Equipment-Nodes importieren.
  // #909 — ein Abgleich, kein Anhaengen: der zweite Import aktualisiert.
  const cameraImportRef = useRef<HTMLInputElement | null>(null)
  const [nmosImportOpen, setNmosImportOpen] = useState(false)

  // #1240 Stufe 6 — der Plan als NMOS-Paket: IS-04-Inventar, IS-05-Soll-
  // Verbindungen und Salvos, IS-08-Kanalzuordnung, MS-05-02-Blockbaeume.
  const handleExportNmos = async () => {
    const project = useProjectStore.getState().project
    const out = buildNmosExport(project, new Date())
    if (nmosExportIsEmpty(out)) {
      await infoDialog(
        t('app.menu.file.exportNmosEmpty', 'Nothing to export: the plan has no ST 2110 ports, no audio routing and no switcher or router.'),
      )
      return
    }
    downloadBlob(buildExportFilename(project.metadata?.name || 'project', 'nmos.json'), JSON.stringify(out, null, 2), 'application/json')
    if (out.is05.open.length > 0) {
      await infoDialog(t('app.menu.file.exportNmosOpenTitle', 'NMOS file written — some receivers stay open'), {
        body: format(
          t(
            'app.menu.file.exportNmosOpenBody',
            'No sender could be traced for these receivers (no crosspoint planned, a network switch in between, or a source outside the output’s candidate list): {names}',
          ),
          { names: out.is05.open.map((o) => o.label).join(', ') },
        ),
      })
    }
  }
  const kameraBericht = (ergebnis: KameraAbgleich): string[] => {
    const lines = [
      format(
        t('app.menu.file.importCamerasSummary', 'MultiCam cameras: {neu} new, {aktualisiert} updated, {unveraendert} unchanged.'),
        {
          neu: ergebnis.neu.length,
          aktualisiert: ergebnis.aktualisiert.length - ergebnis.verwaist.length,
          unveraendert: ergebnis.unveraendert,
        },
      ),
    ]
    const project = useProjectStore.getState().project
    const namen = (ids: string[]) =>
      ids.map((id) => project.equipment.find((e) => e.id === id)?.name ?? id).join(', ')
    if (ergebnis.verwaist.length > 0) {
      lines.push(
        format(
          t(
            'app.menu.file.importCamerasRemoved',
            'No longer in the MultiCam plan — marked, not deleted, because cables may hang on them: {names}',
          ),
          { names: namen(ergebnis.verwaist) },
        ),
      )
    }
    if (ergebnis.modellGeaendert.length > 0) {
      lines.push(
        format(
          t(
            'app.menu.file.importCamerasModelChanged',
            'Model changed in MultiCam — ports and cables kept; swap the body via "Choose another device…" in its properties: {names}',
          ),
          { names: ergebnis.modellGeaendert.join(', ') },
        ),
      )
    }
    return lines
  }
  const handleImportCameras = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      try {
        const store = useProjectStore.getState()
        const ergebnis = abgleichKameras(store.project.equipment, parseCameraList(await file.text()))
        const lines = kameraBericht(ergebnis)
        store.syncImportedEquipment(ergebnis.neu, ergebnis.aktualisiert)
        await infoDialog(lines[0], lines.length > 1 ? { body: lines.slice(1).join('\n') } : {})
      } catch {
        await infoDialog(
          t('app.menu.file.importCamerasError', 'Camera import failed — not a valid MultiCam camera list.'),
          { tone: 'error' },
        )
      }
    }
    if (cameraImportRef.current) cameraImportRef.current.value = ''
  }

  // ── Gesamtprojekt (.avplan): verlustfrei. Cable bearbeitet den cabling-Slot
  // nativ und bewahrt geteilten Raum + Kamera-/Licht-Domaenen 1:1 (in der
  // .avplan UND im eigenen Projektfile via project.avForeign).
  const avplanImportRef = useRef<HTMLInputElement | null>(null)

  // #1171 — EINE Frage fuer jeden Ausgang, der ein ganzes Projekt aus der
  // Hand gibt: dieselbe Zaehlung (Geraete + Intercom-Anlage), derselbe
  // Dialog mit dem Kaestchen, dieselbe Streich-Regel. Ist nichts dabei,
  // wird nicht gefragt und nichts gestrichen.
  const zugangsdatenFrage = async (
    project: CablePlannerProject,
    destination: string,
  ): Promise<CredentialChoice | null> => {
    const n = projectCredentialBearers(project)
    return n > 0 ? credentialChoiceDialog(n, destination) : 'strip'
  }

  // #1171 — „Plan mit und ohne Passwoerter exportieren". Speichern und
  // Speichern unter bleiben beim Eigentuemer und behalten alles; diese Kopie
  // ist zum Weitergeben, aendert den Pfad der offenen Datei nicht und fragt,
  // ob die Zugangsdaten mitgehen.
  const handleExportPlanCopy = async () => {
    const project = useProjectStore.getState().project
    const choice = await zugangsdatenFrage(
      project,
      t('cred.dest.planCopy', 'The copy is meant to be passed on — by USB stick, email or file sharing.'),
    )
    if (choice === null) return
    const payload = choice === 'strip' ? stripCredentials(project) : project
    downloadBlob(buildExportFilename(project.metadata?.name || 'project', 'cableplan'), JSON.stringify(payload, null, 2), 'application/json')
  }

  const handleExportAvplan = async () => {
    const project = useProjectStore.getState().project

    // Design-Frage 5 — die `.avplan` geht absichtlich an ein anderes Gewerk.
    // Ein Lichtplaner braucht das Passwort des Core-Switches nicht; ein
    // Cable-Planner, der seine eigene Datei zurueckliest, will es behalten.
    // Deshalb wird gefragt statt pauschal entschieden — und nur dann, wenn
    // ueberhaupt etwas dabei ist.
    const choice = await zugangsdatenFrage(
      project,
      t(
        'cred.dest.avplan',
        'The .avplan goes to other trades. Without credentials, re-importing it into this app loses them.',
      ),
    )
    if (choice === null) return

    const avplan = cableToAvPlan(project, { appVersion: __APP_VERSION__, exportedAt: new Date().toISOString() })
    const payload = choice === 'strip' ? stripCredentials(avplan) : avplan
    const safe = (project.metadata?.name || 'projekt').replace(/[^a-zA-Z0-9_-]+/g, '_')
    downloadBlob(`${safe}.avplan`, JSON.stringify(payload, null, 2), 'application/json')
  }
  const handleImportAvplan = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      try {
        const avplan = parseAvPlan(await file.text())
        const base = (avplan.domains.cabling as CablePlannerProject | undefined) ?? useProjectStore.getState().project

        // ADR-005 — Slots, die das Format nicht benennt. Vorher wurden sie
        // hier stillschweigend fallengelassen: die Datei wurde angenommen und
        // der fremde Inhalt war weg. Jetzt wird gefragt, und die Vorauswahl
        // ist die, die nichts entscheidet.
        const unknown = unknownDomainSlots(avplan)
        const foreign: NonNullable<CablePlannerProject['avForeign']> = {
          venue: avplan.venue,
          cameras: avplan.domains.cameras,
          lighting: avplan.domains.lighting,
        }
        if (unknown.length > 0) {
          const free = KNOWN_DOMAIN_SLOTS.filter(
            (slot) => slot !== 'cabling' && avplan.domains[slot] === undefined,
          )
          const decisions = await unknownDomainsDialog(unknown, [...free])
          const carried = pickUnknownDomains(avplan)
          for (const slot of unknown) {
            // `null` = weggeklickt, also nichts entschieden. Die vorsichtige
            // Lesart ist behalten, nicht verwerfen.
            const action = decisions?.[slot] ?? { kind: 'keep' as const }
            if (action.kind === 'discard') {
              delete carried[slot]
            } else if (action.kind === 'assign') {
              ;(foreign as Record<string, unknown>)[action.target] = carried[slot]
              delete carried[slot]
            }
          }
          if (Object.keys(carried).length > 0) foreign.unknownDomains = carried
        }

        useProjectStore.getState().loadProject({ ...base, avForeign: foreign })

        // #908 — die Kameras des MultiCam-Plans stehen seit camera-list v2 als
        // abgeleitete Liste im eigenen Slot. Gefragt statt still uebernommen:
        // wer eine Kamera hier bewusst geloescht hat, bekaeme sie sonst bei
        // jedem Oeffnen zurueck.
        const liste = (avplan.domains.cameras as { cameraList?: unknown } | undefined)?.cameraList
        if (liste !== undefined) {
          // Eigener Fehlerweg: das Projekt ist an dieser Stelle schon geladen.
          // Eine unlesbare Kamera-Liste darf nicht als „Import fehlgeschlagen"
          // gemeldet werden — der Plan steht ja da, nur ohne die Kameras.
          let ergebnis: KameraAbgleich | null = null
          try {
            ergebnis = abgleichKameras(useProjectStore.getState().project.equipment, pruefeCameraList(liste))
          } catch {
            await infoDialog(
              t(
                'app.menu.file.avplanCamerasUnreadable',
                'The project was opened, but the MultiCam camera list in this file could not be read — the cameras were not applied.',
              ),
              { tone: 'warning' },
            )
          }
          if (ergebnis && (ergebnis.neu.length > 0 || ergebnis.aktualisiert.length > 0)) {
            const ok = await confirmDialog(
              t('app.menu.file.avplanCamerasAsk', 'This file contains the cameras of the MultiCam plan. Apply them to the signal plan?'),
              { body: kameraBericht(ergebnis).join('\n') },
            )
            if (ok) useProjectStore.getState().syncImportedEquipment(ergebnis.neu, ergebnis.aktualisiert)
          }
        }
      } catch {
        await infoDialog(
          t('app.menu.file.importAvplanError', 'Import failed — not a valid .avplan file.'),
          { tone: 'error' },
        )
      }
    }
    if (avplanImportRef.current) avplanImportRef.current.value = ''
  }
  // ── Identitaets-Karte (.avsourcemap): das kleine Format fuer Runtimes.
  // Eine Tally-Maschine soll nicht ein ganzes Kabelprojekt parsen muessen, um
  // zu erfahren, dass "Kamera 1" auf ATEM-Eingang 3 liegt.
  const sourceMapImportRef = useRef<HTMLInputElement | null>(null)
  const handleExportSourceMap = async () => {
    const project = useProjectStore.getState().project
    const { map, ambiguousLabels, unresolvedRouters } = buildSourceMap(project, {
      appVersion: __APP_VERSION__,
      exportedAt: new Date().toISOString(),
    })
    const safe = (project.metadata?.name || 'projekt').replace(/[^a-zA-Z0-9_-]+/g, '_')
    downloadBlob(`${safe}.avsourcemap`, JSON.stringify(map, null, 2), 'application/json')
    // ADR-005 — `labels` steht einmal je Rolle, wird aber je Geraet
    // beschrieben: bei mehreren Geraeten ueberlebt nur das zuletzt gelesene.
    // Der Import sagt seit jeher, was er nicht uebernehmen konnte; der Export
    // sagte nichts. Jetzt sagt er es auch.
    if (ambiguousLabels.length > 0) {
      await infoDialog(t('sourceMap.export.ambiguousTitle', 'Map written — with one limitation'), {
        bodyNode: (
          <div className="flex flex-col gap-2 text-cp-xs text-cp-text-secondary">
            <span>
              {t(
                'sourceMap.export.ambiguousIntro',
                'These roles have more than one device. The file carries the target label only ONCE per role — it holds the label of the device read last, not of all of them:',
              )}
            </span>
            <ul className="flex list-disc flex-col gap-1 pl-4">
              {ambiguousLabels.map((a) => (
                <li key={a.name}>
                  <span className="font-semibold">{a.name}</span>
                  {': '}
                  {a.devices.join(', ')}
                </li>
              ))}
            </ul>
          </div>
        ),
      })
    }
    // Dieselbe Regel, zweiter Fall: Rollen, die nur bis zum Router reichen.
    // Bis 2026-09-04 trug die Datei fuer die die ROUTER-Eingangsnummer im Feld
    // `input` — ohne Vorbehalt und bei jeder Kette mit einem Router im Weg
    // falsch. Jetzt fehlt die Zahl, und der Export sagt, warum. Ein stiller
    // Verlust waere hier schlimmer als der frueher stille Fehler: der Nutzer
    // saehe eine unvollstaendige Datei und keinen Grund.
    if (unresolvedRouters.length > 0) {
      await infoDialog(
        t('sourceMap.export.routerTitle', 'Map written — without a switcher input'),
        {
          bodyNode: (
            <div className="flex flex-col gap-2 text-cp-xs text-cp-text-secondary">
              <span>
                {t(
                  'sourceMap.export.routerIntro',
                  'These roles reach a router, but the crosspoint to the switcher is not planned. Which switcher input the tally follows is therefore open — the file carries no input number for them. Set the crosspoint in the Videohub export:',
                )}
              </span>
              <ul className="flex list-disc flex-col gap-1 pl-4">
                {unresolvedRouters.map((r) => (
                  <li key={`${r.name}-${r.router}-${r.input}`}>
                    <span className="font-semibold">{r.name}</span>
                    {` → ${r.router} · ${t('sourceMap.export.routerInput', 'input')} ${r.input}`}
                  </li>
                ))}
              </ul>
            </div>
          ),
        },
      )
    }
  }
  const handleImportSourceMap = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      try {
        const map = parseSourceMap(await file.text())
        const store = useProjectStore.getState()
        const result = mergeSourceMap(store.project.sourceIdentities ?? [], map)
        store.loadProject({ ...store.project, sourceIdentities: result.identities })
        // Der Bericht ist der eigentliche Ertrag: der Import fuellt nur
        // Luecken, und alles andere muss der Mensch sehen statt es zu ahnen.
        const lines: string[] = []
        if (result.added.length > 0) {
          lines.push(format(t('sourceMap.report.added', 'Newly created: {names}'), { names: result.added.join(', ') }))
        }
        if (result.filled.length > 0) {
          lines.push(format(t('sourceMap.report.filled', 'Filled in: {fields}'), { fields: result.filled.join(', ') }))
        }
        for (const c of result.conflicts) {
          lines.push(
            format(
              t('sourceMap.report.conflict', 'Not applied — {name} · {field}: here "{mine}", in the file "{theirs}".'),
              { name: c.name, field: c.field, mine: c.mine, theirs: c.theirs },
            ),
          )
        }
        for (const r of result.rejected) {
          lines.push(
            format(t('sourceMap.report.rejected', 'Discarded — {name} · {field} = {value}: {reason}.'), {
              name: r.name,
              field: r.field,
              value: r.value,
              reason: satzText(r.reason, t),
            }),
          )
        }
        if (result.unrepresented.length > 0) {
          lines.push(
            format(
              t('sourceMap.report.unrepresented', 'No field for this in this app — stays in the file only: {fields}'),
              { fields: result.unrepresented.join(', ') },
            ),
          )
        }
        if (lines.length === 0) {
          lines.push(t('sourceMap.report.nothing', 'Nothing to do — the map says what the plan already says.'))
        }
        await infoDialog(t('sourceMap.report.title', 'Identity map imported'), {
          bodyNode: (
            <ul className="flex list-disc flex-col gap-1 pl-4 text-cp-xs text-cp-text-secondary">
              {lines.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          ),
        })
      } catch (err) {
        await infoDialog(
          format(t('sourceMap.importError', 'Import failed: {message}'), {
            message: err instanceof Error ? err.message : String(err),
          }),
          { tone: 'error' },
        )
      }
    }
    if (sourceMapImportRef.current) sourceMapImportRef.current.value = ''
  }

  const avForeign = useProjectStore((s) => s.project.avForeign)
  const handleViewForeign = async () => {
    const sum = summarizeForeign(avForeign)
    await infoDialog(t('app.menu.file.viewForeignTitle', 'Linked venue plan (view only)'), {
      bodyNode: (
        <div className="flex flex-col gap-2 text-cp-xs text-cp-text-secondary">
          <div>
            {t('app.menu.file.viewForeignRoom', 'Room')}:{' '}
            <b className="text-cp-text">{sum.venueName || '—'}</b>
          </div>
          <div>
            {/* EIN Schluessel fuer den ganzen Satz, nicht drei aneinander-
                gehaengte: die Wortstellung gehoert zur Sprache, und im
                Deutschen steht die Zahl vor einem anderen Wort als hier. */}
            {format(
              t('app.menu.file.viewForeignCounts', '{walls} walls · {persons} persons · {stage} stage'),
              {
                walls: sum.counts.walls,
                persons: sum.counts.persons,
                stage: sum.counts.stage,
              },
            )}
          </div>
          <div>
            <div className="font-semibold text-cp-text">
              {format(t('app.menu.file.viewForeignCameras', 'Cameras ({n})'), {
                n: sum.cameras.length,
              })}
            </div>
            {sum.cameras.length ? (
              <ul className="list-disc pl-4">{sum.cameras.map((c) => <li key={c.id}>{c.label}</li>)}</ul>
            ) : <div>—</div>}
          </div>
          <div>
            <div className="font-semibold text-cp-text">
              {format(t('app.menu.file.viewForeignFixtures', 'Fixtures ({n})'), {
                n: sum.fixtures.length,
              })}
            </div>
            {sum.fixtures.length ? (
              <ul className="list-disc pl-4">{sum.fixtures.map((f) => (
                <li key={f.id}>
                  {f.name || 'Fixture'}
                  {f.purpose ? ` · ${f.purpose}` : ''}
                  {f.colorTemp ? ` · ${f.colorTemp}K` : ''}
                  {f.dimming != null ? ` · ${Math.round(f.dimming * 100)}%` : ''}
                </li>
              ))}</ul>
            ) : <div>—</div>}
          </div>
        </div>
      ),
    })
  }

  // #1544 — Prüfen, Laden und Neustart sind drei Schritte; Laden und Neustart
  // brauchen je eine Zustimmung.
  // #1378 — Kann sie es nicht (macOS ohne Developer-ID, Windows portable),
  // sagt sie das und öffnet auf Wunsch die Release-Seite. Fehler des Updaters
  // erscheinen als Dialog, sobald der Nutzer ihn angefasst hat.
  const updaterEngaged = useRef(false)

  const offerUpdateDownload = async (version: string, reason: 'mac-unsigned' | 'portable' | 'protected', releaseDate?: string) => {
    if (!(await updateGedeckt(version, releaseDate))) return
    const body =
      reason === 'protected' ? t('app.menu.help.updateProtected', 'Version {version} is covered by your licence. Open My downloads to install it manually.') : reason === 'portable'
        ? t(
            'app.menu.help.updateManualPortable',
            'Version {version} is available. The portable edition cannot replace itself: download the new portable file from the release page and use it instead of this one.',
          )
        : t(
            'app.menu.help.updateManualMac',
            'Version {version} is available. macOS only lets an app install its own updates when it is signed with an Apple Developer ID, and this build is not. Download the DMG from the release page, quit LZ Cable Planner, and drag the new app into Applications to replace the old one.',
          )
    const yes = await confirmDialog(t('app.menu.help.updateAvailable', 'Update available'), {
      body: format(body, { version }),
      okLabel: t('app.menu.help.updateOpenDownload', 'Open download page'),
      cancelLabel: t('common.later', 'Later'),
    })
    if (yes) void cablePlannerApi.updater.openDownload(version)
  }

  /** Reicht die Lizenz nicht bis zu dieser Version, sagt die App das und lädt/installiert nichts. */
  const updateGedeckt = async (version: string, releaseDate?: string): Promise<boolean> => {
    if (updateDeckt(releaseDate)) return true
    await infoDialog(t('app.menu.help.updateNotCovered', 'Update not covered by your licence'), {
      tone: 'info',
      body: format(
        t(
          'app.menu.help.updateNotCoveredBody',
          'We could not confirm that version {version} is covered by your update period. The installed version stays Pro and keeps working. Check your update period under Settings → Licence.',
        ),
        { version },
      ),
    })
    return false
  }

  const updateDatum = useRef<string | undefined>(undefined)

  const askUpdateDownload = async (version: string, releaseDate?: string, notes?: string) => {
    updateDatum.current = releaseDate
    if (!(await updateGedeckt(version, releaseDate))) return
    const frage = format(
      t('app.menu.help.updateAskBody', 'Version {version} is available. Download it now? Nothing is installed until you restart.'),
      { version },
    )
    const yes = await confirmDialog(t('app.menu.help.updateAvailable', 'Update available'), {
      body: notes ? `${frage}\n\n${notes}` : frage,
      okLabel: t('app.menu.help.updateDownload', 'Download'),
      cancelLabel: t('common.later', 'Later'),
    })
    if (!yes) return
    updaterEngaged.current = true
    void cablePlannerApi.updater.download()
  }

  const handleCheckUpdates = async () => {
    if (GESCHUETZTE_AUSGABE) {
      await infoDialog(t('app.menu.help.updateUnavailable', 'Update check unavailable'), {
        tone: 'info',
        body: t('app.menu.help.updateProtectedHold', 'Protected updates are not available in this test build. Your installed version remains unchanged.'),
      })
      return
    }
    updaterEngaged.current = true
    try {
      const r = await cablePlannerApi.updater.check()
      if (!r.ok) {
        await infoDialog(t('app.menu.help.updateUnavailable', 'Update check unavailable'), {
          tone: 'warning',
          body: t(
            'app.menu.help.updateUnavailableBody',
            'Updates are only available in the installed desktop version.',
          ),
        })
        return
      }
      if (r.available && r.manual) {
        await offerUpdateDownload(r.latest ?? '', r.manual, r.releaseDate)
      } else if (r.available) {
        await askUpdateDownload(r.latest ?? '', r.releaseDate, r.notes)
      } else {
        await infoDialog(t('app.menu.help.updateCurrent', 'You are up to date'), {
          tone: 'info',
          body: format(
            t('app.menu.help.updateCurrentBody', 'You are already on the latest version ({current}).'),
            { current: r.current },
          ),
        })
      }
    } catch {
      await infoDialog(t('app.menu.help.updateError', 'Update check failed'), { tone: 'error' })
    }
  }

  // Download fertig → Neustart anbieten; manuelles Update → Release-Seite
  // anbieten; Fehler → zeigen (gilt für Auto- UND manuellen Check).
  useEffect(() => {
    if (!hasDesktopBridge || GESCHUETZTE_AUSGABE) return
    return cablePlannerApi.updater.onStatus((s) => {
      const action = updaterUiAction(s, updaterEngaged.current)
      if (action.kind === 'ask-download') {
        void askUpdateDownload(action.version, action.releaseDate, action.notes)
      } else if (action.kind === 'offer-restart') {
        void confirmDialog(t('app.menu.help.updateReady', 'Update ready'), {
          body: format(
            t('app.menu.help.updateReadyBody', 'Version {version} has been downloaded. Restart now to update?'),
            { version: action.version },
          ),
          okLabel: t('app.menu.help.updateRestart', 'Restart now'),
          cancelLabel: t('common.later', 'Later'),
        }).then(async (yes) => {
          // Noch einmal vor der Installation: die Lizenz kann seit dem Laden gewechselt haben.
          if (!yes || !(await updateGedeckt(action.version, updateDatum.current))) return
          updaterEngaged.current = true
          void cablePlannerApi.updater.quitAndInstall()
        })
      } else if (action.kind === 'offer-download') {
        void offerUpdateDownload(action.version, action.reason, action.releaseDate)
      } else if (action.kind === 'show-error') {
        void infoDialog(t('app.menu.help.updateInstallFailed', 'Update failed'), {
          tone: 'error',
          body: s.stuck
            ? t(
                'app.menu.help.updateStuck',
                'The app did not restart, so the update was not installed. Download it from the release page instead.',
              )
            : format(t('app.menu.help.updateErrorBody', 'The updater reported: {message}'), {
                message: s.message ?? '',
              }),
        })
      }
    })
    // offerUpdateDownload hängt nur an t.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t])
  const rentmanEnabled = useModule('rentman')
  // Free/Pro (#1485): gesperrte Eintraege bleiben sichtbar, mit Schloss und „In Pro“.
  useLizenzStand()
  const neuGesperrt = !darfNeuAnlegen()
  const racksGesperrt = useGesperrt('eigene-racks')
  const atemGesperrt = useGesperrt('atem-konfig')
  const hubGesperrt = useGesperrt('videohub-konfig')
  const kiGesperrt = useGesperrt('ki-assistent')
  const netboxEnabled = useModule('netbox')
  const gebaeudeEnabled = useModule('gebaeude')
  // Modulares UI — Festinstallations-Doku nur zeigen, wenn das Modul an ist.
  const festinstallationModule = useModule('festinstallation')
  const umbauLaeuft = useProjectStore((s) => !!s.project.umbau)
  // WELCHE GERAETE-WERKZEUGE DER PLAN UEBERHAUPT BRAUCHT (2026-09-07).
  //
  // „ATEM Multiviewer-Layout", „ATEM Audio-Routing", „ATEM Input-Labels",
  // „Videohub-Routing/Labels" und „GreenGo-Intercom" tun ohne ein solches
  // Geraet im Plan nichts — sie standen trotzdem dauerhaft in der Liste, auch
  // in einem Plan ohne einen einzigen ATEM. Fuenf von 24 Zeilen, und damit
  // ein guter Teil des Grundes, warum die Liste zu lang war.
  //
  // Die Zuordnung ist eine Datenblatt-Tatsache (`deviceTypeRegistry` ueber
  // `detectDeviceKind`), keine Namens-Vermutung — siehe `lib/deviceTools.ts`.
  const geraeteWerkzeuge = toolsInPlan(useProjectStore((s) => s.project.equipment) ?? [])
  const companion = useProjectStore((s) => companionMoeglich(s.project.equipment ?? []))
  const hatGeraeteWerkzeuge = geraeteWerkzeuge.length > 0 || companion

  // Modulares UI — Handy-Zugriff nur zeigen, wenn das Mobile-Modul an ist.
  const mobileModule = useModule('mobile')
  const rentalModule = useModule('rental')
  // #341 — View-Menü spiegelt Toolbar-Toggles; Status für Häkchen lesen.
  const canvasTheme = useUiStore((s) => s.canvasTheme)
  const themeChoice = useThemeChoice()
  const snapToGrid = useUiStore((s) => s.snapToGrid)
  const hideAllCableLabels = useUiStore((s) => s.hideAllCableLabels)
  const kabelStraenge = useUiStore((s) => s.kabelStraenge)
  const offPageShowNames = useUiStore((s) => s.offPageShowNames)
  const cableColorMode = useUiStore((s) => s.cableColorMode)
  const annotationsPanelOpen = useUiStore((s) => s.annotationsPanelOpen)
  const grundrissPanel = useGrundrissUi((s) => s.grundrissPanel)
  const symbolPanel = useGrundrissUi((s) => s.symbolPanel)
  const canvasSearchVisible = useUiStore((s) => s.canvasSearchVisible)
  const canvasToolbarVisible = useUiStore((s) => s.canvasToolbarVisible)
  // Re-render whenever the projectHistory store changes so the undo/redo
  // buttons reflect the current canUndo/canRedo state. Keyboard shortcuts
  // (Strg+Z / Strg+Umsch+Z / Strg+Y) live in useUndoRedoShortcuts; these
  // buttons exist because users couldn't tell that history was working
  // (issue #72). Use stable method references for getSnapshot — inline
  // arrows would create fresh function objects every render and have
  // occasionally been the trigger for React #185 boot loops.
  const canUndo = useSyncExternalStore(
    projectHistory.subscribe,
    projectHistory.canUndo,
    projectHistory.canUndo,
  )
  const canRedo = useSyncExternalStore(
    projectHistory.subscribe,
    projectHistory.canRedo,
    projectHistory.canRedo,
  )
  return (
    <header className="cp-topbar justify-between text-cp-xs">
      {nmosImportOpen && <NmosImportDialog open onClose={() => setNmosImportOpen(false)} />}
      <input ref={cameraImportRef} type="file" accept={acceptFuerGeraet('.cameras.json,.json')} className="hidden" onChange={handleImportCameras} />
      <input ref={avplanImportRef} type="file" accept={acceptFuerGeraet('.avplan,.json')} className="hidden" onChange={handleImportAvplan} />
      <input ref={sourceMapImportRef} type="file" accept={acceptFuerGeraet('.avsourcemap,.json')} className="hidden" onChange={handleImportSourceMap} />
      <div className="flex min-w-0 shrink items-center gap-2">
        <LzmLogo variant="signet" />
        <span className="hidden select-none font-semibold tracking-wide text-cp-text-secondary lg:inline">
          {t('app.title', 'LZ Cable Planner')}
        </span>
        <span className="hidden text-cp-text-dimmer lg:inline">│</span>

        {/* Die fuenf Menues in EINER Gruppe (B-77) — sie ist es, die auf
            schmalen Fenstern rollt, und nicht die ganze Kopfzeile. Rollte die
            Zeile, rollte der Einstellungen-Knopf rechts mit aus dem Bild, und
            genau das verhindert der Kommentar weiter unten seit B-66.
            Dieselbe Bauart wie `.bc-menubar` im `multicam-planner` und
            `.tb-menubar` im `light-planner`. */}
        <div className="cp-menubar">
        <Menu label={t('app.menu.file', 'File')}>
          <MenuItem
            onClick={onNewProject}
            icon={<Icon icon={neuGesperrt ? Lock : FileText} size="sm" />}
            shortcut={t('shortcut.ctrlN', 'Ctrl+N')}
            note={neuGesperrt ? t('lizenz.inPro', 'In Pro') : undefined}
          >
            {t('app.menu.file.new', 'New project')}
          </MenuItem>
          <MenuItem
            onClick={() => {
              if (neuGesperrt) zeigeProHinweis('projekte-unbegrenzt')
              else useUiStore.getState().openTemplates()
            }}
            icon={<Icon icon={neuGesperrt ? Lock : Clapperboard} size="sm" />}
            note={neuGesperrt ? t('lizenz.inPro', 'In Pro') : undefined}
          >
            {t('app.menu.file.newFromTemplate', 'New from template…')}
          </MenuItem>
          <MenuItem onClick={onOpenProject} icon={<Icon icon={FolderOpen} size="sm" />} shortcut={t('shortcut.ctrlO', 'Ctrl+O')}>
            {t('app.menu.file.open', 'Open…')}
          </MenuItem>
          <MenuSep />
          <MenuItem onClick={onSaveProject} icon={<Icon icon={Save} size="sm" />} shortcut={t('shortcut.ctrlS', 'Ctrl+S')}>
            {t('app.menu.file.save', 'Save')}
          </MenuItem>
          <MenuItem onClick={onSaveProjectAs} icon={<Icon icon={SaveAll} size="sm" />} shortcut={t('shortcut.ctrlShiftS', 'Ctrl+Shift+S')}>
            {t('app.menu.file.saveAs', 'Save as…')}
          </MenuItem>
          <MenuItem onClick={() => void handleExportPlanCopy()} icon={<Icon icon={SaveAll} size="sm" />}>
            {t('app.menu.file.exportPlanCopy', 'Save a copy to pass on…')}
          </MenuItem>
          {onOpenGraphmlImport && (
            <>
              <MenuSep />
              <MenuItem onClick={onOpenGraphmlImport} icon={<Icon icon={Ruler} size="sm" />}>
                {t('app.menu.file.importGraphml', 'Import yEd / GraphML…')}
              </MenuItem>
            </>
          )}
          <MenuItem onClick={() => setNmosImportOpen(true)} icon={<Icon icon={Network} size="sm" />}>
            {t('app.menu.file.importNmos', 'Import NMOS registry (IS-04)…')}
          </MenuItem>
          <MenuItem onClick={() => cameraImportRef.current?.click()} icon={<Icon icon={ImportIcon} size="sm" />}>
            {t('app.menu.file.importCameras', 'Import MultiCam cameras…')}
          </MenuItem>
          {/* VERSCHOBEN 2026-09-07 aus dem Werkzeuge-Menue. Ein Import gehoert
              dorthin, wo die anderen Importe stehen — yEd, MultiCam, .avplan
              und die Identitaets-Karte lagen laengst hier, CSV, Rentman und
              NetBox standen als einzige woanders. Wer eine Datei einlesen
              will, sucht unter „Datei", nicht unter „Werkzeuge". */}
          <MenuItem onClick={() => useUiStore.getState().openCsvImport()} icon={<Icon icon={ImportIcon} size="sm" />}>
            {t('app.menu.tools.csvImport', 'Import equipment from CSV…')}
          </MenuItem>
          <MenuItem onClick={() => useUiStore.getState().openErpAbgleich()} icon={<Icon icon={ImportIcon} size="sm" />}>
            {t('app.menu.tools.erpAbgleich', 'Compare plan against a reservation…')}
          </MenuItem>
          <MenuItem onClick={() => useUiStore.getState().openGdtfImport()} icon={<Icon icon={ImportIcon} size="sm" />}>
            {t('app.menu.file.gdtfImport', 'Import GDTF / MVR…')}
          </MenuItem>
          <MenuItem onClick={() => useUiStore.getState().openIfcImport()} icon={<Icon icon={ImportIcon} size="sm" />}>
            {t('app.menu.file.ifcImport', 'Import IFC building (floors and rooms)…')}
          </MenuItem>
          {/* Rentman-Import nur wenn die Integration aktiv ist (standardmäßig
              aus; Aktivierung in den Einstellungen → Integrationen). */}
          {rentmanEnabled && (
            <MenuItem onClick={() => useUiStore.getState().openRentmanImport()} icon={<Icon icon={Users} size="sm" />}>
              {t('app.menu.tools.rentmanImport', 'Rentman import…')}
            </MenuItem>
          )}
          {/* #597 — NetBox-Import, ebenfalls nur bei aktivem Modul. */}
          {netboxEnabled && (
            <MenuItem onClick={() => useUiStore.getState().openNetboxImport()} icon={<Icon icon={Server} size="sm" />}>
              {t('app.menu.tools.netboxImport', 'NetBox import…')}
            </MenuItem>
          )}
          {/* #1374 — das Gebaeude, nur bei aktivem Modul. */}
          {gebaeudeEnabled && (
            <MenuItem onClick={() => useUiStore.getState().openHausDialog()} icon={<Icon icon={Building2} size="sm" />}>
              {t('app.menu.tools.building', 'Building…')}
            </MenuItem>
          )}
          <MenuSep />
          <MenuItem onClick={() => void handleExportAvplan()} icon={<Icon icon={Upload} size="sm" />}>
            {t('app.menu.file.exportAvplan', 'Export whole project (.avplan)…')}
          </MenuItem>
          <MenuItem onClick={() => avplanImportRef.current?.click()} icon={<Icon icon={ImportIcon} size="sm" />}>
            {t('app.menu.file.importAvplan', 'Import whole project (.avplan)…')}
          </MenuItem>
          <MenuItem onClick={handleExportSourceMap} icon={<Icon icon={Upload} size="sm" />}>
            {t('app.menu.file.exportSourceMap', 'Export identity map (.avsourcemap)…')}
          </MenuItem>
          <MenuItem onClick={() => useUiStore.getState().setRegieSignaleOpen(true)} icon={<Icon icon={Clapperboard} size="sm" />}>
            {t('app.menu.file.exportRegie', 'Export signals for the auto director…')}
          </MenuItem>
          <MenuItem onClick={() => void handleExportNmos()} icon={<Icon icon={Network} size="sm" />}>
            {t('app.menu.file.exportNmos', 'Export NMOS (IS-04/05/08, MS-05-02)…')}
          </MenuItem>
          <MenuItem onClick={() => sourceMapImportRef.current?.click()} icon={<Icon icon={ImportIcon} size="sm" />}>
            {t('app.menu.file.importSourceMap', 'Import identity map (.avsourcemap)…')}
          </MenuItem>
          {hasForeign(avForeign) && (
            <MenuItem onClick={handleViewForeign} icon={<Icon icon={Eye} size="sm" />}>
              {t('app.menu.file.viewForeign', 'View linked venue plan…')}
            </MenuItem>
          )}
          <MenuSep />
          {/* v7.9.2 — Vereinheitlichter Export-Hub. Statt 5 separater
              Menü-Einträge (Plan PDF/PNG/JPEG, Kabel-BOM, Drucken)
              führt jetzt ein einziger "Exportieren & Drucken…"-
              Eintrag zum Hub-Dialog mit allen Sektionen.
              User-Request: "Vereinheitliche zu einer Großen funktion".
              Strg+P bleibt als direkter Shortcut für den OS-Druckdialog. */}
          {/* VERSCHOBEN 2026-09-07 aus dem Werkzeuge-Menue. Patch-Liste,
              Stage-Plot und die Uebergabe-Doku sind AUSGABEN — Blaetter, die
              den Plan verlassen. Sie gehoeren neben „Exportieren & Drucken",
              nicht in eine Werkzeug-Liste, in der man sie nicht sucht. */}
          <MenuItem onClick={() => useUiStore.getState().openPatchList()} icon={<Icon icon={Cable} size="sm" />}
            note={t('app.menu.tools.patchList.note', 'Who sits on which input and output')}
          >
            {t('app.menu.tools.patchList', 'Patch list…')}
          </MenuItem>
          {festinstallationModule && (
            <MenuItem onClick={() => useUiStore.getState().openInstallDocs()} icon={<Icon icon={PackageCheck} size="sm" />}>
              {t('app.menu.tools.installDocs', 'Fixed install: docs & handover…')}
            </MenuItem>
          )}
          <MenuItem
            onClick={() => {
              const p = useProjectStore.getState().project
              downloadBlob(
                buildExportFilename(p.metadata.name, 'stageplot.svg'),
                exportStagePlotSvg(p, canvasTheme),
                'image/svg+xml',
              )
            }}
            icon={<Icon icon={ImageIcon} size="sm" />}
            note={t('app.menu.tools.stagePlot.note', 'Stage top view as a one-page sheet, light or dark like the canvas')}
          >
            {t('app.menu.tools.stagePlot', 'Stage plot (SVG)…')}
          </MenuItem>
          <MenuItem
            onClick={() => {
              const p = useProjectStore.getState().project
              downloadBlob(
                buildExportFilename(p.metadata.name, 'stageplot.svg'),
                exportStagePlotSvg(p, 'light'),
                'image/svg+xml',
              )
            }}
            icon={<Icon icon={ImageIcon} size="sm" />}
            note={t('app.menu.tools.stagePlotLight.note', 'White background, for print and email')}
          >
            {t('app.menu.tools.stagePlotLight', 'Stage plot, light (SVG)…')}
          </MenuItem>
          {onOpenExportDialog ? (
            <MenuItem onClick={onOpenExportDialog} icon={<Icon icon={Upload} size="sm" />}>
              {t('app.menu.file.export', 'Export & Print…')}
            </MenuItem>
          ) : (
            <>
              <MenuItem onClick={onExportPdf} icon={<Icon icon={FileDown} size="sm" />}>
                {t('app.menu.file.exportPdf', 'Export plan as PDF…')}
              </MenuItem>
              {onExportPng && (
                <MenuItem onClick={onExportPng} icon={<Icon icon={ImageIcon} size="sm" />}>
                  {t('app.menu.file.exportPng', 'Export plan as PNG…')}
                </MenuItem>
              )}
              {onExportJpeg && (
                <MenuItem onClick={onExportJpeg} icon={<Icon icon={ImageIcon} size="sm" />}>
                  {t('app.menu.file.exportJpeg', 'Export plan as JPEG…')}
                </MenuItem>
              )}
              {onOpenCableBom && (
                <MenuItem onClick={onOpenCableBom} icon={<Icon icon={Calculator} size="sm" />}>
                  {t('app.menu.file.cableBom', 'Export cable list (BOM)…')}
                </MenuItem>
              )}
            </>
          )}
          {/* v7.9.4 — Eigenständiger "Drucken (OS-Dialog)…"-Eintrag
              entfernt — war doppelt zur "Drucken"-Sektion im
              Exportieren-&-Drucken-Hub (User-Bug: "Datei → Drucken
              ist doppelt"). */}
          {/* v7.9.3 — Viewer-Workflow: Plan als .cpviewer für externe
              Reviewer exportieren, später deren Anmerkungen zurück
              mergen. v8.x: Wort "Freelancer" entfernt (#405/#406 —
              Workflow ist nicht freelancer-spezifisch). */}
          {(onExportViewer || onImportAnnotations) && <MenuSep />}
          {/* #871/#870 — Cloud-Kopie mit Revisionen und Lese-Link: steht beim
              Viewer, weil der Lese-Link genau diesen Viewer oeffnet. */}
          <MenuItem onClick={() => useUiStore.getState().openCloudDialog()} icon={<Icon icon={Cloud} size="sm" />}>
            {t('app.menu.file.cloud', 'Cloud & share link…')}
          </MenuItem>
          {onExportViewer && (
            <MenuItem onClick={onExportViewer} icon={<Icon icon={Eye} size="sm" />}>
              {t('app.menu.file.exportViewer', 'Export as viewer file…')}
            </MenuItem>
          )}
          {onImportAnnotations && (
            <MenuItem onClick={onImportAnnotations} icon={<Icon icon={MessageSquare} size="sm" />}>
              {t('app.menu.file.importAnnotations', 'Import annotations from viewer file…')}
            </MenuItem>
          )}
          {/* Roadmap-Initiative 5 — steht bewusst neben dem Viewer-Rueckweg:
              es ist derselbe Vorgang, „eine zweite Datei kommt zurueck". */}
          {onOpenPlanCompare && (
            <MenuItem onClick={onOpenPlanCompare} icon={<Icon icon={GitCompare} size="sm" />}>
              {t('app.menu.file.planCompare', 'Compare plan revisions…')}
            </MenuItem>
          )}
          {/* Dieselbe Frage aus der anderen Richtung: der Vergleich haelt zwei
              Dateien gegeneinander, das Register haelt die ausgegebenen
              Blaetter gegen den offenen Plan. */}
          {onOpenDocumentLog && (
            <MenuItem onClick={onOpenDocumentLog} icon={<Icon icon={History} size="sm" />}>
              {t('app.menu.file.documentLog', 'Documents handed out…')}
            </MenuItem>
          )}
          {/* v7.9.4 — Rentman-Menü-Einträge nur wenn die Integration
              in den Einstellungen aktiviert ist. */}
          {rentmanEnabled && (onAttachPdfToRentman || onOpenRentmanCableExport) && <MenuSep />}
          {rentmanEnabled && onAttachPdfToRentman && (
            <MenuItem
              onClick={hasRentmanLink ? onAttachPdfToRentman : undefined}
              icon={<Icon icon={Paperclip} size="sm" />}
            >
              {hasRentmanLink
                ? t('app.menu.file.attachRentman', 'Attach plan to Rentman…')
                : t(
                    'app.menu.file.attachRentmanDisabled',
                    'Attach plan to Rentman (no project linked)',
                  )}
            </MenuItem>
          )}
          {rentmanEnabled && onOpenRentmanCableExport && (
            <MenuItem
              onClick={hasRentmanLink ? onOpenRentmanCableExport : undefined}
              icon={<Icon icon={Plug} size="sm" />}
            >
              {hasRentmanLink
                ? t('app.menu.file.cablesRentman', 'Send cables to Rentman…')
                : t(
                    'app.menu.file.cablesRentmanDisabled',
                    'Send cables to Rentman (no project linked)',
                  )}
            </MenuItem>
          )}
        </Menu>

        <Menu label={t('app.menu.edit', 'Edit')}>
          {/* #340 — Standard-Edit-Aktionen auch im Menü (vorher nur Icon-
              Buttons/Shortcuts). Undo/Redo über projectHistory, Löschen/
              Auswahl-aufheben über die (globale) Projekt-Store-Selection. */}
          <MenuItem
            onClick={() => projectHistory.undo()}
            disabled={!canUndo}
            icon={<Icon icon={Undo2} size="sm" />}
            shortcut={t('shortcut.ctrlZ', 'Ctrl+Z')}
          >
            {t('app.menu.edit.undo', 'Undo')}
          </MenuItem>
          <MenuItem
            onClick={() => projectHistory.redo()}
            disabled={!canRedo}
            icon={<Icon icon={Redo2} size="sm" />}
            shortcut={t('shortcut.ctrlY', 'Ctrl+Y')}
          >
            {t('app.menu.edit.redo', 'Redo')}
          </MenuItem>
          <MenuSep />
          <MenuItem
            onClick={() => triggerCanvasDuplicate()}
            icon={<Icon icon={Copy} size="sm" />}
            shortcut={t('shortcut.ctrlD', 'Ctrl+D')}
          >
            {t('app.menu.edit.duplicate', 'Duplicate')}
          </MenuItem>
          <MenuItem
            onClick={() => useProjectStore.getState().deleteSelected()}
            shortcut={t('shortcut.del', 'Del')}
          >
            {t('app.menu.edit.delete', 'Delete selection')}
          </MenuItem>
          <MenuItem
            onClick={() => triggerCanvasSelectAll()}
            icon={<Icon icon={BoxSelect} size="sm" />}
            shortcut={t('shortcut.ctrlA', 'Ctrl+A')}
          >
            {t('app.menu.edit.selectAll', 'Select all')}
          </MenuItem>
          <MenuItem
            onClick={() => useProjectStore.getState().setSelection()}
            shortcut={t('shortcut.esc', 'Esc')}
          >
            {t('app.menu.edit.clearSelection', 'Clear selection')}
          </MenuItem>
        </Menu>

        <Menu label={t('app.menu.tools', 'Tools')}>
          {/* NEU GRUPPIERT 2026-09-07, auf Zuruf des Nutzers: „im Werkzeug-Menü
              sind viele unübersichtliche Tools."

              Vorher vier Abschnitte — aber der erste, „Berechnen & analysieren",
              trug ZEHN der 24 Einträge, und bei der Hälfte davon stimmte die
              Überschrift nicht: Drum-Mikrofonierung, Funkstrecken und
              Ausspielung berechnen nichts und analysieren nichts, sie planen.
              Eine Überschrift, die die Hälfte ihrer Einträge falsch beschreibt,
              ist schlimmer als keine — man sucht dann woanders.

              Jetzt sechs Abschnitte mit drei bis fünf Einträgen, jede
              Überschrift für alle ihre Einträge wahr. Patchliste-Export liegt
              zusätzlich unter Datei → Exportieren & Drucken. */}
          {/* VERSCHOBEN 2026-09-07: „Bandbreite berechnen" steht jetzt auf dem
              Netzwerk-Reiter der Analysen, „Stromverbrauch berechnen" auf dem
              Reiter „Gewicht & Waerme" — jeweils neben der Tabelle, deren
              Zahl sie erklaeren. Wer auf die Leistungs-Spalte schaut und
              wissen will, ob die Phase reicht, findet den Rechner dort und
              muss nicht erst ein Menue oeffnen.

              Die zwei uebrigen bleiben hier: sie haben in den Analysen keine
              Tabelle, neben die sie gehoerten. */}
          <MenuSectionHeader>{t('app.menu.tools.group.calc', 'Calculate')}</MenuSectionHeader>
          <MenuItem
            onClick={() => useUiStore.getState().openRecordingStorageCalc()}
            icon={<Icon icon={HardDrive} size="sm" />}
          >
            {t('app.menu.tools.recStorage', 'Calculate recording storage…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().openProjectionCalc()}
            icon={<Icon icon={MonitorPlay} size="sm" />}
          >
            {t('app.menu.tools.projection', 'Projection & display…')}
          </MenuItem>

          <MenuSectionHeader>{t('app.menu.tools.group.check', 'Check')}</MenuSectionHeader>
          <MenuItem
            onClick={() => useUiStore.getState().openAnalysis()}
            icon={<Icon icon={BarChart3} size="sm" />}
            note={t('app.menu.tools.analysis.note', 'Weight, network, redundancy, cable runs')}
          >
            {t('app.menu.tools.analysis', 'Analyses (weight/network/redundancy)…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().openPlanCheck()}
            icon={<Icon icon={ClipboardCheck} size="sm" />}
            note={t('app.menu.tools.planCheck.note', 'Finds gaps and contradictions in the plan')}
          >
            {t('app.menu.tools.planCheck', 'Plan check…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setReconcileOpen(true)}
            icon={<Icon icon={ClipboardCheck} size="sm" />}
            note={t('app.menu.tools.reconcile.note', 'Compares the plan with what is on site')}
          >
            {t('app.menu.tools.reconcile', 'Plan vs. found…')}
          </MenuItem>

          <MenuSectionHeader>{t('app.menu.tools.group.plan', 'Plan')}</MenuSectionHeader>
          {/* #906 — Bestandsaufnahme zuerst: wer eine vorhandene Anlage
              dokumentiert, faengt hier an, nicht beim Mikrofonieren. */}
          <MenuItem
            onClick={() => useUiStore.getState().setSurveyOpen(true)}
            icon={<Icon icon={ClipboardList} size="sm" />}
            note={t('app.menu.tools.survey.note', 'Capture existing equipment on site: name, room, assumed connection, photo')}
          >
            {t('app.menu.tools.survey', 'Survey (capture existing)…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setDokumenteOpen(true)}
            icon={<Icon icon={FileStack} size="sm" />}
            note={t('app.menu.tools.documents.note', 'Datasheets, reports, quotes and configuration files with the project')}
          >
            {t('app.menu.tools.documents', 'Documents…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setDrumMicingOpen(true)}
            icon={<Icon icon={Drum} size="sm" />}
            note={t('app.menu.tools.drumMicing.note', 'Place and name microphones on the kit')}
          >
            {t('app.menu.tools.drumMicing', 'Drum micing…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setWirelessRigOpen(true)}
            icon={<Icon icon={Radio} size="sm" />}
            note={t('app.menu.tools.wirelessRig.note', 'Frequencies, transmitters, receivers in the spectrum')}
          >
            {t('app.menu.tools.wirelessRig', 'Wireless / vocals…')}
          </MenuItem>
          {/* BEDARF 10 — der Ablauf wird eingelesen, nicht hier gefuehrt.
              Steht unter „Planen" und nicht unter „Ausgeben": die Zuordnung
              entsteht vor der Show, die Karte am Kameraplatz liest sie. */}
          <MenuItem
            onClick={() => useUiStore.getState().setRundownOpen(true)}
            icon={<Icon icon={ListOrdered} size="sm" />}
            note={t('app.menu.tools.rundown.note', 'Read in segments, assign a shot per camera position')}
          >
            {t('app.menu.tools.rundown', 'Rundown and camera assignments…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setDeliveryOpen(true)}
            icon={<Icon icon={Radio} size="sm" />}
            note={t('app.menu.tools.delivery.note', 'Where it goes out, with which parameters')}
          >
            {t('app.menu.tools.delivery', 'Delivery (streaming destinations)…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setLedWallOpen(true)}
            icon={<Icon icon={Grid3x3} size="sm" />}
            note={t(
              'app.menu.tools.ledWall.note',
              'Panels, resolution, weight, power — and the pixel map for the media server',
            )}
          >
            {t('app.menu.tools.ledWall', 'LED wall…')}
          </MenuItem>
          {/* #879 — der Frontplatten-Editor. Er steht bei den Werkzeugen wie
              der Rack-Bauer: beides ordnet Buchsen auf einer Flaeche an. */}
          <MenuItem
            onClick={() => useUiStore.getState().setFrontplatteOpen(true)}
            icon={<Icon icon={LayoutGrid} size="sm" />}
            note={t(
              'app.menu.tools.faceplate.note',
              'Wall panels, stage boxes: place the connectors in millimetres and print the strip 1:1',
            )}
          >
            {t('app.menu.tools.faceplate', 'Faceplate editor…')}
          </MenuItem>
          {/* #880 — der Berichts-Editor. Er steht bei den Werkzeugen und nicht
              unter „Datei → Export": er aendert nicht, WOHIN etwas geht,
              sondern WIE die Liste aussieht — und das gilt fuer Papier und
              Datei gleichermassen. */}
          <MenuItem
            onClick={() => useUiStore.getState().setBerichtEditorOpen(true)}
            icon={<Icon icon={Table2} size="sm" />}
            note={t(
              'app.menu.tools.bericht.note',
              'Columns, grouping, sorting and filters for every list - saved as a template',
            )}
          >
            {t('app.menu.tools.bericht', 'Report editor…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setAdernOpen(true)}
            icon={<Icon icon={Cable} size="sm" />}
            note={t(
              'app.menu.tools.adern.note',
              'Colour standards and connections pulled one conductor at a time',
            )}
          >
            {t('app.menu.tools.adern', 'Conductors and colour standards…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setOscOpen(true)}
            icon={<Icon icon={Radio} size="sm" />}
            note={t(
              'app.menu.tools.osc.note',
              'What came in — a transcript, not a system state',
            )}
          >
            {t('app.menu.tools.osc', 'Received show-control messages…')}
          </MenuItem>

          <MenuSectionHeader>{t('app.menu.tools.group.build', 'Create & manage')}</MenuSectionHeader>
          <MenuItem
            onClick={() => useUiStore.getState().openBulkConnect()}
            icon={<Icon icon={Cable} size="sm" />}
          
            note={t('app.menu.tools.bulkConnect.note', 'Cable many ports in one go')}
          >
            {t('app.menu.tools.bulkConnect', 'Connect multiple cables…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().triggerNewRackBuilder()}
            icon={<Icon icon={racksGesperrt ? Lock : Server} size="sm" />}
            note={racksGesperrt ? t('lizenz.inPro', 'In Pro') : undefined}
          >
            {t('app.menu.tools.newRack', 'Create new rack…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().triggerRackBuilderFromSelection([])}
            icon={<Icon icon={Server} size="sm" />}
          
            note={t('app.menu.tools.rackBuilder.note', 'Populate and edit existing racks')}
          >
            {t('app.menu.tools.rackBuilder', 'Rack builder…')}
          </MenuItem>
          <MenuItem onClick={() => useUiStore.getState().openAiPlanGen()} icon={<Icon icon={kiGesperrt ? Lock : Sparkles} size="sm" />}
            note={kiGesperrt ? t('lizenz.inPro', 'In Pro') : t('app.menu.tools.aiPlanGen.note', 'Generates a draft from a description')}
          >
            {t('app.menu.tools.aiPlanGen', 'Generate AI plan…')}
          </MenuItem>
          {festinstallationModule && (
            <MenuItem onClick={() => sollStandAnlegen()} icon={<Icon icon={GitBranch} size="sm" />}
              note={t('app.menu.tools.umbau.note', 'Plan a conversion: as-is and target, with a work list')}
            >
              {umbauLaeuft
                ? t('app.menu.tools.umbauList', 'Conversion list…')
                : t('app.menu.tools.umbau', 'Create target state…')}
            </MenuItem>
          )}
          <MenuItem onClick={() => useUiStore.getState().openRevisions()} icon={<Icon icon={History} size="sm" />}
            note={t('app.menu.tools.revisions.note', 'Save and compare states')}
          >
            {t('app.menu.tools.revisions', 'Revisions & snapshots…')}
          </MenuItem>
          {rentalModule && (
            <MenuItem onClick={() => useUiStore.getState().openInventory()} icon={<Icon icon={Boxes} size="sm" />}>
              {t('app.menu.tools.inventory', 'Inventory / stock…')}
            </MenuItem>
          )}

          {hatGeraeteWerkzeuge && (
            <MenuSectionHeader>{t('app.menu.tools.group.deviceConfig', 'Device configuration')}</MenuSectionHeader>
          )}
          {geraeteWerkzeuge.includes('atem-mv') && (
            <MenuItem
              onClick={() => useUiStore.getState().openAtemMvConfig()}
              icon={<Icon icon={atemGesperrt ? Lock : Monitor} size="sm" />}
              note={atemGesperrt ? t('lizenz.inPro', 'In Pro') : undefined}
            >
              {t('app.menu.tools.atemMv', 'ATEM multiviewer layout…')}
            </MenuItem>
          )}
          {geraeteWerkzeuge.includes('atem-audio') && (
            <MenuItem
              onClick={() => useUiStore.getState().openAtemAudioConfig()}
              icon={<Icon icon={atemGesperrt ? Lock : SlidersHorizontal} size="sm" />}
              note={atemGesperrt ? t('lizenz.inPro', 'In Pro') : undefined}
            >
              {t('app.menu.tools.atemAudio', 'ATEM audio routing…')}
            </MenuItem>
          )}
          {geraeteWerkzeuge.includes('atem-labels') && (
            <MenuItem
              onClick={() => useUiStore.getState().openAtemDialog()}
              icon={<Icon icon={atemGesperrt ? Lock : Tag} size="sm" />}
              note={atemGesperrt ? t('lizenz.inPro', 'In Pro') : undefined}
            >
              {t('app.menu.tools.atemLabels', 'ATEM input labels…')}
            </MenuItem>
          )}
          {geraeteWerkzeuge.includes('videohub') && (
            <MenuItem
              onClick={() => useUiStore.getState().openVideohubExport()}
              icon={<Icon icon={hubGesperrt ? Lock : Shuffle} size="sm" />}
              note={hubGesperrt ? t('lizenz.inPro', 'In Pro') : undefined}
            >
              {t('app.menu.tools.videohub', 'Videohub routing / labels…')}
            </MenuItem>
          )}
          {geraeteWerkzeuge.includes('greengo') && (
            <MenuItem onClick={() => useUiStore.getState().openGreenGoExport()} icon={<Icon icon={Headphones} size="sm" />}>
              {t('app.menu.tools.greengo', 'GreenGo intercom…')}
            </MenuItem>
          )}
          {companion && (
            <MenuItem
              onClick={() => useUiStore.getState().setCompanionExportOpen(true)}
              icon={<Icon icon={LayoutGrid} size="sm" />}
              note={t('app.menu.tools.companion.note', 'Button pages for Bitfocus Companion from the plan')}
            >
              {t('app.menu.tools.companion', 'Companion buttons…')}
            </MenuItem>
          )}

        </Menu>

        <Menu label={t('app.menu.view', 'View')}>
          {/* #341 — Zoom-Aktionen + View-Toggles (Toolbar-redundant);
              Häkchen zeigt den aktuellen Zustand beim erneuten Öffnen. */}
          <MenuItem onClick={() => triggerCanvasFitView()} icon={<Icon icon={Maximize} size="sm" />}>
            {t('app.menu.view.fit', 'Fit to view')}
          </MenuItem>
          <MenuItem onClick={() => triggerCanvasResetZoom()} icon={<Icon icon={Scan} size="sm" />}>
            {t('app.menu.view.zoom100', 'Zoom 100 %')}
          </MenuItem>
          <MenuItem onClick={() => triggerCanvasZoomIn()} icon={<Icon icon={ZoomIn} size="sm" />}>
            {t('app.menu.view.zoomIn', 'Zoom in')}
          </MenuItem>
          <MenuItem onClick={() => triggerCanvasZoomOut()} icon={<Icon icon={ZoomOut} size="sm" />}>
            {t('app.menu.view.zoomOut', 'Zoom out')}
          </MenuItem>
          {/* #427 — Vollbild: Canvas ueber den ganzen Monitor (per OS-Maximize
              auch ueber mehrere Monitore strecken). Fullscreen-API. */}
          <MenuItem
            onClick={() => {
              try {
                if (document.fullscreenElement) void document.exitFullscreen?.()
                else void document.documentElement.requestFullscreen?.()
              } catch { /* ignore */ }
            }}
            icon={<Icon icon={Maximize2} size="sm" />}
          >
            {t('app.menu.view.fullscreen', 'Fullscreen')}
          </MenuItem>
          <MenuSep />
          {/* Design-Vertrag 2026-10: Auto · Hell · Dunkel, dieselbe Wahl wie
              der Umschalter in Einstellungen → Darstellung. */}
          <MenuItem
            onClick={() => setThemeChoice('auto')}
            icon={themeChoice === 'auto' ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.followSystem', 'Theme: follow system')}
          </MenuItem>
          <MenuItem
            onClick={() => setThemeChoice('light')}
            icon={themeChoice === 'light' ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.light', 'Light theme')}
          </MenuItem>
          <MenuItem
            onClick={() => setThemeChoice('dark')}
            icon={themeChoice === 'dark' ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.dark', 'Dark theme')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setSnapToGrid(!snapToGrid)}
            icon={snapToGrid ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.snap', 'Snap to grid')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setHideAllCableLabels(!hideAllCableLabels)}
            icon={hideAllCableLabels ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.hideLabels', 'Hide cable labels')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setKabelStraenge(!kabelStraenge)}
            icon={kabelStraenge ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.cableSnakes', 'Parallel cables as one strand')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setOffPageShowNames(!offPageShowNames)}
            icon={offPageShowNames ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.offPageNames', 'Show off-page names')}
          </MenuItem>
          <MenuItem
            onClick={() =>
              useUiStore.getState().setCableColorMode(cableColorMode === 'byLength' ? 'manual' : 'byLength')
            }
            icon={cableColorMode === 'byLength' ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.colorByLength', 'Color cables by length')}
          </MenuItem>
          <MenuItem
            onClick={() =>
              useUiStore.getState().setCableColorMode(cableColorMode === 'byLayer' ? 'manual' : 'byLayer')
            }
            icon={cableColorMode === 'byLayer' ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.colorByLayer', 'Color cables by discipline')}
          </MenuItem>
          <MenuItem
            onClick={() =>
              useUiStore.getState().setCableColorMode(cableColorMode === 'byVlan' ? 'manual' : 'byVlan')
            }
            icon={cableColorMode === 'byVlan' ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.colorByVlan', 'Color cables by VLAN (logical network)')}
          </MenuItem>
          <MenuSep />
          {/* ── Die beiden schwebenden Leisten (Nutzer-Meldung 2026-09-11) ──
              „Man muss ‚Gerät suchen' und die Leiste wo die Ebenen drauf
              stehen auch schliessen können und über das ‚Ansicht' Menü in
              der oberen Leiste auch wieder öffnen können."

              Sie stehen hier und nicht in den Einstellungen, weil sie
              dasselbe sind wie die Zeilen darunter und darüber: eine Sicht
              an- oder ausschalten. Das Häkchen ist dabei der eigentliche
              Dienst — eine geschlossene Leiste ist unsichtbar, und ohne
              Häkchen wüsste niemand, ob sie fehlt oder ob es sie nie gab. */}
          <MenuItem
            onClick={() => useUiStore.getState().setCanvasSearchVisible(!canvasSearchVisible)}
            icon={canvasSearchVisible ? <Icon icon={Check} size="sm" /> : null}
            shortcut={t('shortcut.ctrlF', 'Ctrl+F')}
          >
            {t('app.menu.view.canvasSearch', 'Find device')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setCanvasToolbarVisible(!canvasToolbarVisible)}
            icon={canvasToolbarVisible ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.canvasToolbar', 'Canvas toolbar')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().setAnnotationsPanelOpen(!annotationsPanelOpen)}
            icon={annotationsPanelOpen ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.annotations', 'Annotations panel')}
          </MenuItem>
          {/* Seit 2026-10-14 auch hier: in der Werkzeugleiste stehen beide nur
              noch unter „Mehr". */}
          <MenuItem
            onClick={() => useGrundrissUi.getState().setGrundrissPanel(!grundrissPanel)}
            icon={grundrissPanel ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.floorplan', 'Floor plan')}
          </MenuItem>
          <MenuItem
            onClick={() => useGrundrissUi.getState().setSymbolPanel(!symbolPanel)}
            icon={symbolPanel ? <Icon icon={Check} size="sm" /> : null}
          >
            {t('app.menu.view.symbols', 'Symbols')}
          </MenuItem>
        </Menu>

        <Menu label={t('app.menu.help', 'Help')}>
          <MenuItem
            onClick={() => window.dispatchEvent(new CustomEvent('cp:open-command-palette'))}
            icon={<Icon icon={Command} size="sm" />}
            shortcut={t('shortcut.ctrlK', 'Ctrl+K')}
          >
            {t('app.menu.help.commandPalette', 'Command palette…')}
          </MenuItem>
          <MenuItem
            onClick={() => window.dispatchEvent(new CustomEvent('cp:open-shortcuts-help'))}
            icon={<Icon icon={Keyboard} size="sm" />}
            shortcut="?"
          >
            {t('app.menu.help.shortcuts', 'Keyboard shortcuts…')}
          </MenuItem>
          <MenuItem
            onClick={() => window.dispatchEvent(new CustomEvent('cp:open-plan-question'))}
            icon={<Icon icon={MessageCircleQuestion} size="sm" />}
          >
            {t('app.menu.help.planQuestion', 'Ask AI about this plan…')}
          </MenuItem>
          {onOpenTour && (
            <MenuItem onClick={onOpenTour} icon={<Icon icon={Lightbulb} size="sm" />}>
              {t('app.menu.help.tour', 'Getting-started tour…')}
            </MenuItem>
          )}
          {hasDesktopBridge && (
            <MenuItem onClick={handleCheckUpdates} icon={<Icon icon={RefreshCw} size="sm" />}>
              {t('app.menu.help.checkUpdates', 'Check for updates…')}
            </MenuItem>
          )}
          <MenuItem
            onClick={() => useUiStore.getState().openAboutDialog()}
            icon={<Icon icon={Info} size="sm" />}
          >
            {t('app.menu.help.about', 'About LZ Cable Planner…')}
          </MenuItem>
          <MenuItem
            onClick={() => useUiStore.getState().openSettings('lizenz')}
            icon={<Icon icon={KeyRound} size="sm" />}
          >
            {t('app.menu.help.licence', 'Licence…')}
          </MenuItem>
        </Menu>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
        {projectName && (
          <button
            type="button"
            onClick={onEditProjectMeta}
            disabled={!onEditProjectMeta}
            className="group flex max-w-[42ch] items-center gap-1 truncate px-2 py-0.5 text-cp-text-bright hover:bg-cp-surface-2 hover:text-white disabled:cursor-default disabled:hover:bg-transparent"
            title={onEditProjectMeta ? t('app.editProjectMeta', 'Edit project metadata') : projectName}
          >
            <span className="truncate font-medium">{projectName}</span>
            {onEditProjectMeta && (
              <span className="text-cp-text-faint cp-hover-actions">
                <Icon icon={Pencil} size="xs" />
              </span>
            )}
          </button>
        )}

      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* AUF DEM TELEFON WEG (gemessen 2026-09-10, B-66). Die Kopfzeile ist
            40 px hoch und bricht nicht um; passt ihr Inhalt nicht, schiebt die
            linke Gruppe die rechte aus dem Bild — und dort steht der einzige
            Weg in die Einstellungen. Gemessen auf 390 px: mit deutschen
            Menue-Beschriftungen endete die rechte Gruppe bei Pixel 425.
            Undo/Redo sind hier NUR eine Abkuerzung: dieselben beiden Punkte
            stehen mitsamt Tastenkuerzel im Bearbeiten-Menue, das auf dem
            Telefon ohnehin der Weg ist. Zwei 28-px-Knoepfe, die keinen Finger
            tragen (Norm 44), gegen einen Einstellungen-Knopf, der ausserhalb
            des Bildes liegt — die Rechnung ist eindeutig.
            Erst ab `sm` (640 px) sind sie wieder da. */}
        <div className="hidden items-center border border-cp-border bg-cp-surface-1 sm:flex">
          <button
            type="button"
            onClick={() => projectHistory.undo()}
            disabled={!canUndo}
            title={t('app.undo', 'Undo (Ctrl+Z)')}
            aria-label={t('app.undo', 'Undo (Ctrl+Z)')}
            className="px-2 py-1 text-cp-text-bright hover:bg-cp-surface-2 disabled:cursor-not-allowed disabled:text-cp-text-dim disabled:hover:bg-transparent"
          >
            <Icon icon={Undo2} size="sm" />
          </button>
          <span className="h-4 w-px bg-cp-surface-4" aria-hidden="true" />
          <button
            type="button"
            onClick={() => projectHistory.redo()}
            disabled={!canRedo}
            title={t('app.redo', 'Redo (Ctrl+Y)')}
            aria-label={t('app.redo', 'Redo (Ctrl+Y)')}
            className="px-2 py-1 text-cp-text-bright hover:bg-cp-surface-2 disabled:cursor-not-allowed disabled:text-cp-text-dim disabled:hover:bg-transparent"
          >
            <Icon icon={Redo2} size="sm" />
          </button>
        </div>
        <SharedSyncPanel />
        <ThemeHeaderButton />
        {/* #906 — auch in der Browser-Fassung sichtbar. Dort fehlte der Knopf
            ganz, ohne dass irgendwo stand, warum; der Dialog sagt jetzt, dass
            der Weg die Desktop-App braucht. */}
        {mobileModule && (
          <button
            type="button"
            onClick={() => useUiStore.getState().openMobileShare()}
            className="inline-flex items-center gap-1 bg-cp-surface-2 px-2 py-1 text-cp-text hover:bg-cp-surface-4"
            aria-label={t('app.mobileShare.ariaLabel', 'Phone access')}
            title={t(
              'app.mobileShare.title',
              'Phone access: a small LAN server + QR code so a phone can open the mobile viewer.',
            )}
          >
            <Icon icon={Smartphone} size="sm" />
            {/* BESCHRIFTET 2026-09-07. Ein Telefon-Symbol allein sagt nicht,
                dass dahinter ein LAN-Server mit QR-Code steckt — das ist ein
                Feature, das man nicht findet, wenn man es nicht kennt. Genau
                dieselbe Form wie der Einstellungen-Knopf daneben: Wort ab
                `lg`, darunter nur das Symbol, damit die Kopfleiste auf
                schmalen Fenstern nicht bricht. */}
            <span className="hidden lg:inline">{t('app.mobileShare.ariaLabel', 'Phone access')}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1 bg-cp-surface-2 px-2 py-1 text-cp-text hover:bg-cp-surface-4"
          title={t('settings.title', 'Settings')}
        >
          <Icon icon={Settings} size="sm" />
          <span className="hidden lg:inline">{t('settings.title', 'Settings')}</span>
        </button>
      </div>
    </header>
  )
}

/* -------------------------------------------------------------------------- */
/*                            Tiny dropdown menu                              */
/* -------------------------------------------------------------------------- */

interface MenuProps {
  label: string
  children: React.ReactNode
}

const Menu = ({ label, children }: MenuProps) => {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  const knopf = useRef<HTMLButtonElement | null>(null)
  const klappe = useRef<HTMLDivElement | null>(null)
  /** Das Rechteck des angeklickten Titels — Ausgangspunkt der Klappe. */
  const [anker, setAnker] = useState<{ links: number; oben: number } | null>(null)

  useEffect(() => {
    if (!open) return
    const onDocClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    // ROLLEN FUEHRT NACH, GROESSE SCHLIESST (B-77). Die Menue-Gruppe rollt
    // auf schmalen Fenstern waagerecht, also bewegt sich der Titel — und die
    // Klappe haengt seit B-77 am Fenster und merkt das nicht von selbst.
    // Schliessen beim Rollen waere falsch: liegt ein Titel ausserhalb der
    // Leiste, rollt ein Klick sie erst dorthin, und das Rollereignis kommt
    // NACH dem Klick. Im `multicam-planner` ging die Klappe damit auf und
    // sofort wieder zu (gemessen bei 390 px).
    const nachfuehren = () => {
      const r = knopf.current?.getBoundingClientRect()
      if (r) setAnker({ links: r.left, oben: r.bottom + 4 })
    }
    const zu = () => setOpen(false)
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', zu)
    window.addEventListener('scroll', nachfuehren, true)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', zu)
      window.removeEventListener('scroll', nachfuehren, true)
    }
  }, [open])

  // B-77 — DIE KLAPPE HAENGT AM FENSTER, NICHT AN DER LEISTE.
  //
  // Sie war ein `absolute`-Kind der Kopfzeile. Solange nichts abschneidet,
  // faellt das nicht auf; sobald ein Vorfahr rollt, ist die Klappe weg. Im
  // `light-planner` ist genau das passiert: ein `overflow: hidden`, das die
  // Kopfzeile einzeilig halten sollte, machte aus einer 250 x 505 px grossen
  // Datei-Klappe eine mit 0 px sichtbarer Flaeche — vier Menues, kein
  // einziges ging auf.
  //
  // Gemessen wird NACH dem Einhaengen: die Breite haengt am laengsten
  // Eintrag und ist auf Deutsch eine andere als auf Englisch.
  useLayoutEffect(() => {
    const el = klappe.current
    if (!el || !anker) return
    const r = el.getBoundingClientRect()
    const rand = 8
    const links = Math.max(rand, Math.min(anker.links, window.innerWidth - rand - r.width))
    const oben = Math.max(rand, Math.min(anker.oben, window.innerHeight - rand - r.height))
    el.style.left = `${links}px`
    el.style.top = `${oben}px`
  }, [anker, open])

  // #461 — Tastatur-Navigation im offenen Menue: beim Oeffnen ersten Eintrag
  // fokussieren, Pfeile/Home/End bewegen den Fokus zwischen den menuitems.
  useEffect(() => {
    if (!open || !ref.current) return
    ref.current.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus()
  }, [open])

  const moveFocus = (dir: 1 | -1 | 'first' | 'last'): void => {
    const items = Array.from(
      ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [],
    )
    if (items.length === 0) return
    const cur = items.findIndex((el) => el === document.activeElement)
    const next =
      dir === 'first'
        ? 0
        : dir === 'last'
          ? items.length - 1
          : cur < 0
            ? dir === 1
              ? 0
              : items.length - 1
            : (cur + dir + items.length) % items.length
    items[next]?.focus()
  }
  const onMenuKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveFocus(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(-1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      moveFocus('first')
    } else if (event.key === 'End') {
      event.preventDefault()
      moveFocus('last')
    }
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        ref={knopf}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setAnker({ links: r.left, oben: r.bottom + 4 })
          setOpen((v) => !v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        /* `px-1` unter `sm`, `px-2` darueber (B-66, gemessen 2026-09-10).
           Die Kopfzeile bricht nicht um; was nicht hineinpasst, schiebt die
           rechte Gruppe aus dem Bild, und dort steht der Einstellungen-Knopf.
           Fuenf Menues mal 8 Pixel sind 40 Pixel — auf Deutsch fehlten 11.
           Die Schrift bleibt gleich gross: schmaler wird der Abstand, nicht
           das Wort. Ob es reicht, ist keine Meinung — `mobil:check` misst es
           in JEDER ausgelieferten Sprache. */
        /* `inline-flex items-center` und nicht nur Polsterung (B-77): seit der
           Knopf 32 px hoch ist, hat sein Inhalt Platz fuer eine zweite Zeile
           — und weil er in einer schrumpfenden Reihe steht, NAHM er sie sich.
           Gemessen: aus 46 x 26 px wurden 36 x 37 px, das Zeichen stand unter
           dem Wort, und die Kopfzeile war 5 px zu hoch. Eine Flex-Zeile bricht
           nicht um; nebenbei ist es dieselbe Bauart wie in den anderen vier
           Apps. */
        className={` inline-flex items-center px-1 py-1 text-cp-text-bright hover:bg-cp-surface-2 sm:px-2 ${open ? 'bg-cp-surface-2' : ''}`}
      >
        {label}
        <Icon icon={ChevronDown} size={11} className="ml-1 text-cp-text-muted" />
      </button>
      {open && (
        <div
          onClick={() => setOpen(false)}
          onKeyDown={onMenuKeyDown}
          /* GEDECKELT 2026-09-07. Gemessen im laufenden Fenster: das
             Werkzeuge-Menue ist 823 px hoch und blieb 823 px hoch auch in
             einem 800 px hohen Fenster — die letzten Eintraege („Stage-Plot",
             „Equipment aus CSV importieren") standen auf jedem Laptop-Schirm
             unter dem Fensterrand und waren nicht anklickbar. Dieselbe Sorte
             Fehler wie die zwei Register, die aus der Bibliothek fielen:
             ein Menuepunkt, den es fuer den Nutzer nicht gibt. */
          ref={klappe}
          /* `max-w-[calc(100vw-1rem)]` (B-77): das Werkzeuge-Menue ist mit
             deutschen Beschriftungen 421 px breit und passte damit NICHT in
             ein 390-px-Fenster — 39 px hingen rechts heraus, und dort stehen
             die Tastenkuerzel. Die Hoehe war seit 2026-09-07 gedeckelt, die
             Breite nicht; gemessen hat es erst der Lauf, der die Klappe
             oeffnet. Ein Deckel, den es nur in einer Richtung gibt, ist ein
             halber. */
          className="fixed left-0 top-0 z-50 max-h-[calc(100vh-3.5rem)] min-w-[14rem] max-w-[calc(100vw-1rem)] overflow-y-auto border border-[var(--cp-border)] bg-[var(--cp-surface-1)] py-1"
          role="menu"
        >
          {children}
        </div>
      )}
    </div>
  )
}

interface MenuItemProps {
  onClick?: () => void
  icon?: React.ReactNode
  shortcut?: string
  disabled?: boolean
  /**
   * Zweite Zeile: WAS PASSIERT, wenn man klickt.
   *
   * Nutzer-Rueckmeldung 2026-09-07: „man erkennt nicht auf den ersten Blick
   * was jedes Element das man anklickt verursacht." Bei einem Menuepunkt
   * hilft kein Tooltip — man liest die Liste, waehlt und klickt; ein
   * Hinweis, der erst nach Zeigen und Warten erscheint, kommt zu spaet.
   *
   * NUR WO DER NAME ES NICHT SAGT. „Bandbreite berechnen…" braucht keine
   * Erklaerung; „Plan-Check…", „Rack-Builder…" und „Stage-Plot (SVG)…"
   * schon. Eine Zeile an JEDEM Punkt machte das Menue doppelt so hoch und
   * damit wieder unlesbar — die Zeile ist ein Mittel gegen Unklarheit, kein
   * Schmuck.
   */
  note?: string
  children: React.ReactNode
}

const MenuItem = ({ onClick, icon, shortcut, disabled, note, children }: MenuItemProps) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-cp-xs text-cp-text-bright hover:bg-cp-surface-4/70 disabled:cursor-not-allowed disabled:text-[var(--cp-text-faint)] disabled:hover:bg-transparent"
      role="menuitem"
    >
      <span className="inline-flex w-4 shrink-0 items-center justify-center text-[var(--cp-text-muted)]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {note && (
          <span className="block truncate text-cp-xs text-[var(--cp-text-faint)]">{note}</span>
        )}
      </span>
      {shortcut && (
        <span className="ml-3 shrink-0 text-cp-xs tracking-wide text-[var(--cp-text-faint)]">
          {shortcut}
        </span>
      )}
    </button>
  )
}

const MenuSep = () => <div className="my-1 border-t border-cp-border" />

/** Kleiner, nicht-interaktiver Gruppen-Titel innerhalb eines Menüs. Gliedert
 *  lange Menüs (z. B. Werkzeuge) optisch, ohne echte Flyout-Submenüs. */
const MenuSectionHeader = ({ children }: { children: React.ReactNode }) => (
  <div className="px-3 pb-0.5 pt-1.5 text-cp-xs font-semibold text-[var(--cp-text-faint)] select-none">
    {children}
  </div>
)
