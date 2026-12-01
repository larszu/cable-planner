import { memo, useState } from 'react'
import { useReactFlow, type NodeProps } from 'reactflow'
import type { LocationFrame } from '../../types/location'
import { useUiStore } from '../../store/uiStore'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { useTranslation, format } from '../../lib/i18n'
import { useRaster } from '../../lib/aktuellesRaster'
import type { Rechteck } from '../../lib/groessenZiehen'
import { RAHMEN_VORGABE } from '../../store/slices/locationSlice'
import { GroessenGriffe } from './GroessenGriffe'

type LocationFrameNodeData = LocationFrame & {
  exportThemeOverride?: 'dark' | 'light'
}

/**
 * Visual "group" frame rendered behind equipment nodes.
 *
 * This node is NOT a React Flow parent (to keep existing equipment drag logic
 * untouched). Instead, `CanvasArea` implements "soft grouping": when the frame
 * node starts dragging, it snapshots which equipment is inside, and applies
 * the same delta to them. Resulting UX: drag the frame → contents move with it.
 *
 * v7.9.86 / #201 — Lock-Schloss-Symbol neben dem Namen. Klick toggelt
 * `loc.positionLocked` (existiert seit #178). Wenn locked: Frame-Body ist
 * pointer-events:none — Clicks gehen auf darunterliegende Geräte/Canvas
 * durch, Drag/Resize sind ausgeschaltet. Nur das Name+Schloss-Plate bleibt
 * klickbar damit der User entsperren / Settings aufrufen kann.
 */
export const LocationFrameNode = memo(({ id, data, selected, xPos, yPos }: NodeProps<LocationFrameNodeData>) => {
  const t = useTranslation()
  const color = data.color || '#38bdf8'
  const canvasTheme = useUiStore((s) => s.canvasTheme)
  const isLight = (data.exportThemeOverride ?? canvasTheme) === 'light'
  const updateLocation = useProjectStore((s) => s.updateLocation)
  const setSelection = useProjectStore((s) => s.setSelection)
  const locked = data.positionLocked === true
  const snapToGrid = useUiStore((s) => s.snapToGrid)
  const { GRID_SIZE } = useRaster()
  const { setNodes } = useReactFlow()
  // #1423 — Zwischenstand waehrend des Ziehens, lokal; der Store bekommt
  // beim Loslassen EINEN Wert (ein Undo-Schritt).
  const [vorschau, setVorschau] = useState<Rechteck | null>(null)
  const rechteck: Rechteck = { x: xPos, y: yPos, breite: data.width, hoehe: data.height }
  const festlegen = (r: Rechteck) => {
    // Die Lage nur, wenn sie sich bewegt hat (linker oder oberer Griff):
    // Store und ReactFlow koennen nach einem Klick um Bruchteile auseinander
    // liegen, und ein Eckzug unten rechts soll daran nichts aendern.
    const bewegt = r.x !== xPos || r.y !== yPos
    updateLocation(id, { width: r.breite, height: r.hoehe, ...(bewegt ? { x: r.x, y: r.y } : {}) })
    // Die Lage bestehender Knoten gehoert ReactFlow (der Store→RF-Abgleich in
    // `CanvasArea` uebernimmt sie bewusst nicht) — sie muss auch dort ankommen.
    if (bewegt) setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, position: { x: r.x, y: r.y } } : n)))
  }
  return (
    <div
      style={{
        ...(vorschau
          ? {
              position: 'absolute',
              left: vorschau.x - xPos,
              top: vorschau.y - yPos,
              width: vorschau.breite,
              height: vorschau.hoehe,
            }
          : { position: 'relative', width: '100%', height: '100%' }),
        minWidth: 40,
        minHeight: 40,
        border: `2px ${selected ? 'solid' : locked ? 'dotted' : 'dashed'} ${color}`,
        background: locked ? `${color}06` : `${color}12`,
        boxSizing: 'border-box',
        // v7.9.86 / #201 — pointer-events:none auf dem ganzen Body wenn
        // locked. Lock-Plate (siehe unten) hat eigenes pointer-events:all
        // damit es weiter klickbar bleibt.
        pointerEvents: locked ? 'none' : 'auto',
      }}
    >
      {!locked && (
        <GroessenGriffe
          rechteck={rechteck}
          sichtbar={!!selected}
          farbe={color}
          raster={snapToGrid ? GRID_SIZE : 0}
          grenzen={() => ({ minBreite: 40, minHoehe: 40 })}
          onVorschau={setVorschau}
          onFestlegen={festlegen}
          onZuruecksetzen={() =>
            festlegen({ x: xPos, y: yPos, breite: RAHMEN_VORGABE.width, hoehe: RAHMEN_VORGABE.height })
          }
        />
      )}
      {/* Name + Lock-Plate. Immer pointer-events:all damit es auch im
          locked-State klickbar bleibt. */}
      <div
        style={{
          position: 'absolute',
          top: -22,
          left: 12,
          padding: '0 12px',
          background: isLight ? 'var(--cp-surface-3)' : 'var(--cp-bg)',
          borderRadius: 'var(--cp-r-s)',
          color,
          fontSize: 24,
          fontStyle: 'italic',
          fontWeight: 600,
          letterSpacing: 0.6,
          userSelect: 'none',
          pointerEvents: 'all',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          cursor: 'pointer',
          opacity: locked ? 0.7 : 1,
        }}
        onClick={(e) => {
          // Click auf Name = Location selecten damit Properties aufgehen.
          e.stopPropagation()
          setSelection(undefined, undefined, id)
        }}
        title={locked
          ? format(t('locationFrame.lockedTitle', '{name} (locked — click the lock to unlock)'), { name: data.name })
          : data.name}
      >
        <button
          type="button"
          onClick={(e) => {
            // Lock-Toggle. stopPropagation damit der parent-onClick (select)
            // nicht zusätzlich feuert.
            e.stopPropagation()
            updateLocation(id, { positionLocked: !locked })
          }}
          title={locked ? t('locationFrame.unlock', 'Unlock location') : t('locationFrame.lock', 'Lock location (no moving/resizing, but settings still reachable)')}
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            margin: 0,
            cursor: 'pointer',
            color,
            display: 'inline-flex',
            alignItems: 'center',
            lineHeight: 1,
            fontSize: 24,
          }}
        >
          {locked ? (
            <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="7" width="10" height="7" rx="1" fill="currentColor" fillOpacity="0.25" />
              <path d="M5 7V4.5a3 3 0 0 1 6 0V7" />
            </svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.6">
              <rect x="3" y="7" width="10" height="7" rx="1" />
              <path d="M5 7V4.5a3 3 0 0 1 6 0V6" />
            </svg>
          )}
        </button>
        <span>{data.name}</span>
      </div>
    </div>
  )
})
LocationFrameNode.displayName = 'LocationFrameNode'
