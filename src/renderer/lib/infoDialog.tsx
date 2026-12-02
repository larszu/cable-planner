// v7.9.22 — Promise-basierter Replacement für window.alert().
// Verwendet das gleiche Modal-Styling wie confirmDialog/promptDialog
// damit Info-Meldungen sich nicht aus dem dunklen Theme rausreißen.
//
//   await infoDialog('Datei gespeichert', { body: 'Pfad: …' })
//
// Optional kann `tone` auf 'info' | 'success' | 'warning' | 'error'
// gesetzt werden — dann wird das Icon + die Accent-Farbe angepasst.
//
// v7.9.45 — Mount-Lifecycle + Backdrop-Styles + Keyboard-Handler aus
// lib/modalRoot. Card-Style hat eigenen Border-Left-Accent, deshalb
// nicht 100% das MODAL_CARD-Style aus modalRoot.

import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, Check, Info, XCircle } from 'lucide-react'
import { useTranslation } from './i18n'
import { Icon } from '../components/shared/Icon'
import { Button } from '../components/shared/Button'
import { RueckfrageShell } from '../components/shared/RueckfrageShell'
import { RUECKFRAGE_TEXT, mountModal, useModalKeyboard } from './modalRoot'

export type InfoDialogTone = 'info' | 'success' | 'warning' | 'error'

export interface InfoDialogOptions {
  body?: string
  /** Body kann auch React-Content sein (z.B. <code>, Links). */
  bodyNode?: React.ReactNode
  okLabel?: string
  tone?: InfoDialogTone
}

// Der Ton steckt im Symbol vor dem Titel — Statusfarbe als Text-Klasse,
// nicht mehr als Rahmen und Knopffarbe (#1387: ein Knopf, ein Rahmen).
const TONE: Record<InfoDialogTone, { cls: string; icon: LucideIcon }> = {
  info: { cls: 'text-cp-accent', icon: Info },
  success: { cls: 'text-cp-ok', icon: Check },
  warning: { cls: 'text-cp-warn', icon: AlertTriangle },
  error: { cls: 'text-cp-danger', icon: XCircle },
}

export function infoDialog(title: string, options: InfoDialogOptions = {}): Promise<void> {
  return mountModal<void>((done) => (
    <InfoDialog title={title} options={options} onDone={() => done(undefined)} />
  ))
}

interface Props {
  title: string
  options: InfoDialogOptions
  onDone: () => void
}

const InfoDialog = ({ title, options, onDone }: Props) => {
  const t = useTranslation()
  const tone = TONE[options.tone ?? 'info']

  useModalKeyboard(onDone, onDone)

  return (
    <RueckfrageShell
      title={title}
      titleIcon={<Icon icon={tone.icon} size="md" className={tone.cls} />}
      onCancel={onDone}
      actions={
        <Button variant="primary" onClick={onDone} data-autofocus>
          {options.okLabel ?? t('common.ok', 'OK')}
        </Button>
      }
    >
      {(options.body || options.bodyNode) && (
        <div className={`${RUECKFRAGE_TEXT} break-words`}>{options.bodyNode ?? options.body}</div>
      )}
    </RueckfrageShell>
  )
}
