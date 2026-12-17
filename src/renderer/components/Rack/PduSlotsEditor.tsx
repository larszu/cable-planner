// #1355 — Eingabemaske fuer pduSlots in den Geraete-Eigenschaften. Alles optional.
import { Plus, X } from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import { useTranslation } from '../../lib/i18n'
import type { EquipmentItem } from '../../types/equipment'
import { KREIS_LIMIT_A } from '../../lib/rackPdu'

type Slot = NonNullable<EquipmentItem['pduSlots']>[number]
const feld = 'w-full border border-cp-border bg-cp-surface-1 p-1.5 font-mono'

export const PduSlotsEditor = ({ equipment }: { equipment: EquipmentItem }) => {
  const t = useTranslation()
  const updateEquipment = useProjectStore((s) => s.updateEquipment)
  const slots = equipment.pduSlots ?? []
  const set = (next: Slot[]) => updateEquipment(equipment.id, { pduSlots: next.length ? next : undefined })
  const patch = (i: number, p: Partial<Slot>) => set(slots.map((s, j) => (j === i ? { ...s, ...p } : s)))
  const num = (v: string) => (v ? Math.max(0, Number(v)) : undefined)
  return (
    <div className="mt-3 text-cp-xs">
      <div className="mb-1 flex items-center justify-between text-cp-text-muted">
        <span>{t('pdu.title', 'PDU sockets')}</span>
        <button
          type="button"
          className="inline-flex items-center gap-1 border border-cp-border px-1.5 py-0.5"
          onClick={() => set([...slots, { pdu: '' }])}
        >
          <Plus size={12} /> {t('pdu.add', 'Add')}
        </button>
      </div>
      {slots.map((s, i) => (
        <div key={i} className="mb-1 grid grid-cols-[1fr_4rem_4rem_4rem_4rem_auto] gap-1">
          <input className={feld} value={s.pdu} placeholder={t('pdu.name', 'PDU')} onChange={(e) => patch(i, { pdu: e.target.value })} />
          <input className={feld} type="number" min={1} value={s.slot ?? ''} placeholder={t('pdu.slot', 'Socket')} onChange={(e) => patch(i, { slot: num(e.target.value) })} />
          <input className={feld} value={s.circuit ?? ''} placeholder={t('pdu.circuit', 'Circuit')} onChange={(e) => patch(i, { circuit: e.target.value || undefined })} />
          <select
            className={feld}
            value={s.phase ?? ''}
            title={t('pdu.phase', 'PDU input phase')}
            onChange={(e) => patch(i, { phase: e.target.value ? (Number(e.target.value) as 1 | 2 | 3) : undefined })}
          >
            <option value="">L</option>
            <option value="1">L1</option>
            <option value="2">L2</option>
            <option value="3">L3</option>
          </select>
          <input className={feld} type="number" min={0} step={0.5} value={s.limitA ?? ''} placeholder={`${KREIS_LIMIT_A} A`} title={t('pdu.limit', 'Circuit limit (A)')} onChange={(e) => patch(i, { limitA: num(e.target.value) })} />
          <button type="button" aria-label={t('common.remove', 'Remove')} onClick={() => set(slots.filter((_, j) => j !== i))}>
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
