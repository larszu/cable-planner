import { PanelHint } from '../shared/PanelHint'
import { useState } from 'react'
import { useTranslation } from '../../lib/i18n'
import { angebotLesen, pruefeAngebot, vorschlaege, type Angebot } from '../../lib/mietangebot'
import type { CostPlan } from '../../types/costLines'
import { toCsv } from '../../lib/csv'
import { downloadBlob } from '../../lib/downloadBlob'

type Position = Angebot & { tage: string; gesamt: number }
const feld = 'rounded-cp-control border border-[var(--cp-border)] bg-[var(--cp-surface-3)] p-1'
const knopf = 'rounded-cp-control border border-[var(--cp-border)] px-2 py-1 hover:bg-[var(--cp-surface-3)] disabled:opacity-50'
const betrag = (wert: number) => (wert / 100).toFixed(2)
const sicher = (text: string) => /^[=+@-]/.test(text.trimStart()) ? "'" + text : text

export function Mietangebot({ plan }: { plan: CostPlan }) {
  const t = useTranslation()
  const [text, setText] = useState('')
  const [tage, setTage] = useState('1')
  const [liest, setLiest] = useState(false)
  const [fehler, setFehler] = useState(false)
  const [entwurf, setEntwurf] = useState<Angebot[]>([])
  const [privat, setPrivat] = useState<Position[]>([])
  const summen = new Map<string, number>()
  for (const p of privat) summen.set(p.waehrung, (summen.get(p.waehrung) ?? 0) + p.gesamt)
  const name = t('analysis.cost.label', 'Label')
  const menge = t('quote.qty', 'Quantity')
  const preis = t('quote.price', 'Unit price')
  const waehrung = t('analysis.cost.currency', 'Currency')
  const tarif = t('quote.rate', 'Rate')
  const tag = t('quote.day', 'Per day')
  const fix = t('quote.fixed', 'Flat fee')
  const dauer = t('quote.days', 'Rental days')
  const quelle = t('quote.source', 'Source · page/line')
  const gesamt = t('quote.total', 'Total')
  const entfernen = t('analysis.cost.remove', 'Remove line')

  async function lesen(datei?: File) {
    setLiest(true)
    try {
      const liste = vorschlaege(datei ? await angebotLesen(datei) : [text], datei?.name ?? t('quote.paste', 'Pasted text'))
      setEntwurf(liste)
      setFehler(!liste.length)
    } catch {
      setFehler(true)
    } finally {
      setLiest(false)
    }
  }

  return (
    <details className="rounded-cp-control border border-[var(--cp-border)] p-2 text-cp-xs">
      <summary className="cursor-pointer font-semibold">{t('quote.title', 'Review a rental quote privately')}</summary>
      <PanelHint className="my-2" text={t('quote.hint', 'Leaving this tab clears the private calculation. Nothing is added to the project. Check the original for missing items and export confirmed lines before leaving.')} />
      {!entwurf.length && <fieldset disabled={liest} className="flex flex-wrap gap-2">
        <label>{t('quote.file', 'Select a PDF or TXT file (up to 10 MB)')}
          <input className="block" type="file" accept=".pdf,.txt" onChange={e => {
            const datei = e.target.files?.[0]
            if (datei) void lesen(datei)
            e.target.value = ''
          }} />
        </label>
        <textarea className={feld + ' w-full'} aria-label={t('quote.text', 'Quote text')} placeholder={t('quote.example', '2 x FX6 120 EUR/day')} value={text} onChange={e => setText(e.target.value)} />
        <button type="button" className={knopf} disabled={!text.trim()} onClick={() => void lesen()}>{t('quote.check', 'Review text')}</button>
      </fieldset>}
      {fehler && <div role="alert"><PanelHint text={t('quote.error', 'Could not extract any items. Check file size, use a text PDF of up to 50 pages or paste a shorter excerpt (up to 200 lines).')} /></div>}
      {entwurf.length > 0 && <>
        <label>{dauer} <input className={feld + ' w-16'} inputMode="numeric" value={tage} onChange={e => setTage(e.target.value)} /></label>
        {entwurf.map((a, i) => {
          const patch = (werte: Partial<Angebot>) => setEntwurf(entwurf.map(p => p === a ? { ...a, ...werte } : p))
          const weg = () => setEntwurf(entwurf.filter(p => p !== a))
          const { gesamt: wert, unsicher, fremd, differenz } = pruefeAngebot(a, tage, plan)
          return <fieldset key={i} className="my-2 space-y-1 border-t border-[var(--cp-border)] py-2">
            <legend className="break-all">{quelle} · {a.quelle}</legend>
            <p className="break-words">{a.original}</p>
            <div className="flex flex-wrap items-end gap-2">
              {([['name', name], ['menge', menge], ['preis', preis], ['waehrung', waehrung]] as const).map(([k, label]) =>
                <label key={k}>{label}<input className={feld + (k === 'name' ? ' block w-44' : ' block w-20')} value={a[k]}
                  onChange={e => patch({ [k]: k === 'waehrung' ? e.target.value.toUpperCase() : e.target.value })} /></label>)}
              <label>{tarif}<select className={feld + ' block'} value={a.tarif} onChange={e => patch({ tarif: e.target.value as Angebot['tarif'] })}>
                <option value="">—</option><option value="day">{tag}</option><option value="fixed">{fix}</option>
              </select></label>
              <strong>{wert === undefined ? '—' : betrag(wert) + ' ' + a.waehrung}</strong>
            </div>
            <div className="flex flex-wrap gap-2 text-amber-500">
              {unsicher && <span>{t('quote.uncertain', 'Check details and cost line match')}</span>}
              {fremd && <span>{t('quote.fx', 'Different currency, no conversion')}</span>}
              {differenz !== undefined && differenz !== 0 && <span>{t('quote.delta', 'Difference from estimate')} {betrag(differenz)} {a.waehrung}</span>}
            </div>
            <button type="button" className={knopf} disabled={wert === undefined} onClick={() => {
              if (wert === undefined) return
              setPrivat([...privat, { ...a, tage: a.tarif === 'day' ? tage : '1', gesamt: wert }])
              weg()
            }}>{t('quote.apply', 'Confirm for private calculation')}</button>
            <button type="button" className={knopf} onClick={weg}>{entfernen}</button>
          </fieldset>
        })}
        <button type="button" className={knopf} onClick={() => setEntwurf([])}>{t('quote.clear', 'Discard remaining suggestions')}</button>
      </>}
      {!!privat.length && <div className="mt-3 space-y-2">
        <strong>{t('quote.private', 'Private calculation')}</strong>
        {privat.map((p, i) => <p key={i} className="break-words">
          {p.name} · {p.menge} × {p.preis} {p.tarif === 'day' ? tag + ' × ' + p.tage : fix} = {betrag(p.gesamt)} {p.waehrung} · {p.quelle}{' '}
          <button type="button" className={knopf} onClick={() => setPrivat(privat.filter(o => o !== p))}>{entfernen}</button>
        </p>)}
        {[...summen].map(([code, sum]) => <p key={code}>{gesamt} {betrag(sum)} {code}</p>)}
        <button type="button" className={knopf} onClick={() => downloadBlob('rental.csv', toCsv(
          [name, menge, preis, waehrung, tarif, dauer, gesamt, quelle],
          privat.map(p => [sicher(p.name), p.menge, p.preis, p.waehrung, p.tarif === 'day' ? tag : fix, p.tage, betrag(p.gesamt), sicher(p.quelle)]),
        ), 'text/csv')}>{t('quote.csv', 'Export private CSV')}</button>
      </div>}
    </details>
  )
}
