// ───────────────────────────────────────────────────────────────────────────
// Die Ansicht des Hauses (#1374, facility#25): Etagen, Raeume, Verteiler und
// Hausstrecken in 3D. Die Szene rechnet `haus/hausSzene.ts`; gezeichnet wird
// in `Rack/Haus3D`, hinter der Lazy-Grenze (three.js bleibt aus dem
// Haupt-Chunk).
// ───────────────────────────────────────────────────────────────────────────
import { Suspense, useMemo } from 'react'
import { lazyMitWiederholung } from '../../lib/lazyMitWiederholung'
import { useT } from './i18n'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { hausSzene } from '../../haus/hausSzene'

const Haus3D = lazyMitWiederholung(() => import('../Rack/Haus3D').then((m) => ({ default: m.Haus3D })))

export function Hausansicht() {
  const { t, format } = useT()
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const szene = useMemo(() => hausSzene(gebaeude), [gebaeude])
  if (gebaeude.raeume.length === 0) {
    return <p className="leise">{t('geb.view.empty', 'No rooms yet. Add rooms under "Rooms" and they appear here.')}</p>
  }
  const geschaetzt = szene.raeume.filter((r) => r.lageAngenommen).length
  const ohneEtage = szene.raeume.filter((r) => r.etageFehlt).length
  return (
    <div className="flex h-full min-h-[28rem] flex-col gap-2">
      {(geschaetzt > 0 || ohneEtage > 0) && (
        <p className="leise" role="note">
          {format(
            t(
              'geb.view.assumed',
              '{n} rooms have no position and are lined up schematically (grey); {m} have no floor and stand below the building.',
            ),
            { n: geschaetzt, m: ohneEtage },
          )}
        </p>
      )}
      <div className="min-h-[26rem] flex-1 rounded-cp-card border border-cp-border">
        <Suspense fallback={null}>
          <Haus3D szene={szene} />
        </Suspense>
      </div>
    </div>
  )
}
