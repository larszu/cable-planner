import { useTranslation } from './i18n'
import { Button } from '../components/shared/Button'
import { RueckfrageShell } from '../components/shared/RueckfrageShell'
import { RUECKFRAGE_TEXT, mountModal, useModalKeyboard } from './modalRoot'

/**
 * Promise-based replacement for window.confirm(). Matches `promptDialog`
 * pattern: mounts a one-shot React modal, resolves with `true` on OK,
 * `false` on cancel/Escape/backdrop. Lets every dialog look consistent
 * (instead of a native window.confirm popup that breaks the dark theme)
 * and keeps the call sites short:
 *
 *   if (!(await confirmDialog('Wirklich löschen?'))) return
 *
 * v7.9.45 — Mount-Lifecycle + Backdrop-/Card-/Button-Styles + Keyboard-
 * Handler kommen aus lib/modalRoot. Vorher waren sie in jeder der drei
 * Dialog-Dateien dupliziert.
 */
export interface ConfirmDialogOptions {
  /** Body paragraph below the title. Optional. */
  body?: string
  /** Custom OK button label. Default "OK". */
  okLabel?: string
  /** Custom cancel button label. Default "Abbrechen". */
  cancelLabel?: string
  /**
   * Render the OK button as a danger button instead of the primary one. Use for destructive actions
   * (delete, overwrite, etc.). Default: false.
   */
  destructive?: boolean
}

export function confirmDialog(
  title: string,
  options: ConfirmDialogOptions = {},
): Promise<boolean> {
  return mountModal<boolean>((done) => (
    <ConfirmDialog title={title} options={options} onDone={done} />
  ))
}

interface Props {
  title: string
  options: ConfirmDialogOptions
  onDone: (value: boolean) => void
}

const ConfirmDialog = ({ title, options, onDone }: Props) => {
  const t = useTranslation()

  useModalKeyboard(
    () => onDone(false),
    () => onDone(true),
  )

  return (
    <RueckfrageShell
      title={title}
      onCancel={() => onDone(false)}
      actions={
        <>
          <Button onClick={() => onDone(false)}>{options.cancelLabel ?? t('common.cancel', 'Cancel')}</Button>
          <Button
            variant={options.destructive ? 'danger' : 'primary'}
            onClick={() => onDone(true)}
            data-autofocus
          >
            {options.okLabel ?? t('common.ok', 'OK')}
          </Button>
        </>
      }
    >
      {options.body && <p className={RUECKFRAGE_TEXT}>{options.body}</p>}
    </RueckfrageShell>
  )
}
