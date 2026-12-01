import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { useUiStore } from '../../store/uiStore'
import { CategorySelect } from '../shared/CategorySelect'
import { useTranslation } from '../../lib/i18n'
import { DimensionsSection } from './sections/DimensionsSection'
import { PowerConsumptionSection } from './sections/PowerConsumptionSection'
import { CircuitSection } from './sections/CircuitSection'
import { AdapterSection } from './sections/AdapterSection'
import { DmxSection } from './sections/DmxSection'
import { HausSection } from './sections/HausSection'
import { SinkProfileSection } from './sections/SinkProfileSection'
import { SwitchingSection } from './sections/SwitchingSection'
import { DisplayPropertiesBlock } from './sections/DisplayPropertiesBlock'
import { CategoryPropsSection } from './sections/CategoryPropsSection'
import { DeviceConfigsBlock } from './sections/DeviceConfigsBlock'
import { NetworkAccessSection } from './sections/NetworkAccessSection'
import { StreamsSection } from './sections/StreamsSection'
import { TestPatternSection } from './sections/TestPatternSection'
import { DeviceKindCards } from './sections/DeviceKindCards'
import { OptionalFieldsSection } from './sections/OptionalFieldsSection'
import { FotoSection } from './sections/FotoSection'
import { DisplayFlagsSection } from './sections/DisplayFlagsSection'
import { RentmanSyncBadge } from './sections/RentmanSyncBadge'
import { PortsSection } from './sections/PortsSection'
import { LibrarySaveSection } from './sections/LibrarySaveSection'
import { CatalogueSection } from './sections/CatalogueSection'
import { PrintSection } from './sections/PrintSection'
import { RackSection } from './sections/RackSection'
import { SectionFilterBar } from './SectionFilterBar'
import { IdentityBlock, NotesBlock } from './sections/IdentityBlock'
import { NetworkConfigSection } from './sections/NetworkConfigSection'
import { ModesSection } from './sections/ModesSection'
import { KartenrahmenSection } from './sections/KartenrahmenSection'
import { RackInstanceCard } from './sections/RackInstanceCard'
import { ReplaceDeviceSection } from './sections/ReplaceDeviceSection'
import { LifecycleSection } from './sections/LifecycleSection'
import { ControlInterfacesSection } from './sections/ControlInterfacesSection'
import { CameraControlsSection } from './sections/CameraControlsSection'
import { PtzControlSection } from './sections/PtzControlSection'
import { GreenGoLiveSection } from './sections/GreenGoLiveSection'
import { OptikSection } from './sections/OptikSection'
import { SourceIdentitySection } from './sections/SourceIdentitySection'
import { DeviceToolsSection } from './sections/DeviceToolsSection'
import { abschnittSichtbar } from './abschnittRelevanz'

/** Module-level sensor options so re-renders don't churn the sensor
 *  instances. Stable references are critical for DnDContext's
 *  internal subscriptions — fresh sensor objects on every render
 *  was a known #185 contributor before. */
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: 6 } } as const
const KEYBOARD_SENSOR_OPTIONS = {
  coordinateGetter: sortableKeyboardCoordinates,
} as const

/**
 * #306 — God-Component-Reduktion. Vorher 2758 LOC mit allen Sektionen
 * inline. Jetzt nur noch DnD-Setup + die Section-Reihenfolge. Alle
 * Sektionen liegen in `sections/`, der gemeinsame `<details>`-Wrapper
 * `SortableSection` ist eine eigene Datei.
 *
 * Order-Persistenz laeuft via uiStore.equipmentSectionOrder; jede
 * SortableSection liest sie selbstaendig — der Parent-Component
 * mutiert sie nur beim DragEnd.
 */
