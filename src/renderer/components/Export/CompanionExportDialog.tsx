/**
 * #1558 — Werkzeuge → „Companion-Tasten…": aus dem Plan eine Datei für
 * Bitfocus Companion. Zeigt vorher, welche Geräte mit welchem Modul und wie
 * vielen Tasten hineinkommen. Es wird nur eine Datei gespeichert, nichts
 * gesendet. Gerechnet wird in `lib/companionExport.ts`.
 */
import { useMemo, useState } from 'react'
import { Download, LayoutGrid } from 'lucide-react'
import { Icon } from '../shared/Icon'
import { PanelHint } from '../shared/PanelHint'
import { Button } from '../shared/Button'
import { DialogActions, ModalShell } from '../shared/ModalShell'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { baueCompanionExport, ohneCompanionModul } from '../../lib/companionExport'
import { buildExportFilename } from '../../lib/exportFilename'
import { exportDeviceConfig } from '../../lib/deviceConfigExport'
import { format, useTranslation } from '../../lib/i18n'
import { satzText } from '../../lib/satz'

export const CompanionExportDialog = () => {
  const open = useUiStore((s) => s.companionExportOpen)
  return open ? <Inhalt /> : null
}

const Inhalt = () => {
  const t = useTranslation()
  const project = useProjectStore((s) => s.project)
  const schliessen = () => useUiStore.getState().setCompanionExportOpen(false)
  const [aus, setAus] = useState<ReadonlySet<string>>(new Set())

  const alle = useMemo(() => baueCompanionExport(project).zeilen, [project])
  const ohne = useMemo(() => ohneCompanionModul(project.equipment), [project.equipment])
  const gewaehlt = alle.filter((z) => !aus.has(z.equipmentId))

  const umschalten = (id: string) => {
    const neu = new Set(aus)
    if (!neu.delete(id)) neu.add(id)
    setAus(neu)
  }

  const speichern = () => {
    const { datei } = baueCompanionExport(project, new Set(gewaehlt.map((z) => z.equipmentId)))
    exportDeviceConfig(
      'Bitfocus Companion',
      t('companionExport.what', 'Connections and button pages'),
      buildExportFilename(project.metadata.name, 'companionconfig'),
      JSON.stringify(datei, null, 2),
      'application/json;charset=utf-8',
    )
  }

  return (
    <ModalShell
      open
      onClose={schliessen}
      title={t('companionExport.title', 'Companion buttons')}
      titleIcon={<Icon icon={LayoutGrid} size="sm" />}
      maxWidth="3xl"
      draggableKey="cable-planner:modal-pos:companion"
      footer={
        <DialogActions>
          <Button variant="secondary" onClick={schliessen}>
            {t('common.close', 'Close')}
          </Button>
          <Button variant="primary" leftIcon={Download} disabled={gewaehlt.length === 0} onClick={speichern}>
            {t('companionExport.save', 'Save Companion file')}
          </Button>
        </DialogActions>
      }
    >
      <div className="flex flex-col gap-3 text-cp-sm" data-testid="companion-export">
        {alle.length === 0 ? (
          <p className="text-cp-text-muted">
            {t('companionExport.empty', 'The plan has no ATEM, Videohub or HyperDeck. Buttons are only created for devices in the plan.')}
          </p>
        ) : (
          <>
            <PanelHint className="text-cp-text-muted" text={t(
                'companionExport.intro',
                'Creates connections and button pages for Bitfocus Companion 4.0 or newer. Buttons use the names from the plan. Only a file is saved, nothing is sent. Connections start disabled; verify addresses and button mappings before enabling them.',
              )} />
            <table className="block w-full overflow-x-auto text-left text-cp-xs">
              <thead className="text-cp-text-muted">
                <tr>
                  <th className="py-1 pr-3 font-medium">{t('companionExport.device', 'Device')}</th>
                  <th className="py-1 pr-3 font-medium">{t('companionExport.module', 'Companion module')}</th>
                  <th className="py-1 pr-3 font-medium">{t('companionExport.address', 'Address')}</th>
                  <th className="py-1 text-right font-medium">{t('companionExport.buttons', 'Buttons')}</th>
                </tr>
              </thead>
              <tbody>
                {alle.map((z) => (
                  <tr key={z.equipmentId} className="border-t border-cp-border-muted align-top">
                    <td className="py-1.5 pr-3">
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={!aus.has(z.equipmentId)}
                          onChange={() => umschalten(z.equipmentId)}
                        />
                        <span>
                          {z.name}
                          {z.hinweise.map((h) => (
                            <span key={h.key} className="block text-cp-warn">
                              {satzText(h, t)}
                            </span>
                          ))}
                        </span>
                      </label>
                    </td>
                    <td className="py-1.5 pr-3 font-mono">{z.modul}</td>
                    <td className="py-1.5 pr-3 font-mono">{z.host || '–'}</td>
                    <td className="py-1.5 text-right tabular-nums">{z.tasten}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PanelHint className="text-cp-xs text-cp-text-muted" text={t(
                'companionExport.import',
                'Import into a separate test profile first. Back up your existing Companion configuration and verify connections and button mappings before enabling them. A full import replaces the existing setup.',
              )} />
          </>
        )}
        {ohne.length > 0 && (
          <p className="text-cp-xs text-cp-text-muted">
            {format(t('companionExport.without', 'No checked module yet for: {names}'), {
              names: ohne.map((e) => e.name).join(', '),
            })}
          </p>
        )}
      </div>
    </ModalShell>
  )
}
