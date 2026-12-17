// Werkzeuge am gewaehlten Raumobjekt (#1409): Einrasten als Beziehung (ein
// Vorschlag, nie still) und Masse tippbar. Alles optional; ohne Eingabe bleibt
// das Objekt, wie es ist.
import { useT } from './i18n'
import { useProjectStore } from '../../store/projectStore'
import { NumberInput } from '../shared/NumberInput'
import { ausrasten, einrasten, einrastVorschlag, masseAendern, masseZuruecksetzen } from '../../lib/raumEinrasten'
import { standardGroesse } from '../../lib/zoomSicht'

const KNOPF = 'border border-cp-border bg-cp-surface-1 px-2 py-1 text-cp-xs hover:bg-cp-surface-2 disabled:opacity-40'
const FELD = 'w-16 border border-cp-border bg-cp-surface-1 px-1 py-0.5 text-cp-xs'

export function Raumwerkzeuge({ objektId }: { objektId: string }) {
  const { t, format } = useT()
  const objekte = useProjectStore((s) => s.project.raumObjekte) ?? []
  const setObjekte = useProjectStore((s) => s.setRaumObjekte)
  const o = objekte.find((x) => x.id === objektId)
  if (!o) return null
  const vorschlag = o.traegerId ? undefined : einrastVorschlag(objekte, o.id)
  const traeger = o.traegerId ? objekte.find((x) => x.id === o.traegerId) : undefined
  const [b, h, tiefe] = standardGroesse(o)
  const m = o.masse ?? { breiteM: b, hoeheM: h, tiefeM: tiefe }
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      {traeger && (
        <>
          <span className="leise">{format(t('geb.snap.on', 'Attached to {name}'), { name: traeger.name })}</span>
          <button type="button" className={KNOPF} onClick={() => setObjekte(ausrasten(objekte, o.id))}>
            {t('geb.snap.release', 'Detach (keep position)')}
          </button>
        </>
      )}
      {vorschlag && (
        <button type="button" className={KNOPF} onClick={() => setObjekte(einrasten(objekte, o.id, vorschlag))}>
          {format(t('geb.snap.suggest', 'Snap to {name} ({cm} cm away)'), { name: vorschlag.traegerName, cm: Math.round(vorschlag.abstandM * 100) })}
        </button>
      )}
      <span className="leise">{t('geb.dim.title', 'Size (m)')}</span>
      {([['breiteM', t('geb.dim.w', 'W'), m.breiteM], ['tiefeM', t('geb.dim.d', 'D'), m.tiefeM], ['hoeheM', t('geb.dim.h', 'H'), m.hoeheM]] as const).map(([k, label, wert]) => (
        <label key={k} className="inline-flex items-center gap-1">
          {label}
          <NumberInput className={FELD} min={0.01} max={100} step={0.05} value={wert}
            onChange={(n) => setObjekte(masseAendern(objekte, o.id, { [k]: n }))} />
        </label>
      ))}
      {o.masse && (
        <button type="button" className={KNOPF} onClick={() => setObjekte(masseZuruecksetzen(objekte, o.id))}>
          {t('geb.dim.reset', 'Default size')}
        </button>
      )}
    </div>
  )
}
