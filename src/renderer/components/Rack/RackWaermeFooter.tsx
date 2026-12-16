// #1467 — Waerme und Strom dieses Racks, dazu Export der Bilanz aller Racks.
import { useMemo } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { useTranslation } from '../../lib/i18n'
import { toCsv } from '../../lib/csv'
import { downloadBlob } from '../../lib/downloadBlob'
import { bilanzHinweis, rackBilanzen, rackBilanzTabelle } from '../../lib/rackWaerme'

export const RackWaermeFooter = ({ rackInstanceId }: { rackInstanceId: string }) => {
  const t = useTranslation()
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const alle = useMemo(() => rackBilanzen(equipment, cables), [equipment, cables])
  const b = alle.find((x) => x.rackId === rackInstanceId)
  if (!b) return null
  const hinweis = bilanzHinweis(b)
  const exportieren = () => {
    const tab = rackBilanzTabelle(alle)
    downloadBlob('rack-bilanz.csv', toCsv(tab.headers, tab.rows), 'text/csv;charset=utf-8')
  }
  return (
    <div className="flex items-center gap-3 text-cp-xs text-cp-text-muted">
      <span>
        {t('rackEditor.heat', 'Power / heat')}: <b className="text-cp-text-bright">{Math.round(b.watts)} W · {b.btu} BTU/h</b>
        {hinweis.length > 0 && <span> ({hinweis.join(', ')})</span>}
      </span>
      <button type="button" className="underline" onClick={exportieren}>
        {t('rackEditor.exportBilanz', 'Export all racks (CSV)')}
      </button>
    </div>
  )
}
