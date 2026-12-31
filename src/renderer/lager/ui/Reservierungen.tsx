import { PanelHint } from '../../components/shared/PanelHint'
import { useState } from 'react'
import { useTranslation } from '../../lib/i18n'
import { STORAGE_KEYS } from '../../lib/storageKeys'
import { useProjectStore } from '../../store/projectStore'
import { useInventoryStore } from '../store/inventoryStore'
import { useCheckoutStore } from '../store/checkoutStore'
import { planBedarf, pruefeBestand, termin, type Reservierung } from '../lib/reservierungen'

const feld = 'border border-cp-border bg-cp-surface-3 p-1'
const knopf = feld + ' disabled:opacity-50 hover:bg-cp-surface-2'
const key = STORAGE_KEYS.reservations

function laden(): Reservierung[] | undefined {
  try {
    const daten = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(daten) && daten.every(b => b && typeof b.projekt === 'string' &&
      Number.isFinite(b.start) && Number.isFinite(b.ende) && b.mengen && Array.isArray(b.ausgaben) &&
      ['pending', 'confirmed', 'cancelled'].includes(b.status))) return daten
  } catch { return undefined }
}

function lokal(ms: number) {
  const d = new Date(ms)
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function Reservierungen() {
  const t = useTranslation()
  const plan = useProjectStore(s => s.project)
  const items = useInventoryStore(s => s.items)
  const units = useInventoryStore(s => s.units)
  const records = useCheckoutStore(s => s.records)
  const [liste, setListe] = useState(laden)
  const [jetzt] = useState(Date.now)
  const id = plan.metadata.projectId ?? ''
  const alt = liste?.find(b => b.projekt === id && b.status !== 'cancelled')
  const [start, setStart] = useState(plan.metadata.eventStart ?? (alt ? lokal(alt.start).slice(0, 10) : ''))
  const [ende, setEnde] = useState(plan.metadata.eventEnd ?? (alt ? lokal(alt.ende - 1).slice(0, 10) : ''))
  const [ab, setAb] = useState(alt ? lokal(alt.start) : '')
  const [bis, setBis] = useState(alt ? lokal(alt.ende) : '')
  const [wahl, setWahl] = useState<Record<string, string>>(alt?.zuordnung ?? {})
  const [ausgaben, setAusgaben] = useState(alt?.ausgaben ?? [])
  const [fehler, setFehler] = useState(false)
  const zeit = termin(start, ende, ab, bis)
  const bedarf = planBedarf(plan, items)
  const zuordnung: Record<string, string> = {}
  const mengen: Record<string, number> = Object.create(null)
  for (const d of bedarf) {
    const artikel = wahl[d.key] ?? d.vorschlag
    if (!items.some(i => i.id === artikel)) continue
    zuordnung[d.key] = artikel
    mengen[artikel] = (mengen[artikel] ?? 0) + d.menge
  }
  const komplett = bedarf.length > 0 && Object.keys(zuordnung).length === bedarf.length
  const zeilen = zeit && liste ? pruefeBestand(zeit, id, mengen, items, units, liste, records, ausgaben, jetzt) : []
  const offen = t('reserve.pending', 'Pending reservation')
  const fest = t('reserve.confirmed', 'Confirmed')
  const stornieren = t('reserve.cancel', 'Cancel reservation')

  function speichern(status: Reservierung['status']) {
    if (!liste || !id) return
    const neu = liste.filter(b => b.projekt !== id)
    if (status !== 'cancelled' && zeit && komplett) {
      neu.push({ ...zeit, projekt: id, name: plan.metadata.name, status, mengen, zuordnung, ausgaben })
    } else if (status !== 'cancelled') return
    try {
      if (JSON.stringify(laden()) !== JSON.stringify(liste)) return setFehler(true)
      localStorage.setItem(key, JSON.stringify(neu))
      setListe(neu)
      setFehler(false)
    } catch { setFehler(true) }
  }

  return <section className="space-y-2 border border-cp-border p-2 text-cp-xs">
    <strong>{t('reserve.title', 'Availability by production')}</strong>
    <PanelHint text={t('reserve.hint', 'Local to this warehouse. Check suggested matches. Saving replaces the reservation for this project. Without times, both dates count in full. Equipment is free at the return time.')} />
    {(!liste || fehler) && <p role="alert">{t('reserve.storage', 'Cannot read or save reservations, or another window has changed them. Reopen this tab.')}</p>}
    {!id && <p role="alert">{t('reserve.id', 'Save and reopen this project to assign a project ID.')}</p>}
    <div className="flex flex-wrap gap-2">
      {([[t('reserve.start', 'Plan start'), start, setStart, 'date'], [t('reserve.end', 'Plan end'), ende, setEnde, 'date'],
        [t('reserve.pickup', 'Pickup'), ab, setAb, 'datetime-local'], [t('reserve.return', 'Return'), bis, setBis, 'datetime-local']] as const)
        .map(([label, wert, set, typ]) => <label key={label}>{label} <input className={feld} type={typ} value={wert} onChange={e => set(e.target.value)} /></label>)}
    </div>
    {!zeit && <p>{t('reserve.dates', 'Check the dates. Pickup and return must cover all production dates.')}</p>}
    {bedarf.map(d => <label key={d.key} className="flex flex-wrap items-center gap-2">
      {d.menge} × {d.name}
      <select className={feld + ' max-w-full'} value={zuordnung[d.key] ?? ''} onChange={e => setWahl({ ...wahl, [d.key]: e.target.value })}>
        <option value="">{t('reserve.choose', 'Choose a stock item')}</option>
        {items.map(i => <option key={i.id} value={i.id}>{i.model} · {i.stockLocation || i.code || i.id.slice(0, 8)}</option>)}
      </select>
    </label>)}
    {records.filter(r => !r.in).map(r => <label key={r.id} className="block">
      <input type="checkbox" checked={ausgaben.includes(r.id)}
        disabled={liste?.some(b => b.projekt !== id && b.status !== 'cancelled' && b.ausgaben.includes(r.id))}
        onChange={e => setAusgaben(e.target.checked ? [...ausgaben, r.id] : ausgaben.filter(a => a !== r.id))} />
      {' '}{t('reserve.link', 'Already checked out for this project')} · {r.nodeLabel} · {r.out.projectName ?? r.out.to}
    </label>)}
    {zeilen.map(z => <div key={z.item.id}>
      <strong>{z.item.model}</strong> · {t('reserve.need', 'Needed')} {z.menge} · {t('reserve.free', 'Available')} {z.frei}/{z.stock}
      {z.ausgegeben > 0 && <span> · {t('reserve.out', 'Checked out')} {z.ausgegeben}</span>}
      {z.fehlt > 0 && <strong className="text-cp-danger"> · {t('reserve.short', 'Stock shortage')} {z.fehlt}</strong>}
      {z.ueberbucht > 0 && <strong className="text-cp-danger"> · {t('reserve.over', 'Overbooked')} {z.ueberbucht}</strong>}
      {z.offen > 0 && <strong className="text-amber-500"> · {offen} {z.offen}</strong>}
    </div>)}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={knopf} disabled={!zeit || !komplett || !id || !liste} onClick={() => speichern('pending')}>{t('reserve.hold', 'Place on hold')}</button>
      <button type="button" className={knopf} disabled={!zeit || !komplett || !id || !liste} onClick={() => speichern('confirmed')}>{t('reserve.save', 'Confirm reservation')}</button>
      {alt && <button type="button" className={knopf} onClick={() => speichern('cancelled')}>{stornieren}</button>}
    </div>
    {liste?.map(b => <p key={b.projekt}>{b.name} · {lokal(b.start).replace('T', ' ')} – {lokal(b.ende).replace('T', ' ')} · {b.status === 'confirmed' ? fest : offen}</p>)}
  </section>
}
