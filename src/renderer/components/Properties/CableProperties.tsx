import { Pencil, AlertTriangle } from 'lucide-react'
import { ALL_CONNECTOR_TYPES } from '../../types/equipment'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { Icon } from '../shared/Icon'
import { cableCatalog } from '../../types/cableSpec'
import { useUiStore } from '../../store/uiStore'
import { useModule } from '../../store/settingsStore'
import { cableTypePatchFromPorts } from '../../lib/cableInheritance'
import { adapterVorschlag } from '../../lib/adapterVorschlag'
import { FotoListe } from './sections/FotoSection'
import type { Cable } from '../../types/cable'
import { LEITER_ROLLEN, type LeiterRolle } from '../../types/conductor'
import type { EquipmentItem, Port } from '../../types/equipment'
import { ColorField } from '../shared/ColorField'
import { v4 as uuidv4 } from 'uuid'
import { RoutingToggle } from '../shared/RoutingToggle'
import { format, useTranslation } from '../../lib/i18n'
import { installStatusText } from '../../lib/installStatusText'
import { STANDARD_LAYERS, LAYER_STYLES } from '../../lib/cableLayers'
import { netKeyOf, netPeerCount } from '../../lib/offPageNet'
import { sourceDestLabel } from '../../lib/cableLabel'
import { cableTouches } from '../../lib/portOccupancy'
import { kabelEnden, ortText } from '../../lib/kabelOrt'
import { SignalwegSection } from './SignalwegSection'
import { HausStreckeSection } from './HausStreckeSection'
import { SteckerKonfektionSection } from './SteckerKonfektionSection'
import { BuendelSection } from './BuendelSection'
import { KabelwegSection } from './KabelwegSection'
import { SteckerBelegungSection } from './SteckerBelegungSection'
import { AusstattungSection } from './AusstattungSection'
import type { Floor, LocationFrame } from '../../types/location'
import {
  INSTALL_STATUSES,
  type InstallStatus,
  type CableTestResult,
} from '../../types/lifecycle'

const EMPTY_LOCATIONS: LocationFrame[] = []
const EMPTY_FLOORS: Floor[] = []


/** #1222 — Vorschlaege fuer die Stecker je Kabelende: die bekannten
 *  Anschlusstypen und die Bauformen, die nur als Kabelende vorkommen
 *  (M8/M12 an Industrie-Ethernet, LC/SC/ST/FC an Glasfaser). Frei
 *  eintippbar bleibt es trotzdem. */
const KABEL_STECKER_VORSCHLAEGE: readonly string[] = [
  ...new Set<string>([...ALL_CONNECTOR_TYPES, 'RJ45', 'M8', 'M12', 'LC', 'SC', 'ST', 'FC', 'E2000', 'MPO', 'T568A', 'T568B']),
]

