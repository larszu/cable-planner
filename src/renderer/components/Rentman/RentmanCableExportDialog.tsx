import { useEffect, useMemo, useState } from 'react'
import { bomSchluessel } from '../../lib/kabelEnden'
import { ProvenanceBadge } from '../shared/ProvenanceBadge'
import { Check, X } from 'lucide-react'
import { Icon } from '../shared/Icon'
import { ModalShell } from '../shared/ModalShell'
import { Spinner } from '../shared/Spinner'
import { useProjectStore } from '../../store/projectStore'
import { withSentQty, type RentmanCableMap } from '../../lib/rentmanCableMap'
import { useRentman } from '../../hooks/useRentman'
import { extractId } from './rentmanImportHelpers'
import { format, useTranslation } from '../../lib/i18n'
import { confirmDialog } from '../../lib/confirmDialog'
import { ipcFehlerText } from '../../lib/ipcFehler'
import type { Cable } from '../../types/cable'

interface RentmanCableExportDialogProps {
  open: boolean
  onClose: () => void
}

interface CableBucket {
  key: string
  type: string
  length: number
  built: number
  planned: number
  /** Rentman equipment id this bucket is mapped to (if any). */
  mappedId?: string
  mappedName?: string
  /** ADR-005 — Wie viele Rentman-Stammartikel in diesem Eimer zusammenfallen.
   *  1 (oder undefined) heisst: genau einer, nichts zu sagen. Groesser als 1
   *  heisst: gebucht wird auf einen davon, und das gehoert hier gesagt, weil
   *  hier gebucht wird. */
  mergedCount?: number
  /** Quantity that has already been pushed to Rentman (lastSentQty).
   *  ADR-003: gesendet, nicht von Rentman bestaetigt. */
  sentQty: number
  delta: number
  /** Sample cable name for display. */
  sample?: Cable
}

interface CatalogItem {
  id: string
  name: string
  category: string
}

// #1222 — Typ samt Steckern je Ende (lib/kabelEnden).
const keyOf = bomSchluessel

/**
 * Push canvas cable quantities to the linked Rentman project.
 *
 * For every (cable-type, length) bucket the user maps the bucket to a Rentman
 * master-catalogue equipment id once. The dialog then computes the delta
 * between the current built quantity and the last sent quantity, and POSTs
 * `addProjectEquipment(projectId, equipmentId, delta)` to extend the Rentman
 * project plan. Negative deltas are surfaced as warnings rather than silently
 * removing equipment, because the Rentman REST API has no project-equipment
 * delete endpoint exposed via our IPC bridge.
 */
