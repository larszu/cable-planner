// Rigging im Plan-Check (#1407/#1408): Grenzwerte des Projekts und die
// Ausgaben (Rechenprotokoll, PyNite-Skript, Haengepunkt-CSV). Erscheint nur,
// wenn das Projekt Traversen oder Kettenzuege hat. Richtwert, keine Freigabe.
import { useMemo } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { useTranslation } from '../../lib/i18n'
import { downloadBlob } from '../../lib/downloadBlob'
import { APP_VERSION } from '../../lib/appInfo'
import { mitLedGewichten, haengepunktCsv, riggingZaehlung, STANDARD_GELB_SCHWELLE, STANDARD_DYNAMIKFAKTOR } from '../../lib/rigging'
import { RIGGING_QUERSCHNITTE } from '../../lib/riggingQuerschnitte'
import { riggingStatik, rechenprotokoll, protokollText, pyniteSkript, RICHTWERT_SATZ } from '../../lib/riggingStatik'
import { NumberInput } from '../shared/NumberInput'

const KNOPF = 'border border-cp-border bg-cp-surface-1 px-2 py-1 text-cp-xs hover:bg-cp-surface-2 disabled:opacity-40'

export const RiggingBereich = () => {
  const t = useTranslation()
  const objekte = useProjectStore((s) => s.project.raumObjekte)
  const ledWalls = useProjectStore((s) => s.project.ledWalls)
  const ledPanelTypes = useProjectStore((s) => s.project.ledPanelTypes)
  const grenzen = useProjectStore((s) => s.project.riggingGrenzen)
  const setGrenzen = useProjectStore((s) => s.setRiggingGrenzen)

  const relevant = !!objekte?.some((o) => o.typ === 'traverse' || o.typ === 'kettenzug')
  const mitLed = useMemo(
    () => (objekte ? mitLedGewichten(objekte, ledWalls, ledPanelTypes) : []),
    [objekte, ledWalls, ledPanelTypes],
  )
  const statik = useMemo(
    () => (relevant ? riggingStatik(mitLed, { querschnitte: RIGGING_QUERSCHNITTE, ...grenzen }) : undefined),
    [relevant, mitLed, grenzen],
  )
  if (!relevant || !statik) return null

  const gelb = grenzen?.gelbSchwelle ?? STANDARD_GELB_SCHWELLE
  const dyn = grenzen?.dynamikfaktor ?? STANDARD_DYNAMIKFAKTOR
  const protokoll = () => rechenprotokoll(mitLed, statik, { version: APP_VERSION })
  const z = riggingZaehlung(objekte ?? [])
  const hatStatik = statik.traeger.length > 0
  const setze = (neu: { gelbSchwelle?: number; dynamikfaktor?: number }) => {
    const gelbNeu = neu.gelbSchwelle ?? gelb
    const dynNeu = neu.dynamikfaktor ?? dyn
    setGrenzen({
      ...(gelbNeu !== STANDARD_GELB_SCHWELLE ? { gelbSchwelle: gelbNeu } : {}),
      ...(dynNeu !== STANDARD_DYNAMIKFAKTOR ? { dynamikfaktor: dynNeu } : {}),
    })
  }

  return (
    <section className="border-t border-cp-border-muted py-2 text-cp-xs" aria-label={t('rigging.title', 'Rigging')}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-cp-text-secondary">{t('rigging.title', 'Rigging')}</span>
        <label className="inline-flex items-center gap-1">
          {t('rigging.yellow', 'Yellow from (%)')}
          <NumberInput
            className="w-14 border border-cp-border bg-cp-surface-1 px-1 py-0.5"
            min={10} max={100} integer
            value={Math.round(gelb * 100)}
            onChange={(p) => setze({ gelbSchwelle: p / 100 })}
          />
        </label>
        <label className="inline-flex items-center gap-1">
          {t('rigging.dynamic', 'Dynamic factor')}
          <NumberInput
            className="w-14 border border-cp-border bg-cp-surface-1 px-1 py-0.5"
            min={1} max={3} step={0.05}
            value={dyn}
            onChange={(f) => setze({ dynamikfaktor: f })}
          />
        </label>
        <span className="text-cp-text-muted">
          {t('rigging.count', 'Trusses {tr} · hoists {kz} · dead hangs {dh} · bridles {br}')
            .replace('{tr}', String(z.traverse)).replace('{kz}', String(z.kettenzug)).replace('{dh}', String(z.deadhang)).replace('{br}', String(z.bridle))}
        </span>
        {grenzen && (
          <button type="button" className={KNOPF} onClick={() => setGrenzen(undefined)}>
            {t('rigging.reset', 'Back to 80 % / 1.2')}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={KNOPF} disabled={!hatStatik}
          onClick={() => downloadBlob('rigging-rechenprotokoll.txt', protokollText(protokoll()).join('\n'), 'text/plain')}>
          {t('rigging.protocolText', 'Calculation record (text)')}
        </button>
        <button type="button" className={KNOPF} disabled={!hatStatik}
          onClick={async () => {
            const { protokollPdf } = await import('../../lib/riggingProtokollPdf')
            downloadBlob('rigging-rechenprotokoll.pdf', await protokollPdf(protokoll()), 'application/pdf')
          }}>
          {t('rigging.protocolPdf', 'Calculation record (PDF)')}
        </button>
        <button type="button" className={KNOPF} disabled={!hatStatik}
          onClick={() => downloadBlob('rigging-pynite.py', statik.modelle.map((m) => pyniteSkript(m.modell)).join('\n\n'), 'text/x-python')}>
          {t('rigging.pynite', 'PyNite script')}
        </button>
        <button type="button" className={KNOPF}
          onClick={() => downloadBlob('haengepunkte.csv', haengepunktCsv(mitLed), 'text/csv')}>
          {t('rigging.csv', 'Hanging points (CSV)')}
        </button>
      </div>
      <p className="mt-1 text-cp-text-muted">
        {hatStatik
          ? RICHTWERT_SATZ
          : t('rigging.noStatics', 'The calculation record needs a truss with three or more hoists and a cross section.')}
      </p>
    </section>
  )
}
