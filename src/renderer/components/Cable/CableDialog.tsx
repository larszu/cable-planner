import { useMemo, useState } from 'react'
import { Save } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { confirmDialog } from '../../lib/confirmDialog'
import { promptDialog } from '../../lib/promptDialog'
import { AlertTriangle, Check, XCircle } from 'lucide-react'
import { format, tr, useTranslation } from '../../lib/i18n'
import { einsetzen } from '../../lib/platzhalter'
import { Icon } from '../shared/Icon'
import { connectorToCableType } from '../../lib/cableInheritance'
import { ALL_CONNECTOR_TYPES } from '../../types/equipment'
import type { ConnectorType, EquipmentItem, Port } from '../../types/equipment'
import type { Cable } from '../../types/cable'
import {
  ALL_SIGNAL_STANDARDS,
  cableCatalog,
  checkSdiStandardMismatch,
  checkImpedanceMismatch,
  checkBalanceMismatch,
  checkGenderMismatch,
  balanceForConnector,
  pickHighestSdiStandard,
  type CableSpec,
  type SignalStandard,
  type CompatibilityResult,
} from '../../types/cableSpec'
import { adapterVorschlag } from '../../lib/adapterVorschlag'
import type { VideoFormatId } from '../../types/videoFormat'
import { CUSTOM_CABLE_SPEC_ID, makeCustomCableSpec } from './customCableSpec'
import { cableChoiceKey, defaultCableSpecId, rankCablesForPorts, rememberedLength } from '../../lib/lastCableChoice'
import { endenAusKabeltyp } from '../../lib/kabelEnden'
import { DialogActions, ModalShell } from '../shared/ModalShell'
import { Button } from '../shared/Button'

import { bereichKabel } from '../../lib/bereichKabel'
import { useCanvasProjectStore } from '../../store/projectStoreContext'

export interface CableDialogProps {
  fromPort?: Port
  toPort?: Port
  fromDev?: EquipmentItem
  toDev?: EquipmentItem
  /** #1219 — Die Enden haben dieselbe Richtung. Ein Hinweis, keine Sperre. */
  richtungsHinweis?: 'inputToInput' | 'outputToOutput'
  defaultVideoFormat?: VideoFormatId
  onCancel: () => void
  onCreate: (
    draft: Pick<Cable, 'name' | 'type' | 'length' | 'color' | 'notes'> &
      Partial<Pick<Cable, 'cableSpecId' | 'standard' | 'needsConverter' | 'terminationFrom' | 'terminationTo' | 'kabelwegId' | 'reserveProzent'>>,
  ) => void
}

