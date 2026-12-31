import { umbauStaende } from '../lib/umbau'
import { ordnePortArten } from '../lib/portArt'
import { checkProjectSetRate } from './projectRateGuard'
import { skalaGrenzen } from '../lib/raster'
import type { LoadDrop, LoadReport } from '../types/loadReport'
import type { MobileDropReport } from '../types/mobileReport'
import { v4 as uuidv4 } from 'uuid'
import { create, type StateCreator } from 'zustand'
import type { Connection } from 'reactflow'
import type { Cable } from '../types/cable'
import type { EquipmentItem, EquipmentTemplate, GroupPreset, Port } from '../types/equipment'
import type { Floor, LocationFrame } from '../types/location'
import { etageVon, heileEtagen } from '../lib/etagen'
import { heileFotoZiel } from '../lib/fotoMasse'
import { heileNotizen } from '../lib/notizen'
import { FENSTER_SEITEN } from '../types/location'
import { geraeteUmbenannt, kabelUmbenannt, type StammdatenArt } from '../lib/stammdaten'
import type { CablePlannerProject } from '../types/project'
import { useUiStore } from './uiStore'
import { defaultProject, isProjectLocked, sanitizePort, touchProject } from './projectStoreHelpers'
import { createLocationSlice } from './slices/locationSlice'
import { createCableSlice } from './slices/cableSlice'
import { createAnnotationSlice } from './slices/annotationSlice'
import { createGrundrissSlice } from './slices/grundrissSlice'
import { createSourceIdentitySlice } from './slices/sourceIdentitySlice'
import { createDeliverySlice } from './slices/deliverySlice'
import { createCableStockSlice } from './slices/cableStockSlice'
import { createMcpSlice } from './slices/mcpSlice'
import { createFotoSlice } from './slices/fotoSlice'
import { createNotizSlice } from './slices/notizSlice'
import { createAnhangSlice } from './slices/anhangSlice'
import { createConductorSlice } from './slices/conductorSlice'
import { createCrewSlice } from './slices/crewSlice'
import { createAddressTemplateSlice } from './slices/addressTemplateSlice'
import { createRevisionSlice } from './slices/revisionSlice'
import { createCloudSlice } from './slices/cloudSlice'
import { createMobileSyncSlice } from './slices/mobileSyncSlice'
import { createTemplateSlice } from './slices/templateSlice'
import { createGroupPresetSlice } from './slices/groupPresetSlice'
import { createMetaSlice } from './slices/metaSlice'
import { createCategorySlice } from './slices/categorySlice'
import { createEquipmentSlice } from './slices/equipmentSlice'
import { createGroupPresetSpawnSlice } from './slices/groupPresetSpawnSlice'
import { createSelectionLifecycleSlice } from './slices/selectionLifecycleSlice'
import { createLifecycleSlice } from './slices/lifecycleSlice'
import { createPendingChangesSlice } from './slices/pendingChangesSlice'
import { createNetboxImportSlice } from './slices/netboxImportSlice'
import {
  loadCustomLibrary,
  persistCustomLibrary,
  loadKnownCategories,
  persistKnownCategories,
} from './libraryPersist'
import {
  LEGACY_CATEGORY_RENAMES,
  loadCategoryTranslations,
  persistCategoryTranslations,
} from '../lib/categoryTranslations'
import { heileSteckertyp } from '../lib/connectorRenames'
import { DEVICE_TYPE_ALIASES } from '../lib/deviceTypeAliases'
import { loadGroupPresets } from './groupPresetsPersist'
import { createDemoProject } from '../lib/demoProject'
import { DEMO_RACK_PRESET_ID, createDemoRackPreset } from '../lib/demoRack'
import { vergibAdressen, type DmxGeraet } from '../lib/dmx'
import { scheduleProjectAutosave } from './projectAutosave'
import { EINGEBAUTER_KATALOG } from '../lib/eingebauterKatalog'
import { detectLayerForConnector } from '../lib/cableLayers'
import { heileVorlagenName } from '../lib/templateRenames'
import { mitKatalogTyp } from '../lib/deviceTypeMatch'
import { upsertCachedRentmanTemplate } from '../lib/rentmanTemplateCache'
import type { GreenGoConfig } from '../types/greengo'
import type { IntercomPlan } from '../types/intercomPlan'
import { planFromGreengo } from '../lib/intercomPlan'
import { heileGebaeude } from '../haus/modell'
import { raumObjekteHeilen } from '../lib/raumHeilung'
import { auskunftAusGebaeude } from '../haus/uebernahme'

type CableDraft = Pick<Cable, 'name' | 'type' | 'length' | 'color' | 'notes'> &
  Partial<Pick<Cable, 'cableSpecId' | 'standard' | 'needsConverter' | 'terminationFrom' | 'terminationTo'>>

import { STORAGE_KEYS } from '../lib/storageKeys'
import { VIEWPORT_DEFAULTS } from '../lib/layoutConstants'
import { getCanvasSize } from '../lib/canvasViewport'
import { seedLibrarySyncCache } from '../lib/librarySync'
import { normaliseVideohubRouting } from '../lib/videohubRouting'
import { normaliseSwitching } from '../lib/switching/state'
import { normaliseLabelFollow } from '../lib/atemLabelFollow'
import {
  clearDanglingIdentity,
  normaliseSourceIdentities,
  sourceIdentityIdSet,
} from '../lib/sourceIdentity'
import { normaliseDeliveryDestinations } from '../lib/deliveryNormalise'
import { normaliseMulticastConfig } from '../lib/multicastPlan'
import { normaliseFallbackPlan } from '../lib/fallbackPlan'
import { normaliseEventMetadata } from '../lib/eventMetadata'
import { normaliseTransmissionRecord } from '../lib/transmissionRecord'
import { normaliseCostPlan } from '../lib/costComparison'
import { normaliseCrewPlan } from '../lib/labourCost'
import { normaliseNamingScheme } from '../lib/namingScheme'
import { normaliseRecordNaming } from '../lib/recordNaming'
import { normaliseMicPlot } from '../lib/micAssignment'
import { normaliseRundown } from '../lib/rundownCard'
import { normaliseTallyPositions } from '../lib/tallyPosition'
import { normaliseNetworkSegments } from '../lib/networkSegments'
import { normaliseAddressLayers } from '../lib/addressTemplate'
import { normaliseVenueAnswers } from '../lib/venueAnswers'
import { normaliseAnhaenge } from '../lib/anhaenge'
import { isNetworkInterfaceRole, normaliseNetworkInterface } from '../lib/networkInterfaces'
import { normaliseStreams } from '../lib/streamEndpoints'
import type { NetworkInterface } from '../types/network'
import { istCircuitKind } from '../types/circuit'
import { normalisePatternChecks } from '../types/patternCheck'
import { normaliseHubSwitches } from '../types/hubSwitch'
import { normalisePlannedCrosspoints } from '../lib/deviceCrosspoints'
import { istControlProtocol, istControlTarget, istControlRole } from '../types/switcherControl'
import { normalisiereAdapter, normalisiereKann } from '../types/adapter'
import { normalisiereSenkenprofil } from '../types/displayCapability'
import { normalisiereOscLauscher } from '../types/showControl'
import {
  normalisiereAdern,
  normalisiereAnschluss,
  normalisiereFarbnorm,
} from '../types/conductor'
import { normalisiereFaser, normalisierePolaritaetsnorm } from '../types/fiber'
import { normalisiereBerichtsvorlage } from '../types/bericht'
import { normalisiereFrontplatte } from '../types/frontplatte'
import { MCP_LOG_MAX, normalisiereMcpEintrag } from '../types/mcpLog'
import { pruefeVorlage } from '../lib/textProtocol'
import { pruefeCompanion } from '../lib/companionControl'
import { entdoppelePortIds } from '../lib/portIdsEntdoppeln'
import { liegtIn } from '../lib/unterkategorie'

const CUSTOM_LIB_KEY = STORAGE_KEYS.customLibrary
const PROJECT_AUTOSAVE_KEY = STORAGE_KEYS.projectAutosave
const LIB_MIGRATION_KEY = STORAGE_KEYS.libMigration
const LIB_MIGRATION_VERSION = '2026-09-passive-carriers'

const runLibraryMigration = () => {
  try {
    const current = localStorage.getItem(LIB_MIGRATION_KEY)
    // Step 1 (earlier migration): the previous build auto-generated bogus
    // 1-in/1-out templates for every Rentman device. Ensure those are cleared
    // ONCE, but don't wipe libraries created by any later good migration.
    const preservedVersions = new Set(['2026-04-reset', '2026-04-blackmagic-seed', '2026-04-monitor-camera-seed', '2026-04-misc-catalog-seed', '2026-04-greengo-catalog-seed', '2026-04-greengo-catalog-v2', LIB_MIGRATION_VERSION])
    if (current && !preservedVersions.has(current)) {
      localStorage.removeItem(CUSTOM_LIB_KEY)
    }
    // Step 2: always seed built-in templates (Blackmagic + Ubiquiti) so they
    // appear in the library, even for users who already passed an earlier
    // migration gate. Entries the user saved under the same name are kept.
    const raw = localStorage.getItem(CUSTOM_LIB_KEY)
    const existing: EquipmentTemplate[] = raw ? JSON.parse(raw) : []
    // #837 — erst den heutigen Namen herstellen, dann abgleichen. Die
    // Reihenfolge ist der ganze Punkt: wer zuerst abgleicht, findet die alte
    // deutsche Vorlage nicht unter dem neuen Namen und legt sie ein zweites
    // Mal an.
    const byName = new Map(
      existing.map((t) => {
        const name = heileVorlagenName(t.name)
        return [name, { ...t, name }] as const
      }),
    )
    let added = false
    for (const t of EINGEBAUTER_KATALOG) {
      const vorhanden = byName.get(t.name)
      if (!vorhanden) {
        byName.set(t.name, t)
        added = true
      } else if (!vorhanden.deviceTypeId && t.deviceTypeId) {
        // 2026-09-28 — Vorlagen, die geseedet wurden, bevor der Katalog
        // Geraetetyp-Ids trug, blieben ohne: der Abgleich oben laesst eine
        // vorhandene Vorlage stehen. Jedes daraus platzierte Geraet kam ohne
        // Katalog-Typ auf den Plan. Nur die Id wird nachgetragen; was der
        // Nutzer an der Vorlage geaendert hat, bleibt.
        byName.set(t.name, { ...vorhanden, deviceTypeId: t.deviceTypeId })
        added = true
      }
    }
    if (added || !raw) {
      localStorage.setItem(CUSTOM_LIB_KEY, JSON.stringify(Array.from(byName.values())))
    }
    localStorage.setItem(LIB_MIGRATION_KEY, LIB_MIGRATION_VERSION)
  } catch {
    /* ignore */
  }
}
runLibraryMigration()

