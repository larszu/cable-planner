// ───────────────────────────────────────────────────────────────────────────
// Plan gegen Reservierung — für alle, die kein Rentman benutzen.
//
// WARUM ES DAS GIBT. Der Abgleich „was steht in meinem Plan, das die
// Reservierung NICHT hat, und welche Seite hat sich seit der letzten
// Abstimmung geändert" war an Rentman gebunden. Wer Current RMS, HireHop,
// Flex oder easyjob benutzt, hatte im Cable Planner eine Funktion, die ihn
// nicht betraf — obwohl alle vier dieselbe Liste exportieren können.
//
// Dieses Fenster nimmt genau diese Liste. Die Abgleich-Logik ist DIESELBE
// (`reconcileErp`), die Zusammenfassung ist DIESELBE, der CSV-Knopf liefert
// DIESELBE Datei. Es gibt keinen zweiten Abgleich je Anbieter — nur eine
// zweite Quelle für `ErpLine[]` (`lager/lib/erpCsv.ts`).
//
// Und der Plan-Bedarf kommt aus derselben Ableitung wie im Rentman-Fenster
// (`deriveDemand` + `zusatzBedarf`): zwei Bedarfsbegriffe nebeneinander wären
// zwei Wahrheiten über denselben Plan.
// ───────────────────────────────────────────────────────────────────────────
import { useMemo, useState } from 'react'
import { FileUp } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { PanelHint } from '../shared/PanelHint'
import { useTranslation, format } from '../../lib/i18n'
import { parseCsv } from '../../lib/csvParse'
import { csvFromTable } from '../../lib/documentStamp'
import { downloadBlob } from '../../lib/downloadBlob'
import { deriveDemand, reconcileErp, erpReconcileTable, erpLinesAusCsv } from '../../lager'
import { zusatzBedarf } from '../../lib/planDemandExtras'

export const ErpCsvAbgleichDialog = () => {
  const t = useTranslation()
  const open = useUiStore((s) => s.erpCsvAbgleich.open)
  const close = useUiStore((s) => s.closeErpCsvAbgleich)
  const [text, setText] = useState('')

  const projectEquipment = useProjectStore((s) => s.project.equipment)
  const drumKit = useProjectStore((s) => s.project.drumKit)
  const wirelessRig = useProjectStore((s) => s.project.wirelessRig)
  const planCables = useProjectStore((s) => s.project.cables)

  const gelesen = useMemo(() => erpLinesAusCsv(parseCsv(text)), [text])

  const report = useMemo(
    () =>
      reconcileErp(
        deriveDemand(
          projectEquipment,
          zusatzBedarf({ drumKit, wirelessRig, cables: planCables, equipment: projectEquipment }),
        ),
        projectEquipment,
        gelesen.lines,
      ),
    [projectEquipment, drumKit, wirelessRig, planCables, gelesen.lines],
  )

  if (!open) return null

  const onFile = (file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setText(String(reader.result ?? ''))
    reader.readAsText(file)
  }

  // Keine Namensspalte heisst: die Datei ist da, aber nicht zu lesen. Das ist
  // eine andere Auskunft als „0 Positionen" — und die brauchbarere, weil sie
  // sagt, woran es liegt.
  const keineNamensspalte = text.trim() !== '' && gelesen.mapping.name === undefined

  return (
    <ModalShell
      open={open}
      onClose={close}
      maxWidth="3xl"
      titleIcon={<Icon icon={FileUp} size="md" />}
      title={t('erpCsv.title', 'Compare plan against a reservation (CSV)')}
    >
      <div className="space-y-3 p-1 text-cp-base">
        <PanelHint
          className="text-cp-xs text-[var(--cp-text-muted)]"
          text={t(
            'erpCsv.intro',
            'Export the equipment list of your reservation from Current RMS, HireHop, Flex, easyjob or Excel and paste it here. ' +
              'First row = column headers. Recognized: name, quantity, equipment id, option, set content, comment — German and English spellings. ' +
              'With an id column the match is a fact; without it, the name is a suggestion. Nothing is written back.',
          )}
        />

        <label className="inline-flex cursor-pointer items-center gap-1 bg-[var(--cp-surface-2)] px-2 py-1 text-cp-xs hover:bg-[var(--cp-surface-3)]">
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

        {gelesen.lines.length > 0 && (
          <div className="rounded-cp-control border border-cp-border bg-cp-surface-2 p-2 text-cp-xs">
            <div className="mb-1 flex items-center justify-between">
              <span className="font-medium text-cp-text">
                {t('rentman.diff.title', 'Plan vs. reservation')}
              </span>
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    'plan-gegen-reservierung.csv',
                    csvFromTable(erpReconcileTable(report)),
                    'text/csv',
                  )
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
            {report.ignored.length > 0 && (
              // Die weggelassenen Zeilen werden GENANNT -- dieselbe Zusage wie
              // im Rentman-Fenster. Eine Reservierung mit vierzig Zeilen, von
              // denen zwoelf still fehlen, laesst niemanden nachvollziehen,
              // warum die Summe nicht stimmt.
              <div className="mt-0.5 text-cp-text-faint">
                {format(
                  t(
                    'rentman.diff.ignored',
                    '{n} lines not counted (comments, set contents, cancelled)',
                  ),
                  { n: report.ignored.length },
                )}
              </div>
            )}
            {gelesen.uebersprungen.length > 0 && (
              <div className="mt-0.5 text-cp-text-faint">
                {format(
                  t('erpCsv.skippedRows', '{n} row(s) skipped: no name in the name column'),
                  { n: gelesen.uebersprungen.length },
                )}
              </div>
            )}
            {gelesen.unmapped.length > 0 && (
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
