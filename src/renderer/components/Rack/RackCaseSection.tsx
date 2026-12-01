import { ExternalLink } from 'lucide-react'
import { format, useTranslation } from '../../lib/i18n'
import { RACK_CASE_TYPES, accessoryCounts, caseCount, maxDiagonal169Inch, rackCaseType, type RackCaseTypeId } from '../../lib/rackCaseTypes'
import { Icon } from '../shared/Icon'

/**
 * #1351 — Housing of the rack set: open rack or one of the case forms. One
 * select, one line of facts; every rack of the set becomes one case.
 */
interface RackCaseSectionProps {
  enclosure: string | undefined
  bayCount: number
  placements?: Parameters<typeof accessoryCounts>[0]
  onChange: (caseTypeId: string | undefined) => void
}

/** Indices in `extras` that state drawers or keyboard drawers. */
const fixedAccessoryIdx: Record<string, number[]> = { flypackWorkstation: [1, 2], armorWorkstation: [2], compactWorkstation: [0] }

const mm = (v: number) => Math.round(v)

export const RackCaseSection = ({ enclosure, bayCount, placements = [], onChange }: RackCaseSectionProps) => {
  const t = useTranslation()
  const c = rackCaseType(enclosure)
  const caseName: Record<RackCaseTypeId, string> = {
    shockRack: t('rack.case.shockRack', 'Shock rack with front and rear lids'),
    flypackWorkstation: t('rack.case.flypackWorkstation', 'Flypack workstation with monitor lid and work surface'),
    compactWorkstation: t('rack.case.compactWorkstation', 'Compact production workstation with monitor lid'),
    armorWorkstation: t('rack.case.armorWorkstation', 'Workstation with two rack bays and dual monitor lid'),
  }
  const extras: Record<RackCaseTypeId, string[]> = {
    shockRack: [],
    flypackWorkstation: [
      t('rack.case.extra.patchInWorkSurface', '2 RU patch section in the work surface'),
      t('rack.case.extra.keyboardDrawer', 'slide-out keyboard drawer'),
      t('rack.case.extra.threeDrawers', '3 drawers'),
    ],
    armorWorkstation: [
      t('rack.case.extra.twoBays', 'two rack bays in one case'),
      t('rack.case.extra.dualVesa', 'VESA mounts for two 24″ monitors in the lid'),
      t('rack.case.extra.keyboardTray', 'slide-out keyboard tray'),
    ],
    compactWorkstation: [
      t('rack.case.extra.rackDrawer', '3 RU locking rack drawer, 15″ deep'),
      t('rack.case.extra.slideOutShelves', 'dual slide-out shelves'),
    ],
  }
  const n = accessoryCounts(placements)
  const placed = [
    n.drawers ? format(t('rack.case.placed.drawers', '{n} drawer(s) in the rack'), { n: n.drawers }) : null,
    n.keyboardDrawers ? format(t('rack.case.placed.keyboard', '{n} keyboard drawer(s) in the rack'), { n: n.keyboardDrawers }) : null,
    n.workSurfaces ? format(t('rack.case.placed.workSurface', '{n} work surface(s) in the rack'), { n: n.workSurfaces }) : null,
    n.shelves ? format(t('rack.case.placed.shelves', '{n} shelf/shelves in the rack'), { n: n.shelves }) : null,
  ].filter((x): x is string => !!x)
  const hasPlacedAccessory = n.drawers + n.keyboardDrawers + n.workSurfaces > 0
  // Fixed drawer/keyboard statements give way to what is actually placed.
  const fixed = (c ? extras[c.id] : []).filter(
    (_, i) => !(hasPlacedAccessory && c && ['flypackWorkstation', 'armorWorkstation', 'compactWorkstation'].includes(c.id) && fixedAccessoryIdx[c.id].includes(i)),
  )
  return (
    <div className="mb-3 flex flex-wrap items-start gap-x-3 gap-y-1 text-cp-xs">
      <label className="flex items-center gap-2 font-medium text-cp-text-secondary">
        {t('rack.case.label', 'Housing')}
        <select
          value={enclosure ?? ''}
          onChange={(e) => onChange(e.target.value || undefined)}
          className="rounded-cp-control border border-cp-border bg-cp-surface-3 px-2 py-1 font-normal text-cp-text"
        >
          <option value="">{t('rack.case.none', 'Open rack')}</option>
          {RACK_CASE_TYPES.map((ct) => (
            <option key={ct.id} value={ct.id}>
              {caseName[ct.id]}
            </option>
          ))}
        </select>
      </label>
      {c && (
        <div className="min-w-0 flex-1 space-y-0.5 text-cp-text-muted">
          <div>
            {format(
              t('rack.case.facts', '{units} RU per case · outer {w} × {d}{h} mm · {count} case(s) side by side'),
              {
                units: c.rackUnits,
                w: mm(c.outer.widthMm),
                d: mm(c.outer.depthMm),
                h: c.outer.heightMm ? ` × ${mm(c.outer.heightMm)}` : '',
                count: caseCount(c, bayCount),
              },
            )}
            {c.railDepthMm
              ? ` · ${format(t('rack.case.railDepth', '{mm} mm rail to rail'), { mm: mm(c.railDepthMm) })}`
              : ` · ${t('rack.case.railDepthUnknown', 'rail depth not published, set it yourself')}`}
          </div>
          {(c.lids || c.monitorLid || c.workSurface || fixed.length > 0 || placed.length > 0) && (
            <div>
              {[
                c.lids
                  ? format(t('rack.case.lids', 'front and rear lid {mm} mm deep'), { mm: mm(c.lids.frontMm) })
                  : null,
                c.monitorLid
                  ? format(t('rack.case.monitorLid', 'monitor in the lid: {w} × {h} mm usable (16:9 panel up to {inch}″)'), {
                      w: mm(c.monitorLid.widthMm),
                      h: mm(c.monitorLid.heightMm),
                      inch: maxDiagonal169Inch(c.monitorLid),
                    })
                  : null,
                c.workSurface ? t('rack.case.workSurface', 'work surface') : null,
                ...fixed,
                ...placed,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <a
            href={c.source.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-cp-accent hover:underline"
          >
            {format(t('rack.case.source', 'Dimensions as published for {maker} {sku}'), {
              maker: c.source.maker,
              sku: c.source.sku,
            })}
            <Icon icon={ExternalLink} size="xs" />
          </a>
        </div>
      )}
    </div>
  )
}