const loadAutosavedProject = (): CablePlannerProject | null => {
  try {
    const raw = localStorage.getItem(PROJECT_AUTOSAVE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CablePlannerProject
    if (!parsed || !Array.isArray(parsed.equipment) || !Array.isArray(parsed.cables)) return null
    // Defensive: ensure each equipment item has valid inputs+outputs
    // arrays. A corrupt autosave (older schema, partial write, or
    // hand-edited localStorage) where `item.inputs` is null/undefined
    // crashes the renderer downstream with `cannot read .map of undefined`
    // — which surfaces as React #185 boot loops via the ErrorBoundary
    // re-mount. Repair-on-load is cheaper than a try/catch in every
    // PortList / cable-routing code path.
    let mutated = false
    parsed.equipment = parsed.equipment.map((item) => {
      const inputs = Array.isArray(item.inputs) ? item.inputs : []
      const outputs = Array.isArray(item.outputs) ? item.outputs : []
      const needsArrayRepair = inputs !== item.inputs || outputs !== item.outputs
      const fixInputs = inputs.some((p) => !p || !p.id)
      const fixOutputs = outputs.some((p) => !p || !p.id)
      if (!needsArrayRepair && !fixInputs && !fixOutputs) return item
      mutated = true
      return {
        ...item,
        inputs: inputs
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
          .map((p) => (p.id ? p : { ...p, id: uuidv4() })),
        outputs: outputs
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
          .map((p) => (p.id ? p : { ...p, id: uuidv4() })),
      }
    })
    if (mutated) {
      try {
        localStorage.setItem(PROJECT_AUTOSAVE_KEY, JSON.stringify(parsed))
      } catch {
        /* ignore quota */
      }
    }
    return parsed
  } catch {
    return null
  }
}


export interface TemplatePatch {
  name?: string
  category?: string
  shortName?: string
  subtitle?: string
  notes?: string
  /** #1206 — Ports direkt in der Bibliothek bearbeiten. */
  inputs?: Port[]
  outputs?: Port[]
}

export interface ProjectState {
  project: CablePlannerProject
  filePath?: string
  /** Incremented each time loadProject or clear() is called. Canvas uses this
   *  to detect a project-load event and restore the saved viewport. */
  projectVersion: number
  /**
   * ADR-005 — Was beim letzten Laden nicht uebernommen werden konnte. `null`,
   * wenn alles mitkam. Die Oberflaeche zeigt es und raeumt es weg; es gehoert
   * nicht ins Projektfile, weil es eine Aussage ueber den LADEVORGANG ist und
   * nicht ueber den Plan.
   */
  lastLoadReport: LoadReport | null
  /** Bericht weggeraeumt — der Nutzer hat ihn gesehen. */
  dismissLoadReport: () => void
  /**
   * ADR-005 — Was der Desktop von einem Handy nicht uebernommen hat. `null`,
   * wenn nichts abgelehnt wurde. Gehoert wie der Ladebericht NICHT ins
   * Projektfile: es ist eine Aussage ueber einen Vorgang, nicht ueber den Plan.
   */
  lastMobileDrop: MobileDropReport | null
  /** Bericht weggeraeumt — der Nutzer hat ihn gesehen. */
  dismissMobileDrop: () => void
  selectedEquipmentId?: string
  selectedCableId?: string
  /** #1308 — mehrere Kabel zum Buendeln (Umschalt-Klick). Das erste ist das
   *  Leitkabel und steht zugleich in `selectedCableId`. Leer = keine
   *  Mehrfachauswahl. */
  kabelAuswahl?: string[]
  selectedLocationId?: string
  selectedTemplateName?: string
  pendingConnection?: Connection
  pendingWaypoints?: { x: number; y: number }[]
  showCableDialog: boolean
  /** #294 — Port-Konflikt-Dialog. Wird gesetzt wenn queueConnection einen
   *  bereits belegten Ziel-Port erkennt; UI rendert PortConflictDialog
   *  statt direkt den CableDialog zu oeffnen. User entscheidet:
   *  - Ersetzen: conflicting cables loeschen + normaler Cable-Create-Flow.
   *  - Abbrechen: nichts machen, neuer Connect verworfen. */
  portConflict?: {
    connection: Connection
    waypoints?: { x: number; y: number }[]
    conflictingCableIds: string[]
  }
  recentProjects: string[]
  customLibrary: EquipmentTemplate[]
  setRecentProjects: (items: string[]) => void
  setFilePath: (path?: string) => void
  loadProject: (project: CablePlannerProject, filePath?: string) => void
  /**
   * Das Beispielprojekt UND seine Rack-Vorlage — ein Aufruf, damit die beiden
   * nicht an zwei Stellen getrennt gepflegt werden (siehe `lib/demoRack.ts`).
   */
  loadDemoProject: () => void
  /**
   * DMX-Adressen fuer alle Lampen im Plan vergeben (dicht gepackt, in
   * Lesereihenfolge). Festgesetzte Adressen bleiben unangetastet; Konflikte
   * werden NICHT umgangen, sondern vom Plan-Check gemeldet.
   *
   * Gibt zurueck, wie viele Geraete eine Adresse bekommen haben und wie viele
   * uebersprungen wurden — der Aufrufer sagt es dem Nutzer, statt dass die
   * Aktion stumm ablaeuft.
   */
  vergibDmxAdressen: (startUniverse?: number, startAdresse?: number) => {
    vergeben: number
    uebersprungen: number
  }
  /** #413 — Wendet einen remote (CRDT-)Stand von equipment/cables/locations
   *  auf das aktuelle Projekt an. Anders als loadProject: ersetzt NUR diese
   *  drei Collections (Metadaten, canvasState, Annotationen etc. bleiben),
   *  bumpt projectVersion NICHT (kein Viewport-Reset beim Mit-Editieren) und
   *  lässt die Selektion stehen. Wird ausschließlich von der CRDT-Binding-
   *  Schicht aufgerufen, nie aus der UI. */
  applyRemoteProject: (slice: {
    equipment: EquipmentItem[]
    cables: Cable[]
    locations: LocationFrame[]
  }) => void
  setProjectMeta: (name: string, description: string) => void
  updateProjectMetadata: (
    patch: Partial<import('../types/project').ProjectMetadata>,
  ) => void
  setDefaultVideoFormat: (id: string) => void
  setCanvasState: (x: number, y: number, zoom: number) => void
  addEquipment: (equipment: Omit<EquipmentItem, 'id'>) => void
  importEquipment: (equipment: EquipmentItem[]) => void
  /** #909 — Abgleich eines Imports: neue Geraete anhaengen und vorhandene
   *  patchen, in EINEM Schritt (ein Undo, ein Autosave). */
  syncImportedEquipment: (neu: EquipmentItem[], patches: Array<{ id: string; patch: Partial<EquipmentItem> }>) => void
  /** #414 — Fügt KI-generierte Geräte + Kabel atomar ein, ohne IDs neu zu
   *  vergeben (die Kabel referenzieren die mitgelieferten IDs). */
  insertGeneratedPlan: (equipment: EquipmentItem[], cables: import('../types/cable').Cable[]) => void
  /**
   * KI-Plan aus Dokumenten (lib/planVervollstaendigung): Räume, Geräte, Kabel
   * und Angaben an bestehenden Geräten in EINEM Schritt. Additiv — nur leere
   * Felder werden gefüllt, Ports angehängt; Lage ändert sich nur bei Rahmen,
   * die wachsen oder nachrücken, und bei Geräten darin.
   */
  applyPlanErgaenzung: (e: import('../lib/planVervollstaendigung').PlanErgaenzung) => void
  /**
   * #597 — Ergebnis eines NetBox-Abgleichs anwenden (Erstimport wie
   * „Aktualisieren"). Rein additiv: neue Geräte/Kabel/Rack-Rahmen kommen
   * dazu, an bestehenden Geräten werden nur neu hinzugekommene Ports
   * ergänzt. Nichts wird ersetzt oder gelöscht — der Plan gibt in
   * `staleDeviceIds`/`staleCableIds` nur Hinweise auf in NetBox
   * verschwundene Elemente, das Aufräumen bleibt beim Planer.
   *
   * Der Plan kommt aus `lib/netboxMapping.ts#buildNetboxImportPlan`.
   */
  applyNetboxImport: (payload: {
    newEquipment: EquipmentItem[]
    newCables: Cable[]
    portAdditions: Array<{ equipmentId: string; deviceName: string; inputs: Port[]; outputs: Port[] }>
    newLocations: LocationFrame[]
    source: { baseUrl: string; scope: 'site' | 'rack'; scopeId: number; scopeName: string }
  }) => void
  /**
   * Insert devices and cables coming from a yEd / GraphML import. Each
   * device carries an optional `graphmlId` so a re-import (`mode:
   * 'replace'`) can correlate the previous snapshot with the new one
   * and update positions/ports in place rather than producing
   * duplicates. Cables use the port-import-key map built by the dialog
   * to look up the freshly-assigned cable-planner uuids.
   *
   * Returns the list of newly inserted equipment ids in import order
   * so the caller can select them on the canvas to draw the user's
   * attention to what changed.
   */
  importGraphml: (payload: {
    devices: Array<Omit<EquipmentItem, 'id'> & { graphmlId: string; importKey: string }>
    /** Map from ResolvedPort.importKey to the *position index within the
     *  device's inputs/outputs array*, so the store can resolve cable
     *  endpoints once it has assigned real uuids. */
    portIndex: Record<string, { deviceImportKey: string; side: 'in' | 'out'; index: number }>
    cables: Array<{
      importKey: string
      graphmlEdgeId: string
      sourceDeviceImportKey: string
      sourcePortImportKey: string
      targetDeviceImportKey: string
      targetPortImportKey: string
      type: Cable['type']
      length: number
      color: string
      name: string
      standard?: Cable['standard']
      cableSpecId?: string
      notes?: string
      waypoints?: { x: number; y: number }[]
    }>
    mode: 'append' | 'replace'
  }) => string[]
  /**
   * Paste a snapshot of equipment items + connecting cables (Ctrl+V / duplicate).
   * All ids (equipment, ports, cable) are remapped to fresh uuids; cable refs
   * to ports/equipment outside the snapshot are dropped. The new equipment is
   * placed at `(item.x + offset.dx, item.y + offset.dy)`. Returns the list of
   * new equipment ids so the caller can select them on the canvas.
   */
  pasteEquipment: (
    items: EquipmentItem[],
    cables: Cable[],
    offset: { dx: number; dy: number },
  ) => string[]
  updateEquipment: (id: string, patch: Partial<EquipmentItem>) => void
  /** Gemessene Knotengroessen in EINEM Schritt nachfuehren. Beim ersten
   *  Oeffnen eines Plans meldet ReactFlow alle Knoten auf einmal; einzeln
   *  geschrieben loest das bei ~80 Geraeten den Set-Rate-Guard aus und die
   *  Arbeitsflaeche bleibt leer. */
  setEquipmentSizes: (sizes: Map<string, { width: number; height: number }>) => void
  /**
   * Die Auskunft des Gebaeudes uebernehmen (facility Issue #2).
   *
   * ERSETZT die bisherige, und zwar ganz. Zwei Gebaeude zusammenzufuehren
   * waere die naheliegende Bequemlichkeit und die falsche: die Ids sind je
   * Haus unabhaengig vergeben, und ein `p1` von hier ist nicht das `p1` von
   * dort. Wer sie mischt, bekommt eine Dose mit der Absicherung einer
   * anderen — und der Plan-Check schweigt dazu, weil beide Verweise ja
   * aufloesen.
   *
   * `undefined` loescht sie. Die Verweise an den Geraeten bleiben stehen:
   * sie sind die Absicht des Planers, und die verschwindet nicht, weil
   * gerade keine Datei hinterlegt ist. Der Plan-Check schweigt dann
   * vollstaendig (siehe `runDrawingChecks`), statt jedes Geraet zu melden.
   */
  setHausAuskunft: (auskunft: import('../types/hausAuskunft').HausAuskunft | undefined) => void
  /**
   * Das Gebaeude des Projekts setzen (#1374). Die Auskunft, gegen die der
   * Plan prueft, wird im selben Schritt daraus abgeleitet. `undefined`
   * nimmt das Gebaeude samt Auskunft heraus; die Verweise an Geraeten und
   * Kabeln bleiben stehen, wie bei `setHausAuskunft`.
   */
  setGebaeude: (gebaeude: import('../haus/modell').Gebaeude | undefined, quelle?: string) => void
  /** Die LZ Camera Bridge des Raums (Adresse), oder keine. */
  setCameraBridge: (bridge: { host: string; port: number } | undefined) => void
  /** #1407 — Gelb-Schwelle/Dynamikfaktor des Projekts; leer = Voreinstellung. */
  setRiggingGrenzen: (grenzen: { gelbSchwelle?: number; dynamikfaktor?: number } | undefined) => void
  /** Raummodell (#1404): die Raumobjekte des Projekts; leer = Feld entfaellt. */
  setRaumObjekte: (objekte: import('../types/raum').RaumObjekt[]) => void
  /**
   * #314 — Geraet auf dem Canvas durch ein anderes Library-Template
   * ersetzen. Ports werden anhand (connectorType, contentLabel/name,
   * dann positional) gemappt; Kabel die kein Mapping bekommen werden
   * verworfen. Position, nodeColor und Original-Name bleiben am
   * Equipment.
   */
  replaceEquipmentWithTemplate: (
    equipmentId: string,
    template: EquipmentTemplate,
  ) => void
  /** v7.5.0 — activate a named DeviceMode on the given equipment.
   *  Replaces the live `inputs`/`outputs` arrays with snapshots from
   *  the mode definition so the canvas re-renders with the new port
   *  set. Cables whose ports no longer exist stay in the project but
   *  show as "orphaned" until the user re-routes them. */
  setActiveDeviceMode: (equipmentId: string, modeId: string | null) => void
  /** #1393 — Karte aus einer Vorlage in einen Kartenrahmen stecken. Liefert
   *  den Fehlergrund, wenn sie nicht passt (Slots voll, falsche Familie …). */
  steckeKarte: (
    rahmenId: string,
    vorlage: EquipmentTemplate,
    slot?: number,
  ) => import('../lib/kartenrahmen').SteckFehler | null
  /** #1393 — Karte ziehen; Kabel an ihren Ports werden mit entfernt. */
  zieheKarte: (rahmenId: string, kartenId: string) => void
  setSelection: (equipmentId?: string, cableId?: string, locationId?: string) => void
  /** #1308 — Kabel zur Buendel-Auswahl hinzufuegen oder wieder herausnehmen.
   *  Ein schon ausgewaehltes Kabel wird dabei zum Leitkabel. */
  toggleKabelAuswahl: (cableId: string) => void
  /** #1202 — alle Adern eines Strangs auf einmal auswaehlen. */
  setKabelAuswahl: (cableIds: string[]) => void
  setSelectedTemplateName: (name?: string) => void
  addLocation: (partial?: Partial<LocationFrame>) => void
  addLocationAroundEquipment: (equipmentIds: string[], partial?: Partial<LocationFrame>) => void
  /** #1206 — kopierte Rahmen mit neuer Id versetzt einfuegen; liefert die neuen Ids. */
  pasteLocations: (locations: LocationFrame[], offset: { dx: number; dy: number }) => string[]
  updateLocation: (id: string, patch: Partial<LocationFrame>) => void
  /** #911 — die Etagenliste ersetzen (Reihenfolge, Hoehen, neue Etagen). */
  setFloors: (floors: Floor[]) => void
  /** #1352 — Etagen und Raeume aus einem IFC-Modell in EINEM Schritt (ein Undo); liefert die neuen Ids. */
  /** #1359 — wohin Norden auf dem Plan zeigt (Grad im Uhrzeigersinn von oben). */
  setNordDeg: (grad: number) => void
  /** #1357 — das IFC-Modell verknuepfen, ersetzen oder loesen (`undefined`). */
  setIfcModell: (verweis: import('../types/ifcModell').IfcModellVerweis | undefined) => void
  importGebaeude: (
    floors: Floor[],
    rahmen: Omit<LocationFrame, 'id'>[],
    /** #1356 — Modell-Grundflaeche fuer schon vorhandene Rahmen nachtragen. */
    ergaenzt?: { id: string; ifcBox: NonNullable<LocationFrame['ifcBox']> }[],
  ) => string[]
  /** #911 — Etage umbenennen; die Rahmen darauf ziehen mit. */
  renameFloor: (alt: string, neu: string) => void
  /** #911 — Etage entfernen; die Rahmen darauf verlieren ihre Etagen-Angabe. */
  removeFloor: (name: string) => void
  deleteLocation: (id: string) => void
  deleteLocationWithContents: (id: string) => void
  moveLocationWithContents: (id: string, dx: number, dy: number, containedEquipmentIds: string[]) => void
  queueConnection: (connection: Connection, waypoints?: { x: number; y: number }[]) => void
  closeCableDialog: () => void
  createCableFromPending: (draft: CableDraft) => void
  /** #378 — Bulk-Cable-Create. Fuer 'verbinde Outputs 1-N mit Inputs M-K'
   *  in einem Rutsch. Atomar: alle Kabel werden in einer touchProject-
   *  Mutation angefuegt, BOM-/Layer-Auto-Heal greift wie beim Single-Add.
   *  Endpunkt-Konflikt-Check (Port belegt) wird je Kabel uebersprungen
   *  und in result.failedPairs zurueckgeliefert — der Aufrufer kann den
   *  User dann darueber informieren. */
  addCablesBulk: (
    drafts: Array<
      CableDraft & {
        fromEquipmentId: string
        fromPortId: string
        toEquipmentId: string
        toPortId: string
      }
    >,
  ) => { created: number; skipped: number; skippedReasons: string[] }
  /** #294 — Port-Konflikt: bestehendes Kabel(n) auf dem Ziel-Port loeschen
   *  und dann den normalen Cable-Create-Flow (CableDialog) starten. */
  resolvePortConflictByReplace: () => void
  /** #294 — Port-Konflikt verwerfen, kein neues Kabel anlegen. */
  cancelPortConflict: () => void
  updateCable: (id: string, patch: Partial<Cable>) => void
  /** Persistiert die erstmals berechneten Wege vieler Kabel in EINEM
   *  `set`. Nach einem Import zeichnen sich hunderte Kabel im selben
   *  Commit; je Kabel ein `updateCable` loeste den Set-Rate-Guard aus. */
  setCableWaypointsBatch: (byId: Map<string, Cable['waypoints']>) => void
  /** #1308 — neue Wege fuer ein Buendel in EINEM Schritt (ein Undo). Die
   *  Kabel werden dabei rechtwinklig gefuehrt: nur so liegen sie parallel. */
  buendleKabel: (byId: Map<string, Cable['waypoints']>) => void
  /** Vergibt allen Kabeln gemaess `metadata.cableNumbering` eine neue
   *  `cableNumber`. No-op wenn kein Schema gesetzt ist. */
  renumberCables: () => void
  deleteEquipment: (id: string) => void
  deleteCable: (id: string) => void
  /**
   * #876 — einen Adapter in ein bestehendes Kabel einsetzen: aus einem Lauf
   * werden zwei, dazwischen steht ein Geraet. Ein `set`, ein Undo-Schritt.
   */
  kabelTeilen: (kabel: Cable, punkt: { x: number; y: number }, weg: { x: number; y: number }[] | undefined,
    name: string, meter?: number) => void
  adapterEinsetzen: (kabelId: string, spec: import('../types/adapter').AdapterSpec) => void
  deleteSelected: () => void
  reconnectCable: (
    cableId: string,
    endpoint: 'source' | 'target',
    equipmentId: string,
    portId: string,
  ) => void
  addOpenEndStub: (
    at: { x: number; y: number },
    connectorType: Port['connectorType'],
    side: 'input' | 'output',
  ) => string
  clear: () => void
  addCustomTemplate: (template: EquipmentTemplate) => void
  /** Ergaenzt die Library und BERICHTET, was dabei uebersprungen wurde
   *  (Bedarf 65). Der Rueckgabewert ist die einzige Wahrheit darueber; wer
   *  ihn ignoriert, meldet zwangslaeufig etwas anderes als das Ergebnis. */
  addCustomTemplates: (
    templates: EquipmentTemplate[],
  ) => import('../lib/templateAddReport').TemplateAddReport
  /** v7.9.70 / #171 — Rebuild library entries for every Rentman-tagged
   *  canvas equipment whose template was lost. Returns the count of
   *  templates that were added/patched. */
  resyncRentmanLibraryFromCanvas: () => number
  removeCustomTemplate: (name: string) => void
  setCustomTemplateCategory: (name: string, category: string) => void
  renameCustomCategory: (oldCategory: string, newCategory: string) => void
  /** #1273 — Kategorie samt Unterkategorien aus dem Geraete-Pool loeschen.
   *  Die Vorlagen darin werden mitgeloescht oder ohne Kategorie behalten. */
  removeCustomCategory: (category: string, vorlagen: 'behalten' | 'mitloeschen') => void
  /** #917 — eigenen Stecker/Standard/Ebene umbenennen: zieht Ports, Kabel und
   *  Bibliotheks-Vorlagen im offenen Projekt mit. Liefert die Zahl der
   *  geaenderten Geraete, Kabel und Vorlagen. */
  renameStammdatum: (art: StammdatenArt, oldName: string, newName: string) => number
  /** Update the editable fields of an existing library template. An empty
   *  shortName/subtitle/notes clears the field. */
  updateCustomTemplate: (currentName: string, patch: TemplatePatch) => void
  /** v7.9.13 — Markiert ein Library-Template permanent als 19"-Rack-
   *  Gerät mit gegebener HE-Höhe. Nutzt der Rack-Builder wenn der User
   *  ein Nicht-Rack-Template hinzufügt und im Dialog bestätigt dass
   *  das Template global als Rack-Gerät zur Verfügung stehen soll. */
  markTemplateAsRack: (name: string, rackUnits: number) => void
  /** Overwrite a template with the current equipment item's layout. */
  saveEquipmentAsTemplate: (equipmentId: string) => void
  /** Save the current equipment item as a new library template under the given name. */
  saveEquipmentAsNewTemplate: (equipmentId: string, newName: string, category?: string) => void
  /** Toggle favorite flag on a library template. */
  toggleTemplateFavorite: (name: string) => void
  /** Toggle hidden flag on a library template. */
  toggleTemplateHidden: (name: string) => void
  /** Replace the entire custom library (e.g. after a Sync Pull). */
  setCustomLibrary: (templates: EquipmentTemplate[]) => void
  knownCategories: string[]
  addKnownCategories: (categories: string[]) => void
  /** v7.9.5 — Kategorien-Reihenfolge per Drag&Drop ändern.
   *  Übernimmt den exakten gegebenen Order ohne Re-Sortieren. */
  reorderCategories: (newOrder: string[]) => void
  /**
   * #309 — Bilinguale Kategorie-Anzeige. Map vom canonical
   * Kategorie-Key auf {de, en} Anzeige-Labels. Optional; ohne Eintrag
   * fällt die UI auf den canonical-String zurück (oder die built-in
   * Default-Übersetzung in categoryTranslations.ts).
   */
  categoryTranslations: import('../lib/categoryTranslations').CategoryTranslationsMap
  /** Setzt/Updated den Übersetzungs-Eintrag einer Kategorie. */
  setCategoryTranslation: (
    canonical: string,
    pair: { de?: string; en?: string },
  ) => void
  /** Entfernt einen Übersetzungs-Eintrag (z. B. nach Rename). */
  removeCategoryTranslation: (canonical: string) => void
  groupPresets: GroupPreset[]
  addGroupPreset: (preset: GroupPreset) => void
  saveGroupPreset: (name: string, equipmentIds: string[]) => void
  /** #1363 — den Stand einer Gruppe in ihre platzierten Kopien uebernehmen; liefert die Zahl der geaenderten Kopien. */
  updateGroupCopies: (presetId: string) => number
  deleteGroupPreset: (id: string) => void
  placeGroupPreset: (presetId: string, x: number, y: number) => void
  /** v7.9.15 — Black-Box-Einfügen eines GroupPreset/Rack-Presets:
   *  EIN Equipment-Item das das ganze Rack repräsentiert. Externe
   *  Ports = alle Ports die nicht in preset.cables vorkommen.
   *  rackInternalSnapshot trägt die internen Verbindungen mit. */
  insertBlackBoxRack: (presetId: string, x: number, y: number) => void
  /** v7.9.105 / Issue #224 — Edit-in-Place fuer ein bereits im Canvas
   *  liegendes Black-Box-Rack. Synthesiert Ports + rackInternalSnapshot
   *  aus dem übergebenen GroupPreset und ersetzt die im equipment, OHNE
   *  die Library-Preset zu touchen. Port-IDs werden wo moeglich erhalten
   *  (Match per rackOriginDeviceIndex + rackOriginPortName) damit
   *  externe Kabel ihre Verbindungen behalten. */
  replaceCanvasRackWithPreset: (equipmentId: string, preset: GroupPreset) => void
  /** Replace all group presets (e.g. after a Sync Pull). */
  setGroupPresets: (presets: GroupPreset[]) => void
  /** v7.9.6 — Drag&Drop-Reorder der groupPresets. Fehlende IDs werden
   *  angehängt, damit ein Teil-Reorder (nur Groups-Tab oder nur Racks-
   *  Tab) den jeweils anderen Subset nicht verliert. */
  reorderGroupPresets: (newOrder: string[]) => void
  /** v7.9.7 — Group-/Rack-Preset umbenennen. */
  renameGroupPreset: (id: string, newName: string) => void
  /** Save or replace the GreenGo intercom planning config in the project. */
  updateGreenGoConfig: (config: GreenGoConfig) => void
  updateIntercomPlan: (plan: IntercomPlan) => void
  /** Drum-Mikrofonierung — den Drum-Kit-Plan setzen (undefined = entfernen). */
  setDrumKit: (plan: import('../types/drumKit').DrumKitPlan | undefined) => void
  setWirelessRig: (plan: import('../types/wirelessRig').WirelessRigPlan | undefined) => void
  setMulticastConfig: (config: import('../types/multicast').MulticastConfig | undefined) => void
  setFallbackPlan: (plan: import('../types/fallback').FallbackPlan | undefined) => void
  setEventMetadata: (
    plan: import('../types/eventMetadata').EventMetadataPlan | undefined,
  ) => void
  setTransmissionRecord: (
    record: import('../types/transmissionRecord').TransmissionRecord | undefined,
  ) => void
  setCostPlan: (plan: import('../types/costLines').CostPlan | undefined) => void
  setNamingScheme: (scheme: import('../types/namingScheme').NamingScheme | undefined) => void
  /** Bedarf 100 — das Namensschema der Aufzeichnungen. */
  setRecordNaming: (
    scheme: import('../types/recordNaming').RecordNamingScheme | undefined,
  ) => void
  /** Bedarf 114 — Personen, Sessions und ihre Strecken-Zuordnungen. */
  setMicPlot: (plot: import('../types/micAssignment').MicPlot | undefined) => void
  /** Bedarf 10 — Ablauf und Zuordnung zusammen. `undefined` loescht den Slot. */
  setRundown: (rundown: import('../types/rundown').RundownPlan | undefined) => void
  applyNaming: (scheme: import('../types/namingScheme').NamingScheme) => void
  /** v7.9.3 — Mobile-Viewer Check-State setzen (vom POST /checks-IPC).
   *  Komplettes Objekt-Replace damit gelöschte Checks (false → kein
   *  key) auch übernommen werden. */
  /** B-9 — `receivedAt` setzt der Slice selbst; der Aufrufer liefert nur die
   *  Haken. Wer den Zeitpunkt mitgeben duerfte, koennte ihn faelschen. */
  setCheckState: (checks: { ports: Record<string, boolean>; cables: Record<string, boolean> }) => void
  /** Einzelnen Port-Check (Mobile-Haeckchen) im Canvas entfernen.
   *  User-Request: "man muss die haken an den ports die man mobil
   *  gemacht hat im normalen canvas auch wieder loeschen koennen". */
  clearPortCheck: (deviceId: string, portId: string) => void
  /** Einzelnen Cable-Check (Mobile-Haeckchen) im Canvas entfernen. */
  clearCableCheck: (cableId: string) => void
  /** Alle Mobile-Haeckchen (Ports + Kabel) auf einmal zuruecksetzen. */
  clearAllMobileChecks: () => void
  /** v7.9.54 — Vom Mobile-Viewer hinzugefügtes Kabel ins Projekt. Wird
   *  mit addedFromMobile=true markiert (Canvas zeigt 📱-Badge). */
  addCableFromMobile: (input: {
    fromEquipmentId: string
    fromPortId: string
    toEquipmentId: string
    toPortId: string
    name?: string
    type?: string
    length?: number
    color?: string
    notes?: string
  }) => void
  /** v7.9.3 — Planungs-Status: 'editing' (default), 'finalized' (Canvas
   *  read-only, vom Plan-Eigentümer setzbar), 'viewer' (durch Import
   *  einer .cpviewer-Datei, permanent read-only). */
  setProjectMode: (mode: 'editing' | 'finalized' | 'viewer') => void
  /** v7.9.3 — Annotations-CRUD für Viewer-Modus. */
  addAnnotation: (annotation: import('../types/project').ProjectAnnotation) => void
  updateAnnotation: (id: string, patch: Partial<import('../types/project').ProjectAnnotation>) => void
  removeAnnotation: (id: string) => void
  /** Hallenplan unter dem Canvas; `null` entfernt ihn. */
  /** `etage`: Etagenname fuer einen Etagenplan (#984), `{ rahmen }` fuer den
   *  Plan eines Rahmens (#1381), sonst der allgemeine. */
  setGrundriss: (g: import('../types/grundriss').Grundriss | null, etage?: import('../lib/grundriss/etagenPlaene').PlanOrt) => void
  /**
   * #1381 — ein auf einen Rahmen abgelegter Plan wird doch zum Etagenplan:
   * `vorher` ist der rohe (rahmenrelative) Plan des Rahmens davor, `undefined`
   * fuer keinen. Ein Undo-Schritt.
   */
  raumplanAlsEtagenplan: (
    rahmenId: string,
    vorher: import('../types/grundriss').Grundriss | undefined,
    etage: string | null,
    g: import('../types/grundriss').Grundriss,
  ) => void
  updateGrundriss: (patch: Partial<import('../types/grundriss').Grundriss>, etage?: import('../lib/grundriss/etagenPlaene').PlanOrt) => void
  kalibriereGrundriss: (k: import('../types/grundriss').PlanKalibrierung, etage?: import('../lib/grundriss/etagenPlaene').PlanOrt) => void
  addSymbol: (s: import('../types/symbol').PlatziertesSymbol) => void
  updateSymbol: (id: string, patch: Partial<import('../types/symbol').PlatziertesSymbol>) => void
  removeSymbol: (id: string) => void
  addSymbolDef: (d: import('../types/symbol').SymbolDef) => void
  removeSymbolDef: (id: string) => void
  /** ADR-001 — Signalquellen-Rolle anlegen; liefert die (ggf. erzeugte) Id,
   *  oder undefined wenn nichts angelegt wurde (leerer Name). */
  addSourceIdentity: (
    identity: Omit<import('../types/sourceIdentity').SourceIdentity, 'id'> & { id?: string },
  ) => string | undefined
  /**
   * Alles AUSSER dem Namen. Umbenannt wird ueber `renameSourceIdentity`
   * (Bedarf 101): nur dort wird geprueft, ob schon eine andere Rolle so
   * heisst, und zwei gleichnamige Rollen sind auf dem Multiviewer nicht mehr
   * auseinanderzuhalten. Ein zweiter Weg an dieser Pruefung vorbei waere
   * genau der Zustand, den die Pruefung verhindern soll.
   */
  updateSourceIdentity: (
    id: string,
    patch: Partial<Omit<import('../types/sourceIdentity').SourceIdentity, 'id' | 'name'>>,
  ) => void
  /**
   * Bedarf 101 — die EINE Aenderung. Liefert den Grund, wenn sie nicht
   * ausgefuehrt wurde, statt still nichts zu tun: fuer den Bedienenden ist
   * ein wortloses Nichts von einem kaputten Programm nicht zu unterscheiden.
   */
  /** Bedarf 116 — die Segmente setzen. Ein Setter fuer die ganze Liste:
   *  die Befunde lesen alle Segmente gegeneinander. */
  setNetworkSegments: (
    segments: import('../types/networkSegment').NetworkSegment[],
  ) => void
  /** Bedarf 105 — Tally-Weg/Lampe einer Position setzen (Upsert). Liefert
   *  `'unknown-role'`, wenn es die Rolle nicht gibt. */
  setTallyPosition: (
    identityId: string,
    patch: Partial<Omit<import('../types/tallyPosition').TallyPosition, 'identityId' | 'checks'>>,
  ) => 'unknown-role' | undefined
  /** Bedarf 105 — eine Sichtpruefung anhaengen. Der Zeitpunkt kommt vom
   *  Aufrufer; der Store nimmt keine Uhr. */
  recordTallyCheck: (
    identityId: string,
    check: import('../types/tallyPosition').TallyCheck,
  ) => 'unknown-role' | undefined
  /** B-42 — eine Sichtpruefung vom Pruefbild-Rundgang anhaengen.
   *
   *  Angehaengt, nie ersetzt: „gestern ging es, heute nicht" ist die
   *  Auskunft, die den Fehler findet. Der Zeitpunkt kommt vom Aufrufer; der
   *  Store nimmt keine Uhr, sonst stempelte dieselbe Beobachtung bei jedem
   *  Aufruf anders. Abgelehnt wird, was auf ein unbekanntes Geraet zeigt —
   *  ein solcher Datensatz stuende im Abnahme-Blatt als geprueft und zeigte
   *  ins Leere. */
  recordPatternCheck: (
    check: import('../types/patternCheck').PatternCheck,
  ) => 'unknown-equipment' | undefined
  /** B-42 Inkrement 3 — einen gesendeten Kreuzpunkt-Befehl aufzeichnen.
   *
   *  Angehaengt wie die Sichtpruefung, und aus demselben Grund. Aufgezeichnet
   *  wird AUCH der abgelehnte Befehl (`ok: false`): dass jemand geschaltet
   *  HAT, ist die Auskunft, nicht nur dass es geklappt hat. Der Plan bleibt
   *  unangetastet — hier wird nichts an `videohubRouting.planned` geschrieben,
   *  weil sonst die Abweichung zwischen Plan und Anlage verschwaende. */
  recordHubSwitch: (
    eintrag: import('../types/hubSwitch').HubSwitch,
  ) => 'unknown-equipment' | undefined
  renameSourceIdentity: (
    id: string,
    newName: string,
  ) => import('../lib/renameImpact').RenameRefusal | undefined
  removeSourceIdentity: (id: string) => void
  /** Geraet an eine Rolle binden; `undefined` loest die Bindung. */
  bindEquipmentToSourceIdentity: (equipmentId: string, identityId: string | undefined) => void
  /** Initiative 9 — Ausspielziel anlegen; liefert die (ggf. erzeugte) Id, oder
   *  undefined wenn nichts angelegt wurde (leerer Name). */
  addDeliveryDestination: (
    dest: Partial<import('../types/delivery').DeliveryDestination> & { name: string },
  ) => string | undefined
  updateDeliveryDestination: (
    id: string,
    patch: Partial<Omit<import('../types/delivery').DeliveryDestination, 'id'>>,
  ) => void
  /** Loescht das Ziel UND seinen Stream-Key aus dem OS-Schluesselbund. */
  removeDeliveryDestination: (id: string) => void
  /** Bedarf 90 — die Antwort auf „wo liegt die unabhaengige Aufzeichnung". */
  setArchiveRecording: (rec: import('../types/delivery').ArchiveRecording | undefined) => void
  // ── Bedarfe 40/41/42/83: die Crew-Seite ──────────────────────────────────
  setCrewPlan: (plan: import('../types/labour').CrewPlan) => void
  /** Person anlegen; liefert die Id, oder undefined bei leerem Namen. */
  addCrewPerson: (
    person: Partial<import('../types/labour').CrewPerson> & { name: string },
  ) => string | undefined
  /** Loescht die Person MIT ihren Saetzen und Schichten und sagt, wie viel das
   *  war — die Oberflaeche fragt damit nach, bevor Stundenzettel verschwinden.
   *  Auslagen bleiben und verlieren nur den Namen: sie sind ausgelegtes Geld. */
  removeCrewPerson: (id: string) => { rates: number; entries: number; expenses: number }
  addCrewRate: (
    rate: Partial<import('../types/labour').CrewRate> & { personId: string; activity: string },
  ) => string | undefined
  updateCrewRate: (
    id: string,
    patch: Partial<Omit<import('../types/labour').CrewRate, 'id'>>,
  ) => void
  /** Loescht den Satz und die Schichten, die auf ihn zeigen; liefert deren Zahl. */
  removeCrewRate: (id: string) => number
  addRateBand: (
    band: Partial<import('../types/labour').RateBand> & { label: string },
  ) => string | undefined
  removeRateBand: (id: string) => void
  addTimeEntry: (
    entry: Partial<import('../types/labour').TimeEntry> & {
      personId: string
      rateId: string
      date: string
    },
  ) => string | undefined
  updateTimeEntry: (
    id: string,
    patch: Partial<Omit<import('../types/labour').TimeEntry, 'id'>>,
  ) => void
  removeTimeEntry: (id: string) => void
  addCrewExpense: (
    expense: Partial<import('../types/labour').CrewExpense> & { date: string; amount: number },
  ) => string | undefined
  /**
   * Bedarf 97 — eine Auslagenzeile aendern: Beleg anhaengen, Kostenzeile
   * zuordnen, Betrag korrigieren. Es gab bisher nur Anlegen und Loeschen,
   * und „loeschen und neu anlegen" haette den angehaengten Beleg mitgenommen.
   */
  updateCrewExpense: (
    id: string,
    patch: Partial<Omit<import('../types/labour').CrewExpense, 'id'>>,
  ) => void
  removeCrewExpense: (id: string) => void
  /** Bedarf 42 — eine festgehaltene Zusage. */
  addApproval: (
    approval: Partial<import('../types/labour').Approval> & { by: string; text: string; capturedAt: string },
  ) => string | undefined
  removeApproval: (id: string) => void
  /** Bedarf 20 — eine Adressbereichs-Ebene anlegen; liefert die Id, oder
   *  undefined wenn nichts angelegt wurde (leerer Name). */
  addAddressLayer: (
    layer: Partial<import('../types/addressTemplate').AddressLayer> & { name: string },
  ) => string | undefined
  updateAddressLayer: (
    id: string,
    patch: Partial<Omit<import('../types/addressTemplate').AddressLayer, 'id' | 'ranges'>>,
  ) => void
  removeAddressLayer: (id: string) => void
  /** Bereich in einer Ebene anlegen; liefert die Id, oder undefined wenn die
   *  Ebene fehlt oder der CIDR keiner ist. */
  addAddressRange: (
    layerId: string,
    range: Partial<import('../types/addressTemplate').AddressRange> & { cidr: string },
  ) => string | undefined
  updateAddressRange: (
    layerId: string,
    rangeId: string,
    patch: Partial<Omit<import('../types/addressTemplate').AddressRange, 'id'>>,
  ) => void
  removeAddressRange: (layerId: string, rangeId: string) => void
  /** Bedarf 20 — einen Umzugs-VORSCHLAG uebernehmen. Ausdruecklich und je
   *  Schnittstelle: es gibt keinen Weg, alle auf einmal still zu schreiben. */
  applyReaddress: (equipmentId: string, nicId: string, ip: string, mask: string) => boolean
  /** #143 — Annotationen aus einer zurückgelesenen Viewer-Datei mergen
   *  (by id: neue hinzufügen, geänderte aktualisieren, vorhandene behalten).
   *  Gibt die Anzahl hinzugefügter/aktualisierter Annotationen zurück. */
  mergeAnnotationsFromViewerFile: (
    incoming: ReadonlyArray<import('../types/project').ProjectAnnotation>,
  ) => { added: number; updated: number }
  /** v7.9.3 — Setzt Viewer-Session-Author (beim ersten Öffnen einer
   *  .cpviewer-Datei). */
  setViewerSession: (session: { author: string; startedAt: string } | undefined) => void
  /** #871 — Cloud-Verbindung setzen oder loesen. Kein neuer Undo-Schritt
   *  im Plan: die Verbindung ist Ablage-Zustand, kein Planinhalt. */
  setCloudBinding: (binding: import('../types/project').CloudBinding | undefined) => void
  /** #871 — das zusammengefuehrte Ergebnis eines Cloud-Abgleichs oder eine
   *  wiederhergestellte Cloud-Revision uebernehmen. Die Datei bleibt dieselbe. */
  applyCloudProject: (project: CablePlannerProject) => void
  /** #412 — Revisionen/Snapshots. */
  commitRevision: (label: string, note: string, asBuilt: boolean) => void
  restoreRevision: (id: string) => void
  deleteRevision: (id: string) => void
  /** #1464 — Abnahme anlegen oder fortschreiben (nach Id). */
  saveAbnahme: (abnahme: import('../lib/abnahmeFreigabe').Abnahme) => void
  /** #1382 — Soll-Stand anlegen (ganzer Plan oder ein Raum). */
  startUmbau: (locationId?: string) => void
  /** #1382 — Ist oder Soll öffnen. */
  switchUmbau: (ziel: import('../types/project').UmbauStand) => void
  /** #1382 — Soll ist gebaut: wird der Plan und As-Built-Revision. */
  acceptUmbau: () => void
  /** #1382 — Umbau abbrechen, zurück zum Ist. */
  discardUmbau: () => void
  /** #350 — Schätzt die Längen aller Kabel aus der Canvas-Geometrie und
   *  schreibt sie in `cable.length`. Liefert die Anzahl aktualisierter
   *  Kabel. */
  estimateCableLengths: () => number
  /** Festinstallation — mitwachsende Doku / Lebenszyklus (siehe
   *  lifecycleSlice). */
  addChangeLogEntry: (
    kind: import('../types/lifecycle').ChangeLogKind,
    summary: string,
    target?: import('../types/lifecycle').ChangeLogEntry['target'],
  ) => void
  clearChangelog: () => void
  setCableInstallStatus: (
    id: string,
    status: import('../types/lifecycle').InstallStatus | undefined,
  ) => void
  setEquipmentInstallStatus: (
    id: string,
    status: import('../types/lifecycle').InstallStatus | undefined,
  ) => void
  setCableTestResult: (
    id: string,
    result: import('../types/lifecycle').CableTestResult | undefined,
  ) => void
  addServiceRecord: (
    equipmentId: string,
    record: Omit<import('../types/lifecycle').ServiceRecord, 'id'>,
  ) => void
  removeServiceRecord: (equipmentId: string, recordId: string) => void
  /** Vergibt allen Kabeln/Geräten ohne QR-/Asset-ID eine stabile ID.
   *  Liefert die Anzahl neu vergebener IDs je Sorte. */
  assignDocIds: () => { cables: number; equipment: number }
  /** B-45 — die Farbnormen des Projekts ersetzen. */
  /** #875 — die verfuegbaren Lagerlaengen je Kabeltyp, als ganze Liste. */
  setCableStock: (cableStock: import('../types/cable').CableStockEntry[]) => void
  /** #1178 — lichter Innendurchmesser des Rohrs einer Trasse; undefined entfernt ihn. */
  setPathwayDuct: (pathway: string, innerDiameterMm: number | undefined) => void
  /** #1458 — die Kabelwege des Projekts, als ganze Liste. */
  setKabelwege: (wege: import('../types/cable').Kabelweg[]) => void
  /** #881 — die Panel-Typen des Projekts, als ganze Liste. */
  setLedPanelTypes: (typen: import('../types/ledWall').LedPanelType[]) => void
  /** #881 — die geplanten LED-Waende, als ganze Liste. */
  setLedWalls: (waende: import('../types/ledWall').LedWall[]) => void
  /** #884 — ein Foto aufnehmen. */
  addFoto: (foto: import('../types/foto').Foto) => void
  /** #884 — ein Foto entfernen. */
  removeFoto: (id: string) => void
  /** #884 — die Bilddaten aus der Ablage nachtragen (nach einem Absturz). */
  fotosNachladen: () => Promise<void>
  /** #884 — Notiz oder Ziel eines Fotos aendern. */
  updateFoto: (
    id: string,
    patch: Partial<Pick<import('../types/foto').Foto, 'notiz' | 'zeigtAuf' | 'imPlan'>>,
  ) => void
  /** #1356 — eine Notiz am Ort anlegen; liefert ihre Id. */
  addNotiz: (anfang?: Partial<Omit<import('../types/notiz').Notiz, 'id'>>) => string
  /** #1356 — Felder einer Notiz aendern; leere Werte entfernen das Feld. */
  updateNotiz: (id: string, patch: Partial<Omit<import('../types/notiz').Notiz, 'id'>>) => void
  /** #1356 — eine Notiz entfernen; ihre Fotos bleiben beim Projekt. */
  removeNotiz: (id: string) => void
  /** #1356 — Notizen und Schnappschuesse aus einer BCF-Datei uebernehmen. */
  notizenUebernehmen: (notizen: import('../types/notiz').Notiz[], fotos: import('../types/foto').Foto[]) => void
  /** Anhänge — frisch abgelegte Dateien aufnehmen. */
  addAnhaenge: (neu: import('../types/anhang').ProjektAnhang[]) => void
  /** Anhänge — Titel, Art oder Ziel ändern. `ziel: undefined` = zur Anlage. */
  updateAnhang: (
    id: string,
    patch: Partial<Pick<import('../types/anhang').ProjektAnhang, 'titel' | 'art' | 'ziel' | 'schlagworte'>>,
  ) => void
  /** Anhänge — den Verweis entfernen. Die Datei bleibt im Ordner. */
  removeAnhang: (id: string) => void
  setFarbnormen: (farbnormen: import('../types/conductor').Farbnorm[]) => void
  /** #885 — die Polaritaets-Methoden und die gewaehlte. */
  setPolaritaetsnormen: (normen: import('../types/fiber').Polaritaetsnorm[]) => void
  /** #880 — die Berichts-Vorlagen dieses Projekts ersetzen. */
  setBerichtsvorlagen: (v: import('../types/bericht').Berichtsvorlage[]) => void
  /**
   * #873 — ein schreibendes MCP-Werkzeug ausfuehren.
   *
   * Ein Aufruf ist ein Undo-Schritt, und er schreibt eine Nachweiszeile in
   * `project.mcpLog`. Was erlaubt ist, steht in `lib/mcpSchreiben.ts`.
   */
  mcpSchreiben: (
    werkzeug: string,
    args: Record<string, unknown>,
  ) => { ok: boolean; text: string; daten: Record<string, unknown> }
  /**
   * #1384 — einen bestaetigten KI-Vorschlag anwenden (neu gerechnet gegen den
   * Plan von jetzt). Den Undo-Schritt klammert der Aufrufer.
   */
  kiBearbeitungAnwenden: (
    bearbeitungen: readonly unknown[],
    raster: import('../lib/raster').Raster,
    auswahl: import('../lib/planBearbeitung').Auswahl,
  ) => import('../lib/planBearbeitung').Vorschlag | null
  setPolaritaetsnormId: (id: string | undefined) => void
  /** B-45 — die Anschluss des Projekts ersetzen. */
  setAnschluss: (anschlussListe: import('../types/conductor').Anschluss[]) => void
  /** E-23 — die Lauscher-Einstellung dieses Projekts. */
  setOscLauscher: (oscLauscher: import('../types/showControl').OscLauscherConfig) => void
  /** Setzt den Kabel-Namen auf das AVIXA-F501.01-Label „Quelle → Ziel".
   *  Ohne `overwrite` werden nur leere Namen gefüllt. Liefert die Anzahl
   *  geänderter Kabel. */
  applySourceDestLabels: (opts?: { overwrite?: boolean }) => number
  /** Feld-Rückkanal — eine vom Mobile-Companion/Viewer gemeldete, noch nicht
   *  angewandte Änderung in die Review-Queue legen. */
  addPendingChange: (
    input: Omit<import('../types/lifecycle').PendingChange, 'id' | 'ts' | 'author'> &
      Partial<Pick<import('../types/lifecycle').PendingChange, 'id' | 'ts' | 'author'>>,
  ) => void
  /** Übernimmt eine Feld-Meldung: mergt den (whitelisteten) Patch aufs Ziel,
   *  schreibt einen Änderungsprotokoll-Eintrag und entfernt die Meldung.
   *  Liefert true bei Erfolg. */
  applyPendingChange: (id: string) => boolean
  /** Verwirft eine Feld-Meldung (mit Protokoll-Eintrag) und entfernt sie. */
  rejectPendingChange: (id: string) => void
}


/**
 * Heal a project loaded from disk: round every equipment / location position
 * (and width/height where applicable) to an integer. Older project files
 * saved before the snap-on-add fix can contain sub-pixel floats from
 * `screenToFlowPosition` at non-integer zoom (e.g. `-135.333`). Without this
 * pass, opening such a file shows devices visibly shifted by individual
 * sub-pixel deltas — exactly the "verschoben beim Öffnen" symptom.
 *
 * We don't try to snap to the user's current grid here because the user's
 * grid may differ from the one used when the file was created. Plain integer
 * rounding is enough to remove the visible drift and is reversible (the
 * shift is in the order of fractions of a pixel, never more).
 */
/**
 * ADR-005 — Sammelt, was der Autoload verwirft. Der laeuft beim Aufbau des
 * Stores, also bevor es einen Store gibt, in den er berichten koennte; das
 * Array ueberbrueckt genau diese eine Luecke und wird danach nicht mehr
 * beschrieben.
 */
const initialDrops: LoadDrop[] = []

/**
 * Eine neue Show-Kennung (Bedarf 127).
 *
 * `crypto.randomUUID` gibt es im Renderer wie im Test-Runner; der Rueckfall
 * ist da, damit das Laden eines Projekts nicht an einer fehlenden Web-Crypto
 * scheitert — ohne Kennung wuerde die LAN-Freigabe jeden Rueckweg abweisen,
 * und der Aufbau stuende wegen einer Zufallsquelle.
 */
const newProjectId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `show-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

const gebaeudeGeheilt = (
  project: CablePlannerProject,
): Pick<CablePlannerProject, 'gebaeude' | 'hausAuskunft'> => {
  const gebaeude = heileGebaeude(project.gebaeude!)
  return {
    gebaeude,
    hausAuskunft: auskunftAusGebaeude(gebaeude, {
      quelle: project.hausAuskunft?.quelle ?? gebaeude.name,
      gelesenAm: project.hausAuskunft?.gelesenAm ?? new Date().toISOString(),
    }),
  }
}

const healProjectPositions = (
  geladen: CablePlannerProject,
  onDrop?: (drop: LoadDrop) => void,
): CablePlannerProject => {
  // Doppelte Port-Ids aus Plaenen bis v9.7.0 (siehe lib/portIdsEntdoppeln).
  const project = entdoppelePortIds(geladen)
  // v7.9.100 — Snap-to-Grid-Heal: alle Equipment-/Location-/Waypoint-
  // Koordinaten + Maße auf gridSize-Vielfache runden. Alte Projekte
  // (vor snapToGrid-Default) haben x=137, width=215 usw. → liegen
  // permanent zwischen den Dot-Reihen. Heal beim Load snappt alles auf
  // 11er-Raster damit Geräte-Kanten und Port-Handles auf den
  // Background-Dots sitzen. User kann das Raster in den Settings
  // ändern; heilen aber tun wir mit dem aktuellen gridSize, weil das
  // dem aktuell sichtbaren Background entspricht.
  // Snap deaktiviert (snapToGrid=false oder gridSize<=0) → nur runden,
  // nicht snappen.
  const ui = useUiStore.getState()
  const snap = ui.snapToGrid && ui.gridSize > 0 ? ui.gridSize : 0
  const snapVal = (v: unknown, fallback = 0): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
    if (snap > 0) return Math.round(v / snap) * snap
    return Math.round(v)
  }
  const r = (v: unknown): number => snapVal(v, 0)
  // ADR-001 / Inkrement 2 — Signalquellen-Rollen zuerst normalisieren: die
  // Geraete-Schleife braucht die gueltigen Ids, um Fehlzeiger zu entsorgen.
  // Eine Bindung auf eine geloeschte Rolle ist schlimmer als keine — sie
  // sieht im Plan aus wie eine zugewiesene Tally-Adresse.
  const sourceIdentities = normaliseSourceIdentities(project.sourceIdentities, onDrop)
  const identityIds = sourceIdentityIdSet(sourceIdentities)
  // Bedarf 105 — das Tally je Position. NACH den Rollen, weil es sie braucht:
  // ein Datensatz auf eine geloeschte Rolle zeigt ins Leere und saehe auf dem
  // Vor-Show-Blatt aus wie eine gepruefte Position. Dieselbe Entscheidung wie
  // bei `clearDanglingIdentity` eine Zeile weiter unten.
  const tallyPositions = normaliseTallyPositions(project.tallyPositions, (d) =>
    onDrop?.({ kind: 'tally-position', reason: d.reason, label: d.label }),
  ).filter((p) => {
    if (identityIds.has(p.identityId)) return true
    // ADR-005, Regel 3. Bis hierher fiel dieser Datensatz WORTLOS weg, und mit
    // ihm seine `checks` — die Beobachtungen, die jemand an der Kamera
    // aufgenommen hat. Verworfen wird er weiterhin (ohne Rolle sieht er auf
    // dem Vor-Show-Blatt aus wie eine gepruefte Position), aber nicht mehr
    // stumm: `dangling-ref` sagt, dass die ROLLE weg ist — sonst suchte
    // jemand nach einem fehlenden Pflichtfeld, das nie gefehlt hat.
    onDrop?.({ kind: 'tally-position', reason: 'dangling-ref', label: p.endpoint ?? p.lamp ?? p.identityId })
    return false
  })
  // Bedarf 116 — die Segmente. Der Gateway-Zeiger wird gegen die Geraete
  // gehalten: ein Zeiger ins Leere saehe auf dem Blatt aus wie ein Weg in das
  // Segment hinein, und genau danach sucht jemand vor Ort. Das SEGMENT selbst
  // ueberlebt — es ist der Entwurf, und der gilt auch ohne Gateway.
  const geraeteIds = new Set(project.equipment.map((e) => e.id))
  // B-42 — die Sichtpruefungen vom Pruefbild-Rundgang. Die Regel steht in
  // `normalisePatternChecks` (types/patternCheck.ts) und ist dort am
  // VERHALTEN geprueft, nicht am Quelltext.
  const patternChecks = normalisePatternChecks(project.patternChecks, geraeteIds, (d) =>
    onDrop?.({ kind: 'pattern-check', reason: d.reason, label: d.label }),
  )
  // B-42 Inkrement 3 — die Eingriffe. Regel in `normaliseHubSwitches`
  // (types/hubSwitch.ts), dort am VERHALTEN geprueft.
  // E-23 — der OSC-Lauscher. Er wird beim Laden NORMALISIERT und nicht
  // geglaubt: eine Datei, die von einem anderen Rechner kommt, traegt eine
  // Adresse, die es hier nicht gibt. Ohne Adresse ist er AUS — Auflage 3 aus
  // E-23 gilt auch fuer eine fremde Datei, und ein Port, der auf einer
  // fremden Angabe lauscht, ist einer, den hier niemand wollte.
  const oscLauscher = normalisiereOscLauscher(project.oscLauscher)

  // #875 — die Lagerlaengen. Eine Laenge, die nicht rechenbar ist oder bei
  // 0 liegt, faellt: sie teilte einen Lauf in unendlich viele Stuecke. Eine
  // negative Stueckzahl faellt ebenfalls — sie machte aus einem Fehlbestand
  // einen Ueberschuss. Was bleibt, ist entweder eine Zahl oder ausdruecklich
  // keine (`count` fehlt = nicht gezaehlt, und das ist nicht null).
  const cableStock = (project.cableStock ?? []).filter(
    (e) =>
      !!e &&
      typeof e.type === 'string' &&
      Number.isFinite(e.lengthM) &&
      e.lengthM > 0 &&
      (e.count === undefined || (Number.isFinite(e.count) && e.count >= 0)),
  )
  if ((project.cableStock?.length ?? 0) !== cableStock.length) {
    onDrop?.({ kind: 'cable-stock', reason: 'invalid-value', label: '' })
  }

  // #1178 — Rohrmasse je Trasse. Nur positive, endliche Zahlen bleiben; ein
  // leeres Ergebnis wird `undefined`, damit alte Projekte unveraendert bleiben.
  const pathwayDuctEntries = Object.entries(
    project.pathwayDuctMm && typeof project.pathwayDuctMm === 'object' ? project.pathwayDuctMm : {},
  ).filter(([k, v]) => k.trim() !== '' && typeof v === 'number' && Number.isFinite(v) && v > 0)
  const pathwayDuctMm = pathwayDuctEntries.length > 0 ? Object.fromEntries(pathwayDuctEntries) : undefined

  // #1458 — Kabelwege: nur Wege mit Id und endlichen Punkten bleiben.
  const kabelwege = (Array.isArray(project.kabelwege) ? project.kabelwege : []).filter(
    (w) =>
      w &&
      typeof w.id === 'string' &&
      w.id !== '' &&
      Array.isArray(w.punkte) &&
      w.punkte.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.hoeheM)),
  )

  // #881 — die Panel-Typen und die Waende. Die TYPEN zuerst: eine Wand, die
  // auf einen geloeschten Typ zeigt, hat keine Kachel und damit keine
  // Auflösung, kein Gewicht und keine Last — sie faellt mit.
  const ledPanelTypes = (project.ledPanelTypes ?? []).filter(
    (t) =>
      !!t &&
      typeof t.id === 'string' &&
      t.id !== '' &&
      t.sizeMm?.w > 0 &&
      t.sizeMm?.h > 0 &&
      t.pixels?.x > 0 &&
      t.pixels?.y > 0,
  )
  const panelIds = new Set(ledPanelTypes.map((t) => t.id))
  const ledWalls = (project.ledWalls ?? []).filter(
    (w) => !!w && typeof w.id === 'string' && panelIds.has(w.panelTypeId),
  )
  if (
    (project.ledPanelTypes?.length ?? 0) !== ledPanelTypes.length ||
    (project.ledWalls?.length ?? 0) !== ledWalls.length
  ) {
    onDrop?.({ kind: 'led-wall', reason: 'invalid-value', label: '' })
  }

  // #884 — die Fotos. Ein Datensatz ohne Id oder ohne Masse faellt: die
  // Fussleiste rechnet mit `bytes`, die Galerie zeichnet mit `breite`/`hoehe`,
  // und ein Loch darin verfaelscht jede Rechnung darueber still.
  //
  // Die BILDDATEN duerfen fehlen und das ist kein Mangel: die
  // Sicherungskopie im Browser traegt sie nicht (siehe `lib/fotoMasse.ts`),
  // sie kommen aus der Ablage nach.
  const fotos = (project.fotos ?? []).filter(
    (f) =>
      !!f &&
      typeof f.id === 'string' &&
      f.id !== '' &&
      Number.isFinite(f.breite) &&
      Number.isFinite(f.hoehe) &&
      typeof f.dataUri === 'string',
  )
    // #1187 — Raum und Marke im Plan: das Ziel wird geheilt, nicht verworfen.
    .map((f) => {
      const zeigtAuf = heileFotoZiel(f.zeigtAuf)
      if (zeigtAuf) return { ...f, zeigtAuf }
      if (!f.zeigtAuf) return f
      const { zeigtAuf: _weg, ...rest } = f
      return rest
    })
  if ((project.fotos?.length ?? 0) !== fotos.length) {
    onDrop?.({ kind: 'foto', reason: 'invalid-value', label: '' })
  }

  // #1356 — Notizen am Ort. Ohne gueltige Id (UUID = BCF-Topic-Guid) faellt sie.
  const notizen = heileNotizen(project.notizen)
  if ((project.notizen?.length ?? 0) !== notizen.length) {
    onDrop?.({ kind: 'notiz', reason: 'invalid-value', label: '' })
  }

  // B-45 — die Farbnormen und die Anschluss. Die Normen ZUERST: ein Anschluss
  // mit einem Zeiger auf eine geloeschte Norm verliert ihn, und die Kabel
  // brauchen anschliessend die gueltigen Anschluss-Ids. Eine Norm ohne
  // `herkunft` wird verworfen — sie stuende sonst in der Auswahl, ohne dass
  // jemand nachlesen kann, ob sie fuer diese Anlage gilt, und faerbte
  // trotzdem jede Ader.
  const farbnormen = (project.farbnormen ?? [])
    .map(normalisiereFarbnorm)
    .filter((n): n is import('../types/conductor').Farbnorm => !!n)
  if ((project.farbnormen?.length ?? 0) !== farbnormen.length) {
    onDrop?.({ kind: 'farbnorm', reason: 'invalid-value', label: '' })
  }
  const normIds = new Set(farbnormen.map((n) => n.id))

  // #873 — der MCP-Nachweis. Eine Zeile ohne Zeitpunkt faellt weg: sie waere
  // keine Auskunft darueber, WANN etwas passiert ist, und genau das ist der
  // Zweck der Liste.
  const mcpLog = (project.mcpLog ?? [])
    .map(normalisiereMcpEintrag)
    .filter((e): e is import('../types/mcpLog').McpEintrag => !!e)
    .slice(-MCP_LOG_MAX)
  if ((project.mcpLog?.length ?? 0) !== mcpLog.length) {
    onDrop?.({ kind: 'mcp-log', reason: 'invalid-value', label: '' })
  }

  // #880 — die Berichts-Vorlagen des Projekts. Eine ohne Namen oder ohne
  // Liste faellt weg: sie stuende in der Auswahl und formte nichts.
  const berichtsvorlagen = (project.berichtsvorlagen ?? [])
    .map(normalisiereBerichtsvorlage)
    .filter((v): v is import('../types/bericht').Berichtsvorlage => !!v)
  if ((project.berichtsvorlagen?.length ?? 0) !== berichtsvorlagen.length) {
    onDrop?.({ kind: 'berichtsvorlage', reason: 'invalid-value', label: '' })
  }

  // #885 — dieselbe Bauform fuer die Polaritaets-Methoden: ohne `herkunft`
  // faellt eine weg. Sie stuende sonst in der Auswahl, ohne dass jemand
  // nachlesen kann, ob sie fuer diese Anlage gilt — und beurteilte trotzdem
  // jede Faser.
  const polaritaetsnormen = (project.polaritaetsnormen ?? [])
    .map(normalisierePolaritaetsnorm)
    .filter((n): n is import('../types/fiber').Polaritaetsnorm => !!n)
  if ((project.polaritaetsnormen?.length ?? 0) !== polaritaetsnormen.length) {
    onDrop?.({ kind: 'polaritaetsnorm', reason: 'invalid-value', label: '' })
  }
  // Ein Zeiger auf eine geloeschte Methode verliert sich — sonst stuende im
  // Projekt eine Wahl, die es nicht gibt, und die Pruefung liefe gegen
  // `undefined` und schwiege.
  const polaritaetsnormId = polaritaetsnormen.some((n) => n.id === project.polaritaetsnormId)
    ? project.polaritaetsnormId
    : undefined
  const anschlussListe = (project.anschlussListe ?? [])
    .map((b) => normalisiereAnschluss(b, normIds))
    .filter((b): b is import('../types/conductor').Anschluss => !!b)
  if ((project.anschlussListe?.length ?? 0) !== anschlussListe.length) {
    onDrop?.({ kind: 'anschlussListe', reason: 'invalid-value', label: '' })
  }
  const anschlussIds = new Set(anschlussListe.map((b) => b.id))

  const hubSwitches = normaliseHubSwitches(project.hubSwitches, geraeteIds, (d) =>
    onDrop?.({ kind: 'hub-switch', reason: d.reason, label: d.label }),
  )
  const networkSegments = normaliseNetworkSegments(project.networkSegments).map((s) =>
    s.gatewayEquipmentId && !geraeteIds.has(s.gatewayEquipmentId)
      ? (({ gatewayEquipmentId: _weg, ...rest }) => rest)(s)
      : s,
  )
  // Bedarf 20 — die Adressbereichs-Ebenen. Die Normalisierung kanonisiert
  // jeden CIDR auf seine Netz-Adresse und wirft weg, was keiner ist; ein
  // Gateway ausserhalb seines eigenen Bereichs verliert dabei den Eintrag.
  const addressLayers = normaliseAddressLayers(project.addressLayers, (d) =>
    onDrop?.({ kind: 'address-range', reason: d.reason, label: d.label }),
  )
  // Initiative 9 — Ausspielziele. Dieselbe Bauform wie die Rollen darueber:
  // normalisieren, Verworfenes melden, Backup-Zeiger ins Leere entfernen.
  const deliveryDestinations = normaliseDeliveryDestinations(project.deliveryDestinations, onDrop)
  // Bedarf 85 — die Antwort des Hauses. Was keine Antwort ist, wird verworfen
  // und gemeldet: eine Zeile mit unbekanntem Ausgang saehe im Blatt aus wie
  // eine Auskunft und waere keine.
  const venueAnswers = normaliseVenueAnswers(project.metadata?.venueAnswers, (d) =>
    onDrop?.({ kind: 'venue-answer', reason: d.reason, label: d.label }),
  )
  // Bedarf 72 — die Multicast-Vergaben. Verworfen wird nur, was UNLESBAR ist;
  // eine lesbare Adresse mit einem Problem (gesperrter Bereich, L2-Alias,
  // ausserhalb des Pools) bleibt stehen und bekommt einen Befund. Sie hier
  // wegzuwerfen hiesse, den Fehler zu verstecken, statt ihn zu zeigen.
  const multicast = normaliseMulticastConfig(project.multicast, (d) =>
    onDrop?.({ kind: 'multicast-assignment', reason: d.reason, label: d.label }),
  )
  // Bedarf 89 — das Sicherheitsnetz. Eine Regel ohne Ziel kann nichts
  // schuetzen und fliegt raus; eine Regel mit einem Szenennamen, den es nicht
  // gibt, BLEIBT — dafuer gibt es einen Befund.
  const fallback = normaliseFallbackPlan(project.fallback, (d) =>
    onDrop?.({ kind: 'fallback-rule', reason: d.reason, label: d.label }),
  )
  // Bedarf 88 — die Veranstaltungsangaben. Eine Abweichung ohne Ziel-Id kann
  // nichts ueberschreiben und fliegt raus; eine Abweichung auf ein GELOESCHTES
  // Ziel bleibt — dafuer gibt es `override-orphan`, und ein spurlos
  // verschwundener abweichender Titel waere die schlechtere Auskunft.
  const eventMetadata = normaliseEventMetadata(project.eventMetadata, (d) =>
    onDrop?.({ kind: 'metadata-override', reason: d.reason, label: d.label }),
  )
  // Bedarf 87 — der Sendebericht. Ein Eintrag ohne Zeitpunkt oder ohne Art ist
  // in einem Verlaufsbericht keine Zeile; ein Eintrag auf ein GELOESCHTES Ziel
  // bleibt und bekommt `event-orphan`.
  const transmissionRecord = normaliseTransmissionRecord(project.transmissionRecord, (d) =>
    onDrop?.({ kind: 'transmission-event', reason: d.reason, label: d.label }),
  )
  // Bedarf 79 — der Kostenvergleich. Eine namenlose Position ist in einem
  // Vergleich keine Zeile; eine Position mit einem Anker ins Leere BLEIBT und
  // bekommt `anchor-orphan`.
  const costPlan = normaliseCostPlan(project.costPlan, (d) =>
    onDrop?.({ kind: 'cost-line', reason: d.reason, label: d.label }),
  )
  // Bedarfe 40/41/83 — die Crew-Seite. Eine Schicht ohne Person, Datum oder
  // Satz-Zeiger ist keine Schicht; eine Schicht, deren SATZ geloescht wurde,
  // bleibt aber stehen und wird zum Befund `rate-missing`. Sie hier
  // wegzuwerfen hiesse, eine geleistete Stunde stillschweigend aus jeder
  // Abrechnung zu nehmen.
  const crewPlan = normaliseCrewPlan(project.crewPlan, (d) =>
    onDrop?.({ kind: 'crew-entry', reason: d.reason, label: d.label }),
  )
  // Bedarf 74 — die Namensregel. Ein Segment mit unbekanntem Teil fliegt raus:
  // es erzeugte sonst still einen leeren Namensteil, und der faellt erst auf,
  // wenn das Ergebnis schon an fuenfzig Geraeten steht. Nichts zu melden gibt
  // es dabei — eine Regel ist kein Datensatz des Nutzers, sondern eine
  // Einstellung, und ein Ladebericht ueber eine verworfene Einstellung waere
  // Laerm.
  const namingScheme = normaliseNamingScheme(project.namingScheme)
  // Bedarf 100 — dasselbe fuer das Namensschema der Aufzeichnungen.
  const recordNaming = normaliseRecordNaming(project.recordNaming)
  // Bedarf 114 — der Mic-Plot. `undefined` heisst „keine Zuordnungen gefuehrt",
  // und ein leerer Plan ist dasselbe wie keiner; deshalb wird er nur dann
  // gesetzt, wenn wirklich etwas drinsteht. Sonst traege jedes Projekt ab
  // jetzt ein leeres Objekt mit sich, und der Datei-Vergleich zweier
  // unveraenderter Projekte zeigte einen Unterschied.
  const micPlotGeheilt = normaliseMicPlot(project.micPlot)
  const micPlot =
    micPlotGeheilt.performers.length || micPlotGeheilt.sessions.length || micPlotGeheilt.assignments.length
      ? micPlotGeheilt
      : undefined
  // Bedarf 10 — der gelesene Ablauf. Dieselbe Regel wie beim Mic-Plot:
  // `undefined` heisst „kein Ablauf eingelesen", und das ist etwas anderes als
  // ein eingelesener Ablauf ohne Abschnitte. `normaliseRundown` verwirft
  // ausserdem Zuordnungen auf Abschnitte, die es nicht mehr gibt — sie
  // koennten nie angezeigt werden und saehen in der Datei aus wie erteilte
  // Auftraege.
  const rundown = normaliseRundown(project.rundown)
  // ─── E-2, Schritt 1: der Intercom-Slot ───────────────────────────────────
  //
  // Bis hierher stand die Green-GO-Konfiguration im Projekt und war seine
  // Wahrheit. Seit E-2 fuehrt das Projekt den herstellerneutralen Slot; ein
  // Projekt aus der Zeit davor traegt `greengoConfig` und wird hier
  // umgestellt.
  //
  // DIE UMSTELLUNG PASSIERT BEIM LADEN UND NICHT BEIM SPEICHERN, weil sonst
  // ein Projekt, das nur geoeffnet und angesehen wurde, mit der alten Form
  // weiterlebt — und die Oberflaeche liest sie nicht mehr. Der Nutzer saehe
  // seine Sprechstellen verschwinden.
  //
  // `greengoConfig` wird dabei ENTFERNT und nicht daneben stehen gelassen.
  // Beides zu fuehren waere genau die zweite Wahrheit, gegen die dieser Umbau
  // geschrieben ist: der naechste Leser griffe auf das Feld, das er kennt,
  // und die beiden liefen auseinander.
  const alteGreengoConfig = (project as { greengoConfig?: GreenGoConfig }).greengoConfig
  const intercom =
    project.intercom ?? (alteGreengoConfig ? planFromGreengo(alteGreengoConfig) : undefined)
  const ohneAltesFeld = (({ greengoConfig: _weg, ...rest }) => rest)(
    project as CablePlannerProject & { greengoConfig?: GreenGoConfig },
  ) as CablePlannerProject

  const etagen = heileEtagen(project.floors, project.locations ?? [])
  return {
    ...ohneAltesFeld,
    ...(intercom ? { intercom } : {}),
    // #1374 — traegt das Projekt ein Gebaeude, ist die Auskunft dessen
    // Ableitung. Beim Laden neu gerechnet, damit eine von Hand bearbeitete
    // oder aeltere Datei nicht zwei Staende traegt.
    ...(project.gebaeude ? gebaeudeGeheilt(project) : {}),
    // #1406 — Raummodell: nur optional, beim Laden geheilt.
    ...(project.raumObjekte ? { raumObjekte: raumObjekteHeilen(project.raumObjekte) } : {}),
    equipment: project.equipment.map((item) => {
      item = clearDanglingIdentity(item, identityIds)
      // #1228 — die Port-Art steht nur noch an einer Stelle (lib/portArt).
      item = ordnePortArten(item)
      if (item.modes?.some((m) => ordnePortArten(m) !== m)) {
        item = { ...item, modes: item.modes.map(ordnePortArten) }
      }
      // 2026-09-27 — ein Katalog-Eintrag, der in einem anderen aufgegangen
      // ist (USW-16 -> USW-16-PoE), traegt im Projekt noch die alte Id. Sie
      // loest ueber den Alias weiter auf; hier wird sie auf die heutige
      // gehoben, damit Lager-Deckung und Stueckliste dieselbe Id vergleichen.
      if (item.deviceTypeId && DEVICE_TYPE_ALIASES[item.deviceTypeId]) {
        item = { ...item, deviceTypeId: DEVICE_TYPE_ALIASES[item.deviceTypeId] }
      }
      // 2026-09-28 — alte Projekte: Geraete ohne Katalog-Typ bekommen ihn,
      // wenn der Name eindeutig genau einen Eintrag trifft. Bei mehreren
      // Treffern bleibt das Feld leer (lib/deviceTypeMatch).
      item = mitKatalogTyp(item)

      // #822 — die Geraetekategorie von Deutsch auf die Quellsprache.
      //
      // Bis 2026-09-10 lieferte dieses Repo 12 deutsche Kategorien aus
      // (`Kameras`, `Konverter`, `Patchblende`, `Stromverteilung`,
      // `Funkstrecke`, `Sync/Referenz` …) und daneben englische (`Video`,
      // `Networking`, `IP/NDI`). In der Bibliotheks-Seitenleiste standen
      // beide untereinander. Seit E-28 ist Englisch die Quellsprache der
      // Suite, und ausgelieferte Daten sind davon nicht ausgenommen.
      //
      // WARUM DAS EINE MIGRATION BRAUCHT UND KEIN UMBENENNEN REICHT:
      // `equipment.category` steht in der PROJEKTDATEI des Nutzers. Ohne
      // diese Zeile wuerde ein bestehender Plan seine Zuordnung verlieren —
      // die Kategorie-Filter, die Stuecklisten-Gruppierung und
      // `PATCH_PANEL_CATEGORY` griffen ins Leere, und zwar lautlos.
      const neueKategorie = item.category
        ? LEGACY_CATEGORY_RENAMES[item.category]
        : undefined
      if (neueKategorie) item = { ...item, category: neueKategorie }

      // DMX — die beiden freien Felder aus `categoryProps` in das Modell
      // heben, das damit rechnen kann.
      //
      // Bis 2026-09-10 standen `dmxChannels` und `dmxAddress` als Freitext in
      // `categoryProps` (Kategorie „Licht"). Sie wanderten mit der Projekt-
      // Datei mit, aber niemand rechnete mit ihnen: keine Universe-Nummer,
      // keine Ueberschneidungspruefung, und vor allem kein MODUS — dieselbe
      // Zahl fuer einen Kopf, der je nach Betriebsart verschieden viel belegt.
      //
      // WAS HIER PASSIERT UND WAS NICHT: die Adresse wird als Startadresse in
      // Universe 1 uebernommen (mehr sagt das alte Feld nicht her, und ein
      // geratenes Universe waere schlimmer als keines). Die Kanalzahl wird ein
      // Modus mit der Herkunft `geschaetzt` — SICHTBAR als Schaetzung, statt
      // still zu einer belegten Zahl zu werden. Der Plan-Check meldet sie
      // danach als das, was sie ist.
      //
      // Die Alt-Felder bleiben stehen. Sie zu loeschen hiesse, dem Nutzer
      // etwas wegzunehmen, das er getippt hat, weil das Werkzeug es jetzt
      // besser weiss.
      const dmxAltAdresse = Number(item.categoryProps?.dmxAddress)
      const dmxAltKanaele = Number(item.categoryProps?.dmxChannels)
      if (item.dmxAdresse === undefined && Number.isFinite(dmxAltAdresse) && dmxAltAdresse >= 1) {
        item = { ...item, dmxUniverse: item.dmxUniverse ?? 1, dmxAdresse: Math.floor(dmxAltAdresse) }
      }
      if (!item.dmxProfil && Number.isFinite(dmxAltKanaele) && dmxAltKanaele >= 1) {
        item = {
          ...item,
          dmxProfil: {
            // Das Geraet fuehrt weder Hersteller noch Modell als eigenes
            // Feld — nur den Namen, den der Nutzer vergeben hat. Ihn hier in
            // zwei zu zerlegen waere geraten; er steht deshalb als Modell da,
            // und der Hersteller bleibt leer statt erfunden.
            hersteller: '',
            modell: item.name,
            modi: [
              {
                id: 'alt',
                name: 'Imported',
                kanaele: Math.floor(dmxAltKanaele),
                herkunft: 'geschaetzt',
                beleg: 'categoryProps.dmxChannels (vor 2026-09-10)',
              },
            ],
          },
          dmxModusId: item.dmxModusId ?? 'alt',
        }
      }

      // #832 — Dieselbe Migration fuer die Steckertypen der Ports. Der
      // Patchblenden-Dialog schrieb `TS Jack` / `TRS Jack` / `Mini Jack` als
      // freie Zeichenketten, waehrend die Eigenschaften-Leiste `Klinke`
      // vergab: dieselbe Buchse, zwei Werte, und weder Farb-Legende noch
      // Kabel-Abgleich noch Stueckliste brachten sie zusammen.
      //
      // `Klinke` bleibt dabei UNANGETASTET. Der Wert sagt nicht, welche
      // Groesse gemeint ist; ihn auf einen Untertyp zu heben hiesse, eine
      // Angabe zu erfinden, die niemand gemacht hat.
      const heilePorts = (ports: typeof item.inputs) => {
        let veraendert = false
        const neu = ports.map((p) => {
          const typ = heileSteckertyp(p.connectorType)
          const art = heileSteckertyp(p.type)
          // #885 — der Breakout. Eine Faser ohne brauchbare Lage faellt weg:
          // sie waere nicht adressierbar, und eine geratene Lage stuende
          // danach im Plan wie eine Angabe des Datenblatts. Zwei Fasern auf
          // derselben Lage sind KEIN Wegwurf — das ist ein Befund, und den
          // zeigt `breakoutBefunde`, statt ihn hier stillschweigend
          // aufzuraeumen.
          const rohFasern = (p as { fasern?: unknown }).fasern
          let fasern = p.fasern
          if (Array.isArray(rohFasern)) {
            const geheilt = rohFasern
              .map((f, i) => normalisiereFaser(f, i))
              .filter((f): f is import('../types/fiber').Faser => !!f)
            if (geheilt.length !== rohFasern.length) {
              onDrop?.({ kind: 'faser', reason: 'invalid-value', label: p.name })
            }
            fasern = geheilt.length > 0 ? geheilt : undefined
          } else if (rohFasern !== undefined) {
            onDrop?.({ kind: 'faser', reason: 'invalid-value', label: p.name })
            fasern = undefined
          }
          // #879 — der Ausschnitt. Was keine positive Zahl ist, faellt weg:
          // eine 0 stuende auf der Bohrschablone als Loch ohne Durchmesser,
          // und eine negative Zahl machte aus einer Ueberschneidung einen
          // Abstand.
          const rohMass = (p as { ausschnittMm?: unknown }).ausschnittMm
          let ausschnittMm = p.ausschnittMm
          if (rohMass !== undefined && !(Number(rohMass) > 0)) {
            onDrop?.({ kind: 'ausschnitt', reason: 'invalid-value', label: p.name })
            ausschnittMm = undefined
          }
          if (
            typ === p.connectorType &&
            art === p.type &&
            fasern === p.fasern &&
            ausschnittMm === p.ausschnittMm
          )
            return p
          veraendert = true
          return { ...p, connectorType: typ, type: art, fasern, ausschnittMm }
        })
        return veraendert ? neu : ports
      }
      const neueEin = heilePorts(item.inputs)
      const neueAus = heilePorts(item.outputs)
      if (neueEin !== item.inputs || neueAus !== item.outputs) {
        item = { ...item, inputs: neueEin, outputs: neueAus }
      }

      // #879 — die Frontplatte. Eine Art, die dieser Stand nicht kennt,
      // faellt WEG statt stehenzubleiben: die Oberflaeche zeigte sonst ein
      // leeres Auswahlfeld, und die Liste im Plan gruppierte nach einem Wort,
      // das niemand kennt. Die MASSE bleiben (`widthMm`/`heightMm`) — sie
      // gehoeren dem Geraet und nicht der Platte.
      if (item.frontplatte !== undefined) {
        const geheilt = normalisiereFrontplatte(item.frontplatte)
        if (!geheilt) {
          onDrop?.({ kind: 'frontplatte', reason: 'invalid-value', label: item.name })
          item = (({ frontplatte: _weg, ...rest }) => rest)(item) as EquipmentItem
        } else if (geheilt !== item.frontplatte) {
          item = { ...item, frontplatte: geheilt }
        }
      }

      // Schaltbild (Strom, 2026-09-08). Eine Bauart, die dieser Stand nicht
      // kennt, faellt WEG statt stehenzubleiben: der Rechner haette fuer sie
      // keine innere Verbindung, und `INNERE_VERBINDUNG[kind]` waere
      // `undefined` -- die Leuchte dahinter „brennt nicht", was aussieht wie
      // eine Antwort. Ohne Feld ist das Geraet fuer das Schaltbild schlicht
      // nicht vorhanden, und der Streifen sagt das.
      if (item.circuitKind !== undefined && !istCircuitKind(item.circuitKind)) {
        onDrop?.({ kind: 'equipment-circuit', reason: 'invalid-value', label: item.name })
        item = (({ circuitKind: _weg, ...rest }) => rest)(item) as EquipmentItem
      }

      // S-2 — das erklaerte Steuer-Protokoll. Ein Wert, den dieser Stand nicht
      // kennt, faellt WEG statt stehenzubleiben: die Oberflaeche schluege
      // sonst in `PROTOCOL_INFO[wert]` ins Leere, und schlimmer — ein
      // spaeterer Stand koennte denselben Namen anders belegen und einen
      // Befehl an ein Geraet schicken, das ihn nie erklaert bekam.
      if (item.controlProtocol !== undefined && !istControlProtocol(item.controlProtocol)) {
        onDrop?.({ kind: 'crosspoint', reason: 'invalid-value', label: item.name })
        item = (({ controlProtocol: _weg, ...rest }) => rest)(item) as EquipmentItem
      }
      // S-5 — das erklaerte Ziel. Wie beim Protokoll: ein Wert, den dieser
      // Stand nicht kennt, faellt WEG. Er faellt dabei bewusst auf `'device'`
      // zurueck und nicht auf `'simulator'` — die Vorgabe muss die
      // vorsichtige sein: ein Beleg, der faelschlich „Anlage" sagt, laesst
      // jemanden nachsehen; einer, der faelschlich „Pruefstand" sagt, laesst
      // ihn es lassen.
      if (item.labelFollow !== undefined) {
        const lf = normaliseLabelFollow(item.labelFollow)
        item = lf ? { ...item, labelFollow: lf } : ((({ labelFollow: _weg, ...rest }) => rest)(item) as EquipmentItem)
      }
      if (item.controlTarget !== undefined && !istControlTarget(item.controlTarget)) {
        onDrop?.({ kind: 'crosspoint', reason: 'invalid-value', label: item.name })
        item = (({ controlTarget: _weg, ...rest }) => rest)(item) as EquipmentItem
      }
      // B-46 — der Adapter. Ein unvollstaendiger Datensatz faellt hier in die
      // GEFAEHRLICHE Richtung, wenn man ihn stehen laesst: fehlt `richtung`,
      // ist `spec.richtung === 'unbekannt'` schlicht `false`, und die
      // Beurteilung faellt bis ans Ende durch — auf „traegt". Ein fehlendes
      // Feld ergaebe damit einen gruenen Haken auf einer Strecke, ueber die
      // niemand etwas weiss. `normalisiereAdapter` setzt deshalb auf
      // `unbekannt` herunter und wirft nur weg, was nicht einmal sagen kann,
      // WAS der Adapter ist (eine fehlende Steckerseite).
      if (item.adapter !== undefined) {
        const geheilt = normalisiereAdapter(item.adapter)
        if (!geheilt) {
          onDrop?.({ kind: 'equipment-adapter', reason: 'invalid-value', label: item.name })
          item = (({ adapter: _weg, ...rest }) => rest)(item) as EquipmentItem
        } else {
          item = { ...item, adapter: geheilt }
        }
      }
      // B-47 — das Senkenprofil. Ein Profil ohne `herkunft` faellt WEG statt
      // mit leerem Feld stehenzubleiben: es stuende sonst am Geraet wie eine
      // gepruefte Angabe, und niemand koennte nachlesen, woher sie kommt.
      // „Aus dem Handbuch, Seite 41" und „hat der Kollege mal gesagt" sind
      // zwei verschiedene Auskuenfte, und die Anzeige zeigt beide gleich.
      if (item.senkenprofil !== undefined) {
        const geheilt = normalisiereSenkenprofil(item.senkenprofil)
        if (!geheilt) {
          onDrop?.({ kind: 'senkenprofil', reason: 'invalid-value', label: item.name })
          item = (({ senkenprofil: _weg, ...rest }) => rest)(item) as EquipmentItem
        } else {
          item = { ...item, senkenprofil: geheilt }
        }
      }
      // B-46 — die erklaerten Merkmale. Leer und fehlend bedeuten dasselbe
      // („nicht erklaert"); zwei Schreibweisen dafuer liessen jeden Vergleich
      // zweimal danach fragen.
      if (item.kann !== undefined) {
        const geheilt = normalisiereKann(item.kann)
        item = geheilt ? { ...item, kann: geheilt } : ((({ kann: _weg, ...rest }) => rest)(item) as EquipmentItem)
      }
      // S-3 — die erklaerte Befehlszeile. Eine Vorlage, die die Pruefung
      // nicht besteht (kein {out}, kein {in}, unbekannter Platzhalter),
      // faellt WEG statt stehenzubleiben: sie stuende sonst in der
      // Oberflaeche wie eine gueltige Angabe, und der Fehler faellt erst
      // beim Senden auf — vor dem Geraet, unter Zeitdruck.
      if (item.controlText !== undefined) {
        try {
          pruefeVorlage(item.controlText)
        } catch {
          onDrop?.({ kind: 'crosspoint', reason: 'invalid-value', label: item.name })
          item = (({ controlText: _weg, ...rest }) => rest)(item) as EquipmentItem
        }
      }
      // S-4 — die Companion-Anbindung. Eine Konfiguration, die die Pruefung
      // nicht besteht (leerer Variablenname, beide Variablen gleich, krumme
      // Schaltflaechen-Angabe), faellt WEG statt stehenzubleiben: sie stuende
      // sonst wie eine gueltige Angabe da, und der Fehler faellt erst beim
      // Senden auf — vor dem Geraet, unter Zeitdruck.
      if (item.controlCompanion !== undefined) {
        try {
          pruefeCompanion(item.controlCompanion)
        } catch {
          onDrop?.({ kind: 'crosspoint', reason: 'invalid-value', label: item.name })
          item = (({ controlCompanion: _weg, ...rest }) => rest)(item) as EquipmentItem
        }
      }
      // Dito je Anschluss: eine unbekannte Rolle oder eine krumme Nummer
      // ergaebe einen Befehl an einen Bus, den es nicht gibt.
      {
        const heileControl = (p: Port): Port => {
          const c = p.control
          if (c === undefined) return p
          if (istControlRole(c.role) && Number.isInteger(c.address) && c.address >= 0) return p
          onDrop?.({ kind: 'crosspoint', reason: 'invalid-value', label: `${item.name} · ${p.name}` })
          return (({ control: _weg, ...rest }) => rest)(p)
        }
        const inputs = item.inputs.map(heileControl)
        const outputs = item.outputs.map(heileControl)
        if (inputs.some((p, i) => p !== item.inputs[i]) || outputs.some((p, i) => p !== item.outputs[i])) {
          item = { ...item, inputs, outputs }
        }
      }

      // S-1 (2026-09-08) — die herstellerneutrale Kreuzpunkt-Tabelle. Regel in
      // `normalisePlannedCrosspoints` (lib/deviceCrosspoints.ts), dort am
      // VERHALTEN geprueft. Angefasst wird das Feld nur, wenn es da ist:
      // eine leere Tabelle auf jedem Geraet waere Ballast in jedem Projektfile.
      //
      // Warum eine Zeile ins Leere faellt und nicht stehenbleibt: sie ist ein
      // WEITERWEG. Im Signalweg endete er stumm an einem geloeschten
      // Anschluss, und im Schaltbefehl (B-42 Inkrement 3) wuerde daraus eine
      // geratene Nummer, die an eine laufende Anlage ginge.
      if (item.plannedCrosspoints !== undefined) {
        const outIds = new Set(item.outputs.map((p) => p.id))
        const inIds = new Set(item.inputs.map((p) => p.id))
        const geheilt = normalisePlannedCrosspoints(item.plannedCrosspoints, outIds, inIds, (d) =>
          onDrop?.({ kind: 'crosspoint', reason: d.reason, label: `${item.name} · ${d.label}` }),
        )
        item = geheilt
          ? { ...item, plannedCrosspoints: geheilt }
          : ((({ plannedCrosspoints: _weg, ...rest }) => rest)(item) as EquipmentItem)
      }

      // ADR-001 / Inkrement 0 — Videohub-Routing-Migration: der Kreuzpunkt-
      // Zustand lag frueher nur im Komponenten-State des Export-Dialogs.
      // Vorhandene Bloecke werden normalisiert (String-Keys aus JSON,
      // Fliesskomma, negative Werte fliegen raus), fehlende bleiben
      // undefined — nur Videohub-Geraete bekommen das Feld ueberhaupt, und
      // erst wenn der Nutzer routet. Ein leerer Block auf jedem Geraet waere
      // Ballast in jedem Projektfile.
      // Bedarf 19 — Netzwerk-Schnittstellen normalisieren. Sie werden nur
      // angefasst, wenn das Geraet welche fuehrt: ein leeres Feld auf jedem
      // Geraet waere Ballast in jedem Projektfile, und die Alt-Felder bleiben
      // ohnehin Schnittstelle 0.
      if (item.networkInterfaces !== undefined) {
        const seen = new Set<string>()
        const nics: NetworkInterface[] = []
        ;(Array.isArray(item.networkInterfaces) ? item.networkInterfaces : []).forEach((raw, idx) => {
          const nic = normaliseNetworkInterface(raw, `${item.id}#nic${idx + 1}`, isNetworkInterfaceRole)
          if (!nic || seen.has(nic.id)) return
          seen.add(nic.id)
          nics.push(nic)
        })
        item = nics.length > 0 ? { ...item, networkInterfaces: nics } : { ...item, networkInterfaces: undefined }
      }

      if (item.videohubRouting !== undefined) {
        item = { ...item, videohubRouting: normaliseVideohubRouting(item.videohubRouting) }
      }

      // #1240 — Zustand im Inneren eines Mischers/einer Kreuzschiene. Nur
      // angefasst, wenn er da ist; Kreuzpunkte auf Bausteine, die das Geraet
      // nicht (mehr) hat, fallen weg (`normaliseSwitching`).
      if (item.switching !== undefined) {
        const sw = normaliseSwitching(item, item.switching)
        item = sw
          ? { ...item, switching: sw }
          : ((({ switching: _weg, ...rest }) => rest)(item) as EquipmentItem)
      }

      // #946 — Streams am Geraet. Nur angefasst, wenn das Geraet welche
      // fuehrt. Die Normalisierung entfernt dabei auch Zugangsdaten, die eine
      // aeltere oder fremde Datei in der Adresse mitbringt.
      if (item.streams !== undefined) {
        item = { ...item, streams: normaliseStreams(item.streams) }
      }

      // #422 — Legacy-Dimensions-Migration: dimensionHmm/Wmm/Dmm waren das
      // erste Schema (v7.9.131 / #216), wurden aber spaeter durch
      // heightMm/widthMm/depthMm ersetzt. Beide Felder gleichzeitig zu
      // editieren ist verwirrend (zwei "Dimensionen"-Sektionen). Beim Load
      // kopieren wir die Legacy-Werte in die modernen Felder (wenn dort
      // noch nichts steht) und entsorgen die Legacy-Felder.
      const legacy = item as {
        dimensionHmm?: number
        dimensionWmm?: number
        dimensionDmm?: number
      }
      let migrated: Record<string, unknown> | null = null
      if (
        legacy.dimensionHmm !== undefined ||
        legacy.dimensionWmm !== undefined ||
        legacy.dimensionDmm !== undefined
      ) {
        migrated = { ...item }
        if (item.heightMm === undefined && typeof legacy.dimensionHmm === 'number') {
          migrated.heightMm = legacy.dimensionHmm
        }
        if (item.widthMm === undefined && typeof legacy.dimensionWmm === 'number') {
          migrated.widthMm = legacy.dimensionWmm
        }
        if (item.depthMm === undefined && typeof legacy.dimensionDmm === 'number') {
          migrated.depthMm = legacy.dimensionDmm
        }
        delete migrated.dimensionHmm
        delete migrated.dimensionWmm
        delete migrated.dimensionDmm
      }
      const base = (migrated ?? item) as EquipmentItem
      // 2026-10-27 — die vom Nutzer gezogene Geraete-Groesse. Sie kommt aus
      // einer Datei und wird deshalb nicht geglaubt: eine Zahl ausserhalb der
      // Grenzen (oder ein Text, den ein fremder Export hineinschrieb) ergaebe
      // eine Kachel, die man auf dem Bildschirm nicht mehr findet oder deren
      // Beschriftungen ineinanderlaufen. `skalaGrenzen` bringt sie in die
      // Grenzen und auf die Stufung; FEHLT sie, bleibt sie fehlend — die
      // Vorgabe 1 gehoert nicht in die Datei, sie ist das Verhalten ohne Feld.
      const skala =
        base.sizeScale === undefined ? undefined : skalaGrenzen(base.sizeScale)
      // #1423 — der gezogene Kasten, ebenso aus einer Datei: nur eine
      // positive, endliche Zahl ist einer; alles andere faellt weg, und das
      // Geraet folgt wieder seinem Inhalt.
      const kasten = (n: unknown): number | undefined =>
        typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined
      const { boxWidth: _bw, boxHeight: _bh, ...ohneKasten } = base
      const boxWidth = kasten(_bw)
      const boxHeight = kasten(_bh)
      return {
        ...ohneKasten,
        ...(skala === undefined ? {} : { sizeScale: skala }),
        ...(boxWidth === undefined ? {} : { boxWidth }),
        ...(boxHeight === undefined ? {} : { boxHeight }),
        x: r(base.x),
        y: r(base.y),
        width:
          typeof base.width === 'number'
            ? snap > 0
              ? Math.ceil(base.width / snap) * snap
              : Math.round(base.width)
            : base.width,
        height:
          typeof base.height === 'number'
            ? snap > 0
              ? Math.ceil(base.height / snap) * snap
              : Math.round(base.height)
            : base.height,
      }
    }),
    cables: project.cables.map((c) => {
      let patched = c
      if (c.waypoints && c.waypoints.length > 0) {
        patched = { ...patched, waypoints: c.waypoints.map((w) => ({ x: r(w.x), y: r(w.y) })) }
      }
      // v7.9.93 / #123 — Layer-Auto-Heal: Kabel aus Projekten vor v7.9.85
      // haben kein layer-Feld → werden als 'other' behandelt → die
      // Layer-Toggle-Chips können sie sonst nicht filtern. Beim Load alle
      // Kabel ohne layer durch die detectLayerForConnector-Heuristik
      // jagen damit die Ebenen-Funktion nachträglich greift. User kann
      // manuell überschreiben (CableProperties → Ebene-Dropdown).
      // v7.9.95: detectLayerForConnector liefert jetzt immer einen Layer
      // (Fallback 'other'), daher der if(auto)-Check entfällt.
      if (!patched.layer) {
        patched = { ...patched, layer: detectLayerForConnector(patched.type) }
      }
      // B-45 — die Adern. Eine Ader ohne gueltige Rolle faellt weg: sie
      // stuende sonst in der Ziehliste als Zeile ohne Leiter, und eine
      // Zeile ohne Leiter ist auf einer Ziehliste schlimmer als keine.
      if (patched.adern !== undefined) {
        const geheilt = normalisiereAdern(patched.adern)
        if (!geheilt) {
          onDrop?.({ kind: 'ader', reason: 'invalid-value', label: patched.name || patched.id })
          patched = (({ adern: _weg, ...rest }) => rest)(patched) as typeof patched
        } else {
          patched = { ...patched, adern: geheilt }
        }
      }
      // #885 — die belegte Faser je Ende. Was keine ganze Zahl ab 1 ist,
      // faellt weg: eine `0` oder eine `2.5` stuende in der Patchliste als
      // Faser-Nummer, und danach sucht jemand am Breakout nach ihr.
      for (const feld of ['faserVon', 'faserNach'] as const) {
        const wert = patched[feld]
        if (wert === undefined) continue
        if (!Number.isInteger(wert) || wert < 1) {
          onDrop?.({ kind: 'faser', reason: 'invalid-value', label: patched.name || patched.id })
          patched = { ...patched, [feld]: undefined }
        }
      }
      // #1181 — Steckerwahl je Ende. Nur die FORM wird geheilt: ein Eintrag
      // ohne `steckerId` sagt nichts und faellt weg. Eine unbekannte ID bleibt
      // stehen — sie kann aus einer neueren Katalogversion stammen, und die
      // Stueckliste uebergeht sie ohnehin.
      for (const feld of ['steckerVon', 'steckerNach'] as const) {
        const wahl = patched[feld] as unknown
        if (wahl === undefined) continue
        const ok =
          typeof wahl === 'object' && wahl !== null &&
          typeof (wahl as { steckerId?: unknown }).steckerId === 'string' &&
          (wahl as { steckerId: string }).steckerId !== ''
        if (!ok) patched = { ...patched, [feld]: undefined }
      }
      // #1179 — Belegung: Zeilen ohne Pin fallen weg, ein Eintrag ohne
      // brauchbare Zeile faellt ganz. Texte werden auf Zeichenketten geheilt.
      if (patched.belegung !== undefined) {
        const b = patched.belegung as unknown as { vorlageId?: unknown; zeilen?: unknown }
        const zeilen = (Array.isArray(b?.zeilen) ? b.zeilen : [])
          .filter((z): z is Record<string, unknown> => !!z && typeof z === 'object' && typeof (z as { pin?: unknown }).pin === 'string' && (z as { pin: string }).pin !== '')
          .map((z) => ({
            pin: z.pin as string,
            ...(typeof z.pinB === 'string' && z.pinB ? { pinB: z.pinB } : {}),
            ...(typeof z.ader === 'string' && z.ader ? { ader: z.ader } : {}),
            ...(typeof z.signal === 'string' && z.signal ? { signal: z.signal } : {}),
          }))
        patched = {
          ...patched,
          belegung: zeilen.length > 0 ? { ...(typeof b.vorlageId === 'string' ? { vorlageId: b.vorlageId } : {}), zeilen } : undefined,
        }
      }
      // #1180 — Ausstattung: unbekannte Art faellt, Meterangaben nur als
      // nicht-negative Zahl (Laenge > 0), Material nur als Text.
      if (patched.ausstattung !== undefined) {
        const arten = ['braid', 'conduit', 'tape', 'shrink']
        const liste = (Array.isArray(patched.ausstattung) ? patched.ausstattung : [])
          .filter((a) => !!a && typeof a === 'object' && arten.includes((a as { art?: unknown }).art as string))
          .map((a) => ({
            art: a.art,
            ...(typeof a.vonM === 'number' && Number.isFinite(a.vonM) && a.vonM >= 0 ? { vonM: a.vonM } : {}),
            ...(typeof a.laengeM === 'number' && Number.isFinite(a.laengeM) && a.laengeM > 0 ? { laengeM: a.laengeM } : {}),
            ...(typeof a.material === 'string' && a.material.trim() ? { material: a.material } : {}),
          }))
        patched = { ...patched, ausstattung: liste.length > 0 ? liste : undefined }
      }
      if (patched.aderAwg !== undefined && !(Number.isInteger(patched.aderAwg) && patched.aderAwg > 0 && patched.aderAwg <= 40)) {
        patched = { ...patched, aderAwg: undefined }
      }
      // #1178 — ein Aussendurchmesser, der keine positive Zahl ist, faellt weg:
      // er ginge sonst als Kreis mit Radius 0 oder NaN in den Buendelquerschnitt.
      if (patched.outerDiameterMm !== undefined && !(Number.isFinite(patched.outerDiameterMm) && patched.outerDiameterMm > 0)) {
        patched = { ...patched, outerDiameterMm: undefined }
      }
      // Ein Anschluss-Zeiger ins Leere faellt WEG. Er saehe in der Anzeige aus
      // wie eine Zugehoerigkeit — und die Pruefung, die das fehlende
      // Gegenstueck finden soll, faende ein Anschluss, das es nicht gibt.
      if (patched.anschlussId !== undefined && !anschlussIds.has(patched.anschlussId)) {
        onDrop?.({ kind: 'anschlussListe', reason: 'dangling-ref', label: patched.name || patched.id })
        patched = (({ anschlussId: _weg, ...rest }) => rest)(patched) as typeof patched
      }
      // Bedarf 13 — die HERKUNFT einer geschaetzten Laenge sind Canvas-
      // Koordinaten und muss deshalb dieselbe Rasterung mitmachen wie die
      // Geraete darueber. Ohne diese Zeilen meldete ein Projekt, das nur
      // GELADEN wurde, seine Schaetzungen als ueberholt: das Raster hat die
      // Geraete verschoben, die gespeicherte Herkunft nicht.
      if (patched.lengthDerivedFrom) {
        const o = patched.lengthDerivedFrom
        patched = {
          ...patched,
          lengthDerivedFrom: {
            ...o,
            fromX: r(o.fromX),
            fromY: r(o.fromY),
            toX: r(o.toX),
            toY: r(o.toY),
            ...(o.weg ? { weg: o.weg.map((w) => ({ x: r(w.x), y: r(w.y) })) } : {}),
          },
        }
      }
      // v7.9.112 / Issue #234 — Legacy labelHidden=true wird ersetzt
      // durch labelPosition='none'. labelHidden bleibt aus Backward-
      // Compat im Schema, wird aber nicht mehr aktiv genutzt.
      if (patched.labelHidden === true && patched.labelPosition !== 'none') {
        patched = { ...patched, labelPosition: 'none', labelHidden: undefined }
      }
      return patched
    }),
    // v7.9.93 / #194 — moveContents-Default-Heal für alte Locations:
    // undefined → true (siehe addLocation Default seit v7.9.81).
    // v7.9.100 — Auch Location-Rahmen aufs Snap-Grid (width/height per
    // ceil damit der Rahmen nicht plötzlich kleiner wird und einen
    // Inhalt abschneidet).
    locations: (project.locations ?? []).map((loc) => ({
      ...loc,
      x: r(loc.x),
      y: r(loc.y),
      width: snap > 0 ? Math.ceil(loc.width / snap) * snap : Math.round(loc.width),
      height: snap > 0 ? Math.ceil(loc.height / snap) * snap : Math.round(loc.height),
      moveContents: loc.moveContents !== false,
      // #911 — die Schreibweise der Liste gilt: „1.og" am Rahmen und „1.OG"
      // in der Liste sind dieselbe Etage, die Auswahl zeigt nur eine davon.
      ...(loc.floor !== undefined ? { floor: etageVon(loc, etagen)?.name } : {}),
      // #1359 — nur bekannte Seiten, jede einmal; leer heisst „keine Fenster".
      ...(loc.fenster !== undefined
        ? (() => {
            const f = Array.isArray(loc.fenster) ? FENSTER_SEITEN.filter((s) => loc.fenster!.includes(s)) : []
            return { fenster: f.length ? f : undefined }
          })()
        : {}),
    })),
    // #1359 — Norden im Plan: eine endliche Zahl, auf 0..360 gebracht; 0 = oben.
    nordDeg:
      typeof project.nordDeg === 'number' && Number.isFinite(project.nordDeg) && ((project.nordDeg % 360) + 360) % 360 !== 0
        ? ((project.nordDeg % 360) + 360) % 360
        : undefined,
    // #1357 — ein Modell-Verweis ohne Pfad ist keiner; Groesse ist Anzeige.
    ifcModell:
      project.ifcModell && typeof project.ifcModell.pfad === 'string' && project.ifcModell.pfad.trim()
        ? {
            datei: typeof project.ifcModell.datei === 'string' && project.ifcModell.datei ? project.ifcModell.datei : project.ifcModell.pfad.split('/').pop()!,
            pfad: project.ifcModell.pfad,
            bytes: Number.isFinite(project.ifcModell.bytes) ? project.ifcModell.bytes : 0,
          }
        : undefined,
    // #911 — die Etagen. Freitext-Etagen alter Rahmen werden zur Liste, ohne
    // dass ein Rahmen seine Angabe verliert (lib/etagen.ts).
    floors: etagen,
    // #412 — Revisionen sind optional; alte Projekte heilen zu [].
    revisions: project.revisions ?? [],
    // #1382 — ein Umbau-Zeiger ohne seine beiden Revisionen ist kein Umbau
    // mehr (z. B. von Hand bearbeitete Datei): weg damit statt einer Leiste,
    // die einen Stand anbietet, den es nicht gibt.
    ...(project.umbau && !umbauStaende(project) ? { umbau: undefined } : {}),
    // Festinstallation — Änderungsprotokoll ist optional; alte Projekte
    // heilen zu [].
    changelog: project.changelog ?? [],
    // ADR-001 — Rollen sind optional; alte Projekte heilen zu [].
    sourceIdentities,
    // Bedarf 105 — dito. Leere Liste und nicht `undefined`: „keine Position
    // hinterlegt" und „Liste leer" sind hier dasselbe, und ein `undefined`
    // zwaenge jeden Leser zu einer zweiten Fallunterscheidung.
    tallyPositions,
    patternChecks,
    hubSwitches,
    // Die Bruecke des Raums: nur mit Host, sonst weg. Port ohne Zahl → 9700.
    cameraBridge:
      project.cameraBridge && typeof project.cameraBridge.host === 'string' && project.cameraBridge.host.trim()
        ? {
            host: project.cameraBridge.host.trim(),
            port: Number.isInteger(project.cameraBridge.port) && project.cameraBridge.port > 0 ? project.cameraBridge.port : 9700,
          }
        : undefined,
    // #875 — dito: leere Liste, nicht `undefined`.
    cableStock,
    pathwayDuctMm,
    kabelwege: kabelwege.length > 0 ? kabelwege : undefined,
    // #881 — dito.
    ledPanelTypes,
    ledWalls,
    // #884 — dito.
    fotos,
    // #1356 — dito.
    notizen,
    // B-45 — dito: leere Liste, nicht `undefined`.
    farbnormen,
    berichtsvorlagen,
    mcpLog,
    polaritaetsnormen,
    polaritaetsnormId,
    // E-23 — dito.
    oscLauscher,
    anschlussListe,
    // Bedarf 116 — dito.
    networkSegments,
    // Bedarf 20 — dito.
    addressLayers,
    deliveryDestinations,
    // Bedarf 72 — `undefined` heisst „kein Adressplan", nicht „leerer".
    multicast,
    // Bedarf 89 — dito: `undefined` heisst „kein Sicherheitsnetz erklaert".
    fallback,
    // Bedarf 88 — dito: `undefined` heisst „keine Angaben zur Veranstaltung".
    eventMetadata,
    // Bedarf 87 — dito: `undefined` heisst „kein Sendebericht gefuehrt".
    transmissionRecord,
    // Bedarf 79 — dito: `undefined` heisst „kein Kostenvergleich gefuehrt".
    costPlan,
    crewPlan,
    // Bedarf 74 — dito: `undefined` heisst „keine Namensregel hinterlegt".
    namingScheme,
    recordNaming,
    // Bedarf 114 — dito: `undefined` heisst „keine Zuordnungen gefuehrt".
    micPlot,
    // Bedarf 10 — dito: `undefined` heisst „kein Ablauf eingelesen".
    rundown,
    // Anhänge — nur Einträge mit Hash und relativem Pfad im Projektordner;
    // leer heisst `undefined`, wie beim Mic-Plot.
    anhaenge: normaliseAnhaenge(project.anhaenge),
    // ADR-003 — Rentman-Zaehler: gesendet ist nicht bestaetigt.
    metadata: {
      ...healRentmanCableMap(project.metadata),
      ...(venueAnswers ? { venueAnswers } : {}),
      // Bedarf 127 — die Show-Kennung. Sie wird HIER vergeben und nirgends
      // sonst: das ist die Schema-Migrationsschicht, und ein zweiter Ort, an
      // dem eine Kennung entsteht, ergaebe zwei Kennungen fuer eine Show.
      //
      // Vergeben wird nur, was fehlt. Eine vorhandene Kennung anzufassen
      // hiesse, aus einer Show beim blossen Oeffnen eine andere zu machen —
      // und genau daran haengt die LAN-Freigabe.
      projectId: project.metadata.projectId?.trim() || newProjectId(),
    },
  }
}

