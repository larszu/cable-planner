import { useEffect, useMemo, useState, Suspense } from 'react'
import { lazyMitWiederholung } from '../../lib/lazyMitWiederholung'
import { v4 as uuidv4 } from 'uuid'
import { CreateDeviceDialog, type CreateDeviceSeed } from './CreateDeviceDialog'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { useModule } from '../../store/settingsStore'
import { confirmDialog } from '../../lib/confirmDialog'
import { infoDialog } from '../../lib/infoDialog'
import { format, useTranslation } from '../../lib/i18n'
import type { EquipmentTemplate } from '../../types/equipment'
import { presetFromBlackBoxRack, presetFromEquipmentSelection } from '../../lib/rackPreset'
import {
  clearNetBoxIndexCache,
  importNetBoxDeviceType,
  searchNetBoxDeviceTypes,
  type NetBoxDeviceTypeSearchResult,
} from '../../lib/netboxImport'
const RackBuilderDialog = lazyMitWiederholung(() => import('../Rack/RackBuilderDialog').then((m) => ({ default: m.RackBuilderDialog })))
import { TemplateMergeDialog } from './TemplateMergeDialog'
import { FloatingPanelShell } from '../Layout/FloatingPanelShell'
import { triggerCanvasFitView } from '../../lib/canvasViewport'
import { openPanelPopout, isPopout } from '../../lib/panelPopout'
import { usePanelTearOff } from '../../lib/usePanelTearOff'
import { PanelWindowMenu } from '../shared/PanelWindowMenu'
import { TabButton } from './TabButton'
import { GroupsTab } from './tabs/GroupsTab'
import { RacksTab } from './tabs/RacksTab'
import { LocalEquipmentTab } from './tabs/LocalEquipmentTab'
import { RentmanTab } from './tabs/RentmanTab'
import { DeviceLibrarySourceTab } from './tabs/DeviceLibrarySourceTab'
import { useDeviceLibraryStore } from '../../store/deviceLibraryStore'
import { parseLibraryItemFile } from '../../lib/itemExport'
import { pickTextFile } from '../../lib/pickFile'
import { CableLibraryPanel } from './CableLibraryPanel'

import { PanelHint } from '../shared/PanelHint'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { useBackdropClose } from '../../hooks/useBackdropClose'
import { BodyPortal } from '../shared/BodyPortal'




// v7.9.5 — Tab-Button-Helper. SVG-Icon links, Label rechts, optionaler
// count-Badge. Aktiv-Style: sky-700-bg, weiße Schrift, kein Hover.