export const CableProperties = () => {
  const t = useTranslation()
  const selectedCableId = useProjectStore((state) => state.selectedCableId)
  const cable = useProjectStore((state) => state.project.cables.find((item) => item.id === selectedCableId))
  const equipment = useProjectStore((state) => state.project.equipment)
  const cables = useProjectStore((state) => state.project.cables)
  const updateCable = useProjectStore((state) => state.updateCable)
  const adapterEinsetzen = useProjectStore((state) => state.adapterEinsetzen)
  const anschlussListe = useProjectStore((state) => state.project.anschlussListe)
  const locations = useProjectStore((state) => state.project.locations ?? EMPTY_LOCATIONS)
  const floors = useProjectStore((state) => state.project.floors ?? EMPTY_FLOORS)
  const deleteCable = useProjectStore((state) => state.deleteCable)
  const setCableInstallStatus = useProjectStore((state) => state.setCableInstallStatus)
  const setCableTestResult = useProjectStore((state) => state.setCableTestResult)
  const openCableEdit = useUiStore((state) => state.openCableEdit)
  const cableLayersFromStore = useUiStore((state) => state.customLayers)
  // Modulares UI — Kabel-Lebenszyklus nur bei aktivem Festinstallations-Modul.
  const festinstallationModule = useModule('festinstallation')

  if (!cable) {
    return (
      <div className="text-cp-xs text-cp-text-muted">
        {t('cable.click.placeholder', 'Click a cable to see properties.')}
      </div>
    )
  }

  const routing = cable.routing ?? 'orthogonal'
  const spec = cable.cableSpecId ? cableCatalog.find((c) => c.id === cable.cableSpecId) : undefined

  // Inline endpoint editor: like in the dialog, but writes through directly.
  const portsOf = (eq?: EquipmentItem): (Port & { _side: 'in' | 'out' })[] => {
    if (!eq) return []
    const ins = (eq.inputs ?? []).map((p) => ({ ...p, _side: 'in' as const }))
    const outs = (eq.outputs ?? []).map((p) => ({ ...p, _side: 'out' as const }))
    return [...outs, ...ins]
  }
  const findPort = (eqId: string, portId: string): Port | undefined => {
    const eq = equipment.find((e) => e.id === eqId)
    return eq?.outputs.find((p) => p.id === portId) ?? eq?.inputs.find((p) => p.id === portId)
  }
  const portConflict = (eqId: string, portId: string): Cable | undefined => {
    if (!eqId || !portId) return undefined
    // #595 — Geraet UND Port (lib/portOccupancy).
    return cables.find(
      (c) => c.id !== cable.id && cableTouches(c, { equipmentId: eqId, portId }),
    )
  }
  const fromDev = equipment.find((e) => e.id === cable.fromEquipmentId)
  const toDev = equipment.find((e) => e.id === cable.toEquipmentId)
  const fromPort = findPort(cable.fromEquipmentId, cable.fromPortId)
  const toPort = findPort(cable.toEquipmentId, cable.toPortId)
  const fromConflict = portConflict(cable.fromEquipmentId, cable.fromPortId)
  const toConflict = portConflict(cable.toEquipmentId, cable.toPortId)
  const sortedEquipment = [...equipment].sort((a, b) => a.name.localeCompare(b.name))

  const onSelectFromEquipment = (id: string) => {
    const eq = equipment.find((e) => e.id === id)
    const first = eq?.outputs[0]?.id ?? eq?.inputs[0]?.id ?? ''
    updateCable(cable.id, { fromEquipmentId: id, fromPortId: first })
  }
  const onSelectToEquipment = (id: string) => {
    const eq = equipment.find((e) => e.id === id)
    const first = eq?.inputs[0]?.id ?? eq?.outputs[0]?.id ?? ''
    updateCable(cable.id, { toEquipmentId: id, toPortId: first })
  }

  // E-1 — die Verbindung stammt nicht aus der Hand des Planers. Zuerst im
  // Panel, nicht am Ende: Wer ein Kabel anklickt, soll das erfahren, BEVOR er
  // Laenge und Typ liest — sonst hat er die Zahlen schon geglaubt.
  const verbindungsBeleg = cable.specSource?.connection

  return (
    <div className="space-y-2 text-cp-xs">
      {verbindungsBeleg && (
        <div className="border border-cp-warn/60 bg-cp-warn/10 px-2 py-1.5">
          <div className="font-medium text-cp-warn">
            {t('cable.specSource.title', 'This connection is not evidenced')}
          </div>
          <div className="mt-0.5 text-cp-text-secondary">
            {format(
              t(
                'cable.specSource.body',
                'Origin: {source}. Check it against the installation before rigging — it appears on the cable list as it stands.',
              ),
              { source: verbindungsBeleg.source },
            )}
          </div>
        </div>
      )}
      {/* Spec info bar */}
      {spec && (
        <div className="flex items-center gap-1.5 border border-cp-border bg-cp-surface-1 px-2 py-1.5">
          <span
            className="inline-block h-3 w-3 shrink-0"
            style={{ backgroundColor: spec.color }}
          />
          <div className="min-w-0 flex-1">
            <div className="font-medium text-cp-text-bright truncate">{spec.name}</div>
            {cable.standard && (
              <div className="text-cp-xs text-cp-text-muted">{cable.standard}</div>
            )}
          </div>
          <button
            type="button"
            onClick={() => openCableEdit(cable.id)}
            className="shrink-0 bg-cp-surface-4 px-1.5 py-0.5 text-cp-xs hover:bg-cp-surface-5"
            title={t('cable.edit.typeStandard', 'Edit cable type / standard')}
            aria-label={t('cable.edit.typeStandard', 'Edit cable type / standard')}
          >
            <Icon icon={Pencil} size="xs" />
          </button>
        </div>
      )}
      {!spec && (
        <button
          type="button"
          onClick={() => openCableEdit(cable.id)}
          className="inline-flex w-full items-center justify-center gap-1.5 border border-dashed border-cp-surface-5 px-2 py-1 text-cp-text-muted hover:border-slate-400 hover:text-cp-text-bright"
        >
          <Icon icon={Pencil} size="xs" /> {t('cable.action.setTypeStandard', 'Set cable type / standard')}
        </button>
      )}
      {(() => {
        // ── #876 — was zwischen diese beiden Anschlüsse gehört ───────────
        //
        // Der Vorschlag steht HIER und nicht nur im Anlege-Dialog: die
        // meisten unpassenden Verbindungen entstehen nicht beim Ziehen,
        // sondern später — ein Gerät wird getauscht, ein Port umgesteckt.
        // Ein Hinweis, den es nur einmal beim Anlegen gibt, ist dann weg.
        //
        // Der KONVERTER bekommt keinen Knopf. Er hat einen Hersteller, eine
        // Bandbreite und einen Preis, und keine dieser Angaben steht im
        // Plan; ihn einzusetzen wäre eine Behauptung über ein Gerät, das
        // niemand gewählt hat.
        const vorschlag = adapterVorschlag(fromPort, toPort)
        if (vorschlag.art === 'keiner') return null
        const satz =
          vorschlag.art === 'geschlechtswandler'
            ? t('adapter.suggest.gender', 'Both ends are the same gender — a gender changer goes in between.')
            : vorschlag.art === 'adapter'
              ? t('adapter.suggest.adapter', 'These connectors do not mate directly — an adapter goes in between.')
              : t(
                  'adapter.suggest.converter',
                  'These are different signal families. That takes a converter — a device with power and a bandwidth limit, and one you pick yourself.',
                )
        return (
          <div className="flex items-center gap-2 border border-sky-700/50 bg-sky-950/30 px-2 py-1 text-cp-xs text-sky-200">
            <span className="flex-1 leading-snug">{satz}</span>
            {vorschlag.spec && (
              <button
                type="button"
                onClick={() => adapterEinsetzen(cable.id, vorschlag.spec!)}
                className="shrink-0 bg-sky-700/50 px-1.5 py-0.5 font-medium hover:bg-sky-600/60"
                title={t('adapter.insert.title', 'Insert it into this run — one undo step removes it again')}
              >
                {t('adapter.insert', 'Insert')}
              </button>
            )}
          </div>
        )
      })()}
      {/* #884 — Fotos an diesem Lauf. „So lag das Kabel" ist eine Aussage,
          für die es kein Feld gibt und nie eines geben wird. */}
      <div className="border-t border-cp-border-muted pt-2">
        <span className="mb-1 block text-cp-text-secondary">{t('foto.section', 'Photos')}</span>
        <FotoListe ziel={{ cableId: cable.id }} />
      </div>

      {(() => {
        // v7.9.125 — Kabel-Typ vs. Port-Connector-Mismatch.
        // Greift nur wenn beide Ports existieren und das Kabel
        // kein Konverter-Kabel ist. Klick laesst den User den
        // Typ aus den aktuellen Ports uebernehmen ohne den
        // globalen Inheritance-Toggle zu touchen.
        if (!fromPort || !toPort || cable.needsConverter) return null
        const typePatch = cableTypePatchFromPorts(cable, equipment)
        if (!typePatch) return null
        return (
          <div className="flex items-center gap-2 border border-amber-700/50 bg-amber-950/30 px-2 py-1 text-cp-xs text-amber-200">
            <span className="flex-1 leading-snug">
              {t('cable.typeMismatch.prefix', 'Cable type')} <strong>{cable.type}</strong> {t('cable.typeMismatch.suffix', 'does not match the ports')}
              ({fromPort.connectorType} ↔ {toPort.connectorType}).
            </span>
            <button
              type="button"
              onClick={() => updateCable(cable.id, typePatch)}
              className="shrink-0 bg-amber-700/40 px-1.5 py-0.5 font-medium hover:bg-amber-600/60"
              title={format(t('cable.typeMismatch.setTitle', 'Set cable type to {type}'), { type: typePatch.type })}
            >
              → {typePatch.type}
            </button>
          </div>
        )
      })()}
      <label className="block">
        <span className="mb-1 block text-cp-text-secondary">{t('cable.field.name', 'Name')}</span>
        <input
          value={cable.name}
          onChange={(event) => updateCable(cable.id, { name: event.target.value })}
          className="w-full border border-cp-border bg-cp-surface-1 p-2"
        />
        <button
          type="button"
          onClick={() =>
            updateCable(cable.id, {
              name: sourceDestLabel(cable, new Map(equipment.map((e) => [e.id, e]))),
            })
          }
          className="mt-1 text-cp-xs text-cp-accent hover:underline"
          title={t('cable.field.sourceDestTitle', 'Generate name from source → destination (AVIXA F501.01)')}
        >
          ↳ {t('cable.field.sourceDest', 'from source → destination')}
        </button>
      </label>
      {/* v7.9.68 / #182 — Bei Wireless-Links macht "Länge" keinen Sinn;
          stattdessen "Max. Reichweite" eintragen. */}
      {cable.wireless ? (
        <label className="block">
          <span className="mb-1 block text-cp-text-secondary">{t('cable.field.maxReach', 'Max. reach (m)')}</span>
          <input
            type="number"
            min={0}
            value={cable.maxRange ?? ''}
            placeholder={t('cable.field.maxReachPlaceholder', 'e.g. 100')}
            onChange={(event) => {
              const v = event.target.value
              updateCable(cable.id, { maxRange: v === '' ? undefined : Number(v) })
            }}
            className="w-full border border-cp-border bg-cp-surface-1 p-2"
          />
        </label>
      ) : (
        <label className="block">
          <span className="mb-1 block text-cp-text-secondary">{t('cable.field.length', 'Length (m)')}</span>
          <input
            type="number"
            min={0}
            value={cable.length}
            onChange={(event) => updateCable(cable.id, { length: Number(event.target.value) })}
            className="w-full border border-cp-border bg-cp-surface-1 p-2"
          />
        </label>
      )}
      {/* #1458 — Kabelweg, Zuschlag und Herkunft der Laenge. */}
      <KabelwegSection cable={cable} />
      {/* #1222 — Stecker je Ende. Dieselben Felder wie die Terminierung der
          Festinstallation (Pull-Liste), nicht ein zweites Paar daneben;
          die Stueckliste fuehrt das Kabel damit als eigene Zeile. Leer
          heisst: wie der Anschluss. */}
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-cp-text-secondary">{t('cable.field.endFrom', 'Connector at start')}</span>
          <input
            value={cable.terminationFrom ?? ''}
            list="cp-kabel-stecker"
            placeholder={fromPort?.connectorType ?? cable.type}
            onChange={(e) => updateCable(cable.id, { terminationFrom: e.target.value || undefined })}
            className="w-full border border-cp-border bg-cp-surface-1 p-1.5"
            title={t('cable.field.endTitle', 'Connector or termination at this end (e.g. M8, LC, T568B). Empty means the same as the port. The bill of materials lists mixed cables separately.')}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-cp-text-secondary">{t('cable.field.endTo', 'Connector at end')}</span>
          <input
            value={cable.terminationTo ?? ''}
            list="cp-kabel-stecker"
            placeholder={toPort?.connectorType ?? cable.type}
            onChange={(e) => updateCable(cable.id, { terminationTo: e.target.value || undefined })}
            className="w-full border border-cp-border bg-cp-surface-1 p-1.5"
            title={t('cable.field.endTitle', 'Connector or termination at this end (e.g. M8, LC, T568B). Empty means the same as the port. The bill of materials lists mixed cables separately.')}
          />
        </label>
        <datalist id="cp-kabel-stecker">
          {KABEL_STECKER_VORSCHLAEGE.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
      <ColorField
        label={t('cable.field.color', 'Colour')}
        value={cable.color}
        onChange={(color) => updateCable(cable.id, { color })}
      />

      {/* v7.9.85 / #123 — Layer-Auswahl. Standard-Layer + Custom-Layer aus uiStore.
          v7.9.95: 'Other' ist jetzt ein vollwertiger Standard-Layer, daher
          kein leerer "ungrouped"-Eintrag mehr. Wenn das Feld doch leer ist
          (legacy), behandelt isCableVisibleByLayer es wie 'other'. */}
      <label className="block">
        <span className="mb-1 block text-cp-text-secondary">{t('cable.field.layer', 'Layer')}</span>
        <select
          value={cable.layer ?? 'other'}
          onChange={(event) =>
            updateCable(cable.id, { layer: event.target.value || undefined })
          }
          className="w-full border border-cp-border bg-cp-surface-1 p-2"
          title={t('cable.field.layerTitle', 'Works with the layer filter in the toolbar (layer chips)')}
        >
          {STANDARD_LAYERS.map((l) => (
            <option key={l} value={l}>
              {LAYER_STYLES[l].icon} {LAYER_STYLES[l].label}
            </option>
          ))}
          {cableLayersFromStore.length > 0 && (
            <optgroup label={t('cable.optgroup.custom', 'Custom')}>
              {cableLayersFromStore.map((l) => (
                <option key={l} value={l}>
                  ◆ {l}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>

      <SteckerKonfektionSection
        cable={cable}
        connectorFrom={fromPort?.connectorType}
        connectorTo={toPort?.connectorType}
      />
      <SteckerBelegungSection
        cable={cable}
        connectorType={fromPort?.connectorType ?? toPort?.connectorType}
        von={`${fromDev?.name ?? ''} · ${fromPort?.name ?? ''}`}
        nach={`${toDev?.name ?? ''} · ${toPort?.name ?? ''}`}
      />
      <AusstattungSection cable={cable} />

      {/* Festinstallation — Lebenszyklus: Status, Trasse, Mantel,
          Terminierung und Mess-/Test-Ergebnis. Nur bei aktivem Modul. */}
      {festinstallationModule && (
      <details className="border border-cp-border bg-cp-surface-3/40">
        <summary className="cursor-pointer select-none px-2 py-1.5 text-cp-xs font-semibold text-cp-text-muted hover:bg-cp-surface-2/40">
          {t('lifecycle.cableSection', 'Fixed install / lifecycle')}
        </summary>
        <div className="space-y-2 border-t border-cp-border p-2">
          <label className="block">
            <span className="mb-1 block text-cp-text-secondary">{t('lifecycle.status', 'Status')}</span>
            <select
              value={cable.installStatus ?? ''}
              onChange={(e) =>
                setCableInstallStatus(
                  cable.id,
                  (e.target.value || undefined) as InstallStatus | undefined,
                )
              }
              className="w-full border border-cp-border bg-cp-surface-1 p-2"
            >
              <option value="">{t('lifecycle.statusNone', '— no status —')}</option>
              {INSTALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {installStatusText(s, t)}
                </option>
              ))}
            </select>
          </label>
          <BuendelSection cable={cable} />
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-cp-text-secondary">{t('lifecycle.pathway', 'Pathway / route')}</span>
              <input
                value={cable.pathway ?? ''}
                onChange={(e) => updateCable(cable.id, { pathway: e.target.value || undefined })}
                className="w-full border border-cp-border bg-cp-surface-1 p-1.5"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-cp-text-secondary">{t('lifecycle.jacket', 'Jacket/fire rating')}</span>
              <input
                value={cable.jacketRating ?? ''}
                placeholder="CM / CMR / CMP / LSZH"
                onChange={(e) => updateCable(cable.id, { jacketRating: e.target.value || undefined })}
                className="w-full border border-cp-border bg-cp-surface-1 p-1.5"
              />
            </label>
            {/* #885 — die belegte Faser, je Ende. Die Auswahl erscheint nur,
                wo die Buchse ueberhaupt aufgeteilt ist: an einer LC-Duplex
                gibt es nichts zu waehlen, und ein leeres Menue dort waere
                eine Frage ohne Antwortmoeglichkeit. */}
            {(fromPort?.fasern?.length ?? 0) > 0 && (
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('fibre.strandFrom', 'Fibre A')}
                </span>
                <select
                  value={cable.faserVon ?? ''}
                  onChange={(e) =>
                    updateCable(cable.id, {
                      faserVon: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-full border border-cp-border bg-cp-surface-1 p-1.5"
                >
                  <option value="">{t('fibre.strandNone', '— not stated —')}</option>
                  {[...(fromPort?.fasern ?? [])]
                    .sort((a, b) => a.position - b.position)
                    .map((f) => (
                      <option key={f.id} value={f.position}>
                        {f.rolle === 'unbestimmt'
                          ? String(f.position)
                          : `${f.position} ${f.rolle.toUpperCase()}`}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {(toPort?.fasern?.length ?? 0) > 0 && (
              <label className="block">
                <span className="mb-1 block text-cp-text-secondary">
                  {t('fibre.strandTo', 'Fibre B')}
                </span>
                <select
                  value={cable.faserNach ?? ''}
                  onChange={(e) =>
                    updateCable(cable.id, {
                      faserNach: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-full border border-cp-border bg-cp-surface-1 p-1.5"
                >
                  <option value="">{t('fibre.strandNone', '— not stated —')}</option>
                  {[...(toPort?.fasern ?? [])]
                    .sort((a, b) => a.position - b.position)
                    .map((f) => (
                      <option key={f.id} value={f.position}>
                        {f.rolle === 'unbestimmt'
                          ? String(f.position)
                          : `${f.position} ${f.rolle.toUpperCase()}`}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          {/* Mess-/Test-Ergebnis */}
          <div className="border border-cp-border-muted bg-cp-surface-1/40 p-1.5">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-cp-xs text-cp-text-secondary">{t('lifecycle.test', 'Measurement/test result')}</span>
              {cable.testResult && (
                <button
                  type="button"
                  onClick={() => setCableTestResult(cable.id, undefined)}
                  className="px-1 py-0.5 text-cp-xs text-cp-text-muted hover:bg-cp-surface-3"
                >
                  {t('common.clear', 'Clear')}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={cable.testResult?.result ?? ''}
                onChange={(e) => {
                  const v = e.target.value
                  if (!v) {
                    setCableTestResult(cable.id, undefined)
                    return
                  }
                  const next: CableTestResult = {
                    ...(cable.testResult ?? {}),
                    result: v as 'pass' | 'fail',
                    testedAt: cable.testResult?.testedAt ?? new Date().toISOString(),
                  }
                  setCableTestResult(cable.id, next)
                }}
                className="border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs"
              >
                <option value="">{t('lifecycle.testNone', '— not tested —')}</option>
                <option value="pass">PASS</option>
                <option value="fail">FAIL</option>
              </select>
              <input
                type="number"
                step="0.1"
                value={cable.testResult?.marginDb ?? ''}
                placeholder={t('lifecycle.margin', 'Margin dB')}
                disabled={!cable.testResult}
                onChange={(e) =>
                  cable.testResult &&
                  setCableTestResult(cable.id, {
                    ...cable.testResult,
                    marginDb: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                className="border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs disabled:opacity-40"
              />
              <input
                value={cable.testResult?.standard ?? ''}
                placeholder={t('lifecycle.testStd', 'Standard/limit')}
                disabled={!cable.testResult}
                onChange={(e) =>
                  cable.testResult &&
                  setCableTestResult(cable.id, {
                    ...cable.testResult,
                    standard: e.target.value || undefined,
                  })
                }
                className="border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs disabled:opacity-40"
              />
              <input
                value={cable.testResult?.reportRef ?? ''}
                placeholder={t('lifecycle.reportRef', 'Report file')}
                disabled={!cable.testResult}
                onChange={(e) =>
                  cable.testResult &&
                  setCableTestResult(cable.id, {
                    ...cable.testResult,
                    reportRef: e.target.value || undefined,
                  })
                }
                className="border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs disabled:opacity-40"
              />
            </div>
          </div>
        </div>
      </details>
      )}

      {/* #363 — Multicore/Snake-Zuordnung: Kabel mit gleichem Namen bilden
          ein Bündel. Datalist schlägt bereits vergebene Namen vor. */}
      <label className="block">
        <span className="mb-1 block text-cp-text-secondary">
          {t('cable.field.multicore', 'Multicore / snake')}{' '}
          <span className="text-cp-text-faint">({t('common.optional', 'optional')})</span>
        </span>
        <input
          list="cp-multicore-names"
          value={cable.multicoreName ?? ''}
          placeholder={t('cable.field.multicorePlaceholder', 'e.g. "Snake-1", "FOH-Loom"')}
          onChange={(event) =>
            updateCable(cable.id, { multicoreName: event.target.value.trim() || undefined })
          }
          className="w-full border border-cp-border bg-cp-surface-1 p-2"
          title={t(
            'cable.field.multicoreTitle',
            'Cables sharing a name form one physical bundle — the BOM counts it as one item.',
          )}
        />
        <datalist id="cp-multicore-names">
          {[...new Set(cables.map((c) => c.multicoreName).filter((n): n is string => !!n))].map(
            (n) => (
              <option key={n} value={n} />
            ),
          )}
        </datalist>
      </label>

      {/* B-45 — welche Leiter DIESE Leitung fuehrt, und zu welchem Anschluss
          sie gehoert.

          Nicht dasselbe wie „Multicore / Snake" darueber, auch wenn es so
          aussieht: der Multicore-Name sagt „diese Kabel stecken in EINEM
          Mantel, zaehle sie als ein Stueck". Das Anschluss sagt „diese getrennt
          gezogenen Leitungen bilden EINEN Anschluss, und er muss diese Leiter
          haben". Nur das Zweite kann merken, dass die vierte von fuenf
          Leitungen fehlt. */}
      <details className="border border-cp-border bg-cp-surface-3/40">
        <summary className="cursor-pointer select-none px-2 py-1.5 text-cp-xs font-semibold text-cp-text-muted hover:bg-cp-surface-2/40">
          {t('adern.cableSection', 'Conductors (power)')}
        </summary>
        <div className="space-y-2 border-t border-cp-border p-2">
          <label className="block text-cp-xs">
            <span className="mb-1 block text-cp-text-secondary">
              {t('adern.cable.anschluss', 'Belongs to connection')}
            </span>
            <select
              className="w-full border border-cp-border bg-cp-surface-1 p-2"
              value={cable.anschlussId ?? ''}
              onChange={(e) => updateCable(cable.id, { anschlussId: e.target.value || undefined })}
            >
              <option value="">{t('adern.cable.anschlussNone', 'to none')}</option>
              {(anschlussListe ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          {(anschlussListe ?? []).length === 0 && (
            <div className="text-cp-xs text-cp-text-muted">
              {t(
                'adern.cable.noAnschluss',
                'No connection created yet — under "Tools → Conductors and colour standards".',
              )}
            </div>
          )}

          <div className="text-cp-xs text-cp-text-secondary">
            {t('adern.cable.adern', 'Conductors in this line')}
          </div>
          {(cable.adern ?? []).map((a, i) => (
            <div key={a.id} className="flex flex-wrap items-center gap-1">
              <select
                className="border border-cp-border bg-cp-surface-1 px-1 py-1 text-cp-xs"
                value={a.rolle}
                onChange={(e) =>
                  updateCable(cable.id, {
                    adern: (cable.adern ?? []).map((x, j) =>
                      j === i ? { ...x, rolle: e.target.value as LeiterRolle } : x,
                    ),
                  })
                }
                aria-label={t('adern.cable.rolle', 'Conductor')}
              >
                {LEITER_ROLLEN.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <input
                className="min-w-0 flex-1 border border-cp-border bg-cp-surface-1 px-1 py-1 text-cp-xs"
                value={a.farbe ?? ''}
                placeholder={t('adern.cable.farbe', 'Colour (empty = from the standard)')}
                onChange={(e) =>
                  updateCable(cable.id, {
                    adern: (cable.adern ?? []).map((x, j) =>
                      j === i ? { ...x, farbe: e.target.value || undefined } : x,
                    ),
                  })
                }
                aria-label={t('adern.cable.farbe', 'Colour (empty = from the standard)')}
              />
              <input
                className="min-w-0 flex-1 border border-cp-border bg-cp-surface-1 px-1 py-1 text-cp-xs"
                value={a.abweichungsgrund ?? ''}
                placeholder={t('adern.cable.grund', 'Reason, if deviating')}
                onChange={(e) =>
                  updateCable(cable.id, {
                    adern: (cable.adern ?? []).map((x, j) =>
                      j === i ? { ...x, abweichungsgrund: e.target.value || undefined } : x,
                    ),
                  })
                }
                aria-label={t('adern.cable.grund', 'Reason, if deviating')}
              />
              <button
                type="button"
                className="bg-red-700 px-1.5 py-1 text-cp-xs hover:bg-red-600"
                onClick={() =>
                  updateCable(cable.id, {
                    adern:
                      (cable.adern ?? []).length > 1
                        ? (cable.adern ?? []).filter((_, j) => j !== i)
                        : undefined,
                  })
                }
                aria-label={t('common.delete', 'Delete')}
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="bg-cp-ok text-white px-2 py-1 text-cp-xs hover:brightness-110"
            onClick={() =>
              updateCable(cable.id, {
                adern: [
                  ...(cable.adern ?? []),
                  {
                    id: `ader-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                    // Vorgabe `frei` und NICHT L1: eine geratene Rolle sähe in
                    // der Ziehliste aus wie eine Angabe, und ein falsch als N
                    // geführter Aussenleiter ist eine Gefahr.
                    rolle: 'frei' as LeiterRolle,
                  },
                ],
              })
            }
          >
            {t('adern.cable.add', '+ Conductor')}
          </button>
        </div>
      </details>

      {/* #368 — Tie-Line / Festverbindung (permanente Haus-/Dauerleitung). */}
      <label className="flex items-center gap-2 text-[12px] text-cp-text-secondary">
        <input
          type="checkbox"
          checked={!!cable.isTieLine}
          onChange={(event) => updateCable(cable.id, { isTieLine: event.target.checked || undefined })}
        />
        {t('cable.field.tieLine', 'Tie-line / permanent link')}
      </label>

      {/* #221 — Off-Page-/Pfeil-Connector. Statt einer Linie quer über den
          Plan wird an jedem Ende ein benanntes Connector-Symbol gezeichnet.
          Segmente mit gleichem Netznamen bilden ein gemeinsames Netz. */}
      <div className="border border-cp-border bg-cp-surface-3/50 p-2 space-y-2">
        <label className="flex items-center gap-2 text-cp-xs text-cp-text-secondary cursor-pointer">
          <input
            type="checkbox"
            checked={!!cable.offPage}
            onChange={(event) => {
              const on = event.target.checked
              updateCable(cable.id, {
                offPage: on || undefined,
                ...(on && !cable.netName ? { netName: cable.name } : {}),
              })
            }}
          />
          <span className="font-semibold">
            {t('cable.field.offPage', 'Off-page connection (arrow connector)')}
          </span>
        </label>
        {cable.offPage && (
          <div className="pl-5 space-y-1">
            <label className="block">
              <span className="mb-0.5 block text-cp-xs text-cp-text-muted">
                {t('cable.field.netName', 'Net / signal name')}
              </span>
              <input
                list="cp-offpage-nets"
                value={cable.netName ?? ''}
                placeholder={cable.name}
                onChange={(event) =>
                  updateCable(cable.id, { netName: event.target.value.trim() || undefined })
                }
                className="w-full border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs"
              />
              <datalist id="cp-offpage-nets">
                {[
                  ...new Set(
                    cables
                      .filter((c) => c.offPage)
                      .map((c) => netKeyOf(c))
                      .filter((n): n is string => !!n),
                  ),
                ].map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </label>
            {(() => {
              const peers = netPeerCount(cables, cable)
              const key = netKeyOf(cable)
              return (
                <p className={`text-cp-xs ${peers > 0 ? 'text-amber-300' : 'text-cp-text-muted'}`}>
                  {peers > 0
                    ? format(
                        t(
                          'cable.offPage.netPeers',
                          '{n} more segment(s) in net “{net}” — linked logically.',
                        ),
                        { n: peers, net: key ?? '' },
                      )
                    : t(
                        'cable.offPage.netSolo',
                        'First segment. A second one with the same net name links automatically.',
                      )}
                </p>
              )
            })()}
          </div>
        )}
      </div>

      <SignalwegSection cable={cable} />
      <HausStreckeSection cable={cable} />

      {/* Endpoint editor — inline accordion (open by default) so users can
          re-route a cable from the properties panel without opening a dialog. */}
      <details open className="border border-cp-border bg-cp-surface-3/50">
        <summary className="cursor-pointer select-none px-2 py-1.5 text-cp-xs text-cp-text-secondary hover:bg-cp-surface-2/40">
          <span className="font-semibold text-cp-text-muted">
            {t('cable.field.connection', 'Connection')}
          </span>
          <span className="ml-2 text-cp-text-secondary">
            {fromDev?.name ?? '?'} · {fromPort?.name ?? cable.fromPortId}
            <span className="mx-1 text-cp-text-faint">→</span>
            {toDev?.name ?? '?'} · {toPort?.name ?? cable.toPortId}
          </span>
          {/* #912 — wo die Enden sitzen: Etage · Raum, aus der Lage im Rahmen. */}
          {(() => {
            const { von, nach } = kabelEnden(cable, { equipment, locations, floors })
            const a = ortText(von)
            const b = ortText(nach)
            if (!a && !b) return null
            return (
              <span className="mt-0.5 block text-cp-text-muted">
                {a || t('cable.location.none', 'no room')}
                <span className="mx-1 text-cp-text-faint">→</span>
                {b || t('cable.location.none', 'no room')}
              </span>
            )
          })()}
        </summary>
        <div className="border-t border-cp-border p-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-0.5 text-cp-xs text-cp-text-muted">{t('cable.fromDeviceShort', 'From device')}</div>
              <select
                aria-label={t('cable.aria.fromDevice', 'Source device')}
                value={cable.fromEquipmentId}
                onChange={(e) => onSelectFromEquipment(e.target.value)}
                className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
              >
                {sortedEquipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.name}
                  </option>
                ))}
              </select>
              <div className="mt-1 text-cp-xs text-cp-text-muted">{t('cable.portShort', 'Port')}</div>
              <select
                aria-label={t('cable.aria.fromPort', 'Source port')}
                value={cable.fromPortId}
                onChange={(e) => updateCable(cable.id, { fromPortId: e.target.value })}
                className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
              >
                {portsOf(fromDev).map((p) => {
                  const inUse = !!portConflict(cable.fromEquipmentId, p.id)
                  return (
                    <option key={p.id} value={p.id}>
                      {p._side === 'out' ? '⇢ ' : '⇠ '}
                      {p.name} ({p.connectorType}){inUse ? ' • ' + t('cable.port.busy', 'in use') : ''}
                    </option>
                  )
                })}
              </select>
            </div>
            <div>
              <div className="mb-0.5 text-cp-xs text-cp-text-muted">{t('cable.toDeviceShort', 'To device')}</div>
              <select
                aria-label={t('cable.aria.toDevice', 'Target device')}
                value={cable.toEquipmentId}
                onChange={(e) => onSelectToEquipment(e.target.value)}
                className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
              >
                {sortedEquipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.name}
                  </option>
                ))}
              </select>
              <div className="mt-1 text-cp-xs text-cp-text-muted">{t('cable.portShort', 'Port')}</div>
              <select
                aria-label={t('cable.aria.toPort', 'Target port')}
                value={cable.toPortId}
                onChange={(e) => updateCable(cable.id, { toPortId: e.target.value })}
                className="w-full border border-cp-border bg-cp-surface-3 p-1.5 text-cp-xs"
              >
                {portsOf(toDev).map((p) => {
                  const inUse = !!portConflict(cable.toEquipmentId, p.id)
                  return (
                    <option key={p.id} value={p.id}>
                      {p._side === 'out' ? '⇢ ' : '⇠ '}
                      {p.name} ({p.connectorType}){inUse ? ' • ' + t('cable.port.busy', 'in use') : ''}
                    </option>
                  )
                })}
              </select>
            </div>
          </div>
          {fromConflict && (
            <div className="mt-2 flex items-center gap-1 bg-amber-900/50 px-2 py-1 text-cp-xs text-amber-100">
              <Icon icon={AlertTriangle} size="xs" className="shrink-0" />
              {format(t('cable.warn.fromBusy', 'Source port already in use by "{name}".'), { name: fromConflict.name })}
            </div>
          )}
          {toConflict && (
            <div className="mt-1 flex items-center gap-1 bg-amber-900/50 px-2 py-1 text-cp-xs text-amber-100">
              <Icon icon={AlertTriangle} size="xs" className="shrink-0" />
              {format(t('cable.warn.toBusy', 'Target port already in use by "{name}".'), { name: toConflict.name })}
            </div>
          )}
          {/* #48 Converter-Vorschlag: Connector-Typ-Mismatch erkennen und passende
              Geräte aus der Library als klickbare Vorschläge listen. */}
          <ConnectorMismatchHint
            fromPort={fromPort}
            toPort={toPort}
            cableId={cable.id}
            fromEquipmentId={cable.fromEquipmentId}
            toEquipmentId={cable.toEquipmentId}
          />
        </div>
      </details>

      <div>
        <span className="mb-1 block text-cp-text-secondary">{t('cable.field.routing', 'Routing')}</span>
        <RoutingToggle
          value={routing}
          onChange={(value) =>
            updateCable(cable.id, { routing: value, waypoints: undefined })
          }
        />
      </div>

      <label className="block">
        <span className="mb-1 block text-cp-text-secondary">{format(t('cable.field.strokeWidth', 'Stroke width ({width}px)'), { width: cable.strokeWidth ?? 2.5 })}</span>
        <input
          type="range"
          min={1}
          max={8}
          step={0.5}
          value={cable.strokeWidth ?? 2.5}
          onChange={(event) => updateCable(cable.id, { strokeWidth: Number(event.target.value) })}
          className="w-full"
        />
      </label>

      <div>
        {/* v7.9.112 / Issue #234 — Label-Position als 4er-Picker statt
            3 Slots + separater Hide-Checkbox. Vierter Slot 'Aus'
            blendet das Label aus, kein 'ausblenden'-Toggle mehr noetig.
            Globaler Hide-Toggle gibt's zusaetzlich in der Toolbar. */}
        <div className="mb-1 flex items-center justify-between">
          <span className="text-cp-text-secondary">{t('cable.field.labelPosition', 'Label position')}</span>
        </div>
        {(() => {
          // Issue #234 — kein extra "Aus"-Button mehr. Wenn keine
          // der drei Positionen aktiv ist, ist das Label ausgeblendet
          // (labelPosition='none'). Klick auf aktiven Toggle deaktiviert
          // ihn → Label verschwindet.
          const isHidden = cable.labelPosition === 'none'
          const activePos = cable.labelPosition ?? 'center'
          const positions = [
            { id: 'source' as const, label: '← ' + t('cable.label.start', 'Start') },
            { id: 'center' as const, label: t('cable.label.center', 'Center') },
            { id: 'target' as const, label: t('cable.label.end', 'End') + ' →' },
          ]
          return (
            <>
              <div className="flex gap-1">
                {positions.map((p) => {
                  const isActive =
                    !isHidden && cable.labelT === undefined && activePos === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        updateCable(cable.id, {
                          // Toggle: wenn schon aktiv → deaktivieren
                          // (labelPosition='none' = Label aus).
                          labelPosition: isActive ? 'none' : p.id,
                          labelT: undefined,
                          labelHidden: undefined,
                        })
                      }
                      title={
                        isActive
                          ? `${p.label} — ${t('cable.label.clickToHide', 'Click to hide the label')}`
                          : `${p.label}`
                      }
                      className={`flex-1 border px-2 py-1 text-cp-xs ${
                        isActive
                          ? 'border-cp-accent bg-sky-800 text-white'
                          : 'border-cp-border bg-cp-surface-1 text-cp-text-secondary hover:bg-cp-surface-2'
                      }`}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>
              {isHidden && (
                <p className="mt-1 text-cp-xs text-cp-text-muted">
                  {t('cable.label.hiddenHint', 'Label hidden — click one of the three positions to show it again.')}
                </p>
              )}
              <div className={`mt-2 flex items-center gap-2 text-cp-xs ${isHidden ? 'opacity-40' : ''}`}>
                <span className="text-cp-text-faint">{t('cable.field.labelSlider', 'Slider:')}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  disabled={isHidden}
                  value={
                    typeof cable.labelT === 'number'
                      ? cable.labelT
                      : (activePos === 'source'
                          ? 0.15
                          : activePos === 'target'
                            ? 0.85
                            : 0.5)
                  }
                  onChange={(e) =>
                    updateCable(cable.id, { labelT: Number(e.target.value) })
                  }
                  className="flex-1 accent-sky-500"
                  title={t('cable.field.labelSliderTitle', 'Fine-tune label along the cable (0 = start, 1 = end)')}
                />
                <span className="w-10 text-right font-mono text-cp-text-muted">
                  {Math.round(
                    (typeof cable.labelT === 'number'
                      ? cable.labelT
                      : activePos === 'source'
                        ? 0.15
                        : activePos === 'target'
                          ? 0.85
                          : 0.5) * 100,
                  )}
                  %
                </span>
                {typeof cable.labelT === 'number' && (
                  <button
                    type="button"
                    onClick={() => updateCable(cable.id, { labelT: undefined })}
                    className="bg-cp-surface-2 px-1 py-0.5 text-cp-xs text-cp-text-muted hover:bg-cp-surface-4"
                    title={t('cable.field.labelSliderReset', 'Reset slider — preset becomes active again')}
                  >
                    reset
                  </button>
                )}
              </div>
            </>
          )
        })()}
      </div>

      {/* v7.9.127 — Per-Kabel Override fuer Endpoint-Labels (Pfeile
          ans andere Kabel-Ende). Default 'Auto' folgt dem Global-
          Toggle in Settings -> Editing. */}
      <div className="border border-cp-border-muted bg-cp-surface-3/40 p-1.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-cp-text-secondary">{t('cable.field.endpointLabels', 'Endpoint labels (→ pointing to the other end)')}</span>
        </div>
        <div className="flex gap-1">
          {[
            { id: undefined, label: t('cable.endpointLabels.auto', 'Auto'), title: t('cable.endpointLabels.autoTitle', 'Follows Settings → Editing → Show endpoint labels') },
            { id: 'show' as const, label: '✓ ' + t('cable.endpointLabels.show', 'Show'), title: t('cable.endpointLabels.showTitle', 'Always show, regardless of the settings toggle') },
            { id: 'hide' as const, label: '✕ ' + t('cable.endpointLabels.hide', 'Hide'), title: t('cable.endpointLabels.hideTitle', 'Always hide, regardless of the settings toggle') },
          ].map((opt) => {
            const active = (cable.endpointLabels ?? undefined) === opt.id
            return (
              <button
                key={opt.label}
                type="button"
                title={opt.title}
                onClick={() => updateCable(cable.id, { endpointLabels: opt.id })}
                className={`flex-1 px-1.5 py-1 text-cp-xs ${
                  active
                    ? 'bg-emerald-700/40 text-emerald-100 ring-1 ring-emerald-500'
                    : 'bg-cp-surface-2 text-cp-text-secondary hover:bg-cp-surface-4'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1">
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={cable.dashed ?? false}
            onChange={(event) => updateCable(cable.id, { dashed: event.target.checked })}
          />
          {t('cable.field.dashed', 'Dashed')}
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={cable.arrowStart ?? false}
            onChange={(event) => updateCable(cable.id, { arrowStart: event.target.checked })}
          />
          {t('cable.field.arrowStart', 'Arrow ◄')} ◄
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={cable.arrowEnd ?? true}
            onChange={(event) => updateCable(cable.id, { arrowEnd: event.target.checked })}
          />
          {t('cable.field.arrowEnd', 'Arrow ►')} ►
        </label>
        <label
          className="flex items-center gap-1"
          title={t('cable.field.bidirectionalTitle', 'Bidirectional cable (e.g. USB, Ethernet, fibre) — arrows on both sides')}
        >
          <input
            type="checkbox"
            checked={cable.bidirectional ?? false}
            onChange={(event) => updateCable(cable.id, { bidirectional: event.target.checked })}
          />
          {t('cable.field.bidirectional', 'Bidirectional cable')} ⇌
        </label>
      </div>

      <div className="border border-cp-border bg-cp-surface-3/50 p-2 space-y-2">
        <label className="flex items-center gap-2 text-cp-xs text-cp-text-secondary cursor-pointer">
          <input
            type="checkbox"
            checked={cable.wireless ?? false}
            onChange={(event) => updateCable(cable.id, { wireless: event.target.checked, dashed: event.target.checked ? true : cable.dashed })}
          />
          <span className="font-semibold">{t('cable.field.wireless', 'Wireless connection (no cable)')}</span>
        </label>
        {cable.wireless && (
          <div className="grid grid-cols-2 gap-2 pl-5">
            <label className="block">
              <span className="mb-0.5 block text-cp-xs text-cp-text-muted">{t('cable.field.frequencyLabel', 'Frequency (e.g. 5.8 GHz)')}</span>
              <input
                value={cable.frequency ?? ''}
                onChange={(event) => updateCable(cable.id, { frequency: event.target.value || undefined })}
                placeholder={t('cable.field.frequencyPlaceholder', 'e.g. 5.8 GHz, 600 MHz')}
                className="w-full border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-cp-xs text-cp-text-muted">{t('cable.field.channelLabel', 'Channel')}</span>
              <input
                value={cable.wifiChannel ?? ''}
                onChange={(event) => updateCable(cable.id, { wifiChannel: event.target.value || undefined })}
                placeholder={t('cable.field.channelPlaceholder', 'e.g. 36, 6, 149')}
                className="w-full border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs"
              />
            </label>
          </div>
        )}
      </div>

      <label className="block">
        <span className="mb-1 block text-cp-text-secondary">{t('cable.field.notes', 'Notes')}</span>
        <textarea
          value={cable.notes}
          onChange={(event) => updateCable(cable.id, { notes: event.target.value })}
          rows={2}
          className="w-full border border-cp-border bg-cp-surface-1 p-2"
        />
      </label>

      <button
        type="button"
        onClick={() => deleteCable(cable.id)}
        className="w-full bg-red-700 px-2 py-1 text-white hover:bg-red-600"
      >
        {t('cable.action.delete', 'Delete cable')}
      </button>
    </div>
  )
}

/**
 * Issue #48: Show a warning when the cable's two endpoints use different
 * connector types and surface library templates that can bridge them
 * (i.e. converters with at least one input matching the source connector
 * AND at least one output matching the target connector). Clicking a
 * converter inserts it on the canvas mid-way between the two devices and
 * splits the cable into source→converter and converter→target.
 */
const ConnectorMismatchHint = ({
  fromPort,
  toPort,
  cableId,
  fromEquipmentId,
  toEquipmentId,
}: {
  fromPort: Port | undefined
  toPort: Port | undefined
  cableId: string
  fromEquipmentId: string
  toEquipmentId: string
}) => {
  const customLibrary = useProjectStore((s) => s.customLibrary)
  const equipment = useProjectStore((s) => s.project.equipment)
  const importEquipment = useProjectStore((s) => s.importEquipment)
  const updateCable = useProjectStore((s) => s.updateCable)
  const queueConnection = useProjectStore((s) => s.queueConnection)
  const createCableFromPending = useProjectStore((s) => s.createCableFromPending)
  const t = useTranslation()

  if (!fromPort || !toPort) return null
  if (fromPort.connectorType === toPort.connectorType) return null

  const matches = customLibrary.filter(
    (tpl) =>
      !tpl.hidden &&
      (tpl.inputs ?? []).some((p) => p.connectorType === fromPort.connectorType) &&
      (tpl.outputs ?? []).some((p) => p.connectorType === toPort.connectorType),
  )

  const fromDev = equipment.find((e) => e.id === fromEquipmentId)
  const toDev = equipment.find((e) => e.id === toEquipmentId)

  return (
    <div className="mt-2 border border-amber-700/60 bg-amber-900/30 px-2 py-1.5 text-cp-xs text-amber-100">
      <div className="flex items-center gap-1">
        <Icon icon={AlertTriangle} size="xs" className="shrink-0" />
        {format(
          t('cable.warn.connectorMismatch', 'Connector types differ: {from} ↔ {to}'),
          { from: fromPort.connectorType, to: toPort.connectorType },
        )}
      </div>
      {matches.length > 0 ? (
        <>
          <div className="mt-1 text-amber-200">{t('cable.warn.converterSuggest', 'Matching converters from your library:')}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {matches.slice(0, 8).map((tpl) => (
              <button
                key={tpl.name}
                type="button"
                onClick={() => {
                  if (!fromDev || !toDev) return
                  const matchingIn = tpl.inputs?.find((p) => p.connectorType === fromPort.connectorType)
                  const matchingOut = tpl.outputs?.find((p) => p.connectorType === toPort.connectorType)
                  if (!matchingIn || !matchingOut) return
                  // Pre-mint the converter's equipment id and port ids so we
                  // can wire up the cable splits right after importEquipment.
                  // (addEquipment is set()-only and doesn't return the id; we
                  // build the EquipmentItem ourselves and use importEquipment
                  // which preserves explicit ids — this keeps the in-place
                  // wiring atomic instead of guessing the new id later.)
                  const newId = uuidv4()
                  const newInPortId = uuidv4()
                  const newOutPortId = uuidv4()
                  const midX = (fromDev.x + toDev.x) / 2
                  const midY = (fromDev.y + toDev.y) / 2
                  importEquipment([
                    {
                      ...tpl,
                      id: newId,
                      x: midX,
                      y: midY,
                      inputs: (tpl.inputs ?? []).map((p) =>
                        p.id === matchingIn.id ? { ...p, id: newInPortId } : { ...p, id: uuidv4() },
                      ),
                      outputs: (tpl.outputs ?? []).map((p) =>
                        p.id === matchingOut.id ? { ...p, id: newOutPortId } : { ...p, id: uuidv4() },
                      ),
                    },
                  ])
                  // Re-route original cable: source → converter input
                  updateCable(cableId, {
                    toEquipmentId: newId,
                    toPortId: newInPortId,
                  })
                  // Add second cable: converter output → original target
                  queueConnection({
                    source: newId,
                    sourceHandle: newOutPortId,
                    target: toEquipmentId,
                    targetHandle: toPort.id,
                  })
                  createCableFromPending({
                    name: `${tpl.name} → ${toDev.name}`,
                    color: '#94a3b8',
                    type: 'Custom',
                    length: 1,
                    notes: '',
                  })
                }}
                className="bg-amber-800/60 px-1.5 py-0.5 text-amber-100 hover:bg-amber-700/80"
                title={format(
                  t('cable.warn.converterInsertTitle', 'Insert {name} — automatically splits the cable'),
                  { name: tpl.name },
                )}
              >
                + {t.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-1 text-amber-200/70">
          {t(
            'cable.warn.converterNone',
            'No matching converter in the library. Add one via "+ Device" or Rentman import.',
          )}
        </div>
      )}
    </div>
  )
}