/**
 * ADR-003 / Inkrement 1 — `lastSyncedQty` hiess nach dem, was es nicht ist.
 *
 * Der Wert kommt aus dem, was der Export-Dialog gesendet hat; von Rentman
 * zurueckgelesen wird er nie. Der Name behauptete eine Bestaetigung, die es
 * nicht gibt — deshalb `lastSentQty`. Alte Projektfiles tragen den alten
 * Schluessel; hier wird er uebernommen und entsorgt. Steht schon ein neuer
 * Wert da, gewinnt der (ein Projekt, das beide traegt, wurde bereits mit der
 * neuen Version geschrieben).
 */
const healRentmanCableMap = (
  metadata: CablePlannerProject['metadata'],
): CablePlannerProject['metadata'] => {
  const map = metadata.rentmanCableMap
  if (!map) return metadata
  let changed = false
  const healed: NonNullable<CablePlannerProject['metadata']['rentmanCableMap']> = {}
  for (const [key, entry] of Object.entries(map)) {
    if (!entry || typeof entry !== 'object') {
      changed = true
      continue
    }
    const legacy = entry as { lastSentQty?: number; lastSyncedQty?: number }
    const sent = typeof legacy.lastSentQty === 'number' ? legacy.lastSentQty : legacy.lastSyncedQty
    if ('lastSyncedQty' in legacy) changed = true
    // ADR-005 — Uebernehmen statt neu bauen. Diese Funktion listete frueher
    // die beiden Schluessel auf, die sie kennt, und verwarf damit jeden
    // dritten. Das war so lange folgenlos, wie es keinen dritten gab; mit
    // `mergedEquipmentIds` gibt es einen, und ein alter Schluessel im File
    // haette ihn beim naechsten Laden mitgenommen. Ein Migrationsschritt, der
    // nur die Felder ueberleben laesst, die er beim Schreiben kannte, ist
    // genau die Falle, gegen die dieser ADR geschrieben ist.
    // Beide Mengen-Schluessel fallen hier raus und werden unten kontrolliert
    // wieder gesetzt; alles andere bleibt unangetastet.
    const { lastSyncedQty, lastSentQty, ...rest } = legacy as Record<string, unknown>
    void lastSyncedQty
    void lastSentQty
    healed[key] = {
      ...(rest as (typeof healed)[string]),
      rentmanEquipmentId: entry.rentmanEquipmentId,
      ...(typeof sent === 'number' && Number.isFinite(sent) ? { lastSentQty: sent } : {}),
    }
  }
  return changed ? { ...metadata, rentmanCableMap: healed } : metadata
}

