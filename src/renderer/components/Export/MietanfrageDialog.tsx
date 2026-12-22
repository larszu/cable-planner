/**
 * #1545 — Export → Geräte-Stückliste → „Mietanfrage…": fehlende Positionen
 * Verleihern zuordnen, schätzen und je Verleiher einen Entwurf erzeugen.
 * Gerechnet wird in `lib/mietanfrage.ts`; gesendet wird nichts.
 */
import { useMemo, useState } from 'react'
import { FileSpreadsheet, Mail, Plus, Trash2 } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { PanelHint } from '../shared/PanelHint'
import { NumberInput } from '../shared/NumberInput'
import { DialogActions, ModalShell } from '../shared/ModalShell'
import { useProjectStore } from '../../store/projectStore'
import { LEERES_MIETPROJEKT, useMietanfrageStore } from '../../store/mietanfrageStore'
import { useUiStore } from '../../store/uiStore'
import {
  anfrageBetreff,
  anfrageCsv,
  anfrageText,
  euro,
  leseCent,
  mailtoLink,
  mietGruppen,
  mietPositionen,
  sucheVerleiher,
  type MietGruppe,
} from '../../lib/mietanfrage'
import type { PlanBom } from '../../lager'
import { downloadBlob } from '../../lib/downloadBlob'
import { buildExportFilenameWithSuffix } from '../../lib/exportFilename'
import { format, useTranslation } from '../../lib/i18n'

const FELD = 'rounded-cp-control border border-cp-border bg-cp-surface-3 px-2 py-1 text-cp-xs'

