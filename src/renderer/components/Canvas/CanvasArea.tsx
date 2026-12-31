import { hatSichBewegt } from '../../lib/ziehEnde'
import { sollStandAnlegen } from '../Project/umbauAktion'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { TranslatedControls } from './TranslatedControls'
import { useKartenHinweis } from '../../store/kartenHinweisStore'
import ReactFlow, {
  Background,
  MiniMap,
  ReactFlowProvider,
  applyEdgeChanges,
  applyNodeChanges,
  updateEdge,
  useReactFlow,
  useViewport,
  useStore as useFlowStore,
  useStoreApi,
  useUpdateNodeInternals,
  getRectOfNodes,
  getTransformForBounds,
  ConnectionMode,
  SelectionMode,
  BackgroundVariant,
  type Connection,
  type Edge,
  type Node,
  type OnConnect,
  type NodeChange,
  type EdgeChange,
} from 'reactflow'
import {
  useCanvasProjectStore as useProjectStore,
  useCanvasProjectStoreInstance,
} from '../../store/projectStoreContext'
import { projectHistory } from '../../store/projectHistory'
import { confirmDialog } from '../../lib/confirmDialog'
import { infoDialog } from '../../lib/infoDialog'
import { zeigeToast } from '../../lib/toast'
import { etageVon } from '../../lib/etagen'
import { inZeichenrichtung } from '../../lib/connectionDirection'
import { griffAusdehnung } from '../../lib/griffFlaeche'
import { useRaster } from '../../lib/aktuellesRaster'
import { planAblage, ziehtDateien } from '../../avplan/floorplan/planDatei'
import { inRahmenEingepasst, PLAN_ACCEPT, PLAN_PDF, planFehlerText, ungeeignetCode, ursprungUm } from '../../lib/grundriss/planUebernahme'
import { planUebernehmen } from '../Grundriss/planUebernehmen'
import { useUiStore } from '../../store/uiStore'
import { imFaecher, strangPlatzVon } from '../../lib/kabelStraenge'
import { useModule, useSettingsStore } from '../../store/settingsStore'
import { hatInnenansicht } from '../../lib/switching/entry'
import { hatSteuerung } from '../../lib/geraetSteuerung'
import { alleGrundrisse, etageAusKnotenId, grundrissKnotenId, grundrissVon, rahmenAm } from '../../lib/grundriss/etagenPlaene'
import { netKeyOf } from '../../lib/offPageNet'
import {
  MIME_ANNOTATION as ANNOTATION_DRAG_MIME,
  MIME_EQUIPMENT,
  MIME_GROUP_PRESET,
  MIME_RACK_PRESET,
} from '../../lib/dragDropMimes'
import { AnnotationCanvasOverlay } from '../Annotations/AnnotationCanvasOverlay'
import type { EquipmentItem, EquipmentTemplate } from '../../types/equipment'
import type { LocationFrame } from '../../types/location'
import { vergibKennungen } from '../../lib/geraeteKennung'
import { EquipmentNode } from './EquipmentNode'
import { useCanvasCableRouter } from './useCanvasCableRouter'
import { useCanvasKeyboardShortcuts, type CanvasClipboard } from './useCanvasKeyboardShortcuts'
import { locationForEquipment } from '../../lib/equipmentLocation'
import { computeEquipmentLayout } from '../../lib/equipmentLayout'
import { zonenInhalt, zoneLinksNachRechts, zoneBedarf } from '../../lib/zoneAusrichtung'
import { exportZone, type ZonenFormat } from '../../lib/zoneAusgabe'
import { FLOW_MIN_ZOOM, useFlowPause } from '../../hooks/useCanvasFlow'
import { useAlleElementeRendern } from '../../lib/alleElementeRendern'
import { CableEdge } from './CableEdge'
import { CanvasToolbar } from './CanvasToolbar'
import { LocationFrameNode } from './LocationFrameNode'
import { GrundrissNode } from './GrundrissNode'
import { FotoMarkeNode } from './FotoMarkeNode'
import { NotizMarkeNode } from './NotizMarkeNode'
import { notizAusMarkeId, notizMarkeId, notizRaum } from '../../lib/notizen'
import { istOffen } from '../../types/notiz'
import { fotoAusMarkeId, fotoDatum, fotoMarkeId, fotosMitPunkt } from '../../lib/fotoMasse'
import { SymbolNode } from './SymbolNode'
import { GrundrissKalibrierung } from '../Grundriss/GrundrissKalibrierung'
import { EINGEBAUTE_SYMBOLE } from '../../lib/symbole/eingebaut'
import { useGrundrissUi } from '../../store/grundrissUiStore'
import { PendingCableOverlay } from './PendingCableOverlay'
import { InlineSelectionToolbar } from './InlineSelectionToolbar'
import { hebeAusgewaehltesKabel } from '../../lib/kantenEbene'
import { vergleichsStreams } from '../../lib/scopes'
import { hasDesktopBridge } from '../../lib/bridge'
import { useScopeStore } from '../../store/scopeStore'
import { colorByLength } from '../../lib/cableColors'
import { promptDialog } from '../../lib/promptDialog'
import {
  setViewportCenterGetter,
  setCanvasSizeGetter,
  setCanvasSelectionClearer,
  setCanvasInteractionLockHandlers,
  setCanvasFitViewHandler,
  setCanvasFitRectHandler,
  setCanvasDuplicateHandler,
  setCanvasZoomHandlers,
  setCanvasSelectAllHandler,
  triggerCanvasFitView,
  triggerCanvasFitRect,
  setCanvasCenterOnHandler,
  measureOverlayFreeTop,
} from '../../lib/canvasViewport'
import { canArrangeInRack } from '../../lib/rackArrange'
import { CanvasSearch } from './CanvasSearch'
import { format, useTranslation } from '../../lib/i18n'
import { useAtemTallyFeed } from '../../hooks/useAtemTallyFeed'
import { useVideohubLinkFeed } from '../../hooks/useVideohubLinkFeed'
import { styleForLayer } from '../../lib/cableLayers'
import { cableVlan, cableVlanLabel, vlanColor, VLAN_NONE_COLOR, VLAN_TRUNK_COLOR } from '../../lib/cableVlan'
import { MONO_TINTE, monochromLabel } from '../../lib/monochromeSheet'
import { cableLabelName, cableLengthSuffix } from '../../lib/lastCableChoice'
import { addAnnotationAt } from '../../lib/annotationAuthor'
import { cableCatalog } from '../../types/cableSpec'
import { DRUCK_MS, LangerDruck } from '../../lib/langerDruck'
import { ansicht } from '../../lib/ansicht'
import { portAmKoerper } from '../../lib/portAmKoerper'

const nodeTypes = { equipment: EquipmentNode, location: LocationFrameNode, grundriss: GrundrissNode, symbol: SymbolNode, fotomarke: FotoMarkeNode, notizmarke: NotizMarkeNode }

/** Knoten, die weder Geraet noch Raum sind und ihre Aenderungen selbst
 *  verbuchen — die Geraete-Logik in `onNodesChange` bekommt sie nie zu sehen. */
const istEigenerKnoten = (id: string, symbolIds: Set<string>) =>
  etageAusKnotenId(id) !== undefined ||
  symbolIds.has(id) ||
  fotoAusMarkeId(id) !== undefined ||
  notizAusMarkeId(id) !== undefined
/** Knoten, deren Lage `eigeneKnotenAendern` schreibt (Plan, Symbol, Fotomarke #1187, Notizmarke #1356). */
const istEigenerTyp = (type: string | undefined) =>
  type === 'grundriss' || type === 'symbol' || type === 'fotomarke' || type === 'notizmarke'
const edgeTypes = { cable: CableEdge }

/**
 * Wird gerade eine Linie gezeichnet?
 *
 * #1175 — als ABFRAGE und nicht als Abonnement. `uiStore.pendingCable` ist ein
 * Objekt, das `addPendingWaypoint` bei JEDEM Knick ersetzt; haengt die Canvas
 * daran, baut sie die `nodes`-Liste neu, ReactFlow haelt daraufhin jeden
 * Knoten fuer geaendert und zeichnet Geraete, Griffe und Kanten neu. Gemessen
 * im Auslieferungsbau an 144 Geraeten: 59 ms je Knick bei 100 %, 91 ms bei
 * 400 % Zoom. Die Begruendung steht in `lib/pendingCableSicht.ts`.
 */
const zeichnetLinie = () => !!useUiStore.getState().pendingCable

// Ab dieser Planmenge zeichnet ReactFlow nur, was im Ausschnitt liegt.
// Darunter lohnt die Sichtbarkeitsrechnung nicht. Ausgaben schalten es ueber
// `mitAllenElementen` ab; MCP, Pruefen und DXF lesen den Store, nicht das DOM.
const GROSSER_PLAN_KNOTEN = 150
const GROSSER_PLAN_KANTEN = 250
const EDGE_UPDATER_RADIUS = 10

/** Haelt die Fluss-Animation an, wenn sie niemand sieht (`useFlowPause`). */
const FlowPause = () => {
  const weit = useFlowStore((s) => s.transform[2] < FLOW_MIN_ZOOM)
  useFlowPause(weit)
  return null
}

type CanvasMode = 'main' | 'rack'

/**
 * #zoomfix — Spiegelt JEDE Viewport-Änderung (inkl. PROGRAMMATISCHEM Zoom über
 * das Ansicht-Menü / die Toolbar-Buttons) in den Store, damit die StatusBar-
 * Zoom-Anzeige stimmt. ReactFlows `onMoveEnd` feuert nur bei Maus-/Wheel-Gesten,
 * NICHT bei `zoomIn/zoomOut/zoomTo({duration})` — daher zeigte die Anzeige nach
 * Menü-Zoom weiter „100 %", obwohl die Canvas tatsächlich zoomte. `useViewport()`
 * reflektiert dagegen den echten Viewport. Debounced geschrieben; setCanvasState
 * ist #382-history-gefiltert, erzeugt also keine Undo-Schritte.
 */
const ViewportStateSync = ({
  onChange,
}: {
  onChange: (x: number, y: number, zoom: number) => void
}) => {
  const { x, y, zoom } = useViewport()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => onChange(x, y, zoom), 150)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [x, y, zoom, onChange])
  return null
}

/**
 * #1031 — Haelt die Trefferflaeche der Port-Griffe bei kleinem Zoom gross
 * genug (Rechnung in `lib/griffFlaeche.ts`, Anwendung in index.css). Schreibt
 * nur zwei CSS-Variablen an den ReactFlow-Wrapper; kein Re-Render der Knoten.
 */
const GriffZoom = () => {
  const zoom = useFlowStore((s) => s.transform[2])
  const domNode = useFlowStore((s) => s.domNode)
  const { PORT_ROW, HANDLE_SIZE } = useRaster()
  useEffect(() => {
    if (!domNode) return
    const { aussen, vertikal } = griffAusdehnung(zoom, PORT_ROW, HANDLE_SIZE)
    domNode.style.setProperty('--cp-griff-aussen', `${aussen}px`)
    domNode.style.setProperty('--cp-griff-vertikal', `${vertikal}px`)
  }, [domNode, zoom, PORT_ROW, HANDLE_SIZE])
  return null
}

