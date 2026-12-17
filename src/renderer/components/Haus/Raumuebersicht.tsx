// Inventar-Abgleich und Planreife (#1409), leise: eine Zeile je Quelle und ein
// kleiner Ring je Raum. Kein Punktestand, nichts sperrt.
import { useMemo } from 'react'
import { useT } from './i18n'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { useProjectStore } from '../../store/projectStore'
import { inventarJeQuelle, planreife } from '../../lib/raumPlaetze'

const Ring = ({ anteil }: { anteil: number }) => {
  const r = 7
  const u = 2 * Math.PI * r
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r={r} fill="none" stroke="var(--cp-border)" strokeWidth="2.5" />
      <circle cx="9" cy="9" r={r} fill="none" stroke="var(--cp-ok)" strokeWidth="2.5"
        strokeDasharray={`${u * anteil} ${u}`} transform="rotate(-90 9 9)" />
    </svg>
  )
}

export function Raumuebersicht() {
  const { t, format } = useT()
  const objekte = useProjectStore((s) => s.project.raumObjekte)
  const raeume = useGebaeudeStore((s) => s.gebaeude.raeume)
  const inventar = useMemo(() => inventarJeQuelle(objekte ?? []), [objekte])
  const reife = useMemo(() => planreife(objekte ?? []), [objekte])
  if (inventar.length === 0 && reife.length === 0) return null
  const quellen = new Map<string, number>()
  for (const z of inventar) quellen.set(z.quelle, (quellen.get(z.quelle) ?? 0) + z.menge + z.zubehoer)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-cp-xs" aria-label={t('geb.over.title', 'Inventory and plan maturity')}>
      {[...quellen.entries()].map(([quelle, n]) => (
        <span key={quelle} className="leise">
          {format(t('geb.over.source', '{quelle}: {n} items'), {
            quelle: quelle === 'unbekannt' ? t('geb.over.unknown', 'source unknown') : quelle, n,
          })}
        </span>
      ))}
      {reife.map((p) => {
        const name = raeume.find((r) => r.id === p.raumId)?.name ?? p.raumId
        return (
          <span key={p.raumId} className="inline-flex items-center gap-1 leise"
            title={t('geb.over.ringHint', 'Share of objects with a known weight')}>
            <Ring anteil={p.anteil} />
            {format(t('geb.over.ready', '{name}: {pct} % weights known'), { name, pct: Math.round(p.anteil * 100) })}
          </span>
        )
      })}
    </div>
  )
}