export const EquipmentProperties = () => {
  const t = useTranslation()
  const selectedEquipmentId = useProjectStore((state) => state.selectedEquipmentId)
  const equipment = useProjectStore((state) =>
    state.project.equipment.find((item) => item.id === selectedEquipmentId),
  )
  // Reactive selector statt useProjectStore.getState() (das gibt's auf der
  // Context-Variante nicht). Werden in den Patch-Sheet-Druck-Buttons unten
  // benoetigt; durch Selector aktualisieren sich die PDFs automatisch wenn
  // sich Verkabelung aendert.
  const updateEquipment = useProjectStore((state) => state.updateEquipment)

  // v7.4.0 — sortable accordion sections. The parent is `flex flex-col`
  // so CSS `order` works. Non-movable elements (device-kind cards,
  // Name, Category, Rentman badge) have no `order` declared → they
  // default to 0 → render first in JSX order. Each SortableSection
  // sets its own `order` based on the uiStore-persisted user order.
  //
  // WICHTIG: ALLE Hooks (sectionOrder/sensors/projectMode) MUESSEN vor dem
  // `if (!equipment)`-Early-Return stehen (Rules of Hooks) — sonst aendert
  // sich die Hook-Anzahl wenn die Auswahl zwischen "kein Geraet" und "Geraet"
  // wechselt ("Rendered more hooks than during the previous render").
  const sectionOrder = useUiStore((s) => s.equipmentSectionOrder)
  const setSectionOrder = useUiStore((s) => s.setEquipmentSectionOrder)
  const dragSensors = useSensors(
    useSensor(PointerSensor, POINTER_SENSOR_OPTIONS),
    useSensor(KeyboardSensor, KEYBOARD_SENSOR_OPTIONS),
  )
  // v7.9.5 — Property-Panel im Lock-Modus visuell + funktional sperren.
  // fieldset/disabled blockiert ALLE Form-Controls darunter; das CSS
  // greift dann mit grauerem Look (pointer-events:none + opacity).
  const projectMode = useProjectStore((s) => s.project.mode ?? 'editing')
  const hausAuskunft = useProjectStore((s) => !!s.project.hausAuskunft)

  if (!equipment) {
    return <div className="text-cp-xs text-cp-text-muted">{t('inspector.selectEquipment', 'Select an equipment node.')}</div>
  }

  const handleSectionDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = sectionOrder.indexOf(String(active.id))
    const newIndex = sectionOrder.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    setSectionOrder(arrayMove(sectionOrder, oldIndex, newIndex))
  }

  // #1420 — ein Abschnitt erscheint, wenn er zum Geraet passt ODER schon
  // etwas in ihm steht. Die Regeln stehen in `abschnittRelevanz.ts`.
  const zeige = (id: string) => abschnittSichtbar(id, equipment, { hausAuskunft })

  const projectIsLocked = projectMode === 'finalized' || projectMode === 'viewer'

  return (
    <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={handleSectionDragEnd}>
    <SortableContext items={sectionOrder} strategy={verticalListSortingStrategy}>
    {/* #903 — der Weg zu EINEM Abschnitt. Ausserhalb des `fieldset`, damit
        auch im gesperrten Projekt gesucht werden kann: Lesen ist keine
        Aenderung. */}
    <SectionFilterBar />
    <fieldset
      disabled={projectIsLocked}
      className="flex flex-col gap-3 text-cp-xs disabled:cursor-default disabled:opacity-50"
      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
    >
      {projectIsLocked && (
        <div className="border border-amber-700/60 bg-amber-900/30 px-2 py-1.5 text-cp-xs text-amber-200">
          {projectMode === 'viewer'
            ? t('inspector.viewerLocked', 'Viewer mode — fields cannot be edited.')
            : t('inspector.finalizedLocked', 'Plan finalised — fields locked. Click "Re-enable editing" in the canvas banner.')}
        </div>
      )}
      {/* Name, Kurzname, Untertitel — dann FEST die Anschluesse, dann die
          Notiz (#957, 2026-09-28). Die Anschluesse sind kein sortierbarer
          Abschnitt mehr (`fest` in `PortsSection`), darum entscheidet hier
          allein die JSX-Reihenfolge. Die Geraete-Art-Karte (GreenGo, Videohub,
          ATEM) stand frueher darueber: eine Abkuerzung gehoert nicht vor das
          Feld, das man sucht. */}
      <IdentityBlock equipment={equipment} />

      <PortsSection equipment={equipment} />

      <NotesBlock equipment={equipment} />

      <DeviceKindCards equipment={equipment} />

      <OptionalFieldsSection equipment={equipment} />

      <FotoSection ziel={{ equipmentId: equipment.id }} typId={equipment.deviceTypeId} id="fotos" />

      <DisplayFlagsSection equipment={equipment} />

      <RentmanSyncBadge equipment={equipment} />
      <label className="block">
        <span className="mb-1 block text-cp-text-secondary">{t('eq.field.category', 'Category')}</span>
        <CategorySelect
          value={equipment.category}
          onChange={(category) => updateEquipment(equipment.id, { category })}
          extraOptions={[equipment.category]}
        />
      </label>

      <DisplayPropertiesBlock equipment={equipment} />
      <TestPatternSection equipment={equipment} />
      <CategoryPropsSection equipment={equipment} />

      {zeige('source-identity') && <SourceIdentitySection equipment={equipment} />}

      <NetworkAccessSection equipment={equipment} />
      {zeige('streams') && <StreamsSection equipment={equipment} />}

      <LifecycleSection equipment={equipment} />
      <ControlInterfacesSection equipment={equipment} />
      {/* BEDARF 103 — Faehigkeiten je Modell. Rendert sich an Nicht-Kameras
          selbst weg; ein aufklappbares Feld an jedem Stativ waere Laerm. */}
      <OptikSection equipment={equipment} />
      <CameraControlsSection equipment={equipment} />
      <PtzControlSection equipment={equipment} />
      <GreenGoLiveSection equipment={equipment} />

      <PowerConsumptionSection equipment={equipment} />

      {/* Schaltbild (Strom): welche Bauart im Stromkreis, und an welcher
          Klemme welcher Anschluss haengt. Direkt hinter dem Verbrauch, weil
          beides dieselbe Frage von zwei Seiten ist — wie viel zieht es, und
          wann zieht es ueberhaupt. */}
      {zeige('circuit') && <CircuitSection equipment={equipment} />}
      {zeige('adapter') && <AdapterSection equipment={equipment} />}
      {/* DMX direkt hinter dem Adapter: beides sind Angaben, die kein
          Namensabgleich liefern kann und die im Aufbau darueber entscheiden,
          ob ueberhaupt etwas ankommt. */}
      {zeige('dmx') && <DmxSection equipment={equipment} />}
      {zeige('haus') && <HausSection equipment={equipment} />}
      {zeige('sink-profile') && <SinkProfileSection equipment={equipment} />}
      {zeige('switching') && <SwitchingSection equipment={equipment} />}

      {/* #216/#422 — Physische Dimensionen (Breite/Höhe/Tiefe in mm). Eine
          einzige Sektion (frueher gab es zusaetzlich einen Inline-Block mit
          Legacy-Feldern dimensionHmm/Wmm/Dmm — die werden beim Project-Load
          in heightMm/widthMm/depthMm migriert, siehe healProjectPositions). */}
      <DimensionsSection equipment={equipment} />

      <NetworkConfigSection equipment={equipment} />

      <ModesSection equipment={equipment} />

      <KartenrahmenSection equipment={equipment} />

      <RackSection equipment={equipment} />

      <LibrarySaveSection equipment={equipment} />

      <CatalogueSection equipment={equipment} />

      <ReplaceDeviceSection equipment={equipment} />

      <RackInstanceCard equipment={equipment} />

      {/* Die Werkzeuge DIESES Geraets (2026-09-07). Vorher standen sie nur im
          Werkzeuge-Menue — man musste wissen, dass es sie gibt, und drinnen
          erst das Geraet waehlen, das man gerade ausgewaehlt hatte. */}
      <DeviceToolsSection equipment={equipment} />

      <DeviceConfigsBlock equipmentId={equipment.id} />

      <PrintSection equipment={equipment} />

    </fieldset>
    </SortableContext>
    </DndContext>
  )
}
