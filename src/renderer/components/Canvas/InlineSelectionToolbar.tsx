// #118 — Schwebende Inline-Selektions-Toolbar.
//
// Erscheint direkt neben der aktuellen Canvas-Auswahl (draw.io-Style) und
// bietet kontextabhängige Schnellaktionen, ohne dass der User in die feste
// obere CanvasToolbar greifen muss. Die globale CanvasToolbar bleibt für
// globale Toggles (Snap, Routing, Layer …) zuständig.
//
// Aktionen je nach Auswahl:
//   - 1 Gerät      → Duplizieren · Rahmen um Auswahl · Datenblatt · Löschen
//   - 2+ Geräte    → Ausrichten (6×) + Verteilen (ab 3) · Rahmen · Datenblatt · Löschen
//   - 1 Location   → Löschen
// Kabel haben bereits ihr eigenes Rechtsklick-Menü (CableContextMenu).
//
// Per-Setting abschaltbar (uiStore.inlineToolbarEnabled). Im gesperrten /
// Viewer-Plan wird sie nicht angezeigt (keine Edit-Aktionen).

import { useNodes, useViewport, useReactFlow } from 'reactflow'
import {
  AlignHorizontalJustifyStart,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  Copy,
  FileText,
  SquareDashed,
  Trash2,
  Activity,
  Minimize2,
  Maximize2,
  RotateCcw,
} from 'lucide-react'
import { hasDesktopBridge } from '../../lib/bridge'
import { vergleichsStreams } from '../../lib/scopes'
import { useScopeStore } from '../../store/scopeStore'
import { Icon } from '../shared/Icon'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { useTranslation } from '../../lib/i18n'
import { computeEquipmentLayout } from '../../lib/equipmentLayout'
import { useRaster } from '../../lib/aktuellesRaster'
import { computeAlignedPositions, type AlignMode, type AlignItem } from '../../lib/alignEquipment'
import { SKALA_STUFE, SKALA_VORGABE, skalaGrenzen } from '../../lib/raster'
import { triggerCanvasDuplicate } from '../../lib/canvasViewport'