const CanvasContent = ({ mode = 'main' }: { mode?: CanvasMode }) => {
  const t = useTranslation()
  // Der Mischer-Zustand als Beobachtung. Er haengt am Canvas, weil der Canvas
  // ihn zeigt — nicht an `App`, wo er auch dann liefe, wenn niemand hinsieht.
  useAtemTallyFeed()
  // Der Kreuzpunkt-Zustand des Routers. Zweite Quelle neben dem Mischer; sie
  // meldet ihre eigene Haelfte ab, wenn sie ausfaellt.
  useVideohubLinkFeed()
  // #515 — stabile ID dieser CanvasArea-Instanz für die A*-Router-Registry.
  // Haupt- und Rack-Canvas teilen die Komponente, aber nicht die Instanz;
  // die ID hält ihre Router im Stack auseinander (siehe setCableRouter).
  const routerId = useId()
  // v7.9.9 — context-aware project store instance. Default = main store,
  // override = scratch store (z.B. RackInternalCanvas).
  const projectStoreInstance = useCanvasProjectStoreInstance()
  const project = useProjectStore((state) => state.project)
  const projectVersion = useProjectStore((state) => state.projectVersion)
  const updateEquipment = useProjectStore((state) => state.updateEquipment)
  const setEquipmentSizes = useProjectStore((state) => state.setEquipmentSizes)
  const addEquipment = useProjectStore((state) => state.addEquipment)
  // #ux — das Beispiel bringt seine Rack-Vorlage mit; sonst steht die
  // Rack-Karte einer frischen Installation leer (siehe `lib/demoRack.ts`).
  const loadDemoProjectIntoStore = useProjectStore((state) => state.loadDemoProject)
  const pasteEquipment = useProjectStore((state) => state.pasteEquipment)
  const pasteLocations = useProjectStore((state) => state.pasteLocations)
  const deleteEquipment = useProjectStore((state) => state.deleteEquipment)
  const deleteLocation = useProjectStore((state) => state.deleteLocation)
  const deleteCable = useProjectStore((state) => state.deleteCable)
  const queueConnection = useProjectStore((state) => state.queueConnection)
  const setSelection = useProjectStore((state) => state.setSelection)
  const toggleKabelAuswahl = useProjectStore((state) => state.toggleKabelAuswahl)
  const setKabelAuswahl = useProjectStore((state) => state.setKabelAuswahl)
  const kabelStraenge = useUiStore((s) => s.kabelStraenge)
  const raster = useRaster()
  const selectedCableId = useProjectStore((state) => state.selectedCableId)
  const setCanvasState = useProjectStore((state) => state.setCanvasState)
  const deleteSelected = useProjectStore((state) => state.deleteSelected)
  const reconnectCable = useProjectStore((state) => state.reconnectCable)
  const addOpenEndStub = useProjectStore((state) => state.addOpenEndStub)
  const updateLocation = useProjectStore((state) => state.updateLocation)
  const moveLocationWithContents = useProjectStore((state) => state.moveLocationWithContents)
  const snapToGrid = useUiStore((state) => state.snapToGrid)
  const gridSize = useUiStore((state) => state.gridSize)
  // Issue #71: user-configurable canvas background pattern + opacity.
  const bgVariant = useUiStore((state) => state.bgVariant)
  const bgOpacity = useUiStore((state) => state.bgOpacity)
  const customPalette = useUiStore((state) => state.customPalette)
  const canvasBgImageDark = useUiStore((state) => state.canvasBgImageDark)
  const canvasBgImageLight = useUiStore((state) => state.canvasBgImageLight)
  const canvasBgImageFit = useUiStore((state) => state.canvasBgImageFit)
  const cableColorMode = useUiStore((state) => state.cableColorMode)
  const cableLabelShortForm = useUiStore((state) => state.cableLabelShortForm)
  // #1036 — unnamed cables label themselves with their type's name.
  const customCableSpecs = useUiStore((state) => state.customCableSpecs)
  const labelSpecs = useMemo(() => [...cableCatalog, ...customCableSpecs], [customCableSpecs])
  const canvasTheme = useUiStore((state) => state.canvasTheme)
  // #914/#915 — was der Canvas gerade zeigt: Signalweg und ausgeblendete
  // Raeume/Etagen. Reine Ansicht, deshalb erst beim Uebergeben an ReactFlow
  // angewandt und nicht in `nodes`/`edges` (die spiegeln den Plan).
  const signalweg = useUiStore((state) => state.signalweg)
  const ausgeblendeteRaeume = useUiStore((state) => state.ausgeblendeteRaeume)
  const ausgeblendeteEtagen = useUiStore((state) => state.ausgeblendeteEtagen)
  const vollansicht = useUiStore((state) => state.vollansicht)
  const pdfExportThemeOverride = useUiStore((state) => state.pdfExportThemeOverride)
  const pdfExportMonochrome = useUiStore((state) => state.pdfExportMonochrome)
  // #1031 — Ein Ziehen laeuft: Kabel geben den Zeiger frei (index.css).
  const [verbindet, setVerbindet] = useState(false)
  const addPendingWaypoint = useUiStore((state) => state.addPendingWaypoint)
  const clearPendingCable = useUiStore((state) => state.clearPendingCable)
  const openCableEdit = useUiStore((state) => state.openCableEdit)
  const setHoveredCableId = useUiStore((state) => state.setHoveredCableId)
  const setHighlightedNetKey = useUiStore((state) => state.setHighlightedNetKey)
  // v7.8.7 — cable right-click context menu trigger.
  const openCableContextMenu = useUiStore((state) => state.openCableContextMenu)
  const openInnenansicht = useUiStore((state) => state.openInnenansicht)
  // #1240 — Innenansicht an Mischern und Kreuzschienen, nur mit Modul.
  const innenansichtAn = useSettingsStore((state) => state.enabledModules.switching)
  const openDatasheet = useUiStore((state) => state.openDatasheet)
  // #557 — Kontextmenüs schliessen sobald Canvas verschoben/gezoomt wird.
  const closeCableContextMenu = useUiStore((state) => state.closeCableContextMenu)
  // v7.9.3 — Projekt-Lock: 'finalized' und 'viewer' Modus blockieren
  // alle Bearbeitungs-Interaktionen am Canvas. Viewer kann zusätzlich
  // Annotations setzen (UI in CanvasToolbar + AnnotationsPanel).
  const projectMode = useProjectStore((s) => s.project.mode ?? 'editing')
  const projectIsLocked = projectMode === 'finalized' || projectMode === 'viewer'
  const festinstallationModul = useModule('festinstallation')
  // v7.9.67 / #177 — Toolbar-Sperren für ganze Objektarten.
  const canvasToolbarVisible = useUiStore((s) => s.canvasToolbarVisible)
  const lockFrames = useUiStore((s) => s.lockFrames)
  const lockEquipment = useUiStore((s) => s.lockEquipment)
  // #585 — Rack-Editor aus Doppelklick/Rechtsklick auf eine Rack-Black-Box.
  const triggerRackBuilderEditFromBlackBox = useUiStore(
    (s) => s.triggerRackBuilderEditFromBlackBox,
  )
  const wrapperRef = useRef<HTMLDivElement>(null)
  // Die laufende Beruehrung (#877). Eine Instanz je Flaeche: die Geste IST
  // der Zustand zwischen den Ereignissen.
  const druckRef = useRef(new LangerDruck())
  // Last screen-pixel mouse position over the canvas. Used by Strg++ quick-add
  // (#44) so the new device lands where the user pointed instead of always at
  // the viewport origin.
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null)
  const { screenToFlowPosition, setViewport, fitView, getEdges, getNodes, zoomIn, zoomOut, zoomTo, setCenter, fitBounds } = useReactFlow()
  const flowStore = useStoreApi()
  const updateCable = useProjectStore((state) => state.updateCable)
  const updateNodeInternals = useUpdateNodeInternals()
  const [interactionLocked, setInteractionLocked] = useState(false)
  const interactionLockedRef = useRef(false)
  const lockTokensRef = useRef(0)
  const lockTimersRef = useRef<number[]>([])

  const requestInteractionLock = useCallback((durationMs = 450) => {
    lockTokensRef.current += 1
    interactionLockedRef.current = true
    setInteractionLocked(true)
    const id = window.setTimeout(() => {
      lockTokensRef.current = Math.max(0, lockTokensRef.current - 1)
      if (lockTokensRef.current === 0) {
        interactionLockedRef.current = false
        setInteractionLocked(false)
      }
      lockTimersRef.current = lockTimersRef.current.filter((timer) => timer !== id)
    }, durationMs)
    lockTimersRef.current.push(id)
  }, [])

  const unlockInteractionNow = useCallback(() => {
    lockTokensRef.current = 0
    for (const id of lockTimersRef.current) {
      window.clearTimeout(id)
    }
    lockTimersRef.current = []
    interactionLockedRef.current = false
    setInteractionLocked(false)
  }, [])

  // Expose canvas viewport centre to non-canvas components (LibraryPanel)
  // so click-added equipment lands where the user is currently looking.
  useEffect(() => {
    setViewportCenterGetter(() => {
      const el = wrapperRef.current
      if (!el) return null
      const r = el.getBoundingClientRect()
      // #1035 — Mitte der FREIEN Flaeche, nicht unter Leiste und Suche.
      const top = measureOverlayFreeTop(el)
      return screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + top + (r.height - top) / 2 })
    })
    return () => setViewportCenterGetter(null)
  }, [screenToFlowPosition])

  // ═════════════════════════════════════════════════════════════════════
  // Die Kneif-Geste gehoert dem Plan, nicht dem Browser (Nutzer-Meldung
  // 2026-09-10: „Man kann das gesamte Fenster aus Versehen verschieben").
  //
  // Zwei Haelften, und nur zusammen halten sie:
  //
  //  1. `touch-action: none` am `.react-flow__renderer` (im Stilblatt).
  //     Das deckt Chrome, Firefox und den Fingerbetrieb auf iOS ab. Ohne
  //     es nimmt der Browser die Zwei-Finger-Geste VORWEG — ReactFlows
  //     eigener Zeiger-Handler kommt dann gar nicht erst dran.
  //  2. Safaris `gesture*`-Ereignisse. Die gibt es sonst nirgends, und ohne
  //     sie vergroessert Safari auf dem Trackpad weiter die Seite — auch
  //     dann, wenn `touch-action` steht: die Geste kommt dort nicht als
  //     Beruehrung an. Dieselbe Stelle steht im light-planner und in
  //     `src/mobile/MobileApp.tsx`; sie fehlte nur hier.
  //
  // Der Hoerer haengt am WRAPPER, nicht am Fenster: der Seiten-Zoom des
  // Browsers wird NICHT global abgeschaltet (kein `user-scalable=no`). Er
  // ist ein Zugaenglichkeits-Werkzeug und soll ueberall dort weiter
  // funktionieren, wo Text steht — nur nicht ueber dem Plan, der seinen
  // eigenen Zoom hat.
  useEffect(() => {
    const el = wrapperRef.current
    if (!el) return
    const stoppen = (e: Event) => e.preventDefault()
    el.addEventListener('gesturestart', stoppen)
    el.addEventListener('gesturechange', stoppen)
    el.addEventListener('gestureend', stoppen)
    return () => {
      el.removeEventListener('gesturestart', stoppen)
      el.removeEventListener('gesturechange', stoppen)
      el.removeEventListener('gestureend', stoppen)
    }
  }, [])

  // Gemessene Canvas-Groesse fuer Zoom-to-fit nach Importen bereitstellen.
  // Lazy Getter statt ResizeObserver: der Wert wird nur beim Import gebraucht
  // und ist so garantiert frisch (inkl. aktueller Panel-Breiten), ohne bei
  // jedem Resize State zu schreiben.
  // Nur die Haupt-Canvas registriert sich — das Rack-Overlay rendert dieselbe
  // Komponente und wuerde die Messung sonst verdraengen (vgl. #515).
  useEffect(() => {
    if (mode !== 'main') return
    setCanvasSizeGetter(() => {
      const el = wrapperRef.current
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { width: r.width, height: r.height }
    })
    return () => setCanvasSizeGetter(null)
  }, [mode])

  useEffect(() => {
    setCanvasInteractionLockHandlers({
      requestLock: requestInteractionLock,
      unlock: unlockInteractionNow,
    })
    return () => {
      setCanvasInteractionLockHandlers(null)
      unlockInteractionNow()
    }
  }, [requestInteractionLock, unlockInteractionNow])

  // v7.9.0 / Issue #108 — expose fitView so the side panels can call
  // it after docking/undocking. Without this, undocking a wide panel
  // would leave devices outside the new viewport bounds and the user
  // reported "canvas verschwindet" because nodes scrolled off-screen.
  useEffect(() => {
    // #1035 — ReactFlow 11 kennt nur symmetrisches Padding; der Plan soll
    // aber unter Werkzeugleiste und Suche beginnen. Deshalb wird in die
    // freie Flaeche eingepasst und um deren oberen Rand verschoben.
    setCanvasFitViewHandler(() => {
      const el = wrapperRef.current
      const nodes = getNodes().filter((n) => !n.hidden)
      const top = el ? measureOverlayFreeTop(el) : 0
      if (!el || nodes.length === 0 || top === 0) {
        fitView({ padding: 0.1, duration: 250 })
        return
      }
      const r = el.getBoundingClientRect()
      const [x, y, zoom] = getTransformForBounds(getRectOfNodes(nodes), r.width, r.height - top, 0.1, 4, 0.1)
      setViewport({ x, y: y + top, zoom }, { duration: 250 })
    })
    return () => setCanvasFitViewHandler(null)
  }, [fitView, getNodes, setViewport])

  // #1469 — auf eine Zone / ihren Inhalt zoomen.
  useEffect(() => {
    if (mode !== 'main') return
    setCanvasFitRectHandler((r) => {
      void fitBounds(r, { padding: 0.08, duration: 250 })
    })
    return () => setCanvasFitRectHandler(null)
  }, [fitBounds, mode])

  // #ux — Canvas-Suche: auf ein Gerät zentrieren (Bridge wie fitView).
  useEffect(() => {
    setCanvasCenterOnHandler((x, y, zoom) => setCenter(x, y, { zoom: zoom ?? 1.2, duration: 400 }))
    return () => setCanvasCenterOnHandler(null)
  }, [setCenter])

  // #341 — Zoom rein/raus/100% aus dem Ansicht-Menü (Bridge wie fitView).
  useEffect(() => {
    setCanvasZoomHandlers({
      zoomIn: () => zoomIn({ duration: 200 }),
      zoomOut: () => zoomOut({ duration: 200 }),
      resetZoom: () => zoomTo(1, { duration: 200 }),
    })
    return () => setCanvasZoomHandlers(null)
  }, [zoomIn, zoomOut, zoomTo])

  // v7.8.8 / #468 — A*-Router-Registrierung (siehe useCanvasCableRouter).
  // Caller ist das Cable-Kontextmenü (und ein künftiger Settings-Toggle).
  useCanvasCableRouter(routerId, projectStoreInstance, updateCable, mode, project.equipment)

  // Restore saved viewport whenever a new project is loaded (projectVersion changes).
  // The initial render uses defaultViewport below; this effect handles
  // subsequent in-session project loads (open file, new project, sync pull).
  const isFirstRender = useRef(true)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    const cs = project.canvasState
    setViewport({ x: cs.x, y: cs.y, zoom: cs.zoom })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectVersion])

  // #914/#915 — Signalweg und ausgeblendete Raeume gehoeren zu DIESEM Plan.
  // Nach dem Oeffnen eines anderen bliebe sonst alles gedimmt (keine Id des
  // Signalwegs passt mehr) oder eine gleichnamige Etage still verborgen.
  //
  // An der Projekt-Kennung und nicht an `projectVersion`: die zaehlt auch
  // bei einem Kabel vom Telefon, einer uebernommenen Aenderung oder einem
  // GraphML-Import hoch — dann soll die Ansicht bleiben. Und nur im
  // Haupt-Canvas: der Rack-Canvas teilt den globalen Zustand und darf ihn
  // nicht beim Oeffnen zuruecksetzen.
  const setSignalwegAnsicht = useUiStore((s) => s.setSignalweg)
  const alleRaeumeZeigenAnsicht = useUiStore((s) => s.alleRaeumeZeigen)
  const projektKennung = project.metadata.projectId
  const letzteKennung = useRef(projektKennung)
  useEffect(() => {
    if (mode !== 'main' || letzteKennung.current === projektKennung) return
    letzteKennung.current = projektKennung
    setSignalwegAnsicht(null)
    alleRaeumeZeigenAnsicht()
  }, [projektKennung, mode, setSignalwegAnsicht, alleRaeumeZeigenAnsicht])

  const edgeUpdateSuccessful = useRef(true)
  const connectStartRef = useRef<{
    nodeId: string | null
    handleId: string | null
    handleType: 'source' | 'target' | null
  } | null>(null)
  // v7.9.128 — Flag das onConnect setzt wenn ein gueltiger Drop auf
  // einem Handle stattgefunden hat. onConnectEnd nutzt es um zu
  // entscheiden ob er einen Open-End-Stub erstellen soll oder nicht.
  // Loest das Problem dass die alte strict 'react-flow__pane'-
  // Detection bei Drops auf Edge-Labels / Grid-Pattern / etc. das
  // Open-End-Verhalten "verschluckt" hat.
  const connectMadeRef = useRef(false)
  // Group-drag support: when a location frame is being dragged, we remember
  // which equipment was inside at drag-start and the previous frame position,
  // so we can apply the delta to contained equipment live.
  const locationDragRef = useRef<{
    locationId: string
    lastX: number
    lastY: number
    containedEquipmentIds: string[]
  } | null>(null)

  // Memoise to ensure a stable reference when `project.locations` is undefined.
  // Otherwise `[]` would be a new array every render, causing `nodes` below to
  // be a new memo every render, which cascades into the `useEffect([nodes])`
  // calling `setRfNodes` on every render → infinite loop (React #185).
  const locations = useMemo(() => project.locations ?? [], [project.locations])
  const effectiveCanvasTheme = pdfExportThemeOverride ?? canvasTheme

  const nodes = useMemo<Node[]>(() => {
    // Location frames first so they render behind equipment.
    const locationNodes: Node[] = locations.map((loc) => ({
      id: loc.id,
      type: 'location',
      position: { x: loc.x, y: loc.y },
      data: { ...loc, exportThemeOverride: pdfExportThemeOverride },
      zIndex: -1,
      style: { width: loc.width, height: loc.height },
      // v7.9.68 — Per-Frame-Lock (#178) ODER globaler Toolbar-Lock (#177)
      // ODER Plan-Lock (#173 Punkt 3) blockiert Drag. Bisher hat das
      // per-node draggable: true den globalen nodesDraggable={false}
      // überschrieben, weshalb Rahmen auch im finalisierten Plan noch
      // verschiebbar waren.
      draggable: !loc.positionLocked && !lockFrames && !projectIsLocked,
      // v7.9.86 / #201 — Bei locked Locations auch Selection aus, sonst
      // erscheinen NodeResizer-Handles und ein versehentlicher Klick
      // wählt den Frame statt das darunterliegende Gerät. Das Schloss-
      // Plate selber bleibt klickbar via stopPropagation in LocationFrameNode.
      selectable: !loc.positionLocked,
    }))
    const equipmentNodes: Node[] = project.equipment.map((item) => ({
      id: item.id,
      type: 'equipment',
      position: { x: item.x, y: item.y },
      data: { ...item, exportThemeOverride: pdfExportThemeOverride },
      // v7.9.68 — analog für Geräte.
      draggable: !item.positionLocked && !lockEquipment && !projectIsLocked,
    }))
    // #984: ein Plan je Etage; eine ausgeblendete Etage nimmt ihren Plan mit.
    // #1381: der Plan eines Rahmens haengt an dessen Etage.
    const grundrissNodes: Node[] = alleGrundrisse({
      grundriss: project.grundriss,
      etagenGrundrisse: project.etagenGrundrisse,
      rahmenGrundrisse: project.rahmenGrundrisse,
      locations,
    })
      .filter(({ etage }) => etage == null || vollansicht || !ausgeblendeteEtagen.includes(etage))
      .map(({ ort, g }) => ({
            id: grundrissKnotenId(ort),
            type: 'grundriss',
            position: { x: g.x, y: g.y },
            data: g,
            // Gesperrt liegt der Plan unter allem, auch unter der Klickflaeche
            // von ReactFlow — Klicks treffen Geraete und Canvas. Entsperrt
            // (zum Ausrichten) muss er greifbar sein; ein negativer z-Index
            // laege dafuer unter der Klickflaeche. Dann deckt er die Kabel
            // halb ab, bis er wieder gesperrt ist.
            zIndex: g.gesperrt ? -2 : 0,
            style: { width: g.width, height: g.height },
            draggable: !g.gesperrt && !projectIsLocked,
            selectable: !g.gesperrt,
          }))
    const defs = new Map([...EINGEBAUTE_SYMBOLE, ...(project.symbolDefs ?? [])].map((d) => [d.id, d]))
    const symbolNodes: Node[] = (project.symbole ?? []).map((sym) => ({
      id: sym.id,
      type: 'symbol',
      position: { x: sym.x, y: sym.y },
      data: { ...sym, def: defs.get(sym.defId), exportThemeOverride: pdfExportThemeOverride },
      style: { width: sym.groesse, height: sym.groesse },
      draggable: !sym.gesperrt && !projectIsLocked,
    }))
    // #1187 — Fotomarken: ganz oben, damit ein Geraet sie nicht verdeckt.
    const fotoNodes: Node[] = fotosMitPunkt(project.fotos).map((f) => ({
      id: fotoMarkeId(f.id),
      type: 'fotomarke',
      position: { x: f.zeigtAuf!.punkt!.x, y: f.zeigtAuf!.punkt!.y },
      data: { fotoId: f.id, notiz: f.notiz, datum: fotoDatum(f) },
      zIndex: 1000,
      draggable: !projectIsLocked,
    }))
    // #1356 — Notizen mit eigener Stelle im Plan, ueber den Fotomarken.
    const notizNodes: Node[] = (project.notizen ?? [])
      .filter((n) => n.zeigtAuf?.punkt)
      .map((n) => ({
        id: notizMarkeId(n.id),
        type: 'notizmarke',
        position: { x: n.zeigtAuf!.punkt!.x, y: n.zeigtAuf!.punkt!.y },
        data: { notizId: n.id, titel: n.titel, offen: istOffen(n) },
        zIndex: 1001,
      }))
    return [...grundrissNodes, ...locationNodes, ...symbolNodes, ...equipmentNodes, ...fotoNodes, ...notizNodes]
  }, [project.equipment, project.grundriss, project.etagenGrundrisse, project.rahmenGrundrisse, ausgeblendeteEtagen, vollansicht, project.symbole, project.symbolDefs, project.fotos, project.notizen, locations, pdfExportThemeOverride, lockFrames, lockEquipment, projectIsLocked])
  const symbolIds = useMemo(() => new Set((project.symbole ?? []).map((s) => s.id)), [project.symbole])
  const updateGrundriss = useProjectStore((state) => state.updateGrundriss)
  const updateSymbol = useProjectStore((state) => state.updateSymbol)
  const waehleSymbol = useGrundrissUi((s) => s.waehleSymbol)
  const removeSymbol = useProjectStore((state) => state.removeSymbol)
  const updateFoto = useProjectStore((state) => state.updateFoto)
  const setFotoAnsicht = useUiStore((s) => s.setFotoAnsicht)
  const fotoPunktFuer = useUiStore((s) => s.fotoPunktFuer)
  const setFotoPunktFuer = useUiStore((s) => s.setFotoPunktFuer)
  const updateNotiz = useProjectStore((state) => state.updateNotiz)
  const notizPunktFuer = useUiStore((s) => s.notizPunktFuer)
  const setNotizPunktFuer = useUiStore((s) => s.setNotizPunktFuer)
  const openNotizen = useUiStore((s) => s.openNotizen)
  /** #1356 — die Stelle einer Notiz setzen oder verschieben; Geraet, Kabel, Raum bleiben. */
  const setzeNotizPunkt = (notizId: string, punkt: { x: number; y: number }) => {
    const n = projectStoreInstance.getState().project.notizen?.find((x) => x.id === notizId)
    if (!n) return
    const p = { x: Math.round(punkt.x), y: Math.round(punkt.y) }
    // Der Raum folgt der Stelle: wer die Nadel in einen anderen Raum setzt,
    // meint diesen — sonst stuende sie im Plan hier und im BCF dort.
    const raum = notizRaum({}, p, projectStoreInstance.getState().project.locations ?? [])
    const { locationId: _alt, ...rest } = n.zeigtAuf ?? {}
    updateNotiz(notizId, { zeigtAuf: { ...rest, ...(raum ? { locationId: raum.id } : {}), punkt: p } })
  }
  /** #1187 — die Marke eines Fotos setzen oder verschieben; die Ziele bleiben. */
  const setzeFotoPunkt = (fotoId: string, punkt: { x: number; y: number }) => {
    const f = projectStoreInstance.getState().project.fotos?.find((x) => x.id === fotoId)
    if (!f) return
    updateFoto(fotoId, { zeigtAuf: { ...f.zeigtAuf, punkt: { x: Math.round(punkt.x), y: Math.round(punkt.y) } } })
  }

  // Entf/Backspace loescht das gewaehlte Symbol. Eigener Handler, weil die
  // Geraete-Tastatur (`useCanvasKeyboardShortcuts`) nur Geraete und Kabel
  // kennt; ein Symbol-Klick hebt deren Auswahl auf, beide greifen nie zugleich.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const ziel = e.target as HTMLElement | null
      if (ziel && (ziel.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ziel.tagName))) return
      const id = useGrundrissUi.getState().ausgewaehltesSymbol
      if (!id) return
      removeSymbol(id)
      waehleSymbol(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [removeSymbol, waehleSymbol])

  // Hallenplan und Symbole: Verschieben und Groesse. Die Lage wird am
  // Drag-ENDE geschrieben (sonst ein Undo-Schritt je Mausbewegung), die
  // Groesse nur aus dem NodeResizer (`resizing` gesetzt) — die Messung, die
  // ReactFlow fuer jeden Knoten meldet, ist keine Aenderung des Nutzers.
  const eigeneKnotenAendern = (changes: NodeChange[]) => {
    setRfNodes((current) => applyNodeChanges(changes, current))
    const snap = (v: number) => (snapToGrid && gridSize > 0 ? Math.round(v / gridSize) * gridSize : v)
    for (const c of changes) {
      const planEtage = 'id' in c ? etageAusKnotenId(c.id) : undefined
      const istPlan = planEtage !== undefined
      const fotoId = 'id' in c ? fotoAusMarkeId(c.id) : undefined
      const notizId = 'id' in c ? notizAusMarkeId(c.id) : undefined
      if (notizId) {
        if (c.type === 'position' && c.position && c.dragging !== true) setzeNotizPunkt(notizId, c.position)
        continue
      }
      if (c.type === 'position' && c.position && c.dragging !== true) {
        const pos = c.dragging === false ? { x: snap(c.position.x), y: snap(c.position.y) } : c.position
        if (fotoId) setzeFotoPunkt(fotoId, pos)
        else if (istPlan) updateGrundriss(pos, planEtage)
        else updateSymbol(c.id, pos)
      }
      if (!fotoId && c.type === 'dimensions' && c.dimensions && c.resizing !== undefined && c.updateStyle) {
        const { width, height } = c.dimensions
        if (istPlan) updateGrundriss({ width, height }, planEtage)
        else updateSymbol(c.id, { groesse: Math.round(Math.max(width, height)) })
      }
    }
  }

  // Local state keeps React Flow's controlled node positions in sync during drag.
  // We initialise once from the store and then apply changes incrementally.
  // A wholesale replace on every store update is avoided because it causes nodes
  // to jump when other items in the array are deleted/added.
  const [rfNodes, setRfNodes] = useState<Node[]>(nodes)

  // Allow non-canvas components (LibraryPanel) to clear any active canvas
  // selection. Used when the cursor enters the library so a previously
  // moved-and-still-selected node can't participate in React Flow's
  // multi-select group drag on the next pointer event.
  useEffect(() => {
    setCanvasSelectionClearer(() => {
      setRfNodes((current) => {
        let changed = false
        const next = current.map((n) => {
          if (n.selected) {
            changed = true
            return { ...n, selected: false }
          }
          return n
        })
        return changed ? next : current
      })
      setSelection(undefined, undefined, undefined)
    })
    return () => setCanvasSelectionClearer(null)
  }, [setSelection])

  // #221 — Netz-Highlight: wenn ein Off-Page-Kabel selektiert ist, dessen
  // Netz-Schlüssel global setzen, sodass alle CableEdges desselben Netzes
  // mitleuchten ("alle verbundenen Segmente hervorheben"). Nicht-Off-Page
  // oder keine Auswahl → null (kein Highlight).
  useEffect(() => {
    const c = project.cables.find((x) => x.id === selectedCableId)
    setHighlightedNetKey(c && c.offPage ? netKeyOf(c) : null)
  }, [selectedCableId, project.cables, setHighlightedNetKey])

  // Briefly flash a node red when its drag is rejected due to overlap, so the
  // user understands why the device snapped back (not a glitch).
  const [overlapFlashId, setOverlapFlashId] = useState<string | null>(null)
  // Waehrend eines Zugs steht die Minikarte nicht: sie zeichnete sonst jeden
  // Mausschritt aller Knoten mit.
  const [zieht, setZieht] = useState(false)
  const exportRendertAlles = useAlleElementeRendern((s) => s.aktiv > 0)
  // v7.9.67 / #178 — Rechtsklick-Kontextmenü pro Node. {clientX, clientY} sind
  // Screen-Pixel (für die Position des Fixed-Overlays), nodeId/nodeType
  // identifizieren das angeklickte Element. null = Menu geschlossen.
  const [nodeContextMenu, setNodeContextMenu] = useState<
    | { clientX: number; clientY: number; nodeId: string; nodeType: 'equipment' | 'location' }
    | null
  >(null)
  // Rechtsklick auf eine freie Stelle: „Neues Geraet hier". Der Anlege-Dialog
  // lebt im LibraryPanel und wird ueber denselben Weg geoeffnet wie beim
  // Ziehen eines portlosen Geraets (`triggerEmptyDeviceDrop`) — mit der
  // Klickstelle als Platz.
  const [paneMenu, setPaneMenu] = useState<{ clientX: number; clientY: number; x: number; y: number } | null>(null)

  // ═════════════════════════════════════════════════════════════════════
  // LANGE BERUEHRUNG STATT RECHTSKLICK (#877)
  //
  // Das Kontextmenue („Position sperren") haengt an `onNodeContextMenu`, und
  // das liefert ReactFlow nur bei einem Rechtsklick. Ein iPad hat keine
  // rechte Taste — der Eintrag war dort schlicht nicht erreichbar.
  //
  // Die Geste selbst rechnet `lib/langerDruck.ts`; hier steht nur, WORAUF sie
  // zeigt. Der getroffene Knoten kommt aus dem DOM-Vertrag von ReactFlow
  // (`.react-flow__node` traegt `data-id`) und nicht aus einer eigenen
  // Trefferrechnung: eine zweite Rechnung ueber dieselbe Frage liefe beim
  // naechsten Zoom auseinander.
  useEffect(() => {
    const el = wrapperRef.current
    if (!el) return
    const druck = druckRef.current
    let uhr: number | undefined

    const knotenUnter = (ziel: EventTarget | null): { id: string; typ: string } | null => {
      const node = (ziel as HTMLElement | null)?.closest?.('.react-flow__node') as HTMLElement | null
      const id = node?.getAttribute('data-id')
      if (!id) return null
      // Der Typ steht als Klasse (`react-flow__node-equipment`). Nur die
      // beiden, die auch per Rechtsklick ein Menue haben.
      const typ = node!.classList.contains('react-flow__node-equipment')
        ? 'equipment'
        : node!.classList.contains('react-flow__node-location')
          ? 'location'
          : ''
      return typ ? { id, typ } : null
    }

    const abbrechen = () => {
      if (uhr !== undefined) window.clearTimeout(uhr)
      uhr = undefined
    }

    const runter = (e: PointerEvent) => {
      abbrechen()
      const treffer = knotenUnter(e.target)
      const antwort = druck.runter(
        { zeigerId: e.pointerId, x: e.clientX, y: e.clientY, art: e.pointerType },
        performance.now(),
      )
      if (antwort.art !== 'warten' || !treffer) return
      uhr = window.setTimeout(() => {
        const fertig = druck.pruefe(performance.now())
        if (fertig.art !== 'ausloesen') return
        setNodeContextMenu({
          clientX: fertig.x,
          clientY: fertig.y,
          nodeId: treffer.id,
          nodeType: treffer.typ as 'equipment' | 'location',
        })
      }, DRUCK_MS)
    }

    const bewegt = (e: PointerEvent) => {
      if (!druck.laeuft) return
      if (druck.bewegt({ zeigerId: e.pointerId, x: e.clientX, y: e.clientY, art: e.pointerType }).art !== 'warten') {
        abbrechen()
      }
    }

    const hoch = (e: PointerEvent) => {
      druck.hoch(e.pointerId)
      abbrechen()
    }

    el.addEventListener('pointerdown', runter)
    el.addEventListener('pointermove', bewegt)
    el.addEventListener('pointerup', hoch)
    el.addEventListener('pointercancel', hoch)
    return () => {
      abbrechen()
      druck.leeren()
      el.removeEventListener('pointerdown', runter)
      el.removeEventListener('pointermove', bewegt)
      el.removeEventListener('pointerup', hoch)
      el.removeEventListener('pointercancel', hoch)
    }
  }, [])

  const flashOverlap = (id: string) => {
    setOverlapFlashId(id)
    window.setTimeout(() => setOverlapFlashId(null), 500)
  }


  // Ids currently being dragged. While a node is in this set we preserve its
  // local React Flow position (so active drags don't snap back). Anything not
  // in the set takes its position from the store - that allows Undo/Redo to
  // move nodes back visually when the store reverts.
  const draggingIdsRef = useRef<Set<string>>(new Set())

  // v7.9.66 / #187 — Shift = Axis-Lock beim Drag. dragStartPositionsRef hält
  // pro Node-Id die Startposition (am dragstart aufgenommen), damit wir live
  // bei jedem dragging-Position-Change |dx| vs |dy| vergleichen und die
  // kleinere Achse auf den Startwert klemmen können. shiftKeyRef wird live
  // per window keydown/keyup gepflegt, damit der User Shift mitten im Drag
  // drücken/loslassen kann.
  const dragStartPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map())
  const shiftKeyRef = useRef(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      shiftKeyRef.current = e.shiftKey
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
  }, [])

  // Sync store → RF for structural changes (adds/removes) AND data changes
  // (name, ports, IP, etc. edited in the Properties panel). Position is kept
  // from the RF state during drags, but everything else flows store → RF so
  // edits are visible on the canvas immediately.
  const prevIdsRef = useRef<string>(nodes.map((n) => n.id).join(','))
  // Track the projectVersion that rfNodes were last fully synced from. When
  // the user opens a different project (or reopens the same project after
  // editing it elsewhere), `projectVersion` increments — and rfNodes MUST be
  // rebuilt from the store positions, otherwise the local rfNodes state
  // (which deliberately survives store updates to keep drag positions stable)
  // would keep stale positions that disagree with the freshly loaded file.
  // This was the root cause of the "Geräte verschoben beim Öffnen" bug.
  const lastSyncedProjectVersionRef = useRef(projectVersion)
  useEffect(() => {
    const changedIds: string[] = []
    const projectChanged = projectVersion !== lastSyncedProjectVersionRef.current
    // Ausserhalb des Updaters lesen und leeren: StrictMode ruft ihn doppelt
    // auf, und ein Updater, der die Liste leert, saehe beim zweiten Mal nichts.
    const neuAuswaehlen = new Set<string>()
    const pending = pendingSelectIdsRef.current
    for (const n of nodes) if (pending.delete(n.id)) neuAuswaehlen.add(n.id)
    setRfNodes((current) => {
      const currentById = new Map(current.map((n) => [n.id, n]))
      // When a different project was just loaded, throw away ALL local rfNode
      // state and rebuild straight from the freshly loaded store. Otherwise
      // any equipment that happens to share an id with the previous project
      // (e.g. reopening the same file) would keep its stale local position.
      if (projectChanged) {
        return nodes.map((n) => ({ ...n }))
      }
      // For every node that already exists in rfNodes we keep the existing
      // RF node object (position, selection flags, measured dimensions, etc.)
      // and only refresh `data` from the store. Existing-node positions are
      // owned by ReactFlow's drag events — never overwritten from the store
      // sync, regardless of how far apart they are. This is the only way to
      // guarantee that adding/editing other devices, port changes, or any
      // unrelated state update can NEVER visibly shift an existing device.
      // The previous threshold-based logic was the root cause of the
      // "existing nodes jump when adding from library" bug.
      return nodes.map((n) => {
        const existing = currentById.get(n.id)
        if (!existing) return neuAuswaehlen.has(n.id) ? { ...n, selected: true } : n
        // Track nodes whose data changed so we can call updateNodeInternals
        // below. This tells ReactFlow to re-register handle positions so
        // cable edges re-route to the correct port after port edits (#20).
        if (existing.data !== n.data) changedIds.push(n.id)
        // v7.9.67 / #178 + #177 — `draggable` muss aus dem frisch berechneten
        // nodes-Memo durchgereicht werden, weil sich der Wert mit dem
        // Toolbar-Lock UND mit dem Per-Device-Lock ändern kann. Ohne diese
        // Zeile hätte rfNodes den Lock-State von der Erst-Initialisierung.
        // Hallenplan und Symbole: Ebene, Auswahl, Groesse und Lage kommen
        // ebenfalls aus dem Store — Sperren legt den Plan unter die
        // Klickflaeche, und Groesse/Drehung aendern sich im Panel, nicht nur
        // durch Ziehen auf dem Canvas.
        if (istEigenerTyp(n.type)) {
          return { ...existing, data: n.data, draggable: n.draggable, selectable: n.selectable, zIndex: n.zIndex, style: n.style, position: n.position }
        }
        // Rahmen: die Groesse aus dem Eigenschaften-Panel (Breite/Tiefe) muss
        // ankommen — vorher blieb `style` auf dem Erstwert, und die Eingabe
        // dort aenderte nur die Zahl, nicht den Rahmen (#985).
        if (n.type === 'location') {
          return { ...existing, data: n.data, draggable: n.draggable, style: n.style }
        }
        return { ...existing, data: n.data, draggable: n.draggable }
      })
    })
    if (projectChanged) {
      // After a project switch every node needs its handles re-registered
      // so cable edges latch onto the correct port positions.
      updateNodeInternals(nodes.map((n) => n.id))
      lastSyncedProjectVersionRef.current = projectVersion
    }
    prevIdsRef.current = nodes.map((n) => n.id).join(',')
    // Re-register handles for nodes whose data changed (port additions,
    // removals, reorders, "Ports spiegeln" toggle). The setRfNodes above
    // schedules a render, so we call updateNodeInternals once now AND
    // again on the next animation frame — by then the EquipmentNode has
    // re-rendered with the new handle positions and ReactFlow can latch
    // existing cable edges onto the moved ports. Without the deferred
    // call, edges stayed pinned to the OLD handle positions after a
    // portsFlipped toggle.
    if (changedIds.length > 0) {
      updateNodeInternals(changedIds)
      const id = requestAnimationFrame(() => updateNodeInternals(changedIds))
      return () => cancelAnimationFrame(id)
    }
  }, [nodes, projectVersion, updateNodeInternals])

  const sicht = useMemo(
    () =>
      ansicht(
        project.equipment,
        project.cables,
        locations,
        vollansicht
          ? { ausgeblendeteRaeume: [], ausgeblendeteEtagen: [], signalweg: null }
          : { ausgeblendeteRaeume, ausgeblendeteEtagen, signalweg },
      ),
    [project.equipment, project.cables, locations, ausgeblendeteRaeume, ausgeblendeteEtagen, signalweg, vollansicht],
  )

  // #1203 — nur im VLAN-Modus gebraucht; sonst kein Nachschlagen je Kabel.
  const equipmentById = useMemo(
    () => (cableColorMode === 'byVlan' ? new Map(project.equipment.map((e) => [e.id, e])) : null),
    [cableColorMode, project.equipment],
  )
  const edges = useMemo<Edge[]>(
    () =>
      project.cables.map((item) => {
        // #1203 — logische Topologie: Farbe aus dem VLAN der beiden Enden.
        const vlan = equipmentById ? cableVlan(item, equipmentById) : null
        const lengthColor = cableColorMode === 'byLength' ? colorByLength(item.length ?? 0) : null
        // In byLength mode, cables with no matching length rule get a neutral grey so they're
        // visually distinct from manually-colored cables and easy to spot.
        // `byLayer` faerbt NUR die Darstellung; `item.color` bleibt
        // unangetastet. Ein Modus, der die gespeicherte Farbe ueberschreibt,
        // nimmt dem Nutzer eine Angabe weg, um eine andere zu zeigen — und
        // beim Zurueckschalten waere sie fort.
        // Bedarf 128 — im monochromen Ausdruck bekommt jeder Strich DIESELBE
        // Tinte. Nicht sechs Grautoene: die liegen zwischen Audio und Video
        // 2 von 255 auseinander, und ein Grauton, der fast wie der daneben
        // aussieht, laedt zum Deuten ein. Wer nichts unterscheiden kann,
        // soll auch nicht glauben, er koenne es.
        const monoTinte = MONO_TINTE[(pdfExportThemeOverride ?? 'dark') === 'light' ? 'light' : 'dark']
        const strokeColor = pdfExportMonochrome
          ? monoTinte
          : cableColorMode === 'byLength'
            ? (lengthColor ? lengthColor.color : '#64748b')
            : cableColorMode === 'byLayer'
              ? styleForLayer(item.layer).color
              : cableColorMode === 'byVlan'
                ? vlan?.kind === 'access'
                  ? vlanColor(vlan.vlanId)
                  : vlan
                    ? VLAN_TRUNK_COLOR
                    : VLAN_NONE_COLOR
                : item.color
        const dashArray = item.dashed
          ? '6 4'
          : cableColorMode === 'byVlan' && vlan?.kind === 'trunk'
            ? '10 3 2 3'
          : cableColorMode === 'byLength' && lengthColor?.dashArray
            ? lengthColor.dashArray
            : undefined
        return {
          id: item.id,
          source: item.fromEquipmentId,
          sourceHandle: item.fromPortId,
          target: item.toEquipmentId,
          targetHandle: item.toPortId,
          type: 'cable',
          updatable: true,
          style: {
            stroke: strokeColor,
            strokeWidth: item.strokeWidth ?? 2.5,
            strokeDasharray: dashArray,
            // Ohne VLAN-Angabe tritt das Kabel zurueck, statt grau mitzureden.
            ...(cableColorMode === 'byVlan' && !vlan ? { opacity: 0.35 } : {}),
          },
          data: { cable: item, exportThemeOverride: pdfExportThemeOverride },
          label: (() => {
            // Issue #240 — Kabel-Label-Anzeige, kurz oder lang.
            // ShortForm (Default an): Format-Suffix in Klammern
            // (Pattern (NNNpNN[/NN]) o.ae.) wird aus dem Anzeige-Namen
            // entfernt, "SDI 3G (1080p50/60) (1m)" -> "SDI 3G (1m)".
            // Toggle ueber Toolbar (Defaults-Menue). Voller Name +
            // Standard sieht der User weiter in den Eigenschaften.
            const fullName = cableLabelName(item, labelSpecs)
            const displayName = cableLabelShortForm
              ? fullName.replace(
                  /\s*\(\d{2,4}[pi]\d{2,3}(?:\/\d{2,3})?\)/gi,
                  '',
                ).trim()
              : fullName
            const base = `${displayName}${cableLengthSuffix(item.length)}`
            // Auto-Kabelnummerierung: Nummer als [Nr]-Praefix voranstellen.
            const numbered = item.cableNumber ? `[${item.cableNumber}] ${base}` : base
            const mitWandler = item.needsConverter ? `${numbered} ⚠ converter` : numbered
            const vlanText = cableVlanLabel(vlan, project.networkSegments)
            const fertig = vlanText ? `${mitWandler} · ${vlanText}` : mitWandler
            // Bedarf 128 — die Ebene im Klartext, weil die Farbe sie auf
            // Papier nicht mehr traegt. ANGEHAENGT, nicht ersetzend: Name,
            // Nummer und Laenge bleiben stehen. Das Strichmuster kam dafuer
            // nicht in Frage — es gehoert schon `cable.dashed` und dem
            // Laengen-Modus.
            return pdfExportMonochrome ? monochromLabel(fertig, item.layer) : fertig
          })(),
        }
      }),
    [project.cables, project.networkSegments, equipmentById, cableColorMode, cableLabelShortForm, pdfExportThemeOverride, pdfExportMonochrome, labelSpecs],
  )

  const angezeigteKanten = useMemo<Edge[]>(() => {
    if (
      sicht.verborgeneKabel.size === 0 &&
      sicht.stummel.size === 0 &&
      sicht.gedimmteKabel.size === 0
    ) {
      return edges
    }
    return edges.map((e) => {
      if (sicht.verborgeneKabel.has(e.id)) return { ...e, hidden: true }
      const seite = sicht.stummel.get(e.id)
      if (seite) return { ...e, data: { ...e.data, stummel: seite } }
      if (sicht.gedimmteKabel.has(e.id)) return { ...e, style: { ...e.style, opacity: 0.15 } }
      return e
    })
  }, [edges, sicht])

  // #1317 — „Manchmal muss man eine Stufe rein- oder rauszoomen, damit man
  // ein Kabel verschieben kann." Gemessen in der Greifzonen-Szene: am
  // Zielende lag bei jedem Zoom der Port-Griff ueber dem Umsteck-Griff, am
  // Quellende unter 75 % (dort waechst die Griff-Trefferflaeche, #1031) —
  // darum half Zoomen manchmal. Begruendung in `lib/kantenEbene.ts`.
  const kantenMitAuswahl = useMemo(
    () => hebeAusgewaehltesKabel(angezeigteKanten, selectedCableId),
    [angezeigteKanten, selectedCableId],
  )

  // Helper: check if equipment position overlaps with others.
  // v7.9.69 / #183 — Ghost-Blocking-Fix:
  //  1. Bevorzuge die LIVE-gemessenen Dimensionen aus rfNodes (n.width /
  //     n.height) statt der im Store gespeicherten Werte. Stored width/
  //     height können veraltet sein (z.B. nach Port-Änderungen, die das
  //     Layout schrumpfen), während rfNodes immer das aktuelle DOM-
  //     Bounding-Rect kennt.
  //  2. EPSILON von 1 px Toleranz: AABB-Tests mit strenger <= Vergleichung
  //     melden bei exakter Kante-an-Kante-Adjazenz Overlap. 1 px Slack
  //     macht "an die Nachbar-Karte schmiegen" wieder möglich.
  const hasOverlap = useCallback((id: string, x: number, y: number, width: number, height: number): boolean => {
    const EPS = 1
    return project.equipment.some((eq) => {
      if (eq.id === id) return false
      const rfNode = rfNodes.find((n) => n.id === eq.id)
      const eqW = rfNode?.width ?? eq.width ?? 0
      const eqH = rfNode?.height ?? eq.height ?? 0
      if (eqW <= 0 || eqH <= 0) return false
      return !(
        x + width <= eq.x + EPS ||
        x + EPS >= eq.x + eqW ||
        y + height <= eq.y + EPS ||
        y + EPS >= eq.y + eqH
      )
    })
  }, [project.equipment, rfNodes])

  const onNodesChange = (changes: NodeChange[]) => {
    const eigene = changes.filter((c) => 'id' in c && istEigenerKnoten(c.id, symbolIds))
    if (eigene.length > 0) {
      eigeneKnotenAendern(eigene)
      changes = changes.filter((c) => !eigene.includes(c))
      if (changes.length === 0) return
    }
    // snap helper used both in the locked and normal paths
    const snap = (v: number) =>
      snapToGrid && gridSize > 0 ? Math.round(v / gridSize) * gridSize : v

    // While a library item is being clicked/dragged onto the canvas, React Flow
    // may emit position changes for previously selected nodes as it reconciles
    // selection/drag state. Spurious changes must be ignored so adding a new
    // device cannot move existing devices.
    //
    // IMPORTANT: if the user released a canvas drag while the pointer happened
    // to be over the library (e.g. fast click: drag node → release on library
    // item), the drag-end `onNodesChange` fires here while the lock is active.
    // We MUST still persist that drag-end so the node stays at the drop
    // position. Without this, the store keeps the old pre-drag position, and
    // the next useEffect([nodes]) sync snaps the node back → visible jump.
    if (interactionLockedRef.current) {
      // Identify real drag-ends under lock (ids that were tracked in draggingIdsRef)
      const lockedEndedDragIds = new Set<string>()
      for (const change of changes) {
        if (change.type === 'position' && change.id) {
          if (change.dragging) {
            draggingIdsRef.current.add(change.id)
          } else if (draggingIdsRef.current.has(change.id)) {
            lockedEndedDragIds.add(change.id)
            draggingIdsRef.current.delete(change.id)
          }
        }
      }
      // Apply non-position changes + real drag-ends; skip all other position events
      const allowedChanges = changes.filter((c) => {
        if (c.type !== 'position') return true
        if (c.dragging) return false
        return lockedEndedDragIds.has(c.id)
      })
      if (allowedChanges.length > 0) {
        setRfNodes((current) => applyNodeChanges(allowedChanges, current))
      }
      // Persist drag-end positions to the store even though we're locked
      changes.forEach((change) => {
        if (
          change.type === 'position' &&
          change.position &&
          change.dragging === false &&
          lockedEndedDragIds.has(change.id)
        ) {
          const px = snap(change.position.x)
          const py = snap(change.position.y)
          const isLocation = locations.some((l) => l.id === change.id)
          if (isLocation) {
            updateLocation(change.id, { x: px, y: py })
          } else {
            updateEquipment(change.id, { x: px, y: py })
          }
          // Sync rfNodes to the snapped position so local visual state
          // matches the persisted store value.
          setRfNodes((current) =>
            current.map((n) =>
              n.id === change.id ? { ...n, position: { x: px, y: py } } : n,
            ),
          )
        }
      })
      return
    }

    // Track drag start/end per node so our store→RF sync knows which nodes
    // are currently being dragged (and therefore must keep their local pos).
    // Also record which ids were *just* dragging so we can distinguish a real
    // drag-end (persist position) from a spurious React Flow sync event (skip).
    // Without this guard, adding a new node emits `dragging: false` position
    // changes for *existing* nodes, which then slightly nudged them in the store.
    const endedDragIds = new Set<string>()
    for (const change of changes) {
      if (change.type === 'position' && change.id) {
        if (change.dragging) {
          draggingIdsRef.current.add(change.id)
        } else if (draggingIdsRef.current.has(change.id)) {
          endedDragIds.add(change.id)
          draggingIdsRef.current.delete(change.id)
        }
      }
    }

    // v7.9.66 / #187 — Shift = Axis-Lock. Bei jedem Position-Change (sowohl
    // dragging:true als auch dragging:false drag-end) |dx| vs |dy| vergleichen
    // und die kleinere Achse auf den am dragstart gespeicherten Startwert
    // klemmen. dragging:false MUSS auch geklemmt werden, weil ReactFlow das
    // finale drag-end auf Basis seiner eigenen Pointer-Tracking-State berechnet
    // (nicht aus unserem geklemmten rfNodes), sonst springt das Gerät beim
    // Loslassen an die ungeklemmte Position. shiftKeyRef wird live durch
    // window keydown/keyup gepflegt, damit Shift auch mitten im Drag
    // gedrückt/losgelassen werden kann.
    if (shiftKeyRef.current) {
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          const start = dragStartPositionsRef.current.get(change.id)
          if (start) {
            const dx = change.position.x - start.x
            const dy = change.position.y - start.y
            if (Math.abs(dx) >= Math.abs(dy)) {
              change.position = { x: change.position.x, y: start.y }
              if (change.positionAbsolute) {
                change.positionAbsolute = {
                  x: change.positionAbsolute.x,
                  y: change.positionAbsolute.y - dy,
                }
              }
            } else {
              change.position = { x: start.x, y: change.position.y }
              if (change.positionAbsolute) {
                change.positionAbsolute = {
                  x: change.positionAbsolute.x - dx,
                  y: change.positionAbsolute.y,
                }
              }
            }
          }
        }
      }
    }

    // Hinweis: dragStartPositionsRef wird NICHT hier geleert — sondern erst in
    // onNodeDragStop. Sonst hätte die finale Persistierung in onNodeDragStop
    // (die auf node.position basiert, NICHT auf den oben geklemmten changes)
    // keine Startposition mehr und würde die ungeklemmte Position speichern.
    
    // v7.9.68 / #173 — Resize-driven position changes. NodeResizer dispatches
    // a paired (position + dimensions) Änderung wenn der User am W/N-Handle
    // zieht. Ohne diese Erkennung würde der position-Change vom Filter unten
    // verworfen → nur width/height wachsen, x bleibt → Rahmen "wächst" auf
    // der falschen Seite (Bug "links vergrößern → rechts wächst").
    const resizingIds = new Set<string>()
    for (const change of changes) {
      if (change.type === 'dimensions' && change.dimensions) {
        resizingIds.add(change.id)
      }
    }

    // Filter out spurious `position` changes that React Flow emits during
    // internal syncs (e.g. after a node is added or its dimensions change).
    // These have `dragging === false` but the id is *not* in `endedDragIds`
    // because no real drag took place. If we let `applyNodeChanges` apply
    // them, unrelated nodes visibly nudge in `rfNodes` every time a device is
    // added or its port count changes — until the next store→RF sync resets
    // them. The persist branch below is already guarded; this guards the
    // visual side too.
    const filteredChanges = changes.filter((change) => {
      if (change.type !== 'position') return true
      if (change.dragging) return true
      if (endedDragIds.has(change.id)) return true
      // v7.9.68 / #173 — Resize-driven position-Changes durchlassen.
      if (resizingIds.has(change.id)) return true
      return false
    })

    // Update rfNodes during drag for visual feedback only
    setRfNodes((current) => {
      const next = applyNodeChanges(filteredChanges, current)
      // Live group-drag: if a location is being dragged, shift contained equipment
      const drag = locationDragRef.current
      if (drag) {
        const posChange = changes.find(
          (c) =>
            c.type === 'position' &&
            c.id === drag.locationId &&
            c.position &&
            c.dragging === true,
        ) as Extract<NodeChange, { type: 'position' }> | undefined
        if (posChange && posChange.position) {
          const dx = posChange.position.x - drag.lastX
          const dy = posChange.position.y - drag.lastY
          if (dx || dy) {
            // #1381 — der Plan des Rahmens zieht sichtbar mit; gespeichert
            // ist er relativ zum Rahmen und steht danach von selbst richtig.
            const shifted = new Set([...drag.containedEquipmentIds, grundrissKnotenId({ rahmen: drag.locationId })])
            drag.lastX = posChange.position.x
            drag.lastY = posChange.position.y
            return next.map((n) =>
              shifted.has(n.id)
                ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
                : n,
            )
          }
        }
      }
      return next
    })

    // v7.9.69 / #184 — Multi-Select-Drag: Sammele die Delta-Verschiebungen
    // pro Equipment-Id. Nach der Schleife shiften wir alle Kabel-Waypoints
    // dazwischen, damit die "kleben-gebliebenen" Knickpunkte mit umziehen.
    const equipmentDeltas = new Map<string, { dx: number; dy: number }>()

    // v7.9.92 — Wenn dieser onNodesChange-Aufruf ein Drag-End enthält
    // (endedDragIds.size > 0), startet eine History-Transaktion damit
    // ALLE folgenden updateEquipment + updateCable als EIN Undo-Schritt
    // landen. Sonst hatte ein Multi-Select-Drag von 5 Geräten mit 3
    // mitgezogenen Cable-Waypoints am Ende 8 Undo-Schritte erzeugt.
    const isDragEndBatch = endedDragIds.size > 0
    const equipmentSizes = new Map<string, { width: number; height: number }>()
    if (isDragEndBatch) projectHistory.beginTransaction()

    // Persist to store ONLY on a real drag-end. `change.dragging === false`
    // alone is not enough — React Flow emits those during internal syncs too,
    // which would nudge unrelated nodes whenever a new one is added.
    //
    // We also snap the persisted position when snapToGrid is enabled, so the
    // store stays in sync with the snapped position React Flow shows in
    // `rfNodes`. Without this, store and rfNodes drift by sub-grid amounts,
    // and any subsequent re-sync (e.g. after adding a new equipment item)
    // would cause existing nodes to visibly jump to their raw positions.
    changes.forEach((change) => {
      if (
        change.type === 'position' &&
        change.position &&
        change.dragging === false &&
        endedDragIds.has(change.id)
      ) {
        const px = snap(change.position.x)
        const py = snap(change.position.y)
        // CRITICAL: Ensure snapped positions are valid numbers. Prevent NaN
        // from being persisted if snap() or any calculation somehow produces NaN.
        if (!Number.isFinite(px) || !Number.isFinite(py)) {
          console.warn(`[CanvasArea] Drag-end produced invalid position: (${px}, ${py}) for node ${change.id}`)
          return
        }
        const isLocation = locations.some((l) => l.id === change.id)
        if (isLocation) {
          const drag = locationDragRef.current
          const loc = locations.find((l) => l.id === change.id)
          if (drag && drag.locationId === change.id && loc) {
            const dx = px - loc.x
            const dy = py - loc.y
            moveLocationWithContents(change.id, dx, dy, drag.containedEquipmentIds)
            // Sync rfNodes for the location AND every contained equipment to
            // the snapped delta so visuals match the store.
            const containedSet = new Set(drag.containedEquipmentIds)
            setRfNodes((current) =>
              current.map((n) => {
                if (n.id === change.id) {
                  return { ...n, position: { x: px, y: py } }
                }
                if (containedSet.has(n.id)) {
                  return {
                    ...n,
                    position: { x: n.position.x + dx, y: n.position.y + dy },
                  }
                }
                return n
              }),
            )
          } else {
            updateLocation(change.id, { x: px, y: py })
            setRfNodes((current) =>
              current.map((n) =>
                n.id === change.id ? { ...n, position: { x: px, y: py } } : n,
              ),
            )
          }
          locationDragRef.current = null
        } else {
          // Check overlap before persisting. v7.9.69 / #183 — use live
          // measured dimensions from rfNodes if available, so stale stored
          // width/height can't cause ghost-blocking.
          const eq = project.equipment.find((e) => e.id === change.id)
          const movedRfNode = rfNodes.find((n) => n.id === change.id)
          const movedW = movedRfNode?.width ?? eq?.width ?? 0
          const movedH = movedRfNode?.height ?? eq?.height ?? 0
          if (eq && hasOverlap(eq.id, px, py, movedW, movedH)) {
            // Revert to last position and flash the node red so the user
            // understands why it snapped back (not a bug).
            const lastRfNode = rfNodes.find((n) => n.id === change.id)
            if (lastRfNode) {
              setRfNodes((current) =>
                current.map((n) =>
                  n.id === change.id ? { ...n, position: lastRfNode.position } : n,
                ),
              )
            }
            flashOverlap(change.id)
          } else {
            // v7.9.69 / #184 — Verschiebungs-Delta merken für späteres
            // Mit-Verschieben von Kabel-Waypoints in Group-Drags.
            if (eq) {
              equipmentDeltas.set(change.id, { dx: px - eq.x, dy: py - eq.y })
            }
            updateEquipment(change.id, { x: px, y: py })
            console.log('[drag-end persist]', {
              id: change.id,
              raw: change.position,
              snapped: { x: px, y: py },
              snapToGrid,
              gridSize,
            })
            // CRITICAL: Also overwrite rfNodes with the SNAPPED position so
            // local visual state and the store agree. Otherwise rfNodes keeps
            // the raw (unsnapped) drag position while the store has the
            // snapped one — saving then persists the snapped value, but the
            // user sees the unsnapped one in the canvas. After re-opening the
            // file, every device appears shifted by its individual sub-grid
            // drift amount.
            setRfNodes((current) =>
              current.map((n) =>
                n.id === change.id ? { ...n, position: { x: px, y: py } } : n,
              ),
            )
          }
        }
      }
      if (change.type === 'dimensions' && change.dimensions) {
        const isLocation = locations.some((l) => l.id === change.id)
        if (isLocation) {
          const loc = locations.find((l) => l.id === change.id)
          const newW = Math.max(40, change.dimensions.width)
          const newH = Math.max(40, change.dimensions.height)
          if (!loc || loc.width !== newW || loc.height !== newH) {
            updateLocation(change.id, { width: newW, height: newH })
          }
        } else {
          // v7.9.84 / #206 — Equipment-Dimensionen ebenfalls persistieren.
          // Vorher wurden nur Location-Dimensions ins Store geschrieben;
          // Equipment-eq.height blieb auf dem initialen Wert (oft 0 für
          // den RackInternalCanvas der mit `height: 0` initialisiert).
          // Folge: hasOverlap-Tests konnten falsche Ergebnisse liefern
          // wenn rfNode-Measure noch nicht stable war → "Ghost-Blocking
          // obwohl Stelle leer" (Bug 2 in Issue #206). Mit gespeicherten
          // measured Dimensions ist die fallback-Kette
          // rfNode?.width ?? eq.width ?? 0 immer stabil.
          //
          // 2026-09-11 — WAS HIER GESCHRIEBEN WIRD, IST EIN ABBILD UND KEINE
          // ABSICHT. Bis heute las `EquipmentNode` dieselbe Zahl als
          // Untergrenze wieder ein, und weil die gemessene Breite per
          // Konstruktion `max(gespeichert, intrinsisch)` ist, konnte sie nie
          // kleiner werden: ein langer Port-Name machte das Geraet breit, und
          // das Kuerzen des Namens machte es nicht wieder schmal
          // (Nutzer-Meldung). Die Groesse kommt jetzt allein aus den Daten
          // (`lib/equipmentLayout.ts`), dieser Rueckschreiber fuehrt das Feld
          // nur noch NACH.
          //
          // Und genau das heilt nebenbei die Bestandsdaten: sobald der Knoten
          // schmaler rendert, meldet ReactFlow die neue Groesse, und die Zeile
          // unten ersetzt den alten, zu grossen Wert. Es braucht keine
          // Migration in `healProjectPositions` — das Feld korrigiert sich
          // beim ersten Blick auf den Plan.
          const eq = project.equipment.find((e) => e.id === change.id)
          const newW = Math.max(40, Math.round(change.dimensions.width))
          const newH = Math.max(20, Math.round(change.dimensions.height))
          // Diff-Check + Threshold: nur persistieren wenn nennenswert anders
          // (mind. 2 px), um Re-Render-Loop durch Mini-Float-Schwankungen zu
          // vermeiden.
          if (eq && (Math.abs((eq.width ?? 0) - newW) > 2 || Math.abs((eq.height ?? 0) - newH) > 2)) {
            equipmentSizes.set(change.id, { width: newW, height: newH })
          }
        }
      }
      // v7.9.68 / #173 — Resize-driven position-Change persistieren. Beim
      // Anfassen des W/N-Handles emittiert NodeResizer ZUSÄTZLICH zum
      // dimensions-Change einen position-Change mit neuer x/y (damit der
      // Rahmen tatsächlich auf der Anfassen-Seite wächst und nicht auf der
      // gegenüberliegenden). Wenn wir den nur visuell anwenden aber nicht im
      // Store speichern, springt der Rahmen beim nächsten Store→RF-Sync
      // zurück auf die alte x/y → das gefühlte "wächst auf der falschen
      // Seite"-Verhalten kehrt zurück.
      if (
        change.type === 'position' &&
        change.position &&
        resizingIds.has(change.id) &&
        !endedDragIds.has(change.id) &&
        !change.dragging
      ) {
        const isLocation = locations.some((l) => l.id === change.id)
        if (isLocation) {
          const loc = locations.find((l) => l.id === change.id)
          const nx = change.position.x
          const ny = change.position.y
          if (loc && (loc.x !== nx || loc.y !== ny)) {
            updateLocation(change.id, { x: nx, y: ny })
          }
        }
      }
    })

    setEquipmentSizes(equipmentSizes)

    // v7.9.69 / #184 — Cable-Waypoints mit-verschieben bei Multi-Select-Drag.
    // Konsistent zu moveLocationWithContents (Location-Group-Drag): wenn
    // mindestens EIN Endpunkt eines Kabels mit verschoben wird, shiften wir
    // dessen Waypoints um den gleichen Delta-Vektor mit. Sonst "kleben" die
    // Knickpunkte am Canvas und das Kabel verbiegt sich grotesk.
    if (equipmentDeltas.size > 0) {
      // Alle Deltas sollten identisch sein (ReactFlow shift't alle selected
      // Nodes um denselben Pointer-Delta), aber wir nehmen den ersten als
      // Referenz für die Waypoint-Verschiebung.
      const firstDelta = equipmentDeltas.values().next().value
      if (firstDelta && (firstDelta.dx !== 0 || firstDelta.dy !== 0)) {
        for (const cable of project.cables) {
          const fromMoved = equipmentDeltas.has(cable.fromEquipmentId)
          const toMoved = equipmentDeltas.has(cable.toEquipmentId)
          if ((fromMoved || toMoved) && cable.waypoints?.length) {
            // Nur shiften wenn BEIDE Endpunkte zusammen verschoben wurden
            // — sonst werden die Waypoints "verbogen" weil ein Endpunkt
            // bleibt wo er war. Bei einem-endpoint-Drag ist die "klebende"
            // Variante das geringere Übel.
            if (fromMoved && toMoved) {
              const shifted = cable.waypoints.map((wp) => ({
                x: wp.x + firstDelta.dx,
                y: wp.y + firstDelta.dy,
              }))
              updateCable(cable.id, { waypoints: shifted })
            }
          }
        }
      }
    }

    // v7.9.92 — Drag-End-Transaktion schließen (siehe oben).
    if (isDragEndBatch) projectHistory.endTransaction()
  }

  // v7.9.67 / #178 — Rechtsklick → Kontextmenü mit "Position sperren".
  // ReactFlow's onNodeContextMenu liefert das React-Event und den Node;
  // wir verhindern das native Browser-Menü und positionieren ein eigenes
  // kleines Popup über den Cursor.
  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      if (node.type !== 'equipment' && node.type !== 'location') return
      event.preventDefault()
      setNodeContextMenu({
        clientX: event.clientX,
        clientY: event.clientY,
        nodeId: node.id,
        nodeType: node.type,
      })
    },
    [],
  )

  useEffect(() => {
    if (!paneMenu) return
    const zu = () => setPaneMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') zu()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', zu)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', zu)
    }
  }, [paneMenu])

  // ESC oder Klick außerhalb → Menu schließen.
  useEffect(() => {
    if (!nodeContextMenu) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNodeContextMenu(null)
    }
    const onClick = () => setNodeContextMenu(null)
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', onClick)
    }
  }, [nodeContextMenu])

  const onNodeDragStart = useCallback(
    (event: React.MouseEvent, node: Node) => {
      // v7.9.66 / #187 — Snapshot Startpositionen für Axis-Lock. Sowohl die
      // Position des direkt gegriffenen Nodes als auch aller mitgewählten
      // Nodes (Multi-Select-Drag) werden eingefroren, damit shift-axis-lock
      // pro Node die korrekte Achse klemmen kann.
      shiftKeyRef.current = event.shiftKey
      setZieht(true)
      dragStartPositionsRef.current.clear()
      const snapshot = (id: string) => {
        const rfNode = rfNodes.find((n) => n.id === id)
        if (rfNode) {
          dragStartPositionsRef.current.set(id, {
            x: rfNode.position.x,
            y: rfNode.position.y,
          })
        }
      }
      snapshot(node.id)
      for (const n of rfNodes) {
        if (n.selected && n.id !== node.id) snapshot(n.id)
      }

      if (node.type !== 'location') return
      const loc = locations.find((l) => l.id === node.id)
      if (!loc) return
      // By default a location frame moves independently; contained equipment
      // only follows when `moveContents` is not explicitly disabled.
      // v7.9.93 / #194 — Default ist seit v7.9.81 'true' (siehe addLocation),
      // aber BESTEHENDE Locations aus älteren Projekten haben das Feld
      // gar nicht (undefined) → vorher wurde das wie 'false' behandelt
      // und der User-Erwartung widersprochen. Jetzt: `false` heisst
      // explizit aus, alles andere (undefined oder true) = mitziehen.
      if (loc.moveContents === false) {
        locationDragRef.current = null
        return
      }
      const contained = project.equipment
        .filter((e) => locationForEquipment(e, [loc]))
        .map((e) => e.id)
      locationDragRef.current = {
        locationId: loc.id,
        lastX: loc.x,
        lastY: loc.y,
        containedEquipmentIds: contained,
      }
    },
    [locations, project.equipment, rfNodes],
  )

  const onNodeDragStop = useCallback((_event: React.MouseEvent, node: Node) => {
    setZieht(false)
    // Plan, Symbole und Fotomarken schreiben ihre Lage in `eigeneKnotenAendern`.
    if (istEigenerTyp(node.type)) {
      draggingIdsRef.current.clear()
      dragStartPositionsRef.current.clear()
      return
    }
    const snap = (v: number) =>
      snapToGrid && gridSize > 0 ? Math.round(v / gridSize) * gridSize : v

    // v7.9.66 / #187 — Final Axis-Lock auf node.position. ReactFlow trackt
    // die Drag-Position intern aus dem Pointer (nicht aus unserem geklemmten
    // rfNodes), deshalb kommt hier die UNgeklemmte Endposition rein. Wir
    // klemmen mit der gespeicherten Startposition nach derselben Regel wie
    // im onNodesChange-Block (kleinere Achse = Lock).
    let lockedPos = { x: node.position.x, y: node.position.y }
    if (shiftKeyRef.current) {
      const start = dragStartPositionsRef.current.get(node.id)
      if (start) {
        const dx = node.position.x - start.x
        const dy = node.position.y - start.y
        if (Math.abs(dx) >= Math.abs(dy)) {
          lockedPos = { x: node.position.x, y: start.y }
        } else {
          lockedPos = { x: start.x, y: node.position.y }
        }
      }
    }
    const px = snap(lockedPos.x)
    const py = snap(lockedPos.y)
    // #1431 — Ein Klick ohne Bewegung rastet nichts ein: sonst steht die
    // gerasterte Lage im Store, die Anzeige bleibt auf der ungerasterten.
    const bewegt = hatSichBewegt(dragStartPositionsRef.current.get(node.id), node.position)

    if (bewegt && Number.isFinite(px) && Number.isFinite(py)) {
      if (node.type === 'location') {
        const drag = locationDragRef.current
        const loc = locations.find((l) => l.id === node.id)
        if (drag && drag.locationId === node.id && loc) {
          const dx = px - loc.x
          const dy = py - loc.y
          if (dx || dy) {
            moveLocationWithContents(node.id, dx, dy, drag.containedEquipmentIds)
            // Anzeige und Store gemeinsam einrasten (wie beim Geraet unten).
            const enthalten = new Set(drag.containedEquipmentIds)
            setRfNodes((current) =>
              current.map((n) =>
                n.id === node.id
                  ? { ...n, position: { x: px, y: py } }
                  : enthalten.has(n.id)
                    ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
                    : n,
              ),
            )
          }
        } else if (loc && (loc.x !== px || loc.y !== py)) {
          updateLocation(node.id, { x: px, y: py })
          setRfNodes((current) =>
            current.map((n) => (n.id === node.id ? { ...n, position: { x: px, y: py } } : n)),
          )
        }
      } else {
        const eq = project.equipment.find((e) => e.id === node.id)
        if (eq && (eq.x !== px || eq.y !== py)) {
          // v7.9.69 / #183 — measured size > stored size (siehe hasOverlap).
          const movedW = node.width ?? eq.width ?? 0
          const movedH = node.height ?? eq.height ?? 0
          if (hasOverlap(eq.id, px, py, movedW, movedH)) {
            setRfNodes((current) =>
              current.map((n) =>
                n.id === node.id ? { ...n, position: { x: eq.x, y: eq.y } } : n,
              ),
            )
            flashOverlap(node.id)
          } else {
            updateEquipment(node.id, { x: px, y: py })
            setRfNodes((current) =>
              current.map((n) =>
                n.id === node.id ? { ...n, position: { x: px, y: py } } : n,
              ),
            )
          }
        }
      }
    }

    // A completed drag must not leave any ids behind. If stale ids remain here,
    // a later library add can make React Flow emit `dragging:false` position
    // syncs for those ids, which our persistence logic would otherwise treat as
    // another real drag-end and move unrelated devices.
    draggingIdsRef.current.clear()
    // v7.9.66 / #187 — Axis-Lock-Startpositionen freigeben. Erst hier (nicht
    // schon in onNodesChange), damit der oben durchgeführte Final-Lock noch
    // auf einen gültigen Snapshot zugreifen konnte.
    dragStartPositionsRef.current.clear()
    if (node.type === 'location') {
      // Clear any stale location drag snapshot so unrelated future node
      // changes (like adding equipment by click) cannot shift other nodes.
      locationDragRef.current = null
    }
  }, [gridSize, hasOverlap, locations, moveLocationWithContents, project.equipment, snapToGrid, updateEquipment, updateLocation])

  const onEdgesChange = (_changes: EdgeChange[]) => {
    applyEdgeChanges(_changes, edges)
  }

  // v7.9.90 — useCallback statt freier Funktion. Vorher wurde onConnect
  // bei JEDEM Render neu erzeugt → ReactFlow re-attachte interne Listener
  // (kein Korrektheitsbug aber unnötiger Overhead). project.equipment in
  // den deps damit der closure-capture korrekt ist — zustand triggert
  // sowieso re-render bei Project-Änderungen.
  // Die Richtung (Ausgang -> Eingang) legt queueConnection fest (#1029);
  // ReactFlow nennt im Loose-Modus einfach den Start-Griff `source`.
  const onConnect: OnConnect = useCallback(
    (connection) => {
      // v7.9.128 — Flag setzen damit onConnectEnd weiss: hier wurde
      // eine echte Verbindung gemacht, KEIN Open-End-Stub mehr noetig.
      connectMadeRef.current = true
      // #1228 — in Zeichenrichtung uebergeben: zwischen zwei bidirektionalen
      // Ports beginnt das Kabel dort, wo man angefangen hat zu ziehen.
      queueConnection(inZeichenrichtung(connection, connectStartRef.current))
    },
    [queueConnection],
  )

  // #1219 — Kein `isValidConnection` mehr: Eingang auf Eingang (#1029)
  // rastet wieder ein. Gesperrt wurde damit auch, was gar nicht falsch war
  // (Switch auf Patchblenden-Front), und man kam nicht weiter. Der Kabel-
  // Dialog nennt den Widerspruch jetzt, statt ihn zu verbieten.

  // Reconnect / drag endpoints (draw.io-like).
  const onEdgeUpdateStart = useCallback(() => {
    edgeUpdateSuccessful.current = false
  }, [])

  const onEdgeUpdate = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      edgeUpdateSuccessful.current = true
      if (!newConnection.source || !newConnection.target) return
      // Determine which endpoint changed.
      if (
        newConnection.source !== oldEdge.source ||
        newConnection.sourceHandle !== oldEdge.sourceHandle
      ) {
        reconnectCable(
          oldEdge.id,
          'source',
          newConnection.source,
          newConnection.sourceHandle ?? '',
        )
      }
      if (
        newConnection.target !== oldEdge.target ||
        newConnection.targetHandle !== oldEdge.targetHandle
      ) {
        reconnectCable(
          oldEdge.id,
          'target',
          newConnection.target,
          newConnection.targetHandle ?? '',
        )
      }
      // keep React Flow's internal edge list consistent for the frame
      updateEdge(oldEdge, newConnection, edges)
    },
    [edges, reconnectCable],
  )

  const onEdgeUpdateEnd = useCallback(() => {
    // If drop missed, leave edge untouched (user can retry). We intentionally
    // do NOT delete on miss to avoid accidental cable loss.
    edgeUpdateSuccessful.current = true
  }, [])

  // Open-end support: remember handle where a new connection started.
  const onConnectStart = useCallback(
    (
      _event: React.MouseEvent | React.TouchEvent,
      params: { nodeId: string | null; handleId: string | null; handleType: 'source' | 'target' | null },
    ) => {
      connectStartRef.current = params
      setVerbindet(true)
      // v7.9.128 — Reset flag fuer neue Drag-Session. Wird in onConnect
      // gesetzt wenn der Drop auf einem gueltigen Handle landet.
      connectMadeRef.current = false
    },
    [],
  )

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      setVerbindet(false)
      const start = connectStartRef.current
      connectStartRef.current = null
      if (!start || !start.nodeId || !start.handleId || !start.handleType) return
      // #295 — Im finalized/viewer-Modus keine Open-End-Stubs anlegen.
      // ReactFlow's `nodesConnectable={!projectIsLocked}` blockiert den
      // Connect-Start schon, aber Touch-/Mouse-Events koennen den Drag
      // dennoch aufmachen wenn der User waehrend des Drags den Lock
      // umschaltet; dieser Guard ist die zweite Verteidigungslinie.
      if (projectIsLocked) return

      // v7.9.128 — Wenn onConnect schon eine Verbindung gemacht hat,
      // KEIN Open-End-Stub mehr drueber legen. Der frueher hier
      // verwendete strict 'react-flow__pane'-Check hatte das Problem,
      // dass Drops auf Cable-Edge-Labels, Grid-Pattern-SVG, Layer-
      // Overlay-Buttons, Location-Frame-Labels usw. ALLE als
      // "nicht auf der Pane" galten und der Drag-To-Open-End
      // schweigend nichts tat — obwohl der User klar einen Stub
      // wollte. Stattdessen: Drop auf einen Port (handle) -> hat
      // onConnect schon gemacht. Sonst (egal wo auf der Canvas) ->
      // Open-End-Stub.
      if (connectMadeRef.current) {
        connectMadeRef.current = false
        return
      }
      // Sicherheitscheck: trotzdem nicht stub'en, wenn das Mouse-Up
      // direkt auf einem Handle landete (ReactFlow konnte's evtl.
      // nicht als Connect interpretieren, soll aber auch kein Stub
      // erzeugen — z.B. Drop auf inkompatiblen Handle-Typ).
      const target = event.target as HTMLElement | null
      if (target?.closest('.react-flow__handle')) return
      // Losgelassen nahe einem Griff, den ReactFlow abgelehnt hat: das ist
      // ein verworfener Versuch, kein Wunsch nach einem offenen Ende.
      // ReactFlow setzt den Status erst nach diesem Rueckruf zurueck.
      if (flowStore.getState().connectionStatus === 'invalid') return

      // Resolve clientX/Y for mouse or touch.
      const pt =
        'clientX' in event
          ? { x: event.clientX, y: event.clientY }
          : event.changedTouches && event.changedTouches[0]
            ? { x: event.changedTouches[0].clientX, y: event.changedTouches[0].clientY }
            : null
      if (!pt) return
      const flowPos = screenToFlowPosition(pt)

      // Find source connector type to mirror on the stub.
      const srcEquipment = project.equipment.find((e) => e.id === start.nodeId)
      if (!srcEquipment) return
      const srcPort =
        start.handleType === 'source'
          ? srcEquipment.outputs.find((p) => p.id === start.handleId)
          : srcEquipment.inputs.find((p) => p.id === start.handleId)
      if (!srcPort) return

      const stubSide: 'input' | 'output' = start.handleType === 'source' ? 'input' : 'output'

      // 2026-09-28 — Drop auf den KOERPER eines anderen Geraets: dort einen
      // passenden Port anlegen und verbinden (lib/portAmKoerper). So laesst
      // sich ein Geraet verkabeln, das erst einen Namen hat.
      const zielEl = target?.closest('.react-flow__node-equipment') as HTMLElement | null
      const zielId = zielEl?.getAttribute('data-id') ?? null
      const zielGeraet =
        zielId && zielId !== start.nodeId ? project.equipment.find((e) => e.id === zielId) : undefined
      if (zielGeraet) {
        // #1228 — Losgelassen auf der ZEILE eines vorhandenen Ports (Name,
        // Steckertyp), nicht auf seinem Punkt: das meint diesen Port. Vorher
        // galt das als Koerper und legte daneben einen neuen an — zwei
        // bidirektionale Eingaenge verbunden ergab am zweiten Geraet einen
        // frischen Ausgang.
        const zeile = target?.closest('[data-port-id]') as HTMLElement | null
        const zeilenPort = zeile && zielEl?.contains(zeile) ? zeile.getAttribute('data-port-id') : null
        if (zeilenPort) {
          queueConnection({ source: start.nodeId, sourceHandle: start.handleId, target: zielGeraet.id, targetHandle: zeilenPort })
          return
        }
        const neu = portAmKoerper(zielGeraet, stubSide, srcPort)
        if (neu) {
          updateEquipment(zielGeraet.id, neu.patch)
          // In Zeichenrichtung; queueConnection dreht auf Ausgang -> Eingang.
          queueConnection({ source: start.nodeId, sourceHandle: start.handleId, target: zielGeraet.id, targetHandle: neu.portId })
          return
        }
      }
      // Snap stub position so floats from screenToFlowPosition (e.g. at
      // zoom 1.5) don't sneak into the store.
      const rawX = flowPos.x - 70
      const rawY = flowPos.y - 30
      const stubX = snapToGrid && gridSize > 0
        ? Math.round(rawX / gridSize) * gridSize
        : Math.round(rawX)
      const stubY = snapToGrid && gridSize > 0
        ? Math.round(rawY / gridSize) * gridSize
        : Math.round(rawY)
      const encoded = addOpenEndStub({ x: stubX, y: stubY }, srcPort.connectorType, stubSide)
      const [stubId, stubPortId] = encoded.split('|')

      // Queue cable dialog just like a normal connection.
      if (start.handleType === 'source') {
        queueConnection({
          source: start.nodeId,
          sourceHandle: start.handleId,
          target: stubId,
          targetHandle: stubPortId,
        })
      } else {
        queueConnection({
          source: stubId,
          sourceHandle: stubPortId,
          target: start.nodeId,
          targetHandle: start.handleId,
        })
      }
    },
    [addOpenEndStub, flowStore, project.equipment, queueConnection, screenToFlowPosition, snapToGrid, gridSize, projectIsLocked, updateEquipment],
  )

  // Plan-Datei per Drag & Drop (ADR-015, @avplan/floorplan). Nur im Haupt-
  // Canvas und nur fuer Drags, die Dateien tragen (`ziehtDateien`) — alle
  // app-internen Drags (Bibliothek, Presets, Annotationen) laufen unveraendert
  // durch die Handler darunter.
  const [planAblageAktiv, setPlanAblageAktiv] = useState(false)
  const rahmenPlanInputRef = useRef<HTMLInputElement>(null)
  const rahmenPlanZielRef = useRef<string | null>(null)
  // #1381 — Plan in einen Rahmen: eingepasst, danach steht das Plan-Panel
  // auf diesem Rahmen, damit die Kalibrierung gleich folgen kann.
  //
  // Abgelegt (statt ueber das Kontextmenue gewaehlt) war die Absicht nicht
  // ausgesprochen: wer den Hallenplan zufaellig ueber einem Rahmen loslaesst,
  // bekommt einen Raumplan. Ein Hinweis bietet dann den Etagenplan an —
  // ein Klick, ein Undo-Schritt, der Raum hat danach wieder seinen alten Plan.
  const rahmenPlanEinfuegen = useCallback(
    async (rahmenId: string, datei: File, abgelegtBei?: { x: number; y: number }) => {
      const store = projectStoreInstance.getState()
      const rahmen = (store.project.locations ?? []).find((l) => l.id === rahmenId)
      if (!rahmen) return
      const ort = { rahmen: rahmenId }
      const vorher = store.project.rahmenGrundrisse?.[rahmenId]
      const r = await planUebernehmen({
        datei,
        ursprung: () => ({ x: rahmen.x, y: rahmen.y }),
        aktuell: grundrissVon(store.project, ort),
        setze: (g) => projectStoreInstance.getState().setGrundriss(inRahmenEingepasst(g, rahmen), ort),
        t,
      })
      if (r.status === 'fehler') {
        void infoDialog(t('floorplan.drop.failedTitle', 'Floor plan not loaded'), { body: r.text, tone: 'warning' })
        return
      }
      if (r.status !== 'ok') return
      const ui = useGrundrissUi.getState()
      ui.setPlanEtage(ort)
      ui.setGrundrissPanel(true)
      if (!abgelegtBei) return
      zeigeToast(t('floorplan.drop.asRoomPlan', 'Added as room plan.'), {
        label: t('floorplan.drop.useAsFloorPlan', 'Use as floor plan instead'),
        onClick: () => {
          const jetzt = projectStoreInstance.getState().project
          const etage = etageVon(rahmen, jetzt.floors ?? [])?.name ?? null
          void planUebernehmen({
            datei,
            ursprung: (plan) => ursprungUm(abgelegtBei, plan),
            aktuell: grundrissVon(jetzt, etage),
            setze: (g) => projectStoreInstance.getState().raumplanAlsEtagenplan(rahmenId, vorher, etage, g),
            t,
          }).then((u) => {
            if (u.status === 'fehler') {
              void infoDialog(t('floorplan.drop.failedTitle', 'Floor plan not loaded'), { body: u.text, tone: 'warning' })
              return
            }
            if (u.status !== 'ok') return
            useGrundrissUi.getState().setPlanEtage(etage)
          })
        },
      })
    },
    [projectStoreInstance, t],
  )
  const planDateiAnnehmen = mode === 'main' && !projectIsLocked
  const planAblageAm = useCallback(
    (punkt: { x: number; y: number }) =>
      planAblage({
        pdf: PLAN_PDF,
        onAktiv: setPlanAblageAktiv,
        onDatei: (datei) => {
          // #1381 — auf einen Rahmen abgelegt gehoert der Plan dem Rahmen
          // und fuellt ihn; daneben gilt die Wahl im Plan-Panel.
          const projekt = projectStoreInstance.getState().project
          const rahmenId = rahmenAm(projekt, punkt)
          if (rahmenId) {
            void rahmenPlanEinfuegen(rahmenId, datei, punkt)
            return
          }
          const ort = useGrundrissUi.getState().planEtage
          void planUebernehmen({
            datei,
            ursprung: (plan) => ursprungUm(punkt, plan),
            aktuell: grundrissVon(projekt, ort),
            setze: (g) => projectStoreInstance.getState().setGrundriss(g, ort),
            t,
          }).then((r) => {
            if (r.status === 'fehler') void infoDialog(t('floorplan.drop.failedTitle', 'Floor plan not loaded'), { body: r.text, tone: 'warning' })
          })
        },
        onUngeeignet: (dateien) =>
          void infoDialog(t('floorplan.drop.failedTitle', 'Floor plan not loaded'), {
            body: planFehlerText(ungeeignetCode(dateien), t),
            tone: 'warning',
          }),
      }),
    [projectStoreInstance, rahmenPlanEinfuegen, t],
  )

  const onDragOver = useCallback((event: React.DragEvent) => {
    if (planDateiAnnehmen && ziehtDateien(event.dataTransfer)) {
      event.stopPropagation()
      planAblageAm({ x: 0, y: 0 }).onDragOver(event)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    // dropEffect MUST match the source's effectAllowed, otherwise the
    // browser shows the forbidden cursor. Annotations are dragged with
    // effectAllowed='move' (re-anchor existing entity), equipment
    // templates with the default 'copy' (clone into new instance).
    const types = event.dataTransfer.types
    event.dataTransfer.dropEffect =
      types && Array.from(types).includes(ANNOTATION_DRAG_MIME) ? 'move' : 'copy'
  }, [planDateiAnnehmen, planAblageAm])

  const onDragLeave = useCallback(
    (event: React.DragEvent) => {
      // dragleave feuert auch beim Wechsel auf ein Kind-Element; nur das
      // echte Verlassen des Canvas nimmt die Markierung weg.
      if (event.currentTarget.contains(event.relatedTarget as Element | null)) return
      planAblageAm({ x: 0, y: 0 }).onDragLeave()
    },
    [planAblageAm],
  )

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      if (planDateiAnnehmen && ziehtDateien(event.dataTransfer)) {
        event.stopPropagation()
        planAblageAm(screenToFlowPosition({ x: event.clientX, y: event.clientY })).onDrop(event)
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      const snapX = (n: number): number =>
        snapToGrid && gridSize > 0 ? Math.round(n / gridSize) * gridSize : Math.round(n)

      // v7.9.5 — Annotations-Drop. Wenn das DataTransfer eine
      // Annotation-ID enthält, re-anchor sie. Über einem Geräte-DOM-
      // Knoten → anchor.type='device', sonst frei mit Drop-Position.
      const annotationId = event.dataTransfer.getData(ANNOTATION_DRAG_MIME)
      if (annotationId) {
        const target = event.target as HTMLElement | null
        const deviceEl = target?.closest('.react-flow__node-equipment') as HTMLElement | null
        const deviceId = deviceEl?.getAttribute('data-id') ?? null
        const updateAnnotation = projectStoreInstance.getState().updateAnnotation
        if (deviceId) {
          updateAnnotation(annotationId, {
            anchor: { type: 'device', deviceId },
          })
        } else {
          updateAnnotation(annotationId, {
            anchor: { type: 'free', x: snapX(position.x), y: snapX(position.y) },
          })
        }
        return
      }

      // v7.9.15 — Rack-Preset-Drop. Wenn ein Black-Box-Rack aus der
      // Library-Racks-Tab gezogen wird, fügen wir es als ein einziges
      // Equipment-Item (Black-Box) am Drop-Punkt ein.
      const rackPresetId = event.dataTransfer.getData(MIME_RACK_PRESET)
      if (rackPresetId) {
        if (mode === 'rack') return
        const px = snapX(position.x)
        const py = snapX(position.y)
        projectStoreInstance.getState().insertBlackBoxRack(rackPresetId, px, py)
        return
      }
      // v7.9.16 — Group-Preset-Drop (Non-Rack-Gruppen). Funktioniert wie
      // der Platzieren-Button: spawn die Geräte mit Internal-Cables am
      // Drop-Punkt (placeGroupPreset).
      const groupPresetId = event.dataTransfer.getData(MIME_GROUP_PRESET)
      if (groupPresetId) {
        if (mode === 'rack') return
        const px = snapX(position.x)
        const py = snapX(position.y)
        projectStoreInstance.getState().placeGroupPreset(groupPresetId, px, py)
        return
      }

      const payload = event.dataTransfer.getData(MIME_EQUIPMENT)
      if (!payload) {
        return
      }
      // v7.9.10 — In rack-mode keine Library-Drops. Geräte werden im
      // Rack-Builder via "+ Rack"-Button hinzugefügt, nicht durch
      // Drag-Drop vom Haupt-Library-Panel ins Sub-Canvas.
      if (mode === 'rack') return
      try {
        const template = JSON.parse(payload) as EquipmentTemplate
        // Snap drop-position to grid (or at least to integer) so the store
        // never receives sub-pixel floats from screenToFlowPosition.
        const px = snapX(position.x)
        const py = snapX(position.y)
        // v7.9.108 / Issue #225 — Wenn das Template KEINE Ports hat,
        // direkten addEquipment-Call ueberspringen und stattdessen den
        // 'Eigenes Geraet anlegen'-Dialog im LibraryPanel oeffnen. Der
        // User muss erst Ports definieren (oder AI fragen) bevor das
        // Geraet auf dem Canvas landet.
        const hasNoPorts =
          (template.inputs?.length ?? 0) === 0 && (template.outputs?.length ?? 0) === 0
        // #1393 — eine Karte auf einen Kartenrahmen gezogen: stecken statt
        // daneben ablegen. Neben einen Rahmen gezogen bleibt sie ein Geraet.
        if (template.karte) {
          const rahmenId = (event.target as HTMLElement | null)
            ?.closest('.react-flow__node-equipment')
            ?.getAttribute('data-id')
          const store = projectStoreInstance.getState()
          const rahmen = rahmenId ? store.project.equipment.find((e) => e.id === rahmenId) : undefined
          if (rahmen?.kartenrahmen) {
            const fehler = store.steckeKarte(rahmen.id, template)
            useKartenHinweis.getState().setze(fehler ? { rahmenId: rahmen.id, fehler, karte: template.name } : null)
            store.setSelection(rahmen.id, undefined, undefined)
            return
          }
        }
        if (hasNoPorts) {
          useUiStore.getState().triggerEmptyDeviceDrop({
            name: template.name ?? '',
            category: template.category ?? '',
            x: px,
            y: py,
          })
          return
        }
        addEquipment({ ...template, x: px, y: py })
      } catch (error) {
        console.error('Failed to drop equipment:', error)
      }
    },
    [addEquipment, screenToFlowPosition, snapToGrid, gridSize, mode, projectStoreInstance, planDateiAnnehmen, planAblageAm],
  )

  // In-app clipboard for Ctrl+C / Ctrl+V. Snapshots the selected equipment
  // and any cables that connect them at copy time, so paste keeps working
  // even if the source items are later edited or deleted.
  const clipboardRef = useRef<CanvasClipboard | null>(null)
  // #1206 — eingefuegte Knoten erscheinen erst mit dem naechsten Store-Abgleich
  // in rfNodes; dort werden sie ausgewaehlt, damit sie gemeinsam weiterziehen.
  const pendingSelectIdsRef = useRef<Set<string>>(new Set())
  // Number of consecutive pastes from the same clipboard, used to spread
  // copies diagonally instead of stacking them on the same spot.
  const pasteCountRef = useRef(0)

  const getSelectedEquipmentIds = useCallback((): string[] => {
    return rfNodes
      .filter((n) => n.type === 'equipment' && n.selected)
      .map((n) => n.id)
  }, [rfNodes])

  const copyToClipboard = useCallback((equipmentIds: string[], locationIds: string[]) => {
    const selectedLocIds = new Set(locationIds)
    const frames = locations.filter((l) => selectedLocIds.has(l.id))
    // Ein Rahmen wird mit seinem Inhalt kopiert — ein leerer Rahmen an neuer
    // Stelle waere nur die halbe Arbeit.
    const idSet = new Set(equipmentIds)
    for (const e of project.equipment) {
      if (frames.length && locationForEquipment(e, frames)) idSet.add(e.id)
    }
    const items = project.equipment.filter((e) => idSet.has(e.id))
    if (items.length === 0 && frames.length === 0) return false
    const cables = project.cables.filter(
      (c) => idSet.has(c.fromEquipmentId) && idSet.has(c.toEquipmentId),
    )
    // Deep-clone via JSON so subsequent edits don't mutate the snapshot.
    clipboardRef.current = JSON.parse(JSON.stringify({ items, cables, locations: frames })) as CanvasClipboard
    pasteCountRef.current = 0
    return true
  }, [locations, project.equipment, project.cables])

  const copySelectionToClipboard = useCallback(
    () =>
      copyToClipboard(
        getSelectedEquipmentIds(),
        rfNodes.filter((n) => n.type === 'location' && n.selected).map((n) => n.id),
      ),
    [copyToClipboard, getSelectedEquipmentIds, rfNodes],
  )

  const pasteFromClipboard = useCallback(() => {
    const snap = clipboardRef.current
    if (!snap || (snap.items.length === 0 && snap.locations.length === 0)) return
    pasteCountRef.current += 1
    // Ein Rahmen springt um seine eigene Breite, damit die Kopie neben dem
    // Original steht statt halb darauf.
    const rahmenBreite = snap.locations.length
      ? Math.max(...snap.locations.map((l) => l.x + l.width)) - Math.min(...snap.locations.map((l) => l.x))
      : 0
    const offset = rahmenBreite
      ? { dx: (rahmenBreite + 40) * pasteCountRef.current, dy: 0 }
      : { dx: 30 * pasteCountRef.current, dy: 30 * pasteCountRef.current }
    // v7.9.92 — Paste = ein Undo-Schritt.
    const { newIds, newLocIds } = projectHistory.transact(() => ({
      newLocIds: pasteLocations(snap.locations, offset),
      newIds: pasteEquipment(snap.items, snap.cables, offset),
    }))
    if (newIds.length === 0 && newLocIds.length === 0) return
    const pending = pendingSelectIdsRef.current
    pending.clear()
    for (const id of [...newIds, ...newLocIds]) pending.add(id)
    setRfNodes((current) => current.map((n) => (n.selected ? { ...n, selected: false } : n)))
    if (newIds.length) setSelection(newIds[0], undefined, undefined)
  }, [pasteEquipment, pasteLocations, setSelection, setRfNodes])

  const duplicateFrame = useCallback(
    (id: string) => {
      if (copyToClipboard([], [id])) pasteFromClipboard()
    },
    [copyToClipboard, pasteFromClipboard],
  )

  const duplicateSelection = useCallback(() => {
    if (!copySelectionToClipboard()) return
    pasteFromClipboard()
  }, [copySelectionToClipboard, pasteFromClipboard])

  // #340 — Bearbeiten→Duplizieren in der MenuBar triggert dieselbe
  // Logik wie Strg+D. Handler registrieren (analog zu Fit-View).
  useEffect(() => {
    setCanvasDuplicateHandler(duplicateSelection)
    return () => setCanvasDuplicateHandler(null)
  }, [duplicateSelection])

  // #340 — "Alles auswählen" aus dem Bearbeiten-Menü: alle Geräte-Nodes
  // als selected markieren (ReactFlow-Selektion; rfNodes ist controlled).
  useEffect(() => {
    setCanvasSelectAllHandler(() =>
      setRfNodes((cur) => cur.map((n) => ({ ...n, selected: true }))),
    )
    return () => setCanvasSelectAllHandler(null)
  }, [])

  useCanvasKeyboardShortcuts({
    zeichnetLinie,
    clearPendingCable,
    copySelectionToClipboard,
    pasteFromClipboard,
    duplicateSelection,
    deleteSelected,
    getSelectedEquipmentIds,
    clipboardRef,
    lastMousePosRef,
    screenToFlowPosition,
    getNodes,
    getEdges,
    setRfNodes,
    addEquipment,
    updateEquipment,
    deleteEquipment,
    deleteCable,
  })

  // v7.7.1 — Custom canvas background image (Issue #71). When the user
  // uploaded an image for the current theme, render it as the canvas
  // backdrop in place of the radial gradient. The pattern overlay from
  // ReactFlow's <Background> still draws on top so the grid remains
  // visible. Fit mode maps to CSS `background-size`.
  const canvasBgImage =
    effectiveCanvasTheme === 'light' ? canvasBgImageLight : canvasBgImageDark
  const canvasBgSize =
    canvasBgImageFit === 'cover'
      ? 'cover'
      : canvasBgImageFit === 'contain'
        ? 'contain'
        : 'auto'
  const canvasBgRepeat = canvasBgImageFit === 'tile' ? 'repeat' : 'no-repeat'
  const canvasBgInlineStyle: React.CSSProperties = canvasBgImage
    ? {
        backgroundImage: `url(${canvasBgImage})`,
        backgroundSize: canvasBgSize,
        backgroundRepeat: canvasBgRepeat,
        backgroundPosition: 'center center',
        backgroundColor:
          customPalette?.canvasBg ??
          (effectiveCanvasTheme === 'light' ? '#e8edf4' : '#0f172a'),
      }
    : { background: customPalette?.canvasBg }

  return (
    <div
      ref={wrapperRef}
      style={{
        width: '100%',
        height: '100%',
        minHeight: 400,
        position: 'relative',
        ...canvasBgInlineStyle,
      }}
      id="cable-planner-canvas"
      className={effectiveCanvasTheme === 'light' ? 'canvas-theme-light' : ''}
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onMouseMove={(event) => {
        lastMousePosRef.current = { x: event.clientX, y: event.clientY }
      }}
    >
      <input
        ref={rahmenPlanInputRef}
        type="file"
        accept={PLAN_ACCEPT}
        hidden
        data-testid="rahmen-plan-datei"
        onChange={(e) => {
          const datei = e.target.files?.[0]
          const id = rahmenPlanZielRef.current
          e.target.value = ''
          rahmenPlanZielRef.current = null
          if (datei && id) void rahmenPlanEinfuegen(id, datei)
        }}
      />
      {/* #1356 — wartet auf die Stelle einer Notiz. Esc bricht ab. */}
      {notizPunktFuer && (
        <div className="absolute bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-cp-card bg-cp-surface-raised px-3 py-2 text-cp-sm text-cp-text shadow-cp-2">
          {t('notizen.placeHint', 'Click the spot for the note in the plan.')}
          <button
            type="button"
            onClick={() => {
              setNotizPunktFuer(null)
              openNotizen()
            }}
            className="rounded-cp-control px-2 py-0.5 text-cp-xs text-cp-text-muted hover:bg-cp-surface-3"
          >
            {t('common.cancel', 'Cancel')}
          </button>
        </div>
      )}
      {planAblageAktiv && (
        <div
          data-testid="grundriss-ablage"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-cp-accent bg-cp-bg/40"
        >
          <span className="border border-cp-accent bg-cp-surface-1 px-3 py-2 text-cp-text">
            {project.grundriss
              ? t('floorplan.drop.replaceHere', 'Drop the image to replace the floor plan')
              : t('floorplan.drop.here', 'Drop the image to use it as floor plan')}
            {locations.length > 0 && (
              <span className="block text-cp-text-muted">
                {t('floorplan.drop.frameHint', 'Dropped onto a frame, it becomes the plan of that room.')}
              </span>
            )}
          </span>
        </div>
      )}
      {/* #ux — Empty-State: leere Haupt-Canvas erklärte sich bisher nicht
          (schwarze Fläche). Hinweis weist auf die Bibliothek; pointer-events-
          none, damit Drag&Drop + Pan/Zoom darunter ungestört funktionieren.
          Nur Haupt-Canvas (im Rack-Overlay irrelevant). */}
      {mode === 'main' && project.equipment.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <div className="text-cp-lg font-medium text-cp-text-secondary">
            {t('canvas.empty.title', 'No devices yet')}
          </div>
          <div className="max-w-sm text-cp-sm text-cp-text-muted">
            {t(
              'canvas.empty.hint',
              'Drag a device from the library on the left onto the canvas to get started.',
            )}
          </div>
          <div className="mt-1 text-cp-xs text-cp-text-faint">
            {t('canvas.empty.or', '— or —')}
          </div>
          <button
            type="button"
            className="pointer-events-auto rounded-cp-control border border-cp-border bg-cp-surface-2 px-cp-4 py-cp-2 text-cp-sm font-medium text-cp-text hover:bg-cp-surface-3"
            onClick={() => {
              // Demo nur laden wenn wirklich leer (Empty-State) — kein Überschreiben.
              loadDemoProjectIntoStore()
              // Nach dem Neu-Mount der Nodes auf den Inhalt zoomen.
              setTimeout(() => triggerCanvasFitView(), 80)
            }}
          >
            {t('canvas.empty.loadDemo', 'Load example project')}
          </button>
        </div>
      )}
      {/* #ux — Geräte-Suche (oben mittig), sobald Geräte existieren. */}
      {mode === 'main' && project.equipment.length > 0 && <CanvasSearch />}
      {/* v7.9.12 — Toolbar wird auch im Rack-Mode gerendert, allerdings
          mit reduziertem Feature-Set (Frame/Group/Lock/Annotations
          ausgeblendet). Snap/Grid/Routing-Defaults/Align bleiben
          weil sie auch im Rack-Sub-Canvas Sinn machen.

          Seit 2026-09-11 laesst sie sich schliessen (Nutzer-Meldung). Hier
          steht die Bedingung und nicht in der Komponente — anders als bei
          der Suche, an der ein Tastenkuerzel haengt, das sie am Leben halten
          muss. Die Leiste hat keines; sie kommt ueber Ansicht zurueck. */}
      {canvasToolbarVisible && <CanvasToolbar mode={mode} />}
      {mode === 'main' && <AnnotationCanvasOverlay />}
      {mode === 'main' && <GrundrissKalibrierung />}
      {/* v7.9.5 — Lock-Banner. Wenn projectMode='finalized' oder 'viewer'
          ist, zeigt eine prominente Leiste oben dass das Canvas
          gesperrt ist + im finalized-Fall einen Quick-Unlock-Button. */}
      {mode === 'main' && projectIsLocked && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '6px 14px',
            background:
              projectMode === 'viewer' ? 'rgba(124, 58, 237, 0.92)' : 'rgba(14, 116, 144, 0.92)',
            color: '#fff',
            fontSize: 12,
            fontWeight: 600,
            pointerEvents: 'auto',
          }}
        >
          <span>
            {projectMode === 'viewer'
              ? t(
                  'canvas.area.viewerMode',
                  'Viewer mode — plan is read-only. Changes are not possible.',
                )
              : t(
                  'canvas.area.finalizedMode',
                  'Plan is finalized — changes are locked.',
                )}
          </span>
          {projectMode === 'finalized' && (
            <button
              type="button"
              onClick={async () => {
                if (
                  await confirmDialog(
                    t('canvas.area.releaseConfirm', 'Re-open the plan for editing?'),
                    {
                      body: t(
                        'canvas.area.releaseBody',
                        'Devices, cables and layout can then be changed again.',
                      ),
                      okLabel: t('canvas.area.release', 'Release'),
                    },
                  )
                ) {
                  projectStoreInstance.getState().setProjectMode('editing')
                }
              }}
              style={{
                padding: '2px 10px',
                background: 'rgba(255, 255, 255, 0.18)',
                border: '1px solid rgba(255, 255, 255, 0.4)',
                color: '#fff',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {t('canvas.area.releaseBtn', 'Release for editing')}
            </button>
          )}
        </div>
      )}
      <svg style={{ position: 'absolute', width: 0, height: 0 }}>
        <defs>
          <marker
            id="cable-planner-arrow-end"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker>
          <marker
            id="cable-planner-arrow-start"
            viewBox="0 0 10 10"
            refX="1"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M 10 0 L 0 5 L 10 10 z" fill="currentColor" />
          </marker>
        </defs>
      </svg>
      <ReactFlow
        proOptions={{ hideAttribution: true }}
        className={verbindet ? 'cp-verbindet' : undefined}
        nodes={rfNodes.map((n) => {
          const node =
            overlapFlashId === n.id
              ? { ...n, className: (n.className ? n.className + ' ' : '') + 'overlap-flash' }
              : n
          if (sicht.verborgeneRahmen.has(n.id)) return { ...node, hidden: true }
          // Ein Geraet in einem ausgeblendeten Raum bleibt MONTIERT, nur
          // unsichtbar: seine Port-Handles werden weiter vermessen, und nur so
          // kann ein Kabel zu ihm als Stummel am sichtbaren Ende stehen.
          if (sicht.verborgeneGeraete.has(n.id)) {
            return { ...node, selectable: false, draggable: false, style: { ...node.style, visibility: 'hidden' as const } }
          }
          if (sicht.gedimmteGeraete.has(n.id)) return { ...node, style: { ...node.style, opacity: 0.25 } }
          return node
        })}
        edges={kantenMitAuswahl}
        onlyRenderVisibleElements={
          !exportRendertAlles &&
          (rfNodes.length > GROSSER_PLAN_KNOTEN || angezeigteKanten.length > GROSSER_PLAN_KANTEN)
        }
        nodesDraggable={!interactionLocked && !projectIsLocked}
        nodesConnectable={!projectIsLocked}
        elementsSelectable={!interactionLocked}
        edgesUpdatable={!interactionLocked && !projectIsLocked}
        panOnDrag={interactionLocked ? false : true}
        panOnScroll={!interactionLocked}
        zoomOnScroll={!interactionLocked}
        zoomOnPinch={!interactionLocked}
        zoomOnDoubleClick={!interactionLocked}
        selectNodesOnDrag={false}
        // v7.9.63 / #179 — Shift sowohl für Rubber-Band-Selection
        // (drag-frame) als auch für additives Click-Select. Vorher
        // war Click-Select auf Ctrl/Meta gelegt, was zu ständigem
        // Modifier-Wechsel zwischen "Frame ziehen" und "weiteres Item
        // dazu wählen" zwang. Ctrl/Meta bleibt als Fallback erhalten
        // damit alte Muscle-Memory auch noch funktioniert.
        multiSelectionKeyCode={['Shift', 'Control', 'Meta']}
        // Hold Shift and drag on empty canvas to draw a marquee selection
        // box (issue #66). Plain drag still pans the viewport, so the
        // user's normal pan workflow is untouched.
        // #1206 — Alt (Mac: Option) zieht ebenfalls den Rahmen auf.
        selectionKeyCode={interactionLocked ? null : ['Shift', 'Alt']}
        // 'Partial' = any node touching the marquee is selected. The
        // alternative ('Full' / SelectionMode.Full) requires the whole
        // node to fit inside the box, which is annoying for big devices.
        selectionMode={SelectionMode.Partial}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        onNodesChange={onNodesChange}
        onNodeContextMenu={onNodeContextMenu}
        onPaneContextMenu={(event) => {
          event.preventDefault()
          const flow = screenToFlowPosition({ x: event.clientX, y: event.clientY })
          setNodeContextMenu(null)
          setPaneMenu({ clientX: event.clientX, clientY: event.clientY, x: flow.x, y: flow.y })
        }}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        onEdgeUpdate={onEdgeUpdate}
        onEdgeUpdateStart={onEdgeUpdateStart}
        onEdgeUpdateEnd={onEdgeUpdateEnd}
        // #1317 — unter PORT_ROW/2 (=11), aus demselben Grund wie
        // `connectionRadius`: das ausgewaehlte Kabel liegt jetzt ueber den
        // Geraeten, und ein Umsteck-Griff mit 16 px reichte in den Nachbar-
        // Port hinein — wer dort ein neues Kabel anfing, haette das
        // ausgewaehlte umgesteckt.
        edgeUpdaterRadius={EDGE_UPDATER_RADIUS}
        // Snap a dragged connection to the nearest port handle within this
        // pixel radius. Keep it below PORT_ROW/2 (=11) so adjacent ports
        // don't get confused: 28px was larger than the 22px row spacing and
        // caused cables to snap to the wrong port (Bug #21).
        connectionRadius={10}
        defaultViewport={{ x: project.canvasState.x, y: project.canvasState.y, zoom: project.canvasState.zoom }}
        minZoom={0.1}
        maxZoom={4}
        snapToGrid={snapToGrid}
        snapGrid={[gridSize, gridSize]}
        deleteKeyCode={null}
        onPaneClick={(event) => {
          // While drawing a cable by clicking, each pane click appends a
          // waypoint. Otherwise treat the pane click as a selection clear.
          if (zeichnetLinie()) {
            const flow = screenToFlowPosition({ x: event.clientX, y: event.clientY })
            addPendingWaypoint(flow)
            return
          }
          // #1187 — „Im Plan markieren": der naechste Klick setzt die Marke.
          if (fotoPunktFuer) {
            setzeFotoPunkt(fotoPunktFuer, screenToFlowPosition({ x: event.clientX, y: event.clientY }))
            setFotoPunktFuer(null)
            return
          }
          // #1356 — „Stelle im Plan setzen": der naechste Klick, dann zurueck zur Notiz.
          if (notizPunktFuer) {
            setzeNotizPunkt(notizPunktFuer, screenToFlowPosition({ x: event.clientX, y: event.clientY }))
            setNotizPunktFuer(null)
            openNotizen(notizPunktFuer)
            return
          }
          setSelection(undefined, undefined, undefined)
          waehleSymbol(null)
        }}
        onNodeClick={(event, node) => {
          // #1356 — eine Notiz liegt meist IN einem Raum oder an einem Geraet:
          // der Klick dort setzt ihre Stelle, statt den Knoten zu waehlen.
          if (notizPunktFuer) {
            setzeNotizPunkt(notizPunktFuer, screenToFlowPosition({ x: event.clientX, y: event.clientY }))
            setNotizPunktFuer(null)
            openNotizen(notizPunktFuer)
            return
          }
          if (node.type === 'notizmarke') {
            openNotizen((node.data as { notizId: string }).notizId)
            return
          }
          if (node.type === 'fotomarke') {
            setFotoAnsicht((node.data as { fotoId: string }).fotoId)
            return
          }
          waehleSymbol(node.type === 'symbol' ? node.id : null)
          if (node.type === 'symbol' || node.type === 'grundriss') setSelection(undefined, undefined, undefined)
          else if (node.type === 'location') setSelection(undefined, undefined, node.id)
          else setSelection(node.id, undefined, undefined)
        }}
        onNodeDoubleClick={async (_event, node) => {
          if (node.type === 'location') {
            const current = (node.data as { name?: string }).name ?? ''
            const newName = await promptDialog(
              t('canvas.area.renameLocation', 'Rename location:'),
              current,
            )
            if (newName !== null && newName.trim()) {
              updateLocation(node.id, { name: newName.trim() })
            }
            return
          }
          // #585 — Doppelklick auf eine Rack-Black-Box öffnet den Rack-Editor.
          if (node.type === 'equipment') {
            const eq = project.equipment.find((e) => e.id === node.id)
            if (eq?.rackInternalSnapshot) {
              triggerRackBuilderEditFromBlackBox(node.id)
            } else if (eq && innenansichtAn && hatInnenansicht(eq)) {
              openInnenansicht(eq.id)
            } else if (eq && hatSteuerung(eq)) {
              // #1420 — Kamera, Green-GO, Display, Strom: Steuerung am Geraet.
              openInnenansicht(eq.id, 'steuerung')
            }
          }
        }}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        // #1308 — mit Umschalt (oder Strg/Cmd, wie bei den Geraeten) sammelt
        // der Klick Kabel fuer das Buendeln; ohne waehlt er wie bisher eines.
        //
        // #1202 — ein Klick auf einen Strang waehlt alle seine Adern. Die
        // einzelne Ader: Klick in ihren Faecher an der Buchse oder mit Alt.
        onEdgeClick={(event, edge) => {
          if (event.shiftKey || event.metaKey || event.ctrlKey) return toggleKabelAuswahl(edge.id)
          const platz = kabelStraenge && !event.altKey ? strangPlatzVon(project, raster, edge.id) : undefined
          if (platz && !imFaecher(platz, screenToFlowPosition({ x: event.clientX, y: event.clientY }))) {
            return setKabelAuswahl(platz.ids)
          }
          setSelection(undefined, edge.id, undefined)
        }}
        onEdgeDoubleClick={(_event, edge) => openCableEdit(edge.id)}
        // v7.8.7 / Issues #106 + #117 — right-click on a cable opens the
        // context menu (rename, add/remove waypoint, change routing,
        // toggle cable-bumps, delete, …). State lives in uiStore so the
        // menu is one global element rendered next to CanvasArea.
        onEdgeContextMenu={(event, edge) => {
          event.preventDefault()
          const me = event as unknown as MouseEvent
          const flow = screenToFlowPosition({ x: me.clientX, y: me.clientY })
          openCableContextMenu({
            cableId: edge.id,
            screenX: me.clientX,
            screenY: me.clientY,
            flowX: flow.x,
            flowY: flow.y,
          })
        }}
        // Issue #68: track which edge the mouse is over so CableEdge can
        // thicken/glow itself and EquipmentNode can highlight the matching
        // port handles. The store value is read by both components.
        onEdgeMouseEnter={(_event, edge) => setHoveredCableId(edge.id)}
        onEdgeMouseLeave={() => setHoveredCableId(null)}
        // #557 — Beim Pan/Zoom-Start beide Rechts-Klick-Menues schliessen.
        // Sonst klebt das Menue an der alten Bildschirm-Position, waehrend
        // der referenzierte Knoten unter dem Cursor wegrutscht.
        onMoveStart={() => {
          setNodeContextMenu(null)
          closeCableContextMenu()
        }}
      >
        {/* #zoomfix — Viewport→Store-Sync (auch bei Menü-/Toolbar-Zoom), ersetzt
            das frühere onMoveEnd, das programmatischen Zoom nicht erfasste. */}
        <ViewportStateSync onChange={setCanvasState} />
        <GriffZoom />
        <FlowPause />
        {!zieht && <MiniMap pannable zoomable
          className="!bg-cp-surface-1"
          // Ruhige Minikarte (2026-10-14): Geraete als gedaempfte Flaechen,
          // der sichtbare Ausschnitt nur leicht abgesetzt statt als
          // weisses Fenster in einem dunklen Rahmen.
          nodeColor="var(--cp-text-dimmer)"
          nodeStrokeColor="transparent"
          maskColor={effectiveCanvasTheme === 'light' ? 'rgba(22,24,29,0.05)' : 'rgba(0,0,0,0.22)'}
        />}
        <TranslatedControls kanten={angezeigteKanten} />
        {/* Issue #71: background pattern is user-configurable. When the
            user picked 'none' we omit the component entirely so React
            Flow falls back to its plain coloured canvas. */}
        {bgVariant !== 'none' && (() => {
          // v7.9.100 — Background-Gap = gridSize damit JEDER Dot ein
          // echter Snap-Punkt ist. Vor v7.9.100 hatte Dots ein Floor von
          // 16 px, Lines/Cross von 20 px — Geräte snappten auf gridSize=11
          // aber die Dots wurden alle 16 px gezeichnet, also nie auf
          // Geräte-Kanten. Resultat: Snap unsichtbar, "schräg wirkend".
          //
          // Wenn gridSize sehr klein ist (< 4 px), zeichnet ReactFlow
          // visuell so dichte Dots dass sie zu Linien verschmelzen — wir
          // ziehen dann visuell jeden 2./4. Dot, halten aber das echte
          // Snap-Raster bei gridSize. So bleibt das Visual lesbar.
          const variant =
            bgVariant === 'lines'
              ? BackgroundVariant.Lines
              : bgVariant === 'cross'
                ? BackgroundVariant.Cross
                : BackgroundVariant.Dots
          const baseGap = gridSize > 0 ? gridSize : 11
          // Multiplier damit ein zu kleines Grid visuell nicht aufgeht.
          // Bei gridSize=11 (Default) bleibt's bei 1 → Dots auf jedem
          // Snap-Punkt. Bei gridSize=2 → Multiplier 8 → Dots alle 16 px,
          // aber Snap weiter alle 2 px.
          const visualMultiplier = baseGap >= 8 ? 1 : Math.ceil(8 / baseGap)
          const gap = baseGap * visualMultiplier
          // Raster neutral (Design-Vertrag 2026-10): gedaempfter Text des Modus.
          const themeColor = effectiveCanvasTheme === 'light' ? '#a9acb4' : '#5a5d64'
          const color = customPalette?.gridColor ?? themeColor
          const opacity = Math.max(0.35, bgOpacity)
          return (
            <Background
              variant={variant}
              gap={gap}
              size={variant === BackgroundVariant.Dots ? 1.5 : 1}
              color={color}
              style={{ opacity }}
            />
          )
        })()}
      </ReactFlow>
      <PendingCableOverlay />
      {mode === 'main' && <InlineSelectionToolbar />}
      {paneMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[100] min-w-[180px] border border-cp-border bg-cp-surface-2 p-1 text-cp-sm text-cp-text"
          style={{ left: paneMenu.clientX, top: paneMenu.clientY }}
        >
          <button
            type="button"
            onClick={() => {
              useUiStore.getState().triggerEmptyDeviceDrop({ name: '', category: '', x: paneMenu.x, y: paneMenu.y })
              setPaneMenu(null)
            }}
            className="block w-full px-2.5 py-1.5 text-left hover:bg-cp-surface-3"
          >
            {t('canvas.paneMenu.newDevice', 'New device here …')}
          </button>
        </div>
      )}
      {nodeContextMenu && (() => {
        const isLocation = nodeContextMenu.nodeType === 'location'
        const target = isLocation
          ? locations.find((l) => l.id === nodeContextMenu.nodeId)
          : project.equipment.find((e) => e.id === nodeContextMenu.nodeId)
        if (!target) return null
        const isLocked = !!target.positionLocked
        // #585 — Rack-Black-Box (Equipment mit rackInternalSnapshot) bietet
        // zusätzlich "Rack-Editor öffnen".
        const isRack = !isLocation && !!(target as { rackInternalSnapshot?: unknown }).rackInternalSnapshot
        const openRackEditor = () => {
          triggerRackBuilderEditFromBlackBox(nodeContextMenu.nodeId)
          setNodeContextMenu(null)
        }
        // #919 — Datenblatt. Liegt der angeklickte Knoten in der aktuellen
        // Auswahl, gilt es fuer alle ausgewaehlten Geraete (eine Seite je
        // Geraet) — sonst nur fuer ihn. Der Rechtsklick auf ein Element der
        // Auswahl meint die Auswahl.
        const datenblatt = () => {
          const ausgewaehlt = getNodes()
            .filter((n) => n.selected && n.type === 'equipment')
            .map((n) => n.id)
          openDatasheet(ausgewaehlt.includes(nodeContextMenu.nodeId) ? ausgewaehlt : [nodeContextMenu.nodeId])
          setNodeContextMenu(null)
        }
        // larszu/lz-scopes#15 — Scopes am Geraet, fuer die Auswahl wie das
        // Datenblatt: ein Geraet = seine Scopes, mehrere = Vergleich.
        const scopeIds = (() => {
          if (isLocation || !hasDesktopBridge) return []
          const ausgewaehlt = getNodes()
            .filter((n) => n.selected && n.type === 'equipment')
            .map((n) => n.id)
          return vergleichsStreams(ausgewaehlt.includes(nodeContextMenu.nodeId) ? ausgewaehlt : [nodeContextMenu.nodeId], project.equipment)
        })()
        // #1034 — „Im Rack-Builder anordnen" auch ohne Werkzeugleiste. Gilt
        // wie das Datenblatt fuer die Auswahl, wenn der Knoten darin liegt.
        const rackIds = (() => {
          if (isLocation || mode !== 'main') return []
          const ausgewaehlt = getNodes()
            .filter((n) => n.selected && n.type === 'equipment')
            .map((n) => n.id)
          const ids = ausgewaehlt.includes(nodeContextMenu.nodeId) ? ausgewaehlt : [nodeContextMenu.nodeId]
          return canArrangeInRack(ids, project.equipment) ? ids : []
        })()
        const arrangeInRack = () => {
          useUiStore.getState().triggerRackBuilderFromSelection(rackIds)
          setNodeContextMenu(null)
        }
        // #1188 — Kennungen neu vergeben: Rahmen = alle Geraete darin,
        // Geraet = die Auswahl (oder nur es, wenn es nicht darin liegt).
        const kennungenVergeben = () => {
          setNodeContextMenu(null)
          const alle = project.equipment
          let ziel: EquipmentItem[]
          if (isLocation) {
            const raum = target as LocationFrame
            ziel = alle.filter((e) => locationForEquipment(e, [raum]) === raum)
          } else {
            const ausgewaehlt = new Set(
              getNodes().filter((n) => n.selected && n.type === 'equipment').map((n) => n.id),
            )
            ziel = ausgewaehlt.has(nodeContextMenu.nodeId)
              ? alle.filter((e) => ausgewaehlt.has(e.id))
              : alle.filter((e) => e.id === nodeContextMenu.nodeId)
          }
          const { aenderungen, vonHand } = vergibKennungen(ziel, alle, locations)
          projectHistory.beginTransaction()
          try {
            for (const a of aenderungen) updateEquipment(a.id, { shortName: a.shortName, shortNameAuto: true })
          } finally {
            projectHistory.endTransaction()
          }
          if (vonHand > 0) {
            void infoDialog(t('canvas.nodeMenu.renumberIdsTitle', 'Identifiers reassigned'), {
              body: format(
                t(
                  'canvas.nodeMenu.renumberIdsKept',
                  '{changed} identifier(s) assigned. {kept} device(s) keep the short name set by hand; clear it in the Inspector to include them.',
                ),
                { changed: aenderungen.length, kept: vonHand },
              ),
            })
          }
        }
        // #1469 — Zone: auf Inhalt zoomen, links nach rechts ausrichten, ausgeben.
        const zonenAktionen = (() => {
          if (!isLocation || mode !== 'main') return null
          const zone = target as LocationFrame
          const inhalt = zonenInhalt(zone, project.equipment)
          const masse = (e: EquipmentItem) => computeEquipmentLayout(e, project.intercom, raster)
          const zoomInhalt = () => {
            setNodeContextMenu(null)
            if (inhalt.length === 0) {
              triggerCanvasFitRect({ x: zone.x, y: zone.y, width: zone.width, height: zone.height })
              return
            }
            const boxen = inhalt.map((e) => ({ e, ...masse(e) }))
            const x0 = Math.min(...boxen.map((b) => b.e.x))
            const y0 = Math.min(...boxen.map((b) => b.e.y))
            const x1 = Math.max(...boxen.map((b) => b.e.x + b.width))
            const y1 = Math.max(...boxen.map((b) => b.e.y + b.height))
            triggerCanvasFitRect({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 })
          }
          const ausrichten = () => {
            setNodeContextMenu(null)
            const geraete = inhalt.map((e) => {
              const { width, height } = masse(e)
              return { id: e.id, x: e.x, y: e.y, w: width, h: height }
            })
            const neu = zoneLinksNachRechts(zone, geraete, project.cables, {
              snap: (v) => (snapToGrid && gridSize > 0 ? Math.round(v / gridSize) * gridSize : Math.round(v)),
            })
            if (neu.size === 0) return
            projectHistory.beginTransaction()
            try {
              for (const [id, pos] of neu) updateEquipment(id, pos)
              const bedarf = zoneBedarf(zone, geraete, neu)
              if (bedarf.width > zone.width || bedarf.height > zone.height) {
                updateLocation(zone.id, { width: Math.max(zone.width, bedarf.width), height: Math.max(zone.height, bedarf.height) })
              }
            } finally {
              projectHistory.endTransaction()
            }
            setRfNodes((rf) => rf.map((n) => (neu.has(n.id) ? { ...n, position: neu.get(n.id)! } : n)))
          }
          const ausgeben = (f: ZonenFormat) => {
            setNodeContextMenu(null)
            void exportZone(zone, f).catch((err) =>
              infoDialog(t('canvas.nodeMenu.zoneExportFailed', 'Zone export failed'), {
                body: err instanceof Error ? err.message : String(err),
                tone: 'error',
              }),
            )
          }
          return { zoomInhalt, ausrichten, ausgeben }
        })()
        const toggle = () => {
          if (isLocation) {
            updateLocation(nodeContextMenu.nodeId, { positionLocked: !isLocked })
          } else {
            updateEquipment(nodeContextMenu.nodeId, { positionLocked: !isLocked })
          }
          setNodeContextMenu(null)
        }
        // #519 — Löschen aus dem Rechtsklick-Menü. Equipment: löscht das Gerät
        // + kaskadiert angeschlossene Kabel (deleteEquipment). Location: löscht
        // nur den Rahmen, die enthaltenen Geräte bleiben (deleteLocation) —
        // das ist die nicht-destruktive Variante. Beides hinter einer
        // Bestätigung (destructive), analog zu LocationProperties.
        const remove = async () => {
          const okLabel = t('confirm.delete', 'Delete')
          const ok = isLocation
            ? await confirmDialog(
                format(t('canvas.nodeMenu.confirmDeleteLocation', 'Delete frame "{name}"?'), {
                  name: target.name,
                }),
                {
                  body: t(
                    'canvas.nodeMenu.confirmDeleteLocationBody',
                    'Only the frame is deleted. The devices inside stay on the canvas.',
                  ),
                  destructive: true,
                  okLabel,
                },
              )
            : await confirmDialog(
                format(t('canvas.nodeMenu.confirmDeleteEquipment', 'Delete device "{name}"?'), {
                  name: target.name,
                }),
                {
                  body: t(
                    'canvas.nodeMenu.confirmDeleteEquipmentBody',
                    'The device and all cables connected to it will be deleted.',
                  ),
                  destructive: true,
                  okLabel,
                },
              )
          if (!ok) {
            setNodeContextMenu(null)
            return
          }
          if (isLocation) deleteLocation(nodeContextMenu.nodeId)
          else deleteEquipment(nodeContextMenu.nodeId)
          setNodeContextMenu(null)
        }
        return (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: nodeContextMenu.clientX,
              top: nodeContextMenu.clientY,
              zIndex: 100,
              background: '#1e293b',
              border: '1px solid #334155',
              padding: 4,
              minWidth: 180,
              fontSize: 12,
              color: '#e2e8f0',
            }}
          >
            {innenansichtAn && !isLocation && hatInnenansicht(target as EquipmentItem) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    openInnenansicht(nodeContextMenu.nodeId)
                    setNodeContextMenu(null)
                  }}
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-cp-surface-3"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="2" y="3" width="12" height="10" rx="1" />
                    <path d="M5 6h2M5 10h2M9 8h2" />
                  </svg>
                  <span>{t('canvas.nodeMenu.innerView', 'Inner view')}</span>
                </button>
                <div style={{ height: 1, background: '#334155', margin: '4px 0' }} />
              </>
            )}
            {!isLocation && hatSteuerung(target as EquipmentItem) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    openInnenansicht(nodeContextMenu.nodeId, 'steuerung')
                    setNodeContextMenu(null)
                  }}
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-cp-surface-3"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <circle cx="8" cy="8" r="5.5" />
                    <path d="M8 4.5v3.5l2.5 1.5" />
                  </svg>
                  <span>{t('steuerung.open', 'Control')}</span>
                </button>
                <div style={{ height: 1, background: '#334155', margin: '4px 0' }} />
              </>
            )}
            {zonenAktionen && (
              <>
                {([
                  ['zoomInhalt', t('canvas.nodeMenu.zoneZoom', 'Zoom to zone content'), zonenAktionen.zoomInhalt],
                  ['ausrichten', t('canvas.nodeMenu.zoneAlign', 'Align left to right'), zonenAktionen.ausrichten],
                  ['png', t('canvas.nodeMenu.zonePng', 'Export zone as PNG (+ patch list CSV)'), () => zonenAktionen.ausgeben('png')],
                  ['jpg', t('canvas.nodeMenu.zoneJpg', 'Export zone as JPG (+ patch list CSV)'), () => zonenAktionen.ausgeben('jpeg')],
                  ['pdf', t('canvas.nodeMenu.zonePdf', 'Export zone as PDF (with patch list)'), () => zonenAktionen.ausgeben('pdf')],
                ] as Array<[string, string, () => void]>).map(([key, label, run]) => (
                  <button
                    key={key}
                    type="button"
                    data-testid={`zone-${key}`}
                    onClick={run}
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-cp-surface-3"
                  >
                    <span>{label}</span>
                  </button>
                ))}
                <div style={{ height: 1, background: '#334155', margin: '4px 0' }} />
              </>
            )}
            {isRack && (
              <>
                <button
                  type="button"
                  onClick={openRackEditor}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    width: '100%',
                    padding: '6px 10px',
                    background: 'transparent',
                    color: 'inherit',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="3" y="2" width="10" height="12" rx="1" />
                    <path d="M3 5.5h10M3 9h10" />
                  </svg>
                  <span>{t('canvas.nodeMenu.openRackEditor', 'Open rack editor')}</span>
                </button>
                <div style={{ height: 1, background: '#334155', margin: '4px 0' }} />
              </>
            )}
            {/* Anmerkung ans Geraet — der Leer-Hinweis im Anmerkungs-Panel
                verweist auf diesen Rechtsklick. */}
            {!isLocation && mode === 'main' && (
              <button
                type="button"
                onClick={() => {
                  const deviceId = nodeContextMenu.nodeId
                  setNodeContextMenu(null)
                  void addAnnotationAt({ type: 'device', deviceId })
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M2.5 3h11v8H6l-3.5 2.5z" />
                </svg>
                <span>{t('annotations.addFromMenu', 'Add annotation…')}</span>
              </button>
            )}
            {/* Nur im Haupt-Plan: der Dialog auf App-Ebene liest den Haupt-Store,
                nicht das Rack-Innenleben. */}
            {!isLocation && mode === 'main' && (
              <button
                type="button"
                onClick={datenblatt}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M4 1.5h5.5L12 4v10.5H4z" />
                  <path d="M6 7h4M6 9.5h4M6 12h2.5" />
                </svg>
                <span>{t('canvas.nodeMenu.datasheet', 'Device datasheet…')}</span>
              </button>
            )}
            {scopeIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  useScopeStore.getState().oeffne(scopeIds)
                  setNodeContextMenu(null)
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M1 9h3l2-6 4 10 2-4h3" />
                </svg>
                <span>
                  {scopeIds.length > 1
                    ? t('canvas.nodeMenu.compareScopes', 'Compare scopes')
                    : t('canvas.nodeMenu.scopes', 'Scopes…')}
                </span>
              </button>
            )}
            {rackIds.length > 0 && (
              <button
                type="button"
                onClick={arrangeInRack}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="3" y="2" width="10" height="12" />
                  <path d="M3 5h10M3 8h10M3 11h10" />
                </svg>
                <span>
                  {rackIds.length > 1
                    ? format(t('canvas.nodeMenu.arrangeInRackMany', 'Arrange {count} devices in rack builder'), {
                        count: rackIds.length,
                      })
                    : t('canvas.nodeMenu.arrangeInRack', 'Arrange in rack builder')}
                </span>
              </button>
            )}
            {/* #1210 — die Raumdokumentation (Stueckliste mit Planausschnitt)
                stand nur im Eigenschaften-Panel des Rahmens. */}
            {isLocation && mode === 'main' && (
              <button
                type="button"
                onClick={() => {
                  useUiStore.getState().openLocationBom(nodeContextMenu.nodeId)
                  setNodeContextMenu(null)
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="3" y="2" width="10" height="12" rx="1" />
                  <path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" />
                </svg>
                <span>{t('canvas.nodeMenu.roomDocs', 'Export room documentation…')}</span>
              </button>
            )}
            {/* #1382 — Umbau dieses Raums planen (Ist/Soll). */}
            {isLocation && mode === 'main' && !projectIsLocked && festinstallationModul && (
              <button
                type="button"
                onClick={() => {
                  sollStandAnlegen(nodeContextMenu.nodeId)
                  setNodeContextMenu(null)
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <circle cx="4" cy="3.5" r="1.5" />
                  <circle cx="4" cy="12.5" r="1.5" />
                  <circle cx="12" cy="5.5" r="1.5" />
                  <path d="M4 5v6M12 7c0 3-8 2-8 4" />
                </svg>
                <span>{t('canvas.nodeMenu.umbau', 'Create target state for this room…')}</span>
              </button>
            )}
            {isLocation && !projectIsLocked && (
              <button
                type="button"
                onClick={() => {
                  duplicateFrame(nodeContextMenu.nodeId)
                  setNodeContextMenu(null)
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="5" y="5" width="9" height="9" rx="1" />
                  <path d="M3 11V3a1 1 0 0 1 1-1h7" />
                </svg>
                <span>{t('canvas.nodeMenu.duplicateFrame', 'Duplicate frame with contents')}</span>
              </button>
            )}
            {/* #1381 — Plan je Rahmen: einfuegen, oder den vorhandenen im
                Plan-Panel bearbeiten (Kalibrierung, Ersetzen, Entfernen). */}
            {isLocation && mode === 'main' && !projectIsLocked && (
              <button
                type="button"
                data-testid="rahmen-plan"
                onClick={() => {
                  const id = nodeContextMenu.nodeId
                  setNodeContextMenu(null)
                  if (project.rahmenGrundrisse?.[id]) {
                    const ui = useGrundrissUi.getState()
                    ui.setPlanEtage({ rahmen: id })
                    ui.setGrundrissPanel(true)
                    return
                  }
                  rahmenPlanZielRef.current = id
                  rahmenPlanInputRef.current?.click()
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M2 2h12v12H2zM2 7h6v7M8 2v3" />
                </svg>
                <span>
                  {project.rahmenGrundrisse?.[nodeContextMenu.nodeId]
                    ? t('canvas.nodeMenu.framePlanEdit', 'Edit floor plan of this frame…')
                    : t('canvas.nodeMenu.framePlanInsert', 'Insert floor plan (image or PDF)…')}
                </span>
              </button>
            )}
            {/* #1188 — Kennungen nach Gattung und Raum (CAM 101 …). Am
                Rahmen fuer alle Geraete darin, am Geraet fuer die Auswahl.
                Von Hand gesetzte Kurznamen bleiben stehen. */}
            {mode === 'main' && (
              <button
                type="button"
                onClick={kennungenVergeben}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: '6px 10px',
                  background: 'transparent',
                  color: 'inherit',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M5 2.5 4 13.5M11 2.5l-1 11M2.5 6h11M2 10.5h11" />
                </svg>
                <span>{t('canvas.nodeMenu.renumberIds', 'Reassign identifiers (CAM 101 …)')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggle}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                padding: '6px 10px',
                background: 'transparent',
                color: 'inherit',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="7" width="10" height="7" rx="1" />
                <path d={isLocked ? 'M5 7V4.5a3 3 0 0 1 6 0V7' : 'M5 7V4.5a3 3 0 0 1 6 0V6'} />
              </svg>
              <span>
                {isLocked
                  ? t('canvas.area.unlockPosition', 'Unlock position')
                  : t('canvas.area.lockPosition', 'Lock position')}
              </span>
            </button>
            <div style={{ height: 1, background: '#334155', margin: '4px 0' }} />
            <button
              type="button"
              onClick={() => void remove()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                padding: '6px 10px',
                background: 'transparent',
                color: '#f87171',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#334155')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M2.5 4h11M6 4V2.5h4V4M5 4l.5 9a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1L11 4" />
              </svg>
              <span>
                {isLocation
                  ? t('canvas.nodeMenu.deleteLocation', 'Delete frame')
                  : t('canvas.nodeMenu.deleteEquipment', 'Delete device')}
              </span>
            </button>
          </div>
        )
      })()}
    </div>
  )
}

export const CanvasArea = ({ mode = 'main' }: { mode?: CanvasMode } = {}) => (
  <ReactFlowProvider>
    <CanvasContent mode={mode} />
  </ReactFlowProvider>
)