/**
 * v7.9.70 / #171 — Heal Rentman-Library beim Project-Load.
 *
 * Problem: Alte Projekte haben Canvas-Equipment mit `rentmanId` gesetzt,
 * aber die zugehörigen Library-Templates fehlen — entweder weil sie auf
 * einer anderen Maschine angelegt wurden, weil der User die Library
 * gelöscht hat, oder weil das Projekt aus einer Version stammt, in der
 * der Library-Sync noch nicht aktiv war. Folge: "R"-Badge zeigt auf
 * Canvas, aber die Sidebar-Liste "Importierte Rentman-Geräte" ist leer.
 *
 * Fix:
 *  1. Für jedes Equipment mit rentmanId scannen wir die customLibrary.
 *  2. Match per rentmanId zuerst (idempotent, garantiert kein Doppelter).
 *     - Wenn Template gefunden aber rentmanSource fehlt: ergänzen.
 *  3. Sonst Match per Name (Equipment-Name = Template-Name).
 *     - Wenn gefunden: rentmanId + rentmanSource ergänzen.
 *  4. Sonst: aus dem Equipment-Snapshot ein neues Template synthetisieren
 *     (Ports, Dimensions, Front/Rear-Panel-URL, Kategorie etc.).
 *
 * rentmanSource kommt aus project.metadata.rentmanProjectId (best-guess),
 * rentmanProjectName aus project.metadata.rentmanProjectName.
 *
 * Bestehende Library-Einträge ohne Rentman-Bezug bleiben unangetastet.
 */
