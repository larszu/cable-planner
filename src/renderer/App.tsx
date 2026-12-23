import { hasDrops, type LoadDropKind, type LoadDropReason } from './types/loadReport'
import { richtungsWiderspruch } from './lib/connectionDirection'
import { hasMobileDrops } from './types/mobileReport'
import { v4 as uuidv4 } from 'uuid'
import { beantworteWerkzeug } from './lib/mcpWerkzeuge'
import { MCP_SCHREIBWERKZEUGE } from './lib/mcpSchreiben'
import { KI_BEARBEITUNGS_WERKZEUGE, beantworteKiBearbeitung } from './lib/kiVorschlag'
import { uiBefehl } from './lib/mcpBedienung'
import { useEffect, useMemo, useRef, useState, Suspense } from 'react'
import { lazyMitWiederholung } from './lib/lazyMitWiederholung'
import { useIsNarrow } from './hooks/useBreakpoint'
import { CanvasArea } from './components/Canvas/CanvasArea'
import { Innenansicht } from './components/Canvas/Innenansicht/Innenansicht'
import { CableDialog } from './components/Cable/CableDialog'
import { CUSTOM_CABLE_SPEC_ID, makeCustomCableSpec } from './components/Cable/customCableSpec'
import { getEquipmentById } from './lib/equipmentSelectors'
import { LibraryPanel } from './components/Library/LibraryPanel'
import { MenuBar } from './components/Layout/MenuBar'
import { StatusBar } from './components/Layout/StatusBar'
import { PropertiesPanel } from './components/Properties/PropertiesPanel'
import { RentmanImportDialog } from './components/Rentman/RentmanImportDialog'
import { NetboxImportDialog } from './components/Netbox/NetboxImportDialog'
import { GraphmlImportDialog } from './components/Import/GraphmlImportDialog'
import { RentmanCableExportDialog } from './components/Rentman/RentmanCableExportDialog'
import { OnboardingTour } from './components/Onboarding/OnboardingTour'
import { hasSeenTour } from './components/Onboarding/onboardingState'
import { SettingsDialog } from './components/Settings/SettingsDialog'
import { VideohubExportDialog } from './components/Export/VideohubExportDialog'
import { CompanionExportDialog } from './components/Export/CompanionExportDialog'
import { CameraMultiviewDialog } from './components/Camera/CameraMultiviewDialog'
import { GreenGoExportDialog } from './components/Export/GreenGoExportDialog'
import { RegieSignaleDialog } from './components/Export/RegieSignaleDialog'
import { AtemDialog } from './components/Atem/AtemDialog'
import { MultiviewerLayoutView } from './components/Atem/MultiviewerLayoutView'
import { AtemMvConfigDialog } from './components/Atem/AtemMvConfigDialog'
import { AtemAudioRouterDialog } from './components/Atem/AtemAudioRouterDialog'
import { DrumMicingDialog } from './components/DrumMicing/DrumMicingDialog'
import { WirelessRigDialog } from './components/Wireless/WirelessRigDialog'
import { RundownDialog } from './components/Rundown/RundownDialog'
import { SurveyDialog } from './components/Survey/SurveyDialog'
import { FotoAnsicht } from './components/Properties/sections/FotoAnsicht'
import { DokumenteDialog } from './components/Export/DokumenteDialog'
import { LocationBomDialog } from './components/Project/LocationBomDialog'

import { CableContextMenu } from './components/Canvas/CableContextMenu'
import { ScopeDialogHost } from './components/Scopes/ScopesLazy'
import { LayerVisibilityChips } from './components/Canvas/LayerVisibilityChips'
import { ExportDialog } from './components/Export/ExportDialog'
import { AnnotationsPanel } from './components/Annotations/AnnotationsPanel'
import { GrundrissPanel } from './components/Grundriss/GrundrissPanel'
import { SymbolPanel } from './components/Grundriss/SymbolPanel'

// v7.9.3 — Hook-Wrapper damit das Annotations-Panel auf
// uiStore.annotationsPanelOpen reagiert. Direkt im JSX würde
// useUiStore.getState() nur beim ersten Render gelesen.
/**
 * Three.js kostet ~26 MB im node_modules und landet geanschlusst im Haupt-Chunk.
 * `CLAUDE.md` verspricht dagegen: "Three.js nur in `components/Rack/` --
 * Imports ausserhalb ziehen ~600 KB in den Hauptbundle."
 *
 * Das Versprechen hielt nicht, und zwar unabhaengig von der Import-Regel: der
 * Rack-Dialog wurde hier STATISCH importiert und unbedingt gerendert (er gibt
 * intern `null` zurueck, solange er zu ist). Damit lag Three im Haupt-Chunk,
 * auch wenn kein einziger Import ausserhalb von `Rack/` stand.
 *
 * Jetzt wird er nur gemountet, wenn er offen ist, und per `lazy` nachgeladen.
 * Der Fallback ist `null`: der Dialog erscheint einen Wimpernschlag spaeter,
 * und zwar erst, wenn ihn jemand oeffnet.
 */
const RackEditorDialog = lazyMitWiederholung(
  () => import('./components/Rack/RackEditorDialog').then((m) => ({ default: m.RackEditorDialog })),
  { schliessen: () => useUiStore.getState().closeRackEditor() },
)
/** #916 — dritter Eintritt nach `Rack/`, genauso lazy und nur offen gemountet. */
const HausDialog = lazyMitWiederholung(
  () => import('./components/Haus/HausDialog').then((m) => ({ default: m.HausDialog })),
  { schliessen: () => useUiStore.getState().closeHausDialog() },
)
const Gebaeude3DDialog = lazyMitWiederholung(
  () => import('./components/Rack/Gebaeude3DDialog').then((m) => ({ default: m.Gebaeude3DDialog })),
  { schliessen: () => useUiStore.getState().closeGebaeude3d() },
)

const AnnotationsPanelHost = () => {
  const open = useUiStore((s) => s.annotationsPanelOpen)
  const setOpen = useUiStore((s) => s.setAnnotationsPanelOpen)
  return <AnnotationsPanel open={open} onClose={() => setOpen(false)} />
}
import { MobileShareDialog } from './components/MobileShare/MobileShareDialog'
import { CloudDialog } from './components/Cloud/CloudDialog'
import { AboutDialog } from './components/About/AboutDialog'
import { PatchListDialog } from './components/Patch/PatchListDialog'
import { GeraeteDatenblattHost } from './components/Properties/GeraeteDatenblattDialog'
import { InstallationDocsDialog } from './components/Export/InstallationDocsDialog'
import { BandwidthCalculatorDialog, PowerCalculatorDialog } from './components/Calculators/CalculatorsDialog'
import { RecordingStorageCalculatorDialog } from './components/Calculators/RecordingStorageCalculatorDialog'
import { ProjectionCalculatorDialog } from './components/Calculators/ProjectionCalculatorDialog'
import { BulkConnectDialog } from './components/Canvas/BulkConnectDialog'
import { AnalysisDialog } from './components/Analysis/AnalysisDialog'
import { DeliveryDialog } from './components/Delivery/DeliveryDialog'
import { AdernDialog } from './components/Power/AdernDialog'
import { BerichtEditorDialog } from './components/Export/BerichtEditorDialog'
import { FrontplattenDialog } from './components/Panel/FrontplattenDialog'
import { LedWallDialog } from './components/Project/LedWallDialog'
import { OscEmpfangPanel } from './components/ShowControl/OscEmpfangPanel'
import { ReconcileDialog } from './components/Network/ReconcileDialog'
import { setStreamKeyDropper } from './store/slices/deliverySlice'
import { PlanCheckPanel } from './components/Analysis/PlanCheckPanel'
import { InventoryDialog } from './lager/index'
import { ShortcutsHelp } from './components/Layout/ShortcutsHelp'
import { CommandPalette } from './components/Layout/CommandPalette'
import { RevisionsDialog } from './components/Project/RevisionsDialog'
import { UmbauBar } from './components/Project/UmbauBar'
import { UmbauDialog } from './components/Project/UmbauDialog'
import { AiPlanGenDialog } from './components/Project/AiPlanGenDialog'
import { KiVorschlagDialog } from './components/Project/KiVorschlagDialog'
import { PlanFrageDialog } from './components/Help/PlanFrageDialog'
import { CsvImportDialog } from './components/Import/CsvImportDialog'
import { ErpAbgleichDialog } from './components/Import/ErpAbgleichDialog'
import { GdtfMvrImportDialog } from './components/Import/GdtfMvrImportDialog'
import { IfcImportDialog } from './components/Import/IfcImportDialog'
import { Toast } from './components/shared/Toast'
import { NotizenDialog } from './components/Notizen/NotizenDialog'
import { TemplatesDialog } from './components/Project/TemplatesDialog'
import { ProjectMetaDialog } from './components/Project/ProjectMetaDialog'
import { CableBomDialog } from './components/Project/CableBomDialog'
import { PlanCompareDialog } from './components/Project/PlanCompareDialog'
import { DocumentLogDialog } from './components/Project/DocumentLogDialog'
import { StartDialog } from './components/Onboarding/StartDialog'
import { Splitter } from './components/Layout/Splitter'
import { useProject } from './hooks/useProject'
import { cablePlannerApi, hasDesktopBridge } from './lib/bridge'
import { exportCanvasToPdf, exportCanvasToPdfBytes, exportCanvasToPdfJeEbene } from './lib/exportPdf'
import { LAYER_STYLES, STANDARD_LAYERS, countCablesByLayer } from './lib/cableLayers'
import { stampForPlan } from './lib/documentStamp'
import { recordEmission } from './lib/documentLog'
import { exportCanvasToPdfVector } from './lib/exportPdfVector'
import { printPdfBlob } from './lib/printPdfBlob'
import { exportCanvasToImage } from './lib/exportImage'
import { exportProjectToDxf } from './lib/exportDxf'
import { downloadBlob } from './lib/downloadBlob'
import { buildExportFilename } from './lib/exportFilename'
import { connectorToCableType } from './lib/cableInheritance'
import { routeCable, triggerCanvasFitView, triggerCanvasSelectAll } from './lib/canvasViewport'
import { useProjectStore } from './store/projectStore'
import {
  scanLibraryFolder,
  markDeviceSynced,
  markGroupSynced,
  findOutdatedEquipment,
  stampDeviceLibraryRef,
  stampGroupLibraryRef,
  detectFolderDeletions,
  pushMissingItemsToFolder,
} from './lib/librarySync'
import { useUndoRedoShortcuts, projectHistory } from './store/projectHistory'
import { useSettingsStore } from './store/settingsStore'
import { useUiStore } from './store/uiStore'
import { useCollabStore } from './store/collabStore'
import { useHotkeys } from './lib/hotkeys'
import type { Cable } from './types/cable'
import { ALL_CONNECTOR_TYPES } from './types/equipment'
import type { ConnectorType, EquipmentItem, Port } from './types/equipment'
import type { ProjectMetadata } from './types/project'
import {
  ALL_SIGNAL_STANDARDS,
  cableCatalog,
  pickHighestSdiStandard,
  type CableSpec,
  type SignalStandard,
} from './types/cableSpec'
import { confirmDialog } from './lib/confirmDialog'
import { consumeInviteFromUrl } from './lib/collabInvite'
import { promptDialog } from './lib/promptDialog'
import { infoDialog } from './lib/infoDialog'
import { AlertTriangle } from 'lucide-react'
import { useTranslation, format } from './lib/i18n'
import { crewCalendar } from './lib/crewCalendar'
import { patternSharePlanJson } from './lib/patternSharePlan'
import { istPatternObservation } from './types/patternCheck'
import { usePatternStore } from './store/patternStore'
import { Icon } from './components/shared/Icon'
import { cableTouches } from './lib/portOccupancy'
import { endenAusKabeltyp } from './lib/kabelEnden'
import { useLabelFollowSync } from './components/Properties/sections/useLabelFollowSync'
import { BodyPortal } from './components/shared/BodyPortal'
import { DialogActions, ModalShell } from './components/shared/ModalShell'
import { Button } from './components/shared/Button'
import { darfNeuAnlegen, merkeNeuAngelegt } from './lib/lizenz'
import { proSatz, zeigeProHinweis } from './lib/proHinweis'
import { istGesperrt } from './lib/lizenz'
import { ProSchranke } from './components/shared/ProSchloss'

// ───────────────────────────────────────────────────────────────────────────
// ADR-005, Regel 3 — die Beschriftung des Ladeberichts.
//
// Hier stand eine Kette aus zwoelf verschachtelten Ternaeroperatoren, deren
// LETZTER Zweig „Signalquelle" war. Das machte den Fall-Through zum Default:
// Wer eine neue Sorte an `LoadDropKind` haengte und diese Kette vergass, bekam
// keinen Fehler, sondern eine Zeile, die den Nutzer die FALSCHE Sorte
// Datensatz in seiner Datei suchen laesst. Genau davor warnte der Kommentar an
// der Kette — und die Kette selbst war die Bauform, die es zulaesst.
//
// Jetzt eine Tabelle mit `satisfies Record<LoadDropKind, …>`: eine neue Sorte
// ohne Beschriftung ist ein Typfehler, kein stiller Fehlgriff.
// ───────────────────────────────────────────────────────────────────────────

type Uebersetzer = (key: string, fallback?: string) => string

