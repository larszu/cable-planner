import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeftRight, FileText, MoreHorizontal, Plus, Printer, RotateCcw, Wrench } from 'lucide-react'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { useUiStore } from '../../store/uiStore'
import { useKlappeAmFenster } from '../../hooks/useKlappeAmFenster'
import { confirmDialog } from '../../lib/confirmDialog'
import { promptDialog } from '../../lib/promptDialog'
import { infoDialog } from '../../lib/infoDialog'
import { exportDevicePatchSheet } from '../../lib/exportDevicePdf'
import { toolsForDevice, type DeviceToolId } from '../../lib/deviceTools'
import { format, useTranslation } from '../../lib/i18n'
import { Icon } from '../shared/Icon'
import { ModalShell } from '../shared/ModalShell'
import { GeraeteDatenblattDialog } from './GeraeteDatenblattDialog'
import { ReplaceDevicePicker } from './sections/ReplaceDevicePicker'
import type { EquipmentItem } from '../../types/equipment'

/**
 * #1420 — die AKTIONEN am Geraet in einem ⋯-Menue neben dem Namen.
 *
 * Vorher standen sie als vier eigene Abschnitte zwischen den Eigenschaften:
 * „Geraet ersetzen", „Bibliothek", „Druck / Dokumentation" und „Werkzeuge fuer
 * dieses Geraet". Keiner davon ist eine Eigenschaft — man aendert dort keinen
 * Wert, man TUT etwas. Zwischen Netzwerk und Abmessungen kosteten sie je eine
 * Zeile, die man beim Suchen nach einem Feld ueberspringen musste.
 *
 * Das Menue ist auch im gesperrten Projekt bedienbar (es steht ausserhalb des
 * `fieldset`): Drucken und Vorlage speichern aendern das Projekt nicht. Nur
 * „Ersetzen" aendert es und ist dann gesperrt.
 */
