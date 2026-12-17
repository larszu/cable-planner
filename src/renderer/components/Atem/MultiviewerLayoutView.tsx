import { useEffect, useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { cablePlannerApi, type AtemStateSummary, type AtemMultiviewer } from '../../lib/bridge'
import { useTranslation } from '../../lib/i18n'
import { useProjectStore } from '../../store/projectStore'
import { getEquipmentById } from '../../lib/equipmentSelectors'
import { withCanvasPortNames } from '../../lib/atemPortSources'
import { ModalShell } from '../shared/ModalShell'
import { Button } from '../shared/Button'

interface MultiviewerLayoutViewProps {
  onClose: () => void
  deviceId?: string
}

/**
 * ATEM `MultiViewerLayout` enum values (mirrored from atem-connection).
 * The layout describes which quadrant the big PRV+PGM tiles occupy; the
 * remaining tiles fill the other three quadrants in a 4x4 grid (10 small
 * tiles total) — or in a 2x2 grid for 4-window multiviewers.
 */
const LAYOUT = {
  Default: 0,
  TopLeftSmall: 1,
  TopRightSmall: 2,
  ProgramBottom: 3,
  BottomLeftSmall: 4,
  ProgramRight: 5,
  BottomRightSmall: 8,
  ProgramLeft: 10,
  ProgramTop: 12,
} as const

/**
 * For each layout, define which window indices are the two "big" tiles
 * (PRV/PGM) and the CSS grid positions they occupy in a 4x4 multiviewer.
 * Window 0 = PRV, window 1 = PGM (swapped if programPreviewSwapped). Small
 * windows follow in raster order around the big pair.
 */
interface GridSpec {
  big: { window: number; colStart: number; rowStart: number; colSpan: number; rowSpan: number }[]
  /** Ordered list of small-window grid cells: window index drives cell. */
  small: { colStart: number; rowStart: number }[]
}

/**
 * 4x4 grid (columns/rows 1-indexed). Big tiles span 2x2; small tiles fill the
 * remaining cells. `small` array is indexed by (windowIndex - 2), matching the
 * order the ATEM reports windows in for each layout.
 */
const GRID_4X4: Record<number, GridSpec> = {
  [LAYOUT.Default]: {
    // Big PRV+PGM across the top, small tiles across the bottom two rows.
    big: [
      { window: 0, colStart: 1, rowStart: 1, colSpan: 2, rowSpan: 2 },
      { window: 1, colStart: 3, rowStart: 1, colSpan: 2, rowSpan: 2 },
    ],
    small: [
      { colStart: 1, rowStart: 3 },
      { colStart: 2, rowStart: 3 },
      { colStart: 3, rowStart: 3 },
      { colStart: 4, rowStart: 3 },
      { colStart: 1, rowStart: 4 },
      { colStart: 2, rowStart: 4 },
      { colStart: 3, rowStart: 4 },
      { colStart: 4, rowStart: 4 },
    ],
  },
  [LAYOUT.ProgramTop]: {
    big: [
      { window: 0, colStart: 1, rowStart: 1, colSpan: 2, rowSpan: 2 },
      { window: 1, colStart: 3, rowStart: 1, colSpan: 2, rowSpan: 2 },
    ],
    small: [
      { colStart: 1, rowStart: 3 }, { colStart: 2, rowStart: 3 },
      { colStart: 3, rowStart: 3 }, { colStart: 4, rowStart: 3 },
      { colStart: 1, rowStart: 4 }, { colStart: 2, rowStart: 4 },
      { colStart: 3, rowStart: 4 }, { colStart: 4, rowStart: 4 },
    ],
  },
  [LAYOUT.ProgramBottom]: {
    big: [
      { window: 0, colStart: 1, rowStart: 3, colSpan: 2, rowSpan: 2 },
      { window: 1, colStart: 3, rowStart: 3, colSpan: 2, rowSpan: 2 },
    ],
    small: [
      { colStart: 1, rowStart: 1 }, { colStart: 2, rowStart: 1 },
      { colStart: 3, rowStart: 1 }, { colStart: 4, rowStart: 1 },
      { colStart: 1, rowStart: 2 }, { colStart: 2, rowStart: 2 },
      { colStart: 3, rowStart: 2 }, { colStart: 4, rowStart: 2 },
    ],
  },
  [LAYOUT.ProgramLeft]: {
    big: [
      { window: 0, colStart: 1, rowStart: 1, colSpan: 2, rowSpan: 2 },
      { window: 1, colStart: 1, rowStart: 3, colSpan: 2, rowSpan: 2 },
    ],
    small: [
      { colStart: 3, rowStart: 1 }, { colStart: 4, rowStart: 1 },
      { colStart: 3, rowStart: 2 }, { colStart: 4, rowStart: 2 },
      { colStart: 3, rowStart: 3 }, { colStart: 4, rowStart: 3 },
      { colStart: 3, rowStart: 4 }, { colStart: 4, rowStart: 4 },
    ],
  },
  [LAYOUT.ProgramRight]: {
    big: [
      { window: 0, colStart: 3, rowStart: 1, colSpan: 2, rowSpan: 2 },
      { window: 1, colStart: 3, rowStart: 3, colSpan: 2, rowSpan: 2 },
    ],
    small: [
      { colStart: 1, rowStart: 1 }, { colStart: 2, rowStart: 1 },
      { colStart: 1, rowStart: 2 }, { colStart: 2, rowStart: 2 },
      { colStart: 1, rowStart: 3 }, { colStart: 2, rowStart: 3 },
      { colStart: 1, rowStart: 4 }, { colStart: 2, rowStart: 4 },
    ],
  },
}

const getGridSpec = (layout: number): GridSpec =>
  GRID_4X4[layout] ?? GRID_4X4[LAYOUT.Default]

/**
 * Heuristic source categorization for the legend colors. Uses the ATEM's
 * `internalPortType` when available, otherwise falls back to name prefixes.
 * Port type values (from atem-connection InternalPortType enum):
 *   0 External, 1 Black, 2 ColorBars, 3 ColorGenerator, 4 MediaPlayerFill,
 *   5 MediaPlayerKey, 6 SuperSource, 128 MEOutput, 129 Auxiliary,
 *   130 Mask, 131 MultiViewer
 */
const categorize = (portType: number | undefined, name: string): 'camera' | 'gfx' | 'support' | 'aux' | 'pgm' | 'other' => {
  const n = name.toLowerCase()
  if (portType === 128) return 'pgm'
  if (portType === 129) return 'aux'
  if (/^cam|kamera/.test(n)) return 'camera'
  if (/gfx|ppt|logo|titel|title|lyrics|lower/.test(n)) return 'gfx'
  if (/stream|recorder|rec|super|clock|vt|tpg|audio/.test(n)) return 'support'
  if (/pgm|prv|preview|program/.test(n)) return 'pgm'
  return 'other'
}

const CATEGORY_STYLE: Record<
  ReturnType<typeof categorize>,
  { bg: string; border: string; text: string }
> = {
  camera: { bg: '#d8ebc8', border: '#8ca972', text: '#1f2f15' },
  gfx: { bg: '#cfdced', border: '#8ba0bb', text: '#0f1b2c' },
  support: { bg: '#f5dcc4', border: '#c79b6f', text: '#3a2514' },
  aux: { bg: '#e8c9cf', border: '#b4818d', text: '#34141a' },
  pgm: { bg: '#fde68a', border: '#b08a2b', text: '#2a1e00' },
  other: { bg: '#1f2937', border: '#475569', text: '#e2e8f0' },
}

interface TileProps {
  long: string
  short: string
  category: ReturnType<typeof categorize>
  highlight?: 'pgm' | 'prv'
  /** #1457 — Schalter, nur wenn das Fenster sie kennt. */
  flags?: { safeTitle?: FlagState; audioMeter?: FlagState }
}

interface FlagState {
  on: boolean
  onToggle: () => void
}

const FlagChip = ({ label, state }: { label: string; state: FlagState }) => (
  <button
    type="button"
    aria-pressed={state.on}
    onClick={state.onToggle}
    className={`rounded-cp-s px-1 text-cp-xs ${state.on ? 'bg-white/30 font-semibold' : 'bg-black/30 opacity-60'}`}
  >
    {label}
  </button>
)

const SourceTile = ({ long, short, category, highlight, flags }: TileProps) => {
  const t = useTranslation()
  const style = CATEGORY_STYLE[category]
  return (
    <div
      style={{
        background: style.bg,
        border: `1px solid ${style.border}`,
        color: style.text,
        boxShadow:
          highlight === 'pgm'
            ? 'inset 0 0 0 2px #ef4444'
            : highlight === 'prv'
              ? 'inset 0 0 0 2px #22c55e'
              : undefined,
      }}
      className="flex h-full w-full flex-col items-center justify-center overflow-hidden px-1 text-center"
    >
      {highlight && (
        <div className="text-cp-xs font-semibold opacity-70">
          {highlight === 'pgm' ? 'PGM' : 'PRV'}
        </div>
      )}
      <div className="truncate text-cp-xs font-medium leading-tight">{long}</div>
      {short && long !== short && (
        <div className="truncate text-cp-xs opacity-60">{short}</div>
      )}
      {(flags?.safeTitle || flags?.audioMeter) && (
        <div className="mt-0.5 flex gap-1">
          {flags.safeTitle && (
            <FlagChip label={t('atem.mvLayout.safeTitle', 'Safe')} state={flags.safeTitle} />
          )}
          {flags.audioMeter && (
            <FlagChip label={t('atem.mvLayout.audioMeter', 'Audio')} state={flags.audioMeter} />
          )}
        </div>
      )}
    </div>
  )
}

const MultiviewerPanel = ({
  mv,
  onFlag,
}: {
  mv: AtemMultiviewer
  onFlag: (mvIndex: number, windowIndex: number, flag: 'safeTitle' | 'audioMeter', enabled: boolean) => void
}) => {
  const flagsFor = (windowIndex: number) => {
    const w = mv.windows[windowIndex]
    if (!w) return undefined
    return {
      safeTitle: w.supportsSafeTitle
        ? { on: !!w.safeTitle, onToggle: () => onFlag(mv.index, windowIndex, 'safeTitle', !w.safeTitle) }
        : undefined,
      audioMeter: w.supportsAudioMeter
        ? { on: !!w.audioMeter, onToggle: () => onFlag(mv.index, windowIndex, 'audioMeter', !w.audioMeter) }
        : undefined,
    }
  }
  const spec = getGridSpec(mv.layout)
  const pgmIndex = mv.programPreviewSwapped ? 0 : 1
  const prvIndex = mv.programPreviewSwapped ? 1 : 0
  return (
    <div className="border border-cp-surface-5 bg-cp-surface-3 p-2">
      <div className="mb-1 text-center text-cp-xs font-semibold text-cp-text-secondary">
        MV {mv.index + 1}
      </div>
      <div
        className="grid gap-1"
        style={{
          gridTemplateColumns: 'repeat(4, 1fr)',
          gridTemplateRows: 'repeat(4, 1fr)',
          aspectRatio: '16 / 9',
        }}
      >
        {spec.big.map((big) => {
          const window = mv.windows[big.window]
          if (!window) return null
          const highlight = big.window === pgmIndex ? 'pgm' : big.window === prvIndex ? 'prv' : undefined
          return (
            <div
              key={`big-${big.window}`}
              style={{
                gridColumn: `${big.colStart} / span ${big.colSpan}`,
                gridRow: `${big.rowStart} / span ${big.rowSpan}`,
              }}
            >
              <SourceTile
                long={window.longName}
                short={window.shortName}
                category={categorize(window.portType, window.longName)}
                highlight={highlight}
                flags={flagsFor(big.window)}
              />
            </div>
          )
        })}
        {spec.small.map((cell, smallIndex) => {
          const windowIndex = smallIndex + 2
          const window = mv.windows[windowIndex]
          if (!window) return null
          return (
            <div
              key={`small-${windowIndex}`}
              style={{
                gridColumn: `${cell.colStart} / span 1`,
                gridRow: `${cell.rowStart} / span 1`,
              }}
            >
              <SourceTile
                long={window.longName}
                short={window.shortName}
                category={categorize(window.portType, window.longName)}
                flags={flagsFor(windowIndex)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export const MultiviewerLayoutView = ({ onClose, deviceId }: MultiviewerLayoutViewProps) => {
  // Phase 3 der UI-Pruefung: Escape, Fokus-Falle und Fokus-Rueckgabe aus dem
  // Haken. Die Ansicht wird bedingt gemontiert und kennt kein `open`.
  const t = useTranslation()
  const [state, setState] = useState<AtemStateSummary | null>(null)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = async () => {
    try {
      const status = await cablePlannerApi.atem.getStatus()
      setConnected(status.connected)
      if (!status.connected) {
        setState(null)
        return
      }
      const fresh = await cablePlannerApi.atem.getState()
      setState(fresh)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const setFlag = async (
    mvIndex: number,
    windowIndex: number,
    flag: 'safeTitle' | 'audioMeter',
    enabled: boolean,
  ) => {
    try {
      await cablePlannerApi.atem.setMvWindowFlag({ mvIndex, windowIndex, flag, enabled })
      setError(null)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Initial-Refresh + ATEM-Event-Subscription (externer Store)
    void refresh()
    // Live updates: the main process pushes ATEM state events; refresh on each.
    const unsubscribe = cablePlannerApi.atem.onEvent(() => {
      void refresh()
    })
    return () => unsubscribe()
  }, [])

  const equipment = useProjectStore((s) =>
    deviceId ? getEquipmentById(s.project.equipment, deviceId) : undefined,
  )
  const mvs = useMemo(
    () =>
      (state?.multiViewers ?? [])
        .filter((mv): mv is AtemMultiviewer => mv !== null && mv !== undefined)
        .map((mv) => ({ ...mv, windows: withCanvasPortNames(mv.windows, equipment) })),
    [state, equipment],
  )

  return (
    <ModalShell
      open
      onClose={onClose}
      title={t('atem.mvLayout.title', 'Multiviewer layout (live)')}
      subtitle={state ? <>{state.productIdentifier} · {mvs.length} MV{mvs.length === 1 ? '' : 's'}</> : undefined}
      maxWidth="6xl"
      scrollBody={false}
      bodyClassName="flex flex-col"
      headerActions={
        <Button onClick={() => void refresh()} leftIcon={RotateCcw}>
          {t('atem.mvLayout.refresh', 'Refresh')}
        </Button>
      }
    >

        <div className="flex-1 overflow-auto p-4">
          {!connected && (
            <div className="border border-amber-700 bg-amber-900/30 p-3 text-cp-xs text-amber-200">
              {t(
                'atem.mvLayout.notConnected',
                'Not connected to an ATEM. Connect in the ATEM dialog first, then open this view.',
              )}
            </div>
          )}
          {error && (
            <div className="mt-2 bg-red-900/50 p-2 text-cp-xs text-red-100">{error}</div>
          )}

          {connected && mvs.length === 0 && (
            <div className="text-cp-xs text-cp-text-muted">
              {t('atem.mvLayout.noMv', 'The connected ATEM reports no multiviewers.')}
            </div>
          )}

          {mvs.length > 0 && (
            <div
              className="grid gap-4"
              style={{
                gridTemplateColumns: `repeat(${Math.min(mvs.length, 2)}, minmax(0, 1fr))`,
              }}
            >
              {mvs.map((mv) => (
                <MultiviewerPanel key={mv.index} mv={mv} onFlag={(a, b, c, d) => void setFlag(a, b, c, d)} />
              ))}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-4 border-t border-cp-border px-4 py-2 text-cp-xs text-cp-text-secondary">
          <span className="font-semibold text-cp-text-muted">
            {t('atem.mvLayout.legend', 'Legend')}
          </span>
          <LegendSwatch label={t('atem.mvLayout.camera', 'Camera')} category="camera" />
          <LegendSwatch label={t('atem.mvLayout.gfx', 'GFX')} category="gfx" />
          <LegendSwatch label={t('atem.mvLayout.support', 'Support')} category="support" />
          <LegendSwatch label={t('atem.mvLayout.aux', 'AUX')} category="aux" />
          <LegendSwatch label={t('atem.mvLayout.pgmPrv', 'PGM/PRV')} category="pgm" />
        </footer>
    </ModalShell>
  )
}

const LegendSwatch = ({
  label,
  category,
}: {
  label: string
  category: ReturnType<typeof categorize>
}) => {
  const style = CATEGORY_STYLE[category]
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className="inline-block h-3 w-5"
        style={{ background: style.bg, border: `1px solid ${style.border}` }}
      />
      {label}
    </span>
  )
}