export const MietanfrageDialog = ({ bom, onClose }: { bom: PlanBom; onClose: () => void }) => {
  const t = useTranslation()
  const sprache = useUiStore((s) => s.language)
  const metadata = useProjectStore((s) => s.project.metadata)
  const projektId = metadata.projectId ?? metadata.name
  const verleiher = useMietanfrageStore((s) => s.verleiher)
  const { tage, zeitraum, eingaben } = useMietanfrageStore((s) => s.projekte[projektId]) ?? LEERES_MIETPROJEKT
  const { setzeVerleiher, loescheVerleiher, setzeProjekt, setzeEingabe } = useMietanfrageStore.getState()

  const [suche, setSuche] = useState('')
  const [neu, setNeu] = useState({ name: '', ort: '', email: '' })
  const positionen = useMemo(() => mietPositionen(bom, eingaben, tage), [bom, eingaben, tage])
  const gruppen = useMemo(() => mietGruppen(positionen, verleiher), [positionen, verleiher])
  const treffer = sucheVerleiher(verleiher, suche)

  const anlegen = () => {
    if (!neu.name.trim()) return
    setzeVerleiher({ id: uuidv4(), name: neu.name.trim(), ort: neu.ort.trim(), email: neu.email.trim() })
    setNeu({ name: '', ort: '', email: '' })
  }

  return (
    <ModalShell
      open
      onClose={onClose}
      title={t('mietanfrage.title', 'Rental request')}
      titleIcon={<Icon icon={Mail} size="sm" />}
      maxWidth="4xl"
      zIndex={60}
      draggableKey="cable-planner:modal-pos:mietanfrage"
      footer={
        <DialogActions>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close', 'Close')}
          </Button>
        </DialogActions>
      }
    >
      <div className="flex flex-col gap-4 text-cp-sm" data-testid="mietanfrage">
        <PanelHint
          className="text-cp-text-muted"
          text={t(
            'mietanfrage.intro',
            'Everything the stock does not cover. Rental companies, assignments and prices stay on this computer and are never written to the project file. Drafts only, nothing is sent.',
          )}
        />

        <section className="space-y-2">
          <h3 className="font-semibold">{t('mietanfrage.companies', 'Rental companies')}</h3>
          {verleiher.length > 3 && (
            <input
              value={suche}
              onChange={(e) => setSuche(e.target.value)}
              placeholder={t('mietanfrage.search', 'Search name or place')}
              className={`${FELD} w-full`}
            />
          )}
          <ul className="space-y-1 text-cp-xs">
            {treffer.map((v) => (
              <li key={v.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{[v.name, v.ort, v.email].filter(Boolean).join(' · ')}</span>
                <button
                  type="button"
                  onClick={() => loescheVerleiher(v.id)}
                  title={t('common.delete', 'Delete')}
                  aria-label={`${t('common.delete', 'Delete')}: ${v.name}`}
                  className="p-1 text-cp-text-muted hover:text-cp-danger"
                >
                  <Icon icon={Trash2} size="xs" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['name', t('mietanfrage.name', 'Name')],
                ['ort', t('mietanfrage.place', 'Place')],
                ['email', t('mietanfrage.email', 'E-mail')],
              ] as const
            ).map(([feld, label]) => (
              <input
                key={feld}
                value={neu[feld]}
                onChange={(e) => setNeu({ ...neu, [feld]: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && anlegen()}
                placeholder={label}
                aria-label={label}
                className={`${FELD} min-w-28 flex-1`}
              />
            ))}
            <Button size="sm" leftIcon={Plus} disabled={!neu.name.trim()} onClick={anlegen}>
              {t('mietanfrage.add', 'Add')}
            </Button>
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-cp-xs">
            <h3 className="text-cp-sm font-semibold">{t('mietanfrage.items', 'Items')}</h3>
            <label className="flex items-center gap-1">
              {t('mietanfrage.days', 'Rental days')}
              <NumberInput
                value={tage}
                min={1}
                max={365}
                integer
                onChange={(n) => setzeProjekt(projektId, { tage: n })}
                className={`${FELD} w-16`}
              />
            </label>
            <label className="flex items-center gap-1">
              {t('mietanfrage.period', 'Period')}
              <input
                value={zeitraum}
                onChange={(e) => setzeProjekt(projektId, { zeitraum: e.target.value })}
                className={`${FELD} w-40`}
              />
            </label>
          </div>
          {positionen.length === 0 ? (
            <p className="text-cp-text-muted">{t('mietanfrage.none', 'The stock covers everything.')}</p>
          ) : (
            <table className="block w-full overflow-x-auto text-left text-cp-xs">
              <thead className="text-cp-text-muted">
                <tr>
                  <th className="py-1 pr-2 font-medium">{t('mietanfrage.model', 'Model')}</th>
                  <th className="py-1 pr-2 font-medium">{t('mietanfrage.qty', 'Qty')}</th>
                  <th className="py-1 pr-2 font-medium">{t('mietanfrage.rate', '€ per day')}</th>
                  <th className="py-1 pr-2 font-medium">{t('mietanfrage.company', 'Rental company')}</th>
                  <th className="py-1 text-right font-medium">{t('mietanfrage.sum', 'Estimate')}</th>
                </tr>
              </thead>
              <tbody>
                {positionen.map((p) => (
                  <tr key={p.key} className="border-t border-cp-border-muted">
                    <td className="py-1 pr-2">{p.modell}</td>
                    <td className="py-1 pr-2">
                      <NumberInput
                        value={p.menge}
                        min={0}
                        integer
                        onChange={(menge) => setzeEingabe(projektId, p.key, { menge })}
                        className={`${FELD} w-16`}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <input
                        inputMode="decimal"
                        defaultValue={p.tagessatzCent === undefined ? '' : (p.tagessatzCent / 100).toFixed(2)}
                        onBlur={(e) => setzeEingabe(projektId, p.key, { tagessatzCent: leseCent(e.target.value) })}
                        placeholder="–"
                        aria-label={`${t('mietanfrage.rate', '€ per day')}: ${p.modell}`}
                        className={`${FELD} w-20`}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <select
                        value={p.verleiherId ?? ''}
                        onChange={(e) => setzeEingabe(projektId, p.key, { verleiherId: e.target.value || undefined })}
                        aria-label={`${t('mietanfrage.company', 'Rental company')}: ${p.modell}`}
                        className={FELD}
                      >
                        <option value="">{t('mietanfrage.open', '— open —')}</option>
                        {verleiher.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.ort ? `${v.name} (${v.ort})` : v.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {p.summeCent === undefined ? '–' : euro(p.summeCent, sprache)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {gruppen.map((g) => (
          <Gruppe
            // Neu aufbauen, wenn sich die Positionen ändern: der Entwurf ist sonst veraltet.
            key={`${g.verleiher?.id ?? 'offen'}:${g.positionen.map((p) => `${p.key}=${p.menge}`).join()}:${tage}:${zeitraum}`}
            gruppe={g}
            kopf={{ projekt: metadata.name, tage, zeitraum }}
            sprache={sprache}
          />
        ))}
      </div>
    </ModalShell>
  )
}

const Gruppe = ({
  gruppe,
  kopf,
  sprache,
}: {
  gruppe: MietGruppe
  kopf: { projekt: string; tage: number; zeitraum: string }
  sprache: string
}) => {
  const t = useTranslation()
  const v = gruppe.verleiher
  const [text, setText] = useState(() => (v ? anfrageText(gruppe, kopf, t) : ''))
  return (
    <section className="space-y-2 rounded-cp-card border border-cp-border bg-cp-surface-1 p-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="font-semibold">{v ? v.name : t('mietanfrage.unassigned', 'Not assigned yet')}</h3>
        <span className="text-cp-xs text-cp-text-muted">
          {format(t('mietanfrage.summary', '{n} items · estimate {sum} net'), {
            n: gruppe.positionen.length,
            sum: euro(gruppe.summeCent, sprache),
          })}
          {gruppe.ohnePreis > 0 &&
            ` · ${format(t('mietanfrage.noPrice', '{n} without a price, not included'), { n: gruppe.ohnePreis })}`}
        </span>
      </div>
      {v ? (
        <>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            aria-label={`${t('mietanfrage.draft', 'Draft')}: ${v.name}`}
            className={`${FELD} w-full font-sans`}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              leftIcon={Mail}
              onClick={() => window.open(mailtoLink(v.email, anfrageBetreff(kopf, t), text))}
            >
              {t('mietanfrage.openMail', 'Open as e-mail draft')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={FileSpreadsheet}
              onClick={() =>
                downloadBlob(
                  buildExportFilenameWithSuffix(kopf.projekt, `mietanfrage-${v.name}`, 'csv'),
                  anfrageCsv(gruppe, kopf, t),
                  'text/csv;charset=utf-8',
                )
              }
            >
              {t('mietanfrage.csv', 'Save as CSV')}
            </Button>
          </div>
        </>
      ) : (
        <p className="text-cp-xs text-cp-text-muted">{gruppe.positionen.map((p) => `${p.menge} × ${p.modell}`).join(', ')}</p>
      )}
    </section>
  )
}