export const CableDialog = ({ fromPort, toPort, fromDev, toDev, richtungsHinweis, defaultVideoFormat, onCancel, onCreate }: CableDialogProps) => {
  const t = useTranslation()
  // Dialog ist gemountet == offen → open=true. Escape/Tab-Trap/Fokus-Rückgabe.
  // Issue #70: optional global override of connector-mismatch warnings.
  // When enabled, the dialog still SHOWS the warning banner so the user
  // sees what's happening, but the submit path skips the modal confirm
  // so the cable can be created in one click.
  const overrideWarnings = useUiStore((s) => s.overrideConnectionWarnings)
  // Combined catalog = built-ins + user-defined custom cable specs (issue #64).
  // The custom specs come from uiStore.customCableSpecs and persist in
  // localStorage so the user can recall them across sessions.
  const customCableSpecs = useUiStore((s) => s.customCableSpecs)
  const cableSpecOverrides = useUiStore((s) => s.cableSpecOverrides)
  const fullCableCatalog = useMemo(
    () => [
      ...cableCatalog.map((spec) => {
        const ov = cableSpecOverrides[spec.id]
        return ov ? { ...spec, ...ov, id: spec.id } : spec
      }),
      ...customCableSpecs,
    ],
    [customCableSpecs, cableSpecOverrides],
  )
  // v7.9.6 — Inline-Anlage neuer Stecker-/Signal-Typen aus dem Kabel-
  // Dialog. Bisher waren die Dropdowns auf ALL_CONNECTOR_TYPES /
  // ALL_SIGNAL_STANDARDS festgenagelt; jetzt zeigen sie zusätzlich die
  // in uiStore.customConnectorTypes / customSignalStandards bereits
  // angelegten Custom-Werte und bieten einen "+ Neuer…"-Eintrag, der
  // den Wert via Prompt anlegt und sofort persistiert.
  const customConnectorTypes = useUiStore((s) => s.customConnectorTypes)
  const customSignalStandards = useUiStore((s) => s.customSignalStandards)
  const allConnectorOptions = useMemo(
    () =>
      [
        ...ALL_CONNECTOR_TYPES,
        ...customConnectorTypes.filter((c) => !ALL_CONNECTOR_TYPES.includes(c as ConnectorType)),
      ] as ConnectorType[],
    [customConnectorTypes],
  )
  const allStandardOptions = useMemo(
    () =>
      [
        ...ALL_SIGNAL_STANDARDS,
        ...customSignalStandards.filter((s) => !ALL_SIGNAL_STANDARDS.includes(s as SignalStandard)),
      ] as SignalStandard[],
    [customSignalStandards],
  )
  // Build list of cables ranked by compatibility with the two ports.
  const ranked = useMemo((): Array<{ cable: CableSpec } & CompatibilityResult> => {
    if (!fromPort || !toPort) {
      return fullCableCatalog.map((cable) => ({
        cable,
        level: 'ok' as const,
        schluessel: '',
        werte: {},
        message: '',
      }))
    }
    return rankCablesForPorts(fullCableCatalog, fromPort.connectorType, toPort.connectorType)
  }, [fromPort, toPort, fullCableCatalog])

  // For SDI↔SDI connections, pick the cable that matches the project's default
  // video format (or 1080p50 fallback) and the two devices' SDI capabilities.
  // When no catalog entry fits the connectors, fall back to the Custom Cable
  // preset so the resulting cable inherits the start port's connector type
  // instead of landing on the first (unrelated) cable in the catalog.
  // #1036 — the last cable drawn between the same plug pair wins over the
  // catalog guess: 21 SDI runs in a row should not need 21 re-selections.
  // Read once at mount; the dialog does not follow later store changes.
  const choiceKey = cableChoiceKey(fromPort?.connectorType, toPort?.connectorType)
  const [lastChoice] = useState(() =>
    choiceKey ? useUiStore.getState().lastCableByConnector[choiceKey] : undefined,
  )
  const rahmen = useCanvasProjectStore(s => s.project.locations)
  const wege = useCanvasProjectStore(s => s.project.kabelwege)
  const vorgabe = bereichKabel(fromDev, rahmen, wege)
  const regional = ranked.find(r => r.cable.id === vorgabe?.specId && r.level === 'ok' &&
    (!fromPort?.standard || r.cable.standards.includes(fromPort.standard)) &&
    (!toPort?.standard || r.cable.standards.includes(toPort.standard)))
  const [uebernehmen, setUebernehmen] = useState(true)
  const normalSpecId = useMemo(
    () =>
      defaultCableSpecId(
        ranked,
        lastChoice,
        fromPort && toPort
          ? {
              from: fromPort.connectorType,
              to: toPort.connectorType,
              fromCaps: fromDev?.sdiCaps,
              toCaps: toDev?.sdiCaps,
              videoFormat: defaultVideoFormat,
            }
          : undefined,
      ) ?? CUSTOM_CABLE_SPEC_ID,
    [ranked, fromPort, toPort, fromDev, toDev, defaultVideoFormat, lastChoice],
  )

  // Default the Custom Cable's connector to the START port's type so the cable
  // type inherits from the start connector when the user keeps the Custom preset.
  const inferredConnector: ConnectorType =
    fromPort?.connectorType ?? toPort?.connectorType ?? 'Custom'

  const initialSpecId = regional?.cable.id ?? normalSpecId
  const [specId, setSpecId] = useState<string>(initialSpecId)
  const [customConnectorType, setCustomConnectorType] = useState<ConnectorType>(inferredConnector)
  const [customStandard, setCustomStandard] = useState<SignalStandard>('Generic')
  const [customMaxLength, setCustomMaxLength] = useState<number | ''>('')
  const selectedEntry = specId === CUSTOM_CABLE_SPEC_ID
    ? {
        cable: makeCustomCableSpec(customConnectorType, '#64748b'),
        level: 'ok' as const,
        schluessel: '',
        werte: {},
        message: '',
      }
    : (ranked.find((item) => item.cable.id === specId) ?? ranked[0])
  const selected: CableSpec = selectedEntry.cable

  const defaultStandard = specId === CUSTOM_CABLE_SPEC_ID
    ? customStandard
    : pickHighestSdiStandard(selected.standards)
  const [standard, setStandard] = useState<SignalStandard | undefined>(defaultStandard)
  const initialLength = rememberedLength(lastChoice)
  const [length, setLength] = useState(initialLength)
  // #1036 — empty by default; the placeholder shows the type, and the
  // canvas label falls back to it (cableLabelName). Repeating the type
  // as the name only made every label say the same thing twice.
  const [name, setName] = useState('')
  const [color, setColor] = useState(selected.color)
  const [notes, setNotes] = useState(selected.notes ?? '')

  // Keep derived fields aligned when the user changes the spec.
  const onSelectSpec = (id: string) => {
    setSpecId(id)
    if (id === CUSTOM_CABLE_SPEC_ID) {
      setColor('#64748b')
      setNotes('')
      setStandard(customStandard)
      // Do NOT reset `name` here — keep whatever the user typed (or the
      // previous spec name) so a mid-dialog spec switch doesn't wipe out
      // the user's custom name. (Bug #13)
      return
    }
    const spec = fullCableCatalog.find((c) => c.id === id)
    if (!spec) return
    setColor(spec.color)
    // Catalog entries use notesKey (language-aware via i18n). User-supplied
    // custom CableSpecs use the legacy `notes` literal which stays as-is.
    // Der Fallback ist `spec.notesSource` und NICHT der leere String: der
    // Text landet unten in `Cable.notes`, also in der Projektdatei. Mit
    // leerem Fallback bekam jede Sprache ausser Deutsch dort nichts.
    setNotes(spec.notesKey ? t(spec.notesKey, spec.notesSource ?? '') : (spec.notes ?? ''))
    setStandard(pickHighestSdiStandard(spec.standards))
  }

  const sdiMismatch = useMemo(() => {
    if (!fromPort || !toPort) return null
    if (!standard) return null
    // If user picked a specific SDI speed as the cable standard, check that both
    // ports' declared standards (if any) match or note a converter is needed.
    return checkSdiStandardMismatch(fromPort.standard ?? standard, toPort.standard ?? standard)
  }, [fromPort, toPort, standard])

  // #390 — Impedanz-Mismatch (75/50/110Ω) entlang der Verbindung warnen.
  const impedanceMismatch = useMemo(() => {
    if (!fromPort || !toPort) return null
    return checkImpedanceMismatch(fromPort.standard ?? standard, toPort.standard ?? standard)
  }, [fromPort, toPort, standard])

  // #380 — sym/unsym: Übergang warnen + lange unsymmetrische Analog-Strecke.
  const balanceWarning = useMemo(() => {
    if (!fromPort || !toPort) return null
    const transition = checkBalanceMismatch(fromPort.connectorType, toPort.connectorType)
    if (transition) return transition
    if (
      selected.standards.includes('Analog-Audio') &&
      balanceForConnector(selected.connectorType) === 'unbalanced' &&
      length > 10
    ) {
      // Dieselbe Form wie die Urteile aus `types/cableSpec.ts`, damit die
      // Anzeige unten EINEN Weg hat und keinen Sonderfall (#837).
      return {
        level: 'warn' as const,
        schluessel: 'cable.balance.longUnbalanced',
        werte: { length },
        message: einsetzen(
          'Long unbalanced analog audio run ({length} m). Hum/interference risk - prefer balanced (XLR) or keep under ~10 m.',
          { length },
        ),
      }
    }
    return null
  }, [fromPort, toPort, selected, length])

  const connectorMismatch: 'ok' | 'warn' | 'error' =
    specId === CUSTOM_CABLE_SPEC_ID ? 'ok' : selectedEntry.level
  // Die Urteile aus `types/cableSpec.ts` sind sprachfrei: sie tragen
  // Schluessel und Werte, der englische Satz ist der Fallback (#837).
  const connectorMessage =
    specId === CUSTOM_CABLE_SPEC_ID
      ? ''
      : format(tr(selectedEntry.schluessel, selectedEntry.message), selectedEntry.werte)

  // #876 — das Geschlecht der beiden Anschlüsse. Es steht am Port (#410) und
  // war bis hierher für jede Prüfung unsichtbar: „XLR auf XLR" galt als in
  // Ordnung, und am Aufbau standen zwei Stifte voreinander.
  const geschlecht = checkGenderMismatch(fromPort?.gender, toPort?.gender)
  const vorschlag = adapterVorschlag(fromPort, toPort)

  const needsConverter =
    connectorMismatch === 'warn' || sdiMismatch?.level === 'warn' || connectorMismatch === 'error'

  const effectiveMaxLength = specId === CUSTOM_CABLE_SPEC_ID ? customMaxLength : selected.maxLengthMeters

  const lengthWarning =
    effectiveMaxLength && length > effectiveMaxLength
      ? format(
          t(
            'cable.lengthWarning',
            'Length exceeds recommended maximum of {max} m for {name}.',
          ),
          { max: effectiveMaxLength, name: selected.name },
        )
      : null

  // #62 — Kein passender Kabeltyp im Katalog: statt still auf einen
  // generischen Custom-Fallback (früher 3-pin-XLR) zu landen, den User
  // sichtbar auffordern, bewusst einen Typ zu wählen oder neu anzulegen.
  const noCompatibleSpec = ranked.length === 0 || ranked.every((r) => r.level === 'error')
  const promptPickCableType = specId === CUSTOM_CABLE_SPEC_ID && noCompatibleSpec

  const submit = async () => {
    if (connectorMismatch === 'error' && !overrideWarnings) {
      const proceed = await confirmDialog(t('cable.connector.compatTitle', 'Connector compatibility'), {
        body: `${connectorMessage}\n\n${t(
          'cable.connector.createAnywayBody',
          'Create the connection anyway (marked as "needs adapter")?',
        )}`,
        okLabel: t('cable.connector.createAnywayOk', 'Create anyway'),
        destructive: true,
      })
      if (!proceed) {
        return
      }
    }
    if (choiceKey && !(regional && specId === regional.cable.id)) {
      useUiStore.getState().rememberCableChoice(choiceKey, { specId, length })
    }
    onCreate({
      name: name.trim(),
      type: connectorToCableType(specId === CUSTOM_CABLE_SPEC_ID ? customConnectorType : selected.connectorType),
      length,
      color,
      notes,
      cableSpecId: specId === CUSTOM_CABLE_SPEC_ID ? undefined : selected.id,
      standard: specId === CUSTOM_CABLE_SPEC_ID ? customStandard : standard,
      // `needsConverter` already covers warn-level and error-level mismatch
      // (see definition above), so no extra fall-through check needed.
      needsConverter,
      ...(uebernehmen && vorgabe ? { kabelwegId: vorgabe.weg?.id, reserveProzent: vorgabe.reserveProzent } : {}),
      ...(specId === CUSTOM_CABLE_SPEC_ID ? {} : endenAusKabeltyp(selected, fromPort?.connectorType)),
    })
  }

  // B-44 — der Dialog legt ein Kabel an; bis zum Klick auf „Anlegen" ist
  // nichts geschrieben. Gefragt wird, sobald der Nutzer etwas an der
  // Vorbelegung geaendert hat — beim unberuehrten Dialog nicht.
  const schutz = () => specId !== initialSpecId || length !== initialLength || notes.trim().length > 0

  return (
    <ModalShell
      open
      onClose={onCancel}
      title={t('cable.dialog.title', 'New cable')}
      maxWidth="lg"
      schutz={schutz}
      frage={t('cableDialog.closeUnsaved', 'Discard cable settings?')}
      footer={<DialogActions>
          <Button
            onClick={onCancel}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button variant="primary" data-autofocus
            onClick={submit}
          >
            {t('cable.dialog.create', 'Create')}
          </Button>
        </DialogActions>}
    >

        {vorgabe && <label className="mb-2 flex items-center gap-2 text-cp-xs">
          <input type="checkbox" checked={uebernehmen} onChange={e => {
            setUebernehmen(e.target.checked)
            if (regional && specId === (e.target.checked ? normalSpecId : regional.cable.id)) {
              onSelectSpec(e.target.checked ? regional.cable.id : normalSpecId)
            }
          }} />
          {t('areaCable.use', 'Use area defaults')} · {vorgabe.name}
          {regional && ' · ' + regional.cable.name}
          {vorgabe.specId && !regional && ' · ' + t('areaCable.unavailable', 'Preset cable unavailable or incompatible')}
          {vorgabe.weg && ' · ' + vorgabe.weg.name}
          {vorgabe.reserveProzent !== undefined && ' · ' + vorgabe.reserveProzent + ' %'}
        </label>}
        {fromPort && toPort && (
          <div className="mb-3 bg-cp-surface-3 p-2 text-cp-xs">
            <div>
              {t('cable.dialog.from', 'From:')} <span className="font-medium">{fromPort.name}</span> ({fromPort.connectorType}
              {fromPort.standard ? `, ${fromPort.standard}` : ''})
            </div>
            <div>
              {t('cable.dialog.to', 'To:')} <span className="font-medium">{toPort.name}</span> ({toPort.connectorType}
              {toPort.standard ? `, ${toPort.standard}` : ''})
            </div>
          </div>
        )}

        <div className="space-y-2 text-cp-base">
          <label className="block">
            {t('cable.field.cable', 'Cable')}
            <select
              value={specId}
              onChange={(e) => onSelectSpec(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
            >
              <option value={CUSTOM_CABLE_SPEC_ID}>★ {t('cable.customCable', 'Custom Cable')}…</option>
              {ranked.map(({ cable, level }) => {
                const icon = level === 'ok' ? '✓' : level === 'warn' ? '⚠' : '✕'
                return (
                  <option key={cable.id} value={cable.id}>
                    {icon} {cable.name} ({cable.connectorType})
                  </option>
                )
              })}
            </select>
          </label>

          {promptPickCableType && (
            <div className="border border-amber-500/50 bg-amber-500/10 p-2 text-cp-xs text-amber-300">
              {t(
                'cable.dialog.pickTypeHint',
                'No matching cable type in the catalog. Please deliberately choose a connector/standard below or create a new cable type — otherwise only a generic custom cable is created.',
              )}
            </div>
          )}

          {specId === CUSTOM_CABLE_SPEC_ID && (
            <div className="border border-cp-border bg-cp-surface-3/60 p-2">
              <div className="mb-2 text-cp-xs font-semibold text-cp-text-muted">
                {t('cable.customDefinition', 'Custom Cable Definition')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  {t('cable.field.connectorType', 'Connector Type')}
                  <select
                    value={customConnectorType}
                    onChange={async (e) => {
                      const v = e.target.value
                      if (v === '__new__') {
                        const name = (await promptDialog(t('cable.prompt.newConnectorType', 'New connector type (e.g. "Speakon NL4"):')))?.trim()
                        if (name) {
                          useUiStore.getState().addCustomConnectorType(name)
                          setCustomConnectorType(name as ConnectorType)
                        }
                        return
                      }
                      setCustomConnectorType(v as ConnectorType)
                    }}
                    className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
                  >
                    {allConnectorOptions.map((type) => (
                      <option key={type} value={type}>
                        {type}
                        {customConnectorTypes.includes(type as string) ? ` (${t('cable.customSuffix', 'custom')})` : ''}
                      </option>
                    ))}
                    <option value="__new__">+ {t('cable.newConnectorTypeOption', 'New connector type')}…</option>
                  </select>
                </label>
                <label className="block">
                  {t('cable.field.signalStandard', 'Signal Standard')}
                  <select
                    value={customStandard}
                    onChange={async (e) => {
                      const v = e.target.value
                      if (v === '__new__') {
                        const name = (await promptDialog(t('cable.prompt.newSignalStandard', 'New signal standard (e.g. "Madi 64ch"):')))?.trim()
                        if (name) {
                          useUiStore.getState().addCustomSignalStandard(name)
                          setCustomStandard(name as SignalStandard)
                          setStandard(name as SignalStandard)
                        }
                        return
                      }
                      const next = v as SignalStandard
                      setCustomStandard(next)
                      setStandard(next)
                    }}
                    className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
                  >
                    {allStandardOptions.map((item) => (
                      <option key={item} value={item}>
                        {item}
                        {customSignalStandards.includes(item as string) ? ` (${t('cable.customSuffix', 'custom')})` : ''}
                      </option>
                    ))}
                    <option value="__new__">+ {t('cable.newSignalStandardOption', 'New signal standard')}…</option>
                  </select>
                </label>
              </div>
              <label className="mt-2 block">
                {t('cable.field.maxLength', 'Recommended Max Length (m)')}
                <input
                  type="number"
                  min={0}
                  value={customMaxLength}
                  onChange={(e) => setCustomMaxLength(e.target.value ? Number(e.target.value) : '')}
                  placeholder={t('common.optional', 'optional')}
                  className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
                />
              </label>
              <button
                type="button"
                onClick={async () => {
                  // Issue #64: persist the current Custom Cable as a
                  // reusable type. We prompt for a name (defaulting to
                  // the user's current `name`) and save the spec; the
                  // dialog then switches to the new spec so the user
                  // can see it landed in the dropdown.
                  const proposedName = name.trim() || `${customConnectorType} Custom`
                  const finalName = (await promptDialog(
                    t('cable.dialog.newTypeNamePrompt', 'Name for the new cable type:'),
                    proposedName,
                  ))?.trim()
                  if (!finalName) return
                  const created = useUiStore.getState().addCustomCableSpec({
                    name: finalName,
                    connectorType: customConnectorType,
                    standards: [customStandard],
                    color,
                    maxLengthMeters: typeof customMaxLength === 'number' ? customMaxLength : undefined,
                    notes: notes || undefined,
                  })
                  setSpecId(created.id)
                }}
                className="mt-2 w-full bg-cp-accent px-2 py-1 text-cp-xs font-medium text-cp-accent-text hover:bg-cp-accent-hover"
                title={t('cable.dialog.saveCustomTitle', 'Stores this custom definition as a reusable cable type in the library.')}
              >
                <Icon icon={Save} size="xs" className="mr-1 inline-block align-text-bottom" />{t('cable.saveAsType', 'Save as cable type')}…
              </button>
            </div>
          )}

          {selected.standards.length > 1 && (
            <label className="block">
              {t('cable.field.signalStandard', 'Signal Standard')}
              <select
                value={standard ?? ''}
                onChange={(e) => setStandard(e.target.value as SignalStandard)}
                className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
              >
                {selected.standards.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            {t('cable.field.name', 'Name')}
            <input
              value={name}
              placeholder={selected.name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              {t('cable.field.length', 'Length (m)')}
              <input
                type="number"
                min={0}
                value={length}
                onChange={(e) => setLength(Number(e.target.value))}
                className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
              />
            </label>
            <label className="block">
              {t('cable.field.color', 'Colour')}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="mt-1 h-10 w-full border border-cp-border bg-cp-surface-3 p-1"
              />
            </label>
          </div>

          <label className="block">
            {t('cable.field.notes', 'Notes')}
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
              rows={2}
            />
          </label>
        </div>

        {/* Status/warning area */}
        <div className="mt-3 space-y-1 text-cp-xs">
          {connectorMismatch === 'error' && (
            <div className="flex items-center gap-1.5 bg-red-900/50 p-2 text-red-100">
              <Icon icon={XCircle} size="sm" />
              {connectorMessage}
            </div>
          )}
          {connectorMismatch === 'warn' && (
            <div className="flex items-center gap-1.5 bg-amber-900/50 p-2 text-amber-100">
              <Icon icon={AlertTriangle} size="sm" />
              {connectorMessage}
            </div>
          )}
          {connectorMismatch === 'ok' && connectorMessage && (
            <div className="flex items-center gap-1.5 bg-emerald-900/40 p-2 text-emerald-100">
              <Icon icon={Check} size="sm" />
              {connectorMessage}
            </div>
          )}
          {sdiMismatch?.level === 'warn' && (
            <div className="flex items-center gap-1.5 bg-amber-900/50 p-2 text-amber-100">
              <Icon icon={AlertTriangle} size="sm" />
              {format(tr(sdiMismatch.schluessel, sdiMismatch.message), sdiMismatch.werte)}
            </div>
          )}
          {impedanceMismatch?.level === 'warn' && (
            <div className="flex items-center gap-1.5 bg-amber-900/50 p-2 text-amber-100">
              <Icon icon={AlertTriangle} size="sm" />
              {format(
                tr(impedanceMismatch.schluessel, impedanceMismatch.message),
                impedanceMismatch.werte,
              )}
            </div>
          )}
          {balanceWarning?.level === 'warn' && (
            <div className="flex items-center gap-1.5 bg-amber-900/50 p-2 text-amber-100">
              <Icon icon={AlertTriangle} size="sm" />
              {format(tr(balanceWarning.schluessel, balanceWarning.message), balanceWarning.werte)}
            </div>
          )}
          {/* #876 — was zwischen diese beiden Anschlüsse gehört. Hier steht
              nur der HINWEIS: das Kabel gibt es noch nicht, und in ein Kabel,
              das noch nicht angelegt ist, lässt sich nichts einsetzen. Der
              Knopf dazu steht in den Kabel-Eigenschaften. */}
          {geschlecht?.level === 'warn' && (
            <div className="flex items-center gap-1.5 bg-amber-900/50 p-2 text-amber-100">
              <Icon icon={AlertTriangle} size="sm" />
              {format(tr(geschlecht.schluessel, geschlecht.message), geschlecht.werte)}
            </div>
          )}
          {vorschlag.art !== 'keiner' && (
            <div className="flex items-center gap-1.5 bg-sky-900/40 p-2 text-sky-100">
              <Icon icon={AlertTriangle} size="sm" />
              {vorschlag.art === 'konverter'
                ? t(
                    'adapter.suggest.converter',
                    'These are different signal families. That takes a converter — a device with power and a bandwidth limit, and one you pick yourself.',
                  )
                : t(
                    'adapter.suggest.afterCreate',
                    'This needs a piece in between. Create the cable, then insert it with one click in the cable properties.',
                  )}
            </div>
          )}
          {richtungsHinweis && (
            <div role="status" className="flex items-center gap-1.5 bg-amber-900/50 p-2 text-amber-100">
              <Icon icon={AlertTriangle} size="sm" />
              {richtungsHinweis === 'inputToInput'
                ? t('cable.direction.inputToInput', 'Both ends are inputs. Usually one of them is an output; if the port is really both, mark it as bidirectional. You can still create the cable.')
                : t('cable.direction.outputToOutput', 'Both ends are outputs. Usually one of them is an input; if the port is really both, mark it as bidirectional. You can still create the cable.')}
            </div>
          )}
          {lengthWarning && (
            <div className="flex items-center gap-1.5 bg-amber-900/50 p-2 text-amber-100">
              <Icon icon={AlertTriangle} size="sm" />
              {lengthWarning}
            </div>
          )}
        </div>

    </ModalShell>
  )
}
