// Issue #354 — generischer Equipment-CSV-Import in die Library.
//
// Non-destruktiv: erzeugt Custom-Library-Templates via addCustomTemplates
// (merged by-name, überschreibt keine bestehenden). Spalten werden anhand
// der Kopfzeile automatisch zugeordnet (DE/EN-Aliase); der User sieht eine
// Vorschau bevor importiert wird. Deckt Rental-Systeme ab, die kein
// dediziertes Plugin haben (Current RMS / HireHop / Flex / Excel-Export).
//
// BEDARF 29 (P1) — „silent data loss on import must be impossible". Die
// Zuordnung, die Vorschau und die Zaehlung liegen seither in
// `lib/csvImportPlan.ts`: was NICHT uebernommen wird, hat dort einen Namen,
// eine Liste und eine Zahl, und dieser Dialog zeigt sie. Drei stille Verluste
// waren es vorher — unbekannte Spalten, namenlose Zeilen, und eine
// Erfolgsmeldung, die uebersprungene Namen als „hinzugefuegt" zaehlte.

import { useMemo, useState } from 'react'
import { FileUp, AlertTriangle } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { infoDialog } from '../../lib/infoDialog'
import { useTranslation, format } from '../../lib/i18n'
import { parseCsv } from '../../lib/csvParse'
import { nextPlacementPosition } from '../../lib/library'
import { projectHistory } from '../../store/projectHistory'
import { ALIASES, csvPositionen, planCsvImport, type FieldKey } from '../../lib/csvImportPlan'
import { PanelHint } from '../shared/PanelHint'