const DROP_ART: Record<LoadDropKind, [key: string, de: string]> = {
  'source-identity': ['app.loadReport.sourceIdentity', 'Signalquelle'],
  'delivery-destination': ['app.loadReport.deliveryDestination', 'Ausspielziel'],
  'venue-answer': ['app.loadReport.venueAnswer', 'Answer from the venue IT'],
  'multicast-assignment': ['app.loadReport.multicastAssignment', 'Multicast-Vergabe'],
  'fallback-rule': ['app.loadReport.fallbackRule', 'Ausweich-Regel'],
  'metadata-override': [
    'app.loadReport.metadataOverride',
    'Deviation from the event details',
  ],
  'transmission-event': ['app.loadReport.transmissionEvent', 'Entry in the transmission log'],
  'cost-line': ['app.loadReport.costLine', 'Kostenposition'],
  'crew-entry': ['app.loadReport.crewEntry', 'Entry on the crew sheet'],
  'tally-position': ['app.loadReport.tallyPosition', 'Tally-Position'],
  'address-range': ['app.loadReport.addressRange', 'Adressbereich'],
  'equipment-circuit': ['app.loadReport.equipmentCircuit', 'Circuit role of a device'],
  'equipment-adapter': ['app.loadReport.equipmentAdapter', 'Adapter details of a device'],
  'farbnorm': ['app.loadReport.farbnorm', 'Colour standard without a stated origin'],
  'faser': ['app.loadReport.faser', 'Fibre without a usable position in the socket'],
  'polaritaetsnorm': ['app.loadReport.polaritaetsnorm', 'Polarity method without a stated origin'],
  'berichtsvorlage': ['app.loadReport.berichtsvorlage', 'Report template without a name or a list'],
  'ausschnitt': ['app.loadReport.ausschnitt', 'Cutout size that is not a positive number'],
  'frontplatte': ['app.loadReport.frontplatte', 'Faceplate of an unknown kind'],
  'mcp-log': ['app.loadReport.mcpLog', 'MCP trace line without a timestamp'],
  'anschlussListe': ['app.loadReport.anschlussListe', 'Wire bundle'],
  'ader': ['app.loadReport.ader', 'Conductor details of a cable'],
  'senkenprofil': ['app.loadReport.senkenprofil', 'Sink profile without a stated origin'],
  'pattern-check': ['app.loadReport.patternCheck', 'Visual check from the test-pattern walk'],
  'hub-switch': ['app.loadReport.hubSwitch', 'Switching action on a router'],
  'crosspoint': ['app.loadReport.crosspoint', 'Row of the planned routing'],
  'cable-stock': ['app.loadReport.cableStock', 'Stock length of a cable type'],
  'led-wall': ['app.loadReport.ledWall', 'LED wall or panel type'],
  'foto': ['app.loadReport.foto', 'Photo'],
  'notiz': ['app.loadReport.notiz', 'Note'],
} satisfies Record<LoadDropKind, [string, string]>

const DROP_GRUND: Record<LoadDropReason, [key: string, de: string]> = {
  'missing-required': ['app.loadReport.missingRequired', 'Pflichtfeld fehlt (Name)'],
  'duplicate-id': ['app.loadReport.duplicateId', 'duplicate id, the first entry wins'],
  'dangling-ref': [
    'app.loadReport.danglingRef',
    'the reference points nowhere — its target was deleted',
  ],
  'invalid-value': [
    'app.loadReport.unknownValue',
    'unknown value — the file probably comes from a different version',
  ],
} satisfies Record<LoadDropReason, [string, string]>

const dropArtLabel = (t: Uebersetzer, kind: LoadDropKind): string => t(...DROP_ART[kind])
const dropGrundLabel = (t: Uebersetzer, reason: LoadDropReason): string =>
  t(...DROP_GRUND[reason])