export const RentmanCableExportDialog = ({ open, onClose }: RentmanCableExportDialogProps) => {
  const t = useTranslation()
  const project = useProjectStore((state) => state.project)
  const updateMeta = useProjectStore((state) => state.updateProjectMetadata)
  const { loadEquipment, loadFolders, exportToCablePlannerGroup, reserveProject } = useRentman()

  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [catalogLoaded, setCatalogLoaded] = useState(false)
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  /**
   * Zeilen-Status: Text UND Ton — und der Ton als eigenes Feld.
   *
   * Er wurde bis 2026-09-10 aus dem TEXT gelesen (`status.startsWith('Fehler')`).
   * Das ging, solange die Quellsprache Deutsch war; seit E-28 steht dort
   * `Error: …`, und die Fehlerzeile rendete fuer jeden, der die Oberflaeche
   * nicht auf Deutsch stellt, in der ruhigen Textfarbe statt in Rot. Eine
   * Verzweigung auf uebersetzten Text ist immer eine Sprachannahme im Code;
   * die haelt bis zur ersten Uebersetzung.
   */
  const [statusByKey, setStatusByKey] = useState<
    Record<string, { text: string; ton: 'lauf' | 'ok' | 'fehler' }>
  >({})
  const [reservierungLaeuft, setReservierungLaeuft] = useState(false)
  const [reserveStatus, setReserveStatus] = useState<{ text: string; ton: 'ok' | 'fehler' } | null>(null)
  const [pickerKey, setPickerKey] = useState<string | null>(null)
  const [pickerQuery, setPickerQuery] = useState('')

  const linkedProjectId = project.metadata.rentmanProjectId
  const linkedProjectName = project.metadata.rentmanProjectName

  const fetchCatalog = async () => {
    setCatalogLoading(true)
    setCatalogError(null)
    try {
      const [equipmentData, folderData] = await Promise.all([loadEquipment(), loadFolders()])
      const folders = (folderData as Record<string, unknown>[]).reduce<Record<string, string>>(
        (acc, folder) => {
          const key = String(folder.id ?? folder._id ?? '')
          if (key) acc[key] = String(folder.name ?? folder.displayname ?? key)
          return acc
        },
        {},
      )
      const items = (equipmentData as Record<string, unknown>[])
        .map((rec) => {
          const id = String(rec.id ?? rec._id ?? '')
          if (!id) return null
          const name = String(rec.name ?? rec.displayname ?? `Equipment ${id}`)
          // `folder` ist in der Open API 1.23.0 ein Verweis (`/folders/12`),
          // keine nackte Id — `extractId` kommt mit beiden Formen klar.
          const folderKey = extractId(rec.equipmentfolder ?? rec.folder ?? rec.category ?? '')
          const category = folderKey ? folders[folderKey] ?? folderKey : 'Uncategorized'
          return { id, name, category }
        })
        .filter((row): row is CatalogItem => row !== null)
      items.sort((a, b) => a.name.localeCompare(b.name))
      setCatalog(items)
      setCatalogLoaded(true)
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : t('rentman.cableExport.catalogError', 'Could not load the Rentman catalog'))
    } finally {
      setCatalogLoading(false)
    }
  }

  // Nach fetchCatalog deklariert, damit der React-Compiler die Funktion vor
  // dem Zugriff sieht (react-hooks/immutability).
  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- State beim Schließen zurücksetzen / Katalog beim Öffnen laden
      setStatusByKey({})
      setReserveStatus(null)
      setPickerKey(null)
      setPickerQuery('')
      return
    }
    // Auto-load the Rentman catalogue the first time the dialog opens so the
    // user can immediately see equipment names instead of bare IDs and the
    // "Send all" button works without an extra click.
    if (!catalogLoaded && !catalogLoading) void fetchCatalog()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const buckets: CableBucket[] = useMemo(() => {
    if (!open) return []
    const built = new Map<string, { count: number; sample: Cable }>()
    for (const cable of project.cables) {
      const key = keyOf(cable)
      const entry = built.get(key)
      if (entry) entry.count += 1
      else built.set(key, { count: 1, sample: cable })
    }
    const planned = project.metadata.rentmanCablePlan ?? {}
    const mapping = project.metadata.rentmanCableMap ?? {}
    const keys = new Set<string>([
      ...built.keys(),
      ...Object.keys(planned),
      ...Object.keys(mapping),
    ])
    const list: CableBucket[] = []
    for (const key of keys) {
      const [type, lenStr] = key.split('|')
      const length = Number(lenStr) || 0
      const builtCount = built.get(key)?.count ?? 0
      const plannedCount = planned[key] ?? 0
      const map = mapping[key]
      const mappedId = map?.rentmanEquipmentId
      const mappedName = mappedId
        ? catalog.find((item) => item.id === mappedId)?.name
        : undefined
      const sent = map?.lastSentQty ?? 0
      list.push({
        key,
        type,
        length,
        built: builtCount,
        planned: plannedCount,
        mappedId,
        mappedName,
        mergedCount: map?.mergedEquipmentIds?.length,
        sentQty: sent,
        delta: builtCount - sent,
        sample: built.get(key)?.sample,
      })
    }
    list.sort((a, b) =>
      a.type === b.type ? a.length - b.length : a.type.localeCompare(b.type),
    )
    return list
  }, [open, project.cables, project.metadata.rentmanCablePlan, project.metadata.rentmanCableMap, catalog])

  const setMapping = (
    key: string,
    rentmanEquipmentId: string,
    options: { resetSync?: boolean } = {},
  ) => {
    const current = project.metadata.rentmanCableMap ?? {}
    const next = {
      ...current,
      [key]: {
        // ADR-005 — Eintrag fortschreiben, nicht neu bauen. Wer hier die
        // bekannten Schluessel auflistet, loescht `mergedEquipmentIds` beim
        // ersten Umzuordnen — also genau dann, wenn der Hinweis auf die
        // Zusammenfassung am noetigsten ist.
        ...current[key],
        rentmanEquipmentId,
        lastSentQty: options.resetSync
          ? 0
          : current[key]?.lastSentQty ?? 0,
      },
    }
    updateMeta({ rentmanCableMap: next })
  }

  const clearMapping = (key: string) => {
    const current = project.metadata.rentmanCableMap ?? {}
    if (!current[key]) return
    const next = { ...current }
    delete next[key]
    updateMeta({ rentmanCableMap: next })
  }

  /**
   * Schickt EINEN Eimer und gibt die fortgeschriebene Karte zurueck.
   *
   * `baseMap` ist der Grund fuer den Rueckgabewert: `sendAll` reicht das
   * Ergebnis der vorigen Runde herein, statt jede Runde `project` aus der
   * Render-Closure zu lesen — die aendert sich waehrend der Schleife nicht,
   * und jede Runde loeschte so den Zaehler der vorigen. Ohne `baseMap` (der
   * Knopf in einer einzelnen Zeile) wird frisch aus dem Store gelesen, nicht
   * aus der Closure: der Dialog kann zwischen Render und Klick veraltet sein.
   */
  const sendBucket = async (
    bucket: CableBucket,
    baseMap?: RentmanCableMap,
  ): Promise<RentmanCableMap | undefined> => {
    if (!linkedProjectId) return baseMap
    if (!bucket.mappedId) return baseMap
    if (bucket.delta <= 0) return baseMap
    setBusyKey(bucket.key)
    setStatusByKey((prev) => ({
      ...prev,
      [bucket.key]: { text: t('rentman.cableExport.sending', 'Sending to Rentman…'), ton: 'lauf' },
    }))
    // Bei Fehler bleibt die Karte, wie sie war — die schon gebuchten Eimer
    // der vorigen Runden duerfen dabei nicht verlorengehen.
    let carried: RentmanCableMap | undefined = baseMap
    try {
      // Landet in der Gruppe 'CablePlanner' des Subprojekts (wird angelegt,
      // falls nicht vorhanden). Reserviert wird getrennt, siehe `reservieren`.
      const result = await exportToCablePlannerGroup(linkedProjectId, [
        { equipmentId: bucket.mappedId, quantity: bucket.delta },
      ])
      if (result.failed.length > 0) {
        const msg = result.failed[0]?.error ?? t('rentman.cableExport.unknownError', 'Unknown error')
        setStatusByKey((prev) => ({
        ...prev,
        [bucket.key]: {
          text: format(t('rentman.cableExport.errorFormat', 'Error: {msg}'), { msg }),
          ton: 'fehler',
        },
      }))
        return carried
      }
      const current = baseMap ?? useProjectStore.getState().project.metadata.rentmanCableMap
      // ADR-005 — siehe setMapping: fortschreiben, nicht neu bauen.
      const next = withSentQty(current, bucket.key, bucket.mappedId, bucket.built)
      carried = next
      updateMeta({ rentmanCableMap: next })
      // Zwei Faelle. „Kein Gruppen-Support" der Vorgaengerfassung gibt es
      // nicht mehr: ohne Gruppe kein `:addEquipment`, also kein Export.
      const groupNote = result.groupCreated
        ? t('rentman.cableExport.groupCreated', ' (group created)')
        : ''
      setStatusByKey((prev) => ({
        ...prev,
        [bucket.key]: {
          text: format(t('rentman.cableExport.sentSuccess', '{count} sent to Rentman{note}.'), {
            count: bucket.delta,
            note: groupNote,
          }),
          ton: 'ok',
        },
      }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setStatusByKey((prev) => ({
        ...prev,
        [bucket.key]: {
          text: format(t('rentman.cableExport.errorFormat', 'Error: {msg}'), { msg }),
          ton: 'fehler',
        },
      }))
    } finally {
      setBusyKey(null)
    }
    return carried
  }

  /**
   * Push every mapped bucket whose delta is positive in one go. Buckets that
   * still need a Rentman mapping are skipped (and reported in their row).
   * Used by the "Alle senden" header button so the user doesn't have to
   * click `Senden` on each row individually.
   *
   * ADR-005 — hier stand: „updates project metadata after each push so the
   * next iteration sees the fresh sentQty value." Das stimmte fuer den Store,
   * aber nicht fuer die Quelle, aus der gelesen wurde: `project` kommt aus
   * der Render-Closure und aendert sich waehrend der Schleife nicht. Jede
   * Runde schrieb `{ ...alteKarte, [ihrKey]: … }` und loeschte damit den
   * Zaehler der vorigen. Nach N Eimern stand nur der letzte in der Datei —
   * die uebrigen behielten ihr Delta und wurden beim naechsten Mal ein
   * zweites Mal nach Rentman gebucht.
   *
   * Jetzt wird die Karte durchgereicht statt neu gelesen.
   */
  const sendAll = async () => {
    if (!linkedProjectId) return
    const sendable = buckets.filter((b) => b.mappedId && b.delta > 0)
    if (sendable.length === 0) return
    let acc = useProjectStore.getState().project.metadata.rentmanCableMap
    for (const bucket of sendable) {
      acc = await sendBucket(bucket, acc)
    }
  }

  /**
   * Das Projekt im Lager reservieren.
   *
   * Ein eigener Knopf und kein Anhaengsel an jedem Senden: Rentman gleicht
   * dabei die Reservierungen des GANZEN Projekts ab, und `sendAll` riefe es
   * sonst je Zeile auf einem strenger begrenzten Endpunkt.
   */
  const reservieren = async () => {
    if (!linkedProjectId) return
    const ja = await confirmDialog(
      format(t('rentman.reserve.title', 'Reserve "{project}" in the warehouse?'), {
        project: linkedProjectName ?? linkedProjectId,
      }),
      {
        body: t(
          'rentman.reserve.body',
          'Rentman updates the reservations of the whole project: planned equipment is reserved, reservations that no longer apply are removed.',
        ),
        okLabel: t('rentman.reserve.ok', 'Reserve project'),
      },
    )
    if (!ja) return
    setReservierungLaeuft(true)
    setReserveStatus(null)
    try {
      await reserveProject(linkedProjectId)
      setReserveStatus({ text: t('rentman.reserve.done', 'Project reserved in the warehouse.'), ton: 'ok' })
    } catch (err) {
      setReserveStatus({ text: ipcFehlerText(err), ton: 'fehler' })
    } finally {
      setReservierungLaeuft(false)
    }
  }

  if (!open) return null

  const filteredCatalog = catalog
    .filter((item) => {
      const q = pickerQuery.trim().toLowerCase()
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      )
    })
    .slice(0, 200)

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={t('rentman.cableExport.title', 'Send cables to Rentman')}
      maxWidth="4xl"
      scrollBody={false}
    >
      <div className="flex h-full min-h-0 flex-col -mx-4 -my-3">
        <div className="border-b border-cp-border-muted px-4 py-1.5 text-cp-xs text-cp-text-muted">
          {linkedProjectName
            ? format(t('rentman.cableExport.target', 'Target: {name}'), { name: linkedProjectName })
            : t('rentman.cableExport.noLink', 'No Rentman project linked.')}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-cp-border-muted px-4 py-2 text-cp-xs text-cp-text-muted">
          {(() => {
            const totalBuilt = buckets.reduce((sum, b) => sum + b.built, 0)
            const totalSent = buckets.reduce((sum, b) => sum + b.sentQty, 0)
            const positiveDeltas = buckets.filter((b) => b.delta > 0)
            const sendableCount = positiveDeltas
              .filter((b) => b.mappedId)
              .reduce((sum, b) => sum + b.delta, 0)
            const unmappedWithDelta = positiveDeltas.filter((b) => !b.mappedId).length
            return (
              <>
                <span>
                  <span className="font-mono text-cp-text-bright">{totalBuilt}</span> {t('rentman.cableExport.cablesBuilt', 'cables built')} ·{' '}
                  <span className="font-mono text-cp-text-bright">{totalSent}</span> {t('rentman.cableExport.alreadySent', 'already sent')}
                </span>
                {sendableCount > 0 && (
                  <span className="text-amber-300">
                    · <span className="font-mono">+{sendableCount}</span> {t('rentman.cableExport.ready', 'ready')}
                  </span>
                )}
                {unmappedWithDelta > 0 && (
                  <span className="text-red-400">
                    · {format(t('rentman.cableExport.withoutMapping', '{count} without mapping'), { count: unmappedWithDelta })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void sendAll()}
                  disabled={!linkedProjectId || sendableCount === 0 || busyKey !== null}
                  className="ml-auto bg-cp-ok px-3 py-1 text-cp-xs font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                  title={
                    !linkedProjectId
                      ? t('rentman.cableExport.noLink', 'No Rentman project linked.')
                      : sendableCount === 0
                        ? t('rentman.cableExport.nothingToSend', 'Nothing to send — all deltas zero or unmapped.')
                        : format(t('rentman.cableExport.sendNCablesTitle', 'Send {count} cables to Rentman'), { count: sendableCount })
                  }
                >
                  {busyKey ? t('rentman.cableExport.sendingShort', 'Sending…') : format(t('rentman.cableExport.sendAll', 'Send all (+{count})'), { count: sendableCount })}
                </button>
                <button
                  type="button"
                  onClick={() => void reservieren()}
                  disabled={!linkedProjectId || totalSent === 0 || busyKey !== null || reservierungLaeuft}
                  className="rounded-cp-control border border-cp-border px-2 py-1 text-cp-xs text-cp-text-secondary hover:text-cp-text disabled:cursor-not-allowed disabled:opacity-50"
                  title={t('rentman.reserve.hint', 'Sending adds equipment to the project. Only reserving blocks it in the warehouse.')}
                >
                  {t('rentman.reserve.button', 'Reserve in warehouse…')}
                </button>
                <button
                  type="button"
                  onClick={() => void fetchCatalog()}
                  disabled={catalogLoading}
                  className="bg-orange-700 px-2 py-1 text-cp-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  {catalogLoading
                    ? t('rentman.cableExport.loading', 'Loading…')
                    : catalogLoaded
                      ? t('rentman.cableExport.refreshCatalog', 'Refresh catalog')
                      : t('rentman.cableExport.loadCatalog', 'Load Rentman catalog')}
                </button>
              </>
            )
          })()}
        </div>

        {reserveStatus && (
          <div
            className={`border-b border-cp-border-muted px-4 py-1.5 text-cp-xs ${
              reserveStatus.ton === 'ok' ? 'text-cp-ok' : 'text-cp-danger'
            }`}
          >
            {reserveStatus.text}
          </div>
        )}

        {catalogError && (
          <div className="border-b border-red-700/60 bg-red-900/30 px-4 py-1.5 text-cp-xs text-red-200">
            {catalogError}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto px-4">
          <table className="w-full text-cp-xs">
            <thead className="sticky top-0 bg-cp-surface-3 text-cp-text-secondary">
              <tr>
                <th className="px-3 py-2 text-left">{t('rentman.cableExport.col.typeLength', 'Type / length')}</th>
                <th className="px-3 py-2 text-right">{t('rentman.cableExport.col.built', 'Built')}</th>
                <th className="px-3 py-2 text-right">{t('rentman.cableExport.col.planned', 'Planned')}</th>
                <th className="px-3 py-2 text-right">
                  {t('rentman.cableExport.col.synced', 'Already sent')}
                  {/* ADR-003 Inkrement 2 — die Spalte heisst seit jeher
                      ehrlich „Bereits gesendet", aber die Zahl darunter sieht
                      aus wie jede andere. Das Badge sagt einmal am Kopf, was
                      der Name meint: abgeschickt, nicht zurueckgemeldet. */}
                  <ProvenanceBadge
                    provenance="commanded"
                    field="metadata.rentmanCableMap.lastSentQty"
                  />
                </th>
                <th className="px-3 py-2 text-right">Δ</th>
                <th className="px-3 py-2 text-left">{t('rentman.cableExport.col.mapping', 'Rentman mapping')}</th>
                <th className="px-3 py-2 text-right">{t('rentman.cableExport.col.action', 'Action')}</th>
              </tr>
            </thead>
            <tbody>
              {buckets.length === 0 && (
                <tr>
                  <td className="px-3 py-4 text-center text-cp-text-faint" colSpan={7}>
                    {t('rentman.cableExport.noCables', 'No cables in the project.')}
                  </td>
                </tr>
              )}
              {buckets.map((bucket) => {
                const status = statusByKey[bucket.key]
                const canSend =
                  !!linkedProjectId &&
                  !!bucket.mappedId &&
                  bucket.delta > 0 &&
                  busyKey !== bucket.key
                return (
                  <tr key={bucket.key} className="border-t border-cp-border-muted align-top">
                    <td className="px-3 py-1.5">
                      <div className="font-medium text-cp-text">{bucket.type}</div>
                      <div className="text-cp-xs text-cp-text-muted">
                        {bucket.length} m
                        {bucket.sample ? ` · ${bucket.sample.name}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono">{bucket.built}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{bucket.planned}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{bucket.sentQty}</td>
                    <td
                      className={`px-3 py-1.5 text-right font-mono ${
                        bucket.delta > 0
                          ? 'text-amber-300'
                          : bucket.delta < 0
                            ? 'text-red-400'
                            : 'text-emerald-400'
                      }`}
                      title={
                        bucket.delta > 0
                          ? t('rentman.cableExport.deltaPositiveTitle', 'This many cables will be additionally sent to Rentman.')
                          : bucket.delta < 0
                            ? t('rentman.cableExport.deltaNegativeTitle', 'Fewer cables built than last sent — correct manually in Rentman.')
                            : t('rentman.cableExport.deltaZeroTitle', 'Built = already sent to Rentman.')
                      }
                    >
                      {bucket.delta > 0 ? `+${bucket.delta}` : bucket.delta}
                    </td>
                    <td className="px-3 py-1.5">
                      {bucket.mappedId ? (
                        <div className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-cp-text-bright">
                              {bucket.mappedName ?? format(t('rentman.cableExport.rentmanId', 'Rentman ID {id}'), { id: bucket.mappedId })}
                            </div>
                            <div className="text-cp-xs text-cp-text-muted">
                              ID {bucket.mappedId}
                            </div>
                            {/* ADR-005 — Der Import hat mehrere Rentman-
                                Stammartikel in diesen Eimer gelegt; gebucht
                                wird auf den einen oben. Ohne diesen Satz sieht
                                der Nutzer hier nur einen Namen und haelt ihn
                                fuer den ganzen Bestand. */}
                            {(bucket.mergedCount ?? 0) > 1 && (
                              <div
                                className="text-cp-xs text-cp-warn"
                                title={t(
                                  'rentman.cableExport.mergedTitle',
                                  'Import and export group cables by type and length. The quantity is booked onto the item mapped above; splitting it across several items is only possible in Rentman.',
                                )}
                              >
                                {format(
                                  t(
                                    'rentman.cableExport.mergedFrom',
                                    'merged from {count} Rentman items',
                                  ),
                                  { count: bucket.mergedCount ?? 0 },
                                )}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => clearMapping(bucket.key)}
                            className="bg-cp-surface-4 px-1.5 py-0.5 text-cp-xs hover:bg-cp-surface-5"
                            title={t('rentman.cableExport.removeMapping', 'Remove mapping')}
                            aria-label={t('rentman.cableExport.removeMapping', 'Remove mapping')}
                          >
                            <Icon icon={X} size="sm" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (!catalogLoaded && !catalogLoading) void fetchCatalog()
                            setPickerKey(bucket.key)
                            setPickerQuery(`${bucket.type}`)
                          }}
                          className="bg-cp-surface-4 px-2 py-0.5 text-cp-xs hover:bg-cp-surface-5"
                        >
                          {t('rentman.cableExport.pickEquipment', 'Pick Rentman equipment…')}
                        </button>
                      )}
                      {pickerKey === bucket.key && (
                        <div className="mt-1 border border-cp-border bg-cp-surface-3 p-1.5">
                          <input
                            type="text"
                            value={pickerQuery}
                            onChange={(event) => setPickerQuery(event.target.value)}
                            placeholder={t('rentman.cableExport.searchPlaceholder', 'Search…')}
                            aria-label={t('rentman.cableExport.searchPlaceholder', 'Search…')}
                            className="mb-1 w-full border border-cp-border bg-cp-surface-1 px-2 py-0.5 text-cp-xs"
                          />
                          <div className="max-h-40 space-y-0.5 overflow-auto">
                            {!catalogLoaded && !catalogLoading && (
                              <div className="px-1 py-0.5 text-cp-xs italic text-cp-text-muted">
                                {t('rentman.cableExport.loadCatalogFirst', 'Please load the catalog first.')}
                              </div>
                            )}
                            {catalogLoading && (
                              <div className="px-1 py-0.5 text-cp-xs italic text-cp-text-muted">
                                {t('rentman.cableExport.loading', 'Loading…')}
                              </div>
                            )}
                            {filteredCatalog.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setMapping(bucket.key, item.id, { resetSync: true })
                                  setPickerKey(null)
                                }}
                                className="flex w-full items-start justify-between gap-2 px-1 py-0.5 text-left text-cp-xs hover:bg-cp-surface-2"
                              >
                                <span className="min-w-0 flex-1 truncate text-cp-text-bright">
                                  {item.name}
                                </span>
                                <span className="shrink-0 text-cp-xs text-cp-text-muted">
                                  {item.category}
                                </span>
                              </button>
                            ))}
                          </div>
                          <div className="mt-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setPickerKey(null)}
                              className="bg-cp-surface-4 px-2 py-0.5 text-cp-xs hover:bg-cp-surface-5"
                            >
                              {t('common.cancel', 'Cancel')}
                            </button>
                          </div>
                        </div>
                      )}
                      {status && (
                        <div
                          className={`mt-1 flex items-center gap-1 text-cp-xs ${
                            status.ton === 'fehler' ? 'text-red-400' : 'text-cp-text-muted'
                          }`}
                        >
                          {status.ton === 'ok' && <Icon icon={Check} size="xs" />}
                          {status.text}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => void sendBucket(bucket)}
                        disabled={!canSend}
                        className="bg-orange-700 px-2 py-1 text-cp-xs font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
                        title={
                          !linkedProjectId
                            ? t('rentman.cableExport.noLink', 'No Rentman project linked.')
                            : !bucket.mappedId
                              ? t('rentman.cableExport.mapFirst', 'Please map Rentman equipment first.')
                              : bucket.delta <= 0
                                ? t('rentman.cableExport.nothingShort', 'Nothing to send.')
                                : format(t('rentman.cableExport.sendNCables', 'Send {count} to Rentman.'), { count: bucket.delta })
                        }
                      >
                        {busyKey === bucket.key ? <Spinner size="xs" /> : t('rentman.cableExport.send', 'Send')}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

      </div>
    </ModalShell>
  )
}
