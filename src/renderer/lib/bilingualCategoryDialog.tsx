import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from './i18n'
import { useUiStore } from '../store/uiStore'
import { Button } from '../components/shared/Button'
import { RueckfrageShell } from '../components/shared/RueckfrageShell'
import { RUECKFRAGE_FELD, mountModal } from './modalRoot'

/**
 * #309 — Bilinguale Kategorie-Eingabe. Statt zwei nacheinander
 * geöffneten promptDialogs (zu klick-lastig) ein einziger Dialog mit
 * zwei Feldern. Das Feld der aktiven UI-Sprache ist vorbefüllt mit
 * dem evtl. übergebenen `current`-Wert; das andere bleibt leer.
 *
 * Resolution-Vertrag:
 *   - User cancelt → resolves `null`
 *   - Beide Felder leer → `null` (wie cancel)
 *   - Sonst → { de, en, canonical } wobei `canonical` der nicht-leere
 *     Wert in der UI-Sprache ist (oder das nicht-leere Gegenfeld als
 *     Fallback). Damit landet die Eingabe in `knownCategories[]` in
 *     der Sprache in der der User gerade gearbeitet hat — Bestands-
 *     Verhalten bleibt erhalten.
 */
export interface BilingualCategoryResult {
  de: string
  en: string
  canonical: string
}

export function bilingualCategoryDialog(
  title: string,
  initial?: { de?: string; en?: string },
): Promise<BilingualCategoryResult | null> {
  return mountModal<BilingualCategoryResult | null>((done) => (
    <BilingualCategoryPrompt title={title} initial={initial} onDone={done} />
  ))
}

interface Props {
  title: string
  initial?: { de?: string; en?: string }
  onDone: (value: BilingualCategoryResult | null) => void
}

const BilingualCategoryPrompt = ({ title, initial, onDone }: Props) => {
  const t = useTranslation()
  const lang = useUiStore((s) => s.language)
  const [de, setDe] = useState(initial?.de ?? '')
  const [en, setEn] = useState(initial?.en ?? '')
  const firstInputRef = useRef<HTMLInputElement>(null)
  const secondInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    firstInputRef.current?.focus()
    firstInputRef.current?.select()
  }, [])

  const submit = () => {
    const deTrim = de.trim()
    const enTrim = en.trim()
    if (!deTrim && !enTrim) {
      onDone(null)
      return
    }
    // Canonical = die UI-Sprache des Users (falls leer, das andere Feld).
    const canonical =
      lang === 'de' ? deTrim || enTrim : enTrim || deTrim
    onDone({ de: deTrim, en: enTrim, canonical })
  }

  // In der aktiven UI-Sprache ist das Feld weiter oben, damit der User
  // direkt tippen kann, ohne zwischen den Inputs springen zu müssen.
  const fields: {
    key: 'de' | 'en'
    label: string
    placeholder: string
    value: string
    set: (v: string) => void
    ref?: React.RefObject<HTMLInputElement | null>
  }[] = (
    lang === 'de'
      ? [
          { key: 'de', label: t('category.bilingual.de', 'German'), placeholder: 'z. B. Kamera', value: de, set: setDe, ref: firstInputRef },
          { key: 'en', label: t('category.bilingual.en', 'English'), placeholder: 'e.g. Camera', value: en, set: setEn, ref: secondInputRef },
        ]
      : [
          { key: 'en', label: t('category.bilingual.en', 'English'), placeholder: 'e.g. Camera', value: en, set: setEn, ref: firstInputRef },
          { key: 'de', label: t('category.bilingual.de', 'German'), placeholder: 'z. B. Kamera', value: de, set: setDe, ref: secondInputRef },
        ]
  )

  const formId = useId()

  // Enter schickt ab (Knopf mit `form=`), Esc schliesst ueber den Rahmen.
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
        <div className="mb-2.5 text-cp-xs leading-snug text-cp-text-muted">
          {t(
            'category.bilingual.hint',
            'Fill in both languages — when switching the UI language the matching label is shown. Leaving one empty is fine; the display falls back to the other language then.',
          )}
        </div>
        {fields.map((field, idx) => (
          <label key={field.key} className={`block ${idx === 0 ? 'mb-2' : ''}`}>
            <div className="mb-1 text-cp-xs text-cp-text-muted">{field.label}</div>
            <input
              ref={field.ref}
              data-autofocus={idx === 0 ? '' : undefined}
              value={field.value}
              onChange={(e) => field.set(e.target.value)}
              placeholder={field.placeholder}
              className={RUECKFRAGE_FELD}
            />
          </label>
        ))}
      </form>
    </RueckfrageShell>
  )
}
