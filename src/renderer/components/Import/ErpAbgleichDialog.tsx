// ───────────────────────────────────────────────────────────────────────────
// Plan gegen Reservierung — für alle, die kein Rentman benutzen.
//
// WARUM ES DAS GIBT. Der Abgleich „was steht in meinem Plan, das die
// Reservierung NICHT hat" war an Rentman gebunden. Wer easyjob, HireHop,
// OnRent Events (früher Current RMS) oder Flex benutzt, hatte im Cable
// Planner eine Funktion, die ihn nicht betraf.
//
// Alle vier werden über ihre API gelesen. Der CSV-Weg daneben bleibt für
// Excel und jedes System, das hier keinen Anschluss hat.
//
// ─── EIN ABGLEICH, MEHRERE QUELLEN ─────────────────────────────────────────
//
// Die Abgleich-Logik ist DIESELBE wie im Rentman-Fenster (`reconcileErp`), der
// CSV-Knopf liefert DIESELBE Datei, und der Plan-Bedarf kommt aus derselben
// Ableitung (`deriveDemand` + `zusatzBedarf`): zwei Bedarfsbegriffe
// nebeneinander wären zwei Wahrheiten über denselben Plan.
//
// Die Geräte-Ids dieser Systeme gelten als `fremd`: am Plan-Gerät steht nur
// die Rentman-Id, und „42" ist in easyjob ein anderes Gerät. Zugeordnet wird
// über den Namen, und so steht es auch in der Liste.
//
// Es wird nichts zurückgeschrieben.
// ───────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react'
import { FileUp, RefreshCw } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { useSettingsStore } from '../../store/settingsStore'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { PanelHint } from '../shared/PanelHint'
import { useTranslation, format } from '../../lib/i18n'
import { parseCsv } from '../../lib/csvParse'
import { csvFromTable } from '../../lib/documentStamp'
import { downloadBlob } from '../../lib/downloadBlob'
import {
  deriveDemand,
  reconcileErp,
  erpReconcileTable,
  erpLinesAusCsv,
  type ErpLine,
  type ErpVerdict,
} from '../../lager'
import { zusatzBedarf } from '../../lib/planDemandExtras'
import { cablePlannerApi } from '../../lib/bridge'
import { erpFeldText } from '../../lib/erpTexte'
import { ipcFehlerText } from '../../lib/ipcFehler'
import type { ErpProjectList, ErpVendorId, ErpVendorInfo } from '../../types/erp'

type Quelle = ErpVendorId | 'csv'

const FELD = 'rounded-cp-control border border-cp-border bg-cp-surface-3 px-2 py-1 text-cp-xs'

/** „2027-01-14T08:00:00" -> „14.01.2027" in der Sprache des Rechners. */
const alsDatum = (iso: string | undefined): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString() : ''
}

export const ErpAbgleichDialog = () => {
  const open = useUiStore((s) => s.erpAbgleich.open)
  // Eigene Komponente, damit jeder Aufruf leer beginnt: eine Reservierung von
  // gestern unter dem Plan von heute saehe aus wie ein aktueller Abgleich.
  return open ? <Inhalt /> : null
}

