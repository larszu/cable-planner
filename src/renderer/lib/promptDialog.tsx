import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from './i18n'
import { Button } from '../components/shared/Button'
import { RueckfrageShell } from '../components/shared/RueckfrageShell'
import { RUECKFRAGE_FELD, mountModal } from './modalRoot'

/**
 * Promise-based replacement for window.prompt(). Electron disables the native
 * window.prompt() (it just returns null without showing anything), which is
 * why every "+ Neue Kategorie…" / rename action did nothing in production.
 * Mounts a one-shot modal, resolves with the trimmed string or null on cancel.
 *
 * v7.9.45 — Mount-Lifecycle + Backdrop-/Card-/Button-Styles aus lib/modalRoot.
 */
export function promptDialog(title: string, defaultValue = ''): Promise<string | null> {
  return mountModal<string | null>((done) => (
    <PromptDialog title={title} defaultValue={defaultValue} onDone={done} />
  ))
}

interface Props {
  title: string
  defaultValue: string
  onDone: (value: string | null) => void
}

const PromptDialog = ({ title, defaultValue, onDone }: Props) => {
  const [value, setValue] = useState(defaultValue)
  const inputRef = useRef<HTMLInputElement>(null)
  const t = useTranslation()

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const submit = () => {
    const trimmed = value.trim()
    onDone(trimmed.length > 0 ? trimmed : null)
  }

  const formId = useId()

  // Enter schickt das Formular ab (Knopf mit `form=`), Esc schliesst ueber
  // den Rahmen — dafuer braucht es keinen eigenen Tastenhoerer.
  return (
    <RueckfrageShell
      title={title}
      onCancel={() => onDone(null)}
      actions={
        <>
          <Button onClick={() => onDone(null)}>{t('common.cancel', 'Cancel')}</Button>
          <Button type="submit" form={formId} variant="primary">
            {t('common.ok', 'OK')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <input
          ref={inputRef}
          data-autofocus
          aria-label={title}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className={RUECKFRAGE_FELD}
        />
      </form>
    </RueckfrageShell>
  )
}
