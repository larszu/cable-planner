import { Plus, X } from 'lucide-react'
import { format, useTranslation } from '../../lib/i18n'
import { placementBay } from '../../lib/rackSet'
import { Icon } from '../shared/Icon'
import type { RackBayDraft, RackPlacementDraft } from './rackBuilderTypes'

/**
 * #1351 — The racks of a rack set as small side-by-side elevations. Click picks
 * the rack the 2D editor works on, double-click renames it. With a single rack
 * only the "add rack" button shows, so the builder looks as before until
 * someone wants a set.
 */
interface RackBayStripProps {
  bays: RackBayDraft[]
  placements: RackPlacementDraft[]
  active: number
  onSelect: (index: number) => void
  onAdd: () => void
  onRemove: (index: number) => void
  onRename: (index: number) => void
}

const MINI_MAX_HEIGHT_PX = 64

export const RackBayStrip = ({ bays, placements, active, onSelect, onAdd, onRemove, onRename }: RackBayStripProps) => {
  const t = useTranslation()
  const isSet = bays.length > 1
  const tallest = Math.max(...bays.map((b) => b.totalUnits))
  return (
    <div className="mb-2 flex items-end gap-1.5 overflow-x-auto pb-1" role={isSet ? 'tablist' : undefined}>
      {isSet &&
        bays.map((bay, index) => {
          const heightPx = Math.max(16, Math.round((bay.totalUnits / tallest) * MINI_MAX_HEIGHT_PX))
          const items = placements.filter((p) => placementBay(p) === index)
          const used = items.reduce((sum, p) => sum + p.rackUnits, 0)
          const selected = index === active
          return (
            <div key={index} className="relative flex shrink-0 flex-col items-center">
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelect(index)}
                onDoubleClick={() => onRename(index)}
                title={format(t('rack.bay.title', '{name} · {used} of {total} RU used · double-click to rename'), {
                  name: bay.name,
                  used,
                  total: bay.totalUnits,
                })}
                className={`flex w-16 flex-col items-center gap-1 rounded-cp-control border p-1 ${
                  selected ? 'border-cp-accent bg-cp-accent-soft' : 'border-cp-border bg-cp-surface-2 hover:bg-cp-surface-3'
                }`}
              >
                <span
                  className="relative w-8 border border-cp-border-strong bg-cp-surface-1"
                  style={{ height: heightPx }}
                  aria-hidden
                >
                  {items.map((p) => (
                    <span
                      key={p.id}
                      className={`absolute ${p.isPatchPanel ? 'bg-cp-ok' : 'bg-cp-text-muted'}`}
                      style={{
                        top: `${((p.startUnit - 1) / bay.totalUnits) * 100}%`,
                        height: `${(p.rackUnits / bay.totalUnits) * 100}%`,
                        left: p.rackHalfWidth && p.rackHalf === 'right' ? '50%' : 1,
                        right: p.rackHalfWidth && (p.rackHalf ?? 'left') === 'left' ? '50%' : 1,
                      }}
                    />
                  ))}
                </span>
                <span className="w-full truncate text-center text-cp-xs text-cp-text-secondary">{bay.name}</span>
              </button>
              {selected && (
                <button
                  type="button"
                  onClick={() => onRemove(index)}
                  className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-cp-full border border-cp-border bg-cp-surface-raised text-cp-text-muted hover:text-cp-danger"
                  title={t('rack.bay.remove', 'Remove this rack')}
                  aria-label={t('rack.bay.remove', 'Remove this rack')}
                >
                  <Icon icon={X} size="xs" />
                </button>
              )}
            </div>
          )
        })}
      <button
        type="button"
        onClick={onAdd}
        className="flex shrink-0 items-center gap-1 rounded-cp-control border border-dashed border-cp-border px-2 py-1 text-cp-xs text-cp-text-secondary hover:border-cp-accent hover:text-cp-text"
        title={t('rack.bay.addTitle', 'Add another rack alongside. All racks are saved and placed together as one rack set.')}
      >
        <Icon icon={Plus} size="xs" />
        {isSet ? t('rack.bay.add', 'Rack') : t('rack.bay.addFirst', 'Add rack alongside')}
      </button>
    </div>
  )
}