const Inhalt = () => {
  const t = useTranslation()
  const close = useUiStore((s) => s.closeErpAbgleich)
  const erpVendors = useSettingsStore((s) => s.erpVendors)

  const [quelle, setQuelle] = useState<Quelle>('csv')
  const [text, setText] = useState('')
  const [anbieter, setAnbieter] = useState<ErpVendorInfo[]>([])
  const [geheimnisse, setGeheimnisse] = useState<Record<string, boolean> | null>(null)
  const [suche, setSuche] = useState('')
  const [liste, setListe] = useState<ErpProjectList | null>(null)
  const [projektId, setProjektId] = useState('')
  const [apiZeilen, setApiZeilen] = useState<ErpLine[] | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')

  const projectEquipment = useProjectStore((s) => s.project.equipment)
  const drumKit = useProjectStore((s) => s.project.drumKit)
  const wirelessRig = useProjectStore((s) => s.project.wirelessRig)
  const planCables = useProjectStore((s) => s.project.cables)

  // Beim Wechsel alles zuruecksetzen, was zum alten Anbieter gehoerte. Sonst
  // stuende die Reservierung aus HireHop unter der Ueberschrift von easyjob.
  const waehlen = (naechste: Quelle) => {
    setQuelle(naechste)
    setGeheimnisse(null)
    setSuche('')
    setListe(null)
    setProjektId('')
    setApiZeilen(null)
    setFehler('')
    if (naechste !== 'csv') void cablePlannerApi.erp.hasSecrets(naechste).then(setGeheimnisse)
  }

  // Mit dem Anbieter beginnen, der eingerichtet ist.
  useEffect(() => {
    let weg = false
    void cablePlannerApi.erp.vendors().then((alle) => {
      if (weg) return
      setAnbieter(alle)
      const eingerichtet = alle.find((a) => Object.values(erpVendors[a.vendor] ?? {}).some((v) => v.trim()))
      if (eingerichtet) waehlen(eingerichtet.vendor)
    })
    return () => {
      weg = true
    }
    // Nur beim Oeffnen: danach entscheidet der Nutzer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const gelesen = useMemo(() => erpLinesAusCsv(parseCsv(text)), [text])
  const zeilen: readonly ErpLine[] | null =
    quelle === 'csv' ? (gelesen.lines.length > 0 ? gelesen.lines : null) : apiZeilen

  const report = useMemo(
    () =>
      zeilen &&
      reconcileErp(
        deriveDemand(
          projectEquipment,
          zusatzBedarf({ drumKit, wirelessRig, cables: planCables, equipment: projectEquipment }),
        ),
        projectEquipment,
        zeilen,
        'fremd',
      ),
    [projectEquipment, drumKit, wirelessRig, planCables, zeilen],
  )

  const aktiv = anbieter.find((a) => a.vendor === quelle)
  const felder = quelle === 'csv' ? {} : (erpVendors[quelle] ?? {})
  const fehlendeFelder =
    aktiv && geheimnisse
      ? aktiv.felder.filter((f) => (f.geheim ? !geheimnisse[f.key] : !(felder[f.key] ?? '').trim()))
      : []

  const onFile = (file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setText(String(reader.result ?? ''))
    reader.readAsText(file)
  }

  const mitFehler = async (auftrag: () => Promise<void>) => {
    setLaeuft(true)
    setFehler('')
    try {
      await auftrag()
    } catch (e) {
      setFehler(ipcFehlerText(e))
    } finally {
      setLaeuft(false)
    }
  }

  const auftraegeLaden = () =>
    mitFehler(async () => {
      if (quelle === 'csv') return
      setProjektId('')
      setApiZeilen(null)
      setListe(null)
      setListe(await cablePlannerApi.erp.projects(quelle, felder, suche))
    })

  const reservierungLaden = (id: string) =>
    mitFehler(async () => {
      if (quelle === 'csv') return
      setProjektId(id)
      setApiZeilen(null)
      if (id) setApiZeilen(await cablePlannerApi.erp.lines(quelle, felder, id))
    })

  // Keine Namensspalte heisst: die Datei ist da, aber nicht zu lesen. Das ist
  // eine andere Auskunft als „0 Positionen" — und die brauchbarere, weil sie
  // sagt, woran es liegt.
  const keineNamensspalte = quelle === 'csv' && text.trim() !== '' && gelesen.mapping.name === undefined

  const reiter: { id: Quelle; label: string }[] = [
    ...anbieter.map((a) => ({ id: a.vendor as Quelle, label: a.name })),
    { id: 'csv' as Quelle, label: t('erpAbgleich.sourceCsv', 'CSV / Excel') },
  ]

  const urteil: Record<Exclude<ErpVerdict, 'matched'>, string> = {
    'only-in-plan': t('erpAbgleich.verdict.onlyInPlan', 'only in the plan'),
    'quantity-differs': t('erpAbgleich.verdict.differs', 'quantity differs'),
    'only-in-erp': t('erpAbgleich.verdict.onlyInErp', 'only reserved'),
  }

  return (
    <ModalShell
      open
      onClose={close}
      maxWidth="3xl"
      titleIcon={<Icon icon={FileUp} size="md" />}
      title={t('erpAbgleich.title', 'Compare plan against a reservation')}
    >
      <div className="space-y-3 p-1 text-cp-base">
        <div className="flex flex-wrap gap-1">
          {reiter.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={quelle === r.id}
              onClick={() => waehlen(r.id)}
              className={`rounded-cp-control border px-2 py-1 text-cp-xs ${
                quelle === r.id
                  ? 'border-cp-accent bg-cp-surface-3 text-cp-text'
                  : 'border-cp-border text-cp-text-secondary hover:text-cp-text'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {quelle === 'csv' ? (
          <>
            <PanelHint
              className="text-cp-xs text-cp-text-muted"
              text={t(
                'erpAbgleich.introCsv',
                'Export the equipment list of your reservation and paste it here. First row = column headers. Recognized: name, quantity, equipment id, option, set content, comment — German and English spellings. Items are matched by name. Nothing is written back.',
              )}
            />

            <label className="inline-flex cursor-pointer items-center gap-1 rounded-cp-control bg-cp-surface-2 px-2 py-1 text-cp-xs hover:bg-cp-surface-3">
              <Icon icon={FileUp} size="xs" /> {t('erpCsv.pickFile', 'Choose CSV file…')}
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              spellCheck={false}
              placeholder={t('erpCsv.placeholder', 'Name;Quantity;Equipment ID')}
              className="w-full rounded-cp-control border border-cp-border bg-cp-surface-3 p-2 font-mono text-cp-xs"
            />

            {keineNamensspalte && (
              <div className="rounded-cp-control border border-cp-warn bg-cp-surface-2 p-2 text-cp-xs text-cp-warn">
                {format(
                  t(
                    'erpCsv.noNameColumn',
                    'No name column found. These headers were read: {headers}. Rename the column holding the item name to "Name", "Bezeichnung", "Product" or "Artikel".',
                  ),
                  { headers: gelesen.unmapped.join(', ') || '—' },
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <PanelHint
              className="text-cp-xs text-cp-text-muted"
              text={t(
                'erpAbgleich.introApi',
                'Pick a job and its reservation is read live. Items are matched by name. Nothing is written back to the rental system.',
              )}
            />

            {fehlendeFelder.length > 0 ? (
              <div className="rounded-cp-control border border-cp-warn bg-cp-surface-2 p-2 text-cp-xs text-cp-warn">
                {format(
                  t('erpAbgleich.missingSettings', 'Still missing for {vendor}: {fields}. Settings → Integrations.'),
                  {
                    vendor: aktiv?.name ?? '',
                    fields: fehlendeFelder.map((f) => erpFeldText(t, quelle, f.key).label).join(', '),
                  },
                )}
              </div>
            ) : (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void auftraegeLaden()
                }}
              >
                <input
                  type="search"
                  value={suche}
                  onChange={(e) => setSuche(e.target.value)}
                  placeholder={
                    aktiv?.sucheNoetig
                      ? t('erpAbgleich.searchRequired', 'Name or document number')
                      : t('erpAbgleich.search', 'Name or number (optional)')
                  }
                  aria-label={t('erpAbgleich.searchLabel', 'Search jobs')}
                  className={`${FELD} min-w-60`}
                />
                <Button type="submit" leftIcon={RefreshCw} disabled={laeuft || (aktiv?.sucheNoetig && !suche.trim())}>
                  {t('erpAbgleich.loadProjects', 'Load jobs')}
                </Button>
                {liste && liste.projekte.length > 0 && (
                  <select
                    value={projektId}
                    disabled={laeuft}
                    onChange={(e) => void reservierungLaden(e.target.value)}
                    aria-label={t('erpAbgleich.pickProject', 'Pick a job…')}
                    className={`${FELD} max-w-full`}
                  >
                    <option value="">{t('erpAbgleich.pickProject', 'Pick a job…')}</option>
                    {liste.projekte.map((p) => (
                      <option key={p.id} value={p.id}>
                        {[p.nummer, p.name, alsDatum(p.start), p.status].filter(Boolean).join(' · ')}
                      </option>
                    ))}
                  </select>
                )}
                {laeuft && <span className="text-cp-xs text-cp-text-faint">{t('erpAbgleich.loading', 'Loading…')}</span>}
              </form>
            )}

            {liste && (
              <div className="space-y-0.5 text-cp-xs text-cp-text-faint">
                {liste.projekte.length === 0 && <div>{t('erpAbgleich.noProjects', 'No jobs found.')}</div>}
                {liste.zeitraum && (
                  <div>
                    {format(t('erpAbgleich.period', 'Jobs from {von} to {bis}.'), {
                      von: alsDatum(liste.zeitraum.von),
                      bis: alsDatum(liste.zeitraum.bis),
                    })}
                  </div>
                )}
                {liste.abgeschnitten && (
                  <div className="text-cp-warn">
                    {t('erpAbgleich.truncated', 'The list is incomplete — the system has more jobs than were loaded.')}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {fehler && (
          <div
            role="alert"
            className="rounded-cp-control border border-cp-danger bg-cp-surface-2 p-2 text-cp-xs text-cp-danger"
          >
            {fehler}
          </div>
        )}

        {report && (
          <div className="rounded-cp-control border border-cp-border bg-cp-surface-2 p-2 text-cp-xs">
            <div className="mb-1 flex items-center justify-between">
              <span className="font-medium text-cp-text">{t('rentman.diff.title', 'Plan vs. reservation')}</span>
              <button
                type="button"
                onClick={() =>
                  downloadBlob('plan-gegen-reservierung.csv', csvFromTable(erpReconcileTable(report)), 'text/csv')
                }
                className="rounded-cp-s border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text"
              >
                CSV
              </button>
            </div>
            <div className="text-cp-text-secondary">
              {format(
                t(
                  'rentman.diff.summary',
                  '{plan} only in the plan \u00b7 {erp} only reserved \u00b7 {qty} quantities differ',
                ),
                { plan: report.onlyInPlan, erp: report.onlyInErp, qty: report.differing },
              )}
            </div>
            {zeilen?.length === 0 && (
              <div className="mt-0.5 text-cp-warn">
                {t('erpAbgleich.emptyReservation', 'This job has no items in the rental system.')}
              </div>
            )}

            {report.rows.some((r) => r.verdict !== 'matched') && (
              <div className="mt-2 max-h-64 overflow-auto">
                <table className="w-full">
                  <thead className="sticky top-0 bg-cp-surface-2 text-left text-cp-text-muted">
                    <tr>
                      <th className="py-1 pr-2 font-medium">{t('erpAbgleich.col.item', 'Item')}</th>
                      <th className="py-1 pr-2 text-right font-medium">{t('erpAbgleich.col.plan', 'Plan')}</th>
                      <th className="py-1 pr-2 text-right font-medium">{t('erpAbgleich.col.reserved', 'Reserved')}</th>
                      <th className="py-1 font-medium">{t('erpAbgleich.col.finding', 'Finding')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map(
                      (r, i) =>
                        r.verdict !== 'matched' && (
                          <tr key={i} className="border-t border-cp-border-muted text-cp-text">
                            <td className="py-1 pr-2">{r.label}</td>
                            <td className="py-1 pr-2 text-right tabular-nums">{r.planQty ?? '–'}</td>
                            <td className="py-1 pr-2 text-right tabular-nums">{r.erpQty ?? '–'}</td>
                            <td className="py-1 text-cp-text-secondary">
                              {r.basis === 'ambiguous'
                                ? t('erpAbgleich.verdict.ambiguous', 'name occurs more than once, not matched')
                                : urteil[r.verdict]}
                            </td>
                          </tr>
                        ),
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {report.ignored.length > 0 && (
              // Die weggelassenen Zeilen werden GENANNT -- dieselbe Zusage wie
              // im Rentman-Fenster. Eine Reservierung mit vierzig Zeilen, von
              // denen zwoelf still fehlen, laesst niemanden nachvollziehen,
              // warum die Summe nicht stimmt.
              <div className="mt-1 text-cp-text-faint">
                {format(t('rentman.diff.ignored', '{n} lines not counted (comments, set contents, cancelled)'), {
                  n: report.ignored.length,
                })}
              </div>
            )}
            {quelle === 'csv' && gelesen.uebersprungen.length > 0 && (
              <div className="mt-0.5 text-cp-text-faint">
                {format(t('erpCsv.skippedRows', '{n} row(s) skipped: no name or no readable quantity'), {
                  n: gelesen.uebersprungen.length,
                })}
              </div>
            )}
            {quelle === 'csv' && gelesen.unmapped.length > 0 && (
              <div className="mt-0.5 text-cp-text-faint">
                {format(t('erpCsv.unmappedColumns', 'Columns not used: {cols}'), {
                  cols: gelesen.unmapped.join(', '),
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            {t('common.close', 'Close')}
          </Button>
        </div>
      </div>
    </ModalShell>
  )
}
