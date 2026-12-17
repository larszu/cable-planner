// #1356 — Maengel und Notizen am Ort.
//
// Eine Liste links, die gewaehlte Notiz rechts. Kein Pflichtfeld: „Neu" legt
// sofort eine Notiz an — am gewaehlten Geraet, Kabel oder Raum, sonst ohne
// Ort; die Stelle im Plan setzt ein Klick. Austausch mit Architekt und
// Bauleitung als BCF-Datei (lib/bcf.ts).
import { useMemo, useState } from 'react'
import { Box, CheckCircle2, Circle, Download, FileUp, MapPin, NotebookPen, Plus, Trash2, Crosshair } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { useSettingsStore } from '../../store/settingsStore'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { FotoListe } from '../Properties/sections/FotoSection'
import { useTranslation, format } from '../../lib/i18n'
import { infoDialog } from '../../lib/infoDialog'
import { confirmDialog } from '../../lib/confirmDialog'
import { pickBinaryFile } from '../../lib/pickFile'
import { downloadBlob } from '../../lib/downloadBlob'
import { triggerCanvasCenterOn } from '../../lib/canvasViewport'
import { DEFAULT_LENGTH_ESTIMATION } from '../../lib/cableLengthEstimate'
import { bcfExport, bcfImport, BcfLeseFehler } from '../../lib/bcf'
import { notizOrt, notizRaum } from '../../lib/notizen'
import { istOffen, type Notiz } from '../../types/notiz'

const feld = 'w-full rounded-cp-control border border-cp-border bg-cp-surface-3 px-2 py-1.5 text-cp-sm'

