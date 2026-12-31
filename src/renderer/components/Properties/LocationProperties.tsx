import { BereichKabel } from './BereichKabel'
import { ClipboardList, GitBranch } from 'lucide-react'
import { useModule } from '../../store/settingsStore'
import { sollStandAnlegen } from '../Project/umbauAktion'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { useUiStore } from '../../store/uiStore'
import { confirmDialog } from '../../lib/confirmDialog'
import { format, useTranslation } from '../../lib/i18n'
import { ColorField } from '../shared/ColorField'
import { Icon } from '../shared/Icon'
import { PanelHint } from '../shared/PanelHint'
import { promptDialog } from '../../lib/promptDialog'
import { etagenIndex } from '../../lib/etagen'
import { EtagenVerwaltung } from './EtagenVerwaltung'
import { DEFAULT_LENGTH_ESTIMATION } from '../../lib/cableLengthEstimate'
import { flaecheM2, meterZuPx, pxZuMeter, RAHMEN_MIN_PX } from '../../lib/raumMasse'
import { FENSTER_SEITEN, type Floor } from '../../types/location'
import { useCallback } from 'react'
import { StandortKarte } from './StandortKarte'
import { FotoListe } from './sections/FotoSection'
import type { StandortGeo } from '../../lib/standortKarte'

/** Wert der Auswahl-Option „Neue Etage…" — kann kein Etagenname sein. */
const NEUE_ETAGE = '\u0000neu'
const EMPTY_FLOORS: Floor[] = []

