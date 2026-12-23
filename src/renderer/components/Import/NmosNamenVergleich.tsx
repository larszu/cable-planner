/**
 * #1542 — Namen im Plan und in der Registry nebeneinander. Haken setzen, dann
 * entweder die empfangenen Namen in den Plan übernehmen (ein Undo-Schritt)
 * oder die Plannamen als Änderungsliste speichern. Ohne Klick ändert sich
 * nichts. Gerechnet wird in `lib/nmos/names.ts`.
 */
import { useMemo, useState } from 'react'
import { Download, FileSpreadsheet } from 'lucide-react'
import { Icon } from '../shared/Icon'
import { PanelHint } from '../shared/PanelHint'
import { Button } from '../shared/Button'
import { format, useTranslation } from '../../lib/i18n'
import {
  namenAenderungsliste,
  namenUebernehmen,
  vergleicheNamen,
  type Is04ImportPreview,
  type NamenArt,
  type NamenStatus,
} from '../../lib/nmos'
import { useProjectStore } from '../../store/projectStore'
import { projectHistory } from '../../store/projectHistory'
import { toCsv } from '../../lib/csv'
import { downloadBlob } from '../../lib/downloadBlob'
import { buildExportFilenameWithSuffix } from '../../lib/exportFilename'

type Filter = 'anders' | 'ungeklaert' | 'alle'

export const NmosNamenVergleich = ({ preview }: { preview: Is04ImportPreview }) => {
  const t = useTranslation()
  const equipment = useProjectStore((s) => s.project.equipment)
  const [filter, setFilter] = useState<Filter>('anders')
  const [geraet, setGeraet] = useState('')
  const [gewaehlt, setGewaehlt] = useState<ReadonlySet<string>>(new Set())
  const zeilen = useMemo(() => vergleicheNamen(preview, equipment), [preview, equipment])

  if (zeilen.length === 0) return null

  const geraete = [...new Map(zeilen.map((z) => [z.equipmentId, z.geraet]))]
  const sichtbar = zeilen.filter(
    (z) => (!geraet || z.equipmentId === geraet) && (filter === 'alle' || z.status === filter),
  )
  const aktiv = zeilen.filter((z) => z.status === 'anders' && gewaehlt.has(z.key)).length

  const umschalten = (key: string) => {
    const neu = new Set(gewaehlt)
    if (!neu.delete(key)) neu.add(key)
    setGewaehlt(neu)
  }

  const uebernehmen = () => {
    const { updateEquipment } = useProjectStore.getState()
    projectHistory.transact(() => {
      for (const { id, patch } of namenUebernehmen(zeilen, gewaehlt, equipment)) updateEquipment(id, patch)
    })
    setGewaehlt(new Set())
  }

  const speichern = () => {
    const liste = namenAenderungsliste(zeilen, gewaehlt, [
      t('nmos.names.device', 'Device'),
      t('nmos.names.kind', 'Type'),
      t('nmos.names.id', 'NMOS id'),
      t('nmos.names.current', 'Current name'),
      t('nmos.names.new', 'New name'),
    ])
    downloadBlob(
      buildExportFilenameWithSuffix(useProjectStore.getState().project.metadata.name, 'nmos-names', 'csv'),
      toCsv(liste.headers, liste.rows),
      'text/csv;charset=utf-8',
    )
  }

  const artText: Record<NamenArt, string> = {
    device: t('nmos.names.kind.device', 'Device'),
    sender: t('nmos.names.kind.sender', 'Sender'),
    receiver: t('nmos.names.kind.receiver', 'Receiver'),
  }
  const statusText: Record<NamenStatus, string> = {
    gleich: t('nmos.names.same', 'same'),
    anders: t('nmos.names.differs', 'differs'),
    ungeklaert: t('nmos.names.unclear', 'unclear'),
  }
  const feld = 'rounded-cp-control border border-cp-border bg-cp-surface-3 px-2 py-1 text-cp-xs'

  return (
    <section className="space-y-2 border-t border-cp-border-muted pt-3" data-testid="nmos-namen">
      <h3 className="text-cp-sm font-semibold text-cp-text">{t('nmos.names.title', 'Compare names')}</h3>
      <div className="flex flex-wrap gap-2">
        <select value={geraet} onChange={(e) => setGeraet(e.target.value)} className={feld} aria-label={t('nmos.names.device', 'Device')}>
          <option value="">{t('nmos.names.allDevices', 'All devices')}</option>
          {geraete.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
          className={feld}
          aria-label={t('nmos.names.filter', 'Show')}
        >
          <option value="anders">{t('nmos.names.filter.differs', 'Differences')}</option>
          <option value="ungeklaert">{t('nmos.names.filter.unclear', 'Unclear')}</option>
          <option value="alle">{t('nmos.names.filter.all', 'All')}</option>
        </select>
      </div>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-left text-cp-xs">
          <thead className="text-cp-text-muted">
            <tr>
              <th />
              <th className="py-1 pr-2 font-medium">{t('nmos.names.device', 'Device')}</th>
              <th className="py-1 pr-2 font-medium">{t('nmos.names.kind', 'Type')}</th>
              <th className="py-1 pr-2 font-medium">{t('nmos.names.plan', 'In the plan')}</th>
              <th className="py-1 pr-2 font-medium">{t('nmos.names.received', 'Received')}</th>
              <th className="py-1 font-medium">{t('nmos.names.state', 'State')}</th>
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((z) => (
              <tr key={z.key} className="border-t border-cp-border-muted" title={z.nmosId || undefined}>
                <td className="py-1 pr-2">
                  <input
                    type="checkbox"
                    disabled={z.status !== 'anders'}
                    checked={z.status === 'anders' && gewaehlt.has(z.key)}
                    onChange={() => umschalten(z.key)}
                    aria-label={`${z.geraet} · ${z.planName || z.empfangen}`}
                  />
                </td>
                <td className="py-1 pr-2">{z.geraet}</td>
                <td className="py-1 pr-2 text-cp-text-muted">{artText[z.art]}</td>
                <td className="py-1 pr-2">{z.planName || '–'}</td>
                <td className="py-1 pr-2">
                  {z.empfangen || '–'}
                  {z.mehrfach && (
                    <span className="ml-1 text-cp-warn">{t('nmos.names.multiple', '(used more than once)')}</span>
                  )}
                </td>
                <td className={`py-1 ${z.status === 'ungeklaert' ? 'text-cp-warn' : 'text-cp-text-muted'}`}>
                  {statusText[z.status]}
                </td>
              </tr>
            ))}
            {sichtbar.length === 0 && (
              <tr>
                <td colSpan={6} className="py-2 text-cp-text-muted">
                  {t('nmos.names.empty', 'Nothing to show with this filter.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" leftIcon={Download} disabled={aktiv === 0} onClick={uebernehmen}>
          {format(t('nmos.names.apply', 'Take {count} received names into the plan'), { count: aktiv })}
        </Button>
        <Button size="sm" variant="ghost" disabled={aktiv === 0} onClick={speichern}>
          <Icon icon={FileSpreadsheet} size="xs" />
          {t('nmos.names.export', 'Save plan names as a change list (CSV)')}
        </Button>
      </div>
      <PanelHint className="text-cp-xs text-cp-text-muted" text={t(
          'nmos.names.hint',
          'Matched by NMOS id only, never by name. Unclear rows have no id on one side or the id is in the plan twice. Nothing is written to devices.',
        )} />
    </section>
  )
}
