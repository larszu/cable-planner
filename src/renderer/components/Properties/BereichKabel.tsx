import type { LocationFrame } from '../../types/location'
import { cableCatalog } from '../../types/cableSpec'
import { useCanvasProjectStore } from '../../store/projectStoreContext'
import { useUiStore } from '../../store/uiStore'
import { useTranslation } from '../../lib/i18n'

export function BereichKabel({ ort }: { ort: LocationFrame }) {
  const t = useTranslation()
  const wege = useCanvasProjectStore(s => s.project.kabelwege)
  const update = useCanvasProjectStore(s => s.updateLocation)
  const eigene = useUiStore(s => s.customCableSpecs)
  const regel = ort.kabelVorgabe
  const setzen = (feld: NonNullable<LocationFrame['kabelVorgabe']>) => {
    const neu = { ...regel, ...feld }
    update(ort.id, { kabelVorgabe: Object.values(neu).some(v => v !== undefined) ? neu : undefined })
  }
  const stil = 'block w-full border border-cp-border bg-cp-surface-3 p-1.5'
  const ohne = t('areaCable.default', 'Use project default')
  return <details>
    <summary className="cursor-pointer">{t('areaCable.title', 'Cable defaults for this area')}</summary>
    <div className="space-y-2 py-2">
      <p>{t('areaCable.hint', 'Applies to new connections starting here. Route allowances take priority when estimating lengths.')}</p>
      <label className="block">{t('areaCable.spec', 'Cable type')}
        <select className={stil} value={regel?.specId ?? ''} onChange={e => setzen({specId:e.target.value || undefined})}>
          <option value="">{ohne}</option>
          {[...cableCatalog,...eigene].map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="block">{t('areaCable.route', 'Route')}
        <select className={stil} value={regel?.kabelwegId ?? ''} onChange={e => setzen({kabelwegId:e.target.value || undefined})}>
          <option value="">{ohne}</option>
          {wege?.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>
      <label className="block">{t('areaCable.slack', 'Length allowance (%)')}
        <input type="number" min={0} step="any" className={stil} placeholder={ohne} value={regel?.reserveProzent ?? ''}
          onChange={e => setzen({reserveProzent:e.target.value ? Math.max(0, e.target.valueAsNumber) : undefined})} />
      </label>
    </div>
  </details>
}
