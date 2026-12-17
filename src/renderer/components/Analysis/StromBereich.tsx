// Strom-Summen im Plan-Check (#1409): je Quelle und Phase, fehlende Leistung
// heisst „mindestens“. Der Phasenausgleich ist nur ein Vorschlag (Diff) und
// aendert nichts. Erscheint nur, wenn Raumobjekte mit Geraet vorkommen.
import { useMemo } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { useTranslation, format } from '../../lib/i18n'
import { phasenVorschlag, stromSummen } from '../../lib/raumPlaetze'

const kw = (w: number) => `${(w / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} kW`

export const StromBereich = () => {
  const t = useTranslation()
  const objekte = useProjectStore((s) => s.project.raumObjekte)
  const equipment = useProjectStore((s) => s.project.equipment)
  const summen = useMemo(() => (objekte ? stromSummen(objekte, equipment) : []), [objekte, equipment])
  const vorschlaege = useMemo(
    () => summen.map((s) => ({ s, v: objekte ? phasenVorschlag(objekte, equipment, s.quelleId) : [] })),
    [summen, objekte, equipment],
  )
  if (summen.length === 0) return null
  const name = (id: string) => equipment.find((e) => e.id === id)?.name ?? id

  return (
    <section className="border-t border-cp-border-muted py-2 text-cp-xs" aria-label={t('power.sums.title', 'Power per source')}>
      <span className="font-semibold text-cp-text-secondary">{t('power.sums.title', 'Power per source')}</span>
      <ul className="mt-1 space-y-1">
        {vorschlaege.map(({ s, v }) => (
          <li key={s.quelleId ?? 'ohne'}>
            <span className="text-cp-text-secondary">{s.quelleName ?? t('power.sums.noSource', 'No source')}: </span>
            {(['L1', 'L2', 'L3', 'ohne'] as const).map((p) => (
              <span key={p} className="mr-2">
                {p === 'ohne' ? t('power.sums.noPhase', 'no phase') : p} {kw(s.phasen[p])}
              </span>
            ))}
            <strong>
              {s.ohneLeistung > 0
                ? format(t('power.sums.atLeast', 'at least {kw} ({n} without wattage)'), { kw: kw(s.gesamtW), n: s.ohneLeistung })
                : kw(s.gesamtW)}
            </strong>
            {v.length > 0 && (
              <p className="text-cp-text-muted">
                {t('power.sums.proposal', 'Suggestion (not applied):')}{' '}
                {v.map((x) => `${name(x.equipmentId)} → L${x.phase}`).join(', ')}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