export const NotizenDialog = () => {
  const t = useTranslation()
  const open = useUiStore((s) => s.notizenOpen)
  const gewaehlt = useUiStore((s) => s.notizGewaehlt)
  const openNotizen = useUiStore((s) => s.openNotizen)
  const close = useUiStore((s) => s.closeNotizen)
  const setNotizPunktFuer = useUiStore((s) => s.setNotizPunktFuer)
  const zeigeNotizIn3d = useUiStore((s) => s.zeigeNotizIn3d)
  const project = useProjectStore((s) => s.project)
  const selectedEquipmentId = useProjectStore((s) => s.selectedEquipmentId)
  const selectedCableId = useProjectStore((s) => s.selectedCableId)
  const selectedLocationId = useProjectStore((s) => s.selectedLocationId)
  const setSelection = useProjectStore((s) => s.setSelection)
  const addNotiz = useProjectStore((s) => s.addNotiz)
  const updateNotiz = useProjectStore((s) => s.updateNotiz)
  const removeNotiz = useProjectStore((s) => s.removeNotiz)
  const notizenUebernehmen = useProjectStore((s) => s.notizenUebernehmen)
  const editorName = useSettingsStore((s) => s.editorName)
  const [alle, setAlle] = useState(false)

  const notizen = useMemo(() => project.notizen ?? [], [project.notizen])
  const sichtbar = alle ? notizen : notizen.filter(istOffen)
  const notiz = notizen.find((n) => n.id === gewaehlt)
  const offen = notizen.filter(istOffen).length

  if (!open) return null

  const metersPer100px = project.metadata.lengthEstimation?.metersPer100px ?? DEFAULT_LENGTH_ESTIMATION.metersPer100px

  /** Worauf die Notiz zeigt, in einem Wort: Geraet, Kabel, Raum oder „Stelle im Plan". */
  const ortText = (n: Notiz): string => {
    const z = n.zeigtAuf
    const e = z?.equipmentId && project.equipment.find((x) => x.id === z.equipmentId)
    if (e) return e.name
    const ro = z?.raumObjektId && project.raumObjekte?.find((x) => x.id === z.raumObjektId)
    if (ro) return ro.name
    const c = z?.cableId && project.cables.find((x) => x.id === z.cableId)
    if (c) return c.cableNumber || c.name || t('notizen.cable', 'Cable')
    const raum = notizRaum(n, notizOrt(n, project), project.locations ?? [])
    if (raum) return raum.roomNumber ? `${raum.roomNumber} ${raum.name}` : raum.name
    if (z?.punkt) return t('notizen.spot', 'Spot in the plan')
    return t('notizen.noPlace', 'No place yet')
  }

  const neu = () => {
    const zeigtAuf = selectedEquipmentId
      ? { equipmentId: selectedEquipmentId }
      : selectedCableId
        ? { cableId: selectedCableId }
        : selectedLocationId
          ? { locationId: selectedLocationId }
          : undefined
    const id = addNotiz(zeigtAuf ? { zeigtAuf } : {})
    openNotizen(id)
  }

  const imPlanZeigen = (n: Notiz) => {
    const z = n.zeigtAuf
    if (z?.equipmentId) setSelection(z.equipmentId, undefined, undefined)
    else if (z?.cableId) setSelection(undefined, z.cableId, undefined)
    else if (z?.locationId) setSelection(undefined, undefined, z.locationId)
    const ort = notizOrt(n, project)
    if (ort) triggerCanvasCenterOn(ort.x, ort.y)
    close()
  }

  const stelleSetzen = (n: Notiz) => {
    setNotizPunktFuer(n.id)
    close()
  }

  const exportieren = () => {
    const daten = bcfExport(project, { metersPer100px, ...(editorName?.trim() ? { autor: editorName.trim() } : {}) })
    const name = project.metadata.name?.trim() || 'cable-planner'
    downloadBlob(`${name}.bcf`, daten, 'application/octet-stream')
  }

  const importieren = async () => {
    const datei = await pickBinaryFile('.bcf,.bcfzip')
    if (!datei) return
    try {
      const e = bcfImport(new Uint8Array(datei.content), project)
      notizenUebernehmen(e.notizen, e.fotos)
      void infoDialog(t('notizen.importDoneTitle', 'BCF imported'), {
        body:
          format(t('notizen.importDone', '{neu} new, {aktualisiert} updated.'), { neu: e.neu, aktualisiert: e.aktualisiert }) +
          (e.ohneOrt > 0
            ? ' ' + format(t('notizen.importNoPlace', '{n} without a matching room — set their spot in the plan.'), { n: e.ohneOrt })
            : ''),
        tone: 'success',
      })
    } catch (err) {
      void infoDialog(t('notizen.importFailedTitle', 'Not a BCF file'), {
        body:
          err instanceof BcfLeseFehler
            ? t('notizen.importFailed', 'The file contains no BCF topics. BCF 2.1 and 3.0 files (.bcf, .bcfzip) can be read.')
            : String(err),
        tone: 'error',
      })
    }
  }

  const loeschen = async (n: Notiz) => {
    const ok = await confirmDialog(t('notizen.deleteTitle', 'Delete this note?'), {
      body: t('notizen.deleteBody', 'Its photos stay with the project.'),
      okLabel: t('notizen.delete', 'Delete'),
      destructive: true,
    })
    if (ok) removeNotiz(n.id)
  }

  return (
    <ModalShell
      open={open}
      onClose={close}
      maxWidth="5xl"
      zIndex={60}
      draggableKey="notizen"
      titleIcon={<Icon icon={NotebookPen} size="md" />}
      title={t('notizen.title', 'Notes and defects')}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-cp-xs text-cp-text-muted">
            {t('notizen.bcfHint', 'Exchange with architect and site management as BCF (BIMcollab, Dalux, Solibri).')}
          </span>
          <Button leftIcon={FileUp} onClick={() => void importieren()}>
            {t('notizen.import', 'Import BCF…')}
          </Button>
          <Button leftIcon={Download} onClick={exportieren} disabled={notizen.length === 0}>
            {t('notizen.export', 'Export BCF')}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2">
            <Button variant="primary" leftIcon={Plus} onClick={neu}>
              {t('notizen.new', 'New note')}
            </Button>
            <label className="ml-auto flex items-center gap-1 text-cp-xs text-cp-text-secondary">
              <input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} />
              {format(t('notizen.showDone', 'Show done ({n})'), { n: notizen.length - offen })}
            </label>
          </div>
          {sichtbar.length === 0 ? (
            <p className="rounded-cp-card bg-cp-surface-2 p-3 text-cp-xs text-cp-text-muted">
              {notizen.length === 0
                ? t('notizen.empty', 'No notes yet. Select a device, cable or room and add a note — with a photo if you like.')
                : t('notizen.allDone', 'Everything is done.')}
            </p>
          ) : (
            <ul className="max-h-[55vh] space-y-1 overflow-y-auto">
              {sichtbar.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotizen(n.id)}
                    aria-current={n.id === gewaehlt}
                    className={`flex w-full items-start gap-2 rounded-cp-control px-2 py-2 text-left text-cp-sm hover:bg-cp-surface-2 ${
                      n.id === gewaehlt ? 'bg-cp-accent-soft' : ''
                    }`}
                  >
                    <Icon
                      icon={istOffen(n) ? Circle : CheckCircle2}
                      size="sm"
                      className={istOffen(n) ? 'mt-0.5 text-cp-warn' : 'mt-0.5 text-cp-ok'}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate ${istOffen(n) ? '' : 'text-cp-text-muted line-through'}`}>
                        {n.titel || n.text?.split('\n')[0] || t('notizen.untitled', 'Untitled note')}
                      </span>
                      <span className="block truncate text-cp-xs text-cp-text-muted">
                        {[ortText(n), n.zustaendig, n.faellig].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {notiz ? (
          <div key={notiz.id} className="min-w-0 space-y-3">
            <div className="flex items-center gap-2">
              <input
                defaultValue={notiz.titel ?? ''}
                placeholder={t('notizen.titlePlaceholder', 'What is it? e.g. Floor box missing')}
                aria-label={t('notizen.titleLabel', 'Title')}
                onBlur={(e) => e.target.value !== (notiz.titel ?? '') && updateNotiz(notiz.id, { titel: e.target.value.trim() || undefined })}
                className={`${feld} font-semibold`}
              />
              <Button
                variant={istOffen(notiz) ? 'secondary' : 'ghost'}
                leftIcon={istOffen(notiz) ? CheckCircle2 : Circle}
                onClick={() => updateNotiz(notiz.id, { status: istOffen(notiz) ? 'erledigt' : undefined })}
              >
                {istOffen(notiz) ? t('notizen.markDone', 'Done') : t('notizen.reopen', 'Reopen')}
              </Button>
            </div>
            <textarea
              defaultValue={notiz.text ?? ''}
              rows={4}
              placeholder={t('notizen.textPlaceholder', 'Details')}
              aria-label={t('notizen.textLabel', 'Details')}
              onBlur={(e) => e.target.value !== (notiz.text ?? '') && updateNotiz(notiz.id, { text: e.target.value.trim() || undefined })}
              className={feld}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-cp-xs text-cp-text-muted">
                {t('notizen.assigned', 'Assigned to')}
                <input
                  defaultValue={notiz.zustaendig ?? ''}
                  onBlur={(e) =>
                    e.target.value !== (notiz.zustaendig ?? '') && updateNotiz(notiz.id, { zustaendig: e.target.value.trim() || undefined })
                  }
                  className={feld}
                />
              </label>
              <label className="text-cp-xs text-cp-text-muted">
                {t('notizen.due', 'Due')}
                <input
                  type="date"
                  value={notiz.faellig ?? ''}
                  onChange={(e) => updateNotiz(notiz.id, { faellig: e.target.value || undefined })}
                  className={feld}
                />
              </label>
            </div>

            <div className="rounded-cp-card bg-cp-surface-2 p-2">
              <div className="mb-1 flex items-center gap-1 text-cp-xs text-cp-text-muted">
                <Icon icon={MapPin} size="xs" />
                {ortText(notiz)}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" leftIcon={Crosshair} onClick={() => stelleSetzen(notiz)}>
                  {notiz.zeigtAuf?.punkt ? t('notizen.moveSpot', 'Move spot in plan') : t('notizen.setSpot', 'Set spot in plan')}
                </Button>
                {notizOrt(notiz, project) && (
                  <Button size="sm" onClick={() => imPlanZeigen(notiz)}>
                    {t('notizen.showInPlan', 'Show in plan')}
                  </Button>
                )}
                {notizOrt(notiz, project) && (project.locations?.length ?? 0) > 0 && (
                  <Button size="sm" leftIcon={Box} onClick={() => zeigeNotizIn3d(notiz.id)}>
                    {t('notizen.showIn3d', 'Show in 3D')}
                  </Button>
                )}
              </div>
            </div>

            <div>
              <div className="mb-1 text-cp-xs font-semibold text-cp-text-muted">{t('foto.section', 'Photos')}</div>
              <FotoListe ziel={{ notizId: notiz.id }} />
            </div>

            {(notiz.kommentare?.length ?? 0) > 0 && (
              <div>
                <div className="mb-1 text-cp-xs font-semibold text-cp-text-muted">{t('notizen.comments', 'Comments from BCF')}</div>
                <ul className="space-y-1">
                  {notiz.kommentare!.map((k) => (
                    <li key={k.id} className="rounded-cp-control bg-cp-surface-2 px-2 py-1 text-cp-xs">
                      <span className="text-cp-text-muted">
                        {k.von} · {k.am.slice(0, 10)}
                      </span>
                      <div className="whitespace-pre-wrap">{k.text}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-between text-cp-xs text-cp-text-faint">
              <span>
                {[notiz.von, notiz.angelegtAm.slice(0, 10)].filter(Boolean).join(' · ')}
              </span>
              <Button size="sm" variant="ghost" leftIcon={Trash2} onClick={() => void loeschen(notiz)}>
                {t('notizen.delete', 'Delete')}
              </Button>
            </div>
          </div>
        ) : (
          <p className="self-center text-center text-cp-xs text-cp-text-muted">
            {t('notizen.pick', 'Pick a note on the left or add a new one.')}
          </p>
        )}
      </div>
    </ModalShell>
  )
}
