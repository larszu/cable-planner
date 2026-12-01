import { NotebookPen } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { Icon } from '../shared/Icon'
import { useTranslation } from '../../lib/i18n'
import { istOffen } from '../../types/notiz'

/** #1356 — oeffnet die Notizen; zeigt, wie viele noch offen sind. */
export const NotizenKnopf = () => {
  const t = useTranslation()
  const offen = useProjectStore((s) => (s.project.notizen ?? []).filter(istOffen).length)
  const oeffnen = useUiStore((s) => s.openNotizen)
  const isLight = useUiStore((s) => s.canvasTheme) === 'light'
  return (
    <button
      type="button"
      onClick={() => oeffnen()}
      title={t('notizen.open', 'Notes and defects on site — with photo, exchange as BCF')}
      className={`inline-flex h-7 items-center gap-1 rounded-cp-full border px-3 text-cp-xs transition ${
        isLight
          ? 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
          : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
      }`}
    >
      <Icon icon={NotebookPen} size="xs" />
      <span>{t('notizen.button', 'Notes')}</span>
      {offen > 0 && <span className="font-semibold text-cp-warn">{offen}</span>}
    </button>
  )
}
