import { useEffect, useMemo, useState } from 'react'
import { rechneAnschluss, type Ampel } from '../renderer/lib/anschlussRechner'
import {
  POWER_STANDARDS,
  POWER_SUPPLY_PRESETS,
  powerStandardById,
} from '../renderer/types/powerStandard'
import { formatRuntime, powerStationReading, POWER_STATION_HINWEIS } from '../renderer/lib/powerStation'
import { eingabeZuHash, hashZuEingabe, type StromEingabe } from './stromState'
import { format, uebersetzer } from './i18n'
import { sucheStromGeraete, type StromGeraet } from '../renderer/lib/stromSuche'

const t = uebersetzer()

const AMPEL_KLASSE: Record<Ampel, string> = {
  gruen: 'bg-emerald-500',
  gelb: 'bg-amber-500',
  rot: 'bg-red-500',
}

const feld =
  'min-h-[var(--ziel,32px)] rounded-cp-control border border-cp-border bg-cp-surface px-3 text-cp-text'

export const StromApp = () => {
  const [e, setE] = useState<StromEingabe>(() => hashZuEingabe(window.location.hash))
  const [kopiert, setKopiert] = useState(false)
  // Die Bibliothek ist gross: erst laden, wenn jemand sucht (eigener Chunk).
  const [bibliothek, setBibliothek] = useState<StromGeraet[] | null>(null)
  const [suche, setSuche] = useState('')
  const treffer = useMemo(() => (bibliothek ? sucheStromGeraete(bibliothek, suche) : []), [bibliothek, suche])
  const sucheLaden = () => {
    if (!bibliothek) void import('../renderer/lib/stromGeraete').then((m) => setBibliothek(m.stromGeraete()))
  }

  // Link teilen = aktuelle Adresse; der Hash traegt die Eingaben.
  useEffect(() => {
    window.history.replaceState(null, '', `#${eingabeZuHash(e)}`)
  }, [e])

  const std = powerStandardById(e.standard)!
  const katalog = POWER_SUPPLY_PRESETS[std.region]
  const supply = katalog.find((s) => s.id === e.supply) ?? katalog[0]

  const ergebnis = useMemo(() => {
    const devices = e.rows.flatMap((r, i) =>
      r.watts > 0
        ? Array.from({ length: r.count }, (_, k) => ({
            id: `${i}-${k}`,
            name: r.name || `#${i + 1}`,
            watts: r.watts,
          }))
        : [],
    )
    return rechneAnschluss(devices, supply, std.voltage, e.pf)
  }, [e.rows, e.pf, supply, std.voltage])

  const gesamt = ergebnis.perPhaseWatts.reduce((a, b) => a + b, 0)
  const akku = useMemo(
    () => (e.akkuWh > 0 ? powerStationReading({ energyWh: e.akkuWh, continuousW: e.akkuW }, gesamt) : undefined),
    [e.akkuWh, e.akkuW, gesamt],
  )
  const setRow = (i: number, patch: Partial<StromEingabe['rows'][number]>) =>
    setE({ ...e, rows: e.rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) })
  const satz: Record<Ampel, string> = {
    gruen: t('strom.green', 'Fits: under 80 % of the rated current.'),
    gelb: t('strom.yellow', 'Tight: 80 to 100 % of the rated current. Plan some reserve.'),
    rot: t('strom.red', 'Too much: above the rated current. Pick another supply or split the load.'),
  }

  return (
    <main className="mx-auto max-w-xl space-y-5 p-4 text-cp-text">
      <header>
        <h1 className="text-cp-xl font-semibold">{t('strom.title', 'Does it run on this supply?')}</h1>
        <p className="mt-1 text-cp-text-secondary">
          {t('strom.intro', 'Add devices, pick a supply, read the light. No account; the link carries your entries.')}
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          {t('strom.standard', 'Mains')}
          <select
            className={feld}
            value={e.standard}
            onChange={(ev) => {
              const s = powerStandardById(ev.target.value as StromEingabe['standard'])!
              setE({ ...e, standard: s.id, supply: POWER_SUPPLY_PRESETS[s.region][0].id })
            }}
          >
            {POWER_STANDARDS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {t('strom.supply', 'Supply')}
          <select className={feld} value={supply.id} onChange={(ev) => setE({ ...e, supply: ev.target.value })}>
            {katalog.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {t('strom.pf', 'Power factor')}
          <select className={feld} value={e.pf} onChange={(ev) => setE({ ...e, pf: Number(ev.target.value) })}>
            {[0.6, 0.7, 0.8, 0.9, 1].map((pf) => (
              <option key={pf} value={pf}>{pf.toFixed(1)}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">{t('strom.devices', 'Devices')}</h2>
        {e.rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input
              className={`${feld} min-w-0 flex-1`}
              aria-label={t('strom.name', 'Name')}
              placeholder={t('strom.name', 'Name')}
              value={r.name}
              onChange={(ev) => setRow(i, { name: ev.target.value })}
            />
            <input
              className={`${feld} w-20`}
              type="number"
              min={0}
              inputMode="numeric"
              aria-label={t('strom.watts', 'Watts')}
              placeholder="W"
              value={r.watts || ''}
              onChange={(ev) => setRow(i, { watts: Math.max(0, Number(ev.target.value) || 0) })}
            />
            <input
              className={`${feld} w-16`}
              type="number"
              min={1}
              inputMode="numeric"
              aria-label={t('strom.count', 'Count')}
              value={r.count}
              onChange={(ev) => setRow(i, { count: Math.max(1, Math.floor(Number(ev.target.value) || 1)) })}
            />
            <button
              type="button"
              className={feld}
              aria-label={t('strom.remove', 'Remove')}
              onClick={() => setE({ ...e, rows: e.rows.length > 1 ? e.rows.filter((_, k) => k !== i) : [{ name: '', watts: 0, count: 1 }] })}
            >
              ×
            </button>
          </div>
        ))}
        <div className="relative">
          <input
            className={`${feld} w-full`}
            type="search"
            aria-label={t('strom.library', 'Pick from the device library')}
            placeholder={t('strom.library', 'Pick from the device library')}
            value={suche}
            onFocus={sucheLaden}
            onChange={(ev) => {
              sucheLaden()
              setSuche(ev.target.value)
            }}
          />
          {suche.trim().length >= 2 && bibliothek && (
            <ul className="mt-1 divide-y divide-cp-border rounded-cp-control border border-cp-border bg-cp-surface" data-testid="strom-treffer">
              {treffer.length === 0 && (
                <li className="px-3 py-2 text-cp-sm text-cp-text-muted">
                  {t('strom.libraryNone', 'No device with a power rating found. Enter the watts yourself.')}
                </li>
              )}
              {treffer.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    className="flex min-h-[var(--ziel,32px)] w-full items-center justify-between gap-3 px-3 text-left"
                    onClick={() => {
                      const leer = e.rows.length === 1 && !e.rows[0].name && !e.rows[0].watts
                      const neu = { name: g.name, watts: g.watts, count: 1 }
                      setE({ ...e, rows: leer ? [neu] : [...e.rows, neu] })
                      setSuche('')
                    }}
                  >
                    <span className="truncate">{g.name}</span>
                    <span className="font-mono text-cp-sm text-cp-text-secondary">{g.watts} W</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          className={feld}
          onClick={() => setE({ ...e, rows: [...e.rows, { name: '', watts: 0, count: 1 }] })}
        >
          {t('strom.add', 'Add device')}
        </button>
      </section>

      <section className="space-y-3 rounded-cp-card border border-cp-border bg-cp-surface p-4" aria-live="polite">
        <div className="flex items-center gap-3">
          <span className={`h-4 w-4 rounded-cp-full ${AMPEL_KLASSE[ergebnis.ampel]}`} aria-hidden />
          <span>{satz[ergebnis.ampel]}</span>
        </div>
        <div className="font-mono text-cp-sm text-cp-text-secondary">
          {t('strom.total', 'Total')}: {Math.round(gesamt)} W
        </div>
        {ergebnis.perPhaseAmps.map((a, i) => (
          <div key={i}>
            <div className="flex justify-between font-mono text-cp-sm">
              <span>{ergebnis.perPhaseAmps.length > 1 ? `L${i + 1}` : t('strom.load', 'Load')}</span>
              <span>
                {format('{a} A / {n} A', { a: a.toFixed(1), n: supply.perPhaseAmps })} ·{' '}
                {Math.round(ergebnis.perPhaseAnteil[i] * 100)} %
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-cp-s bg-cp-surface-2">
              <div
                className={`h-full ${AMPEL_KLASSE[ergebnis.ampel]}`}
                style={{ width: `${Math.min(100, ergebnis.perPhaseAnteil[i] * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-cp-card border border-cp-border bg-cp-surface p-4" aria-live="polite">
        <h2 className="font-semibold">{t('strom.battery', 'Battery runtime')}</h2>
        <p className="text-cp-sm text-cp-text-secondary">
          {t('strom.batteryIntro', 'Optional: enter a power station to see how long it runs the devices above.')}
        </p>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1">
            {t('strom.wh', 'Energy (Wh)')}
            <input
              className={feld}
              type="number"
              min={0}
              inputMode="numeric"
              value={e.akkuWh || ''}
              onChange={(ev) => setE({ ...e, akkuWh: Math.max(0, Number(ev.target.value) || 0) })}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            {t('strom.contW', 'Continuous (W)')}
            <input
              className={feld}
              type="number"
              min={0}
              inputMode="numeric"
              value={e.akkuW || ''}
              onChange={(ev) => setE({ ...e, akkuW: Math.max(0, Number(ev.target.value) || 0) })}
            />
          </label>
        </div>
        {akku && (
          <>
            <div className="flex items-center gap-3">
              <span
                className={`h-4 w-4 rounded-cp-full ${AMPEL_KLASSE[{ green: 'gruen', yellow: 'gelb', red: 'rot' }[akku.ampel] as Ampel]}`}
                aria-hidden
              />
              <span>
                {akku.runtimeMin !== undefined
                  ? `${t('strom.runtime', 'Runtime')}: ${formatRuntime(akku.runtimeMin)}`
                  : t('strom.noLoad', 'Enter a load to see the runtime.')}
              </span>
            </div>
            {e.akkuW > 0 && akku.ampel !== 'green' && (
              <p className="text-cp-sm">
                {akku.ampel === 'red'
                  ? t('strom.stationRed', 'Above the continuous rating: the station trips before the battery is empty.')
                  : t('strom.stationYellow', 'Close to the continuous rating. Plan some reserve.')}
              </p>
            )}
          </>
        )}
        <p className="text-cp-sm text-cp-text-muted">
          {t('strom.batteryHint', POWER_STATION_HINWEIS)}
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={feld}
          onClick={() => {
            void navigator.clipboard?.writeText(window.location.href).then(() => setKopiert(true))
          }}
        >
          {kopiert ? t('strom.copied', 'Link copied') : t('strom.copy', 'Copy link')}
        </button>
        <a className={`${feld} inline-flex items-center`} href="./">
          {t('strom.planner', 'Keep planning in Cable Planner')}
        </a>
      </div>

      <p className="text-cp-sm text-cp-text-muted">
        {t(
          'strom.limits',
          'Not included: inrush currents, harmonics, cable length and voltage drop, upstream protection. The Cable Planner covers those in a project.',
        )}
      </p>
    </main>
  )
}