const healRentmanLibraryFromProject = (
  project: CablePlannerProject,
  customLibrary: EquipmentTemplate[],
): EquipmentTemplate[] => {
  const projectRentmanId = project.metadata.rentmanProjectId
  const projectRentmanName = project.metadata.rentmanProjectName
  const rentmanEquipment = project.equipment.filter(
    (e) => e.rentmanId && !e.rentmanRemoved,
  )
  if (rentmanEquipment.length === 0) return customLibrary

  // Indexes für schnelles Lookup.
  const libraryByRentmanId = new Map<string, EquipmentTemplate>()
  const libraryByName = new Map<string, EquipmentTemplate>()
  for (const t of customLibrary) {
    if (t.rentmanId) libraryByRentmanId.set(t.rentmanId, t)
    libraryByName.set(t.name, t)
  }

  const updates = new Map<string, EquipmentTemplate>() // key = template name
  for (const eq of rentmanEquipment) {
    const rid = eq.rentmanId!
    const existing = libraryByRentmanId.get(rid) ?? libraryByName.get(eq.name)
    if (existing) {
      const needsHeal =
        !existing.rentmanId ||
        (projectRentmanId && existing.rentmanSource !== projectRentmanId) ||
        (projectRentmanName && existing.rentmanProjectName !== projectRentmanName)
      if (needsHeal) {
        updates.set(existing.name, {
          ...existing,
          rentmanId: existing.rentmanId || rid,
          rentmanSource: existing.rentmanSource || projectRentmanId,
          rentmanProjectName: existing.rentmanProjectName || projectRentmanName,
        })
      }
    } else {
      // Vollständig synthetisieren aus dem Equipment-Snapshot.
      const synthesized: EquipmentTemplate = {
        name: eq.name,
        category: eq.category || 'Other',
        inputs: eq.inputs,
        outputs: eq.outputs,
        width: eq.width,
        height: eq.height,
        isRackDevice: eq.isRackDevice,
        rackUnits: eq.rackUnits,
        frontPanelImageUrl: eq.frontPanelImageUrl,
        rearPanelImageUrl: eq.rearPanelImageUrl,
        frontPanelCrop: eq.frontPanelCrop,
        rearPanelCrop: eq.rearPanelCrop,
        netboxPath: eq.netboxPath,
        notes: eq.notes,
        // ADR-005 — Bis hierhin nannte dieser Zweig 15 Felder. Der
        // Rentman-Template-Cache baut dasselbe aus 37, und diese 15 sind eine
        // echte Teilmenge davon: der Synthese-Zweig weiss nichts, was der
        // Cache nicht auch weiss. Er ist also nicht anders gemeint, sondern
        // aermer — und wer danach eine zweite Kopie aus der Library zieht,
        // bekommt ein Geraet ohne Leistungsaufnahme, ohne Tiefe und ohne
        // Katalog-Identitaet.
        //
        // Ergaenzt werden hier die Modell-Eigenschaften: was ein Geraet WIEGT,
        // WIE TIEF es ist und WAS es kann, haengt am Typ, nicht am Exemplar.
        deviceTypeId: eq.deviceTypeId,
        powerWatts: eq.powerWatts,
        weightKg: eq.weightKg,
        depthMm: eq.depthMm,
        resolution: eq.resolution,
        displaySizeInch: eq.displaySizeInch,
        sdiCaps: eq.sdiCaps,
        atemMvConfig: eq.atemMvConfig,
        // Bewusst NICHT uebernommen: ipAddress, macAddress, username,
        // password, gateway, vlans und die uebrige Netz-Identitaet. Die beiden
        // anderen Rekonstruktionen tragen sie, aber eine Library-Vorlage mit
        // fest eingebauter IP erzeugt beim zweiten Herausziehen einen
        // Adresskonflikt. Ob das dort richtig ist, ist eine eigene Frage —
        // sie hier nebenbei mitzuentscheiden waere falsch.
        rentmanId: rid,
        rentmanSource: projectRentmanId,
        rentmanProjectName: projectRentmanName,
      }
      updates.set(synthesized.name, synthesized)
    }
  }

  if (updates.size === 0) return customLibrary
  // Existing entries first (untouched), then overrides — Map.set in array
  // form: existing → patched. Items not in updates bleiben unverändert.
  return customLibrary
    .map((t) => updates.get(t.name) ?? t)
    .concat(
      Array.from(updates.values()).filter(
        (u) => !customLibrary.some((t) => t.name === u.name),
      ),
    )
}

