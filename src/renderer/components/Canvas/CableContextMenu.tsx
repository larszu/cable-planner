import { teilbar } from '../../lib/trennstelle'
import { infoDialog } from '../../lib/infoDialog'
// v7.8.7 / Issues #106 + #117 — Right-click context menu for cables.
//
// Opened by `onEdgeContextMenu` in CanvasArea. State lives in uiStore so
// the menu position survives store mutations (it's a single global menu,
// not per-edge component state).
//
// Inspired by EasySchematic's EdgeContextMenu pattern but adapted to the
// cable-planner data model: actions write to projectStore via the
// existing `updateCable` / `deleteCable` mutations so undo/redo and
// autosave just work.
//
// Action set:
//   • Label umbenennen — inline prompt
//   • Wegpunkt hier hinzufügen — at the right-click point
//   • Nächsten Wegpunkt entfernen — removes the closest existing waypoint
//   • Alle Wegpunkte löschen — resets the cable to auto-routing (#117)
//   • Routing umschalten — orthogonal / straight / curved submenu
//   • Kabelbrücken — auto / immer / nie (#106 per-cable override)
//   • Farbe — color picker
//   • Pfeil-Markierungen — umschalten Anfang / Ende
//   • Bidirektional umschalten
//   • Kabel löschen

import { gezeichneterWegVon, wegpunktEinfuegen } from '../../lib/wegpunktEinfuegen'
import { useEffect, useRef, useState } from 'react'
import { Pencil, Pin, X, Plus, Minus, RotateCcw, Navigation, CornerDownRight, Check, Milestone, ChevronDown, ChevronRight, Activity, MessageSquare, Cable as CableIcon } from 'lucide-react'
import { hasDesktopBridge } from '../../lib/bridge'
import { messpunkt } from '../../lib/scopes'
import { useScopeStore } from '../../store/scopeStore'
import { Icon } from '../shared/Icon'
import { useUiStore } from '../../store/uiStore'
import { projectHistory } from '../../store/projectHistory'
import { useProjectStore as hauptStore } from '../../store/projectStore'
import { useCanvasProjectStore as useProjectStore, useCanvasProjectStoreInstance } from '../../store/projectStoreContext'
import { routeCable } from '../../lib/canvasViewport'
import { confirmDialog } from '../../lib/confirmDialog'
import { promptDialog } from '../../lib/promptDialog'
import { addAnnotationAt } from '../../lib/annotationAuthor'
// v7.9.115: infoDialog wird nicht mehr genutzt seit der A*-Fail nicht
// mehr modal blockt — Fallback auf Standard-Routing ist still.
import type { Cable, CableRouting } from '../../types/cable'
import { format, useTranslation } from '../../lib/i18n'

/** Distance from a point to the nearest existing waypoint. Returns the
 *  index of that waypoint along with the distance. */
const nearestWaypoint = (
  cable: Cable,
  px: number,
  py: number,
): { index: number; distance: number } | null => {
  const wps = cable.waypoints ?? []
  if (wps.length === 0) return null
  let best = { index: 0, distance: Infinity }
  for (let i = 0; i < wps.length; i++) {
    const dx = wps[i].x - px
    const dy = wps[i].y - py
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d < best.distance) best = { index: i, distance: d }
  }
  return best
}

const MENU_WIDTH = 240

