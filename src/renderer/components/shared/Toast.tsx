/**
 * Der Hinweis aus `lib/toast.ts`, unten mittig ueber allem (`--cp-z-toast`).
 * Text links, die eine Aktion und das Schliessen-X rechts. Ein Klick auf die
 * Aktion fuehrt sie aus und schliesst den Hinweis.
 */
import { X } from 'lucide-react'
import { useToast } from '../../lib/toast'
import { useTranslation } from '../../lib/i18n'
import { Button } from './Button'
import { Icon } from './Icon'

export const Toast = () => {
  const t = useTranslation()
  const eintrag = useToast((s) => s.eintrag)
  const schliessen = useToast((s) => s.schliessen)
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 flex justify-center px-4"
      style={{ zIndex: 'var(--cp-z-toast)' }}
    >
      {eintrag && (
        <div className="pointer-events-auto flex max-w-xl items-center gap-3 rounded-cp-card border border-cp-border bg-cp-surface-raised py-2 pl-4 pr-2 text-cp-sm text-cp-text shadow-cp-3">
          <span className="min-w-0 flex-1">{eintrag.text}</span>
          {eintrag.aktion && (
            <Button
              variant="primary"
              onClick={() => {
                schliessen(eintrag.id)
                eintrag.aktion!.onClick()
              }}
            >
              {eintrag.aktion.label}
            </Button>
          )}
          <button
            type="button"
            onClick={() => schliessen(eintrag.id)}
            aria-label={t('common.close', 'Close')}
            className="rounded-cp-control p-1 text-cp-text-muted hover:bg-cp-surface-2 hover:text-cp-text"
          >
            <Icon icon={X} size="sm" />
          </button>
        </div>
      )}
    </div>
  )
}