export default function App() {
  const t = useTranslation()
  const project = useProjectStore((state) => state.project)
  // ADR-005 — Bericht ueber den letzten Ladevorgang (was nicht mitkam).
  const lastLoadReport = useProjectStore((s) => s.lastLoadReport)
  const dismissLoadReport = useProjectStore((s) => s.dismissLoadReport)
  const lastMobileDrop = useProjectStore((s) => s.lastMobileDrop)
  const dismissMobileDrop = useProjectStore((s) => s.dismissMobileDrop)
  const inventoryOpen = useUiStore((state) => state.inventory.open)
  const canvasTheme = useUiStore((state) => state.canvasTheme)
  const followSystemTheme = useUiStore((state) => state.followSystemTheme)
  const setCanvasTheme = useUiStore((state) => state.setCanvasTheme)
  const language = useUiStore((state) => state.language)
  // v7.7.1 — exporters now read the live canvas-background settings so the
  // exported PDF / PNG / JPEG matches what the user sees on the canvas.
  const exportBgVariant = useUiStore((state) => state.bgVariant)
  const exportBgOpacity = useUiStore((state) => state.bgOpacity)
  const exportGridSize = useUiStore((state) => state.gridSize)
  const exportCustomPalette = useUiStore((state) => state.customPalette)
  const showCableDialog = useProjectStore((state) => state.showCableDialog)
  const pendingConnection = useProjectStore((state) => state.pendingConnection)
  const createCableFromPending = useProjectStore((state) => state.createCableFromPending)
  const closeCableDialog = useProjectStore((state) => state.closeCableDialog)
  // #294 — Port-Konflikt-Dialog.
  const portConflict = useProjectStore((state) => state.portConflict)
  const resolvePortConflictByReplace = useProjectStore((state) => state.resolvePortConflictByReplace)
  const cancelPortConflict = useProjectStore((state) => state.cancelPortConflict)
  const hasToken = useSettingsStore((state) => state.hasToken)
  const setHasToken = useSettingsStore((state) => state.setHasToken)
  const propertiesCollapsed = useUiStore((state) => state.propertiesCollapsed)
  const libraryCollapsed = useUiStore((state) => state.libraryCollapsed)
  const libraryFloating = useUiStore((state) => state.libraryFloating)
  const propertiesFloating = useUiStore((state) => state.propertiesFloating)
  // #427 — Panels in separates OS-Fenster ausgelagert → Spalte verschwindet.
  const libraryPoppedOut = useUiStore((state) => state.libraryPoppedOut)
  const propertiesPoppedOut = useUiStore((state) => state.propertiesPoppedOut)
  const libraryHidden = libraryFloating || libraryPoppedOut
  const propertiesHidden = propertiesFloating || propertiesPoppedOut
  const libraryWidth = useUiStore((state) => state.libraryWidth)
  const propertiesWidth = useUiStore((state) => state.propertiesWidth)
  const setLibraryWidth = useUiStore((state) => state.setLibraryWidth)
  const setPropertiesWidth = useUiStore((state) => state.setPropertiesWidth)
  const setLibraryCollapsed = useUiStore((state) => state.setLibraryCollapsed)
  const setPropertiesCollapsed = useUiStore((state) => state.setPropertiesCollapsed)
  const videohubExport = useUiStore((state) => state.videohubExport)
  const closeVideohubExport = useUiStore((state) => state.closeVideohubExport)
  const cameraMultiview = useUiStore((state) => state.cameraMultiview)
  const closeCameraMultiview = useUiStore((state) => state.closeCameraMultiview)
  const greengoExport = useUiStore((state) => state.greengoExport)
  const closeGreenGoExport = useUiStore((state) => state.closeGreenGoExport)
  const regieSignaleOpen = useUiStore((state) => state.regieSignaleOpen)
  const setRegieSignaleOpen = useUiStore((state) => state.setRegieSignaleOpen)
  const cableEdit = useUiStore((state) => state.cableEdit)
  const closeCableEdit = useUiStore((state) => state.closeCableEdit)
  const updateCable = useProjectStore((state) => state.updateCable)
  const atemDialog = useUiStore((state) => state.atemDialog)
  const closeAtemDialog = useUiStore((state) => state.closeAtemDialog)
  const atemMvLayout = useUiStore((state) => state.atemMvLayout)
  const closeAtemMvLayout = useUiStore((state) => state.closeAtemMvLayout)
  const {
    newProject,
    openProject,
    openLaunchFile,
    applyOpenedProject,
    saveProject,
    saveProjectAs,
    refreshRecent,
  } = useProject()
  const settingsOpen = useUiStore((s) => s.settingsOpen)
  // Nur der Offen-Zustand: der Rack-Dialog (und mit ihm Three.js) wird erst
  // gemountet und nachgeladen, wenn ihn jemand oeffnet.
  const rackEditorOpen = useUiStore((s) => s.rackEditor.open)
  const gebaeude3dOpen = useUiStore((s) => s.gebaeude3dOpen)
  const hausDialogOpen = useUiStore((s) => s.hausDialogOpen)
  const settingsSection = useUiStore((s) => s.settingsSection)
  const setSettingsOpen = (open: boolean) =>
    open ? useUiStore.getState().openSettings() : useUiStore.getState().closeSettings()
  const rentmanImport = useUiStore((state) => state.rentmanImport)
  const closeRentmanImport = useUiStore((state) => state.closeRentmanImport)
  const netboxImport = useUiStore((state) => state.netboxImport)
  const closeNetboxImport = useUiStore((state) => state.closeNetboxImport)
  const rentmanCableExport = useUiStore((state) => state.rentmanCableExport)
  const openRentmanCableExport = useUiStore((state) => state.openRentmanCableExport)
  const closeRentmanCableExport = useUiStore((state) => state.closeRentmanCableExport)
  const [metaDialog, setMetaDialog] = useState<{ mode: 'new' | 'edit'; discardWarning?: boolean } | null>(null)
  const [cableBomOpen, setCableBomOpen] = useState(false)
  const [planCompareOpen, setPlanCompareOpen] = useState(false)
  const [documentLogOpen, setDocumentLogOpen] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [pdfExportOpen, setPdfExportOpen] = useState(false)
  const [pdfTheme, setPdfTheme] = useState<'dark' | 'light'>('light')
  // v7.9.97 — Beta-Option: Vektor-PDF statt Raster. Aus per Default,
  // damit alle bestehenden Workflows unveraendert weiterlaufen.
  const [pdfVectorMode, setPdfVectorMode] = useState(false)
  // v7.9.0 / Issue #110 — unified export dialog
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [graphmlImportOpen, setGraphmlImportOpen] = useState(false)
  const pdfExportThemeOverride = useUiStore((state) => state.pdfExportThemeOverride)
  const setPdfExportThemeOverride = useUiStore((state) => state.setPdfExportThemeOverride)
  const setPdfExportMonochrome = useUiStore((state) => state.setPdfExportMonochrome)
  // v7.9.62 — Progress-State für die PDF-Export-Phasen damit der User
  // sieht dass der Export läuft (war vorher silent → wirkte "ewig hängend").
  const [pdfProgress, setPdfProgress] = useState<{
    active: boolean
    phase?: string
    detail?: string
  }>({ active: false })

  useLabelFollowSync()

  useEffect(() => {
    document.documentElement.dataset.theme = pdfExportThemeOverride ?? canvasTheme
  }, [canvasTheme, pdfExportThemeOverride])

  // Initiative 9 — wer den Stream-Key eines geloeschten Ausspielziels aus dem
  // Schluesselbund nimmt. Der Store kann kein IPC; ohne diese Verdrahtung
  // ueberlebte der Key des Kunden das Projekt an einer Stelle, an der ihn
  // niemand mehr sucht.
  useEffect(() => {
    setStreamKeyDropper((id) => {
      void cablePlannerApi.streamKey.delete(id).catch(() => {})
    })
    return () => setStreamKeyDropper(null)
  }, [])

  // #516 — Per Einladungs-Link geöffnet (…#join=…)? Raum/Modus/Signaling/
  // Passwort vorbefüllen und nach Rückfrage der Session beitreten (Host-Plan
  // übernehmen). Läuft genau einmal (consumeInviteFromUrl ist idempotent).
  useEffect(() => {
    const invite = consumeInviteFromUrl()
    if (!invite) return
    void (async () => {
      const c = useCollabStore.getState()
      c.setMode(invite.mode)
      c.setRoom(invite.room)
      if (invite.signaling !== undefined) c.setSignaling(invite.signaling)
      if (invite.password !== undefined) c.setPassword(invite.password)
      const ok = await confirmDialog(
        format(
          t(
            'collab.invite.joinConfirm',
            'Join live session “{room}”? Your current plan will be replaced by the host’s.',
          ),
          { room: invite.host ? `${invite.room} · ${invite.host}` : invite.room },
        ),
        { okLabel: t('collab.discover.join', 'Join') },
      )
      if (!ok) return
      await useCollabStore.getState().start({ adopt: true })
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // #453 — optional dem OS-Theme folgen (prefers-color-scheme). Wenn aktiv,
  // spiegelt canvasTheme die Systemeinstellung und reagiert live auf Wechsel.
  useEffect(() => {
    if (!followSystemTheme) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => setCanvasTheme(mq.matches ? 'dark' : 'light')
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [followSystemTheme, setCanvasTheme])

  // #444 — Seiten-Panels auf schmalen Fenstern (< lg / 1024px) automatisch
  // einklappen. Reagiert NUR auf das Überschreiten der Schwelle (nicht
  // laufend), damit der manuelle Ein-/Ausklapp-Button im schmalen Modus
  // weiter funktioniert. Beim Verbreitern klappen wir nur das wieder aus,
  // was wir selbst eingeklappt haben — vom User manuell Eingeklapptes
  // bleibt unangetastet. Floating-Panels sind nie betroffen.
  const isNarrow = useIsNarrow()
  // ─── WARUM HIER `false` UND NICHT `isNarrow` STEHT ────────────────────
  //
  // Bis zum 2026-09-10 stand hier `useRef(isNarrow)`. Zusammen mit dem
  // `if (isNarrow === prevNarrowRef.current) return` weiter unten hiess das:
  // die Einklappung greift NUR beim Ueberschreiten der Schwelle — und beim
  // ersten Rendern gibt es kein Ueberschreiten. Wer das Fenster auf dem
  // Schreibtisch schmal zog, sah die Panels zusammenklappen; wer die Seite
  // auf einem Telefon OEFFNETE, sah sie nicht.
  //
  // GEMESSEN (390x844, GitHub-Seite): das Haupt-Raster stand auf
  // 129px Bibliothek | 125px Plan | 129px Eigenschaften. Der Plan war der
  // schmalste Teil der Planungs-App, und die Kopfzeile der Eigenschaften
  // ragte 17px ueber den rechten Rand hinaus.
  //
  // `false` als Startwert heisst: „zuletzt war es breit". Laedt die Seite
  // schmal, ist das ein Uebergang und die Panels klappen ein. Laedt sie
  // breit, ist es keiner und es passiert nichts — genau wie vorher.
  const prevNarrowRef = useRef(false)
  const autoCollapsedRef = useRef({ library: false, properties: false })
  useEffect(() => {
    if (isNarrow === prevNarrowRef.current) return
    prevNarrowRef.current = isNarrow
    if (isNarrow) {
      if (!libraryCollapsed && !libraryFloating) {
        autoCollapsedRef.current.library = true
        setLibraryCollapsed(true)
      }
      if (!propertiesCollapsed && !propertiesFloating) {
        autoCollapsedRef.current.properties = true
        setPropertiesCollapsed(true)
      }
    } else {
      if (autoCollapsedRef.current.library) {
        autoCollapsedRef.current.library = false
        setLibraryCollapsed(false)
      }
      if (autoCollapsedRef.current.properties) {
        autoCollapsedRef.current.properties = false
        setPropertiesCollapsed(false)
      }
    }
  }, [
    isNarrow,
    libraryCollapsed,
    propertiesCollapsed,
    libraryFloating,
    propertiesFloating,
    setLibraryCollapsed,
    setPropertiesCollapsed,
  ])

  // Keep the <html lang> attribute in sync with the selected UI language so
  // screen readers pronounce content correctly (was hardcoded lang="en").
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const projectVersion = useProjectStore((s) => s.projectVersion)
  const [libraryReady, setLibraryReady] = useState(false)

  // v7.9.33 — Library-Folder-Sync beim App-Start. Liest alle .cpdevice/
  // .cpgroup Dateien aus userData/library/, fügt Items hinzu die im
  // localStorage noch nicht stehen. So überlebt die Library App-
  // Reinstalls und kann zwischen Systemen per Dropbox o.ä. abgeglichen
  // werden. Bestehende localStorage-Items werden NICHT überschrieben —
  // der User behält seine lokalen Edits.
  useEffect(() => {
    void (async () => {
      if (!hasDesktopBridge) {
        setLibraryReady(true)
        return
      }
      const items = await scanLibraryFolder()
      const state = useProjectStore.getState()
      // ── ADD: neue Folder-Items, die noch nicht im Store sind
      const existingDeviceNames = new Set(state.customLibrary.map((t) => t.name))
      const existingGroupNames = new Set(state.groupPresets.map((p) => p.name))
      const newDevices = items
        .filter((i) => i.kind === 'device' && !existingDeviceNames.has(i.template.name))
        .map((i) => (i as { template: import('./types/equipment').EquipmentTemplate }).template)
      const newGroups = items
        .filter((i) => i.kind === 'group' && !existingGroupNames.has(i.preset.name))
        .map((i) => (i as { preset: import('./types/equipment').GroupPreset }).preset)
      // Marker im Sync-Cache setzen damit der folgende addCustomTemplates-
      // /addGroupPreset-Call den Diff als "schon synchron" sieht und nicht
      // sofort wieder in den Ordner zurückschreibt.
      for (const t of newDevices) markDeviceSynced(t)
      for (const p of newGroups) markGroupSynced(p)
      if (newDevices.length > 0) state.addCustomTemplates(newDevices)
      for (const preset of newGroups) state.addGroupPreset(preset)
      // ── REMOVE: Items die mal im Folder waren (folderTracked-Set), jetzt
      // aber fehlen → User hat die Datei aus dem Ordner gelöscht. Wir
      // spiegeln das im Store wider damit die UI mit dem Folder übereinstimmt.
      // Built-ins beim First-Install sind NICHT folderTracked (noch nie
      // gesynced), bleiben also erhalten.
      const { deletedDevices, deletedGroups } = detectFolderDeletions(items)
      const refreshed = useProjectStore.getState()
      for (const name of deletedDevices) {
        if (refreshed.customLibrary.some((t) => t.name === name)) {
          refreshed.removeCustomTemplate(name)
        }
      }
      for (const name of deletedGroups) {
        const preset = refreshed.groupPresets.find((p) => p.name === name)
        if (preset) refreshed.deleteGroupPreset(preset.id)
      }
      // ── PUSH: Items im Store, die NICHT im Folder sind, jetzt schreiben.
      // Damit landen Built-ins (First-Install) und alle bisher nur in
      // localStorage gespeicherten Items auch wirklich als .cpdevice/
      // .cpgroup-Dateien im userData/library/-Pfad. Vorher hat der
      // seedLibrarySyncCache sie zwar als "synchron" markiert, aber
      // weil kein User-Edit passierte, wurde nie auf die Platte
      // geschrieben.
      const afterDeletes = useProjectStore.getState()
      await pushMissingItemsToFolder(afterDeletes.customLibrary, afterDeletes.groupPresets)
      setLibraryReady(true)
    })()
  }, [])

  // v7.9.33 — Update-Prompt für Library-Items.
  // Triggered: wenn (a) der Library-Scan abgeschlossen ist UND (b) ein
  // Projekt geladen wurde (projectVersion bumpt bei Load/New). Wenn
  // platzierte Geräte einen libraryRef haben und der Folder eine neuere
  // fileVersion enthält, fragt der Dialog ob aktualisiert werden soll.
  useEffect(() => {
    if (!libraryReady) return
    void (async () => {
      const state = useProjectStore.getState()
      const outdated = findOutdatedEquipment(state.project.equipment)
      if (outdated.length === 0) return
      const lines = outdated.slice(0, 12).map((o) => {
        const kindLabel = o.refKind === 'device'
          ? t('app.libUpdate.kindDevice', 'Device')
          : t('app.libUpdate.kindGroup', 'Rack/Group')
        return `• ${o.equipmentName} (${kindLabel}: ${o.refName}) — v${o.storedFileVersion} → v${o.currentFileVersion}`
      })
      const more = outdated.length > lines.length
        ? '\n' + format(t('app.libUpdate.moreLines', '…and {n} more'), { n: outdated.length - lines.length })
        : ''
      const ok = await confirmDialog(
        format(t('app.libUpdate.title', '{n} library item(s) in this project are out of date:'), {
          n: outdated.length,
        }),
        {
          body:
            `${lines.join('\n')}${more}\n\n` +
            t(
              'app.libUpdate.body',
              'A newer version is in the library folder. Update to the current library state?\n\nWhat gets adopted is what describes the device type: category, ports, rack dimensions, image and icon. Everything belonging to the individual device stays — name, notes, position, colour, network address and credentials, serial number, status.\n\nCables are carried over to the new ports (matched by connector type and label). A cable that no longer finds a matching port is removed.\n\nGroups adopt ports, missing devices and missing cables in their placed copies. Rack updates currently have to be replaced manually.',
            ),
          okLabel: t('app.libUpdate.okBtn', 'Update'),
        },
      )
      if (!ok) return
      const freshState = useProjectStore.getState()
      let applied = 0
      for (const item of outdated) {
        if (item.refKind !== 'device') continue // Group/Rack-Update später
        const newTemplate = freshState.customLibrary.find((t) => t.name === item.refName)
        if (!newTemplate) continue
        const oldEq = freshState.project.equipment.find((e) => e.id === item.equipmentId)
        if (!oldEq) continue
        // ADR-005, Regel 1 und 2 — hier lief eine zweite, aermere Fassung des
        // Template-Tauschs. `applyDeviceTemplateUpdate` legte das TEMPLATE als
        // Basis unter das Geraet und rettete nur id/x/y/name/notes. Zwei
        // Folgen, beide gemessen:
        //
        //   1. Die Ports des Templates ersetzten die des Geraets MITSAMT
        //      ihren Ids — ohne dass irgendwer die Kabel nachzog. Nach einem
        //      Klick auf „Aktualisieren" zeigten alle Kabel des Geraets auf
        //      Port-Ids, die es nicht mehr gab. Sie blieben im Projekt, ohne
        //      Anschluss.
        //   2. Traegt das Template eine Netz-Identitaet (und das tut es:
        //      `templateFromEquipment` speichert IP, Benutzer und Passwort),
        //      ueberschrieb sie die des platzierten Geraets. Ein Typ-Update
        //      setzte damit die Adresse und die Zugangsdaten EINER konkreten
        //      Maschine auf die des Vorlagen-Geraets.
        //
        // `replaceEquipmentWithTemplate` (#314) macht denselben Tausch seit
        // jeher richtig: es mappt die Ports ueber (connectorType,
        // Beschriftung/Name) und dann positional, zieht die Kabel nach,
        // verwirft nur, was sich nicht mappen laesst, und laesst das Geraet
        // die Basis sein. Deshalb geht der Update-Prompt jetzt durch dieselbe
        // Aktion. Das gestempelte Template, damit der neue fileVersion-Stand
        // am libraryRef landet — sonst meldet der naechste Projekt-Start
        // dasselbe Geraet wieder als veraltet.
        freshState.replaceEquipmentWithTemplate(
          item.equipmentId,
          stampDeviceLibraryRef(newTemplate),
        )
        applied += 1
      }
      // #1363 — Gruppen ohne Rack uebernehmen den neuen Stand in ihre Kopien.
      const gruppen = new Set(outdated.filter((o) => o.refKind === 'group').map((o) => o.refName))
      for (const name of gruppen) {
        const preset = freshState.groupPresets.find((p) => !p.rack && p.name === name)
        if (!preset) continue
        freshState.updateGroupCopies(preset.id)
        const ref = stampGroupLibraryRef(name)
        const fresh = useProjectStore.getState()
        for (const e of fresh.project.equipment)
          if (e.groupInstance?.presetId === preset.id && e.libraryRef?.kind === 'group') {
            fresh.updateEquipment(e.id, { libraryRef: ref })
            applied += 1
          }
      }
      const skipped = outdated.length - applied
      if (applied > 0 || skipped > 0) {
        await infoDialog(t('app.libUpdate.doneTitle', 'Update done'), {
          body:
            format(t('app.libUpdate.doneAppliedBody', '{n} device(s) updated.'), { n: applied }) +
            (skipped > 0
              ? '\n' +
                format(
                  t(
                    'app.libUpdate.doneSkippedBody',
                    '{n} rack item(s) skipped — please re-place manually if needed.',
                  ),
                  { n: skipped },
                )
              : ''),
          tone: 'success',
        })
      }
    })()
  }, [libraryReady, projectVersion])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- PDF-Export öffnet → Theme einmalig auf hell setzen
    if (pdfExportOpen) setPdfTheme('light')
  }, [pdfExportOpen])

  useEffect(() => {
    // First-launch project chooser. Show only when:
    //   - the user hasn't dismissed it before (localStorage flag), AND
    //   - the working project is genuinely empty (no autosaved canvas to
    //     restore — otherwise the welcome dialog would obstruct an
    //     existing-project session every time the user clears the canvas).
    const FLAG = 'cable-planner:welcomed'
    try {
      if (localStorage.getItem(FLAG)) return
    } catch {
      // localStorage unavailable — skip the prompt rather than blocking app start.
      return
    }
    const isEmpty =
      project.equipment.length === 0 &&
      project.cables.length === 0 &&
      (project.locations?.length ?? 0) === 0
    if (!isEmpty) {
      // Existing autosave restored — user already has a project.
      try { localStorage.setItem(FLAG, '1') } catch { /* ignore */ }
      return
    }
    const timer = window.setTimeout(() => setWelcomeOpen(true), 250)
    return () => window.clearTimeout(timer)
    // We deliberately depend only on mount; re-running on every project change
    // would re-open the dialog whenever the user clears the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dismissWelcome = () => {
    try { localStorage.setItem('cable-planner:welcomed', '1') } catch { /* ignore */ }
    setWelcomeOpen(false)
  }

  useEffect(() => {
    // Auto-open onboarding tour on first launch only. Subsequent runs leave
    // the tour closed; the user can re-open it from the Help menu or the
    // command palette (event 'cp:open-tour').
    const onOpenTour = () => setTourOpen(true)
    window.addEventListener('cp:open-tour', onOpenTour)
    const timer = hasSeenTour() ? undefined : window.setTimeout(() => setTourOpen(true), 400)
    return () => {
      window.removeEventListener('cp:open-tour', onOpenTour)
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    void refreshRecent()
    // Nur die Ja/Nein-Frage -- das Klartext-Token muss dafuer nicht in den
    // Renderer. Es lag hier bisher ab dem Start fuer die ganze Sitzung im
    // Speicher, ohne dass es jemand brauchte.
    cablePlannerApi.credentials.hasToken().then(setHasToken)
  }, [refreshRecent, setHasToken])

  // #pre-sale — OS-Dateiverknüpfung: beim Kaltstart die per Doppelklick
  // übergebene Datei abholen (einmalig) und auf später geöffnete Dateien
  // (zweite Instanz / macOS open-file bei laufender App) hören.
  useEffect(() => {
    void openLaunchFile()
    const off = cablePlannerApi.project.onOpenExternal((payload) => {
      void applyOpenedProject(payload)
    })
    return off
  }, [openLaunchFile, applyOpenedProject])

  useUndoRedoShortcuts()

  // v7.9.21 — Defensiver Focus-Rescue für Text-Inputs.
  //
  // Symptom: Manchmal landet ein Klick auf einem <input>/<textarea>
  // nicht auf dem Input (User tippt → nichts passiert). Ein zweiter
  // Klick funktioniert dann sofort.
  //
  // Wurzel: ReactFlow's Pane ist tabindex-fokussierbar (für Keyboard-
  // Accessibility). Nach Klick auf einen Node wandert Browser-Focus
  // dorthin. Wenn der User unmittelbar danach auf ein Input in einer
  // Sidebar/Dialog klickt, sollte Focus weiterspringen — aber durch
  // React's Render-Batching und ReactFlow's interne State-Updates
  // wird der mousedown→focus-Transfer manchmal verschluckt. Beim
  // zweiten Klick ist React stabil, Focus springt sauber.
  //
  // Indiz: CanvasToolbar hat schon einen RAF-Focus-Workaround für
  // einen einzelnen Input (Issue #59). Wir lösen das hier global.
  //
  // Strategie: globaler mousedown-Listener prüft ob das Ziel ein
  // editierbares Element ist. Wenn ja, nach requestAnimationFrame
  // explizit fokussieren (falls nicht bereits dort). Idempotent —
  // wenn der Browser den Focus selbst gesetzt hat passiert nichts.
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      const tag = target.tagName
      const editable =
        tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
      if (!editable) return
      // Disabled / readonly Inputs nicht zwangs-fokussieren.
      if ((target as HTMLInputElement).disabled) return
      if ((target as HTMLInputElement).readOnly) return
      requestAnimationFrame(() => {
        if (document.activeElement !== target && document.contains(target)) {
          target.focus({ preventScroll: true })
        }
      })
    }
    document.addEventListener('mousedown', handler, true)
    return () => document.removeEventListener('mousedown', handler, true)
  }, [])

  // Whenever the project changes, push it to the in-process mobile-
  // share HTTP server so the phone always sees the latest state on
  // refresh. The bridge no-ops gracefully when the server isn't
  // running, so we don't need to gate this on a UI flag. Debounced
  // 500 ms to avoid IPC churn during rapid drags.
  // Die gewaehlte Pruefquelle lebt im nicht persistierten `patternStore` —
  // sie ist ein Vorgang, keine Plan-Angabe (Invariante 15). Fuer den
  // Rundgang am Telefon braucht der Push sie trotzdem.
  const patternQuelleId = usePatternStore((s) => s.quelleId)
  useEffect(() => {
    if (!hasDesktopBridge) return
    const timer = window.setTimeout(() => {
      void cablePlannerApi.mobileShare.setProject(project)
      // BEDARF 39 — der Crew-Kalender faehrt mit dem Projekt. Er wird HIER
      // gebaut und nicht im Main-Prozess: die Rechnung, was eine Schicht ist,
      // steht im Renderer, und eine zweite dort waere eine zweite Wahrheit.
      // Ohne Schichten wird `null` geschickt — der Feed antwortet dann mit
      // 503 statt mit einem leeren Kalender, und ein leerer Kalender liest
      // sich als „diese Person hat frei".
      const crew = project.crewPlan
      void cablePlannerApi.mobileShare.setCrewCalendar(
        crew && crew.entries.length > 0
          ? crewCalendar(crew, {
              projectName: project.metadata.name || 'LZ Cable Planner',
              now: new Date().toISOString(),
              projectId: project.metadata.projectId ?? project.metadata.name ?? 'cable-planner',
            })
          : null,
      )
      // B-42 Inkrement 2b — der Pruefbild-Plan faehrt mit, aus demselben
      // Grund wie der Crew-Kalender darueber: die Rechnung („wo muesste das
      // Bild ankommen") steht in `lib/patternRouting.ts` und laeuft ueber
      // `signalChains`. Eine zweite auf dem Telefon liefe bei der ersten
      // Kreuzschiene ohne gesetzten Kreuzpunkt auseinander, und dann stuende
      // dort ein Ankunftsort, den der Plan am Rechner nicht kennt.
      //
      // Ohne gewaehlte Quelle wird `null` geschickt — der Weg antwortet dann
      // mit 503 statt mit einer leeren Liste, und eine leere Liste liest sich
      // als „nirgends erwartet".
      void cablePlannerApi.mobileShare.setPatternPlan(
        patternSharePlanJson(project, patternQuelleId, new Date().toISOString()),
      )
    }, 500)
    return () => window.clearTimeout(timer)
  }, [project, patternQuelleId])

  // v7.9.3 — Subscribe to mobile check-state updates. Wenn der Field-
  // Tech am Handy einen Port als "gesteckt" markiert, schickt das
  // Mobile-View POST /checks → IPC → wir landen hier und updaten den
  // Store, was die Canvas-Häkchen live rendert.
  const setCheckState = useProjectStore((s) => s.setCheckState)
  useEffect(() => {
    if (!hasDesktopBridge) return
    return cablePlannerApi.mobileShare.onChecksUpdate((checks) => {
      setCheckState(checks)
    })
  }, [setCheckState])

  // B-42 Inkrement 2b — der Rundgang hat eine Sichtpruefung gemeldet.
  //
  // DER ZEITSTEMPEL KOMMT VON HIER und nicht vom Telefon. Die Uhr eines
  // fremden Geraets kann beliebig falsch gehen, und ein Beleg mit erfundener
  // Uhrzeit ist schlimmer als einer mit der Empfangszeit — waehrend eines
  // Rundgangs ist der Unterschied Sekunden.
  //
  // Abgelehnt wird hier nichts von Hand: `recordPatternCheck` prueft selbst,
  // ob es das Geraet und die Quelle gibt, und ist damit die EINE Stelle, an
  // der diese Regel steht.
  const recordPatternCheck = useProjectStore((s) => s.recordPatternCheck)
  useEffect(() => {
    if (!hasDesktopBridge) return
    return cablePlannerApi.mobileShare.onPatternCheck((check) => {
      if (!istPatternObservation(check.gesehen)) return
      recordPatternCheck({
        at: new Date().toISOString(),
        quelleId: check.quelleId,
        equipmentId: check.equipmentId,
        gesehen: check.gesehen,
        ...(check.portId ? { portId: check.portId } : {}),
        ...(check.gesehenerName ? { gesehenerName: check.gesehenerName } : {}),
        ...(check.by ? { by: check.by } : {}),
        ...(check.note ? { note: check.note } : {}),
      })
    })
  }, [recordPatternCheck])

  // v7.9.54 — Mobile-User hat ein Kabel via Dropdown-UI hinzugefügt.
  // ProjectStore fügt es mit addedFromMobile=true ein → Canvas zeigt
  // sofort ein 📱-Badge am neuen Edge.
  const addCableFromMobile = useProjectStore((s) => s.addCableFromMobile)
  useEffect(() => {
    if (!hasDesktopBridge) return
    return cablePlannerApi.mobileShare.onCableAdded((cable) => {
      addCableFromMobile(cable)
    })
  }, [addCableFromMobile])

  // Feld-Rückkanal — Mobile-User hat eine Korrektur/ein Problem gemeldet.
  // ProjectStore legt es in die Review-Queue (project.pendingChanges); der
  // Planer übernimmt/verwirft es im Festinstallations-Doku-Dialog.
  const addPendingChange = useProjectStore((s) => s.addPendingChange)
  useEffect(() => {
    if (!hasDesktopBridge) return
    return cablePlannerApi.mobileShare.onPendingChange((change) => {
      addPendingChange({
        author: change.author,
        source: 'mobile',
        kind: change.kind as import('./types/lifecycle').PendingChangeKind,
        summary: change.summary,
        target: change.target,
        patch: change.patch,
      })
    })
  }, [addPendingChange])

  // #884 — ein Foto vom Telefon. Es kommt FERTIG kleingerechnet an (das
  // Telefon rechnet es herunter, bevor es sendet), also wird hier nur noch
  // ein Datensatz daraus. `aufgenommenAm` bleibt leer: was ueber die
  // Leitung kam, trug keinen Aufnahmezeitpunkt, und „jetzt" waere die
  // Empfangszeit.
  const addFoto = useProjectStore((s) => s.addFoto)
  useEffect(() => {
    if (!hasDesktopBridge) return
    return cablePlannerApi.mobileShare.onFoto((foto) => {
      addFoto({
        id: uuidv4(),
        dataUri: foto.dataUri,
        breite: foto.breite,
        hoehe: foto.hoehe,
        bytes: foto.dataUri.length,
        zeigtAuf: foto.zeigtAuf,
        quelle: 'handy',
        hinzugefuegtAm: new Date().toISOString(),
        notiz: foto.notiz,
      })
    })
  }, [addFoto])

  // #872 — der MCP-Server fragt, dieses Fenster antwortet. Aus DEM Store,
  // der auf dem Bildschirm steht, und mit denselben Rechnungen: ein
  // Assistent, der eine andere Signalkette meldet als der Plan daneben, ist
  // schlimmer als keiner.
  useEffect(() => {
    if (!hasDesktopBridge) return
    return cablePlannerApi.mcp.onFrage((frage) => {
      try {
        // #1540 — ohne Pro antwortet der Server mit dem Grund statt mit leerem Plan.
        if (istGesperrt('mcp')) {
          cablePlannerApi.mcp.beantworten({ id: frage.id, fehler: proSatz('mcp', (_k, fallback) => fallback) })
          return
        }
        // #1183 — Bedienung (Stream Deck/Companion): Tastenkuerzel, kein Plan-Werkzeug.
        if (frage.werkzeug === 'ui_command') {
          cablePlannerApi.mcp.beantworten({ id: frage.id, ...uiBefehl(frage.args) })
          return
        }
        // #1384 — Auswahl lesen und Bearbeitungen VORSCHLAGEN; geschrieben
        // wird erst nach Zustimmung im KiVorschlagDialog.
        if ((KI_BEARBEITUNGS_WERKZEUGE as readonly string[]).includes(frage.werkzeug)) {
          cablePlannerApi.mcp.beantworten({ id: frage.id, ...beantworteKiBearbeitung(frage.werkzeug, frage.args) })
          return
        }
        // #873 — schreibende Werkzeuge gehen durch den Store-Slice (ein
        // Aufruf, ein Undo-Schritt, eine Nachweiszeile). Lesende bleiben
        // rein.
        if ((MCP_SCHREIBWERKZEUGE as readonly string[]).includes(frage.werkzeug)) {
          // #873 — EIN Aufruf, EIN Undo-Schritt. Die Klammer steht hier und
          // nicht im Slice: `projectHistory` liest beim Laden den Store, und
          // ein Slice, den derselbe Store zusammensetzt, saehe ihn als
          // `undefined` (Ringschluss). Dieselbe Form wie im
          // `BulkConnectDialog`.
          const { daten, text } = projectHistory.transact(() =>
            useProjectStore.getState().mcpSchreiben(frage.werkzeug, frage.args),
          )
          cablePlannerApi.mcp.beantworten({ id: frage.id, daten, text })
          return
        }
        const { daten, text } = beantworteWerkzeug(
          useProjectStore.getState().project,
          frage.werkzeug,
          frage.args,
          useProjectStore.getState().customLibrary,
        )
        cablePlannerApi.mcp.beantworten({ id: frage.id, daten, text })
      } catch (e) {
        // Der Fehler geht zurueck und wird nicht verschluckt: eine leere
        // Antwort liest das Modell als „es gibt nichts".
        cablePlannerApi.mcp.beantworten({
          id: frage.id,
          fehler: e instanceof Error ? e.message : 'unknown error',
        })
      }
    })
  }, [])

  // #884 — die Bilder aus der Ablage nachtragen. Die Sicherungskopie im
  // Browser traegt nur die Datensaetze; siehe `store/fotoSpeicher.ts`.
  const fotosNachladen = useProjectStore((s) => s.fotosNachladen)
  useEffect(() => {
    void fotosNachladen()
  }, [fotosNachladen])

  // Issue #69: dispatch user-customizable hotkeys defined in
  // Settings → Hotkeys. The undo/redo entries below overlap with
  // useUndoRedoShortcuts() (mounted earlier, so its window listener runs
  // first); that one stops the event, otherwise Ctrl+Z undid two steps.
  const hotkeys = useUiStore((s) => s.hotkeys)
  const hotkeyHandlers = useMemo(
    () => ({
      undo: () => projectHistory.undo(),
      redo: () => projectHistory.redo(),
      save: () => void saveProject(),
      saveAs: () => void saveProjectAs(),
      newProject: () => void handleNewProject(),
      openProject: () => void openProject(),
      deleteSelected: () => useProjectStore.getState().deleteSelected(),
      // Die Aktion gab es laengst -- Menue (MenuBar) und Befehlspalette rufen
      // sie auf, und das Menue zeigt sogar "Strg+A" als Kuerzel an. Nur die
      // Bindung fehlte, also war die Anzeige eine Zusage ohne Deckung.
      selectAll: () => triggerCanvasSelectAll(),
      // Dito: `openPatchList` existiert, 'P' stand in den Defaults und im
      // Einstellungen-Tab -- ohne Handler lief die Taste ins Leere.
      jumpToPatches: () => useUiStore.getState().openPatchList(),
      clearSelection: () =>
        useProjectStore.getState().setSelection(undefined, undefined, undefined),
      toggleLibrary: () => useUiStore.getState().toggleLibraryCollapsed(),
      toggleProperties: () => useUiStore.getState().togglePropertiesCollapsed(),
      toggleArrows: () =>
        useUiStore.getState().setDefaultArrow(!useUiStore.getState().defaultArrow),
    }),
    // We rebuild handlers only when stable refs change. Most setters
    // come from zustand; handleNewProject is recreated each render
    // but it's only invoked on key press so a stale capture is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openProject, saveProject, saveProjectAs],
  )
  useHotkeys(hotkeys, hotkeyHandlers)

  const handleNewProject = async () => {
    // Free/Pro (#1485): Free hat genau ein „Neu anlegen“; Öffnen, Importieren
    // und Bearbeiten vorhandener Projekte bleiben immer frei (lib/lizenz.ts).
    if (!darfNeuAnlegen()) {
      zeigeProHinweis('projekte-unbegrenzt')
      return
    }
    // Only *open* the dialog here. The actual project reset happens when the
    // user confirms the dialog (see `handleMetaConfirm`). Clearing the project
    // up-front made the canvas look blank the moment "Neues Projekt" was
    // clicked, and if the user then hit Abbrechen (or the dialog closed for any
    // other reason) they were left with an empty project and no way to get back
    // to their work — it felt like "Neues Projekt" was broken until restart.
    // #1040 — Die Verwerfen-Warnung steht im Formular selbst, statt als
    // eigener Bestaetigungsdialog davor: ein Dialog, nicht zwei.
    const hasContent =
      project.equipment.length > 0 ||
      project.cables.length > 0 ||
      (project.locations?.length ?? 0) > 0
    setMetaDialog({ mode: 'new', discardWarning: hasContent })
  }

  const handleMetaConfirm = async (patch: Partial<ProjectMetadata>) => {
    if (!metaDialog) return
    if (metaDialog.mode === 'new') {
      // Permission may have changed while the dialog was open. Do not clear the current project.
      if (!darfNeuAnlegen()) {
        zeigeProHinweis('projekte-unbegrenzt')
        return
      }
      merkeNeuAngelegt(crypto.randomUUID())
      // Reset the canvas synchronously via the store's `clear()`. We avoid
      // `await newProject()` here because that also awaits IPC + recent-list
      // refresh; if any of those hang or throw on a fresh install, the dialog
      // would never close and the user couldn't create a new project at all.
      // `clear()` is purely local state and always succeeds.
      useProjectStore.getState().clear()
      // Best-effort: also notify the main process and refresh recents, but
      // don't block the dialog on it.
      // #496 — `newProject()` ruft intern (nach seinem await) erneut `clear()`
      // auf und würde damit die unten gesetzten Metadaten (v.a. den Projekt-
      // Namen aus diesem Dialog) wieder verwerfen. Deshalb den Patch nach
      // Abschluss von newProject() erneut anwenden, damit der Name bleibt.
      void newProject()
        .catch(() => {
          /* ignore — clear() already did the local reset */
        })
        .then(() => useProjectStore.getState().updateProjectMetadata(patch))
    }
    useProjectStore.getState().updateProjectMetadata(patch)
    setMetaDialog(null)
  }

  // v7.7.1 — PNG / JPEG export (canvas only, no header / title block).
  // #914/#915 — jede Ausgabe zeigt den ganzen Plan, auch wenn auf dem Schirm
  // Raeume ausgeblendet sind oder ein Signalweg hervorgehoben ist. Zwei
  // Bilder warten, bis der Canvas ohne Filter gezeichnet ist.
  const setVollansicht = useUiStore((state) => state.setVollansicht)
  const vollansichtAn = async () => {
    setVollansicht(true)
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  }

  const handleExportImage = async (imgFormat: 'png' | 'jpeg' | 'svg' | 'dxf') => {
    if (imgFormat !== 'dxf') await vollansichtAn()
    try {
      if (imgFormat === 'dxf') {
        // #355 — DXF wird strukturiert aus den Projektdaten erzeugt (nicht
        // aus dem DOM), daher eigener Pfad statt exportCanvasToImage.
        downloadBlob(
          buildExportFilename(project.metadata.name, 'dxf'),
          exportProjectToDxf(project),
          'application/dxf',
        )
        return
      }
      await exportCanvasToImage(project.metadata.name, imgFormat, {
        metadata: project.metadata,
        backgroundTheme: canvasTheme,
        bgVariant: exportBgVariant,
        gridSize: exportGridSize,
        bgOpacity: exportBgOpacity,
        customPalette: exportCustomPalette,
      })
    } catch (error) {
      console.error(`${imgFormat.toUpperCase()} export failed:`, error)
      await infoDialog(
        format(t('app.export.imageFailedTitle', '{fmt} export failed'), {
          fmt: imgFormat.toUpperCase(),
        }),
        {
          body: error instanceof Error ? error.message : t('app.error.unknown', 'Unknown error'),
          tone: 'error',
        },
      )
    } finally {
      setVollansicht(false)
    }
  }

  // v7.9.3 — Viewer-File-Export. Plan wird mit mode='viewer' und
  // .cpviewer-Extension exportiert. Reviewer öffnen es im Cable-
  // Planner und werden beim ersten Mal nach ihrem Namen gefragt.
  const handleExportViewer = async () => {
    if (!hasDesktopBridge) {
      await infoDialog(
        t('app.viewer.desktopOnly', 'Exporting a viewer file needs the desktop app.'),
        { tone: 'warning' },
      )
      return
    }
    try {
      const path = await cablePlannerApi.project.exportViewer(project)
      if (path) {
        await infoDialog(t('app.viewerExport.okTitle', 'Viewer file saved'), {
          body:
            `${path}\n\n` +
            t(
              'app.viewerExport.okBody',
              'Send it to your reviewers/helpers. On opening they are asked for their name — annotations are then auto-attributed.',
            ),
          tone: 'success',
        })
      }
    } catch (error) {
      console.error('Viewer export failed:', error)
      await infoDialog(t('app.viewerExport.failTitle', 'Viewer export failed'), {
        body: (error as Error).message,
        tone: 'error',
      })
    }
  }

  // v7.9.3 — Annotations von Reviewern zurückmergen ins Original.
  // Liest annotations[] aus der .cpviewer und fügt sie unserer
  // project.annotations[] hinzu (ID-basierte De-Duplikation).
  const handleImportAnnotations = async () => {
    if (!hasDesktopBridge) {
      await infoDialog(
        t('app.annotationsImport.needDesktop', 'Annotations re-import requires the desktop app.'),
        { tone: 'warning' },
      )
      return
    }
    const result = await cablePlannerApi.project.importAnnotations()
    if (!result) return
    // #143 — Merge by id: neue Annotationen hinzufügen UND vom Reviewer
    // geänderte (Status/Text) aktualisieren. Vorher add-only — geänderte
    // Bestands-Annotationen gingen beim Re-Import verloren.
    const incoming = (result.annotations ?? []) as Array<
      import('./types/project').ProjectAnnotation
    >
    const { added, updated } = useProjectStore.getState().mergeAnnotationsFromViewerFile(incoming)
    await infoDialog(t('app.annotationsImport.okTitle', 'Annotations imported'), {
      body:
        format(t('app.annotationsImport.okBodyImported', '{n} new annotation(s) imported.'), {
          n: added,
        }) +
        '\n' +
        format(t('app.annotationsImport.okBodyUpdated', '{n} updated from reviewer changes.'), {
          n: updated,
        }),
      tone: 'success',
    })
  }


  /**

   * Roadmap-Initiative 5 — der Plan geht ins Dokument-Register.

   *

   * WARUM DAS HIER NACHGETRAGEN WURDE. `documentRegistry` fuehrt `plan` als

   * vollwertiges Dokument mit berechenbarem Stand (DOCUMENT_STANDS.plan =

   * planFingerprint), `changeImpact` hat ein eigenes Feld `planChanged`, und

   * der Papier-Rueckweg rechnet ausdruecklich damit, dass jemand einen

   * GEDRUCKTEN PLAN in der Hand haelt und dessen acht Zeichen eintippt.

   * Trotzdem hatte `recordEmission` genau EINEN Aufrufer — den

   * Installations-Dialog. Wer den Plan druckte, danach eine Kabellaenge

   * aenderte und „Ausgegebene Dokumente" oeffnete, las „Fuer dieses Projekt

   * wurde noch nichts ausgegeben". Falsche Beruhigung ueber das Blatt, das

   * beim Kunden liegt.

   *

   * Das ist dieselbe Form wie beim Stempel selbst: eine Zusicherung existiert,

   * ist an ihrer Stelle begruendet, und die Nachbar-Aufrufer kennen sie nicht.

   * Deshalb steht die Aufzeichnung in EINER Funktion und wird von jedem

   * Plan-Ausgabeweg gerufen; `tests/planAusgabeStehtImRegister.test.ts` rechnet

   * die Aufruferliste aus dem Quelltext aus und laesst keinen aus.

   */

  const recordPlanEmission = () => {

    void recordEmission(

      useProjectStore.getState().project,

      'plan',

      useProjectStore.getState().filePath,

    )

  }


  const handleExportPdf = async (
    theme: 'dark' | 'light' = canvasTheme,
    vector = false,
    pageSize: 'auto' | 'original' | 'a4' | 'a3' | 'a2' | 'a1' | 'a0' | 'a0plus' = 'auto',
    monochrom = false,
    jeEbene = false,
  ) => {
    setPdfExportThemeOverride(theme)
    // Bedarf 128 — wie das Thema: nur fuer die Dauer dieser Ausgabe gesetzt
    // und im `finally` zurueckgenommen. Auf dem Schirm aendert sich nichts.
    setPdfExportMonochrome(monochrom)
    setVollansicht(true)
    setPdfProgress({ active: true, phase: 'Starte…' })
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
    try {
      if (vector) {
        // v7.9.97 — Vektor-Pfad: Chromium printToPDF, Text bleibt Text.
        // v7.9.103 — pageSize: Auto = A0-Cap fuer Viewer-Kompat,
        // Original = volle Canvas-Groesse fuer Plotter.
        await exportCanvasToPdfVector(project.metadata.name, project.metadata, {
          backgroundTheme: theme,
          bgVariant: exportBgVariant,
          gridSize: exportGridSize,
          bgOpacity: exportBgOpacity,
          customPalette: exportCustomPalette,
          pageSize,
          stamp: stampForPlan(project, new Date()),
          onProgress: (phase, detail) =>
            setPdfProgress({ active: true, phase, detail }),
        })
        recordPlanEmission()
      } else if (jeEbene) {
        // #1189 — Gesamtblatt + ein Blatt je Ebene, die Wege traegt.
        const counts = countCablesByLayer(project.cables)
        const custom = useUiStore.getState().customLayers
        await exportCanvasToPdfJeEbene(
          project.metadata.name,
          [
            ...STANDARD_LAYERS.map((key) => ({
              key,
              label: t(`layer.${key}`, LAYER_STYLES[key].label),
              color: LAYER_STYLES[key].color,
              count: counts[key] ?? 0,
            })),
            ...custom.map((key) => ({ key, label: key, color: LAYER_STYLES.other.color, count: counts[key] ?? 0 })),
          ],
          project.metadata,
          0.85,
          {
            backgroundTheme: theme,
            bgVariant: exportBgVariant,
            gridSize: exportGridSize,
            bgOpacity: exportBgOpacity,
            customPalette: exportCustomPalette,
            stamp: stampForPlan(project, new Date()),
            onProgress: (phase, detail) => setPdfProgress({ active: true, phase, detail }),
          },
        )
        recordPlanEmission()
      } else {
        await exportCanvasToPdf(project.metadata.name, project.metadata, 0.85, {
          backgroundTheme: theme,
          bgVariant: exportBgVariant,
          gridSize: exportGridSize,
          bgOpacity: exportBgOpacity,
          customPalette: exportCustomPalette,
          // Initiative 4 — der Titelblock soll sagen koennen, ob dieser
          // Ausdruck noch der festgeschriebene Stand ist.
          stamp: stampForPlan(project, new Date()),
          onProgress: (phase, detail) =>
            setPdfProgress({ active: true, phase, detail }),
        })
        recordPlanEmission()
      }
    } catch (error) {
      console.error('PDF export failed:', error)
      await infoDialog('PDF-Export fehlgeschlagen', {
        body: error instanceof Error ? error.message : 'Unbekannter Fehler',
        tone: 'error',
      })
    } finally {
      setPdfExportThemeOverride(null)
      setPdfExportMonochrome(false)
      setVollansicht(false)
      setPdfProgress({ active: false })
    }
  }

  /** v7.9.4 — Plan-PDF in den OS-Drucker statt File-Download.
   *  Baut die gleiche PDF wie handleExportPdf, schickt sie aber durch
   *  printPdfBlob → unsichtbares iframe → window.print() → OS-Druckdialog. */
  const handlePrintPdf = async (theme: 'dark' | 'light' = canvasTheme) => {
    setPdfExportThemeOverride(theme)
    setVollansicht(true)
    setPdfProgress({ active: true, phase: 'Starte…' })
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
    try {
      const bytes = await exportCanvasToPdfBytes(project.metadata, 0.85, {
        backgroundTheme: theme,
        bgVariant: exportBgVariant,
        gridSize: exportGridSize,
        bgOpacity: exportBgOpacity,
        customPalette: exportCustomPalette,
        // Initiative 4 — dieselbe Zusicherung wie beim Datei-Export darueber.
        // Sie fehlte hier: DER DRUCK-KNOPF druckte ungestempelt, obwohl das
        // Papier aus genau diesem Knopf das ist, dem der Stempel gilt.
        stamp: stampForPlan(project, new Date()),
        onProgress: (phase, detail) =>
          setPdfProgress({ active: true, phase, detail }),
      })
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
      void printPdfBlob(blob)
      recordPlanEmission()
    } catch (error) {
      console.error('PDF print failed:', error)
      await infoDialog('PDF-Druck fehlgeschlagen', {
        body: error instanceof Error ? error.message : 'Unbekannter Fehler',
        tone: 'error',
      })
    } finally {
      setPdfExportThemeOverride(null)
      setPdfExportMonochrome(false)
      setVollansicht(false)
      setPdfProgress({ active: false })
    }
  }

  /**
   * Den Plan als PDF fuer das verknuepfte Rentman-Projekt bereitlegen.
   *
   * Hiess bis 2026-12-22 „an Rentman haengen" und versuchte genau das ueber
   * `POST /files`. Diesen Endpunkt gibt es nicht: die Rentman Open API 1.23.0
   * kennt `/files` und `/projects/{id}/files` nur LESEND, und in der ganzen
   * Spezifikation kommt kein `multipart/form-data` vor. Die Funktion hat
   * deshalb nie ein PDF angehaengt -- sie endete mit einem 403, das wie ein
   * Rechteproblem aussah, und schickte den Nutzer zu seinem Rentman-Admin.
   *
   * Statt die Funktion zu streichen, tut sie jetzt den Teil, der geht: das
   * PDF wird gerendert, gestempelt und unter einem Namen gespeichert, der die
   * Rentman-Projektnummer traegt -- hochladen muss es der Nutzer in Rentman
   * selbst. Das ist ein Handgriff mehr und dafuer einer, der ankommt.
   *
   * Steht hier und nicht im `LibraryPanel`, damit die Aktion aus dem
   * Export-Menue erreichbar ist, egal welcher linke Reiter offen ist.
   */
  const handleUploadPdfToRentman = async () => {
    const meta = project.metadata
    const linkedId = meta.rentmanProjectId
    if (!linkedId) {
      await infoDialog(t('app.rentman.notLinkedTitle', 'No Rentman project linked'), {
        body: t('app.rentman.notLinkedBody', 'Please link one in the settings first.'),
        tone: 'warning',
      })
      return
    }
    const targetName =
      meta.rentmanProjectName ??
      format(t('app.rentman.fallbackProject', 'Project #{id}'), { id: String(linkedId) })
    if (
      !(await confirmDialog(
        format(
          t(
            'app.rentman.savePdfConfirm',
            'Save the current plan as a PDF for the Rentman project "{name}"? Rentman offers no upload through its API, so you attach the file in Rentman under Project -> Files.',
          ),
          { name: targetName },
        ),
      ))
    ) {
      return
    }
    try {
      const bytes = await exportCanvasToPdfBytes(meta, 0.85, {
        backgroundTheme: canvasTheme,
        bgVariant: exportBgVariant,
        gridSize: exportGridSize,
        bgOpacity: exportBgOpacity,
        customPalette: exportCustomPalette,
        // Initiative 4 — und hier am noetigsten: dieses PDF haengt am
        // Rentman-Projekt und geht damit an den Kunden. Ohne Stempel kann
        // niemand sehen, welchem Planstand das Blatt entspricht.
        stamp: stampForPlan(project, new Date()),
      })
      const baseName = (meta.name || 'cable-planner').replace(/[^a-z0-9\-_. ]/gi, '_')
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
      // Die Rentman-Projektnummer steht IM Dateinamen: die Datei landet in
      // einem Download-Ordner neben anderen Plaenen, und wer sie dort eine
      // Woche spaeter hochlaedt, muss sehen, zu welchem Projekt sie gehoert.
      const fileName = `rentman-${linkedId}_${baseName}_${stamp}.pdf`
      downloadBlob(fileName, new Uint8Array(bytes), 'application/pdf')
      recordPlanEmission()
      await infoDialog(t('app.rentman.savedTitle', 'PDF saved for Rentman'), {
        body: format(
          t(
            'app.rentman.savedBody',
            '{file} is saved. Attach it in Rentman to project "{name}" under Project -> Files — Rentman\'s API offers no upload.',
          ),
          { file: fileName, name: targetName },
        ),
        tone: 'success',
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('PDF für Rentman konnte nicht erzeugt werden:', err)
      await infoDialog(t('app.rentman.savePdfFailedTitle', 'Could not create the PDF'), {
        body: msg,
        tone: 'error',
      })
    }
  }

  /**
   * Wraps `createCableFromPending` so we can warn the user when a freshly
   * built cable causes the bucket (`type|length`) to exceed the planned
   * Rentman quantity. The plan comes from `metadata.rentmanCablePlan`, which
   * is populated by the Rentman import dialog.
   */
  const createCableWithPlanCheck: typeof createCableFromPending = async (draft) => {
    // Issue #43: warn when either endpoint already has a cable plugged in
    // and offer to delete the existing cable(s) before adding the new one.
    const stateBefore = useProjectStore.getState()
    const pending = stateBefore.pendingConnection
    if (
      pending &&
      pending.source &&
      pending.target &&
      pending.sourceHandle &&
      pending.targetHandle
    ) {
      const fromEqId = pending.source
      const fromPortId = pending.sourceHandle
      const toEqId = pending.target
      const toPortId = pending.targetHandle
      // #595 — Geraet UND Port, nie die Port-ID allein (lib/portOccupancy).
      const conflicts = stateBefore.project.cables.filter(
        (c) =>
          cableTouches(c, { equipmentId: fromEqId, portId: fromPortId }) ||
          cableTouches(c, { equipmentId: toEqId, portId: toPortId }),
      )
      if (conflicts.length > 0) {
        const list = conflicts
          .map((c) => `• ${c.name || (c.length ? `${c.type} ${c.length} m` : c.type)}`)
          .join('\n')
        const replace = await confirmDialog(t('app.portConflict.title', 'Port already in use'), {
          body:
            t('app.portConflict.intro', 'At least one of the ports already has a cable connected:') +
            `\n\n${list}\n\n` +
            t(
              'app.portConflict.body',
              '"Replace" = remove the existing cable and create the new connection.\n"Cancel" = discard the new connection, everything stays as it is.',
            ),
          okLabel: t('app.portConflict.okReplace', 'Replace'),
          destructive: true,
        })
        if (!replace) {
          stateBefore.closeCableDialog()
          return
        }
        for (const c of conflicts) {
          useProjectStore.getState().deleteCable(c.id)
        }
      }
    }
    // v7.9.128 — Snapshot der Waypoints VOR createCableFromPending,
    // weil die Action pendingWaypoints sofort zurueck auf undefined
    // setzt. Wir brauchen den Vorher-Stand um zu entscheiden ob das
    // Kabel auto-A*-geroutet werden soll oder ob der User schon manuell
    // Wegpunkte gesetzt hat.
    const hadManualWaypoints =
      (stateBefore.pendingWaypoints?.length ?? 0) > 0
    createCableFromPending(draft)
    // v7.9.128 — Auto-A*-Routing fuer einfaches Cable-Erstellen
    // (Drag oder Click-Click ohne Wegpunkte) gemaess User-Request:
    // "Wenn man nur Start und Ziel anklickt, soll automatisch mit A*
    //  geroutet werden". Doppelter rAF damit ReactFlow den neuen Edge
    // gemessen hat und die Equipment-Bounding-Boxes stabil sind — sonst
    // hat A* keine validen Obstacle-Rects (Pattern aus
    // RackInternalCanvas.tsx v7.9.118).
    if (!hadManualWaypoints) {
      const newCable = useProjectStore.getState().project.cables.slice(-1)[0]
      if (newCable) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            routeCable(newCable.id)
          })
        })
      }
    }
    const plan = useProjectStore.getState().project.metadata.rentmanCablePlan
    if (!plan) return
    const key = `${draft.type}|${draft.length}`
    const planned = plan[key] ?? 0
    if (planned <= 0) return
    const built = useProjectStore
      .getState()
      .project.cables.filter((c) => c.type === draft.type && c.length === draft.length).length
    if (built > planned) {
      await infoDialog(t('app.rentman.overBuiltTitle', 'Beyond the rental plan'), {
        body: format(
          t(
            'app.rentman.overBuiltBody',
            '{built} x {type} {length} m are now built, but the rental plan lists only {planned}. Book the extra cables in Rentman or adjust the wiring.',
          ),
          { built, type: draft.type, length: draft.length ?? '', planned },
        ),
        tone: 'warning',
      })
    }
  }

  const editCable = useMemo(
    () => (cableEdit.cableId ? project.cables.find((c) => c.id === cableEdit.cableId) : undefined),
    [cableEdit.cableId, project.cables],
  )

  const { fromPort, toPort, fromDev, toDev, richtungsHinweis } = useMemo(() => {
    if (!pendingConnection)
      return { fromPort: undefined, toPort: undefined, fromDev: undefined, toDev: undefined, richtungsHinweis: undefined }
    const fromDev = getEquipmentById(project.equipment, pendingConnection.source)
    const toDev = getEquipmentById(project.equipment, pendingConnection.target)
    // #1219 — Beide Listen: ein bidirektionaler Port, eine Patchblenden-Front
    // oder eine Verbindung Ausgang→Ausgang hat sein Ende nicht zwingend in
    // der Liste, die die Richtung vermuten laesst. Vorher fehlte dem Dialog
    // dann der Port — und mit ihm Stecker-, Geschlechts- und SDI-Pruefung.
    const fromPort = fromDev && [...fromDev.outputs, ...fromDev.inputs].find((p) => p.id === pendingConnection.sourceHandle)
    const toPort = toDev && [...toDev.inputs, ...toDev.outputs].find((p) => p.id === pendingConnection.targetHandle)
    const richtungsHinweis = richtungsWiderspruch(project.equipment, pendingConnection)
    return { fromPort, toPort, fromDev, toDev, richtungsHinweis }
  }, [pendingConnection, project.equipment])

  return (
    <div className="flex h-dvh flex-col bg-cp-surface-1 text-cp-text">
      <MenuBar
        onNewProject={handleNewProject}
        onOpenProject={() => void openProject()}
        onSaveProject={() => void saveProject()}
        onSaveProjectAs={() => void saveProjectAs()}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenExportDialog={() => setExportDialogOpen(true)}
        onExportPdf={() => setPdfExportOpen(true)}
        onExportPng={() => void handleExportImage('png')}
        onExportJpeg={() => void handleExportImage('jpeg')}
        onExportViewer={() => void handleExportViewer()}
        onImportAnnotations={() => void handleImportAnnotations()}
        onOpenGraphmlImport={() => setGraphmlImportOpen(true)}
        onAttachPdfToRentman={() => void handleUploadPdfToRentman()}
        onOpenRentmanCableExport={openRentmanCableExport}
        hasRentmanLink={Boolean(project.metadata.rentmanProjectId)}
        onEditProjectMeta={() => setMetaDialog({ mode: 'edit' })}
        onOpenCableBom={() => setCableBomOpen(true)}
        onOpenPlanCompare={() => setPlanCompareOpen(true)}
        onOpenDocumentLog={() => setDocumentLogOpen(true)}
        onOpenTour={() => setTourOpen(true)}
        projectName={project.metadata.name}
      />

      <main
        className="grid min-h-0 flex-1 overflow-hidden"
        style={{
          // When a panel is floating, its grid column collapses to 0
          // (no chip, no splitter spacing) so the canvas reclaims the
          // space. The panel itself renders as an overlay via
          // FloatingPanelShell.
          //
          // Responsive (UX audit #2/#3): expanded panel columns are capped at
          // a viewport fraction via min(<width>px, 33vw). On normal desktop
          // widths the stored width wins (defaults 260/280px stay untouched
          // for viewports ≳850px); only on narrow windows do the panels shrink
          // so the canvas always keeps usable room. Stateless + reversible —
          // the stored preference is never mutated.
          gridTemplateColumns: `${
            libraryHidden ? '0px' : libraryCollapsed ? '32px' : `min(${libraryWidth}px, 33vw)`
          } ${libraryHidden ? '0px' : '4px'} minmax(0, 1fr) ${
            propertiesHidden ? '0px' : '4px'
          } ${
            propertiesHidden
              ? '0px'
              : propertiesCollapsed
                ? '32px'
                : `min(${propertiesWidth}px, 33vw)`
          }`,
        }}
      >
        <LibraryPanel />
        <Splitter side="left" onResize={(delta) => setLibraryWidth(libraryWidth + delta)} />
        <div className="relative min-h-0 h-full w-full overflow-hidden">
          <CanvasArea />
          {/* #1240 — Innenansicht eines Mischers/einer Kreuzschiene als zweite Ebene ueber dem Plan. */}
          <Innenansicht />
          {/* #1382 — Ist/Soll-Umschalter eines laufenden Umbaus. */}
          <UmbauBar />
        </div>
        <Splitter side="right" onResize={(delta) => setPropertiesWidth(propertiesWidth + delta)} />
        <PropertiesPanel />
      </main>

      <StatusBar
        projectName={project.metadata.name}
        zoom={project.canvasState.zoom}
        hasToken={hasToken}
        equipmentCount={project.equipment.length}
        cableCount={project.cables.length}
        locationCount={project.locations?.length ?? 0}
        packedCount={project.equipment.filter((e) => e.packed).length}
        rentmanProjectName={project.metadata.rentmanProjectName}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => useUiStore.getState().closeSettings()}
        initialSection={settingsSection}
      />
      <RentmanImportDialog open={rentmanImport.open} onClose={closeRentmanImport} />
      <NetboxImportDialog open={netboxImport.open} onClose={closeNetboxImport} />
      <GraphmlImportDialog open={graphmlImportOpen} onClose={() => setGraphmlImportOpen(false)} />
      <RentmanCableExportDialog
        open={rentmanCableExport.open}
        onClose={closeRentmanCableExport}
      />
      {/* EIN Einstieg (#1025): erst der Start-Dialog, danach die Tour.
          Nie zwei Schleier uebereinander (#864) — die Tour wartet. */}
      <OnboardingTour open={tourOpen && !welcomeOpen} onClose={() => setTourOpen(false)} />
      <StartDialog
        open={welcomeOpen}
        onNew={() => void handleNewProject()}
        onOpen={() => void openProject()}
        onDemo={() => {
          useProjectStore.getState().loadDemoProject()
          window.setTimeout(() => triggerCanvasFitView(), 80)
        }}
        onClose={dismissWelcome}
      />
      {videohubExport.open && (
        <ProSchranke funktion="videohub-konfig" offen onClose={closeVideohubExport}>
          <VideohubExportDialog
            onClose={closeVideohubExport}
            preselectedDeviceId={videohubExport.deviceId}
            initialShowMatrix={videohubExport.initialShowMatrix}
          />
        </ProSchranke>
      )}
      {cameraMultiview.open && <CameraMultiviewDialog onClose={closeCameraMultiview} />}
      <CompanionExportDialog />
      {greengoExport.open && (
        <GreenGoExportDialog onClose={closeGreenGoExport} />
      )}
      {regieSignaleOpen && <RegieSignaleDialog onClose={() => setRegieSignaleOpen(false)} />}
      {atemDialog.open && (
        <ProSchranke funktion="atem-konfig" offen onClose={closeAtemDialog}>
          <AtemDialog onClose={closeAtemDialog} preselectedDeviceId={atemDialog.deviceId} />
        </ProSchranke>
      )}
      {atemMvLayout.open && (
        <ProSchranke funktion="atem-konfig" offen onClose={closeAtemMvLayout}>
          <MultiviewerLayoutView deviceId={atemMvLayout.deviceId} onClose={closeAtemMvLayout} />
        </ProSchranke>
      )}
      <AtemMvConfigDialog />
      <AtemAudioRouterDialog />
      <DrumMicingDialog />
      <WirelessRigDialog />
      <RundownDialog />
      <SurveyDialog />
      <FotoAnsicht />
      <DokumenteDialog />
      <DeliveryDialog />
      <AdernDialog />
      <BerichtEditorDialog />
      <FrontplattenDialog />
      <LedWallDialog />
      <OscEmpfangPanel />
      <ReconcileDialog />
      <LocationBomDialog />
      {rackEditorOpen && (
        <Suspense fallback={null}>
          <RackEditorDialog />
        </Suspense>
      )}
      {hausDialogOpen && (
        <Suspense fallback={null}>
          <HausDialog />
        </Suspense>
      )}
      {gebaeude3dOpen && (
        <Suspense fallback={null}>
          <Gebaeude3DDialog />
        </Suspense>
      )}
      <MobileShareDialog />
      <CloudDialog />
      <AboutDialog />
      <PatchListDialog />
      <GeraeteDatenblattHost />
      <InstallationDocsDialog />
      <BandwidthCalculatorDialog />
      <PowerCalculatorDialog />
      <RecordingStorageCalculatorDialog />
      <ProjectionCalculatorDialog />
      <BulkConnectDialog />
      <AnalysisDialog />
      <PlanCheckPanel />
      <ShortcutsHelp />
      <CommandPalette />
      <RevisionsDialog />
      <UmbauDialog />
      <AiPlanGenDialog />
      <KiVorschlagDialog />
      <PlanFrageDialog />
      <CsvImportDialog />
      <ErpAbgleichDialog />
      <GdtfMvrImportDialog />
      <IfcImportDialog />
      <Toast />
      <NotizenDialog />
      <TemplatesDialog />
      <CableContextMenu />
      <ScopeDialogHost />
      <AnnotationsPanelHost />
      <GrundrissPanel />
      <SymbolPanel />
      <ExportDialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        onExportPdf={(theme, vector, pageSize, monochrom, jeEbene) =>
          handleExportPdf(theme, vector ?? false, pageSize ?? 'auto', monochrom ?? false, jeEbene ?? false)
        }
        onPrintPdf={(theme) => handlePrintPdf(theme)}
        onExportImage={(format) => handleExportImage(format)}
      />

      <InventoryDialog
        open={inventoryOpen}
        onClose={() => useUiStore.getState().closeInventory()}
      />

      <ProjectMetaDialog
        open={metaDialog !== null}
        mode={metaDialog?.mode ?? 'edit'}
        discardWarning={metaDialog?.discardWarning}
        initial={project.metadata}
        onCancel={() => setMetaDialog(null)}
        onConfirm={(patch) => void handleMetaConfirm(patch)}
      />

      <CableBomDialog open={cableBomOpen} onClose={() => setCableBomOpen(false)} />
      <PlanCompareDialog open={planCompareOpen} onClose={() => setPlanCompareOpen(false)} />
      <DocumentLogDialog open={documentLogOpen} onClose={() => setDocumentLogOpen(false)} />

      <PdfExportDialog
        open={pdfExportOpen}
        theme={pdfTheme}
        onThemeChange={setPdfTheme}
        vector={pdfVectorMode}
        onVectorChange={setPdfVectorMode}
        onClose={() => setPdfExportOpen(false)}
        onExport={() => {
          setPdfExportOpen(false)
          void handleExportPdf(pdfTheme, pdfVectorMode)
        }}
      />

      {cableEdit.open && editCable && (
        <CableEditDialog
          cable={editCable}
          onSave={(patch) => updateCable(editCable.id, patch)}
          onClose={closeCableEdit}
        />
      )}

      {showCableDialog && (
        <CableDialog
          fromPort={fromPort}
          toPort={toPort}
          fromDev={fromDev}
          toDev={toDev}
          richtungsHinweis={richtungsHinweis}
          defaultVideoFormat={project.metadata.defaultVideoFormat}
          onCancel={closeCableDialog}
          onCreate={createCableWithPlanCheck}
        />
      )}
      {/* #294 — Port-Konflikt-Dialog: erscheint wenn der User auf einen
          bereits belegten Ziel-Port zieht. Default-Action: Abbrechen, damit
          eine versehentliche Enter-Taste den Konflikt nicht still ersetzt. */}
      {portConflict && (() => {
        const conflictingCables = project.cables.filter((c) =>
          portConflict.conflictingCableIds.includes(c.id),
        )
        const targetEqId = portConflict.connection.target ?? ''
        const targetEq = getEquipmentById(project.equipment, targetEqId)
        const targetPort = targetEq
          ? [...targetEq.inputs, ...targetEq.outputs].find(
              (p) => p.id === portConflict.connection.targetHandle,
            )
          : undefined
        return (
          <ModalShell
            open
            onClose={cancelPortConflict}
            title={t('app.portConflict.title', 'Port already in use')}
            titleIcon={<Icon icon={AlertTriangle} size="md" className="text-cp-warn" />}
            footer={
              <DialogActions>
                <Button onClick={cancelPortConflict}>{t('common.cancel', 'Cancel')}</Button>
                <Button variant="danger" onClick={resolvePortConflictByReplace} data-autofocus>
                  {t('app.portConflict.okReplace', 'Replace')}
                </Button>
              </DialogActions>
            }
          >
              <div className="text-cp-base">
                <p className="mb-2">
                  {t('app.portConflict.targetPortLabel', 'The target port')}{' '}
                  <span className="font-mono text-amber-200">
                    {targetEq?.name ?? '?'} · {targetPort?.name ?? '?'}
                  </span>{' '}
                  {t('app.portConflict.alreadyConnectedBy', 'is already connected by')}{' '}
                  <strong>
                    {conflictingCables.length === 1
                      ? t('app.portConflict.oneCable', '1 cable')
                      : format(t('app.portConflict.nCables', '{n} cables'), {
                          n: conflictingCables.length,
                        })}
                  </strong>{' '}
                  {t('app.portConflict.connected', 'in use:')}
                </p>
                <ul className="mb-3 max-h-32 space-y-1 overflow-auto border border-cp-border bg-cp-surface-3 p-2 text-cp-xs">
                  {conflictingCables.map((c) => {
                    const srcEq = getEquipmentById(project.equipment, c.fromEquipmentId)
                    const srcPort = srcEq
                      ? [...srcEq.inputs, ...srcEq.outputs].find((p) => p.id === c.fromPortId)
                      : undefined
                    return (
                      <li key={c.id} className="font-mono text-cp-text-secondary">
                        {srcEq?.name ?? '?'} · {srcPort?.name ?? '?'} →{' '}
                        {targetEq?.name ?? '?'} · {targetPort?.name ?? '?'}
                        {c.name ? (
                          <span className="ml-1 text-cp-text-faint">({c.name})</span>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
                <p className="text-[12px] text-cp-text-muted">
                  {t(
                    'app.portConflict.hint',
                    '"Replace" removes the above connection(s) and creates the new cable. "Cancel" discards the connect attempt.',
                  )}
                </p>
              </div>
          </ModalShell>
        )
      })()}
      {/* ADR-005, Regel 3 — was die Heilung beim Laden verworfen hat, wird
          gesagt. Vorher war das strukturell unmoeglich: healProjectPositions
          ist eine reine Funktion ohne Weg zur Oberflaeche, also verschwand
          alles Verworfene definitionsgemaess still. Eine verworfene
          Signalquellen-Rolle nimmt die Tally-Adresse der Kamera mit. */}
      {hasDrops(lastLoadReport) && lastLoadReport && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-[210] w-[560px] max-w-[92vw] -translate-x-1/2 rounded-cp-card border border-cp-warn/60 bg-cp-surface-1 p-4"
        >
          <div className="mb-1 flex items-start justify-between gap-3">
            <div className="text-cp-sm font-semibold text-cp-warn">
              {t(
                'app.loadReport.title',
                'Some records could not be loaded',
              )}
            </div>
            <button
              type="button"
              onClick={dismissLoadReport}
              className="bg-cp-surface-4 px-2 py-0.5 text-cp-xs hover:bg-cp-surface-5"
            >
              {t('common.ok', 'OK')}
            </button>
          </div>
          <ul className="max-h-40 space-y-0.5 overflow-y-auto text-cp-xs text-cp-text-secondary">
            {lastLoadReport.drops.slice(0, 20).map((d, i) => (
              <li key={`${d.kind}-${d.label}-${i}`}>
                {dropArtLabel(t, d.kind)}
                {d.label ? ` „${d.label}"` : ''}
                {' — '}
                {dropGrundLabel(t, d.reason)}
              </li>
            ))}
          </ul>
          <div className="mt-2 text-cp-xs text-cp-text-muted">
            {t(
              'app.loadReport.hint',
              'Devices that pointed at these roles lost their assignment — including the TSL address used for tally. Saving overwrites the file with this state.',
            )}
          </div>
        </div>
      )}

      {/* ADR-005, Regel 3 — Handy-Kabel, die der Desktop abgelehnt hat. Das
          Handy hat dem Techniker vorher nur „gesendet" gemeldet und kann von
          der Ablehnung nichts wissen: der Server bestätigt den JSON-Empfang,
          bevor hier entschieden wird. Wer den Plan besitzt, sieht es hier. */}
      {hasMobileDrops(lastMobileDrop) && lastMobileDrop && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-[210] w-[560px] max-w-[92vw] -translate-x-1/2 rounded-cp-card border border-cp-warn/60 bg-cp-surface-1 p-4"
        >
          <div className="mb-1 flex items-start justify-between gap-3">
            <div className="text-cp-sm font-semibold text-cp-warn">
              {t(
                'app.mobileDrop.title',
                'Cables sent from a phone were not taken over',
              )}
            </div>
            <button
              type="button"
              onClick={dismissMobileDrop}
              className="bg-cp-surface-4 px-2 py-0.5 text-cp-xs hover:bg-cp-surface-5"
            >
              {t('common.ok', 'OK')}
            </button>
          </div>
          <ul className="max-h-40 space-y-0.5 overflow-y-auto text-cp-xs text-cp-text-secondary">
            {lastMobileDrop.drops.slice(0, 20).map((d, i) => (
              <li key={`${d.reason}-${d.label}-${i}`}>
                {t('app.mobileDrop.cable', 'Cable')}
                {d.label ? ` „${d.label}"` : ''}
                {' — '}
                {d.reason === 'plan-locked'
                  ? t('app.mobileDrop.planLocked', 'the plan is locked or finalized')
                  : d.reason === 'equipment-gone'
                    ? t('app.mobileDrop.equipmentGone', 'that device is no longer in the plan')
                    : d.reason === 'port-gone'
                      ? t('app.mobileDrop.portGone', 'that port no longer exists on this device')
                      : t('app.mobileDrop.duplicate', 'this connection is already in the plan')}
              </li>
            ))}
          </ul>
          <div className="mt-2 text-cp-xs text-cp-text-muted">
            {t(
              'app.mobileDrop.hint',
              'The phone only reported "sent" to the technician — it cannot know about the rejection. Someone out on site may be waiting for a cable that never reaches the plan.',
            )}
          </div>
        </div>
      )}
      {pdfProgress.active && (
        <BodyPortal>
        <div className="fixed inset-0 z-[200] flex items-center justify-center cp-scrim backdrop-blur-sm">
          <div className="w-[420px] max-w-[90vw] rounded-cp-card border border-cp-border bg-cp-surface-1 p-5 text-cp-text">
            <div className="mb-3 flex items-center gap-3">
              <div className="h-3 w-3 animate-pulse bg-sky-400" />
              <h2 className="text-cp-base font-semibold">{t('app.pdfProgress.title', 'PDF is being created…')}</h2>
            </div>
            <div className="mb-3 h-1.5 w-full overflow-hidden bg-cp-surface-2">
              <div className="h-full w-full origin-left animate-pulse bg-sky-500" />
            </div>
            <div className="text-cp-xs text-cp-text-secondary">{pdfProgress.phase}</div>
            {pdfProgress.detail && (
              <div className="mt-1 text-cp-xs text-cp-text-muted">{pdfProgress.detail}</div>
            )}
            <div className="mt-3 text-cp-xs text-cp-text-muted">
              {t('app.pdfProgress.hint', 'Large plans may take a few seconds. Please do not cancel.')}
            </div>
          </div>
        </div>
        </BodyPortal>
      )}
    </div>
  )
}

interface PdfExportDialogProps {
  open: boolean
  theme: 'dark' | 'light'
  onThemeChange: (theme: 'dark' | 'light') => void
  vector: boolean
  onVectorChange: (vector: boolean) => void
  onClose: () => void
  onExport: () => void
}

const PdfExportDialog = ({
  open,
  theme,
  onThemeChange,
  vector,
  onVectorChange,
  onClose,
  onExport,
}: PdfExportDialogProps) => {
  const t = useTranslation()
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={t('pdfExport.title', 'Export plan as PDF')}
      footer={
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel', 'Cancel')}</Button>
          <Button variant="primary" onClick={onExport} data-autofocus>
            {t('pdfExport.exportBtn', 'Export PDF')}
          </Button>
        </DialogActions>
      }
    >
        <div className="space-y-3">
          {/* Layer-Sichtbarkeit — uebernimmt die Chip-Komponente aus
              der Canvas-Toolbar. Same store, daher synchronisiert sich
              die Auswahl bidirektional mit dem Canvas. Damit kann der
              User z.B. nur die Video-Ebene drucken indem er alle
              anderen Chips deaktiviert. */}
          <fieldset className="border border-cp-border p-3">
            <legend className="px-1 text-cp-xs text-cp-text-muted">
              {t('pdfExport.layers.title', 'Layers (included in PDF)')}
            </legend>
            <div className="-mx-1 flex flex-wrap gap-1">
              <LayerVisibilityChips />
            </div>
            <p className="mt-2 text-cp-xs text-cp-text-muted">
              {t(
                'pdfExport.layers.hint',
                'Click on a chip to toggle the layer for canvas AND PDF. Example: only print video ⇒ disable all other chips.',
              )}
            </p>
          </fieldset>
          <fieldset className="border border-cp-border p-3">
            <legend className="px-1 text-cp-xs text-cp-text-muted">
              {t('pdfExport.bg.title', 'Background')}
            </legend>
            <label className="mb-2 flex cursor-pointer items-center gap-2 text-cp-xs text-cp-text-bright">
              <input
                type="radio"
                name="pdf-bg-theme"
                checked={theme === 'light'}
                onChange={() => onThemeChange('light')}
              />
              {t('pdfExport.bg.light', 'Light')}
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-cp-xs text-cp-text-bright">
              <input
                type="radio"
                name="pdf-bg-theme"
                checked={theme === 'dark'}
                onChange={() => onThemeChange('dark')}
              />
              {t('pdfExport.bg.dark', 'Dark')}
            </label>
          </fieldset>
          {/* v7.9.97 — Vektor-PDF Beta. Default aus, damit alle
              bestehenden Workflows die bekannte Raster-Pipeline
              nutzen. Wenn an: Text bleibt im PDF als echter Text,
              keine Pixelung beim Zoom. */}
          <fieldset className="border border-cp-border p-3">
            <legend className="px-1 text-cp-xs text-cp-text-muted">
              {t('pdfExport.render.title', 'Render mode')}
            </legend>
            <label className="mb-2 flex cursor-pointer items-start gap-2 text-cp-xs text-cp-text-bright">
              <input
                type="radio"
                name="pdf-render-mode"
                checked={!vector}
                onChange={() => onVectorChange(false)}
              />
              <span>
                {t('pdfExport.render.raster', 'Raster (classic)')}
                <span className="block text-cp-xs text-cp-text-muted">
                  {t(
                    'pdfExport.render.rasterHint',
                    'JPEG snapshot of the canvas. Reliable, but blurry at high zoom in the PDF.',
                  )}
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-cp-xs text-cp-text-bright">
              <input
                type="radio"
                name="pdf-render-mode"
                checked={vector}
                onChange={() => onVectorChange(true)}
              />
              <span>
                {t('pdfExport.render.vector', 'Vector')}
                <span className="block text-cp-xs text-cp-text-muted">
                  {t(
                    'pdfExport.render.vectorHint',
                    'Chromium printToPDF. Text stays selectable & sharp at any zoom. Smaller file size.',
                  )}
                </span>
              </span>
            </label>
          </fieldset>
        </div>
    </ModalShell>
  )
}

interface CableEditDialogProps {
  cable: Cable
  onSave: (patch: Partial<Cable>) => void
  onClose: () => void
}

const CableEditDialog = ({ cable, onClose, onSave }: CableEditDialogProps) => {
  const t = useTranslation()
  const equipment = useProjectStore((state) => state.project.equipment)
  const cables = useProjectStore((state) => state.project.cables)
  // Issue #64: include user-defined custom cable specs in the dropdown
  // so editing a cable that uses a custom type doesn't lose the
  // reference. Built-ins + custom share the same shape.
  const customCableSpecs = useUiStore((s) => s.customCableSpecs)
  const cableSpecOverrides = useUiStore((s) => s.cableSpecOverrides)
  const fullCableCatalog = useMemo(
    () => [
      ...cableCatalog.map((spec) => {
        const ov = cableSpecOverrides[spec.id]
        return ov ? { ...spec, ...ov, id: spec.id } : spec
      }),
      ...customCableSpecs,
    ],
    [customCableSpecs, cableSpecOverrides],
  )
  const customConnectorTypes = useUiStore((s) => s.customConnectorTypes)
  const customSignalStandards = useUiStore((s) => s.customSignalStandards)
  const allConnectorOptions = useMemo(
    () =>
      [
        ...ALL_CONNECTOR_TYPES,
        ...customConnectorTypes.filter((c) => !ALL_CONNECTOR_TYPES.includes(c as ConnectorType)),
      ] as ConnectorType[],
    [customConnectorTypes],
  )
  const allStandardOptions = useMemo(
    () =>
      [
        ...ALL_SIGNAL_STANDARDS,
        ...customSignalStandards.filter((s) => !ALL_SIGNAL_STANDARDS.includes(s as SignalStandard)),
      ] as SignalStandard[],
    [customSignalStandards],
  )

  const initialCustomConnectorType: ConnectorType =
    cable.type === 'Custom' ? 'Custom' : (cable.type as ConnectorType)
  const [specId, setSpecId] = useState<string>(cable.cableSpecId ?? CUSTOM_CABLE_SPEC_ID)
  const [customConnectorType, setCustomConnectorType] = useState<ConnectorType>(initialCustomConnectorType)
  const [customStandard, setCustomStandard] = useState<SignalStandard>(cable.standard ?? 'Generic')
  const selected: CableSpec = specId === CUSTOM_CABLE_SPEC_ID
    ? makeCustomCableSpec(customConnectorType, cable.color)
    : (fullCableCatalog.find((c) => c.id === specId) ?? fullCableCatalog[0])
  const [standard, setStandard] = useState<SignalStandard | undefined>(
    cable.standard ?? (specId === CUSTOM_CABLE_SPEC_ID ? customStandard : pickHighestSdiStandard(selected.standards)),
  )
  const [length, setLength] = useState(cable.length)
  // v7.9.68 / #182 — Bei Wireless-Links wird im UI maxRange statt length
  // angezeigt; lokaler State spiegelt das.
  const [maxRange, setMaxRange] = useState<number | undefined>(cable.maxRange)
  const [name, setName] = useState(cable.name)
  const [color, setColor] = useState(cable.color)
  const [notes, setNotes] = useState(cable.notes ?? '')

  // Endpoint editing state — initialized from the cable, mutable via dropdowns.
  const [fromEquipmentId, setFromEquipmentId] = useState<string>(cable.fromEquipmentId)
  const [fromPortId, setFromPortId] = useState<string>(cable.fromPortId)
  const [toEquipmentId, setToEquipmentId] = useState<string>(cable.toEquipmentId)
  const [toPortId, setToPortId] = useState<string>(cable.toPortId)

  // Look up devices + ports. We search inputs+outputs because connectionMode
  // is Loose and a cable can attach to either side regardless of direction.
  const portsOf = (eq?: EquipmentItem): (Port & { _side: 'in' | 'out' })[] => {
    if (!eq) return []
    const ins = (eq.inputs ?? []).map((p) => ({ ...p, _side: 'in' as const }))
    const outs = (eq.outputs ?? []).map((p) => ({ ...p, _side: 'out' as const }))
    return [...outs, ...ins]
  }
  const findPort = (eqId: string, portId: string): Port | undefined => {
    const eq = equipment.find((e) => e.id === eqId)
    return eq?.outputs.find((p) => p.id === portId) ?? eq?.inputs.find((p) => p.id === portId)
  }

  const fromDev = getEquipmentById(equipment, fromEquipmentId)
  const toDev = getEquipmentById(equipment, toEquipmentId)
  const fromPort = findPort(fromEquipmentId, fromPortId)
  const toPort = findPort(toEquipmentId, toPortId)

  // Detect whether the chosen ports are already in use by *another* cable.
  // Each port should only be used by one cable; a cable can legitimately keep
  // its own existing endpoint, so we exclude this cable's id.
  const portConflict = (eqId: string, portId: string): Cable | undefined => {
    if (!eqId || !portId) return undefined
    // #595 — Geraet UND Port (lib/portOccupancy).
    return cables.find(
      (c) => c.id !== cable.id && cableTouches(c, { equipmentId: eqId, portId }),
    )
  }
  const fromConflict = portConflict(fromEquipmentId, fromPortId)
  const toConflict = portConflict(toEquipmentId, toPortId)
  const sameEndpoints =
    fromEquipmentId &&
    toEquipmentId &&
    fromEquipmentId === toEquipmentId &&
    fromPortId === toPortId

  const onSelectSpec = (id: string) => {
    setSpecId(id)
    if (id === CUSTOM_CABLE_SPEC_ID) {
      setStandard(customStandard)
      return
    }
    const spec = fullCableCatalog.find((c) => c.id === id)
    if (!spec) return
    setStandard(pickHighestSdiStandard(spec.standards))
  }

  // When the user picks a different device, default the port to the first
  // available one so the dialog never shows an inconsistent state.
  const onSelectFromEquipment = (id: string) => {
    setFromEquipmentId(id)
    const eq = equipment.find((e) => e.id === id)
    const first = eq?.outputs[0]?.id ?? eq?.inputs[0]?.id ?? ''
    setFromPortId(first)
  }
  const onSelectToEquipment = (id: string) => {
    setToEquipmentId(id)
    const eq = equipment.find((e) => e.id === id)
    const first = eq?.inputs[0]?.id ?? eq?.outputs[0]?.id ?? ''
    setToPortId(first)
  }

  // v7.9.68 / #182 — Bei Wireless gibt es keine "Länge"; daher auch keine
  // Längen-Warnung anzeigen.
  const lengthWarning =
    !cable.wireless && selected.maxLengthMeters && (length ?? 0) > selected.maxLengthMeters
      ? format(
          t(
            'cable.lengthWarning',
            'Length exceeds recommended maximum of {max} m for {name}.',
          ),
          { max: selected.maxLengthMeters, name: selected.name },
        )
      : null

  const submit = () => {
    onSave({
      name,
      length,
      // v7.9.68 / #182 — Bei Wireless wird maxRange anstelle von length
      // geschrieben (length bleibt erhalten falls vorhanden, hat aber im
      // UI keine Bedeutung mehr).
      ...(cable.wireless ? { maxRange } : {}),
      color,
      notes,
      cableSpecId: specId === CUSTOM_CABLE_SPEC_ID ? undefined : selected.id,
      // #1278 — erst ein WECHSEL auf einen Typ mit zwei Steckern traegt sie ein;
      // von Hand gesetzte Enden bleiben sonst stehen.
      ...(specId !== (cable.cableSpecId ?? CUSTOM_CABLE_SPEC_ID) && specId !== CUSTOM_CABLE_SPEC_ID
        ? endenAusKabeltyp(selected, fromPort?.connectorType)
        : {}),
      type: connectorToCableType(specId === CUSTOM_CABLE_SPEC_ID ? customConnectorType : selected.connectorType),
      standard: specId === CUSTOM_CABLE_SPEC_ID ? customStandard : standard,
      fromEquipmentId,
      fromPortId,
      toEquipmentId,
      toPortId,
    })
    onClose()
  }

  const sortedEquipment = useMemo(
    () => [...equipment].sort((a, b) => a.name.localeCompare(b.name)),
    [equipment],
  )

  return (
    <ModalShell
      open
      onClose={onClose}
      title={t('cable.edit.title', 'Edit cable')}
      maxWidth="lg"
      footer={
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel', 'Cancel')}</Button>
          <Button variant="primary" onClick={submit} disabled={!!sameEndpoints}>
            {t('common.save', 'Save')}
          </Button>
        </DialogActions>
      }
    >

        <div className="space-y-2 text-cp-base">
          <label className="block">
            Kabeltyp
            <select
              value={specId}
              onChange={(e) => onSelectSpec(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
            >
              <option value={CUSTOM_CABLE_SPEC_ID}>★ Custom Cable…</option>
              {fullCableCatalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.connectorType})
                </option>
              ))}
            </select>
          </label>

          {specId === CUSTOM_CABLE_SPEC_ID && (
            <div className="grid grid-cols-2 gap-2 border border-cp-border bg-cp-surface-3/60 p-2">
              <label className="block">
                Connector Type
                <select
                  value={customConnectorType}
                  onChange={async (e) => {
                    const v = e.target.value
                    if (v === '__new__') {
                      const name = (
                        await promptDialog(
                          t('app.connector.newPrompt', 'New connector type (e.g. "Speakon NL4"):'),
                        )
                      )?.trim()
                      if (name) {
                        useUiStore.getState().addCustomConnectorType(name)
                        setCustomConnectorType(name as ConnectorType)
                      }
                      return
                    }
                    setCustomConnectorType(v as ConnectorType)
                  }}
                  className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
                >
                  {allConnectorOptions.map((type) => (
                    <option key={type} value={type}>
                      {type}
                      {customConnectorTypes.includes(type as string) ? ' (custom)' : ''}
                    </option>
                  ))}
                  <option value="__new__">{t('cable.edit.newConnectorType', '+ New connector type…')}</option>
                </select>
              </label>
              <label className="block">
                Signalstandard
                <select
                  value={customStandard}
                  onChange={async (e) => {
                    const v = e.target.value
                    if (v === '__new__') {
                      const name = (
                        await promptDialog(
                          t('app.standard.newPrompt', 'New signal standard (e.g. "Madi 64ch"):'),
                        )
                      )?.trim()
                      if (name) {
                        useUiStore.getState().addCustomSignalStandard(name)
                        setCustomStandard(name as SignalStandard)
                        setStandard(name as SignalStandard)
                      }
                      return
                    }
                    const next = v as SignalStandard
                    setCustomStandard(next)
                    setStandard(next)
                  }}
                  className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
                >
                  {allStandardOptions.map((item) => (
                    <option key={item} value={item}>
                      {item}
                      {customSignalStandards.includes(item as string) ? ' (custom)' : ''}
                    </option>
                  ))}
                  <option value="__new__">{t('cable.edit.newSignalStandard', '+ New signal standard…')}</option>
                </select>
              </label>
            </div>
          )}

          {selected.standards.length > 1 && (
            <label className="block">
              Signalstandard
              <select
                value={standard ?? ''}
                onChange={(e) => setStandard(e.target.value as SignalStandard)}
                className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
              >
                {selected.standards.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            {cable.wireless ? (
              <label className="block">
                Max. Reichweite (m)
                <input
                  type="number"
                  min={0}
                  value={maxRange ?? ''}
                  placeholder={t('cable.field.maxReachPlaceholder', 'e.g. 100')}
                  onChange={(e) => {
                    const v = e.target.value
                    setMaxRange(v === '' ? undefined : Number(v))
                  }}
                  className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
                />
              </label>
            ) : (
              <label className="block">
                {t('cable.field.lengthM', 'Length (m)')}
                <input
                  type="number"
                  min={0}
                  value={length}
                  onChange={(e) => setLength(Number(e.target.value))}
                  className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
                />
              </label>
            )}
            <label className="block">
              {t('cable.field.color', 'Colour')}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="mt-1 h-10 w-full border border-cp-border bg-cp-surface-3 p-1"
              />
            </label>
          </div>

          {/* Endpoint editor as collapsible accordion below color. Compact
              summary always visible (current routing); expand to change
              device/port on either side. */}
          <details open className="border border-cp-border bg-cp-surface-3/50">
            <summary className="cursor-pointer select-none px-2 py-1.5 text-cp-xs text-cp-text-secondary hover:bg-cp-surface-2/40">
              <span className="font-semibold text-cp-text-muted">{t('cable.edit.connection', 'Connection')}</span>
              <span className="ml-2 text-cp-text-secondary">
                {fromDev?.name ?? '?'} · {fromPort?.name ?? cable.fromPortId}
                <span className="mx-1 text-cp-text-faint">→</span>
                {toDev?.name ?? '?'} · {toPort?.name ?? cable.toPortId}
              </span>
            </summary>
            <div className="border-t border-cp-border p-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="mb-0.5 text-cp-xs text-cp-text-muted">{t('cable.fromDeviceShort', 'From device')}</div>
                  <select
                    aria-label={t('cable.aria.fromDevice', 'Source device')}
                    value={fromEquipmentId}
                    onChange={(e) => onSelectFromEquipment(e.target.value)}
                    className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
                  >
                    {sortedEquipment.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.name}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 text-cp-xs text-cp-text-muted">Port</div>
                  <select
                    aria-label={t('cable.aria.fromPort', 'Source port')}
                    value={fromPortId}
                    onChange={(e) => setFromPortId(e.target.value)}
                    className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
                  >
                    {portsOf(fromDev).map((p) => {
                      const inUse = !!portConflict(fromEquipmentId, p.id)
                      return (
                        <option key={p.id} value={p.id}>
                          {p._side === 'out' ? '⇢ ' : '⇠ '}
                          {p.name} ({p.connectorType}){inUse ? ' • belegt' : ''}
                        </option>
                      )
                    })}
                  </select>
                </div>
                <div>
                  <div className="mb-0.5 text-cp-xs text-cp-text-muted">{t('cable.toDeviceShort', 'To device')}</div>
                  <select
                    aria-label={t('cable.aria.toDevice', 'Target device')}
                    value={toEquipmentId}
                    onChange={(e) => onSelectToEquipment(e.target.value)}
                    className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
                  >
                    {sortedEquipment.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.name}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 text-cp-xs text-cp-text-muted">Port</div>
                  <select
                    aria-label={t('cable.aria.toPort', 'Target port')}
                    value={toPortId}
                    onChange={(e) => setToPortId(e.target.value)}
                    className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
                  >
                    {portsOf(toDev).map((p) => {
                      const inUse = !!portConflict(toEquipmentId, p.id)
                      return (
                        <option key={p.id} value={p.id}>
                          {p._side === 'out' ? '⇢ ' : '⇠ '}
                          {p.name} ({p.connectorType}){inUse ? ' • belegt' : ''}
                        </option>
                      )
                    })}
                  </select>
                </div>
              </div>

              {fromConflict && (
                <div className="mt-2 flex items-center gap-1.5 bg-amber-900/50 px-2 py-1 text-cp-xs text-amber-100">
                  <Icon icon={AlertTriangle} size="xs" />
                  {format(t('cable.create.warn.fromBusy', 'Source port is already in use by cable "{name}".'), { name: fromConflict.name })}
                </div>
              )}
              {toConflict && (
                <div className="mt-1 flex items-center gap-1.5 bg-amber-900/50 px-2 py-1 text-cp-xs text-amber-100">
                  <Icon icon={AlertTriangle} size="xs" />
                  {format(t('cable.create.warn.toBusy', 'Target port is already in use by cable "{name}".'), { name: toConflict.name })}
                </div>
              )}
              {sameEndpoints && (
                <div className="mt-1 flex items-center gap-1.5 bg-red-900/50 px-2 py-1 text-cp-xs text-red-100">
                  <Icon icon={AlertTriangle} size="xs" />
                  {t('cable.create.warn.samePort', 'Source and target point to the same port.')}
                </div>
              )}
            </div>
          </details>

          <label className="block">
            {t('cable.edit.notes', 'Notes')}
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
              rows={2}
            />
          </label>
        </div>

        {lengthWarning && (
          <div className="mt-3 flex items-center gap-1.5 bg-amber-900/50 p-2 text-cp-xs text-amber-100">
            <Icon icon={AlertTriangle} size="sm" />
            {lengthWarning}
          </div>
        )}

    </ModalShell>
  )
}