export const LibraryPanel = () => {
  const t = useTranslation()
  const equipmentItems = useProjectStore((state) => state.project.equipment)
  const customLibrary = useProjectStore((state) => state.customLibrary)
  const knownCategories = useProjectStore((state) => state.knownCategories)
  const addCustomTemplate = useProjectStore((state) => state.addCustomTemplate)
  const collapsed = useUiStore((state) => state.libraryCollapsed)
  // v7.9.4 — Rentman-Tabs ausblenden wenn die Integration deaktiviert ist.
  const rentmanEnabled = useModule('rentman')
  const toggleCollapsed = useUiStore((state) => state.toggleLibraryCollapsed)
  // #427 — In separates OS-Fenster ausgelagert (Hauptfenster blendet aus);
  //  inPopout = wir SIND dieses Fenster (dann keine Ab-/Andock-Controls).
  const poppedOut = useUiStore((state) => state.libraryPoppedOut)
  const inPopout = isPopout()
  // #427 — Library wie die anderen Panels frei abdockbar (FloatingPanelShell).
  const floating = useUiStore((state) => state.libraryFloating)
  const setFloating = useUiStore((state) => state.setLibraryFloating)
  const floatingPos = useUiStore((state) => state.libraryFloatingPos)
  const setFloatingPos = useUiStore((state) => state.setLibraryFloatingPos)
  const libraryWidth = useUiStore((state) => state.libraryWidth)
  const setLibraryWidth = useUiStore((state) => state.setLibraryWidth)
  // #427 — Header herausziehen = abdocken; folgt danach dem Cursor.
  const tearOff = usePanelTearOff({
    onUndock: (p) => {
      setFloatingPos(p)
      setFloating(true)
    },
    onDragMove: setFloatingPos,
    onDrop: () => window.setTimeout(triggerCanvasFitView, 60),
  })
  const groupPresets = useProjectStore((state) => state.groupPresets)
  const addGroupPreset = useProjectStore((state) => state.addGroupPreset)
  const addKnownCategories = useProjectStore((state) => state.addKnownCategories)
  // v7.9.105 / Issue #224 — In-Place-Edit fuer Canvas-Racks.
  const replaceCanvasRackWithPreset = useProjectStore(
    (state) => state.replaceCanvasRackWithPreset,
  )
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  // v7.9.108 / Issue #225 — Vorbelegung des Anlege-Dialogs nach einem
  // Empty-Port-Drop: Name, Kategorie und die Drop-Position, an der das Geraet
  // landen soll. Wird beim Schliessen geleert.
  const [createSeed, setCreateSeed] = useState<CreateDeviceSeed | null>(null)
  const [showNetBoxDialog, setShowNetBoxDialog] = useState(false)
  const [showRackBuilderDialog, setShowRackBuilderDialog] = useState(false)
  // When set, the rack builder opens in edit mode and seeds from this preset.
  // null = creating a new rack.
  const [editingRackPresetId, setEditingRackPresetId] = useState<string | null>(null)
  // v7.9.0 / Issue #120 — synthesized preset from canvas-selection
  // "Als Rack speichern". Lives in component state because it's
  // ephemeral (only valid while the dialog is open).
  const [seedPreset, setSeedPreset] = useState<import('../../types/equipment').GroupPreset | null>(null)
  const [tab, setTab] = useState<'equipment' | 'cables' | 'groups' | 'racks'>('equipment')
  // v7.9.105 / Issue #224 — Wenn der RackBuilder aus dem Canvas-Toolbar-
  // 'Rack bearbeiten'-Button geoeffnet wurde, merken wir uns die
  // Equipment-ID damit Save in-place ins Canvas zurueckgeht statt in
  // die Library-Preset.
  const [editingCanvasRackEquipmentId, setEditingCanvasRackEquipmentId] = useState<
    string | null
  >(null)
  // Watch the global trigger fired by the CanvasToolbar button.
  const rackBuilderSeedTrigger = useUiStore((s) => s.rackBuilderSeedTrigger)
  const clearRackBuilderSeedTrigger = useUiStore((s) => s.clearRackBuilderSeedTrigger)
  const rackBuilderEditFromBlackBoxTrigger = useUiStore(
    (s) => s.rackBuilderEditFromBlackBoxTrigger,
  )
  const clearRackBuilderEditFromBlackBoxTrigger = useUiStore(
    (s) => s.clearRackBuilderEditFromBlackBoxTrigger,
  )
  // #401 — Werkzeuge → Rack Builder oeffnet einen leeren RackBuilder.
  const newRackBuilderTrigger = useUiStore((s) => s.newRackBuilderTrigger)
  useEffect(() => {
    if (!rackBuilderSeedTrigger || rackBuilderSeedTrigger.length === 0) return
    // Die markierten Geraete zu einem Rack-Preset stapeln. Die Umwandlung
    // steht in lib/rackPreset.ts neben der Gegenrichtung — hier stand sie
    // frueher als eigene Aufzaehlung und liess dabei Tiefe, STL-Geometrie,
    // Patchblenden-Marker und Rentman-Id liegen (ADR-005, Regel 1).
    const items = rackBuilderSeedTrigger
      .map((id) => equipmentItems.find((e) => e.id === id))
      .filter((e): e is NonNullable<typeof e> => e != null)
    const synthesized = presetFromEquipmentSelection(
      items,
      `__seed-${Date.now().toString(36)}`,
      'Neues Rack aus Auswahl',
      useProjectStore.getState().project.cables,
    )
    if (!synthesized) {
      clearRackBuilderSeedTrigger()
      return
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- One-shot Store-Trigger (Rack-Builder seeden), danach Trigger clearen
    setSeedPreset(synthesized)
    setEditingRackPresetId(null)
    setShowRackBuilderDialog(true)
    setTab('racks')
    clearRackBuilderSeedTrigger()
  }, [rackBuilderSeedTrigger, equipmentItems, clearRackBuilderSeedTrigger])

  // #401 — Werkzeuge → Rack Builder: leerer Builder, Racks-Tab im Focus.
  // Counter-Pattern (Date.now), damit jeder Klick einen neuen Trigger
  // feuert auch wenn der vorherige schon abgewickelt ist.
  useEffect(() => {
    if (!newRackBuilderTrigger) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- One-shot Store-Trigger (leeren Rack-Builder öffnen), danach clearen
    setSeedPreset(null)
    setEditingRackPresetId(null)
    setEditingCanvasRackEquipmentId(null)
    setShowRackBuilderDialog(true)
    setTab('racks')
  }, [newRackBuilderTrigger])

  // v7.9.51 — Edit-Trigger vom Canvas-Toolbar-Button für ein bereits
  // platziertes Black-Box-Rack.
  // v7.9.105 / Issue #224 — Wir loaden IMMER aus rackInternalSnapshot
  // (= Canvas-Instance-State), NICHT mehr aus der Library-Preset.
  // editingCanvasRackEquipmentId wird gesetzt, damit der Save-Handler
  // unten die Aenderungen ins Canvas-Equipment zurueckschreibt statt
  // in die Library-Preset. Toolbar 'Rack bearbeiten' bearbeitet
  // jetzt also tatsaechlich das Rack im Plan, nicht das in der Library.
  useEffect(() => {
    if (!rackBuilderEditFromBlackBoxTrigger) return
    const eq = equipmentItems.find((e) => e.id === rackBuilderEditFromBlackBoxTrigger)
    if (!eq) {
      clearRackBuilderEditFromBlackBoxTrigger()
      return
    }
    const candidateName = eq.name.replace(/\s*\(Rack\)\s*$/, '').trim()
    if (eq.rackInternalSnapshot) {
      // Rueckbau aus dem Snapshot — die Umwandlung steht in
      // lib/rackPreset.ts. Ports kommen aus den aussen liegenden Ports des
      // Racks (via rackOriginDeviceIndex), damit sie im Dialog editierbar
      // sind. Hier stand sie frueher als eigene Aufzaehlung und warf dabei
      // die Rentman-Ids weg, die der Snapshot ausdruecklich traegt
      // (#335 / ADR-005, Regel 1).
      const synth = presetFromBlackBoxRack(
        eq,
        `__edit-blackbox-${Date.now().toString(36)}`,
        candidateName,
      )
      if (!synth) {
        clearRackBuilderEditFromBlackBoxTrigger()
        return
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect -- One-shot Store-Trigger (Rack aus Black-Box editieren), danach clearen
      setSeedPreset(synth)
      setEditingRackPresetId(null)
      // Merken: Save geht in dieses Canvas-Equipment zurueck, nicht in
      // die Library-Preset.
      setEditingCanvasRackEquipmentId(eq.id)
      setShowRackBuilderDialog(true)
      setTab('racks')
    }
    clearRackBuilderEditFromBlackBoxTrigger()
  }, [
    rackBuilderEditFromBlackBoxTrigger,
    equipmentItems,
    clearRackBuilderEditFromBlackBoxTrigger,
  ])

  // v7.9.108 / Issue #225 — Empty-Port-Drag-Drop vom Canvas. Wenn der
  // User ein Equipment OHNE Ports auf den Canvas zieht, oeffnen wir den
  // 'Eigenes Geraet anlegen'-Dialog vorbefuellt mit Name + Kategorie
  // aus dem gedragten Item. Beim Speichern wird das Geraet an der
  // Drop-Position platziert (siehe saveCustomAndPlace).
  const pendingEmptyDeviceDrop = useUiStore((s) => s.pendingEmptyDeviceDrop)
  const clearEmptyDeviceDrop = useUiStore((s) => s.clearEmptyDeviceDrop)
  useEffect(() => {
    if (!pendingEmptyDeviceDrop) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- One-shot Store-Trigger (Empty-Device-Drop), danach clearen
    setCreateSeed({
      name: pendingEmptyDeviceDrop.name || t('library.create.defaultName', 'New device'),
      category: pendingEmptyDeviceDrop.category,
      drop: { x: pendingEmptyDeviceDrop.x, y: pendingEmptyDeviceDrop.y },
    })
    setShowCreateDialog(true)
    clearEmptyDeviceDrop()
  }, [pendingEmptyDeviceDrop, clearEmptyDeviceDrop])

  // Equipment sub-section: separates local templates from Rentman-imported ones
  // inside one shared tab, so the user always lives in "Equipment" and just
  // toggles the source.
  // #427/UX — Standardmäßig die lokale Bibliothek (Katalog mit Inhalt) zeigen,
  // nicht die meist leere Rentman-Import-Ansicht. Sonst landet ein neuer Nutzer
  // auf „Keine Rentman-Geräte importiert" statt auf den 150+ Vorlagen.
  const deviceLibraryCount = useDeviceLibraryStore((s) => s.cache.entries.length)
  const [equipmentSection, setEquipmentSection] = useState<'local' | 'rentman' | 'deviceLibrary'>('local')
  const [netBoxQuery, setNetBoxQuery] = useState('')
  const [netBoxResults, setNetBoxResults] = useState<NetBoxDeviceTypeSearchResult[]>([])
  const [netBoxBusy, setNetBoxBusy] = useState(false)
  const [netBoxError, setNetBoxError] = useState<string | null>(null)
  const [netBoxImportBusy, setNetBoxImportBusy] = useState<string | null>(null)
  const [netBoxCategoryByPath, setNetBoxCategoryByPath] = useState<Record<string, string>>({})
  const [netBoxConflict, setNetBoxConflict] = useState<
    { existing: EquipmentTemplate; incoming: EquipmentTemplate } | null
  >(null)
  const [netBoxMergePair, setNetBoxMergePair] = useState<
    { existing: EquipmentTemplate; incoming: EquipmentTemplate } | null
  >(null)

  const existingCategoryOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...knownCategories,
          ...customLibrary.map((template) => template.category).filter(Boolean),
        ]),
      )
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [knownCategories, customLibrary],
  )

  const rackBuilderTemplates = useMemo<EquipmentTemplate[]>(() => {
    const byName = new Map<string, EquipmentTemplate>()
    for (const template of customLibrary) {
      byName.set(template.name, template)
    }
    // Include current canvas devices as ad-hoc templates so enabling
    // "Ist ein 19\" Rack-Gerät" in properties makes them immediately
    // available in the rack builder without a separate library save step.
    for (const item of equipmentItems) {
      if (!item.isRackDevice && !item.rackUnits) continue
      const { id, x, y, ...template } = item
      void id
      void x
      void y
      byName.set(template.name, template)
    }
    return Array.from(byName.values())
  }, [customLibrary, equipmentItems])

  // Die Kategorie einer NetBox-Vorlage wird bekannt, damit sie im Filter steht.
  const persistCategory = (template: EquipmentTemplate) => {
    const cat = template.category.trim()
    if (cat) addKnownCategories([cat])
  }

  const handleSearchNetBox = async () => {
    setNetBoxBusy(true)
    setNetBoxError(null)
    try {
      const results = await searchNetBoxDeviceTypes(netBoxQuery)
      setNetBoxResults(results)
      setNetBoxCategoryByPath((current) => {
        const next = { ...current }
        for (const item of results) {
          if (!next[item.path]) next[item.path] = ''
        }
        return next
      })
    } catch (error) {
      setNetBoxError(error instanceof Error ? error.message : String(error))
    } finally {
      setNetBoxBusy(false)
    }
  }

  /** v7.9.31 — Single-item-Import (.cpdevice / .cpgroup) via Hidden-
   *  File-Input. Konflikte (gleicher Name → bei Geräten / gleicher Name
   *  ODER gleiche ID → bei Gruppen) lassen den User entscheiden:
   *  überschreiben oder abbrechen. Importierte Gruppen kriegen optional
   *  eine frische UUID damit beim Re-Import ohne Konflikt zwei
   *  Kopien entstehen statt überschrieben zu werden. */
  const handleImportLibraryFile = async () => {
    const picked = await pickTextFile('.cpdevice,.cpgroup,application/json')
    if (!picked) return
    const parsed = parseLibraryItemFile(picked.content)
    if (!parsed) {
      await infoDialog(t('library.import.unknownFileTitle', 'File not recognised'), {
        body: t(
          'library.import.unknownFileBody',
          'This file is not a valid .cpdevice or .cpgroup export.',
        ),
        tone: 'error',
      })
      return
    }
    if (parsed.kind === 'device') {
      const template = parsed.template
      const conflict = customLibrary.some((tpl) => tpl.name === template.name)
      if (conflict) {
        const overwrite = await confirmDialog(
          format(
            t('library.import.deviceExists', 'A device named "{name}" already exists.\n\nOverwrite?'),
            { name: template.name },
          ),
          { okLabel: t('common.overwrite', 'Overwrite'), destructive: true },
        )
        if (!overwrite) return
      }
      addCustomTemplate(template)
      await infoDialog(t('library.import.deviceOkTitle', 'Device imported'), {
        body: format(t('library.import.deviceOkBody', '"{name}" was added to the library.'), {
          name: template.name,
        }),
        tone: 'success',
      })
      return
    }
    // group
    const preset = parsed.preset
    const nameConflict = groupPresets.find((p) => p.name === preset.name)
    if (nameConflict) {
      const overwrite = await confirmDialog(
        format(
          t('library.import.groupExists', 'A group named "{name}" already exists.\n\nOverwrite?'),
          { name: preset.name },
        ),
        { okLabel: t('common.overwrite', 'Overwrite'), destructive: true },
      )
      if (!overwrite) return
      addGroupPreset({ ...preset, id: nameConflict.id })
    } else {
      // Frische UUID damit ein evtl. ID-Clash mit einer bestehenden
      // Preset-ID (Re-Import nach Rename) nicht stillschweigend
      // überschreibt.
      addGroupPreset({ ...preset, id: uuidv4() })
    }
    const kindLabel = preset.rack
      ? t('library.import.kindRack', 'Rack')
      : t('library.import.kindGroup', 'Group')
    await infoDialog(format(t('library.import.kindOkTitle', '{kind} imported'), { kind: kindLabel }), {
      body: format(
        t(
          'library.import.kindOkBody',
          '"{name}" was added to the library ({devices} devices, {cables} internal cables).',
        ),
        {
          name: preset.name,
          devices: String(preset.items.length),
          cables: String(preset.cables.length),
        },
      ),
      tone: 'success',
    })
  }

  const handleImportNetBox = async (item: NetBoxDeviceTypeSearchResult) => {
    const selectedCategory = (netBoxCategoryByPath[item.path] ?? '').trim()
    if (!selectedCategory) {
      setNetBoxError(
        t(
          'library.netbox.pickCategoryError',
          'Please pick an existing category for this import.',
        ),
      )
      return
    }
    setNetBoxImportBusy(item.path)
    setNetBoxError(null)
    try {
      const template = { ...(await importNetBoxDeviceType(item)), category: selectedCategory }
      const existing = customLibrary.find((entry) => entry.name === template.name)
      if (existing) {
        setNetBoxConflict({ existing, incoming: template })
        return
      }
      persistCategory(template)
      addCustomTemplate(template)
      setNetBoxResults((current) => current.filter((entry) => entry.path !== item.path))
      await infoDialog(
        format(t('library.netbox.importedTitle', '{name} imported'), { name: template.name }),
        {
          body: t('library.netbox.importedBody', 'Imported from NetBox into the library.'),
          tone: 'success',
        },
      )
    } catch (error) {
      setNetBoxError(error instanceof Error ? error.message : String(error))
    } finally {
      setNetBoxImportBusy(null)
    }
  }

  // Phase 3 der UI-Pruefung. Das Panel selbst ist kein Modal; die drei
  // Ueberlagerungen darin sind es, und keine hatte Escape oder Fokus-Falle.
  // Je eine eigene Falle, weil sie nacheinander stehen und nicht ineinander.
  // Die Haken stehen VOR den bedingten Ausstiegen unten — Haken duerfen nicht
  // bedingt laufen; ihre Wirkung schaltet der jeweilige Zustand.
  //
  // Auseinandergenommen und nicht als Objekt behalten: `ref={netBoxRef}`
  // liest waehrend des Renderns eine Eigenschaft eines Ref-Traegers, und
  // `react-hooks/refs` macht daraus einen Fehler. Der Zugriff ist harmlos,
  // die Regel ist es nicht — und eine Regel zu unterdruecken, um eine
  // Schreibweise zu behalten, ist der schlechtere Handel.
  const {
    panelRef: netBoxRef,
    titleId: netBoxTitleId,
    dialogProps: netBoxProps,
  } = useDialogA11y(showNetBoxDialog, () => setShowNetBoxDialog(false))

  // B-44 — die Unter-Dialoge des Bibliotheks-Panels schliessen auch auf dem
  // Hintergrund. Der NetBox-Dialog ist eine Auswahl und haelt keinen Entwurf;
  // der Anlegen-Dialog (`CreateDeviceDialog`) haelt einen und fragt deshalb.
  const netBoxBackdrop = useBackdropClose(() => setShowNetBoxDialog(false))
  const seedBackdrop = useBackdropClose(() => setSeedPreset(null))
  const {
    panelRef: dubletteRef,
    titleId: dubletteTitleId,
    dialogProps: dubletteProps,
  } = useDialogA11y(!!netBoxConflict, () => setNetBoxConflict(null))

  // #427 — In separates OS-Fenster ausgelagert: im Hauptfenster NICHT rendern
  // (sonst doppelt offen). In-flow Platzhalter besetzt die (0px) Grid-Spalte,
  // damit die nachfolgenden Grid-Kinder nicht verrutschen.
  if (poppedOut && !inPopout) {
    return <div aria-hidden className="min-h-0" />
  }

  if (collapsed && !floating) {
    return (
      <aside className="flex h-full w-8 flex-col items-center border-r border-cp-border bg-cp-surface-3 transition-colors hover:bg-cp-surface-1">
        <button
          type="button"
          onClick={toggleCollapsed}
          title={t('library.show', 'Show library')}
          aria-label={t('library.show', 'Show library')}
          className="mt-2 flex h-7 w-7 items-center justify-center border border-cp-border bg-cp-surface-1 text-cp-text-secondary transition-all hover:border-cp-accent hover:bg-cp-surface-2 hover:text-cp-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <span className="text-cp-lg leading-none">›</span>
        </button>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={t('library.show', 'Show library')}
          className="mt-3 flex-1 self-stretch text-cp-xs font-semibold text-cp-text-muted transition-colors hover:text-cp-text-secondary focus-visible:outline-none focus-visible:text-cp-accent"
          style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
        >
          {t('library.title', 'Library')}
        </button>
      </aside>
    )
  }
  const inner = (
    <aside className={`flex h-full min-h-0 flex-col ${floating ? 'bg-transparent p-3' : 'border-r border-cp-border bg-cp-surface-3 p-3'} text-cp-text`}>
      {/* v7.9.5 — Kompakte Tab-Strip mit SVG-Icons (keine Emojis) und
          konsistent deutschen Labels (Geräte/Kabel/Gruppen/Racks).
          Counts NUR an der kleinsten Granularität — der R-Badge am
          Equipment-Tab ist raus, weil die Lokal/Rentman-Untertoggle
          die gleiche Info zeigt.

          BERICHTIGT 2026-09-07 — hier stand „Tab-Zeile in EINE Zeile
          gepackt", und genau das war der Fehler. Gemessen im laufenden
          Fenster: die Zeile ist 235 px breit, ihr Inhalt 390 px. Die drei
          runden Panel-Knöpfe (Einklappen, Abdocken, Auslagern) fressen
          allein 104 px; danach passen „Geräte" und knapp „Kabel" hinein —
          **„Gruppen" und „Racks" lagen vollständig ausserhalb** und waren
          damit nicht angezeigt UND nicht anklickbar. Ohne Scrollbar,
          ohne Umbruch, bei jeder Fenstergrösse, weil die Bibliothek
          260 px fest breit ist. Zwei von vier Registern existierten für
          den Nutzer nicht.

          Die Zeile ist deshalb aufgeteilt: die Panel-Knöpfe stehen in
          ihrer eigenen Reihe (sie gehören zum Rahmen, nicht zum Inhalt),
          die vier Register liegen in einem ZWEISPALTIGEN Raster. Ein
          Raster und keine Flex-Zeile mit Umbruch: so ist die Lage jedes
          Registers unabhängig von der Textlänge — die englischen Labels
          („Equipment", „Cables", „Groups", „Racks") sind zusammen 309 px
          breit und würden in einer Zeile genauso herausfallen. */}
      {/* DIE SPALTE SAGT, WIE SIE HEISST (2026-09-11).
          ADR-007 Abschnitt 6 verlangt fuer jede Spalte eine Kopfzeile mit
          ihrem Namen und dem Griff darin. Die Bibliothek trug den Namen
          bisher NUR im eingeklappten Zustand (senkrecht) und als
          Vorlesetext des Fenster-Knopfes — offen stand ueber den vier
          Registern nichts. Der Inspektor daneben fuehrt seinen Namen seit
          jeher; zwei Spalten derselben App beantworteten dieselbe Frage
          verschieden.
          Die Zeile gibt es bereits (sie traegt Einklapp-Knopf und
          Fenster-Menue); sie bekommt den Namen und die Kopflinie, statt dass
          eine zweite Zeile Hoehe kostet. */}
      {(!floating && !inPopout) && (
        <div className="spaltenkopf mb-1 flex items-center gap-1 border-b border-cp-accent pb-1 text-cp-xs">
        {!floating && !inPopout && (
          <button
            type="button"
            onClick={toggleCollapsed}
            title={t('library.hide', 'Hide library')}
            aria-label={t('library.hide', 'Hide library')}
            className="flex h-7 w-7 shrink-0 items-center justify-center border border-cp-border bg-cp-surface-1 text-cp-text-secondary transition-all hover:border-cp-accent hover:bg-cp-surface-2 hover:text-cp-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <span className="text-cp-lg leading-none">‹</span>
          </button>
        )}
        {!floating && !inPopout && (
          <PanelWindowMenu
            titel={t('library.title', 'Library')}
            onPointerDown={tearOff.onPointerDown}
            draggedRef={tearOff.draggedRef}
            onUndock={() => {
              setFloating(true)
              window.setTimeout(triggerCanvasFitView, 60)
            }}
            onPopout={() => openPanelPopout('library')}
          />
        )}
        <span className="min-w-0 flex-1 truncate text-right text-cp-base font-semibold">
          {t('library.title', 'Library')}
        </span>
        </div>
      )}
      <div className="mb-2 grid grid-cols-2 gap-1 text-cp-xs">
        <TabButton
          active={tab === 'equipment'}
          onClick={() => setTab('equipment')}
          label={t('library.tab.equipment', 'Equipment')}
          title={t('library.tab.equipment', 'Equipment')}
          icon={
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="3" width="12" height="10" rx="1.5" />
              <circle cx="5" cy="7" r="0.8" fill="currentColor" />
              <circle cx="11" cy="7" r="0.8" fill="currentColor" />
              <line x1="4" y1="11" x2="12" y2="11" />
            </svg>
          }
        />
        <TabButton
          active={tab === 'cables'}
          onClick={() => setTab('cables')}
          label={t('library.tab.cables', 'Cables')}
          title={t('library.tab.cables', 'Cables')}
          icon={
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M2 11 Q 5 5, 8 8 T 14 5" strokeLinecap="round" />
              <circle cx="2.5" cy="11" r="1.2" />
              <circle cx="13.5" cy="5" r="1.2" />
            </svg>
          }
        />
        <TabButton
          active={tab === 'groups'}
          onClick={() => setTab('groups')}
          label={t('library.tab.groups', 'Groups')}
          count={groupPresets.length}
          title={t('library.tab.groupsTitle', 'Saved device groups (multiple devices + cables as a template)')}
          icon={
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="2" width="6" height="5" rx="0.8" />
              <rect x="8" y="2" width="6" height="5" rx="0.8" />
              <rect x="5" y="9" width="6" height="5" rx="0.8" />
            </svg>
          }
        />
        <TabButton
          active={tab === 'racks'}
          onClick={() => setTab('racks')}
          label={t('library.tab.racks', 'Racks')}
          count={groupPresets.filter((preset) => !!preset.rack).length}
          title={t('library.tab.racksTitle', '2D rack builder and saved rack layouts')}
          icon={
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="2" width="10" height="12" rx="0.8" />
              <line x1="3" y1="5" x2="13" y2="5" />
              <line x1="3" y1="8" x2="13" y2="8" />
              <line x1="3" y1="11" x2="13" y2="11" />
            </svg>
          }
        />
      </div>

      {tab === 'equipment' && (
        <>
          {/* Sub-section toggle: Lokal / Geraetebibliothek / Rentman, alle im
              Equipment-Tab. Rentman nur, wenn das Modul an ist; die
              Geraetebibliothek immer — sie ist die Vorgabe-Quelle jedes Builds. */}
          {/* Ruhiges Segment (2026-10-14): Quelle der Vorlagen. Die Zahlen
              stehen im Tooltip; mit drei Reitern (Rentman an) schoben sie
              die Woerter in 236 px Breite uebereinander. */}
          <div className="cp-segment cp-segment--dicht mb-2 w-full" role="group" aria-label={t('library.section.group', 'Template source')}>
            <button
              type="button"
              aria-pressed={equipmentSection === 'local'}
              onClick={() => setEquipmentSection('local')}
              className="min-w-0"
              title={`${t('library.section.localTitle', 'Custom and imported templates, local to this installation')} (${customLibrary.filter((t) => !t.rentmanSource).length})`}
            >
              <span className="truncate">{t('library.section.local', 'Local')}</span>
            </button>
            <button
              type="button"
              aria-pressed={equipmentSection === 'deviceLibrary'}
              onClick={() => setEquipmentSection('deviceLibrary')}
              className="min-w-0"
              title={`${t('library.section.deviceLibraryTitle', 'Shared device library (devices.zumpelars.de), read-only')} (${deviceLibraryCount})`}
            >
              <span className="truncate">{t('library.section.deviceLibrary', 'Shared')}</span>
            </button>
            {rentmanEnabled && (
            <button
              type="button"
              aria-pressed={equipmentSection === 'rentman'}
              onClick={() => setEquipmentSection('rentman')}
              className="min-w-0"
              title={`${t('library.section.rentmanTitle', 'Rentman-imported devices and account catalog')} (${customLibrary.filter((t) => t.rentmanSource).length})`}
            >
              <span className="truncate">Rentman</span>
            </button>
            )}
          </div>
        </>
      )}
      {tab === 'equipment' && (equipmentSection === 'local' || (equipmentSection === 'rentman' && !rentmanEnabled)) && (
        <LocalEquipmentTab
          onOpenCreateDialog={() => {
            setCreateSeed(null)
            setShowCreateDialog(true)
          }}
          onImportLibraryFile={handleImportLibraryFile}
        />
      )}

      {tab === 'cables' && <CableLibraryPanel />}

      {tab === 'equipment' && equipmentSection === 'deviceLibrary' && <DeviceLibrarySourceTab />}

      {tab === 'equipment' && equipmentSection === 'rentman' && rentmanEnabled && (
        <RentmanTab />
      )}

      {tab === 'groups' && <GroupsTab />}

      {tab === 'racks' && (
        <RacksTab
          onCreateRack={() => setShowRackBuilderDialog(true)}
          onEditRack={(presetId) => {
            setEditingRackPresetId(presetId)
            setShowRackBuilderDialog(true)
          }}
        />
      )}

      {showNetBoxDialog && (
        <BodyPortal>
        <div
          {...netBoxBackdrop}
          className="fixed inset-0 z-50 flex items-center justify-center cp-scrim p-6"
        >
          <div
            ref={netBoxRef}
            aria-labelledby={netBoxTitleId}
            {...netBoxProps}
            className="max-h-[90vh] w-full max-w-3xl overflow-auto border border-cp-border bg-cp-surface-1 p-4"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h3 id={netBoxTitleId} className="text-cp-xl font-semibold">{t('library.netbox.title', 'NetBox import')}</h3>
                <PanelHint
                  className="mt-1 text-cp-xs text-cp-text-muted"
                  text={t(
                    'library.netbox.intro',
                    'Imports devices from the NetBox device-type-library into the local library. Non-destructive: existing devices on the canvas remain unchanged.',
                  )}
                />
              </div>
              <button
                type="button"
                onClick={() => setShowNetBoxDialog(false)}
                className="bg-cp-surface-4 px-2 py-1 text-cp-xs hover:bg-cp-surface-5"
              >
                {t('common.close', 'Close')}
              </button>
            </div>

            <div className="mb-3 flex gap-2">
              <input
                value={netBoxQuery}
                onChange={(event) => setNetBoxQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void handleSearchNetBox()
                  }
                }}
                placeholder={t('library.netbox.searchPlaceholder', 'e.g. blackmagic atem, cisco catalyst, yamaha ql5')}
                aria-label={t('library.netbox.searchPlaceholder', 'e.g. blackmagic atem, cisco catalyst, yamaha ql5')}
                className="flex-1 border border-cp-border bg-cp-surface-3 p-2 text-cp-base"
              />
              <button
                type="button"
                onClick={() => void handleSearchNetBox()}
                disabled={netBoxBusy || netBoxQuery.trim().length < 2}
                className="bg-cyan-700 px-3 py-2 text-cp-base font-semibold hover:bg-cyan-600 disabled:opacity-50"
              >
                {netBoxBusy ? t('library.netbox.searching', 'Searching…') : t('library.netbox.search', 'Search')}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearNetBoxIndexCache()
                  setNetBoxResults([])
                }}
                className="bg-cp-surface-4 px-3 py-2 text-cp-base hover:bg-cp-surface-5"
                title={t('library.netbox.refreshTitle', 'Reload GitHub index')}
              >
                {t('library.netbox.clearCache', 'Clear cache')}
              </button>
            </div>

            {netBoxError && (
              <div className="mb-3 border border-red-700/60 bg-red-900/30 px-3 py-2 text-cp-xs text-red-100">
                {netBoxError}
              </div>
            )}

            <div className="mb-2 text-cp-xs text-cp-text-muted">
              {t('library.netbox.hits', 'Hits')} {netBoxResults.length > 0 ? `(${netBoxResults.length})` : ''}
            </div>
            <div className="space-y-2">
              {netBoxResults.length === 0 ? (
                <div className="border border-cp-border bg-cp-surface-3/50 p-3 text-cp-xs text-cp-text-muted">
                  {t('library.netbox.emptyHint', 'Search by manufacturer + model. Example: "blackmagic atem", "yamaha ql5", "cisco catalyst 9300".')}
                </div>
              ) : (
                netBoxResults.map((item) => {
                  const busy = netBoxImportBusy === item.path
                  return (
                    <div
                      key={item.path}
                      className="flex items-center justify-between gap-3 border border-cp-border bg-cp-surface-3/50 p-3 text-cp-base"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-cp-text">
                          {item.manufacturer} {item.model}
                        </div>
                        <div className="truncate text-cp-xs text-cp-text-muted">{item.path}</div>
                        <div className="mt-2 flex max-w-[340px] items-center gap-2">
                          <span className="text-cp-xs text-cp-text-muted">{t('library.netbox.categoryLabel', 'Category:')}</span>
                          <select
                            value={netBoxCategoryByPath[item.path] ?? ''}
                            onChange={(event) =>
                              setNetBoxCategoryByPath((current) => ({
                                ...current,
                                [item.path]: event.target.value,
                              }))
                            }
                            className="min-w-0 flex-1 border border-cp-border bg-cp-surface-1 px-2 py-1 text-cp-xs"
                          >
                            <option value="">{t('library.netbox.pickCategory', 'Please pick…')}</option>
                            {existingCategoryOptions.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleImportNetBox(item)}
                        disabled={busy || !(netBoxCategoryByPath[item.path] ?? '').trim()}
                        className="bg-cp-ok text-white px-3 py-1.5 text-cp-xs font-semibold hover:brightness-110 disabled:opacity-50"
                      >
                        {busy ? t('library.netbox.importing', 'Importing…') : t('library.netbox.import', 'Import')}
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
        </BodyPortal>
      )}

      {showCreateDialog && (
        <CreateDeviceDialog
          seed={createSeed}
          onClose={() => {
            setShowCreateDialog(false)
            setCreateSeed(null)
          }}
        />
      )}

      {/* Der Rack-Builder zieht Three.js (~1,25 MB) nach. Er wird deshalb erst
          gemountet und nachgeladen, wenn ihn jemand oeffnet -- das haelt den
          Haupt-Chunk um genau diesen Betrag kleiner. `open` bleibt am Dialog,
          damit sein Vertrag unveraendert ist. */}
      {showRackBuilderDialog && (
        <Suspense fallback={null}>
          <RackBuilderDialog
            open={showRackBuilderDialog}
            templates={rackBuilderTemplates}
            initialPreset={
              editingRackPresetId
                ? groupPresets.find((p) => p.id === editingRackPresetId) ?? null
                : // v7.9.0 / Issue #120 — wenn der RackBuilder via Toolbar-Seed
                  // geöffnet wurde, übergeben wir die synthetisierte Preset
                  // als initialPreset. Beim Speichern wird id durch addGroupPreset
                  // ggf. überschrieben (Upsert).
                  seedPreset
            }
            onClose={() => {
              setShowRackBuilderDialog(false)
              setEditingRackPresetId(null)
              setSeedPreset(null)
              setEditingCanvasRackEquipmentId(null)
            }}
            onSave={(preset) => {
              // v7.9.105 / Issue #224 — Wenn der Dialog aus dem Canvas-
              // Toolbar-'Rack bearbeiten'-Button geoeffnet wurde, schreiben
              // wir die Aenderungen ins Canvas-Equipment zurueck (Ports +
              // Snapshot), nicht in die Library-Preset.
              if (editingCanvasRackEquipmentId) {
                replaceCanvasRackWithPreset(editingCanvasRackEquipmentId, preset)
              } else {
                // addGroupPreset upserts by id, so edit-mode reuses the same
                // id and simply overwrites the existing entry. For seed-mode
                // the synthetic __seed- id is replaced by a fresh uuid in
                // saveRack already.
                addGroupPreset(preset)
              }
              setShowRackBuilderDialog(false)
              setEditingRackPresetId(null)
              setSeedPreset(null)
              setEditingCanvasRackEquipmentId(null)
              setTab('racks')
            }}
          />
        </Suspense>
      )}

      {netBoxConflict && (
        <BodyPortal>
        <div
          {...seedBackdrop}
          className="fixed inset-0 z-[75] flex items-center justify-center cp-scrim p-6"
        >
          <div
            ref={dubletteRef}
            aria-labelledby={dubletteTitleId}
            {...dubletteProps}
            className="max-h-full w-full max-w-xl overflow-y-auto border border-amber-600 bg-cp-surface-1 p-4 text-cp-text"
          >
            <h3 id={dubletteTitleId} className="mb-2 text-cp-xl font-semibold text-amber-300">{t('library.duplicate.title', 'Device already exists')}</h3>
            <p className="mb-3 text-cp-base text-cp-text-secondary">
              {format(
                t('library.netbox.duplicateIntro', '{name} is already in the local library. Choose how to import.'),
                { name: netBoxConflict.incoming.name },
              )}
            </p>
            <div className="mb-3 border border-cp-border bg-cp-surface-3/40 p-2 text-cp-xs text-cp-text-muted">
              {t('library.netbox.localCount', 'Local')}: {netBoxConflict.existing.inputs.length} In / {netBoxConflict.existing.outputs.length} Out
              <br />
              NetBox: {netBoxConflict.incoming.inputs.length} In / {netBoxConflict.incoming.outputs.length} Out
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNetBoxConflict(null)}
                className="bg-cp-surface-4 px-3 py-1 text-cp-base hover:bg-cp-surface-5"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setNetBoxConflict(null)
                  await infoDialog(t('library.netbox.keepLocalTitle', 'Kept local version'), {
                    body: t('library.netbox.keepLocalBody', 'The existing library version stays unchanged.'),
                    tone: 'info',
                  })
                }}
                className="bg-cp-surface-4 px-3 py-1 text-cp-base hover:bg-cp-surface-5"
              >
                {t('library.netbox.keepLocalBtn', 'Keep local')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  addCustomTemplate(netBoxConflict.incoming)
                  setNetBoxConflict(null)
                  await infoDialog(t('library.netbox.replacedTitle', 'Replaced with NetBox version'), {
                    body: t('library.netbox.replacedBody', 'The local version was replaced by the NetBox version.'),
                    tone: 'success',
                  })
                }}
                className="bg-amber-700 px-3 py-1 text-cp-base hover:bg-amber-600"
              >
                {t('common.overwrite', 'Overwrite')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNetBoxMergePair(netBoxConflict)
                  setNetBoxConflict(null)
                }}
                className="bg-cp-ok text-white px-3 py-1 text-cp-base hover:brightness-110"
              >
                {t('library.netbox.mergePortsBtn', 'Merge Ports')}
              </button>
            </div>
          </div>
        </div>
        </BodyPortal>
      )}

      <TemplateMergeDialog
        open={!!netBoxMergePair}
        localTemplate={netBoxMergePair?.existing ?? null}
        incomingTemplate={netBoxMergePair?.incoming ?? null}
        incomingLabel="NetBox"
        categoryOptions={existingCategoryOptions}
        initialCategory={netBoxMergePair?.incoming.category}
        onCancel={() => setNetBoxMergePair(null)}
        onConfirm={async (merged) => {
          addCustomTemplate(merged)
          setNetBoxMergePair(null)
          await infoDialog(t('library.netbox.mergeSavedTitle', 'Merge saved'), {
            body: t(
              'library.netbox.mergeSavedBody',
              'The merged version was saved in the library.',
            ),
            tone: 'success',
          })
        }}
      />
    </aside>
  )

  // v7.9.2 — Floating-Modus entfernt. Library ist fest gedockt.
  if (floating) {
    // #427 — Die Library ist das ERSTE Grid-Kind in App.tsx. Würde sie beim
    // Floaten ganz aus dem Fluss verschwinden (FloatingPanelShell = fixed),
    // rutschten alle nachfolgenden Grid-Kinder eine Spalte nach links und das
    // Canvas landete in der 0px-Splitter-Spalte (Breite 0). Darum hier ein
    // in-flow Platzhalter, der die (auf 0px gesetzte) Library-Spalte besetzt,
    // während das eigentliche Panel als Overlay schwebt.
    return (
      <>
        <div aria-hidden className="min-h-0" />
        <FloatingPanelShell
          title={
            <span className="text-cp-base font-semibold text-cp-text">
              {t('library.title', 'Library')}
            </span>
          }
          position={floatingPos}
          onMove={setFloatingPos}
          onDock={() => {
            setFloating(false)
            window.setTimeout(triggerCanvasFitView, 60)
          }}
          onPopout={() => openPanelPopout('library')}
          dockEdge="left"
          onResize={setLibraryWidth}
          width={libraryWidth}
        >
          {inner}
        </FloatingPanelShell>
      </>
    )
  }
  return inner
}

