// Die portierten Sichten rufen `useT()` wie im lz-facility-planner; dahinter
// steht das Woerterbuch des cable-planners (Schluessel mit Praefix `geb.`).
import { useTranslation } from '../../lib/i18n'
import { useUiStore } from '../../store/uiStore'
import { format, type Uebersetzen } from '../../haus/quelle'

export type { Uebersetzen }

export const locale = (sprache: string): string => (sprache === 'de' ? 'de-DE' : 'en-GB')

export function useT() {
  const uebersetze = useTranslation()
  const sprache = useUiStore((s) => s.language)
  const t: Uebersetzen = (key, en) => uebersetze(key, en)
  return { t, format, sprache }
}
