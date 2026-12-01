import { PropertySection } from '../PropertySection'
import { DeviceModePicker } from './DeviceModePicker'
import type { EquipmentItem } from '../../../types/equipment'
import { format, useTranslation } from '../../../lib/i18n'

/**
 * #306 — "Betriebsmodi"-PropertySection. Subtitle zeigt den aktiven
 * Modusnamen, falls einer aktiv ist (Issue #113).
 */
export const ModesSection = ({ equipment }: { equipment: EquipmentItem }) => {
  const t = useTranslation()
  const modes = equipment.modes ?? []
  const activeName = modes.find((m) => m.id === equipment.activeModeId)?.name
  const subtitle =
    modes.length === 0
      ? t('props.modes.empty', 'none — create below')
      : (activeName ?? format(t('props.modes.defined', '{n} defined'), { n: modes.length }))

  return (
    <PropertySection
      id="modes"
      title={t('props.modes.title', 'Operating modes')}
      subtitle={subtitle}
    >
      <DeviceModePicker equipment={equipment} />
    </PropertySection>
  )
}