/** v7.9.9 — Store-Factory. Erlaubt sowohl die Default-Instanz mit
 *  Autoload aus localStorage (Main-Canvas) als auch parallele
 *  Scratch-Instanzen für Sub-Canvas-Use-Cases wie der RackInternal-
 *  Canvas. Action-Definitionen sind in beiden Fällen identisch; nur
 *  die Init-Quelle des Projects unterscheidet sich.
 *
 *  Scratch-Instanzen bekommen weder die Autosave-Subscription noch
 *  den Rate-Guard — Autosave würde sonst den localStorage des
 *  Main-Projects überschreiben, und der Rate-Guard ist nur sinnvoll
 *  für die langlebige Default-Instanz. */
const buildProjectStore = (
  opts: { initialProject?: CablePlannerProject } = {},
): StateCreator<ProjectState> => (set, get, store) => ({
  ...createLocationSlice(set, get, store),
  ...createCableSlice(set, get, store),
  ...createAnnotationSlice(set, get, store),
  ...createGrundrissSlice(set, get, store),
  ...createSourceIdentitySlice(set, get, store),
  ...createDeliverySlice(set, get, store),
  ...createCableStockSlice(set, get, store),
  ...createMcpSlice(set, get, store),
  ...createFotoSlice(set, get, store),
  ...createNotizSlice(set, get, store),
  ...createAnhangSlice(set, get, store),
  ...createConductorSlice(set, get, store),
  ...createCrewSlice(set, get, store),
  ...createAddressTemplateSlice(set, get, store),
  ...createRevisionSlice(set, get, store),
  ...createCloudSlice(set, get, store),
  ...createMobileSyncSlice(set, get, store),
  ...createTemplateSlice(set, get, store),
  ...createGroupPresetSlice(set, get, store),
  ...createMetaSlice(set, get, store),
  ...createCategorySlice(set, get, store),
  ...createEquipmentSlice(set, get, store),
  ...createGroupPresetSpawnSlice(set, get, store),
  ...createSelectionLifecycleSlice(set, get, store),
  ...createLifecycleSlice(set, get, store),
  ...createPendingChangesSlice(set, get, store),
  ...createNetboxImportSlice(set, get, store),
  project:
    opts.initialProject ??
    (() => {
      const auto = loadAutosavedProject()
      // ADR-005 — der Autoload laeuft vor dem ersten Render; sein Bericht
      // landet im Store und wird gezeigt, sobald die Oberflaeche steht.
      return auto ? healProjectPositions(auto, (d) => initialDrops.push(d)) : defaultProject()
    })(),
  projectVersion: 0,
  lastLoadReport: initialDrops.length > 0 ? { drops: initialDrops } : null,
  dismissLoadReport: () => set({ lastLoadReport: null }),
  lastMobileDrop: null,
  dismissMobileDrop: () => set({ lastMobileDrop: null }),
  showCableDialog: false,
  recentProjects: [],
  customLibrary: loadCustomLibrary(),
  knownCategories: loadKnownCategories(),
  categoryTranslations: loadCategoryTranslations(),
  setCategoryTranslation: (canonical, pair) =>
    set((state) => {
      const trimmed = canonical.trim()
      if (!trimmed) return {}
      const existing = state.categoryTranslations[trimmed] ?? {}
      const merged = {
        ...existing,
        ...(pair.de !== undefined ? { de: pair.de.trim() || undefined } : {}),
        ...(pair.en !== undefined ? { en: pair.en.trim() || undefined } : {}),
      }
      const next = { ...state.categoryTranslations, [trimmed]: merged }
      // Wenn beide Sprachen leer sind, Eintrag wieder löschen.
      if (!merged.de && !merged.en) {
        delete next[trimmed]
      }
      persistCategoryTranslations(next)
      return { categoryTranslations: next }
    }),
  removeCategoryTranslation: (canonical) =>
    set((state) => {
      if (!(canonical in state.categoryTranslations)) return {}
      const next = { ...state.categoryTranslations }
      delete next[canonical]
      persistCategoryTranslations(next)
      return { categoryTranslations: next }
    }),
  loadProject: (project, filePath) =>
    set((state) => {
      // v7.9.70 / #171 — Rentman-Sync-Heal beim Project-Load.
      // Wenn das Projekt Equipment mit rentmanId enthält, aber die zugehörigen
      // EquipmentTemplates fehlen in customLibrary (oder haben keinen
      // rentmanSource gesetzt), bauen wir sie automatisch nach. Damit
      // tauchen alte Rentman-Imports nach dem Re-Open wieder in der
      // "Importierte Rentman-Geräte"-Liste auf, ohne dass der User alles
      // neu anlegen muss.
      const healedLibrary = healRentmanLibraryFromProject(project, state.customLibrary)
      // ADR-005 — was die Heilung verwirft, wird gemeldet statt verschwiegen.
      const drops: LoadDrop[] = []
      const healed = healProjectPositions(project, (d) => drops.push(d))
      return {
        project: healed,
        lastLoadReport: drops.length > 0 ? { drops } : null,
        filePath,
        projectVersion: state.projectVersion + 1,
        selectedEquipmentId: undefined,
        selectedCableId: undefined,
        kabelAuswahl: undefined,
        pendingConnection: undefined,
        showCableDialog: false,
        customLibrary: healedLibrary,
      }
    }),
  loadDemoProject: () => {
    get().loadProject(createDemoProject())
    // Die Rack-Vorlage kommt MIT dem Beispiel und nicht beim Start: eine
    // Vorlage, die beim Start nachwaechst, kommt nach dem Loeschen wieder.
    // Zweimal laden legt sie nicht doppelt an — die Kennung ist fest.
    if (!get().groupPresets.some((p) => p.id === DEMO_RACK_PRESET_ID)) {
      get().addGroupPreset(createDemoRackPreset())
    }
  },
  vergibDmxAdressen: (startUniverse = 1, startAdresse = 1) => {
    const alle = get().project.equipment
    // Nur Geraete, die ueberhaupt DMX ERKLAEREN. Aus der Kategorie zu
    // schliessen waere der Namensabgleich, gegen den ADR-002 steht — und eine
    // konventionelle Stufenlinse am Dimmer bekaeme eine Adresse, die es an
    // ihr nicht gibt.
    const kandidaten: DmxGeraet[] = alle
      .filter((e) => e.dmxProfil)
      .map((e) => ({
        id: e.id,
        name: e.name,
        profil: e.dmxProfil,
        modusId: e.dmxModusId,
        universe: e.dmxUniverse,
        adresse: e.dmxAdresse,
        adresseFestgesetzt: e.dmxAdresseFestgesetzt,
        x: e.x,
        y: e.y,
      }))
    const ergebnis = vergibAdressen(kandidaten, { startUniverse, startAdresse })
    set((state) => ({
      project: {
        ...state.project,
        equipment: state.project.equipment.map((e) => {
          const neu = ergebnis.vergeben.get(e.id)
          // Festgesetzte kommen aus der Vergabe mit ihrem eigenen Wert zurueck;
          // sie hier trotzdem zu schreiben waere ein Schreibvorgang ohne
          // Aenderung und faende sich als Schritt im Undo-Stapel wieder.
          if (!neu || e.dmxAdresseFestgesetzt) return e
          if (e.dmxUniverse === neu.universe && e.dmxAdresse === neu.adresse) return e
          return { ...e, dmxUniverse: neu.universe, dmxAdresse: neu.adresse }
        }),
      },
      projectVersion: state.projectVersion + 1,
    }))
    return {
      vergeben: ergebnis.vergeben.size,
      uebersprungen: kandidaten.length - ergebnis.vergeben.size,
    }
  },
  applyRemoteProject: (slice) =>
    set((state) => ({
      // Nur die drei kollaborativen Collections ersetzen; alles andere am
      // Projekt (Metadaten, canvasState, Annotationen, Revisionen …) bleibt
      // unangetastet. KEIN touchProject (updatedAt würde sonst bei jedem
      // empfangenen Remote-Update springen) und KEIN projectVersion-Bump
      // (sonst würde der Canvas-Viewport beim Mit-Editieren zurückgesetzt).
      project: {
        ...state.project,
        equipment: slice.equipment,
        cables: slice.cables,
        locations: slice.locations,
        // #911 — der Abgleich traegt nur Rahmen, nicht die Etagenliste. Eine
        // Etage, die ein Mitarbeiter angelegt hat, kommt so wenigstens als
        // Name in die Liste (ohne Hoehe), statt am Rahmen ins Leere zu zeigen.
        floors: heileEtagen(state.project.floors, slice.locations),
      },
    })),
  importGraphml: (payload) => {
    const newIds: string[] = []
    set((state) => {
      // In 'replace' mode we throw out the existing GraphML-imported
      // equipment + cables before inserting the new snapshot, so the
      // caller never has to pre-clean. Manually-added items are kept.
      const baseEquipment = payload.mode === 'replace'
        ? state.project.equipment.filter((e) => e.importSource !== 'graphml')
        : state.project.equipment
      const baseCables = payload.mode === 'replace'
        ? state.project.cables.filter((c) => !c.graphmlEdgeId)
        : state.project.cables

      // Build the new equipment items with fresh uuids and sanitized
      // ports. We retain a deviceImportKey → fresh-id map for the
      // cable resolution pass below.
      const deviceImportKeyToId = new Map<string, string>()
      const portImportKeyToId = new Map<string, string>()
      const insertedEquipment = payload.devices.map((draft) => {
        const id = uuidv4()
        deviceImportKeyToId.set(draft.importKey, id)
        newIds.push(id)
        const inputs = draft.inputs.map((p, idx) => {
          const port = sanitizePort(p, `In ${idx + 1}`)
          const key = payload.portIndex
          // Reverse-lookup: find the importKey for (deviceImportKey, 'in', idx)
          for (const [importKey, ref] of Object.entries(key)) {
            if (ref.deviceImportKey === draft.importKey && ref.side === 'in' && ref.index === idx) {
              portImportKeyToId.set(importKey, port.id)
              break
            }
          }
          return port
        })
        const outputs = draft.outputs.map((p, idx) => {
          const port = sanitizePort(p, `Out ${idx + 1}`)
          const key = payload.portIndex
          for (const [importKey, ref] of Object.entries(key)) {
            if (ref.deviceImportKey === draft.importKey && ref.side === 'out' && ref.index === idx) {
              portImportKeyToId.set(importKey, port.id)
              break
            }
          }
          return port
        })
        return {
          ...draft,
          id,
          importSource: 'graphml' as const,
          x: Number.isFinite(draft.x) ? draft.x : 0,
          y: Number.isFinite(draft.y) ? draft.y : 0,
          inputs,
          outputs,
        }
      })

      const ui = useUiStore.getState()
      const insertedCables: Cable[] = []
      for (const draft of payload.cables) {
        const fromEquipmentId = deviceImportKeyToId.get(draft.sourceDeviceImportKey)
        const toEquipmentId = deviceImportKeyToId.get(draft.targetDeviceImportKey)
        const fromPortId = portImportKeyToId.get(draft.sourcePortImportKey)
        const toPortId = portImportKeyToId.get(draft.targetPortImportKey)
        // Cables whose endpoints didn't make it through the device/port
        // mapping are dropped silently — the dialog already surfaced
        // them as unresolved before the user clicked Import.
        if (!fromEquipmentId || !toEquipmentId || !fromPortId || !toPortId) continue
        insertedCables.push({
          id: uuidv4(),
          name: draft.name,
          type: draft.type,
          length: draft.length,
          color: draft.color,
          fromEquipmentId,
          fromPortId,
          toEquipmentId,
          toPortId,
          notes: draft.notes ?? '',
          standard: draft.standard,
          cableSpecId: draft.cableSpecId,
          // #1116: yEd-Kabel kommen immer als „Ortho". Vorher bekamen
          // Kabel MIT Knickpunkten 'straight' — und der gerade Weg
          // zeichnet nur Quelle→Ziel, die mitgebrachten Knickpunkte
          // fielen also gerade dort weg, wo es sie gab. Ohne Knickpunkte
          // galt die Zeichen-Voreinstellung, die fuer neu gezogene Kabel
          // gedacht ist, nicht fuer einen Import. Nur der orthogonale Weg
          // laeuft durch `waypoints`; ohne sie legt er selbst einen.
          routing: 'orthogonal',
          waypoints: draft.waypoints && draft.waypoints.length > 0 ? draft.waypoints : undefined,
          arrowEnd: ui.defaultArrow,
          strokeWidth: 2.5,
          graphmlEdgeId: draft.graphmlEdgeId,
        })
      }

      // Compute the bounding box of the just-inserted devices and pan
      // the viewport onto it. Without this the user clicks Import and
      // sees nothing — yEd diagrams typically sit at (-1400..+2500) on
      // both axes, well outside the visible canvas. We bump
      // projectVersion so the existing setViewport effect in
      // CanvasArea picks the new canvasState up.
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const d of insertedEquipment) {
        if (d.x < minX) minX = d.x
        if (d.y < minY) minY = d.y
        const w = d.width ?? 240
        const h = d.height ?? 120
        if (d.x + w > maxX) maxX = d.x + w
        if (d.y + h > maxY) maxY = d.y + h
      }
      // Sichtbare Canvas-Flaeche. v7.9.23 war das hardcoded 1200x700, danach
      // VIEWPORT_DEFAULTS — beides nur geraten. Jetzt wird die Canvas real
      // gemessen (CanvasArea registriert den Getter), inkl. der aktuellen
      // Library-/Properties-Panel-Breiten. Auf breiten Screens landete der
      // Import sonst in der linken Bildschirmhaelfte statt mittig, weil auf
      // 1200/2 = 600 px zentriert wurde. Fallback bleibt fuer den Fall, dass
      // noch keine Canvas gemountet ist (Import direkt beim Start).
      const measured = getCanvasSize()
      const VIEWPORT_W = measured?.width ?? VIEWPORT_DEFAULTS.FALLBACK_WIDTH
      const VIEWPORT_H = measured?.height ?? VIEWPORT_DEFAULTS.FALLBACK_HEIGHT
      let canvasState = state.project.canvasState
      if (Number.isFinite(minX)) {
        const bboxW = Math.max(1, maxX - minX)
        const bboxH = Math.max(1, maxY - minY)
        // Fit-to-view zoom: pick whichever axis is more constraining,
        // cap at 1 so we never zoom in past 100%, and add 10% margin
        // on each side so labels at the edge stay readable.
        const fitZoom = Math.min(
          1,
          (VIEWPORT_W * 0.9) / bboxW,
          (VIEWPORT_H * 0.9) / bboxH,
        )
        const cx = (minX + maxX) / 2
        const cy = (minY + maxY) / 2
        canvasState = {
          x: VIEWPORT_W / 2 - cx * fitZoom,
          y: VIEWPORT_H / 2 - cy * fitZoom,
          zoom: Math.max(0.1, fitZoom),
        }
      }

      return {
        project: touchProject({
          ...state.project,
          equipment: [...baseEquipment, ...insertedEquipment.map((e) => mitKatalogTyp(e))],
          cables: [...baseCables, ...insertedCables],
          canvasState,
        }),
        // Triggers CanvasArea's setViewport effect so the user actually
        // sees the imported devices instead of an empty canvas.
        projectVersion: state.projectVersion + 1,
      }
    })
    return newIds
  },
  pasteEquipment: (items, cables, offset) => {
    if (items.length === 0) return []
    // Build remap tables so port refs in copied cables stay valid.
    const equipmentIdMap = new Map<string, string>()
    const portIdMap = new Map<string, string>()
    const newItems: EquipmentItem[] = items.map((item) => {
      const newId = uuidv4()
      equipmentIdMap.set(item.id, newId)
      const remapPorts = (ports: Port[], fallback: string): Port[] =>
        ports.map((p, index) => {
          const newPortId = uuidv4()
          if (p.id) portIdMap.set(p.id, newPortId)
          return {
            ...sanitizePort(p, p.name ?? `${fallback} ${index + 1}`),
            id: newPortId,
          }
        })
      return {
        ...item,
        id: newId,
        // CRITICAL: Ensure x/y remain valid after offset application.
        // Prevent equipment from disappearing if somehow x/y become NaN.
        x: !Number.isNaN(item.x + offset.dx) ? item.x + offset.dx : item.x,
        y: !Number.isNaN(item.y + offset.dy) ? item.y + offset.dy : item.y,
        inputs: remapPorts(item.inputs, 'In'),
        outputs: remapPorts(item.outputs, 'Out'),
        // Drop port-keyed VLAN map; ids are different now.
        portVlans: undefined,
        favorite: undefined,
        hidden: undefined,
        // ADR-001 — die Rolle wandert NICHT mit. Eine eingefuegte Kopie ist
        // ein neues Geraet; die Rolle stillschweigend zu erben hiesse, ein
        // Haupt-/Backup-Paar zu behaupten, das niemand erklaert hat — und
        // zwei Geraete auf dieselbe Tally-Adresse zu setzen.
        sourceIdentityId: undefined,
        // #909 — die MultiCam-Herkunft ebenso wenig. Mit ihr gewaenne beim
        // naechsten Kamera-Import das Original den Abgleich, und die Kopie
        // stuende als „nicht mehr im MultiCam-Plan" da, ohne je wieder
        // nachgezogen zu werden.
        multicamId: undefined,
        multicamProjectId: undefined,
        multicamRemoved: undefined,
        importSource: item.importSource === 'multicam' ? undefined : item.importSource,
      }
    })
    const newCables: Cable[] = []
    for (const cable of cables) {
      const fromEq = equipmentIdMap.get(cable.fromEquipmentId)
      const toEq = equipmentIdMap.get(cable.toEquipmentId)
      // Only clone cables whose both endpoints are in the pasted snapshot.
      if (!fromEq || !toEq) continue
      const fromPort = portIdMap.get(cable.fromPortId)
      const toPort = portIdMap.get(cable.toPortId)
      if (!fromPort || !toPort) continue
      newCables.push({
        ...cable,
        id: uuidv4(),
        fromEquipmentId: fromEq,
        toEquipmentId: toEq,
        fromPortId: fromPort,
        toPortId: toPort,
        waypoints: cable.waypoints?.map((wp) => ({
          x: wp.x + offset.dx,
          y: wp.y + offset.dy,
        })),
      })
    }
    set((state) => ({
      project: touchProject({
        ...state.project,
        equipment: [...state.project.equipment, ...newItems],
        cables: [...state.project.cables, ...newCables],
      }),
    }))
    return newItems.map((item) => item.id)
  },
  resyncRentmanLibraryFromCanvas: () => {
    let addedOrPatched = 0
    set((state) => {
      const healed = healRentmanLibraryFromProject(state.project, state.customLibrary)
      // Count anything that changed (new entries OR existing entries that
      // got their rentmanSource/rentmanId patched).
      if (healed === state.customLibrary) return {}
      const byName = new Map(state.customLibrary.map((t) => [t.name, t]))
      for (const t of healed) {
        const prev = byName.get(t.name)
        if (!prev || prev !== t) addedOrPatched++
      }
      persistCustomLibrary(healed)
      // rentmanTemplateCache parallel updaten, sonst sieht die nächste
      // Re-Import-Diff den geheilten Eintrag nicht.
      for (const t of healed) {
        if (t.rentmanId) upsertCachedRentmanTemplate(t)
      }
      return { customLibrary: healed }
    })
    return addedOrPatched
  },
  renameStammdatum: (art, oldName, newName) => {
    const alt = oldName.trim()
    const neu = newName.trim()
    if (!alt || !neu || alt === neu) return 0
    let n = 0
    set((state) => {
      const lib = geraeteUmbenannt(state.customLibrary, art, alt, neu)
      if (lib.n > 0) persistCustomLibrary(lib.liste)
      n += lib.n
      // Ein gesperrtes Projekt bleibt, wie es ist; die Bibliothek gehoert
      // nicht zum Projekt und wird trotzdem nachgezogen.
      if (isProjectLocked(state)) return lib.n > 0 ? { customLibrary: lib.liste } : {}
      const geraete = geraeteUmbenannt(state.project.equipment, art, alt, neu)
      const kabel = kabelUmbenannt(state.project.cables, art, alt, neu)
      n += geraete.n + kabel.n
      const projektGeaendert = geraete.n + kabel.n > 0
      return {
        ...(lib.n > 0 ? { customLibrary: lib.liste } : {}),
        ...(projektGeaendert
          ? { project: touchProject({ ...state.project, equipment: geraete.liste, cables: kabel.liste }) }
          : {}),
      }
    })
    return n
  },
  renameCustomCategory: (oldCategory, newCategory) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      const from = oldCategory.trim()
      const to = newCategory.trim()
      if (!from || !to || from === to) return {}
      // v7.9.7 — Echtes Umbenennen: Templates UND verbaute Geräte
      // migrieren, alten Kategorie-Namen aus knownCategories entfernen
      // (sonst bleibt eine leere Phantom-Kategorie in der Library
      // hängen) und manuelle Reihenfolge erhalten.
      const nextLib = state.customLibrary.map((t) =>
        t.category === from ? { ...t, category: to } : t,
      )
      persistCustomLibrary(nextLib)
      const nextEquipment = state.project.equipment.map((e) =>
        e.category === from ? { ...e, category: to } : e,
      )
      const orderedCats: string[] = []
      const seen = new Set<string>()
      for (const c of state.knownCategories) {
        const out = c === from ? to : c
        if (!seen.has(out)) {
          orderedCats.push(out)
          seen.add(out)
        }
      }
      if (!seen.has(to)) orderedCats.push(to)
      persistKnownCategories(orderedCats)
      // #309 — Übersetzungs-Map mit-migrieren: alten Key umbenennen damit
      // der neue Name (= to) den gleichen Eintrag behält. Falls schon
      // ein Eintrag unter `to` existiert, gewinnt der bestehende.
      const nextTranslations = { ...state.categoryTranslations }
      if (from in nextTranslations) {
        const oldEntry = nextTranslations[from]
        delete nextTranslations[from]
        if (!(to in nextTranslations)) {
          nextTranslations[to] = oldEntry
        }
        persistCategoryTranslations(nextTranslations)
      }
      return {
        customLibrary: nextLib,
        knownCategories: orderedCats,
        categoryTranslations: nextTranslations,
        project: { ...state.project, equipment: nextEquipment },
      }
    }),
  removeCustomCategory: (category, vorlagen) =>
    set((state) => {
      const cat = category.trim()
      if (!cat) return {}
      // Nur der Pool (Bibliothek): verbaute Geraete im Plan bleiben, wie sie
      // sind — eine Vorlage zu loeschen loescht auch sonst kein Geraet im Plan.
      const betroffen = (c: string | undefined) => liegtIn(c || 'Other', cat)
      const nextLib =
        vorlagen === 'mitloeschen'
          ? state.customLibrary.filter((t) => !betroffen(t.category))
          : state.customLibrary.map((t) => (betroffen(t.category) ? { ...t, category: '' } : t))
      persistCustomLibrary(nextLib)
      const nextCats = state.knownCategories.filter((c) => !liegtIn(c, cat))
      persistKnownCategories(nextCats)
      const nextTranslations = Object.fromEntries(
        Object.entries(state.categoryTranslations).filter(([k]) => !liegtIn(k, cat)),
      )
      persistCategoryTranslations(nextTranslations)
      return { customLibrary: nextLib, knownCategories: nextCats, categoryTranslations: nextTranslations }
    }),
  groupPresets: loadGroupPresets(),
})

