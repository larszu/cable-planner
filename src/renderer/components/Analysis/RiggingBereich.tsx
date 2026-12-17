// Rigging im Plan-Check (#1407/#1408): Grenzwerte des Projekts und die
// Ausgaben (Rechenprotokoll, PyNite-Skript, Haengepunkt-CSV). Erscheint nur,
// wenn das Projekt Traversen oder Kettenzuege hat. Richtwert, keine Freigabe.
import { useMemo, useState } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { useTranslation } from '../../lib/i18n'
import { downloadBlob } from '../../lib/downloadBlob'
import { APP_VERSION } from '../../lib/appInfo'
import { mitLedGewichten, haengepunktCsv, riggingZaehlung, STANDARD_GELB_SCHWELLE, STANDARD_DYNAMIKFAKTOR } from '../../lib/rigging'
import { kabelLast, KABEL_LAST_ANNAHME } from '../../lib/kabelLast'
import { RIGGING_QUERSCHNITTE } from '../../lib/riggingQuerschnitte'
import { riggingStatik, rechenprotokoll, protokollText, pyniteSkript, RICHTWERT_SATZ } from '../../lib/riggingStatik'
import { TraversenSeitenansicht } from './TraversenSeitenansicht'
import { seitenansichten } from '../../lib/traversenAnsicht'
import { NumberInput } from '../shared/NumberInput'
import { buildLabelCsv } from '../../lib/labelPrinterCsv'
import { anschlagZaehlung, bridleDaten, bridleSvg, einmessEtiketten, lastenUmhaengen, motorkabelZaehlung } from '../../lib/riggingListen'

const KNOPF = 'border border-cp-border bg-cp-surface-1 px-2 py-1 text-cp-xs hover:bg-cp-surface-2 disabled:opacity-40'

export const RiggingBereich = () => {
  const t = useTranslation()
  const objekte = useProjectStore((s) => s.project.raumObjekte)
  const cables = useProjectStore((s) => s.project.cables)
  const ledWalls = useProjectStore((s) => s.project.ledWalls)
  const ledPanelTypes = useProjectStore((s) => s.project.ledPanelTypes)
  const grenzen = useProjectStore((s) => s.project.riggingGrenzen)
  const setGrenzen = useProjectStore((s) => s.setRiggingGrenzen)
  const setObjekte = useProjectStore((s) => s.setRaumObjekte)
  const [von, setVon] = useState('')
  const [nach, setNach] = useState('')

  const relevant = !!objekte?.some((o) => o.typ === 'traverse' || o.typ === 'kettenzug')
  const mitLed = useMemo(
    () => (objekte ? mitLedGewichten(objekte, ledWalls, ledPanelTypes) : []),
    [objekte, ledWalls, ledPanelTypes],
  )
  const kabelGewicht = useMemo(() => kabelLast(objekte ?? [], cables), [objekte, cables])
  const statik = useMemo(
    () => (relevant ? riggingStatik(mitLed, { querschnitte: RIGGING_QUERSCHNITTE, kabelKg: kabelGewicht.kabelKg, ...grenzen }) : undefined),
    [relevant, mitLed, grenzen, kabelGewicht],
  )
  const ansichten = useMemo(() => (statik ? seitenansichten(statik) : []), [statik])
  if (!relevant || !statik) return null

  const gelb = grenzen?.gelbSchwelle ?? STANDARD_GELB_SCHWELLE
  const dyn = grenzen?.dynamikfaktor ?? STANDARD_DYNAMIKFAKTOR
  const protokoll = () => rechenprotokoll(mitLed, statik, { version: APP_VERSION })
  const z = riggingZaehlung(objekte ?? [])
  const hatStatik = statik.traeger.length > 0
  const traversen = (objekte ?? []).filter((o) => o.typ === 'traverse')
  const kabel = motorkabelZaehlung(objekte ?? [])
  const anschlag = anschlagZaehlung(objekte ?? [])
  const bridles = bridleDaten(mitLed)
  const unbekannt = t('rigging.unknown', 'unknown')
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
      {ansichten.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-cp-text-secondary">{t('rigging.view.title', 'Side view')}</summary>
          <div className="mt-1 flex flex-col gap-3">
            {ansichten.map((a) => <TraversenSeitenansicht key={a.traegerId} ansicht={a} />)}
          </div>
        </details>
      )}
      <p className="mt-1 text-cp-text-muted">
        {t('rigging.motorCables', 'Motor cables')}:{' '}
        {kabel.length === 0 ? '0' : kabel.map((k) => `${k.anzahl} \u00d7 ${k.laengeM !== undefined ? `${k.laengeM} m` : unbekannt}`).join(', ')}
        {anschlag.length > 0 && (
          <>
            {' \u00b7 '}{t('rigging.rigMaterial', 'Rigging material')}:{' '}
            {anschlag.map((a) => `${a.anzahl} \u00d7 ${a.art}${a.wllKg !== undefined ? ` ${a.wllKg} kg` : ''}`).join(', ')}
          </>
        )}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={KNOPF} onClick={() => {
          const f = buildLabelCsv(einmessEtiketten(mitLed), 'generic')
          downloadBlob(`einmessetiketten.${f.ext}`, f.body, f.mime)
        }}>
          {t('rigging.labels', 'Survey labels (CSV)')}
        </button>
        {bridles.map((b) => (
          <button key={b.id} type="button" className={KNOPF} onClick={() => downloadBlob(`bridle-${b.name || b.id}.svg`, bridleSvg(b), 'image/svg+xml')}>
            {t('rigging.bridleDrawing', 'Bridle drawing')}: {b.name || b.id}
          </button>
        ))}
        {traversen.length > 1 && (
          <>
            <select className="border border-cp-border bg-cp-surface-1 px-1 py-0.5" value={von} aria-label={t('rigging.swapFrom', 'Loads from truss')} onChange={(e) => setVon(e.target.value)}>
              <option value="">{t('rigging.swapFrom', 'Loads from truss')}</option>
              {traversen.map((x) => <option key={x.id} value={x.id}>{x.name || x.id}</option>)}
            </select>
            <select className="border border-cp-border bg-cp-surface-1 px-1 py-0.5" value={nach} aria-label={t('rigging.swapTo', 'to truss')} onChange={(e) => setNach(e.target.value)}>
              <option value="">{t('rigging.swapTo', 'to truss')}</option>
              {traversen.filter((x) => x.id !== von).map((x) => <option key={x.id} value={x.id}>{x.name || x.id}</option>)}
            </select>
            <button type="button" className={KNOPF} disabled={!von || !nach}
              onClick={() => { setObjekte(lastenUmhaengen(objekte ?? [], von, nach)); setVon(''); setNach('') }}>
              {t('rigging.swap', 'Move loads')}
            </button>
          </>
        )}
      </div>
      {(Object.keys(kabelGewicht.kabelKg).length > 0 || kabelGewicht.ohneGewicht > 0) && (
        <p className="mt-1 text-cp-text-muted" title={KABEL_LAST_ANNAHME}>
          {t('rigging.cableLoad', 'Cable load in the sums: {kg} kg (guide value); {n} cables without length or weight are not counted.')
            .replace('{kg}', String(Math.round(Object.values(kabelGewicht.kabelKg).reduce((a, b) => a + b, 0) * 10) / 10))
            .replace('{n}', String(kabelGewicht.ohneGewicht))}
        </p>
      )}
      <p className="mt-1 text-cp-text-muted">
        {hatStatik
          ? RICHTWERT_SATZ
          : t('rigging.noStatics', 'The calculation record needs a truss with three or more hoists and a cross section.')}
      </p>
    </section>
  )
}
