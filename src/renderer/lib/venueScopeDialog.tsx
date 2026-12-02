import { useTranslation } from './i18n'
import { Button } from '../components/shared/Button'
import { RueckfrageShell } from '../components/shared/RueckfrageShell'
import { RUECKFRAGE_TEXT, mountModal, useModalKeyboard } from './modalRoot'
import type { TemplateScope } from './templateScope'

/**
 * BEDARF 91 — die Frage, die beim Speichern einer Vorlage gestellt wird.
 *
 * Dieselbe Bauform und dieselbe Begruendung wie `credentialChoiceDialog`
 * (Design-Frage 5): am einzelnen Vorgang fragen statt pauschal entscheiden,
 * weil beide Pauschalen einen echten Preis haben.
 *
 * Immer strippen kostet genau das, was der Bedarf will — „the most valuable
 * document in the role is the one least likely to exist": die Antworten des
 * Hauses waeren beim naechsten Mal wieder weg, und jemand fragt zum zweiten
 * Mal dieselbe IT-Abteilung.
 *
 * Immer mitgeben bringt die Genehmigungen der Halle A in eine Vorlage, mit
 * der jemand im Kongresszentrum arbeitet. Die Zeilen sehen dort aus wie
 * Auskunft, und niemand fragt nach.
 *
 * GEFRAGT WIRD NUR, WENN ETWAS DRANHAENGT. `venueBoundCount` entscheidet das
 * beim Aufrufer. Eine Rueckfrage, die meistens „nichts dabei" bedeutet, wird
 * zur Klickgewohnheit — und dann liest sie niemand mehr an dem einen Tag, an
 * dem sie zaehlt.
 */
export function venueScopeDialog(
  /** Wie viele ortsgebundene Angaben dranhaengen — steht im Text. */
  count: number,
  /** Der Ort, um den es geht. Leer, wenn das Projekt keinen nennt. */
  venue: string,
): Promise<TemplateScope | null> {
  return mountModal<TemplateScope | null>((done) => (
    <VenueScopeDialog count={count} venue={venue} onDone={done} />
  ))
}

interface Props {
  count: number
  venue: string
  onDone: (value: TemplateScope | null) => void
}

const VenueScopeDialog = ({ count, venue, onDone }: Props) => {
  const t = useTranslation()
  // Escape bricht ab und speichert gar nichts. „Ich habe nicht geantwortet"
  // ist kein Grund, die Antworten eines Hauses weiterzureichen.
  useModalKeyboard(() => onDone(null))

  return (
    <RueckfrageShell
      title={t('tplScope.title', 'Bind this template to the venue?')}
      onCancel={() => onDone(null)}
      maxWidth="lg"
      actions={
        <>
          <Button onClick={() => onDone(null)}>{t('common.cancel', 'Cancel')}</Button>
          <Button onClick={() => onDone('venue')}>{t('tplScope.venue', 'For this venue')}</Button>
          <Button variant="primary" onClick={() => onDone('neutral')} data-autofocus>
            {t('tplScope.neutral', 'Neutral (shape only)')}
          </Button>
        </>
      }
    >
      <div className={RUECKFRAGE_TEXT}>
        {t(
          'tplScope.body',
          '{n} venue-bound entries hang on this project \u2014 the venue IT answers and the address{venue}. A neutral template leaves them out; a venue template takes them along and remembers which venue they apply to.',
        )
          .replace('{n}', String(count))
          .replace('{venue}', venue ? ` (${venue})` : '')}
      </div>
    </RueckfrageShell>
  )
}
