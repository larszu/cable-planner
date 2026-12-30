import { X } from 'lucide-react'
import { format, useTranslation } from '../../lib/i18n'
import { targetKey, type PortRef } from '../../lib/portOccupancy'
import type { EquipmentItem } from '../../types/equipment'
import { Icon } from '../shared/Icon'

interface Props {
  devices: ReadonlyMap<string, EquipmentItem>
  sourceId: string
  inputs: PortRef[]
  occupied: ReadonlySet<string>
  onChange: (inputs: PortRef[]) => void
}

export function DistributionTargets({ devices, sourceId, inputs, occupied, onChange }: Props) {
  const t = useTranslation()
  const selected = new Set(inputs.map((ref) => ref.equipmentId))
  const available = [...devices.values()].filter(
    (d) => d.id !== sourceId && d.inputs.length && !selected.has(d.id),
  )
  const isOccupied = (toEquipmentId: string, toPortId: string) =>
    occupied.has(targetKey({ toEquipmentId, toPortId }))

  const addTarget = (id: string) => {
    const device = devices.get(id)
    if (!device?.inputs.length) return
    const input = device.inputs.find((p) => !isOccupied(id, p.id)) ?? device.inputs[0]
    onChange([...inputs, { equipmentId: id, portId: input.id }])
  }

  return (
    <fieldset className="min-w-0 border border-cp-border p-2 text-cp-xs">
      <legend className="px-1 text-cp-text-muted">{t('bulk.targets', 'Target devices')}</legend>
      <select
        aria-label={t('bulk.addTarget', 'Add target device')}
        className="w-full border border-cp-border bg-cp-surface-3 p-1.5"
        value=""
        disabled={!available.length}
        onChange={(e) => addTarget(e.target.value)}
      >
        <option value="">
          {available.length ? t('bulk.addTarget', 'Add target device') : t('bulk.noTargets', 'No more devices with inputs')}
        </option>
        {available.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <ol className="mt-1 max-h-40 overflow-auto">
        {inputs.map(({ equipmentId, portId }, i) => {
          const device = devices.get(equipmentId)
          const name = device?.name ?? t('bulk.missingDevice', 'Device removed')
          return (
            <li key={equipmentId} className="flex items-center gap-1 border-b border-cp-border py-1">
              <span className="min-w-0 flex-1 truncate" title={name}>{i + 1}. {name}</span>
              <select
                className="w-1/2 border border-cp-border bg-cp-surface-3 p-1"
                aria-label={format(t('bulk.inputFor', 'Input on {device}'), { device: name })}
                value={portId}
                onChange={(e) => onChange(inputs.map((ref, j) =>
                  j === i ? { equipmentId, portId: e.target.value } : ref,
                ))}
              >
                {!device?.inputs.some((p) => p.id === portId) && <option value={portId}>—</option>}
                {device?.inputs.map((p, index) => (
                  <option key={p.id} value={p.id}>
                    {index + 1}. {p.name} {isOccupied(equipmentId, p.id) && t('bulk.occupied', '(occupied)')}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={format(t('bulk.removeTarget', 'Remove {device}'), { device: name })}
                onClick={() => onChange(inputs.filter((_, j) => j !== i))}
                className="p-1.5 hover:bg-cp-surface-5"
              >
                <Icon icon={X} size="xs" />
              </button>
            </li>
          )
        })}
      </ol>
    </fieldset>
  )
}