export const CableContextMenu = () => {
  const t = useTranslation()
  const menu = useUiStore((s) => s.cableContextMenu)
  const close = useUiStore((s) => s.closeCableContextMenu)
  // v7.9.81 — Theme-Awareness: Menu folgt dem canvasTheme.
  //
  // SEIT 2026-09-10 OHNE EIGENEN ZWEIG (Phase 2 der UI-Pruefung). Vorher
  // waehlte diese Datei an vier Stellen selbst einen Schiefer-Ton je Theme;
  // jetzt tragen die semantischen Utilities (`bg-cp-surface-*`,
  // `text-cp-*`, `border-cp-border`) den Wechsel, und sie tragen ihn auf
  // der Marken-Palette statt auf Tailwind-Schiefer. Ein Menue, das seine
  // eigene Farbtabelle fuehrt, faellt beim naechsten Palettenwechsel als
  // Erstes auf.
  const globalCableBumps = useUiStore((s) => s.cableBumps)
  const updateCable = useProjectStore((s) => s.updateCable)
  const imHauptplan = useCanvasProjectStoreInstance() === hauptStore
  const teilen = useProjectStore((s) => s.kabelTeilen)
  const deleteCable = useProjectStore((s) => s.deleteCable)
  const clearCableCheck = useProjectStore((s) => s.clearCableCheck)
  const cable = useProjectStore((s) =>
    menu.open ? s.project.cables.find((c) => c.id === menu.cableId) : undefined,
  )
  const cableIsChecked = useProjectStore(
    (s) => (cable ? !!s.project.checkState?.cables[cable.id] : false),
  )
  const toggleKabelAuswahl = useProjectStore((s) => s.toggleKabelAuswahl)
  const imBuendel = useProjectStore((s) => (cable ? (s.kabelAuswahl?.includes(cable.id) ?? false) : false))
  const [submenu, setSubmenu] = useState<'routing' | null>(null)
  // larszu/lz-scopes#15 — Messpunkt: das Scope am Steckfeld.
  const equipment = useProjectStore((s) => s.project.equipment)
  const oeffneScopes = useScopeStore((s) => s.oeffne)
  const containerRef = useRef<HTMLDivElement | null>(null)

  // Close on outside click, Escape, or any window resize (the latter
  // because absolute positioning relative to viewport would otherwise
  // strand the menu at the old coordinates).
  useEffect(() => {
    if (!menu.open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Submenu beim Schließen zurücksetzen (neben Outside-Click/Escape-Listener)
      setSubmenu(null)
      return
    }
    const onDocDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        close()
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const onResize = () => close()
    // setTimeout so the SAME right-click that opened the menu doesn't
    // immediately close it via the outside-click listener.
    const timer = window.setTimeout(() => {
      document.addEventListener('mousedown', onDocDown)
      document.addEventListener('keydown', onKey)
      window.addEventListener('resize', onResize)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', onDocDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [menu.open, close])

  if (!menu.open || !cable) return null

  // Clamp to viewport so the menu never opens partially off-screen.
  // #447 — auf niedrigen/Portrait-Viewports darf `top` nie negativ werden
  // (sonst öffnet das Menü oberhalb der Kante); ≥8 erzwingen. Die Höhe wird
  // unten via maxHeight gedeckelt, damit das Menü statt überzulaufen scrollt.
  const left = Math.max(8, Math.min(menu.screenX, window.innerWidth - MENU_WIDTH - 8))
  const top = Math.max(8, Math.min(menu.screenY, window.innerHeight - 380))

  const doUpdate = (patch: Partial<Cable>) => {
    updateCable(cable.id, patch)
    close()
  }

  const renameLabel = async () => {
    const next = await promptDialog(t('canvas.cableMenu.renameTitle', 'Cable label'), cable.name)
    if (next != null && next.trim() !== cable.name) {
      doUpdate({ name: next.trim() })
    } else {
      close()
    }
  }

  const trennen = async () => {
    const weg = gezeichneterWegVon(cable.id)
    close()
    const name = await promptDialog(t('canvas.cableMenu.junctionName', 'Name of the new patch point'),
      t('canvas.cableMenu.junction', 'Patch point'))
    if (!name?.trim()) return
    const laenge = cable.length ?? 0
    let meter: number | undefined
    if (laenge > 0) {
      const antwort = await promptDialog(format(t('canvas.cableMenu.firstLength', 'Length from the source in metres (total {n} m)'), { n: laenge }))
      if (antwort === null) return
      meter = Number(antwort.trim().replace(',', '.'))
      if (!Number.isFinite(meter) || meter <= 0 || meter >= laenge) {
        await infoDialog(t('canvas.cableMenu.badLength', 'Enter a length greater than zero and less than the total length.'))
        return
      }
    }
    projectHistory.transact(() => teilen(cable, { x: menu.flowX, y: menu.flowY }, weg, name, meter))
  }

  const annotate = async () => {
    close()
    await addAnnotationAt({ type: 'cable', cableId: cable.id })
  }

  const addWaypointHere = () => {
    // #1204 — eingereiht nach der Lage auf dem GEZEICHNETEN Weg, damit auch
    // die gerade Strecke an der Buchse und hinter dem letzten Knick zaehlt.
    const next = wegpunktEinfuegen(cable.waypoints ?? [], gezeichneterWegVon(cable.id), { x: menu.flowX, y: menu.flowY })
    doUpdate({ waypoints: next })
  }

  const removeNearestWaypoint = () => {
    const nearest = nearestWaypoint(cable, menu.flowX, menu.flowY)
    if (!nearest) return close()
    const wps = (cable.waypoints ?? []).slice()
    wps.splice(nearest.index, 1)
    doUpdate({ waypoints: wps.length > 0 ? wps : undefined })
  }

  const clearWaypoints = () => doUpdate({ waypoints: undefined })

  /** v7.8.8 — Run A*-based pathfinding for this single cable. The
   *  router writes its result into cable.waypoints, so the cable
   *  immediately re-renders with the new path.
   *  v7.9.115 / Issue #223 — routeCable returns true auch wenn A*
   *  selbst keinen Pfad gefunden hat; in dem Fall werden die waypoints
   *  geleert und ReactFlow's Standard-Routing greift. Kein Error-Modal
   *  mehr, kein blockierter User-Workflow im dichten Rack. */
  const rerouteWithAStar = () => {
    routeCable(cable.id)
    close()
  }

  const setRouting = (r: CableRouting) => doUpdate({ routing: r })

  // v7.9.5 — Kabelbrücken pro Kabel: nur 'on' oder 'off'. undefined =
  // follow global (= kein Override). Toggle wechselt zwischen on/off
  // basierend auf dem aktuellen Effektiv-Zustand.
  const toggleBumpForThisCable = () => {
    const effective =
      cable.bumpStyle === 'on'
        ? true
        : cable.bumpStyle === 'off'
          ? false
          : globalCableBumps
    doUpdate({ bumpStyle: effective ? 'off' : 'on' })
  }

  const toggleArrowEnd = () =>
    doUpdate({ arrowEnd: cable.arrowEnd === false ? true : false })
  const toggleArrowStart = () => doUpdate({ arrowStart: !cable.arrowStart })
  const toggleBidirectional = () => doUpdate({ bidirectional: !cable.bidirectional })

  // #221 — Bestehende Verbindung in eine Off-Page-/Pfeil-Verbindung
  // umwandeln. Der User vergibt einen Netznamen (Default = Kabelname);
  // alle Off-Page-Kabel mit gleichem Namen bilden ein Netz. Danach wird
  // statt der Linie an jedem Ende ein Connector-Symbol gezeichnet.
  const makeOffPage = async () => {
    const next = await promptDialog(
      t('canvas.cableMenu.offPageNamePrompt', 'Net / signal name for the off-page connection:'),
      cable.netName ?? cable.name,
    )
    if (next == null) return close()
    const netName = next.trim()
    doUpdate({ offPage: true, netName: netName || undefined })
  }

  const removeCable = async () => {
    if (
      await confirmDialog(
        format(t('canvas.cableMenu.confirmDelete', 'Delete cable "{name}"?'), { name: cable.name }),
        {
          okLabel: t('common.delete', 'Delete'),
          destructive: true,
        },
      )
    ) {
      deleteCable(cable.id)
    }
    close()
  }

  const waypointCount = cable.waypoints?.length ?? 0
  const mp = messpunkt(cable, equipment)
  const messHinweis = mp.ok
    ? t('canvas.cableMenu.measureTitle', 'Scopes of the stream sent by the device at the start of this cable.')
    : mp.signal
      ? format(
          t('canvas.cableMenu.measureNeedsEncoder', '{signal}: to measure this line, a capture device or encoder is needed, with a stream this app can open (RTSP, RTMP, SRT, HLS, MJPEG) under Properties → Streams.'),
          { signal: mp.signal },
        )
      : t('canvas.cableMenu.measureNoStream', 'The source device has no stream this app can open (RTSP, RTMP, SRT, HLS, MJPEG). Add one under Properties → Streams.')
  const bumpStyle = cable.bumpStyle
  const effectiveBumps =
    bumpStyle === 'on' ? true : bumpStyle === 'off' ? false : globalCableBumps
  const routing = cable.routing ?? 'orthogonal'

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        left,
        top,
        width: MENU_WIDTH,
        maxHeight: 'calc(100vh - 16px)',
        overflowY: 'auto',
        zIndex: 9999,
      }}
      className={` border backdrop-blur-sm ${
        'border-cp-border bg-cp-surface-1/98 text-cp-text'
      }`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="border-b border-cp-border px-3 py-1.5 text-cp-xs text-cp-text-muted"
      >
        {t('canvas.cableMenu.headerLabel', 'Cable:')}{' '}
        <span className="font-semibold text-cp-text">{cable.name}</span>
      </div>
      <Item onClick={renameLabel} icon={<Icon icon={Pencil} size="xs" />}>
        {t('canvas.cableMenu.rename', 'Change label…')}
      </Item>
      <Item onClick={annotate} icon={<Icon icon={MessageSquare} size="xs" />}>
        {t('annotations.addFromMenu', 'Add annotation…')}
      </Item>
      {/* Issue #238 — Handy-Vorschlag-Kabel in Plan uebernehmen.
          Nur sichtbar bei Kabeln die aus dem Mobile-Viewer kamen
          (addedFromMobile=true). Klick raeumt den Flag, lila Border
          + 📱-Praefix verschwinden auf dem Canvas. */}
      {cable.addedFromMobile && (
        <Item
          onClick={() => doUpdate({ addedFromMobile: undefined })}
          icon={<Icon icon={Pin} size="xs" />}
        >
          {t('canvas.cableMenu.acceptMobile', 'Accept into plan (mobile suggestion)')}
        </Item>
      )}
      {/* Mobile-Haken am Kabel entfernen — User-Request: "im normalen
          canvas auch wieder loeschen koennen". Nur sichtbar wenn das
          Kabel im Mobile-Viewer als gesteckt markiert wurde. */}
      {cableIsChecked && (
        <Item
          onClick={() => {
            clearCableCheck(cable.id)
            close()
          }}
          icon={<Icon icon={X} size="xs" />}
        >
          {t('canvas.cableMenu.removeMobileCheck', 'Remove mobile check')}
        </Item>
      )}
      {/* Ohne ffmpeg (Browser) kein Eintrag; mit, aber ohne Strom grau
          und mit dem Grund daran. */}
      {hasDesktopBridge && (
        <Item
          onClick={() => {
            if (mp.ok) oeffneScopes([mp.stream.id])
            close()
          }}
          icon={<Icon icon={Activity} size="xs" />}
          disabled={!mp.ok}
          title={messHinweis}
        >
          {t('canvas.cableMenu.measure', 'Measure signal')}
        </Item>
      )}
      {/* Ein deaktivierter Knopf zeigt seinen Tooltip nicht zuverlaessig —
          der Grund steht deshalb sichtbar darunter. */}
      {hasDesktopBridge && !mp.ok && (
        <div className="px-3 pb-1.5 pl-9 text-cp-xs text-cp-text-faint">{messHinweis}</div>
      )}
      <Separator />
      {imHauptplan && !cableIsChecked && teilbar(cable) && <Item onClick={trennen} icon={<Icon icon={Milestone} size="xs" />}>
        {t('canvas.cableMenu.split', 'Split cable here…')}
      </Item>}
      <Item onClick={addWaypointHere} icon={<Icon icon={Plus} size="xs" />}>
        {t('canvas.cableMenu.addWaypoint', 'Add waypoint here')}
      </Item>
      <Item
        onClick={removeNearestWaypoint}
        icon={<Icon icon={Minus} size="xs" />}
        disabled={waypointCount === 0}
      >
        {t('canvas.cableMenu.removeNearestWaypoint', 'Remove nearest waypoint')}
      </Item>
      <Item
        onClick={clearWaypoints}
        icon={<Icon icon={RotateCcw} size="xs" />}
        disabled={waypointCount === 0}
      >
        {format(t('canvas.cableMenu.clearWaypoints', 'Clear all waypoints ({n})'), { n: waypointCount })}
      </Item>
      <Item onClick={rerouteWithAStar} icon={<Icon icon={Navigation} size="xs" />}>
        {t('canvas.cableMenu.reroute', 'Auto-reroute')}
      </Item>
      {/* #1308 — dasselbe wie Umschalt-Klick, fuer Hand und Finger ohne Umschalttaste. */}
      <Item
        onClick={() => {
          toggleKabelAuswahl(cable.id)
          close()
        }}
        icon={<Icon icon={CableIcon} size="xs" />}
      >
        {imBuendel
          ? t('canvas.cableMenu.bundleRemove', 'Remove from bundle selection')
          : t('canvas.cableMenu.bundleAdd', 'Select for bundling (Shift+click)')}
      </Item>
      <Separator />
      {/* Routing submenu */}
      <Item
        onClick={() => setSubmenu(submenu === 'routing' ? null : 'routing')}
        icon={<Icon icon={CornerDownRight} size="xs" />}
      >
        {t('canvas.cableMenu.routing', 'Routing:')}{' '}
        <strong className="ml-1">{routingLabel(routing, t)}</strong>
        <Icon
          icon={submenu === 'routing' ? ChevronDown : ChevronRight}
          size="xs"
          className="ml-auto text-slate-500"
        />
      </Item>
      {submenu === 'routing' && (
        <div className="border-l-2 border-sky-700 bg-cp-surface-3/50">
          {(['orthogonal', 'straight', 'curved'] as const).map((r) => (
            <Item
              key={r}
              onClick={() => setRouting(r)}
              icon={r === routing ? <Icon icon={Check} size="xs" /> : null}
            >
              {routingLabel(r, t)}
            </Item>
          ))}
        </div>
      )}
      {/* v7.9.5 — Kabelbrücken-Toggle pro Kabel — kein Submenu mehr.
          Aktueller Effektiv-Zustand (entweder per-cable override oder
          global) bestimmt was der Toggle-Klick macht. */}
      <Item onClick={toggleBumpForThisCable} icon={effectiveBumps ? <Icon icon={Check} size="xs" /> : null}>
        {t('canvas.cableMenu.bumps', 'Cable jumps for this cable')}
        {bumpStyle == null && (
          <span className="ml-auto text-cp-xs text-slate-400">
            {t('canvas.cableMenu.global', 'global')}
          </span>
        )}
      </Item>
      {bumpStyle != null && (
        <Item
          onClick={() => doUpdate({ bumpStyle: undefined })}
          icon=" "
        >
          <span className="text-cp-xs text-slate-400">
            {t('canvas.cableMenu.removeOverride', 'Remove override (follow global)')}
          </span>
        </Item>
      )}
      <Separator />
      <Item onClick={toggleArrowEnd} icon={cable.arrowEnd === false ? ' ' : '→'}>
        {t('canvas.cableMenu.arrowEnd', 'Arrow at end')}{' '}
        {cable.arrowEnd === false
          ? t('canvas.cableMenu.show', 'show')
          : t('canvas.cableMenu.hide', 'hide')}
      </Item>
      <Item onClick={toggleArrowStart} icon={cable.arrowStart ? '←' : ' '}>
        {t('canvas.cableMenu.arrowStart', 'Arrow at start')}{' '}
        {cable.arrowStart
          ? t('canvas.cableMenu.hide', 'hide')
          : t('canvas.cableMenu.show', 'show')}
      </Item>
      <Item
        onClick={toggleBidirectional}
        icon={cable.bidirectional ? '↔' : ' '}
      >
        {t('canvas.cableMenu.bidi', 'Bidirectional')}{' '}
        {cable.bidirectional
          ? t('canvas.cableMenu.off', 'turn off')
          : t('canvas.cableMenu.on', 'turn on')}
      </Item>
      <Separator />
      {!cable.offPage && (
        <Item onClick={makeOffPage} icon={<Icon icon={Milestone} size="xs" />}>
          {t('canvas.cableMenu.makeOffPage', 'Create off-page connection…')}
        </Item>
      )}
      <Item onClick={removeCable} icon={<Icon icon={X} size="xs" />} destructive>
        {t('canvas.cableMenu.delete', 'Delete cable')}
      </Item>
    </div>
  )
}

const routingLabel = (r: CableRouting, t: (k: string, f?: string) => string): string =>
  r === 'orthogonal'
    ? t('canvas.cableMenu.routingOrth', 'Orthogonal')
    : r === 'straight'
      ? t('canvas.cableMenu.routingStraight', 'Direct')
      : t('canvas.cableMenu.routingCurved', 'Curved')


const Item = ({
  onClick,
  icon,
  children,
  disabled,
  destructive,
  title,
}: {
  onClick: () => void
  icon?: React.ReactNode
  children: React.ReactNode
  disabled?: boolean
  destructive?: boolean
  title?: string
}) => (
  <button
    type="button"
    onClick={disabled ? undefined : onClick}
    disabled={disabled}
    title={title}
    className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-cp-xs ${
      disabled
        ? 'text-slate-600'
        : destructive
          ? 'text-red-300 hover:bg-red-900/40 hover:text-red-200'
          : 'text-slate-200 hover:bg-slate-800'
    }`}
  >
    <span className="inline-flex w-4 shrink-0 items-center justify-center text-slate-500">{icon}</span>
    <span className="flex-1">{children}</span>
  </button>
)

const Separator = () => <div className="my-0.5 h-px bg-slate-800" />
