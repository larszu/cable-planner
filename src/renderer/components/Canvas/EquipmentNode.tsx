import { Handle, Position, useReactFlow, useUpdateNodeInternals, type NodeProps } from 'reactflow'
import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react'
import { Headphones, Lock, Check } from 'lucide-react'
import type { EquipmentItem } from '../../types/equipment'
import type { Cable } from '../../types/cable'
import { useUiStore } from '../../store/uiStore'
import { useModule } from '../../store/settingsStore'
import { useCanvasProjectStore as useProjectStore, useCanvasProjectStoreInstance } from '../../store/projectStoreContext'
import { AlertTriangle } from 'lucide-react'
import { useTranslation, format } from '../../lib/i18n'
import { Icon } from '../shared/Icon'
import { planFotoAmGeraet } from '../../lib/fotoMasse'
import { colorForConnector } from '../../lib/cableColors'
import { defaultIconForEquipment } from '../../lib/deviceKind'
import { findIntercomStationForEquipment } from '../../lib/greengoSync'
import { rackBandColor } from '../../lib/rackBandColors'
import { hatPortBaender, platzierePortBaender, type PortBand } from '../../lib/portBaender'
import { portDisplayLabel, genderSymbol } from '../../lib/portLabel'
import {
  RackBandsOverlay,
  RackInternalCablesOverlay,
  type BlackBoxBand,
  type BlackBoxCable,
} from '../Rack/blackBoxShared'

type EquipmentNodeData = EquipmentItem & {
  exportThemeOverride?: 'dark' | 'light'
}

// v7.9.23 — Layout-Konstanten aus zentraler lib/layoutConstants.ts.
// Vorher waren diese Werte zwischen EquipmentNode.tsx und
// equipmentLayout.ts dupliziert — Bug-Garantie wenn einer der beiden
// geändert wurde.
import { useRasterFuer } from '../../lib/aktuellesRaster'
import { istStartBuchse, startBuchseAm } from '../../lib/pendingCableSicht'
import { useTally } from '../../hooks/useCanvasFlow'
import { useLampLevel } from '../../hooks/useCircuit'
import { useErwartetesBild } from '../../hooks/usePattern'
import { testPatternDataUri } from '../../lib/testPattern'
import { PatternCheckRow } from './PatternCheckRow'
import { useCircuitStore, istSchaltbar } from '../../store/circuitStore'
import { CIRCUIT_KIND_INFO } from '../../types/circuit'
import { optikKurz } from '../../lib/kameraOptik'
import { hatAdressZeile, kastenMass } from '../../lib/equipmentLayout'
import { StreamPreviewTile } from './StreamPreviewTile'
import { ScopeBadge } from './ScopeBadge'
import { portZielUeberstand } from '../../lib/griffFlaeche'
import { GroessenGriffe, type ZugInfo } from './GroessenGriffe'
import { SKALA_MAX, SKALA_MIN, SKALA_VORGABE, skalaGrenzen } from '../../lib/raster'
import type { Rechteck } from '../../lib/groessenZiehen'
import { projectHistory } from '../../store/projectHistory'
// 2026-09-12 — Diese fuenf Zahlen standen hier als Modul-Konstanten und waren
// damit fuer die Lebensdauer des Moduls festgenagelt. Sie folgen jetzt der im
// Menue eingestellten Rastergroesse und werden deshalb IN der Komponente
// geholt (`useRaster()`), nicht daneben: nur mit Abonnement zeichnet sich die
// Karte neu, wenn der Nutzer das Raster aendert.

// v7.9.39 — rackBandColor lebt jetzt in '../../lib/rackBandColors' damit
// die RackLivePreview im 2D Rack Builder identische Band-Farben rendert.

const resolvePortSide = (
  port: EquipmentItem['inputs'][number] | EquipmentItem['outputs'][number],
  defaultSide: 'left' | 'right',
  mirrored: boolean,
): 'left' | 'right' => {
  if (port.side) return port.side
  if (!mirrored) return defaultSide
  return defaultSide === 'left' ? 'right' : 'left'
}

/**
 * Die Farbe eines Geraets (eigene oder Kategorie) als schmale Kante links.
 * Absolut gesetzt und ohne Rahmenbreite: sie verschiebt nichts — die
 * Port-Punkte und damit die Kabel-Enden bleiben, wo sie waren.
 */
const GeraeteKante = ({ farbe }: { farbe: string }) => (
  <span
    aria-hidden="true"
    style={{
      position: 'absolute',
      left: 0,
      top: 6,
      bottom: 6,
      width: 3,
      background: farbe,
      borderRadius: 'var(--cp-r-full)',
      pointerEvents: 'none',
    }}
  />
)

const KEINE_KABEL: readonly Cable[] = []
const KEINE_GERAETE: readonly EquipmentItem[] = []

/** #1423 — was ein Zug an den Griffen am Geraet bedeutet: ohne Shift der
 *  Kasten (`boxWidth`/`boxHeight`), mit Shift der Faktor (`sizeScale`). */
interface GroessenAbsicht {
  skala: number
  boxW: number | undefined
  boxH: number | undefined
}

