/**
 * #1458 — Kabelwege ohne Kabel anlegen und pflegen. Ein Weg ist eine Polylinie
 * mit Hoehe je Stuetzpunkt; er darf existieren, bevor ein Kabel ihm folgt
 * (Traverse, Steigleitung, Kanal). Kabel waehlen ihn spaeter am Kabel.
 * Hinweise, keine Sperren: ein Weg ohne Punkte oder ohne Kabel ist erlaubt.
 */
import { v4 as uuidv4 } from 'uuid'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { useTranslation } from '../../lib/i18n'
import type { Fuehrungspunkt, Kabelweg } from '../../types/cable'

const zahl = (v: string, vorgabe = 0) => (v === '' ? vorgabe : Number(v) || 0)

export const KabelwegeVerwaltung = () => {
  const t = useTranslation()
  const wege = useProjectStore((s) => s.project.kabelwege) ?? []
  const cables = useProjectStore((s) => s.project.cables)
  const setKabelwege = useProjectStore((s) => s.setKabelwege)

  const aendern = (id: string, patch: Partial<Kabelweg>) =>
    setKabelwege(wege.map((w) => (w.id === id ? { ...w, ...patch } : w)))
  const punktAendern = (w: Kabelweg, i: number, patch: Partial<Fuehrungspunkt>) =>
    aendern(w.id, { punkte: w.punkte.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const neu = () =>
    setKabelwege([
      ...wege,
      { id: uuidv4(), name: `${t('cable.route.defaultName', 'Cable route')} ${wege.length + 1}`, punkte: [] },
    ])
  const eingabe = 'w-full border border-cp-border bg-cp-surface-1 p-1'

  return (
    <section className="space-y-2" data-testid="kabelwege-verwaltung">
      <div className="flex items-center justify-between">
        <h3 className="text-cp-xs font-semibold text-cp-text-secondary">
          {t('cable.route.manage', 'Cable routes')}
        </h3>
        <button
          type="button"
          onClick={neu}
          data-testid="kabelweg-neu"
          className="border border-cp-border px-2 py-1 text-cp-xs text-cp-text-secondary hover:text-cp-text"
        >
          {t('cable.route.new', 'New cable route')}
        </button>
      </div>
      <p className="text-cp-xs text-cp-text-muted">
        {t(
          'cable.route.manageHint',
          'A route can exist before any cable follows it. Pick it in the cable properties; the length then comes from the route plus its allowance.',
        )}
      </p>
      {wege.map((w) => {
        const n = cables.filter((c) => c.kabelwegId === w.id).length
        return (
          <div key={w.id} className="space-y-1 border border-cp-border p-2 text-cp-xs" data-testid="kabelweg-zeile">
            <div className="flex items-center gap-2">
              <input
                value={w.name}
                onChange={(e) => aendern(w.id, { name: e.target.value })}
                aria-label={t('cable.route.name', 'Route name')}
                className={eingabe}
              />
              <span className="whitespace-nowrap text-cp-text-muted">
                {n === 1
                  ? t('cable.route.used1', '1 cable')
                  : t('cable.route.usedN', '{n} cables').replace('{n}', String(n))}
              </span>
              <button
                type="button"
                onClick={() => setKabelwege(wege.filter((x) => x.id !== w.id))}
                className="border border-cp-border px-2 py-1 text-cp-text-secondary"
              >
                {t('cable.route.delete', 'Delete')}
              </button>
            </div>
            {n > 0 && (
              <p className="text-cp-text-muted">
                {t('cable.route.deleteHint', 'Cables on this route fall back to the diagram estimate when it is deleted.')}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label>
                <span className="block text-cp-text-muted">{t('cable.route.allowPct', 'Allowance (%)')}</span>
                <input
                  type="number"
                  min={0}
                  value={w.zuschlagProzent ?? ''}
                  onChange={(e) => aendern(w.id, { zuschlagProzent: e.target.value === '' ? undefined : Math.max(0, zahl(e.target.value)) })}
                  className={eingabe}
                />
              </label>
              <label>
                <span className="block text-cp-text-muted">{t('cable.route.allowM', 'Allowance (m)')}</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={w.zuschlagM ?? ''}
                  onChange={(e) => aendern(w.id, { zuschlagM: e.target.value === '' ? undefined : Math.max(0, zahl(e.target.value)) })}
                  className={eingabe}
                />
              </label>
            </div>
            {w.punkte.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1">
                <input type="number" value={p.x} aria-label="x" onChange={(e) => punktAendern(w, i, { x: zahl(e.target.value) })} className={eingabe} />
                <input type="number" value={p.y} aria-label="y" onChange={(e) => punktAendern(w, i, { y: zahl(e.target.value) })} className={eingabe} />
                <input
                  type="number"
                  step={0.1}
                  value={p.hoeheM}
                  aria-label={t('cable.route.height', 'Height (m)')}
                  onChange={(e) => punktAendern(w, i, { hoeheM: zahl(e.target.value) })}
                  className={eingabe}
                />
                <button
                  type="button"
                  aria-label={t('cable.route.removePoint', 'Remove point')}
                  onClick={() => aendern(w.id, { punkte: w.punkte.filter((_, j) => j !== i) })}
                  className="border border-cp-border px-2 text-cp-text-secondary"
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                const l = w.punkte[w.punkte.length - 1]
                aendern(w.id, { punkte: [...w.punkte, { x: (l?.x ?? 0) + 100, y: l?.y ?? 0, hoeheM: l?.hoeheM ?? 2.5 }] })
              }}
              className="border border-cp-border px-2 py-1 text-cp-text-secondary"
            >
              {t('cable.route.addPoint', 'Add support point')}
            </button>
            {w.punkte.length === 0 && (
              <p className="text-cp-text-muted">
                {t('cable.route.noPoints', 'No support points yet: cables on this route keep the diagram estimate.')}
              </p>
            )}
          </div>
        )
      })}
    </section>
  )
}
