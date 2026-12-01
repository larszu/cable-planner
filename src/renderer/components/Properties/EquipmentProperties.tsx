import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { CategorySelect } from '../shared/CategorySelect'
import { useTranslation } from '../../lib/i18n'
import type { ReactNode } from 'react'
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
import { CatalogueSection } from './sections/CatalogueSection'
import { RackSection } from './sections/RackSection'
import { SectionFilterBar } from './SectionFilterBar'
import { IdentityBlock, NotesBlock } from './sections/IdentityBlock'
import { NetworkConfigSection } from './sections/NetworkConfigSection'
import { ModesSection } from './sections/ModesSection'
import { KartenrahmenSection } from './sections/KartenrahmenSection'
import { RackInstanceCard } from './sections/RackInstanceCard'
import { LifecycleSection } from './sections/LifecycleSection'
import { ControlInterfacesSection } from './sections/ControlInterfacesSection'
import { CameraControlsSection } from './sections/CameraControlsSection'
import { PtzControlSection } from './sections/PtzControlSection'
import { GreenGoLiveSection } from './sections/GreenGoLiveSection'
import { OptikSection } from './sections/OptikSection'
import { SourceIdentitySection } from './sections/SourceIdentitySection'
import { abschnittSichtbar } from './abschnittRelevanz'

/** #1420 — eine Gruppe der Eigenschaften. Die Ueberschrift ist eine kleine
 *  Overline, kein Kasten; leere Abschnitte (`order: 1`) sammeln sich am Ende
 *  der Gruppe. `:has()` blendet die Ueberschrift aus, wenn der Filter alle
 *  Abschnitte der Gruppe weggenommen hat. */
const Gruppe = ({ titel, children }: { titel?: string; children: ReactNode }) => (
  <section
    aria-label={titel}
    className="flex flex-col gap-2 [&:not(:has(>:not(h3)))]:hidden"
  >
    {titel && (
      <h3 className="mt-2 px-1 text-cp-xs font-semibold uppercase tracking-[0.08em] text-cp-text-muted">
        {titel}
      </h3>
    )}
    {children}
  </section>
)

/**
 * #306 — God-Component-Reduktion. Vorher 2758 LOC mit allen Sektionen
 * inline. Alle Sektionen liegen in `sections/`, der gemeinsame
 * `<details>`-Rahmen `PropertySection` ist eine eigene Datei.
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

  // WICHTIG: ALLE Hooks MUESSEN vor dem `if (!equipment)`-Early-Return
  // stehen (Rules of Hooks).
  // v7.9.5 — Property-Panel im Lock-Modus visuell + funktional sperren.
  // fieldset/disabled blockiert ALLE Form-Controls darunter; das CSS
  // greift dann mit grauerem Look (pointer-events:none + opacity).
  const projectMode = useProjectStore((s) => s.project.mode ?? 'editing')
  const hausAuskunft = useProjectStore((s) => !!s.project.hausAuskunft)

  if (!equipment) {
    return <div className="text-cp-xs text-cp-text-muted">{t('inspector.selectEquipment', 'Select an equipment node.')}</div>
  }

  // #1420 — ein Abschnitt erscheint, wenn er zum Geraet passt ODER schon
  // etwas in ihm steht. Die Regeln stehen in `abschnittRelevanz.ts`.
  const zeige = (id: string) => abschnittSichtbar(id, equipment, { hausAuskunft })

  const projectIsLocked = projectMode === 'finalized' || projectMode === 'viewer'

  return (
    <>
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
      {/* #1420 — DREI FESTE GRUPPEN statt einunddreissig frei sortierbarer
          Abschnitte: was das Geraet IST, was es TECHNISCH kann, WO es steht
          und was es im Bestand ist. Die Notiz bleibt in der ersten Gruppe
          direkt unter den Anschluessen (#957, Lars 2026-09-28: „ganz oben
          name und notiz, dann inputs und outputs"); eine eigene vierte Gruppe
          „Notizen" am Ende haette genau das wieder umgedreht. Die Aktionen
          (Ersetzen, Vorlage, Drucken, Werkzeuge) stehen im ⋯-Menue der
          Kopfzeile, nicht mehr als Abschnitte. */}
      <Gruppe>
        <IdentityBlock equipment={equipment} />
        <PortsSection equipment={equipment} />
        <NotesBlock equipment={equipment} />
        <DeviceKindCards equipment={equipment} />
        <RentmanSyncBadge equipment={equipment} />
        <label className="block">
          <span className="mb-1 block text-cp-text-secondary">{t('eq.field.category', 'Category')}</span>
          <CategorySelect
            value={equipment.category}
            onChange={(category) => updateEquipment(equipment.id, { category })}
            extraOptions={[equipment.category]}
          />
        </label>
        <CatalogueSection equipment={equipment} />
        <CategoryPropsSection equipment={equipment} />
        <DisplayPropertiesBlock equipment={equipment} />
        {/* BEDARF 103 — Faehigkeiten je Modell. Rendert sich an Nicht-Kameras
            selbst weg. */}
        <OptikSection equipment={equipment} />
        <ModesSection equipment={equipment} />
        {zeige('source-identity') && <SourceIdentitySection equipment={equipment} />}
        <DisplayFlagsSection equipment={equipment} />
      </Gruppe>

      <Gruppe titel={t('props.group.technical', 'Technical')}>
        <NetworkAccessSection equipment={equipment} />
        <NetworkConfigSection equipment={equipment} />
        {zeige('streams') && <StreamsSection equipment={equipment} />}
        <ControlInterfacesSection equipment={equipment} />
        <CameraControlsSection equipment={equipment} />
        <PtzControlSection equipment={equipment} />
        <GreenGoLiveSection equipment={equipment} />
        <TestPatternSection equipment={equipment} />
        <PowerConsumptionSection equipment={equipment} />
        {/* Schaltbild (Strom) direkt hinter dem Verbrauch: beides ist dieselbe
            Frage von zwei Seiten — wie viel zieht es, und wann. */}
        {zeige('circuit') && <CircuitSection equipment={equipment} />}
        {zeige('switching') && <SwitchingSection equipment={equipment} />}
        {zeige('adapter') && <AdapterSection equipment={equipment} />}
        {zeige('sink-profile') && <SinkProfileSection equipment={equipment} />}
        {zeige('dmx') && <DmxSection equipment={equipment} />}
        <DimensionsSection equipment={equipment} />
        <DeviceConfigsBlock equipmentId={equipment.id} />
      </Gruppe>

      <Gruppe titel={t('props.group.placeAndStock', 'Location & stock')}>
        <RackSection equipment={equipment} />
        <RackInstanceCard equipment={equipment} />
        <KartenrahmenSection equipment={equipment} />
        {zeige('haus') && <HausSection equipment={equipment} />}
        <FotoSection ziel={{ equipmentId: equipment.id }} typId={equipment.deviceTypeId} id="fotos" />
        <LifecycleSection equipment={equipment} />
        <OptionalFieldsSection equipment={equipment} />
      </Gruppe>
    </fieldset>
    </>
  )
}