const EquipmentNodeInner = ({ id, data, selected, xPos, yPos }: NodeProps<EquipmentNodeData>) => {
  const projektApi = useCanvasProjectStoreInstance()
  // Das Raster in der Groesse DIESES Geraets. `data.sizeScale` ist der vom
  // Nutzer mit Shift an den Griffen gezogene Faktor; die Masse rasten danach
  // genauso ein wie immer, damit die Buchsen auf Gitterpunkten bleiben
  // (Begruendung in `lib/raster.ts`).
  // Waehrend am Griff gezogen wird, gilt dieser Zwischenstand statt des
  // gespeicherten Faktors. Lokal und nur fuer die Dauer der Geste: so folgt
  // die Kachel dem Finger, ohne dass 60 Mal je Sekunde ein Projektzustand,
  // ein Undo-Eintrag und ein Autosave entstehen (Begruendung im Kopf von
  // `GroessenGriffe`). Es ist kein zwischengespeicherter Projektwert —
  // beim Loslassen gilt wieder allein der Store.
  const [vorschau, setVorschau] = useState<(GroessenAbsicht & { zug: ZugInfo }) | null>(null)
  const {
    HEADER_HEIGHT,
    HEADER_HEIGHT_WITH_IP,
    PORT_ROW,
    HANDLE_SIZE,
    PADDING,
    GRID_SIZE,
    DEFAULT_WIDTH,
    EXTRA_LINE,
    SKALA,
  } = useRasterFuer(vorschau ? vorschau.skala : data.sizeScale)
  const boxW = vorschau ? vorschau.boxW : data.boxWidth
  const boxH = vorschau ? vorschau.boxH : data.boxHeight
  // Schriftgroessen sind keine Rastermasse — sie rasten nicht ein, muessen
  // aber mitwachsen, sonst steht in einer doppelt grossen Karte dieselbe
  // 9-px-Schrift. Eine Stelle hinterm Komma: ganze Pixel liessen 9 px und
  // 10 px bei Faktor 1,05 auf denselben Wert fallen.
  const sk = (n: number): number => Math.round(n * SKALA * 10) / 10
  const portUeberstand = portZielUeberstand(PORT_ROW)
  // Tally aus dem Mischer — `null`, solange nichts bekannt ist.
  const tally = useTally(id)
  // Schaltbild: Helligkeit dieser Leuchte. `null` = keine Aussage (kein
  // Schaltbild-Geraet oder Anzeige aus), `-1` = brennt nicht, 0..100 = brennt.
  const lampLevel = useLampLevel(id)
  const circuitOverlay = useUiStore((s) => s.circuitOverlay)
  // #960 — welche Kennung des Exemplars neben der Kategorie steht. In DER
  // Kategoriezeile und nicht in einer eigenen: der Kopf waechst sonst, und
  // seine Hoehe rechnet `computeEquipmentLayout` ohne Zugriff auf den
  // UI-Store nach — eine Zeile, die nur der Knoten kennt, verschoebe jede
  // Kabelspitze um ein Raster.
  const kennungAmKnoten = useUiStore((s) => s.kennungAmKnoten)
  const kennung =
    kennungAmKnoten === 'assetTag'
      ? data.assetTag?.trim()
      : kennungAmKnoten === 'internalNumber'
        ? data.internalNumber?.trim()
        : kennungAmKnoten === 'shortName'
          ? data.shortName?.trim()
          : undefined
  // Pruefbild: welchen NAMEN muesste das Bild hier tragen? `null` = der Plan
  // sieht hier nichts vor. Ausdruecklich keine Aussage darueber, ob dort ein
  // Bild ankommt — diese App hat keinen Videoeingang.
  const erwartetesBild = useErwartetesBild(id)
  const schalte = useCircuitStore((s) => s.schalte)
  const stellung = useCircuitStore((s) => (data.circuitKind ? s.sim.positions[id] : undefined))
  const t = useTranslation()
  // #1175 — NUR die eigene Startbuchse abonnieren, nicht das ganze
  // `pendingCable`-Objekt: `addPendingWaypoint` ersetzt es bei jedem Knick,
  // und mit dem Objekt am Haken rendert jedes Geraet bei jedem Knick neu
  // (gemessen 95 ms NodeRenderer je Klick bei 48 Geraeten). Die Begruendung
  // steht in `lib/pendingCableSicht.ts`.
  const startBuchse = useUiStore((s) => startBuchseAm(s.pendingCable, id))
  const startPendingCable = useUiStore((s) => s.startPendingCable)
  const clearPendingCable = useUiStore((s) => s.clearPendingCable)
  const canvasTheme = useUiStore((s) => s.canvasTheme)
  const colorPortsByType = useUiStore((s) => s.colorPortsByType)
  // v7.9.59 — User-anpassbare Geräte-Karten-Farben pro Theme. Vorher
  // waren die Farben inline (#f8fafc / #0f172a etc.) was zu Karten
  // führte die im Dark-Mode komplett mit dem Canvas-BG verschmolzen.
  const equipmentColors = useUiStore((s) => s.equipmentColors)
  // Issue #62: user-editable per-connector-type colour overrides.
  // The override map is sparse — empty/missing entries fall back to
  // the built-in palette inside colorForConnector().
  const connectorTypeColors = useUiStore((s) => s.connectorTypeColors)
  // Issue #274 — Kategorie-Farben. Wenn ein Geraet keinen eigenen
  // `nodeColor` hat aber die Kategorie eine Default-Farbe definiert
  // (z.B. "Monitor" = blau), nutzt der Node die Kategorie-Farbe.
  // Per-Geraet-`nodeColor` gewinnt weiter — der User kann immer einzeln
  // ueberschreiben.
  const categoryColors = useUiStore((s) => s.categoryColors)
  const rentmanEnabled = useModule('rentman')
  // #291 — User-konfigurierbare Port-Label-Schriftgroesse. Skaliert
  // beide Port-Spalten + die Collapsed-View. Header bleibt fix damit
  // headerHeight nicht recomputet werden muss.
  const portLabelFontSize = useUiStore((s) => s.portLabelFontSize)
  const isLight = (data.exportThemeOverride ?? canvasTheme) === 'light'
  const tokens = isLight ? equipmentColors.light : equipmentColors.dark
  // Effektive Geraete-Farbe: per-Geraet > Kategorie > undefined (= Theme-Default).
  const effectiveNodeColor: string | undefined =
    data.nodeColor ?? categoryColors[data.category] ?? undefined
  const queueConnection = useProjectStore((s) => s.queueConnection)
  // #295 — Plan-Lock-Status. Bei finalized/viewer-Modus duerfen User keine
  // neuen Kabel mehr ziehen, auch nicht das visuelle Open-End-Pending.
  const projectMode = useProjectStore((s) => s.project.mode)
  const isProjectLocked = projectMode === 'finalized' || projectMode === 'viewer'
  // Mobile-Haken-Entfernung (User-Request: "im normalen canvas auch wieder
  // loeschen koennen"). Klick aufs ✓ entfernt den Check fuer diesen Port.
  const clearPortCheck = useProjectStore((s) => s.clearPortCheck)
  // Issue #56: der Name der Sprechstelle ist die auf dem Canvas sichtbare
  // Kennung eines Intercom-Geraets. Gelesen wird der SLOT (`project.intercom`)
  // — dieselbe Quelle, in die die Eigenschaften-Leiste und der Intercom-Dialog
  // schreiben, damit alle drei Sichten denselben Stand zeigen. Nicht die
  // Green-GO-Projektion: die entstuende hier je Geraet und Render neu.
  const intercom = useProjectStore((s) => s.project.intercom)
  // #1272 — liefert nur die Zeichenkette: der Knoten zeichnet nicht neu,
  // wenn sich ein anderes Foto im Plan aendert.
  const planBild = useProjectStore((s) => planFotoAmGeraet(s.project.fotos, id, data.deviceTypeId)?.dataUri)
  const greengoUser = findIntercomStationForEquipment(id, intercom)
  // Issue #68: if the user hovers an edge, we want to light up the
  // port handles on both endpoints. Resolve the hovered cable's source
  // and target port IDs that live on THIS device, so the handle
  // renderer below can apply the glow.
  // v7.8.2 — Previously this selector built a fresh `Set` every call
  // (`new Set() !== new Set()`), so zustand thought the value changed
  // on every store update and forced a re-render of every Equipment
  // node, even when no cable was hovered. We now return a stable
  // string key ("port1|port2" or null) and derive a Set per-render
  // locally — cheap and stable across selector calls.
  // Aus dem uiStore gewaehlt und als String: beim Ueberfahren eines Kabels
  // rendern nur die beiden beteiligten Geraete neu, nicht alle dreihundert.
  const hoveredEndpointKey = useUiStore((s) => {
    const hoveredCableId = s.hoveredCableId
    if (!hoveredCableId) return null
    const cable = projektApi.getState().project.cables.find((c) => c.id === hoveredCableId)
    if (!cable) return null
    const parts: string[] = []
    if (cable.fromEquipmentId === id) parts.push(cable.fromPortId)
    if (cable.toEquipmentId === id) parts.push(cable.toPortId)
    return parts.length > 0 ? parts.join('|') : null
  })
  const hoveredEndpointPortIds = hoveredEndpointKey
    ? new Set(hoveredEndpointKey.split('|'))
    : null
  const updateNodeInternals = useUpdateNodeInternals()
  const flowApi = useReactFlow()

  // v7.9.1 — Rack-internal port detection (User-Request).
  // Wenn dieses Gerät zu einem Rack gehört (rackInstanceId gesetzt),
  // markieren wir Ports die mit anderen Geräten desselben Racks
  // verkabelt sind als "rack-intern verkabelt". Visuell: kleines
  // 🔒-Icon + dim color. Datenmodell-frei — rein render-zeit.
  // Nur Rack-Geraete brauchen Kabel und Geraete; alle anderen sollen beim
  // Bearbeiten eines fremden Kabels nicht mitrendern.
  const imRack = !!data.rackInstanceId
  const projectCables = useProjectStore((s) => (imRack ? s.project.cables : KEINE_KABEL))
  const projectEquipment = useProjectStore((s) => (imRack ? s.project.equipment : KEINE_GERAETE))
  // v7.9.3 — Plugged-Status aus Mobile-Viewer. Wenn ein Port am Handy
  // als "gesteckt" markiert wurde, zeigen wir am Canvas-Port ein
  // kleines Häkchen (User-Request: "wenn ich in der handy zugriff
  // html einen port als gesteckt markiere, muss in dem cable planner
  // auch ein kleiner haken an dem port erscheinen").
  // Stable string key zum Vermeiden des zustand-Set-Reference-Bugs (v7.8.2).
  const pluggedPortKey = useProjectStore((s) => {
    const checks = s.project.checkState?.ports
    if (!checks) return ''
    const pluggedHere: string[] = []
    for (const port of data.inputs) {
      if (checks[`${id}|${port.id}`]) pluggedHere.push(port.id)
    }
    for (const port of data.outputs) {
      if (checks[`${id}|${port.id}`]) pluggedHere.push(port.id)
    }
    return pluggedHere.sort().join('|')
  })
  const pluggedPortIds = useMemo(
    () => (pluggedPortKey ? new Set(pluggedPortKey.split('|')) : null),
    [pluggedPortKey],
  )
  const rackInternalPortKey = useMemo(() => {
    const rackId = data.rackInstanceId
    if (!rackId) return ''
    const sameRackIds = new Set(
      projectEquipment.filter((e) => e.rackInstanceId === rackId).map((e) => e.id),
    )
    // Sammle alle Port-IDs an MEINEM Gerät die auf ein anderes Gerät
    // desselben Racks zeigen.
    const portIds: string[] = []
    for (const c of projectCables) {
      if (c.fromEquipmentId === id && sameRackIds.has(c.toEquipmentId)) {
        portIds.push(c.fromPortId)
      } else if (c.toEquipmentId === id && sameRackIds.has(c.fromEquipmentId)) {
        portIds.push(c.toPortId)
      }
    }
    return portIds.sort().join('|')
  }, [data.rackInstanceId, id, projectCables, projectEquipment])
  const rackInternalPortIds = useMemo(
    () => (rackInternalPortKey ? new Set(rackInternalPortKey.split('|')) : null),
    [rackInternalPortKey],
  )

  // Re-register handle positions whenever the data that affects port placement
  // actually changes — portsFlipped (ports spiegeln), per-port `side` overrides,
  // or input/output port additions/reorders. The previous fix in CanvasArea
  // called updateNodeInternals from the store-sync useEffect, but at that point
  // EquipmentNode hadn't re-rendered with the new handle positions yet, so
  // ReactFlow re-measured the OLD layout. Calling it from inside EquipmentNode
  // guarantees the call happens *after* this component has committed the new
  // handle DOM, so existing cables snap to the moved ports.
  // Die gezogene Groesse gehoert in diesen Schluessel: sie verschiebt JEDE
  // Buchse (Kopfhoehe und Reihenhoehe wachsen mit). Ohne sie bliebe ReactFlow
  // auf den alten Handle-Positionen stehen, und die bestehenden Kabel endeten
  // nach dem Vergroessern neben ihren Anschluessen — derselbe Fehler, den der
  // Absatz darueber fuer `portsFlipped` beschreibt.
  const portsLayoutKey = JSON.stringify({
    flipped: !!data.portsFlipped,
    skala: SKALA,
    inputs: data.inputs.map((p) => `${p.id}:${p.side ?? ''}`),
    outputs: data.outputs.map((p) => `${p.id}:${p.side ?? ''}`),
  })
  const lastLayoutKey = useRef(portsLayoutKey)
  useEffect(() => {
    if (lastLayoutKey.current === portsLayoutKey) return
    lastLayoutKey.current = portsLayoutKey
    updateNodeInternals(id)
  }, [id, portsLayoutKey, updateNodeInternals])

  /**
   * Port click handler: enables draw.io-style click-to-connect.
   * - First click on a port starts a pending cable.
   * - Next click on any other port finishes the cable (queues the cable
   *   dialog with the collected waypoints).
   * - Click on the same port cancels the pending draw.
   * Waypoints between the two clicks are added from pane clicks in
   * CanvasArea.
   */
  // #460 — Kern der Click-to-Connect-Logik ohne Event, damit sie sowohl per
  // Maus-Klick als auch per Tastatur (Enter/Space) ausgeloest werden kann.
  // Der Canvas war vorher reine Maus-Bedienung (kein Tastatur-Pfad zum
  // Kabel-Anlegen).
  const activatePort = (portId: string, side: 'input' | 'output') => {
    // #295 — Bei abgeschlossenem Plan oder im Viewer ist Click-to-Connect
    // komplett blockiert. Vorher konnte der User trotz "Plan abgeschlossen"
    // ein pendingCable starten + Open-End-Waypoints klicken — wurde zwar
    // nie als echtes Kabel angelegt (queueConnection prueft den Lock), aber
    // das visuelle Dangle-Verhalten war irritierend.
    if (isProjectLocked) {
      return
    }
    // v7.9.1 — Rack-intern verkabelte Ports sind "belegt" — kein externes
    // Click-to-Connect erlaubt. Sowohl als Startpunkt als auch als
    // Endpunkt einer pending-Cable verboten.
    if (rackInternalPortIds?.has(portId)) {
      return
    }
    const handleType: 'source' | 'target' = side === 'output' ? 'source' : 'target'
    // Der ganze Stand wird im Augenblick des Klicks gelesen und nicht
    // abonniert — siehe `lib/pendingCableSicht.ts`.
    const pendingCable = useUiStore.getState().pendingCable
    if (!pendingCable) {
      startPendingCable({ nodeId: id, handleId: portId, handleType })
      return
    }
    // Cancel if clicked the same port again.
    if (
      pendingCable.nodeId === id &&
      pendingCable.handleId === portId &&
      pendingCable.handleType === handleType
    ) {
      clearPendingCable()
      return
    }
    // In Zeichenrichtung uebergeben; queueConnection dreht auf
    // Ausgang -> Eingang und die Knicke mit (#1029). Passt das Paar nicht
    // zusammen (Eingang auf Eingang), sagt es der Kabel-Dialog (#1219).
    const connection = {
      source: pendingCable.nodeId,
      sourceHandle: pendingCable.handleId,
      target: id,
      targetHandle: portId,
    }
    clearPendingCable()
    queueConnection(connection, pendingCable.waypoints)
  }

  const handlePortClick =
    (portId: string, side: 'input' | 'output') => (event: React.MouseEvent) => {
      event.stopPropagation()
      activatePort(portId, side)
    }

  // #460 — Tastatur-Pfad: Enter/Space auf einem fokussierten Port startet
  // bzw. schliesst eine Verbindung (analog zum Klick). Escape-zum-Abbrechen
  // haengt bereits am globalen CanvasArea-Keydown (clearPendingCable).
  const handlePortKeyDown =
    (portId: string, side: 'input' | 'output') => (event: React.KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      event.stopPropagation()
      activatePort(portId, side)
    }

  const isPendingStart = (portId: string, side: 'input' | 'output'): boolean =>
    istStartBuchse(startBuchse, portId, side === 'output' ? 'source' : 'target')

  // Hover state for port rows — gives visual feedback before click
  const [hoveredPort, setHoveredPort] = useState<string | null>(null)

  // v7.9.26 — Optionale Header-Zeilen (Subtitle / Beltpack-Name)
  // erweitern den Header um 11 px (1 Grid-Step) statt 14, sodass der
  // headerHeight immer ein Vielfaches von gridSize bleibt und die
  // Ports auf Dot-Reihen landen.
  const EXTRA_HEADER_LINE = EXTRA_LINE
  const beltpackLine = greengoUser ? EXTRA_HEADER_LINE : 0
  // #910 — die Optik einer MultiCam-Kamera steht als eigene Header-Zeile.
  const optikZeile = optikKurz(data.optik)
  const optikLine = optikZeile ? EXTRA_HEADER_LINE : 0
  const headerHeight = (
    hatAdressZeile(data)
      ? (data.subtitle ? HEADER_HEIGHT_WITH_IP + EXTRA_HEADER_LINE : HEADER_HEIGHT_WITH_IP)
      : (data.subtitle ? HEADER_HEIGHT + EXTRA_HEADER_LINE : HEADER_HEIGHT)
  ) + beltpackLine + optikLine
  // v7.9.14 — Black-Box-Rack und (#1393) bestueckter Kartenrahmen: Ports
  // nach Herkunft als Baender gestapelt, In + Out derselben Herkunft auf
  // gleicher Hoehe, je Band ein farbiger Hintergrund mit Namen (User-Request:
  // "in der blackbox ist nicht ersichtlich welche ports zu welchem gerät
  // gehören"). Die Rechnung teilt sich der Knoten mit `equipmentLayout`.
  const isRackBlackBox =
    !!data.rackInternalSnapshot &&
    (data.inputs.some((p) => p.rackOriginDeviceIndex !== undefined) ||
      data.outputs.some((p) => p.rackOriginDeviceIndex !== undefined))
  const hatBaender = hatPortBaender(data)
  let inputPlacement = new Map<string, { side: 'left' | 'right'; slot: number }>()
  let outputPlacement = new Map<string, { side: 'left' | 'right'; slot: number }>()
  let sideCounts: Record<'left' | 'right', number> = { left: 0, right: 0 }
  const rackBands: Array<PortBand & { color: string }> = []

  if (hatBaender) {
    const platz = platzierePortBaender(data, (p, standard) => resolvePortSide(p, standard, !!data.portsFlipped))
    inputPlacement = platz.inputPlacement
    outputPlacement = platz.outputPlacement
    sideCounts = platz.sideCounts
    for (const band of platz.baender) {
      if (band.name !== undefined) rackBands.push({ ...band, color: rackBandColor(band.name) })
    }
  } else {
    // Standard layout: slots per side, fortlaufend in Definitionsreihenfolge.
    for (const port of data.inputs) {
      const side = resolvePortSide(port, 'left', !!data.portsFlipped)
      const slot = sideCounts[side]
      sideCounts[side] += 1
      inputPlacement.set(port.id, { side, slot })
    }
    for (const port of data.outputs) {
      const side = resolvePortSide(port, 'right', !!data.portsFlipped)
      const slot = sideCounts[side]
      sideCounts[side] += 1
      outputPlacement.set(port.id, { side, slot })
    }
  }

  // v7.9.26 — Width rastet auf gridSize-Vielfache ein, sodass die Aussenkanten
  // der Karte mit Dot-Spalten zusammenfallen. Steht hier oben, weil die
  // eingeklappte Ansicht unten frueher zurueckkehrt und dasselbe Mass braucht.
  const snapUp = (n: number) => Math.ceil(n / GRID_SIZE) * GRID_SIZE

  /**
   * Was ein Zug bedeutet. Ohne Shift zieht er den KASTEN: Breite und Hoehe
   * frei, aber nie unter das, was Ports und Beschriftung brauchen — darunter
   * bleibt das Feld leer, und das Geraet folgt wie immer seinem Inhalt.
   * Mit Shift zieht er den FAKTOR: Schrift, Port-Reihen und ein gesetzter
   * Kasten wachsen gemeinsam, das Verhaeltnis bleibt.
   */
  const absicht = (r: Rechteck, zug: ZugInfo, innenBreite: number, innenHoehe: number): GroessenAbsicht => {
    const s0 = skalaGrenzen(data.sizeScale)
    if (zug.proportional) {
      const f = r.breite / zug.start.breite
      return {
        skala: skalaGrenzen(s0 * f),
        boxW: data.boxWidth ? Math.round(data.boxWidth * f) : undefined,
        boxH: data.boxHeight ? Math.round(data.boxHeight * f) : undefined,
      }
    }
    return {
      skala: s0,
      boxW: r.breite > innenBreite ? r.breite : undefined,
      boxH: r.hoehe > innenHoehe ? r.hoehe : undefined,
    }
  }

  /**
   * Festschreiben — auf dieses Geraet und, wenn es Teil einer Mehrfachauswahl
   * ist, auf alle markierten (so stellt man einen ganzen Plan einheitlich
   * ein). Geschrieben wird in `sizeScale`/`boxWidth`/`boxHeight`, nie in
   * `width`/`height`: die beiden sind das Abbild der Messung
   * (`lib/equipmentLayout.ts`). Ein Undo-Schritt.
   */
  const schreibeGroesse = (a: GroessenAbsicht, lage?: { x: number; y: number }) => {
    const { updateEquipment } = projektApi.getState()
    const markiert = flowApi
      .getNodes()
      .filter((n) => n.selected && n.type === 'equipment')
      .map((n) => n.id)
    const ziele = markiert.includes(id) ? markiert : [id]
    const patch = {
      sizeScale: a.skala === SKALA_VORGABE ? undefined : a.skala,
      boxWidth: a.boxW,
      boxHeight: a.boxH,
    }
    projectHistory.beginTransaction()
    try {
      for (const zielId of ziele) updateEquipment(zielId, zielId === id && lage ? { ...patch, ...lage } : patch)
    } finally {
      projectHistory.endTransaction()
    }
    // Die Lage bestehender Knoten gehoert ReactFlow; der Store→RF-Abgleich
    // in `CanvasArea` uebernimmt sie bewusst nicht.
    if (lage) flowApi.setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, position: lage } : n)))
  }

  /** Griffe + Prozentanzeige, in beiden Kachel-Formen identisch. `innen*`
   *  ist die Groesse, die der Inhalt braucht — die Untergrenze des Kastens. */
  const groessenGriff = (breite: number, hoehe: number, innenBreite: number, innenHoehe: number) => {
    if (isProjectLocked) return null
    const s0 = skalaGrenzen(data.sizeScale)
    return (
      <>
        <GroessenGriffe
          rechteck={{ x: xPos, y: yPos, breite, hoehe }}
          sichtbar={!!selected}
          farbe={selected ? 'var(--cp-accent)' : tokens.border}
          raster={GRID_SIZE}
          maxTreffer={PORT_ROW}
          grenzen={(proportional, start) =>
            proportional
              ? {
                  minBreite: (start.breite * SKALA_MIN) / s0,
                  minHoehe: (start.hoehe * SKALA_MIN) / s0,
                  maxBreite: (start.breite * SKALA_MAX) / s0,
                  maxHoehe: (start.hoehe * SKALA_MAX) / s0,
                }
              : { minBreite: innenBreite, minHoehe: innenHoehe }
          }
          onVorschau={(r, zug) => setVorschau(r ? { ...absicht(r, zug, innenBreite, innenHoehe), zug } : null)}
          onFestlegen={(r, zug) => {
            const a = absicht(r, zug, innenBreite, innenHoehe)
            const links = zug.griff.includes('left')
            const oben = zug.griff.includes('top')
            // Das echte Mass ist das der letzten Vorschau — aus dem Layout
            // nachgerechnet waere es fuer eingeklappte und Rack-Kacheln ein
            // anderes, und die festgehaltene Kante spraenge.
            const gezeichnet = zug.gezeichnet ?? { breite, hoehe }
            const lage =
              links || oben
                ? {
                    x: links ? zug.start.x + zug.start.breite - gezeichnet.breite : zug.start.x,
                    y: oben ? zug.start.y + zug.start.hoehe - gezeichnet.hoehe : zug.start.y,
                  }
                : undefined
            schreibeGroesse(a, lage)
          }}
          onZuruecksetzen={() => schreibeGroesse({ skala: SKALA_VORGABE, boxW: undefined, boxH: undefined })}
        />
        {/* Die Prozentzahl steht NUR waehrend eines proportionalen Zugs. */}
        {vorschau?.zug.proportional && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 0,
              top: -20,
              padding: '1px 6px',
              borderRadius: 'var(--cp-r-s)',
              background: 'var(--cp-accent)',
              color: '#fff',
              fontSize: 11,
              fontWeight: 600,
              lineHeight: '16px',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {Math.round(vorschau.skala * 100)} %
          </div>
        )}
      </>
    )
  }

  /** Waehrend des Ziehens an einem linken oder oberen Griff bleibt die
   *  GEGENUEBERLIEGENDE Kante stehen. Die Lage im Store aendert sich erst
   *  beim Loslassen; bis dahin verschiebt die Vorschau die Kachel. */
  const vorschauVersatz = (breite: number, hoehe: number): string | undefined => {
    if (!vorschau) return undefined
    const { griff, start } = vorschau.zug
    const dx = griff.includes('left') ? start.breite - breite : 0
    const dy = griff.includes('top') ? start.hoehe - hoehe : 0
    return dx || dy ? `translate(${dx}px, ${dy}px)` : undefined
  }

  // Collapsed view (issue #37): render a small label-only badge with port
  // dots evenly distributed on the edges. No port labels, just the icon and
  // name. Useful for converters / passive devices where the full port list
  // is visual noise on the canvas. Toggleable per device in EquipmentProperties.
  if (data.collapsed) {
    const icon = data.icon ?? defaultIconForEquipment(data)
    const inLeft = data.inputs.filter((p) => resolvePortSide(p, 'left', !!data.portsFlipped) === 'left')
    const inRight = data.inputs.filter((p) => resolvePortSide(p, 'left', !!data.portsFlipped) === 'right')
    const outLeft = data.outputs.filter((p) => resolvePortSide(p, 'right', !!data.portsFlipped) === 'left')
    const outRight = data.outputs.filter((p) => resolvePortSide(p, 'right', !!data.portsFlipped) === 'right')
    const leftPorts = [...inLeft, ...outLeft]
    const rightPorts = [...inRight, ...outRight]
    // Auch die eingeklappte Kachel folgt der gezogenen Groesse — sonst waere
    // sie das einzige Geraet im Plan, das den Faktor ignoriert.
    const cInnenBreite = snapUp(130 * SKALA)
    const cInnenHoehe = Math.max(sk(36), Math.max(leftPorts.length, rightPorts.length) * sk(12) + sk(14))
    const cWidth = kastenMass(cInnenBreite, boxW, GRID_SIZE)
    const cHeight = kastenMass(cInnenHoehe, boxH, GRID_SIZE)
    return (
      <div
        style={{
          position: 'relative',
          width: cWidth,
          height: cHeight,
          transform: vorschauVersatz(cWidth, cHeight),
          background: tokens.body,
          border: `1px solid ${selected ? 'var(--cp-accent)' : tokens.border}`,
          // Design-Vertrag 2026-10: Geraetekacheln sind weiche Karten (Radius m
          // statt l — die Kacheln sind klein und dicht gepackt).
          borderRadius: 'var(--cp-r-m)',
          color: tokens.text,
          fontSize: sk(portLabelFontSize),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: sk(4),
          padding: `${sk(4)}px ${sk(12)}px`,
        }}
        title={`${data.name}${data.subtitle ? ' — ' + data.subtitle : ''}`}
      >
        {effectiveNodeColor && <GeraeteKante farbe={effectiveNodeColor} />}
        {groessenGriff(cWidth, cHeight, cInnenBreite, cInnenHoehe)}
        {icon && <span style={{ fontSize: sk(14), flexShrink: 0 }}>{icon}</span>}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
          {data.name}
        </span>
        {/* Port dots — left side */}
        {leftPorts.map((port, i) => {
          const isInput = data.inputs.includes(port)
          // #241 — Float-Y zu Sub-Pixel-Werten wie 22.5 — Browser
          // runden uneinheitlich, das Linien-Ende landet 1 px off.
          // Math.round zwingt die Mitte des Handle-Dots auf einen
          // ganzen Pixel.
          const y = Math.round((i + 0.5) * (cHeight / leftPorts.length))
          return (
            <Handle
              key={port.id}
              id={port.id}
              type={isInput ? 'target' : 'source'}
              position={Position.Left}
              isConnectable
              style={{
                top: y,
                left: 0,
                width: 10,
                height: 10,
                background: isInput ? '#22d3ee' : '#34d399',
                border: '1px solid #0f172a',
              }}
            />
          )
        })}
        {/* Port dots — right side */}
        {rightPorts.map((port, i) => {
          const isInput = data.inputs.includes(port)
          const y = Math.round((i + 0.5) * (cHeight / rightPorts.length))
          return (
            <Handle
              key={port.id}
              id={port.id}
              type={isInput ? 'target' : 'source'}
              position={Position.Right}
              isConnectable
              style={{
                top: y,
                right: 0,
                width: 10,
                height: 10,
                background: isInput ? '#22d3ee' : '#34d399',
                border: '1px solid #0f172a',
              }}
            />
          )
        })}
      </div>
    )
  }

  const portRows = Math.max(sideCounts.left, sideCounts.right, 1)
  // Auto-grow node width so the longest port label (name + connector type) is
  // not truncated by the 50%-width port columns. Without this, long names like
  // "REF IN BNC" got ellipsised to "REF…" on the canvas. ~7px per character is
  // a conservative estimate for the 11px UI font; 32px reserves space for the
  // handle dot, padding, and the "·" separator.
  const longestPortText = [...data.inputs, ...data.outputs].reduce(
    (max, p) => Math.max(max, (p.name?.length ?? 0) + (p.connectorType?.length ?? 0) + 3),
    0,
  )
  const labelWidth = longestPortText * 7 * SKALA + 32 * SKALA
  // #588 — Auch der Geräte-Name (Header) muss auf EINE Zeile passen, sonst
  // umbricht der Titel und schiebt die Port-Positionen (die aus der fixen
  // headerHeight berechnet werden) gegen die gerenderten Handles. Reserve
  // ~44 px für führendes Icon/R-Badge + Padding.
  const nameWidth = (data.name?.length ?? 0) * 7 * SKALA + 44 * SKALA
  // v7.9.26 — Width rastet auf gridSize-Vielfache (11 px) ein, sodass
  // die Außenkanten der Karte mit Dot-Spalten zusammenfallen. Auto-
  // Expand für lange Port-Labels rundet entsprechend AUF.
  // ─── `data.width`/`data.height` ENTSCHEIDEN NICHTS MEHR ───────────────────
  //
  // Nutzer-Meldung 2026-09-11: ein langer Port-Name machte das Geraet breit,
  // und das Kuerzen des Namens machte es nicht wieder schmal. Hier stand
  // `Math.max(snapUp(data.width ?? intrinsicWidth), intrinsicWidth)` — die
  // gespeicherte Breite als Untergrenze. Sie war aber nie die Absicht eines
  // Nutzers, sondern die zuletzt gemessene Breite, die `CanvasArea`
  // zurueckschreibt. Die ganze Begruendung steht in `lib/equipmentLayout.ts`,
  // wo die Formel lebt.
  //
  // Sie steht dort und nicht hier, und das ist die zweite Haelfte dieser
  // Aenderung: dieselbe Rechnung stand bis heute in BEIDEN Dateien. Der Kopf
  // von `equipmentLayout.ts` warnt seit v7.9.4 davor („Single source of
  // truth"), und trotzdem lief sie doppelt — beim Beheben haette man die eine
  // Fassung aendern und die andere vergessen koennen, und der Knoten stuende
  // an einer anderen Stelle als seine Kabel-Enden.
  const innenBreite = snapUp(Math.max(DEFAULT_WIDTH, labelWidth * 2, nameWidth))
  const innenHoehe = snapUp(headerHeight + portRows * PORT_ROW + PADDING)
  // #1423 — der gezogene Kasten, nie kleiner als der Inhalt (`kastenMass`).
  const width = kastenMass(innenBreite, boxW, GRID_SIZE)
  const height = kastenMass(innenHoehe, boxH, GRID_SIZE)

  // Y offset for the handle dot: aligns to vertical center of the row.
  const rowCenter = (index: number) => headerHeight + index * PORT_ROW + PORT_ROW / 2

  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        transform: vorschauVersatz(width, height),
        // Ruhige Kachel (2026-10-14): neutrale Flaeche, die Geraete- oder
        // Kategoriefarbe steht nur noch als schmale Kante links (siehe
        // `GeraeteKante`). Vorher fuellte sie Koerper, Kopf und Rahmen — fuenf
        // Geraete waren fuenf bunte Flaechen, lauter als die Kabel.
        background: tokens.body,
        border: `1px solid ${selected ? 'var(--cp-accent)' : tokens.border}`,
          // Design-Vertrag 2026-10: Geraetekacheln sind weiche Karten (Radius m
          // statt l — die Kacheln sind klein und dicht gepackt).
          borderRadius: 'var(--cp-r-m)',
        color: tokens.text,
        fontSize: sk(12),
        // Tally-Ring (Eigentuemer-Entscheidung 2026-09-08). Als AUSSENRING
        // und nicht als Rahmenfarbe: der Rahmen traegt bereits die
        // Geraetefarbe und die Auswahl, und ihn zu ueberschreiben liesse
        // zwei Aussagen um eine Stelle streiten.
        //
        // `null` heisst KEINE Aussage und faerbt nichts. Eine Kamera, die
        // der Mischer nicht kennt, darf nicht aussehen wie eine, von der
        // bekannt ist, dass sie frei ist.
        //
        // DIE BRENNENDE LEUCHTE ist ein SCHEIN nach aussen, kein Ring: sie
        // ist eine andere Art Aussage als Tally (ein gerechneter Zustand
        // statt einer Meldung), und zwei gleich aussehende Ringe uebereinander
        // waeren zwei Behauptungen an derselben Stelle. Die Staerke folgt der
        // Helligkeit — ein auf null gefahrener Dimmer glimmt gerade noch, und
        // das ist der Unterschied zu „aus", den `lit: true, levelPct: 0`
        // ausdrueckt.
        //
        // `lampLevel === null` faerbt nichts. Ein dunkles Symbol an einem
        // Geraet, ueber das niemand etwas gesagt hat, waere eine Behauptung.
        boxShadow: [
          tally === 'program' ? '0 0 0 3px #ef4444' : '',
          tally === 'preview' ? '0 0 0 3px #22c55e' : '',
          lampLevel !== null && lampLevel >= 0
            ? `0 0 0 ${4 + Math.round(lampLevel * 0.04)}px rgba(250, 204, 21, ${0.35 + lampLevel * 0.0055})`
            : '',
          selected ? '0 0 0 3px var(--cp-accent-soft)' : '',
          'var(--cp-shadow-1)',
        ]
          .filter(Boolean)
          .join(', '),
      }}
    >
      {effectiveNodeColor && <GeraeteKante farbe={effectiveNodeColor} />}
      {groessenGriff(width, height, innenBreite, innenHoehe)}
      {/* Header */}
      <div style={{
        borderRadius: 'var(--cp-r-m) var(--cp-r-m) 0 0',
        padding: `${PADDING}px ${PADDING}px 0 ${PADDING}px`,
        borderBottom: `1px solid ${tokens.border}`,
        background: tokens.header,
      }}>
        <div style={{ fontWeight: 600, lineHeight: `${sk(16)}px`, display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
          {/*
            Schaltbild-Marke. Sie steht NUR, wenn die Anzeige eingeschaltet ist
            und das Geraet eine angegebene Bauart hat — nicht als stiller
            Dauer-Beisatz an jedem Geraet.

            Bei einer schaltbaren Bauart ist sie zugleich der Schalter, und
            zwar der einzige: hier zu klicken aendert den `circuitStore` und
            NICHT den Plan. Ein Umlegen ist Ausprobieren, kein Planen — es geht
            deshalb weder in Undo/Redo noch in die Projektdatei.
          */}
          {circuitOverlay && data.circuitKind && (() => {
            const info = CIRCUIT_KIND_INFO[data.circuitKind]
            const schaltbar = istSchaltbar(data.circuitKind)
            // Die Ruhestellung kommt aus DERSELBEN Zeile, aus der auch der
            // Rechner sie liest (B-52 Teil 2). Vorher stand hier „feed ? 1 :
            // undefined" — und ein Not-Aus, der geschlossen gerechnet wird,
            // trüge dann eine Marke ohne Stellung.
            //
            // Eine Stellung steht nur an einer schaltbaren Bauart: an einer
            // Leuchte wäre „L0" eine Angabe über etwas, das keine Stellung
            // hat.
            const gezeigt = schaltbar ? (stellung ?? info.ruhe) : undefined
            return (
              <span
                role={schaltbar ? 'button' : undefined}
                tabIndex={schaltbar ? 0 : undefined}
                onClick={(e) => {
                  if (!schaltbar || !data.circuitKind) return
                  e.stopPropagation()
                  schalte(id, data.circuitKind)
                }}
                onKeyDown={(e) => {
                  if (!schaltbar || !data.circuitKind) return
                  if (e.key !== 'Enter' && e.key !== ' ') return
                  e.preventDefault()
                  e.stopPropagation()
                  schalte(id, data.circuitKind)
                }}
                className="nodrag"
                style={{
                  background: schaltbar ? '#1d4ed8' : '#334155',
                  color: '#fff',
                  fontSize: sk(9),
                  fontWeight: 700,
                  padding: '0 3px',
                  lineHeight: `${sk(13)}px`,
                  flexShrink: 0,
                  cursor: schaltbar ? 'pointer' : 'default',
                }}
                title={
                  schaltbar
                    ? `${info.label} — Stellung ${gezeigt ?? '?'} (klicken zum Umlegen; der Plan bleibt unberührt)`
                    : info.label
                }
              >
                {info.marke}
                {gezeigt !== undefined ? gezeigt : ''}
              </span>
            )
          })()}
          {rentmanEnabled && (
            data.rentmanId && !data.rentmanRemoved ? (
              <span
                style={{
                  background: '#c2410c',
                  color: '#fff',
                  fontSize: sk(9),
                  fontWeight: 700,
                  padding: '0 3px',
                  lineHeight: `${sk(13)}px`,
                  flexShrink: 0,
                }}
                title={`Rentman-ID: ${data.rentmanId}`}
              >
                R
              </span>
            ) : data.rentmanRemoved ? (
              <span
                style={{
                  background: '#92400e',
                  color: '#fef3c7',
                  fontSize: sk(9),
                  fontWeight: 700,
                  padding: '0 3px',
                  lineHeight: `${sk(13)}px`,
                  flexShrink: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
                title={t('eqNode.rentmanRemoved', 'No longer in Rentman!')}
              >
                <Icon icon={AlertTriangle} size={sk(12)} />
              </span>
            ) : (
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: '#92400e',
                  flexShrink: 0,
                  opacity: 0.7,
                }}
                title={t('eqNode.noRentman', 'No Rentman entry')}
              />
            )
          )}
          {(() => {
            // Issue #46: small leading icon glyph derived from category/name,
            // overridable per device via data.icon. Empty string suppresses.
            const icon = data.icon ?? defaultIconForEquipment(data)
            if (!icon) return null
            return (
              <span style={{ fontSize: sk(14), lineHeight: `${sk(16)}px`, flexShrink: 0 }} title={`Icon: ${icon}`}>
                {icon}
              </span>
            )
          })()}
          <span
            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}
            title={data.name}
          >
            {data.name}
          </span>
          {/* #580 — Verifiziert-Badge (von N Personen bestätigt) */}
          {(data.verifiedBy?.length ?? 0) > 0 && (
            <span
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
                background: '#065f46',
                color: '#d1fae5',
                fontSize: sk(9),
                fontWeight: 700,
                padding: '0 3px',
                lineHeight: `${sk(13)}px`,
              }}
              title={format(
                t('eqNode.verified', 'Verified by {n}: {names}'),
                { n: data.verifiedBy!.length, names: data.verifiedBy!.join(', ') },
              )}
            >
              ✓{data.verifiedBy!.length > 1 ? ` ${data.verifiedBy!.length}` : ''}
            </span>
          )}
          {data.packed && (
            <span
              style={{
                marginLeft: 4,
                background: '#10b981',
                color: '#022c22',
                fontSize: sk(9),
                fontWeight: 700,
                padding: '0 4px',
                lineHeight: `${sk(14)}px`,
                display: 'inline-flex',
                alignItems: 'center',
              }}
              title={t('eqNode.packed', 'Packed — ready to ship')}
            >
              <Icon icon={Check} size={sk(12)} />
            </span>
          )}
        </div>
        <div
          style={{ fontSize: sk(11), color: tokens.subtext, lineHeight: `${sk(14)}px`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          title={kennung ? `${data.category} · ${kennung}` : undefined}
        >
          {data.category}
          {kennung && (
            <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', marginLeft: 6 }}>
              {kennung}
            </span>
          )}
        </div>
        {data.subtitle && (
          <div style={{ fontSize: sk(11), color: tokens.subtext, lineHeight: `${sk(14)}px`, fontStyle: 'italic' }}>{data.subtitle}</div>
        )}
        {optikZeile && (
          <div
            style={{ fontSize: sk(10), color: tokens.subtext, lineHeight: `${EXTRA_HEADER_LINE}px`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            title={optikZeile}
          >
            {optikZeile}
          </div>
        )}
        {greengoUser && (
          <div
            style={{
              fontSize: sk(10),
              color: isLight ? '#047857' : '#34d399',
              lineHeight: `${sk(13)}px`,
              fontWeight: 600,
              marginTop: 1,
            }}
            title={`${t('eqNode.intercomStation', 'Intercom station')}${greengoUser.number !== undefined ? ` #${greengoUser.number}` : ''}${greengoUser.channelNames.length > 0 ? ` · ${t('eqNode.greengoGroups', 'Groups')}: ${greengoUser.channelNames.join(', ')}` : ''}`}
          >
            <Icon icon={Headphones} size={sk(12)} className="mr-1 inline-block align-text-bottom" />{greengoUser.station.name}
          </div>
        )}
        {hatAdressZeile(data) && (
          <div
            style={{
              fontFamily:
                'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              fontSize: sk(10),
              color: isLight ? '#0369a1' : '#38bdf8',
              lineHeight: `${sk(12)}px`,
              marginTop: 2,
            }}
            title={[
              data.ipAddress ? (data.subnetMask ? `IP: ${data.ipAddress} / ${data.subnetMask}` : `IP: ${data.ipAddress}`) : '',
              data.managementVlanId != null ? `VLAN ${data.managementVlanId}` : '',
            ].filter(Boolean).join(' · ')}
          >
            {data.ipAddress}
            {data.ipAddress && data.subnetMask ? ` /${data.subnetMask}` : ''}
            {/* #946 — die VLAN-ID direkt neben der Adresse, nicht erst im Panel. */}
            {data.managementVlanId != null ? `${data.ipAddress ? ' · ' : ''}VLAN ${data.managementVlanId}` : ''}
          </div>
        )}

        {/*
          DAS MINI-MONITOR-FELD — und die Beschriftung daran ist Pflicht.

          Was hier steht, ist die ERWARTUNG aus dem Plan: „nach dem geplanten
          Kreuzpunkt muesste hier dieses Bild stehen". Es ist ausdruecklich
          kein Videobild und keine Bestaetigung. Diese App hat keinen
          Videoeingang — sie kann kein Bild sehen, und eines vorzutaeuschen
          waere die teuerste Sorte Falschaussage: man erkennt Balken, haelt
          sie fuer eine Rueckmeldung und hat in Wahrheit den Plan zweimal
          gelesen (Invariante 14).

          DER NAME IST DER INHALT. Farbbalken allein beantworten nichts —
          zwei vertauschte Kreuzpunkte sehen mit Balken auf beiden Wegen
          richtig aus. Steht auf dem echten Monitor ein anderer Name als
          hier, ist die Vertauschung gefunden.
        */}
        {erwartetesBild !== null && (
          <div style={{ marginTop: 4 }}>
            <div
              style={{
                fontSize: sk(9),
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: isLight ? '#a16207' : '#fbbf24',
                lineHeight: `${sk(12)}px`,
              }}
            >
              {t('canvas.pattern.expected', 'Expected per plan')}
            </div>
            <img
              src={testPatternDataUri({ name: erwartetesBild, breite: 320 })}
              alt={format(
                t('canvas.pattern.expectedAlt', 'Expected test pattern: {name}'),
                { name: erwartetesBild },
              )}
              title={t(
                'canvas.pattern.expectedTitle',
                'What the plan expects here — not a video image. This app cannot see what actually arrives.',
              )}
              draggable={false}
              style={{
                display: 'block',
                width: '100%',
                border: `1px dashed ${isLight ? '#a16207' : '#fbbf24'}`,
              }}
            />
            {/* Und darunter die andere Haelfte: was jemand WIRKLICH gesehen
                hat. Das Bild darueber ist die Erwartung; erst diese Zeile
                macht daraus eine Abnahme. */}
            <PatternCheckRow equipmentId={id} />
          </div>
        )}
      </div>

      {/* #946 — das Standbild eines Streams, UNTER dem Knoten; darunter die
          Scope-Plakette (larszu/lz-scopes#15). Ein gemeinsamer Stapel, damit
          beide nicht uebereinander liegen. */}
      {((data.streams && data.streams.length > 0) || planBild) && (
        <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {/* #1272 — das Foto des Geraets, unter dem Knoten wie das Standbild:
              Kopf und Port-Raster bleiben, wo sie sind. */}
          {planBild && (
            <img
              src={planBild}
              alt=""
              draggable={false}
              style={{
                width: '100%',
                maxHeight: 180,
                objectFit: 'contain',
                display: 'block',
                borderRadius: 'var(--cp-r-s)',
                border: `1px solid ${isLight ? '#cbd5e1' : '#334155'}`,
                background: isLight ? '#f8fafc' : '#0f172a',
              }}
            />
          )}
          <StreamPreviewTile streams={data.streams} isLight={isLight} />
          <ScopeBadge streams={data.streams} geraet={data.name} isLight={isLight} />
        </div>
      )}

      {/* v7.9.14 — Rack-Bänder: Hintergrund-Rechtecke + Geräte-Name-Labels
          für jedes interne Rack-Gerät. Mit subtilem farbigen Akzent
          links + Glyph-Name oben im Band. Rendert NUR im Black-Box-Mode. */}
      {/* v7.9.40 — Bänder-Stripes via geteilter Komponente. Pre-v7.9.40
          war das Rendering inline hier; RackLivePreview im 2D-Builder
          hatte eine eigene Implementierung — beide sind jetzt eine
          geteilte Komponente. */}
      {hatBaender && (
        <RackBandsOverlay
          bands={rackBands.map((band): BlackBoxBand => ({
            key: band.key,
            topSlot: band.topSlot,
            rowSpan: band.rowSpan,
            color: band.color,
            deviceName: band.name ?? '',
            inputCount: band.inputs.length,
            outputCount: band.outputs.length,
          }))}
          headerHeight={headerHeight}
          isLight={isLight}
        />
      )}

      {/* Inputs */}
      {data.inputs.map((port, index) => {
        const placement = inputPlacement.get(port.id) ?? { side: 'left' as const, slot: index }
        const top = headerHeight + placement.slot * PORT_ROW
        const side = placement.side
        const isLeft = side === 'left'
        const isHovered = hoveredPort === `in-${port.id}`
        const isActive = isPendingStart(port.id, 'input')
        const isRackInternal = (rackInternalPortIds?.has(port.id) ?? false) || !!port.rackInternallyConnected
        const isPlugged = pluggedPortIds?.has(port.id) ?? false
        return (
          <div
            key={port.id}
            data-port-id={isRackInternal ? undefined : port.id}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={handlePortClick(port.id, 'input')}
            onMouseEnter={() => setHoveredPort(`in-${port.id}`)}
            onMouseLeave={() => setHoveredPort(null)}
            role="button"
            tabIndex={isProjectLocked || isRackInternal ? -1 : 0}
            onKeyDown={handlePortKeyDown(port.id, 'input')}
            aria-label={`${port.name} · ${port.connectorType} — ${t('eqNode.portConnectHint', 'Enter to connect')}`}
            style={{
              position: 'absolute',
              top: top - portUeberstand,
              ...(isLeft ? { left: 0 } : { right: 0 }),
              width: '50%',
              height: PORT_ROW + 2 * portUeberstand,
              paddingTop: portUeberstand,
              paddingBottom: portUeberstand,
              backgroundClip: 'content-box',
              ...(isLeft
                ? { paddingLeft: 14, paddingRight: 4 }
                : { paddingRight: 14, paddingLeft: 4 }),
              display: 'flex',
              alignItems: 'center',
              justifyContent: isLeft ? 'flex-start' : 'flex-end',
              textAlign: isLeft ? 'left' : 'right',
              fontSize: sk(portLabelFontSize),
              cursor: isRackInternal ? 'not-allowed' : 'crosshair',
              opacity: isRackInternal ? 0.55 : 1,
              background: isActive
                ? 'rgba(251,191,36,0.15)'
                : isHovered
                  ? 'rgba(14,165,233,0.12)'
                  : 'transparent',
              transition: 'background 0.1s',
            }}
          >
            <span
              title={
                isRackInternal
                  ? format(t('eqNode.portRackInternal', '{port} · {type} — wired internally in rack'), { port: port.name, type: port.connectorType })
                  : isPlugged
                    ? format(t('eqNode.portPluggedOnSite', '{port} · {type} — plugged on site'), { port: port.name, type: port.connectorType })
                    : `${port.name} · ${port.connectorType}`
              }
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', pointerEvents: 'none' }}
            >
              {isPlugged && (
                <span
                  role="button"
                  tabIndex={0}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    clearPortCheck(id, port.id)
                  }}
                  style={{
                    marginRight: 3,
                    color: '#10b981',
                    fontWeight: 700,
                    cursor: 'pointer',
                    pointerEvents: 'auto',
                    // #503 — Wrapper als inline-flex (wie Lock/Headphones), sonst
                    // sitzt das lucide-Check-SVG auf der Baseline und macht das
                    // Port-Label 2-zeilig (Sprung). align-middle hält es 1-zeilig.
                    display: 'inline-flex',
                    alignItems: 'center',
                    verticalAlign: 'middle',
                  }}
                  title={t('eqNode.mobileChecked', 'Checked on site (mobile viewer) — click removes the check')}
                  aria-label={t('eqNode.mobileChecked', 'Checked on site (mobile viewer) — click removes the check')}
                >
                  <Icon icon={Check} size={sk(12)} />
                </span>
              )}
              {isRackInternal && <span style={{ marginRight: 3 }} className="inline-flex align-middle"><Icon icon={Lock} size={sk(12)} /></span>}
              {isLeft ? (
                <>{portDisplayLabel(port)}<span style={{ color: isLight ? '#94a3b8' : '#64748b' }}> · {port.connectorType}{genderSymbol(port.gender) && ` ${genderSymbol(port.gender)}`}</span></>
              ) : (
                <><span style={{ color: isLight ? '#94a3b8' : '#64748b' }}>{genderSymbol(port.gender) && `${genderSymbol(port.gender)} `}{port.connectorType} · </span>{portDisplayLabel(port)}</>
              )}
            </span>
          </div>
        )
      })}
      {data.inputs.map((port, index) => {
        const bi = port.direction === 'bidirectional'
        const isStart = isPendingStart(port.id, 'input')
        const placement = inputPlacement.get(port.id) ?? { side: 'left' as const, slot: index }
        const side = placement.side
        const pos = side === 'left' ? Position.Left : Position.Right
        const dotColor = colorPortsByType
          ? colorForConnector(port.connectorType, connectorTypeColors)
          : (bi ? '#a855f7' : '#0ea5e9')
        // Issue #68: glow when this port is an endpoint of the hovered cable.
        const isHoveredEndpoint = hoveredEndpointPortIds?.has(port.id) ?? false
        const isRackInternal = (rackInternalPortIds?.has(port.id) ?? false) || !!port.rackInternallyConnected
        return (
          <Fragment key={`h-in-${port.id}`}>
            <Handle
              type="target"
              id={port.id}
              position={pos}
              isConnectable={!isRackInternal}
              onClick={handlePortClick(port.id, 'input')}
              style={{
                top: rowCenter(placement.slot),
                width: HANDLE_SIZE,
                height: HANDLE_SIZE,
                background: isRackInternal ? (isLight ? '#cbd5e1' : '#475569') : dotColor,
                opacity: isRackInternal ? 0.65 : 1,
                border: isStart
                  ? '2px solid #fbbf24'
                  : isHoveredEndpoint
                    ? '2px solid #38bdf8'
                    : `2px solid ${isLight ? '#e2e8f0' : '#0f172a'}`,
                boxShadow: isStart
                  ? '0 0 0 3px rgba(251,191,36,0.45)'
                  : isHoveredEndpoint
                    ? '0 0 0 3px rgba(56,189,248,0.55)'
                    : undefined,
                cursor: isRackInternal ? 'not-allowed' : 'crosshair',
              }}
            />
            <Handle
              type="source"
              id={port.id}
              position={pos}
              // v7.9.128 — Overlay-Handle NICHT connectable. Vorher waren
              // beide Stacked-Handles fuer ReactFlow connectable und
              // teilten dieselbe handleId — die (nodeId, handleId)-
              // Registry konnte den Drop nicht eindeutig aufloesen,
              // onConnect feuerte mal nicht. Mit ConnectionMode.Loose
              // genuegt das real-Handle alleine fuer beide Richtungen,
              // das Overlay ist nur noch da damit Klicks UND Drags
              // ueber den ganzen Port-Hit-Bereich gehen (onClick laeuft
              // weiterhin unabhaengig vom isConnectable-Flag).
              isConnectable={false}
              onClick={handlePortClick(port.id, 'input')}
              style={{
                top: rowCenter(placement.slot),
                width: HANDLE_SIZE,
                height: HANDLE_SIZE,
                background: 'transparent',
                border: 'none',
              }}
            />
          </Fragment>
        )
      })}

      {/* Outputs */}
      {data.outputs.map((port, index) => {
        const placement = outputPlacement.get(port.id) ?? { side: 'right' as const, slot: index }
        const top = headerHeight + placement.slot * PORT_ROW
        const side = placement.side
        const isLeft = side === 'left'
        const isHovered = hoveredPort === `out-${port.id}`
        const isActive = isPendingStart(port.id, 'output')
        const isRackInternal = (rackInternalPortIds?.has(port.id) ?? false) || !!port.rackInternallyConnected
        const isPlugged = pluggedPortIds?.has(port.id) ?? false
        return (
          <div
            key={port.id}
            data-port-id={isRackInternal ? undefined : port.id}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={handlePortClick(port.id, 'output')}
            onMouseEnter={() => setHoveredPort(`out-${port.id}`)}
            onMouseLeave={() => setHoveredPort(null)}
            role="button"
            tabIndex={isProjectLocked || isRackInternal ? -1 : 0}
            onKeyDown={handlePortKeyDown(port.id, 'output')}
            aria-label={`${port.name} · ${port.connectorType} — ${t('eqNode.portConnectHint', 'Enter to connect')}`}
            style={{
              position: 'absolute',
              top: top - portUeberstand,
              ...(isLeft ? { left: 0 } : { right: 0 }),
              width: '50%',
              height: PORT_ROW + 2 * portUeberstand,
              paddingTop: portUeberstand,
              paddingBottom: portUeberstand,
              backgroundClip: 'content-box',
              ...(isLeft
                ? { paddingLeft: 14, paddingRight: 4 }
                : { paddingRight: 14, paddingLeft: 4 }),
              display: 'flex',
              alignItems: 'center',
              justifyContent: isLeft ? 'flex-start' : 'flex-end',
              textAlign: isLeft ? 'left' : 'right',
              fontSize: sk(portLabelFontSize),
              cursor: isRackInternal ? 'not-allowed' : 'crosshair',
              opacity: isRackInternal ? 0.55 : 1,
              background: isActive
                ? 'rgba(251,191,36,0.15)'
                : isHovered
                  ? 'rgba(34,197,94,0.12)'
                  : 'transparent',
              transition: 'background 0.1s',
            }}
          >
            <span
              title={
                isRackInternal
                  ? format(t('eqNode.portRackInternal', '{port} · {type} — wired internally in rack'), { port: port.name, type: port.connectorType })
                  : isPlugged
                    ? format(t('eqNode.portPluggedOnSite', '{port} · {type} — plugged on site'), { port: port.name, type: port.connectorType })
                    : `${port.name} · ${port.connectorType}`
              }
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', pointerEvents: 'none' }}
            >
              {isPlugged && (
                <span
                  role="button"
                  tabIndex={0}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    clearPortCheck(id, port.id)
                  }}
                  style={{
                    marginRight: 3,
                    color: '#10b981',
                    fontWeight: 700,
                    cursor: 'pointer',
                    pointerEvents: 'auto',
                    // #503 — Wrapper als inline-flex (wie Lock/Headphones), sonst
                    // sitzt das lucide-Check-SVG auf der Baseline und macht das
                    // Port-Label 2-zeilig (Sprung). align-middle hält es 1-zeilig.
                    display: 'inline-flex',
                    alignItems: 'center',
                    verticalAlign: 'middle',
                  }}
                  title={t('eqNode.mobileChecked', 'Checked on site (mobile viewer) — click removes the check')}
                  aria-label={t('eqNode.mobileChecked', 'Checked on site (mobile viewer) — click removes the check')}
                >
                  <Icon icon={Check} size={sk(12)} />
                </span>
              )}
              {isRackInternal && <span style={{ marginRight: 3 }} className="inline-flex align-middle"><Icon icon={Lock} size={sk(12)} /></span>}
              {isLeft ? (
                <>{portDisplayLabel(port)}<span style={{ color: isLight ? '#94a3b8' : '#64748b' }}> · {port.connectorType}{genderSymbol(port.gender) && ` ${genderSymbol(port.gender)}`}</span></>
              ) : (
                <><span style={{ color: isLight ? '#94a3b8' : '#64748b' }}>{genderSymbol(port.gender) && `${genderSymbol(port.gender)} `}{port.connectorType} · </span>{portDisplayLabel(port)}</>
              )}
            </span>
          </div>
        )
      })}
      {data.outputs.map((port, index) => {
        const bi = port.direction === 'bidirectional'
        const isStart = isPendingStart(port.id, 'output')
        const placement = outputPlacement.get(port.id) ?? { side: 'right' as const, slot: index }
        const side = placement.side
        const pos = side === 'left' ? Position.Left : Position.Right
        const dotColor = colorPortsByType
          ? colorForConnector(port.connectorType, connectorTypeColors)
          : (bi ? '#a855f7' : '#22c55e')
        const isHoveredEndpoint = hoveredEndpointPortIds?.has(port.id) ?? false
        const isRackInternal = (rackInternalPortIds?.has(port.id) ?? false) || !!port.rackInternallyConnected
        return (
          <Fragment key={`h-out-${port.id}`}>
            <Handle
              type="source"
              id={port.id}
              position={pos}
              isConnectable={!isRackInternal}
              onClick={handlePortClick(port.id, 'output')}
              style={{
                top: rowCenter(placement.slot),
                width: HANDLE_SIZE,
                height: HANDLE_SIZE,
                background: isRackInternal ? (isLight ? '#cbd5e1' : '#475569') : dotColor,
                opacity: isRackInternal ? 0.65 : 1,
                border: isStart
                  ? '2px solid #fbbf24'
                  : isHoveredEndpoint
                    ? '2px solid #38bdf8'
                    : `2px solid ${isLight ? '#e2e8f0' : '#0f172a'}`,
                boxShadow: isStart
                  ? '0 0 0 3px rgba(251,191,36,0.45)'
                  : isHoveredEndpoint
                    ? '0 0 0 3px rgba(56,189,248,0.55)'
                    : undefined,
                cursor: isRackInternal ? 'not-allowed' : 'crosshair',
              }}
            />
            <Handle
              type="target"
              id={port.id}
              position={pos}
              // v7.9.128 — siehe Input-Overlay oben: nicht-connectable
              // damit ReactFlow's Drag-Detection eindeutig auf das
              // real-Handle faellt. Click-Handler bleibt aktiv.
              isConnectable={false}
              onClick={handlePortClick(port.id, 'output')}
              style={{
                top: rowCenter(placement.slot),
                width: HANDLE_SIZE,
                height: HANDLE_SIZE,
                background: 'transparent',
                border: 'none',
              }}
            />
          </Fragment>
        )
      })}

      {/* v7.9.9 — Black-Box-Rack Internal-Wiring-Overlay. Wenn das Item
          aus "Black-Box-Einfügen" stammt und einen rackInternalSnapshot
          hat, zeichnen wir die internen Verbindungen als gestrichelte
          Linien zwischen den HE-Slots im Body. So sieht der User auf
          dem Canvas was im Rack passiert.

          v7.9.10 — Pro Gerät bekommt jeder beteiligte Port-Name einen
          eigenen Slot entlang der Geräte-Höhe. Vorher landeten alle
          Kabel-Enden auf dem gleichen Punkt (Geräte-Center), was bei
          mehreren Kabeln pro Gerät zu Stack-Overlap führte. Jetzt wird
          jeder Port als eigener Anschlusspunkt mit kleinem Label
          ausgegeben — der User sieht welcher Port welche Verbindung
          trägt. */}
      {/* v7.9.17 — Internal-Wiring-Overlay verbindet jetzt REALE
          Port-Handles statt Stubs. Vorher waren die internen Ports
          gefiltert (nicht sichtbar) und die Kabel landeten auf
          symbolischen Punkten im rechten Viertel — daraus war für
          den User nicht ersichtlich welcher Port wohin geht.
          Jetzt:
          1) Die ports stehen alle sichtbar im Black-Box (intern
             ausgegraut + locked, extern voll),
          2) die Kabel-Curves gehen direkt von Port-Handle-Position
             zur anderen Port-Handle-Position, in Cable-Farbe und mit
             Hover-Title.
          So sieht der User auf einen Blick: "Output X von Device A
          geht intern an Input Y von Device B". */}
      {isRackBlackBox && rackBands.length > 0 && data.rackInternalSnapshot && data.rackInternalSnapshot.cables.length > 0 && (
        (() => {
          const snap = data.rackInternalSnapshot
          // (deviceIndex, originPortName) → portId
          const portIdByDeviceAndName = new Map<string, string>()
          for (const p of [...data.inputs, ...data.outputs]) {
            if (p.rackOriginDeviceIndex == null || !p.rackOriginPortName) continue
            portIdByDeviceAndName.set(
              `${p.rackOriginDeviceIndex}:${p.rackOriginPortName}`,
              p.id,
            )
          }
          const allPlacements = new Map<string, { side: 'left' | 'right'; slot: number }>()
          for (const [id, pl] of inputPlacement) allPlacements.set(id, pl)
          for (const [id, pl] of outputPlacement) allPlacements.set(id, pl)
          // v7.9.18 — Port-Handle-Position exakt auf der Karten-Kante
          // (x=0 left / x=width right, y=rowCenter), damit Kabel-Linien
          // an den ReactFlow-Handles ankern.
          const cables: BlackBoxCable[] = []
          for (let ci = 0; ci < snap.cables.length; ci++) {
            const c = snap.cables[ci]
            const fromId = portIdByDeviceAndName.get(`${c.fromItemIndex}:${c.fromPortName}`)
            const toId = portIdByDeviceAndName.get(`${c.toItemIndex}:${c.toPortName}`)
            if (!fromId || !toId) continue
            const aPl = allPlacements.get(fromId)
            const bPl = allPlacements.get(toId)
            if (!aPl || !bPl) continue
            cables.push({
              key: String(ci),
              ax: aPl.side === 'left' ? 0 : width,
              ay: headerHeight + aPl.slot * PORT_ROW + PORT_ROW / 2,
              aSide: aPl.side,
              bx: bPl.side === 'left' ? 0 : width,
              by: headerHeight + bPl.slot * PORT_ROW + PORT_ROW / 2,
              bSide: bPl.side,
              color: c.color ?? '#94a3b8',
              label: `${t('eqNode.internalPrefix', 'Internal')}: ${snap.items[c.fromItemIndex]?.name ?? '?'}:${c.fromPortName} ↔ ${snap.items[c.toItemIndex]?.name ?? '?'}:${c.toPortName}`,
            })
          }
          return (
            <RackInternalCablesOverlay
              cables={cables}
              width={width}
              isLight={isLight}
            />
          )
        })()
      )}

      {/* Legacy-Fallback (alte Black-Boxes ohne Origin-Marker): zeichne
          das HE-Slot-SVG-Overlay wie früher. */}
      {!isRackBlackBox && data.rackInternalSnapshot && data.rackInternalSnapshot.cables.length > 0 && (
        (() => {
          const snap = data.rackInternalSnapshot
          const innerTop = headerHeight + 4
          const innerBottom = height - 6
          const innerH = Math.max(20, innerBottom - innerTop)
          const innerW = Math.max(40, width - 24)
          const innerLeft = 12
          const HE_HEIGHT = innerH / Math.max(1, snap.totalUnits)

          // v7.9.10 — Sammle alle Port-Namen pro Gerät (in Reihenfolge
          // ihres ersten Auftauchens in den Cables) damit jeder Port
          // eine stabile vertikale Position innerhalb des Geräte-
          // Rechtecks bekommt.
          const portSlotsByItem = new Map<number, string[]>()
          for (const c of snap.cables) {
            if (!portSlotsByItem.has(c.fromItemIndex)) portSlotsByItem.set(c.fromItemIndex, [])
            if (!portSlotsByItem.has(c.toItemIndex)) portSlotsByItem.set(c.toItemIndex, [])
            const fromList = portSlotsByItem.get(c.fromItemIndex)!
            if (!fromList.includes(c.fromPortName)) fromList.push(c.fromPortName)
            const toList = portSlotsByItem.get(c.toItemIndex)!
            if (!toList.includes(c.toPortName)) toList.push(c.toPortName)
          }

          const portSlotY = (itemIdx: number, portName: string): number => {
            const item = snap.items[itemIdx]
            if (!item) return innerTop + innerH / 2
            const itemTop = innerTop + (item.startUnit - 1) * HE_HEIGHT
            const itemH = item.rackUnits * HE_HEIGHT
            const slots = portSlotsByItem.get(itemIdx) ?? [portName]
            const idx = Math.max(0, slots.indexOf(portName))
            const count = slots.length
            // Nutze die mittleren 80 % der Geräte-Höhe, mit gleichem
            // Abstand zwischen den Slots. Bei einem einzigen Slot
            // landen wir in der Mitte.
            if (count <= 1) return itemTop + itemH / 2
            const usable = itemH * 0.8
            const startY = itemTop + itemH * 0.1
            return startY + (idx / (count - 1)) * usable
          }

          // x-Position der Port-Stub-Punkte: rechts in der Gerätekarte,
          // mit dezentem Hinausragen damit die Bezier-Kurven Luft haben.
          const stubX = innerLeft + innerW - 4

          return (
            <svg
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
              }}
            >
              <rect
                x={innerLeft - 2}
                y={innerTop - 2}
                width={innerW + 4}
                height={innerH + 4}
                fill="none"
                stroke={isLight ? 'rgba(100,116,139,0.3)' : 'rgba(148,163,184,0.25)'}
                strokeWidth={0.5}
                rx={3}
              />
              {snap.items.map((item, idx) => {
                const top = innerTop + (item.startUnit - 1) * HE_HEIGHT
                const h = item.rackUnits * HE_HEIGHT
                const labelFontSize = Math.min(8, Math.max(6, h * 0.45))
                return (
                  <g key={`rack-item-${idx}`}>
                    <rect
                      x={innerLeft}
                      y={top}
                      width={innerW}
                      height={h - 1}
                      fill={isLight ? 'rgba(100,116,139,0.10)' : 'rgba(71,85,105,0.30)'}
                      stroke={isLight ? 'rgba(100,116,139,0.30)' : 'rgba(148,163,184,0.30)'}
                      strokeWidth={0.5}
                    />
                    {/* v7.9.10 — Geräte-Name im Slot, damit der User
                        sieht zu welchem Gerät die Port-Stubs gehören. */}
                    <text
                      x={innerLeft + 3}
                      y={top + Math.min(h - 1, labelFontSize + 2)}
                      fill={isLight ? '#334155' : '#cbd5e1'}
                      fontSize={labelFontSize}
                      fontWeight={600}
                      style={{ pointerEvents: 'none' }}
                    >
                      {item.name.length > 18 ? `${item.name.slice(0, 17)}…` : item.name}
                    </text>
                  </g>
                )
              })}
              {/* Port-Stubs pro Gerät + Port-Namen-Labels */}
              {Array.from(portSlotsByItem.entries()).map(([itemIdx, ports]) =>
                ports.map((portName, slotIdx) => {
                  const y = portSlotY(itemIdx, portName)
                  return (
                    <g key={`stub-${itemIdx}-${slotIdx}`}>
                      <circle
                        cx={stubX}
                        cy={y}
                        r={1.8}
                        fill={isLight ? '#334155' : '#94a3b8'}
                      />
                      <text
                        x={stubX - 4}
                        y={y + 2}
                        fill={isLight ? '#475569' : '#94a3b8'}
                        fontSize={6}
                        textAnchor="end"
                        style={{ pointerEvents: 'none' }}
                      >
                        {portName.length > 10 ? `${portName.slice(0, 9)}…` : portName}
                      </text>
                    </g>
                  )
                }),
              )}
              {/* Cables verbinden jetzt Port-Stub → Port-Stub statt
                  Geräte-Center → Geräte-Center. Die seitliche Bezier-
                  Kurve geht nach rechts aus der Karte raus und wieder
                  rein, damit die Linien klar erkennbar bleiben. */}
              {snap.cables.map((c, ci) => {
                const y1 = portSlotY(c.fromItemIndex, c.fromPortName)
                const y2 = portSlotY(c.toItemIndex, c.toPortName)
                const x1 = stubX
                const x2 = stubX
                const bulge = innerW * 0.18 + Math.min(12, Math.abs(y2 - y1) * 0.15)
                const midX = x1 + bulge
                const color = c.color ?? (isLight ? '#0369a1' : '#38bdf8')
                return (
                  <path
                    key={`internal-cable-${ci}`}
                    d={`M ${x1} ${y1} C ${midX} ${y1} ${midX} ${y2} ${x2} ${y2}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.2}
                    strokeDasharray="3 2"
                    opacity={0.85}
                  />
                )
              })}
            </svg>
          )
        })()
      )}
    </div>
  )
}

export const EquipmentNode = memo(EquipmentNodeInner)
