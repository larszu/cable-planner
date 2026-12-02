import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Icon } from '../shared/Icon'
import { useTranslation } from '../../lib/i18n'
import { openPanelPopout } from '../../lib/panelPopout'
import { SettingsBody } from './SettingsBody'
import { ModalShell } from '../shared/ModalShell'

interface SettingsDialogProps {
  open: boolean
  onClose: () => void
  /** Tab, der beim Öffnen aktiv ist (z. B. 'sync' von der StatusBar aus). */
  initialSection?: string
}

// #1387 — der Rahmen ist ModalShell wie bei jedem Dialog: Titel (der Name des
// Reiters) links, Auslagern und X rechts. Der Hintergrund schliesst ohne
// Rueckfrage (B-44): jede Einstellung ist beim Umlegen schon geschrieben.
export const SettingsDialog = ({ open, onClose, initialSection }: SettingsDialogProps) => {
  const t = useTranslation()
  const [titel, setTitel] = useState('')

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={titel || t('settings.section', 'Settings')}
      maxWidth="4xl"
      // v7.9.2 — feste Hoehe statt max-h, damit das Fenster nicht je Reiter
      // springt; gescrollt wird im Reiter.
      heightClass="h-[85vh]"
      draggableKey="cable-planner:modal-pos:settings"
      scrollBody={false}
      bodyClassName="flex min-h-0 flex-col sm:flex-row"
      headerActions={
        // #427 — In ein separates OS-Fenster auslagern (weiterer Monitor).
        <button
          type="button"
          onClick={() => {
            openPanelPopout('settings')
            onClose()
          }}
          title={t('panel.popoutTitle', 'Open in a separate window (other monitor)')}
          aria-label={t('panel.popout', 'Pop out')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-cp-full text-cp-text-muted hover:bg-cp-surface-2 hover:text-cp-accent"
        >
          <Icon icon={ExternalLink} size="sm" />
        </button>
      }
    >
      <SettingsBody onClose={onClose} initialSection={initialSection} onTitel={setTitel} />
    </ModalShell>
  )
}
