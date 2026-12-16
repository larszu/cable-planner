/**
 * #1458 — Kabelweg des Kabels: welchem gezeichneten Weg es folgt, dessen
 * Zuschlag, und woher die Laenge stammt. Gezeichnet werden die Stuetzpunkte
 * im 3D-Plan am Kabel (#1190); hier wird so ein Verlauf als Weg gespeichert,
 * damit weitere Kabel ihm folgen koennen. Hinweise, keine Sperren.
 */
import { v4 as uuidv4 } from 'uuid'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { useTranslation } from '../../lib/i18n'
import { kabelwegVon, laengenHerkunft } from '../../lib/kabelweg'
import type { Cable, Kabelweg } from '../../types/cable'

export const KabelwegSection = ({ cable }: { cable: Cable }) => {
  const t = useTranslation()
  const wege = useProjectStore((s) => s.project.kabelwege)
  const setKabelwege = useProjectStore((s) => s.setKabelwege)
  const updateCable = useProjectStore((s) => s.updateCable)
  const weg = kabelwegVon(cable, wege)
  const herkunft = laengenHerkunft(cable, wege)
  const hinweis = {
    weg: t('cable.route.src.route', 'Length from a drawn cable route plus allowance.'),
    fuehrung: t('cable.route.src.own', 'Length from this cable\u2019s own support points.'),
    schaltbild: t(
      'cable.route.src.diagram',
      'Length estimated from the diagram: a lower bound without a drawn cable route.',
    ),
  }[herkunft]

  const aendern = (patch: Partial<Kabelweg>) =>
    weg && setKabelwege((wege ?? []).map((w) => (w.id === weg.id ? { ...w, ...patch } : w)))
  const zahl = (v: string) => (v === '' ? undefined : Math.max(0, Number(v) || 0))

  const speichern = () => {
    if (!cable.fuehrung3d?.length) return
    const w: Kabelweg = {
      id: uuidv4(),
      name: cable.cableNumber || cable.name || t('cable.route.defaultName', 'Cable route'),
      punkte: cable.fuehrung3d.map((p) => ({ ...p })),
    }
    setKabelwege([...(wege ?? []), w])
    updateCable(cable.id, { kabelwegId: w.id, fuehrung3d: undefined })
  }

  return (
    <div className="space-y-2" data-testid="kabelweg-section">
      <label className="block">
        <span className="mb-1 block text-cp-text-secondary">{t('cable.route.field', 'Cable route')}</span>
        <select
          value={cable.kabelwegId ?? ''}
          onChange={(e) => updateCable(cable.id, { kabelwegId: e.target.value || undefined })}
          className="w-full border border-cp-border bg-cp-surface-1 p-2"
        >
          <option value="">{t('cable.route.none', 'none')}</option>
          {(wege ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      {weg && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-cp-text-muted">{t('cable.route.allowPct', 'Allowance (%)')}</span>
            <input
              type="number"
              min={0}
              value={weg.zuschlagProzent ?? ''}
              onChange={(e) => aendern({ zuschlagProzent: zahl(e.target.value) })}
              className="w-full border border-cp-border bg-cp-surface-1 p-2"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-cp-text-muted">{t('cable.route.allowM', 'Allowance (m)')}</span>
            <input
              type="number"
              min={0}
              step={0.5}
              value={weg.zuschlagM ?? ''}
              onChange={(e) => aendern({ zuschlagM: zahl(e.target.value) })}
              className="w-full border border-cp-border bg-cp-surface-1 p-2"
            />
          </label>
        </div>
      )}
      {cable.fuehrung3d?.length ? (
        <button type="button" onClick={speichern} className="border border-cp-border px-2 py-1 text-cp-text-secondary">
          {t('cable.route.save', 'Save support points as cable route')}
        </button>
      ) : null}
      {!cable.wireless && <p className="text-cp-text-muted">{hinweis}</p>}
    </div>
  )
}
