// Schlanke Seitenansicht einer Traverse (#1408): Kettenzuege nach oben mit
// Last und Auslastung (Ampel), Einzellasten als Pfeile, Biegelinie ueberhoeht.
// Richtwert, keine Freigabe.
import { useTranslation } from '../../lib/i18n'
import type { Seitenansicht } from '../../lib/traversenAnsicht'

const FARBE = { ok: 'var(--cp-ok)', gelb: 'var(--cp-warn)', rot: 'var(--cp-danger)', unbekannt: 'var(--cp-text-muted)' } as const
const B = 640
const RAND = 36
const OBEN = 34
const TRAVERSE_Y_MIN = 70

export const TraversenSeitenansicht = ({ ansicht }: { ansicht: Seitenansicht }) => {
  const t = useTranslation()
  const L = Math.max(ansicht.laengeM, 0.1)
  const sx = (B - 2 * RAND) / L
  const maxH = Math.max(0.5, ...ansicht.zuege.map((z) => z.hoeheM))
  const hPx = Math.min(110, Math.max(TRAVERSE_Y_MIN - 30, maxH * 40))
  const yT = OBEN + hPx
  // Ueberhoehung so, dass die groesste Durchbiegung hoechstens 18 px zeigt
  const maxD = Math.max(1e-6, ...ansicht.biegelinie.map((p) => Math.abs(p.durchM)))
  const ueber = Math.min(200, 18 / (maxD * sx))
  const X = (x: number) => RAND + x * sx
  const linie = ansicht.biegelinie.map((p) => `${X(p.x)},${yT + p.durchM * sx * ueber}`).join(' ')
  const hoehe = yT + 70
  const min = ansicht.mindestens ? ` ${t('rigging.view.atLeast', '(at least)')}` : ''
  return (
    <figure className="m-0">
      <figcaption className="mb-1 text-cp-text-secondary">
        {ansicht.name} · {ansicht.laengeM.toFixed(1)} m · {t('rigging.view.deflection', 'Deflection')} {ansicht.maxDurchbiegungMm} mm
        {' '}({t('rigging.view.exaggerated', 'drawn {n}x').replace('{n}', String(Math.round(ueber)))})
      </figcaption>
      <svg viewBox={`0 0 ${B} ${hoehe}`} className="w-full max-w-[640px]" role="img"
        aria-label={`${t('rigging.view.title', 'Side view')}: ${ansicht.name}`}>
        <line x1={RAND - 8} x2={B - RAND + 8} y1={OBEN} y2={OBEN} stroke="var(--cp-border)" strokeDasharray="4 3" />
        <polyline points={linie} fill="none" stroke="var(--cp-text-secondary)" strokeWidth={5} strokeLinecap="round" />
        {ansicht.zuege.map((z) => (
          <g key={z.id} data-testid={`ansicht-zug-${z.id}`}>
            <line x1={X(z.x)} x2={X(z.x)} y1={OBEN} y2={yT} stroke={FARBE[z.ampel]} strokeWidth={2}
              strokeDasharray={z.ausgefallen ? '3 3' : undefined} />
            <text x={X(z.x)} y={OBEN - 6} textAnchor="middle" fontSize={11} fill={FARBE[z.ampel]}>
              {z.ausgefallen ? t('rigging.view.slack', 'slack') : `${Math.round(z.kg)} kg${z.auslastung !== undefined ? ` · ${Math.round(z.auslastung * 100)} %` : ''}`}
            </text>
          </g>
        ))}
        {ansicht.lasten.map((l) => (
          <g key={l.x} data-testid="ansicht-last">
            <line x1={X(l.x)} x2={X(l.x)} y1={yT + 8} y2={yT + 36} stroke="var(--cp-text-muted)" />
            <polygon points={`${X(l.x) - 4},${yT + 31} ${X(l.x) + 4},${yT + 31} ${X(l.x)},${yT + 38}`} fill="var(--cp-text-muted)" />
            <text x={X(l.x)} y={yT + 52} textAnchor="middle" fontSize={10} fill="var(--cp-text-muted)">{Math.round(l.kg)} kg</text>
          </g>
        ))}
      </svg>
      <figcaption className="text-cp-text-muted">
        {t('rigging.view.note', 'Hoist load{min} and utilisation incl. dynamic factor; the beam deflection is exaggerated. Guide value, not a release.').replace('{min}', min)}
      </figcaption>
    </figure>
  )
}