export const GeraetAktionenMenu = ({ equipment }: { equipment: EquipmentItem }) => {
  const t = useTranslation()
  const [offen, setOffen] = useState(false)
  const [ersetzen, setErsetzen] = useState(false)
  const [datenblatt, setDatenblatt] = useState(false)
  const schliessen = useCallback(() => setOffen(false), [])
  const { knopfRef, klappeRef, ankern } = useKlappeAmFenster(offen, schliessen)
  const ref = useRef<HTMLDivElement>(null)

  const projectMode = useProjectStore((s) => s.project.mode ?? 'editing')
  const gesperrt = projectMode === 'finalized' || projectMode === 'viewer'
  const allEquipment = useProjectStore((s) => s.project.equipment)
  const allCables = useProjectStore((s) => s.project.cables)
  const locations = useProjectStore((s) => s.project.locations)
  const floors = useProjectStore((s) => s.project.floors)
  const customLibrary = useProjectStore((s) => s.customLibrary)
  const saveEquipmentAsTemplate = useProjectStore((s) => s.saveEquipmentAsTemplate)
  const saveEquipmentAsNewTemplate = useProjectStore((s) => s.saveEquipmentAsNewTemplate)
  const vorhanden = customLibrary.find((entry) => entry.name === equipment.name)

  useEffect(() => {
    if (!offen) return
    const aus = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !klappeRef.current?.contains(e.target as Node)) setOffen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOffen(false)
    }
    document.addEventListener('mousedown', aus)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', aus)
      document.removeEventListener('keydown', escape)
    }
  }, [offen, klappeRef])

  const alsVorlage = async () => {
    const ok = vorhanden
      ? await confirmDialog(format(t('libSave.overwriteConfirm', 'Overwrite "{name}"?'), { name: equipment.name }), {
          body: t('libSave.overwriteBody', "Already exists in the library. Overwrite with the current device's settings?"),
          okLabel: t('libSave.overwriteOk', 'Overwrite'),
          destructive: true,
        })
      : await confirmDialog(format(t('libSave.saveConfirm', 'Save "{name}"?'), { name: equipment.name }), {
          body: t('libSave.saveBody', 'Save as a new default template in the library.'),
        })
    if (ok) saveEquipmentAsTemplate(equipment.id)
  }

  const alsNeueVorlage = async () => {
    const eingabe = await promptDialog(
      t('libSave.newPrompt', 'Save as a new device in the library.\nName:'),
      `${equipment.name} (Custom)`,
    )
    const name = eingabe?.trim()
    if (!name) return
    if (customLibrary.some((entry) => entry.name === name)) {
      await infoDialog(format(t('libSave.exists', '"{name}" already exists'), { name }), {
        body: t('libSave.existsBody', 'Please choose a different name or overwrite the existing template.'),
        tone: 'warning',
      })
      return
    }
    saveEquipmentAsNewTemplate(equipment.id, name, equipment.category)
  }

  const patchSheet = (formatName: 'a4' | 'a3') =>
    void exportDevicePatchSheet(equipment, allEquipment, allCables, { format: formatName, locations, floors })

  const werkzeugOeffnen: Record<DeviceToolId, () => void> = {
    'atem-mv': () => useUiStore.getState().openAtemMvConfig(equipment.id),
    'atem-audio': () => useUiStore.getState().openAtemAudioConfig(equipment.id),
    'atem-labels': () => useUiStore.getState().openAtemDialog(),
    videohub: () => useUiStore.getState().openVideohubExport(equipment.id),
    greengo: () => useUiStore.getState().openGreenGoExport(),
  }
  const werkzeugName: Record<DeviceToolId, string> = {
    'atem-mv': t('app.menu.tools.atemMv', 'ATEM multiviewer layout…'),
    'atem-audio': t('app.menu.tools.atemAudio', 'ATEM audio routing…'),
    'atem-labels': t('app.menu.tools.atemLabels', 'ATEM input labels…'),
    videohub: t('app.menu.tools.videohub', 'Videohub routing / labels…'),
    greengo: t('app.menu.tools.greengo', 'GreenGo intercom…'),
  }
  const werkzeuge = toolsForDevice(equipment)

  const eintrag =
    'flex w-full items-center gap-2 rounded-cp-s px-2 py-1.5 text-left text-cp-xs text-cp-text hover:bg-cp-surface-2 disabled:cursor-not-allowed disabled:opacity-45'
  const trenner = <div role="separator" className="my-1 border-t border-cp-border-muted" />
  const tun = (fn: () => void) => () => {
    setOffen(false)
    fn()
  }

  return (
    <div ref={ref} className="shrink-0">
      <button
        type="button"
        ref={knopfRef}
        onClick={() => {
          ankern()
          setOffen((v) => !v)
        }}
        aria-haspopup="menu"
        aria-expanded={offen}
        aria-label={t('props.actions.aria', 'Device actions')}
        title={t('props.actions.title', 'Replace, save to library, print, device tools')}
        className="flex h-7 w-7 items-center justify-center rounded-cp-control border border-cp-border bg-cp-surface-1 text-cp-text-secondary hover:border-cp-accent hover:bg-cp-surface-2 hover:text-cp-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        <Icon icon={MoreHorizontal} size="xs" />
      </button>
      {offen &&
        createPortal(
          <div
            role="menu"
            ref={klappeRef}
            data-geraet-aktionen=""
            className="fixed left-0 top-0 z-40 min-w-[230px] rounded-cp-card border border-cp-border bg-cp-surface-1 p-1.5 shadow-cp-2"
          >
            <button
              type="button"
              role="menuitem"
              className={eintrag}
              disabled={gesperrt}
              title={
                gesperrt
                  ? t('props.actions.lockedTitle', 'The plan is locked — replacing changes it.')
                  : t(
                      'replaceDevice.btnTitle',
                      'Swap the current device for another library template — ports are mapped by connector type + label, cables are preserved where possible.',
                    )
              }
              onClick={tun(() => setErsetzen(true))}
            >
              <Icon icon={ArrowLeftRight} size="xs" />
              {t('props.actions.replace', 'Replace device…')}
            </button>
            {trenner}
            <button type="button" role="menuitem" className={eintrag} onClick={tun(() => void alsVorlage())}>
              <Icon icon={vorhanden ? RotateCcw : Plus} size="xs" />
              {vorhanden
                ? t('libSave.btnOverwrite', 'Overwrite default template')
                : t('libSave.btnSave', 'Save as new default template')}
            </button>
            <button type="button" role="menuitem" className={eintrag} onClick={tun(() => void alsNeueVorlage())}>
              <Icon icon={Plus} size="xs" />
              {t('libSave.newBtn', 'Save as new device in library')}
            </button>
            {trenner}
            <button type="button" role="menuitem" className={eintrag} onClick={tun(() => setDatenblatt(true))}>
              <Icon icon={FileText} size="xs" />
              {t('printSection.datasheetBtn', 'Device datasheet (A4)…')}
            </button>
            <button type="button" role="menuitem" className={eintrag} onClick={tun(() => patchSheet('a4'))}>
              <Icon icon={Printer} size="xs" />
              {t('printSection.a4Btn', 'Print patch sheet (A4 PDF)')}
            </button>
            <button type="button" role="menuitem" className={eintrag} onClick={tun(() => patchSheet('a3'))}>
              <Icon icon={Printer} size="xs" />
              {t('printSection.a3Btn', 'Print patch sheet (A3 PDF)')}
            </button>
            {werkzeuge.length > 0 && (
              <>
                {trenner}
                {werkzeuge.map((id) => (
                  <button key={id} type="button" role="menuitem" className={eintrag} onClick={tun(werkzeugOeffnen[id])}>
                    <Icon icon={Wrench} size="xs" />
                    {werkzeugName[id]}
                  </button>
                ))}
              </>
            )}
          </div>,
          document.body,
        )}
      <ModalShell
        open={ersetzen}
        onClose={() => setErsetzen(false)}
        title={format(t('props.actions.replaceTitle', 'Replace {name}'), { name: equipment.name })}
        maxWidth="md"
      >
        <p className="mb-2 text-cp-xs text-cp-text-muted">{t('props.actions.replaceHint', 'Pick another device from the library. Cables stay where connector type and label match.')}</p>
        <ReplaceDevicePicker equipment={equipment} onClose={() => setErsetzen(false)} />
      </ModalShell>
      {datenblatt &&
        createPortal(
          <GeraeteDatenblattDialog equipmentIds={[equipment.id]} onClose={() => setDatenblatt(false)} />,
          document.body,
        )}
    </div>
  )
}