// Default singleton — used everywhere via the existing `useProjectStore`
// import. Autoload aus localStorage, Autosave-Subscription, Rate-Guard.
export const useProjectStore = create<ProjectState>(buildProjectStore())

// v7.9.33 — Seed des Sync-Caches mit dem aus localStorage geladenen
// Stand. Damit weiß `syncDevicesToFolder` beim ersten Mutate-Call
// welche Items bereits in der zentralen Library liegen und schreibt
// nur den tatsächlichen Delta. Ohne den Seed würde die erste User-
// Aktion ALLE existierenden Items in den Folder schreiben + deren
// fileVersion bumpen — auch wenn sich am Item nichts geändert hat.
{
  const initial = useProjectStore.getState()
  seedLibrarySyncCache(initial.customLibrary, initial.groupPresets)
}

// Rate-Guard nur für die Default-Instanz (siehe Kommentar in
// buildProjectStore).
setTimeout(() => {
  useProjectStore.subscribe(() => checkProjectSetRate())
}, 0)

// Autosave the working project to localStorage whenever it changes.
useProjectStore.subscribe((state, prev) => {
  if (state.project !== prev.project) {
    scheduleProjectAutosave(state.project)
  }
})

/** v7.9.9 — Scratch-Store-Factory für Sub-Canvas-Use-Cases wie die
 *  Rack-internal-Verkabelung. Initialisiert ohne Autoload mit dem
 *  übergebenen Project. Es werden weder Autosave noch Rate-Guard
 *  registriert — der Scratch-Store ist eine kurzlebige, isolierte
 *  Mutations-Sandbox. */
export const createProjectStoreInstance = (initialProject: CablePlannerProject) =>
  create<ProjectState>(buildProjectStore({ initialProject }))

export const getProjectPayload = () => useProjectStore.getState().project