export const LocationProperties = () => {
  const t = useTranslation()
  const selectedId = useProjectStore((state) => state.selectedLocationId)
  const location = useProjectStore((state) =>
    (state.project.locations ?? []).find((l) => l.id === selectedId),
  )
  const updateLocation = useProjectStore((state) => state.updateLocation)
  const deleteLocation = useProjectStore((state) => state.deleteLocation)
  const deleteLocationWithContents = useProjectStore(
    (state) => state.deleteLocationWithContents,
  )
  const openLocationBom = useUiStore((state) => state.openLocationBom)
  const festinstallationModul = useModule('festinstallation')
  const umbauLaeuft = useProjectStore((state) => !!state.project.umbau)
  const floors = useProjectStore((state) => state.project.floors ?? EMPTY_FLOORS)
  const setFloors = useProjectStore((state) => state.setFloors)
  const m100 = useProjectStore(
    (state) => state.project.metadata.lengthEstimation?.metersPer100px ?? DEFAULT_LENGTH_ESTIMATION.metersPer100px,
  )

  const locationId = location?.id
  const onGeo = useCallback(
    (geo: StandortGeo) => {
      if (locationId) updateLocation(locationId, { geo })
    },
    [locationId, updateLocation],
  )

  if (!location) return null

  return (
    <div className="space-y-3 text-cp-xs">
      <div>
        <div className="mb-1 text-cp-xs text-cp-text-muted">
          {t('location.title', 'Location')}
        </div>
        <label className="block">
          {t('location.field.name', 'Name')}
          <input
            value={location.name}
            onChange={(e) => updateLocation(location.id, { name: e.target.value })}
            className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
          />
        </label>
      </div>

      <BereichKabel ort={location} />
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          {t('location.field.width', 'Width (m)')}
          <input
            type="number"
            min={pxZuMeter(RAHMEN_MIN_PX, m100)}
            step={0.1}
            value={pxZuMeter(location.width, m100)}
            onChange={(e) => updateLocation(location.id, { width: meterZuPx(Number(e.target.value), m100) })}
            className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
          />
        </label>
        <label className="block">
          {t('location.field.height', 'Depth (m)')}
          <input
            type="number"
            min={pxZuMeter(RAHMEN_MIN_PX, m100)}
            step={0.1}
            value={pxZuMeter(location.height, m100)}
            onChange={(e) => updateLocation(location.id, { height: meterZuPx(Number(e.target.value), m100) })}
            className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
          />
        </label>
      </div>
      <div
        className="-mt-1 text-cp-text-muted"
        title={t('location.field.areaTitle', 'Width × depth at the project scale (Settings → Project, or the floor plan scale).')}
      >
        {format(t('location.field.area', 'Area: {m2} m²'), { m2: flaecheM2(location.width, location.height, m100) })}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          {t('location.field.floor', 'Floor')}
          {/* #911 — eine Auswahl statt Freitext: ein Tippfehler war sonst eine
              neue Etage. „Neue Etage…" legt sie in der Liste an. */}
          <select
            value={location.floor?.trim() ?? ''}
            onChange={async (e) => {
              const v = e.target.value
              if (v === NEUE_ETAGE) {
                const name = (await promptDialog(t('floors.newPrompt', 'Name of the new floor (e.g. "3rd floor")')))?.trim()
                if (!name) return
                if (etagenIndex(name, floors) < 0) setFloors([...floors, { name }])
                updateLocation(location.id, { floor: name })
                return
              }
              updateLocation(location.id, { floor: v || undefined })
            }}
            className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
          >
            <option value="">{t('location.field.floorNone', '— none —')}</option>
            {[...floors].reverse().map((f) => (
              <option key={f.name} value={f.name}>
                {f.elevationM !== undefined ? `${f.name} (${f.elevationM} m)` : f.name}
              </option>
            ))}
            <option value={NEUE_ETAGE}>{t('floors.add', 'Add floor…')}</option>
          </select>
        </label>
        <ColorField
          label={t('location.field.color', 'Colour')}
          value={location.color}
          onChange={(color) => updateLocation(location.id, { color })}
        />
      </div>

      <label className="flex items-start gap-2" title={t('location.field.riserTitle', 'In the building 3D view this frame runs through all floors, and cables between floors are drawn through it instead of as a straight line.')}>
        <input
          type="checkbox"
          checked={!!location.steigschacht}
          onChange={(e) => updateLocation(location.id, { steigschacht: e.target.checked || undefined })}
          className="mt-0.5"
        />
        <span>{t('location.field.riser', 'Riser / vertical cable route')}</span>
      </label>

      {/* #1359 — Fenster je Wand: Grundlage fuer „wann faellt Sonne auf die LED-Wand". */}
      {!location.steigschacht && (
        <div title={t('location.field.windowsTitle', 'Walls with windows. Building 3D → Sun shows when direct sun falls through them on a screen or into a camera.')}>
          <div>{t('location.field.windows', 'Windows on the wall')}</div>
          <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label={t('location.field.windows', 'Windows on the wall')}>
            {FENSTER_SEITEN.map((seite) => {
              const an = !!location.fenster?.includes(seite)
              return (
                <button
                  key={seite}
                  type="button"
                  aria-pressed={an}
                  onClick={() => {
                    const neu = an ? (location.fenster ?? []).filter((x) => x !== seite) : [...(location.fenster ?? []), seite]
                    updateLocation(location.id, { fenster: neu.length ? FENSTER_SEITEN.filter((x) => neu.includes(x)) : undefined })
                  }}
                  className="rounded-cp-control border border-cp-border px-2 py-1 text-cp-xs text-cp-text-secondary hover:text-cp-text aria-pressed:border-cp-accent aria-pressed:bg-cp-accent-soft aria-pressed:text-cp-text"
                >
                  {seite === 'oben'
                    ? t('sonne.side.top', 'top')
                    : seite === 'rechts'
                      ? t('sonne.side.right', 'right')
                      : seite === 'unten'
                        ? t('sonne.side.bottom', 'bottom')
                        : t('sonne.side.left', 'left')}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <label className="block">
        {t('location.field.roomNumber', 'Room number')}
        <input
          value={location.roomNumber ?? ''}
          onChange={(e) => updateLocation(location.id, { roomNumber: e.target.value || undefined })}
          className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        {([
          ['aufbautag', t('location.field.setupDay', 'Set-up day'), 'date'],
          ['veranstaltungstag', t('location.field.eventDay', 'Event day'), 'date'],
          ['jobId', t('location.field.jobId', 'Job ID'), 'text'],
        ] as const).map(([k, label, type]) => (
          <label key={k} className="block">
            {label}
            <input
              type={type}
              value={location[k] ?? ''}
              onChange={(e) => updateLocation(location.id, { [k]: e.target.value || undefined })}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
            />
          </label>
        ))}
      </div>

      <div>
        <label className="block">
          {t('location.field.address', 'Address')}
          <textarea
            value={location.address ?? ''}
            onChange={(e) => updateLocation(location.id, { address: e.target.value || undefined })}
            rows={2}
            placeholder={t('location.field.addressPlaceholder', 'Street, postcode, city')}
            className="mt-1 w-full resize-y border border-cp-border bg-cp-surface-3 p-1.5"
          />
        </label>
        {location.address?.trim() && (
          <StandortKarte address={location.address} geo={location.geo} onGeo={onGeo} />
        )}
      </div>

      <div>
        <label className="block">
          {t('location.field.notes', 'Notes')}
          <textarea
            value={location.notes ?? ''}
            onChange={(e) => updateLocation(location.id, { notes: e.target.value })}
            rows={2}
            className="mt-1 w-full resize-y border border-cp-border bg-cp-surface-3 p-1.5"
          />
        </label>
      </div>

      <EtagenVerwaltung />

      {/* "Geräte beim Verschieben mitnehmen" is temporarily hidden while the
          group-drag selection logic is being reworked. The store field and the
          CanvasArea.onNodeDragStart implementation remain intact. */}

      <div className="space-y-2 pt-2">
        <button
          type="button"
          onClick={() => openLocationBom(location.id)}
          className="w-full bg-amber-700 px-2 py-1 text-cp-xs hover:bg-amber-600"
          title={t(
            'location.action.bomTitle',
            'List of devices and cables in the frame — exportable as PDF',
          )}
        >
          <Icon icon={ClipboardList} size="xs" className="mr-1 inline-block align-text-bottom" />
          {t('location.action.bom', 'Export BOM')}
        </button>
        {/* #1382 — Umbau dieses Raums planen. Läuft schon einer, öffnet derselbe
            Knopf die Umbauliste. */}
        {festinstallationModul && (
          <button
            type="button"
            onClick={() => sollStandAnlegen(location.id)}
            className="w-full rounded-cp-control bg-cp-accent-soft px-2 py-1 text-cp-xs text-cp-text-bright hover:bg-cp-surface-4"
            title={t(
              'location.action.umbauTitle',
              'Keep the current state as as-is and plan the target for this room — with a list of what to remove, add, re-patch and relocate',
            )}
          >
            <Icon icon={GitBranch} size="xs" className="mr-1 inline-block align-text-bottom" />
            {umbauLaeuft
              ? t('app.menu.tools.umbauList', 'Conversion list…')
              : t('location.action.umbau', 'Create target state for this room')}
          </button>
        )}
        <button
          type="button"
          onClick={async () => {
            if (
              await confirmDialog(
                format(t('location.confirm.deleteFrame', 'Delete frame "{name}"?'), {
                  name: location.name,
                }),
                {
                  body: t(
                    'location.confirm.deleteFrameBody',
                    'Devices inside stay on the canvas.',
                  ),
                  destructive: true,
                  okLabel: t('confirm.delete', 'Delete'),
                },
              )
            ) {
              deleteLocation(location.id)
            }
          }}
          className="w-full bg-cp-surface-4 px-2 py-1 text-cp-xs hover:bg-cp-surface-5"
          title={t(
            'location.action.deleteFrameTitle',
            'Removes only the frame — devices inside stay on the canvas.',
          )}
        >
          {t('location.action.deleteFrame', 'Delete frame only')}
        </button>
        <button
          type="button"
          onClick={async () => {
            if (
              await confirmDialog(
                format(
                  t('location.confirm.deleteAll', 'Delete frame "{name}" AND its contents?'),
                  { name: location.name },
                ),
                {
                  body: t(
                    'location.confirm.deleteAllBody',
                    'All devices in the frame and their cables are deleted as well.',
                  ),
                  destructive: true,
                  okLabel: t('confirm.deleteAll', 'Delete all'),
                },
              )
            ) {
              deleteLocationWithContents(location.id)
            }
          }}
          className="w-full bg-red-700 px-2 py-1 text-cp-xs hover:bg-red-600"
        >
          {t('location.action.deleteAll', 'Delete frame + contents')}
        </button>
      </div>

      {/* #1187 — Fotos am Raum: „so sah der Deckendurchbruch in 2.14 aus". */}
      <div className="border border-cp-border-muted bg-cp-surface-1/40 p-3">
        <div className="mb-2 text-cp-xs font-semibold text-cp-text-muted">{t('foto.roomSection', 'Photos of the room')}</div>
        <FotoListe ziel={{ locationId: location.id }} />
      </div>

      <PanelHint
        className="text-cp-xs italic text-cp-text-muted"
        text={t(
          'location.tip',
          'Tip: when you move the frame, all devices inside it move along.',
        )}
      />
    </div>
  )
}