export const InlineSelectionToolbar = () => {
  // Geraete-Geometrie folgt der eingestellten Rastergroesse; mit Abonnement,
  // damit ein Wechsel im Menue die Flaeche neu zeichnet.
  const raster = useRaster()
  const t = useTranslation()
  const enabled = useUiStore((s) => s.inlineToolbarEnabled)
  const openDatasheet = useUiStore((s) => s.openDatasheet)
  const snapToGrid = useUiStore((s) => s.snapToGrid)
  const gridSize = useUiStore((s) => s.gridSize)
  const nodes = useNodes()
  // Re-render bei Pan/Zoom, damit die Toolbar an der Auswahl kleben bleibt.
  useViewport()
  const { flowToScreenPosition, setNodes } = useReactFlow()

  const equipment = useProjectStore((s) => s.project.equipment)
  const intercom = useProjectStore((s) => s.project.intercom)
  const updateEquipment = useProjectStore((s) => s.updateEquipment)
  const deleteSelected = useProjectStore((s) => s.deleteSelected)
  const addLocationAroundEquipment = useProjectStore((s) => s.addLocationAroundEquipment)
  const projectMode = useProjectStore((s) => s.project.mode ?? 'editing')
  const oeffneScopes = useScopeStore((s) => s.oeffne)
  // #1420 — ueber der Innenansicht/Steuerung am Geraet gehoert keine
  // Schnellaktion fuer die Auswahl im Plan darunter.
  const innenansichtOffen = useUiStore((s) => s.innenansichtId !== null)

  // Im gesperrten/Viewer-Plan keine Edit-Schnellaktionen, und nur wenn aktiviert.
  if (!enabled || projectMode !== 'editing' || innenansichtOffen) return null

  const selected = nodes.filter((n) => n.selected)
  if (selected.length === 0) return null

  const eqNodes = selected.filter((n) => n.type === 'equipment')
  const locNodes = selected.filter((n) => n.type === 'location')

  // Bounding-Box der Auswahl in Flow-Koordinaten (gemessene Node-Maße).
  const measured = selected.filter((n) => n.width != null && n.height != null)
  if (measured.length === 0) return null
  const minX = Math.min(...measured.map((n) => n.position.x))
  const minY = Math.min(...measured.map((n) => n.position.y))
  const maxX = Math.max(...measured.map((n) => n.position.x + (n.width ?? 0)))
  const maxY = Math.max(...measured.map((n) => n.position.y + (n.height ?? 0)))

  const topCenter = flowToScreenPosition({ x: (minX + maxX) / 2, y: minY })
  const bottomCenter = flowToScreenPosition({ x: (minX + maxX) / 2, y: maxY })
  // Standard oberhalb der Auswahl; wenn dort die obere Toolbar im Weg wäre,
  // unterhalb platzieren.
  const GAP = 46
  const placeAbove = topCenter.y - GAP > 72
  const screenX = topCenter.x
  const screenY = placeAbove ? topCenter.y - GAP : bottomCenter.y + 8

  const ids = eqNodes.map((n) => n.id)
  const snap = (v: number) =>
    snapToGrid && gridSize > 0 ? Math.round(v / gridSize) * gridSize : Math.round(v)

  const doAlign = (mode: AlignMode) => {
    const items: AlignItem[] = equipment
      .filter((e) => ids.includes(e.id))
      .map((item) => {
        const { width, height } = computeEquipmentLayout(item, intercom, raster)
        return { id: item.id, x: item.x, y: item.y, w: width, h: height }
      })
    const moves = computeAlignedPositions(items, mode, { snap, singleSelectionBounds: null })
    if (moves.size === 0) return
    for (const [id, pos] of moves) updateEquipment(id, pos)
    setNodes((rf) => rf.map((n) => (moves.has(n.id) ? { ...n, position: moves.get(n.id)! } : n)))
  }

  /**
   * Geraete-Groesse der ganzen Auswahl (2026-10-27).
   *
   * Derselbe Faktor, den der Griff an der Kachel zieht — hier als Knopf, weil
   * das Ziehen immer nur an EINEM Geraet beginnt und der Weg ueber die
   * Mehrfachauswahl sonst Mausarbeit waere. `richtung` ist die Anzahl Stufen;
   * 4 Stufen sind 20 %, ein Schritt, den man sieht.
   */
  const stelleGroesse = (richtung: number) => {
    for (const eqId of ids) {
      const eq = equipment.find((e) => e.id === eqId)
      if (!eq) continue
      const neu = skalaGrenzen(skalaGrenzen(eq.sizeScale) + richtung * SKALA_STUFE * 4)
      if (neu !== skalaGrenzen(eq.sizeScale)) updateEquipment(eqId, { sizeScale: neu })
    }
  }
  const groesseAbweichend = ids.some((eqId) => {
    const eq = equipment.find((e) => e.id === eqId)
    return skalaGrenzen(eq?.sizeScale) !== SKALA_VORGABE || eq?.boxWidth != null || eq?.boxHeight != null
  })

  const multiEq = eqNodes.length >= 2 && locNodes.length === 0
  // larszu/lz-scopes#15 — Scopes vergleichen: je ausgewaehltem Geraet der
  // erste messbare Strom, ab zwei Quellen.
  const vergleich = hasDesktopBridge ? vergleichsStreams(ids, equipment) : []
  const hasEquipment = eqNodes.length >= 1

  const btn =
    'flex h-7 w-7 items-center justify-center rounded-cp-full text-cp-text-secondary hover:bg-cp-surface-2 hover:text-cp-text'

  const alignButtons: Array<{ mode: AlignMode; icon: typeof Copy; label: string }> = [
    { mode: 'left', icon: AlignHorizontalJustifyStart, label: t('inlineToolbar.alignLeft', 'Align left') },
    { mode: 'center-h', icon: AlignHorizontalJustifyCenter, label: t('inlineToolbar.alignCenterH', 'Align horizontal centers') },
    { mode: 'right', icon: AlignHorizontalJustifyEnd, label: t('inlineToolbar.alignRight', 'Align right') },
    { mode: 'top', icon: AlignVerticalJustifyStart, label: t('inlineToolbar.alignTop', 'Align top') },
    { mode: 'center-v', icon: AlignVerticalJustifyCenter, label: t('inlineToolbar.alignCenterV', 'Align vertical centers') },
    { mode: 'bottom', icon: AlignVerticalJustifyEnd, label: t('inlineToolbar.alignBottom', 'Align bottom') },
  ]

  return (
    <div
      className="nodrag nopan fixed z-40 flex items-center gap-0.5 rounded-cp-full border border-cp-border bg-cp-surface-raised p-1 shadow-cp-2"
      style={{ left: screenX, top: Math.max(8, screenY), transform: 'translateX(-50%)' }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      role="toolbar"
      aria-label={t('inlineToolbar.label', 'Selection tools')}
    >
      {multiEq &&
        alignButtons.map(({ mode, icon, label }) => (
          <button key={mode} type="button" className={btn} title={label} aria-label={label} onClick={() => doAlign(mode)}>
            <Icon icon={icon} size="xs" />
          </button>
        ))}
      {multiEq && eqNodes.length >= 3 && (
        <>
          <button
            type="button"
            className={btn}
            title={t('inlineToolbar.distributeH', 'Distribute horizontally')}
            aria-label={t('inlineToolbar.distributeH', 'Distribute horizontally')}
            onClick={() => doAlign('distribute-h')}
          >
            <Icon icon={AlignHorizontalDistributeCenter} size="xs" />
          </button>
          <button
            type="button"
            className={btn}
            title={t('inlineToolbar.distributeV', 'Distribute vertically')}
            aria-label={t('inlineToolbar.distributeV', 'Distribute vertically')}
            onClick={() => doAlign('distribute-v')}
          >
            <Icon icon={AlignVerticalDistributeCenter} size="xs" />
          </button>
        </>
      )}
      {multiEq && <span className="mx-0.5 h-5 w-px bg-cp-border-muted" />}
      {hasEquipment && (
        <>
          <button
            type="button"
            className={btn}
            title={t('inlineToolbar.duplicate', 'Duplicate')}
            aria-label={t('inlineToolbar.duplicate', 'Duplicate')}
            onClick={() => triggerCanvasDuplicate()}
          >
            <Icon icon={Copy} size="xs" />
          </button>
          <button
            type="button"
            className={btn}
            title={t('inlineToolbar.frame', 'Frame around selection')}
            aria-label={t('inlineToolbar.frame', 'Frame around selection')}
            onClick={() => addLocationAroundEquipment(ids)}
          >
            <Icon icon={SquareDashed} size="xs" />
          </button>
          {vergleich.length >= 2 && (
            <button
              type="button"
              className={btn}
              title={t('inlineToolbar.compareScopes', 'Compare scopes (one parade per source)')}
              aria-label={t('inlineToolbar.compareScopes', 'Compare scopes (one parade per source)')}
              onClick={() => oeffneScopes(vergleich)}
            >
              <Icon icon={Activity} size="xs" />
            </button>
          )}
          {/* Geraete-Groesse: kleiner, zuruecksetzen (nur wenn es etwas
              zurueckzusetzen gibt), groesser. */}
          <button
            type="button"
            className={btn}
            title={t('inlineToolbar.smaller', 'Smaller devices')}
            aria-label={t('inlineToolbar.smaller', 'Smaller devices')}
            onClick={() => stelleGroesse(-1)}
          >
            <Icon icon={Minimize2} size="xs" />
          </button>
          {groesseAbweichend && (
            <button
              type="button"
              className={btn}
              title={t('inlineToolbar.resetSize', 'Reset device size to 100 %')}
              aria-label={t('inlineToolbar.resetSize', 'Reset device size to 100 %')}
              onClick={() => {
                for (const eqId of ids) updateEquipment(eqId, { sizeScale: SKALA_VORGABE, boxWidth: undefined, boxHeight: undefined })
              }}
            >
              <Icon icon={RotateCcw} size="xs" />
            </button>
          )}
          <button
            type="button"
            className={btn}
            title={t('inlineToolbar.bigger', 'Bigger devices')}
            aria-label={t('inlineToolbar.bigger', 'Bigger devices')}
            onClick={() => stelleGroesse(1)}
          >
            <Icon icon={Maximize2} size="xs" />
          </button>
          {/* #919 — Datenblatt fuer die ganze Auswahl, eine Seite je Geraet. */}
          <button
            type="button"
            className={btn}
            title={t('inlineToolbar.datasheet', 'Device datasheet (A4 PDF / print)')}
            aria-label={t('inlineToolbar.datasheet', 'Device datasheet (A4 PDF / print)')}
            onClick={() => openDatasheet(ids)}
          >
            <Icon icon={FileText} size="xs" />
          </button>
        </>
      )}
      <button
        type="button"
        className={`${btn} hover:bg-red-900/40 hover:text-red-300`}
        title={t('inlineToolbar.delete', 'Delete')}
        aria-label={t('inlineToolbar.delete', 'Delete')}
        onClick={() => deleteSelected()}
      >
        <Icon icon={Trash2} size="xs" />
      </button>
    </div>
  )
}
