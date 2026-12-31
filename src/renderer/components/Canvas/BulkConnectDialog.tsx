import { useMemo, useState } from 'react'
import { AlertTriangle, Link } from 'lucide-react'
import { Icon } from '../shared/Icon'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { projectHistory } from '../../store/projectHistory'
import { useTranslation, format } from '../../lib/i18n'
import { ModalShell } from '../shared/ModalShell'
import { infoDialog } from '../../lib/infoDialog'
import { cableCatalog } from '../../types/cableSpec'
import type { CableType } from '../../types/cable'
import { NumberInput } from '../shared/NumberInput'
import { DistributionTargets } from './DistributionTargets'
import { planBulkConnect, signalPaare, type BulkTargets } from '../../lib/bulkConnect'
import { targetKey, type PortRef } from '../../lib/portOccupancy'
import { endenAusKabeltyp } from '../../lib/kabelEnden'

// CableType excludes DIN/DisplayPort/USB (legacy types); map them to 'Custom'.
const EXCLUDED: Set<string> = new Set(['DIN', 'DisplayPort', 'USB'])
const toCableType = (connectorType: string): CableType =>
  EXCLUDED.has(connectorType) ? 'Custom' : (connectorType as CableType)

/**
 * #378 — Bulk-Cable-Create-Dialog. User waehlt zwei Geraete + Port-
 * Bereiche und der Dialog legt mit einem Klick N Kabel parallel
 * an (Output 1 → Input 10, Output 2 → Input 11, ...).
 *
 * #1581 — Alternativ je einen Ausgang auf ein eigenes Zielgerät legen.
 *
 * Funktioniert mit Outputs+Inputs ueber Kreuz, oder auch Outputs+
 * Outputs (zb. Patchblende-Durchleitung). Port-Belegungs-Check pro
 * Ziel-Port: belegte Ports werden uebersprungen + dem User gemeldet.
 *
 * Trigger: Werkzeuge-Menue 'Mehrere Kabel verbinden...' (siehe MenuBar).
 */
/**
 * Aussenhuelle: montiert den Inhalt ERST beim Oeffnen — und damit bei jedem
 * Oeffnen neu.
 *
 * WARUM DIESE FORM UND KEIN `useEffect` (berichtigt 2026-09-07). Die
 * Vorbelegung aus der Canvas-Auswahl war zuerst als Effekt geschrieben, der
 * beim Oeffnen `setFromEqId`/`setToEqId` rief. Das ist genau das Muster, das
 * `react-hooks/set-state-in-effect` als FEHLER meldet: ein `setState` im
 * Effekt-Rumpf erzwingt eine zweite Renderrunde, nur um einen Anfangswert zu
 * setzen, den man auch gleich haette setzen koennen.
 *
 * Wird der Inhalt stattdessen erst bei `open` montiert, ist die Vorbelegung
 * schlicht der ANFANGSWERT von `useState` — kein Effekt, keine zweite
 * Renderrunde, und „nur beim Oeffnen" gilt von selbst statt als Bedingung im
 * Effekt. Ein von Hand gewaehltes Geraet ueberlebt damit jede Aenderung am
 * Store, weil nichts es mehr ueberschreibt.
 */
export const BulkConnectDialog = () => {
  const open = useUiStore((s) => s.bulkConnect.open)
  if (!open) return null
  return <BulkConnectDialogInner />
}

