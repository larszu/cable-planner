import { useState } from 'react'
import { useTranslation } from '../../lib/i18n'
import { standortText } from '../../lib/equipmentLocation'
import { useProjectStore } from '../../store/projectStore'
import type { PackTransfer } from '../../types/project'

export function PackTransfers() {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const project = useProjectStore(s => s.project)
  const title = t('transfer.title', 'Supply, issue and return')
  if (!open) return <button type="button" className="mb-2 text-cp-xs text-cp-accent" onClick={() => setOpen(true)}>+ {title}</button>

  const devices = new Map(project.equipment.map(e => [e.id, e]))
  const items = [
    ...project.equipment.map(e => ({
      key: 'device:' + e.id,
      label: [e.name, e.assetTag || e.internalNumber || e.id, standortText(e, project.locations ?? [])].filter(Boolean).join(' · '),
    })),
    ...project.cables.map(c => ({
      key: 'cable:' + c.id,
      label: [c.cableNumber || c.id, c.name || c.type, devices.get(c.fromEquipmentId)?.name, devices.get(c.toEquipmentId)?.name].filter(Boolean).join(' · '),
    })),
  ]
  const visible = items.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()))
  const locked = !!project.mode && project.mode !== 'editing'
  function change(key: string, patch: PackTransfer) {
    const { project: current, updateProjectMetadata } = useProjectStore.getState()
    if (current.mode && current.mode !== 'editing') return
    const next = { ...current.metadata.packTransfers }
    const row = { ...next[key], ...patch }
    if (!row.source && !row.issued && !row.returned) delete next[key]
    else next[key] = row
    updateProjectMetadata({ packTransfers: Object.keys(next).length ? next : undefined })
  }

  return <section className="mb-3 text-cp-xs">
    <button type="button" className="mb-1 text-cp-accent" onClick={() => setOpen(false)}>− {title}</button>
    <p>{t('transfer.hint', 'Saved in this project and included in the zone packing list. Inventory is unchanged.')}</p>
    <input type="search" value={query} onChange={e => setQuery(e.target.value)}
      placeholder={t('transfer.search', 'Find a device or cable')} className="my-1 w-full border border-cp-border bg-cp-surface-1 p-1" />
    <fieldset disabled={locked} className="max-h-64 overflow-auto">
      {visible.map(({ key, label }) => {
        const row = project.metadata.packTransfers?.[key]
        return <div key={key} className="border-b border-cp-border py-1">
          <div className="break-words">{label}</div>
          <div className="flex flex-wrap items-center gap-2">
            <select className="bg-cp-surface-1 p-1" value={row?.source ?? ''} aria-label={label}
              onChange={e => change(key, { source: (e.target.value || undefined) as PackTransfer['source'] })}>
              <option value="">{t('transfer.unset', 'Source unknown')}</option>
              <option value="stock">{t('transfer.stock', 'Own stock')}</option>
              <option value="rental">{t('transfer.rental', 'Rental')}</option>
              <option value="venue">{t('transfer.venue', 'Venue')}</option>
            </select>
            <label><input type="checkbox" checked={!!row?.issued}
              onChange={e => change(key, { issued: e.target.checked })} /> {t('transfer.out', 'Issued')}</label>
            <label><input type="checkbox" checked={!!row?.returned}
              onChange={e => change(key, { returned: e.target.checked })} /> {t('transfer.back', 'Returned')}</label>
          </div>
        </div>
      })}
    </fieldset>
  </section>
}
