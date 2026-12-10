import { useState } from 'react'
import { useTranslation } from './i18n'
import { Button } from '../components/shared/Button'
import { RueckfrageShell } from '../components/shared/RueckfrageShell'
import { RUECKFRAGE_TEXT, mountModal, useModalKeyboard } from './modalRoot'

/**
 * ADR-005 — was mit einem `.avplan`-Slot geschieht, den diese App nicht kennt.
 *
 * Bis hierher galt das schlechteste der drei Verhalten: die Datei wurde
 * angenommen und der fremde Slot weggeworfen. Weder bewahrt noch verweigert
 * noch gemeldet — alle drei Auswege aus Regel 3 verfehlt.
 *
 * Jetzt: laden, fragen, und den Slot belegen lassen. Die drei Antworten sind
 * nicht gleichwertig und sollen es auch nicht sein —
 *
 *   - `keep` ist die Vorauswahl und die einzige, die nichts entscheidet: der
 *     Slot wandert unveraendert ins Projektfile und steht beim naechsten
 *     Export wieder in der Datei.
 *   - `assign` ist die eigentliche Belegung: der fremde Inhalt wird als eine
 *     der bekannten Domaenen uebernommen. Das ist eine Behauptung des
 *     NUTZERS ueber fremde Daten, keine der App — deshalb nur auf
 *     ausdrueckliche Wahl und nur in einen Slot, der leer ist.
 *   - `discard` wirft weg, aber sichtbar. Der Unterschied zum alten Verhalten
 *     ist nicht das Ergebnis, sondern dass jemand es wollte.
 */
export type UnknownSlotAction =
  | { kind: 'keep' }
  | { kind: 'assign'; target: string }
  | { kind: 'discard' }

export type UnknownSlotDecisions = Record<string, UnknownSlotAction>

export function unknownDomainsDialog(
  slots: string[],
  /** Bekannte Slots, die in dieser Datei leer sind — nur die sind belegbar. */
  freeTargets: string[],
): Promise<UnknownSlotDecisions | null> {
  return mountModal<UnknownSlotDecisions | null>((done) => (
    <UnknownDomainsDialog slots={slots} freeTargets={freeTargets} onDone={done} />
  ))
}

interface Props {
  slots: string[]
  freeTargets: string[]
  onDone: (value: UnknownSlotDecisions | null) => void
}

const UnknownDomainsDialog = ({ slots, freeTargets, onDone }: Props) => {
  const t = useTranslation()
  const [decisions, setDecisions] = useState<UnknownSlotDecisions>(() =>
    Object.fromEntries(slots.map((slot) => [slot, { kind: 'keep' } as UnknownSlotAction])),
  )

  // Abbrechen heisst hier NICHT „verwerfen": wer den Dialog wegklickt, hat
  // nichts entschieden, und die vorsichtige Lesart davon ist „alles behalten".
  const cancel = () => onDone(null)
  useModalKeyboard(cancel, () => onDone(decisions))

  const set = (slot: string, action: UnknownSlotAction) =>
    setDecisions((prev) => ({ ...prev, [slot]: action }))

  const radio = 'flex items-center gap-1.5 text-cp-xs'
  return (
    <RueckfrageShell
      title={t('avplan.unknown.title', 'This file contains unknown sections')}
      onCancel={cancel}
      maxWidth="lg"
      actions={
        <>
          <Button onClick={cancel}>{t('avplan.unknown.keepAll', 'Carry all through')}</Button>
          <Button variant="primary" onClick={() => onDone(decisions)} data-autofocus>
            {t('common.ok', 'OK')}
          </Button>
        </>
      }
    >
      <div className={`${RUECKFRAGE_TEXT} mb-3`}>
        {t(
          'avplan.unknown.body',
          'The file carries sections this app does not know — probably from a newer build or another trade. By default they are carried through unchanged and will be in the file again on the next export.',
        )}
      </div>

      <div className="grid gap-2.5">
        {slots.map((slot) => {
          const decision = decisions[slot]
          return (
            <div key={slot} className="grid gap-1.5 rounded-cp-control border border-cp-border p-2.5">
              <div className="font-mono text-cp-sm font-semibold">{slot}</div>
              <label className={radio}>
                <input
                  type="radio"
                  name={`slot-${slot}`}
                  checked={decision.kind === 'keep'}
                  onChange={() => set(slot, { kind: 'keep' })}
                />
                {t('avplan.unknown.keep', 'Carry through (unchanged, preserved on export)')}
              </label>

              {freeTargets.length > 0 && (
                <label className={radio}>
                  <input
                    type="radio"
                    name={`slot-${slot}`}
                    checked={decision.kind === 'assign'}
                    onChange={() => set(slot, { kind: 'assign', target: freeTargets[0] })}
                  />
                  {t('avplan.unknown.assign', 'Take over as')}
                  <select
                    disabled={decision.kind !== 'assign'}
                    value={decision.kind === 'assign' ? decision.target : freeTargets[0]}
                    onChange={(e) => set(slot, { kind: 'assign', target: e.target.value })}
                    className="rounded-cp-s border border-cp-border bg-cp-surface-3 text-cp-xs text-cp-text"
                  >
                    {freeTargets.map((target) => (
                      <option key={target} value={target}>
                        {target}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className={radio}>
                <input
                  type="radio"
                  name={`slot-${slot}`}
                  checked={decision.kind === 'discard'}
                  onChange={() => set(slot, { kind: 'discard' })}
                />
                {t('avplan.unknown.discard', 'Discard')}
              </label>
            </div>
          )
        })}
      </div>

      {freeTargets.length === 0 && (
        <p className="mt-3 text-cp-xs text-cp-text-muted">
          {t(
            'avplan.unknown.noTargets',
            'No known section is free — taking over is therefore not offered.',
          )}
        </p>
      )}
    </RueckfrageShell>
  )
}
