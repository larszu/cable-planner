import { SlidersHorizontal } from 'lucide-react'
import { useTranslation } from '../../../lib/i18n'
import { steuerTeile, type SteuerTeil } from '../../../lib/geraetSteuerung'
import { useUiStore } from '../../../store/uiStore'
import { Icon } from '../../shared/Icon'
import { ProEtikett } from '../../shared/ProSchloss'
import type { EquipmentItem } from '../../../types/equipment'

/**
 * #1420 — der eine Knopf, der von den Eigenschaften in die Steuerung am Geraet
 * fuehrt. Die Live-Abschnitte (Kamerakopf, Green-GO live, Testbild, Live-Bild
 * der Streams) stehen nicht mehr hier, sondern dort; die Zeile nennt, was es
 * dort gibt, damit niemand sie in der Leiste sucht.
 */
export const SteuernZeile = ({ equipment }: { equipment: EquipmentItem }) => {
  const t = useTranslation()
  const teile = steuerTeile(equipment)
  if (teile.length === 0) return null
  const name: Record<SteuerTeil, string> = {
    kamera: t('steuerung.teil.kamera', 'camera head'),
    greengo: t('steuerung.teil.greengo', 'Green-GO live'),
    testbild: t('steuerung.teil.testbild', 'test pattern'),
    stream: t('steuerung.teil.stream', 'live picture'),
  }
  return (
    <div className="flex items-center gap-2 rounded-cp-control border border-cp-border bg-cp-surface-1 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 text-cp-sm font-semibold text-cp-text-secondary">
          {t('steuerung.title', 'Control at the device')}
          <ProEtikett funktion="geraetesteuerung" />
        </div>
        <div className="truncate text-cp-xs text-cp-text-muted">{teile.map((x) => name[x]).join(' · ')}</div>
      </div>
      <button
        type="button"
        data-testid="steuern"
        onClick={() => useUiStore.getState().openInnenansicht(equipment.id, 'steuerung')}
        className="inline-flex shrink-0 items-center gap-1 rounded-cp-control bg-cp-accent px-3 py-1 text-cp-xs font-medium text-cp-accent-text hover:bg-cp-accent-hover"
      >
        <Icon icon={SlidersHorizontal} size="xs" />
        {t('steuerung.open', 'Control')}
      </button>
    </div>
  )
}