export const CsvImportDialog = () => {
  const t = useTranslation()
  const open = useUiStore((s) => s.csvImport.open)
  const close = useUiStore((s) => s.closeCsvImport)
  const addCustomTemplates = useProjectStore((s) => s.addCustomTemplates)
  const customLibrary = useProjectStore((s) => s.customLibrary)
  const [platzieren, setPlatzieren] = useState(false)
  const geraete = useProjectStore(s => platzieren && open ? s.project.equipment : undefined)
  const [text, setText] = useState('')

  const parsed = useMemo(() => parseCsv(text), [text])
  const plan = useMemo(
    () =>
      planCsvImport(
        parsed,
        geraete ? geraete.map(g => g.name) : customLibrary.map((tpl) => tpl.name),
        t('csvImport.fallbackCategory', 'Imported'),
      ),
    [parsed, customLibrary, geraete, t],
  )
  const templates = plan.fresh

  if (!open) return null

  const onFile = (file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setText(String(reader.result ?? ''))
    reader.readAsText(file)
  }

  const doImport = () => {
    if (platzieren && geraete) {
      const positionen = csvPositionen(templates.length, nextPlacementPosition(0), geraete)
      const store = useProjectStore.getState()
      projectHistory.transact(() => {
        templates.forEach((tpl, i) => store.addEquipment({ ...tpl, ...positionen[i] }))
      })
      const n = useProjectStore.getState().project.equipment.length - geraete.length
      if (n === templates.length) {
        close()
        setText('')
        setPlatzieren(false)
      }
      void infoDialog(t('csvImport.doneTitle', 'CSV imported'), {
        body: format(t('csvImport.placed', '{n} devices placed in the plan.'), { n }),
        tone: n === templates.length ? 'success' : 'warning',
      })
      return
    }
    // Die Zahlen kommen aus dem BERICHT des Stores, nicht aus dem Plan
    // (Bedarf 65). Der Plan ist die Vorschau VOR dem Klick; was danach
    // gemeldet wird, muss das Ergebnis sein. Zwei parallel gefuehrte
    // Zaehlungen ueber dieselbe Operation weichen irgendwann ab, und dann
    // stimmt die falsche.
    const bericht = addCustomTemplates(templates)
    close()
    setText('')
    void infoDialog(t('csvImport.doneTitle', 'CSV imported'), {
      body: format(
        t(
          'csvImport.doneBody',
          'Created {n} new device(s). Left unchanged: {vorhanden} name(s) that already existed. ' +
    'Skipped: {ohneName} row(s) without a name.',
        ),
        {
          n: bericht.added.length,
          // Der Plan kennt die Namen, die schon in der Library standen; der
          // Bericht die, die es ERST BEIM ANLEGEN waren — also die, die
          // zwischen Vorschau und Klick dazugekommen sind (zweites Fenster,
          // Ordner-Sync). Beide zaehlen, und der zweite Fall ist genau der
          // stille Sprung, den Bedarf 65 meint.
          vorhanden: plan.existing.length + bericht.skipped.length,
          ohneName: plan.rowsWithoutName.length + bericht.unnamed,
        },
      ),
      tone: 'success',
    })
  }

  const mappedFields = (Object.keys(ALIASES) as FieldKey[]).filter((k) => plan.mapping[k] != null)
  const etwasFaelltAuf =
    plan.unmapped.length > 0 || plan.duplicates.length > 0 || plan.rowsWithoutName.length > 0 || plan.existing.length > 0

  return (
    <ModalShell
      open={open}
      onClose={close}
      maxWidth="3xl"
      titleIcon={<Icon icon={FileUp} size="md" />}
      title={t('csvImport.title', 'Import equipment from CSV')}
    >
      <div className="space-y-3 p-1 text-cp-base">
        <PanelHint
          className="text-cp-xs text-[var(--cp-text-muted)]"
          text={t(
            'csvImport.intro',
            'Paste CSV or pick a file. First row = column headers. Recognized columns: name, category, ' +
    'power (W), weight (kg), serial number, IP, RU, subtitle/manufacturer. Every other column is ' +
    'carried into the notes — nothing is dropped silently. The default import creates library templates ' +
    '(no overwrite).',
          )}
        />
        <label className="inline-flex cursor-pointer items-center gap-1 bg-[var(--cp-surface-2)] px-2 py-1 text-cp-xs hover:bg-[var(--cp-surface-3)]">
          <Icon icon={FileUp} size="xs" /> {t('csvImport.pickFile', 'Choose CSV file…')}
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </label>
        <label className="flex items-center gap-2 text-cp-xs">
          <input type="checkbox" checked={platzieren} onChange={e => setPlatzieren(e.target.checked)} />
          {t('csvImport.placeHint', 'Place devices directly in the plan, leaving the library unchanged. Add ports in the inspector.')}
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder={t('csvImport.placeholder', 'Name;Category;Power;Weight;Serial number\nATEM Mini;Mixer;30;1.1;SN123')}
          className="w-full border border-[var(--cp-border)] bg-[var(--cp-surface-3)] p-2 font-mono text-cp-xs"
        />
        {parsed.length > 1 && (
          <>
            <div className="text-cp-xs text-[var(--cp-text-faint)]">
              {format(t('csvImport.detected', 'Detected: {rows} row(s), mapped columns: {fields}'), {
                rows: templates.length,
                fields: mappedFields.join(', ') || '—',
              })}
            </div>

            {/* BEDARF 29 — was NICHT ankommt, steht hier. Der Bedarf verlangt
                „a preview that names exactly what will be dropped"; eine
                Vorschau, die nur die erkannten Spalten nennt, sagt ueber die
                nicht erkannten nichts — und Verschweigen sieht aus wie
                „vollstaendig uebernommen". */}
            {etwasFaelltAuf && (
              <div className="border border-[var(--cp-warn)]/40 bg-[var(--cp-surface-2)] p-2 text-cp-xs">
                <div className="mb-1 flex items-center gap-1 font-medium text-[var(--cp-text)]">
                  <Icon icon={AlertTriangle} size="xs" />
                  {t('csvImport.whatHappens', 'What happens to the rest')}
                </div>
                <ul className="flex list-disc flex-col gap-0.5 pl-4 text-[var(--cp-text-secondary)]">
                  {plan.unmapped.length > 0 && (
                    <li>
                      {format(
                        t(
                          'csvImport.unmapped',
                          'Not recognised as a field, carried into the notes: {cols}',
                        ),
                        { cols: plan.unmapped.map((c) => c.header || `#${c.index + 1}`).join(', ') },
                      )}
                    </li>
                  )}
                  {plan.duplicates.length > 0 && (
                    <li>
                      {format(
                        t(
                          'csvImport.duplicateCols',
                          'Second column on the same field — the first one wins, this one becomes a note: {cols}',
                        ),
                        {
                          cols: plan.duplicates
                            .map((c) => `${c.header || `#${c.index + 1}`} (${c.field})`)
                            .join(', '),
                        },
                      )}
                    </li>
                  )}
                  {plan.rowsWithoutName.length > 0 && (
                    <li>
                      {format(
                        t('csvImport.noName', '{n} row(s) without a name will be skipped: {rows}'),
                        {
                          n: plan.rowsWithoutName.length,
                          rows: plan.rowsWithoutName.slice(0, 12).join(', '),
                        },
                      )}
                    </li>
                  )}
                  {plan.existing.length > 0 && (
                    <li>
                      {format(
                        t(
                          'csvImport.existing',
                          '{n} name(s) already exist — they stay unchanged, nothing is overwritten: {names}',
                        ),
                        {
                          n: plan.existing.length,
                          names: plan.existing.slice(0, 12).join(', '),
                        },
                      )}
                    </li>
                  )}
                </ul>
              </div>
            )}
            <div className="max-h-48 overflow-auto border border-[var(--cp-border-muted)]">
              <table className="w-full text-cp-xs">
                <thead className="sticky top-0 bg-[var(--cp-surface-2)] text-left text-[var(--cp-text-muted)]">
                  <tr>
                    <th className="px-2 py-1">{t('csvImport.col.name', 'Name')}</th>
                    <th className="px-2 py-1">{t('csvImport.col.category', 'Category')}</th>
                    <th className="px-2 py-1 text-right">W</th>
                    <th className="px-2 py-1 text-right">kg</th>
                    <th className="px-2 py-1">HE</th>
                  </tr>
                </thead>
                <tbody>
                  {templates.slice(0, 50).map((tpl, i) => (
                    <tr key={`${tpl.name}-${i}`} className="border-t border-[var(--cp-border-muted)]">
                      <td className="px-2 py-0.5">{tpl.name}</td>
                      <td className="px-2 py-0.5">{tpl.category}</td>
                      <td className="px-2 py-0.5 text-right">{tpl.powerConsumptionWatts ?? ''}</td>
                      <td className="px-2 py-0.5 text-right">{tpl.weightKg ?? ''}</td>
                      <td className="px-2 py-0.5">{tpl.rackUnits ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={close}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="success"
            size="sm"
            onClick={doImport}
            disabled={templates.length === 0}
          >
            {format(platzieren ? t('csvImport.place', 'Place {n} devices') : t('csvImport.importBtn', 'Import {n}'), { n: templates.length })}
          </Button>
        </div>
      </div>
    </ModalShell>
  )
}
