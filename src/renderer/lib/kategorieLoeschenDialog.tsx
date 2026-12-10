import { useState } from 'react'
import { format, useTranslation } from './i18n'
import { Button } from '../components/shared/Button'
import { RueckfrageShell } from '../components/shared/RueckfrageShell'
import { RUECKFRAGE_TEXT, mountModal, useModalKeyboard } from './modalRoot'

/**
 * #1273 — Kategorie loeschen, in der noch Geraete liegen.
 *
 * Gefragt wird, was mit den Geraeten geschieht: mitloeschen oder ohne
 * Kategorie unten im Pool behalten. Vorgewaehlt ist BEHALTEN — wer nicht
 * hinsieht und Enter drueckt, verliert keine Vorlage. Eine leere Kategorie
 * fragt der Aufrufer mit dem einfachen `confirmDialog`.
 */
export type KategorieLoeschenWahl = 'behalten' | 'mitloeschen'

export function kategorieLoeschenDialog(name: string, anzahl: number): Promise<KategorieLoeschenWahl | null> {
  return mountModal<KategorieLoeschenWahl | null>((done) => (
    <KategorieLoeschenDialog name={name} anzahl={anzahl} onDone={done} />
  ))
}

const KategorieLoeschenDialog = ({
  name,
  anzahl,
  onDone,
}: {
  name: string
  anzahl: number
  onDone: (wahl: KategorieLoeschenWahl | null) => void
}) => {
  const t = useTranslation()
  const [wahl, setWahl] = useState<KategorieLoeschenWahl>('behalten')
  useModalKeyboard(() => onDone(null), () => onDone(wahl))
  const option = (wert: KategorieLoeschenWahl, text: string) => (
    <label className="mb-2 flex cursor-pointer items-center gap-2 text-cp-sm">
      <input type="radio" name="kategorie-loeschen" checked={wahl === wert} onChange={() => setWahl(wert)} />
      {text}
    </label>
  )
  return (
    <RueckfrageShell
      title={format(t('library.deleteCategory.title', 'Delete category "{name}"?'), { name })}
      onCancel={() => onDone(null)}
      actions={
        <>
          <Button onClick={() => onDone(null)}>{t('common.cancel', 'Cancel')}</Button>
          <Button variant="danger" onClick={() => onDone(wahl)} data-autofocus>
            {t('library.deleteCategory.ok', 'Delete category')}
          </Button>
        </>
      }
    >
      <p className={`${RUECKFRAGE_TEXT} mb-3`}>
        {anzahl === 1
          ? t('library.deleteCategory.bodyOne', 'One device is still in this category.')
          : format(t('library.deleteCategory.bodyMany', '{n} devices are still in this category.'), { n: anzahl })}
      </p>
      {option('behalten', t('library.deleteCategory.keep', 'Keep the devices, listed without a category'))}
      {option('mitloeschen', t('library.deleteCategory.deleteDevices', 'Delete the devices too'))}
    </RueckfrageShell>
  )
}