const BulkConnectDialogInner = () => {
  const t = useTranslation()
  const vorgabeVon = useUiStore((s) => s.bulkConnect.fromEqId)
  const vorgabeNach = useUiStore((s) => s.bulkConnect.toEqId)
  const close = useUiStore((s) => s.closeBulkConnect)
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const occupied = useMemo(() => new Set(cables.map(targetKey)), [cables])
  const devices = useMemo(() => new Map(equipment.map((d) => [d.id, d])), [equipment])
  const customCableSpecs = useUiStore((s) => s.customCableSpecs)
  const addCablesBulk = useProjectStore((s) => s.addCablesBulk)

  const [match, setMatch] = useState(false)
  const [distribute, setDistribute] = useState(false)
  const [inputs, setInputs] = useState<PortRef[]>([])
  const [fromEqId, setFromEqId] = useState<string>(vorgabeVon ?? '')
  const [fromSide, setFromSide] = useState<'outputs' | 'inputs'>('outputs')
  const [fromStart, setFromStart] = useState<number>(1)
  const [toEqId, setToEqId] = useState<string>(vorgabeNach ?? '')
  const [toSide, setToSide] = useState<'inputs' | 'outputs'>('inputs')
  const [toStart, setToStart] = useState<number>(1)
  const [count, setCount] = useState<number>(8)
  const [cableSpecId, setCableSpecId] = useState<string>('sdi-3g')
  const [lengthMeters, setLengthMeters] = useState<number>(2)

  const allSpecs = useMemo(
    () => [...cableCatalog, ...customCableSpecs],
    [customCableSpecs],
  )

  const fromEq = devices.get(fromEqId)
  const toEq = devices.get(toEqId)
  const sourceSide = distribute || match ? 'outputs' : fromSide
  const fromPorts = fromEq?.[sourceSide] ?? []
  const targetSide = match ? 'inputs' : toSide
  const toPorts = toEq?.[targetSide] ?? []
  const requested = distribute ? inputs.length : count
  const targets: BulkTargets | undefined = distribute
    ? { mode: 'distribution', devices, inputs }
    : toEq && { mode: 'range', device: toEq, side: toSide, start: toStart, count }
  const spec = allSpecs.find((s) => s.id === cableSpecId)
  const pairs = match && fromEq && toEq
    ? signalPaare(fromEq, toEq, fromStart, toStart, count, spec, cables)
    : targets ? planBulkConnect(fromPorts, fromStart, targets, occupied) : []
  const planned = pairs.filter((pair) => !pair.occupied)
  const planWillSkip = fromEq && targets && pairs.length < requested

  const handleSubmit = () => {
    if (!fromEq || planned.length === 0) return
    const type: CableType = spec ? toCableType(spec.connectorType) : 'Custom'
    const drafts = planned.map(({ from, device, to }) => {
      return {
        name: format(t('bulk.cableName', '{from} → {to}'), { from: from.name, to: to.name }),
        type,
        length: lengthMeters,
        color: spec?.color ?? '#94a3b8',
        notes: '',
        cableSpecId: spec?.id,
        ...(match ? { standard: from.standard } : {}),
        ...endenAusKabeltyp(spec, from.connectorType),
        fromEquipmentId: fromEq.id,
        fromPortId: from.id,
        toEquipmentId: device.id,
        toPortId: to.id,
      }
    })
    const result = projectHistory.transact(() => addCablesBulk(drafts))
    if (result.skipped > 0) {
      // Rohes `alert()` bis hierher — die Suite hatte es laengst ersetzt, nur
      // suchte der Guard ausschliesslich nach `window.alert(`.
      void infoDialog(
        format(
          t('bulk.resultSkipped', '{created} cables created, {skipped} skipped (target port occupied or invalid).'),
          { created: result.created, skipped: result.skipped },
        ),
        { tone: 'warning' },
      )
    }
    close()
  }

  return (
    <ModalShell
      open
      onClose={close}
      title={t('bulk.title', 'Connect multiple cables')}
      titleIcon={<Icon icon={Link} size="sm" />}
      maxWidth="2xl"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            className="bg-cp-surface-4 px-3 py-1 text-cp-xs hover:bg-cp-surface-5"
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={planned.length === 0}
            className="bg-cp-ok px-3 py-1 text-cp-xs text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {format(t('bulk.create', 'Create {n} cables'), { n: planned.length })}
          </button>
        </div>
      }
    >
      <div className="space-y-3 p-4 text-cp-base">
        <label className="flex items-center gap-2 text-cp-xs">
          <input
            type="checkbox"
            checked={distribute}
            onChange={(e) => {
              setDistribute(e.target.checked)
              setMatch(false)
              if (e.target.checked && (!fromEq?.outputs.length || inputs.some((ref) => ref.equipmentId === fromEqId))) {
                setFromEqId('')
                setFromStart(1)
              }
              if (fromSide === 'inputs') setFromStart(1)
            }}
          />
          {t('bulk.distribute', 'Distribute outputs to multiple devices')}
        </label>
        {!distribute && <label className="flex items-center gap-2 text-cp-xs">
          <input type="checkbox" checked={match} onChange={(e) => {
            setMatch(e.target.checked)
            setFromStart(1)
            setToStart(1)
          }} />
          {t('bulk.match', 'Match ports automatically by signal standard')}
        </label>}
        <p className="text-cp-xs text-cp-text-muted">
          {match ? t('bulk.matchHint', 'Only free outputs and inputs with the same known signal standard and a compatible cable type are paired.')
            : distribute
            ? t('bulk.distributeHint', 'Add devices in order. Each gets the next output, starting at the selected port. Choose one input per device.')
            : t('bulk.intro', 'Creates N cables at once: source port i → target port i. Occupied target ports are skipped.')}
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Quelle */}
          <fieldset className="min-w-0 border border-cp-border p-2">
            <legend className="px-1 text-cp-xs text-cp-text-muted">
              {t('bulk.source', 'Source')}
            </legend>
            <label className="block">
              <span className="mb-1 block text-cp-xs text-cp-text-muted">{t('bulk.device', 'Device')}</span>
              <select
                value={fromEqId}
                onChange={(e) => {
                  setFromEqId(e.target.value)
                  setFromStart(1)
                }}
                className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
              >
                <option value="">—</option>
                {equipment.map((e) => (
                  <option key={e.id} value={e.id} disabled={distribute && (!e.outputs.length || inputs.some((ref) => ref.equipmentId === e.id))}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-2 block">
              <span className="mb-1 block text-cp-xs text-cp-text-muted">{t('bulk.side', 'Side')}</span>
              <select
                value={sourceSide}
                disabled={distribute || match}
                onChange={(e) => {
                  setFromSide(e.target.value as 'outputs' | 'inputs')
                  setFromStart(1)
                }}
                className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
              >
                <option value="outputs">{t('bulk.outputs', 'Outputs')}</option>
                <option value="inputs">{t('bulk.inputs', 'Inputs')}</option>
              </select>
            </label>
            <label className="mt-2 block">
              <span className="mb-1 block text-cp-xs text-cp-text-muted">
                {format(
                  t('bulk.startFrom', 'Start {side} (1..{total})'),
                  { side: sourceSide === 'outputs' ? 'Output' : 'Input', total: fromPorts.length },
                )}
              </span>
              <NumberInput
                integer
                min={1}
                max={Math.max(1, fromPorts.length)}
                value={fromStart}
                onChange={setFromStart}
                className="w-full border border-cp-border bg-cp-surface-3 p-1.5 font-mono text-cp-xs"
              />
            </label>
          </fieldset>

          {/* Ziel */}
          {distribute ? (
            <DistributionTargets
              devices={devices}
              sourceId={fromEqId}
              inputs={inputs}
              occupied={occupied}
              onChange={setInputs}
            />
          ) : (
            <fieldset className="min-w-0 border border-cp-border p-2">
              <legend className="px-1 text-cp-xs text-cp-text-muted">
                {t('bulk.target', 'Target')}
              </legend>
              <label className="block">
                <span className="mb-1 block text-cp-xs text-cp-text-muted">{t('bulk.device', 'Device')}</span>
                <select
                  value={toEqId}
                  onChange={(e) => {
                    setToEqId(e.target.value)
                    setToStart(1)
                  }}
                  className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
                >
                  <option value="">—</option>
                  {equipment.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-2 block">
                <span className="mb-1 block text-cp-xs text-cp-text-muted">{t('bulk.side', 'Side')}</span>
                <select
                  value={targetSide}
                  disabled={match}
                  onChange={(e) => {
                    setToSide(e.target.value as 'inputs' | 'outputs')
                    setToStart(1)
                  }}
                  className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
                >
                  <option value="inputs">{t('bulk.inputs', 'Inputs')}</option>
                  <option value="outputs">{t('bulk.outputs', 'Outputs')}</option>
                </select>
              </label>
              <label className="mt-2 block">
                <span className="mb-1 block text-cp-xs text-cp-text-muted">
                  {format(
                    t('bulk.startTo', 'Start {side} (1..{total})'),
                    { side: targetSide === 'inputs' ? 'Input' : 'Output', total: toPorts.length },
                  )}
                </span>
                <NumberInput
                  integer
                  min={1}
                  max={Math.max(1, toPorts.length)}
                  value={toStart}
                  onChange={setToStart}
                  className="w-full border border-cp-border bg-cp-surface-3 p-1.5 font-mono text-cp-xs"
                />
              </label>
            </fieldset>
          )}
        </div>

        {/* Anzahl + Kabel-Spec + Laenge */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="mb-1 block text-cp-xs text-cp-text-muted">{t('bulk.count', 'Cable count')}</span>
            <NumberInput
              integer
              min={1}
              value={requested}
              disabled={distribute}
              onChange={setCount}
              className="w-full border border-cp-border bg-cp-surface-3 p-1.5 font-mono text-cp-xs"
            />
          </label>
          <label className="block min-w-0 sm:col-span-2">
            <span className="mb-1 block text-cp-xs text-cp-text-muted">{t('bulk.spec', 'Cable type')}</span>
            <select
              value={cableSpecId}
              onChange={(e) => setCableSpecId(e.target.value)}
              className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
            >
              {allSpecs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.connectorType})
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-cp-xs text-cp-text-muted">{t('bulk.length', 'Length per cable (m)')}</span>
          <input
            type="number"
            min={0}
            step="0.5"
            value={lengthMeters}
            onChange={(e) => setLengthMeters(Math.max(0, Number(e.target.value) || 0))}
            className="w-32 border border-cp-border bg-cp-surface-3 p-1.5 font-mono text-cp-xs"
          />
        </label>

        {/* Preview */}
        <div className="border border-cp-border bg-cp-surface-3/40 p-2">
          <div aria-live="polite" className="mb-1 text-cp-xs text-cp-text-muted">
            {format(t('bulk.preview', 'Preview ({n}/{plan} cables)'), {
              n: planned.length,
              plan: requested,
            })}
          </div>
          {pairs.length === 0 && !planWillSkip ? (
            <p className="text-cp-xs text-cp-text-muted">
              {t('bulk.previewEmpty', 'Pick source/target and port range.')}
            </p>
          ) : (
            <ul className="max-h-32 space-y-0.5 overflow-auto text-cp-xs text-cp-text-secondary">
              {pairs.map(({ from, device, to, occupied }) => (
                <li key={from.id} className={occupied ? 'font-mono text-amber-400' : 'font-mono'}>
                  {from.name} → {distribute && `${device.name} · `}{to.name}
                  {match && ` · ${from.standard}`}
                  {occupied && <> {t('bulk.skipOccupied', '(occupied, skipped)')}</>}
                </li>
              ))}
            </ul>
          )}
          {pairs.length > planned.length && (
            <p className="mt-1 text-cp-xs text-amber-400">
              {format(t('bulk.occupiedCount', 'Occupied target ports will be skipped ({n}).'), { n: pairs.length - planned.length })}
            </p>
          )}
          {planWillSkip && (
            <p className="mt-1 flex items-start gap-1 text-cp-xs text-amber-400">
              <Icon icon={AlertTriangle} size="xs" className="mt-0.5 shrink-0" />
              {match ? t('bulk.noMatch', 'Fewer matching pairs than requested. Check standards, cable type and occupied ports.') : t('bulk.willSkip', 'Count exceeds available ports — extras are skipped.')}
            </p>
          )}
        </div>
      </div>
    </ModalShell>
  )
}
