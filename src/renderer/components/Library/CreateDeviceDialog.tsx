import { useMemo, useState, type ReactNode } from 'react'
import { ChevronRight, FileText, Globe, Plus, Search, Settings, Sparkles, Trash2, X } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import { Icon } from '../shared/Icon'
import { Spinner } from '../shared/Spinner'
import { Button } from '../shared/Button'
import { ModalShell } from '../shared/ModalShell'
import { CategorySelect } from '../shared/CategorySelect'
import { FotoPortErkennung } from './FotoPortErkennung'
import type { Foto } from '../../types/foto'
import { useProjectStore } from '../../store/projectStore'
import { useSettingsStore } from '../../store/settingsStore'
import { format, useTranslation } from '../../lib/i18n'
import { type PortGroupHint } from '../../lib/portSuggestions'
import { datenblattAusfuellen, felderAusfuellen, type AusfuellErgebnis } from '../../lib/felderAusfuellen'
import { cablePlannerApi, hasDesktopBridge } from '../../lib/bridge'
import {
  getAiProviderConfig,
  getApiKey,
  getSelectedAiProvider,
  setApiKey,
} from '../../lib/aiSuggestions'
import { ALL_CONNECTOR_TYPES } from '../../types/equipment'
import type { ConnectorType, EquipmentTemplate, Port } from '../../types/equipment'
import type { Karte, Kartenrahmen } from '../../types/kartenrahmen'
import { nextPlacementPosition } from '../../lib/library'
import { defaultGroup, richtungWechseln, templateFromGroups } from './libraryPanelHelpers'
import type { PortGroupDraft } from './libraryPanelHelpers'

const connectorOptions = ALL_CONNECTOR_TYPES

/** Feldstil des Dialogs: gross genug zum Treffen, Rundung nur ueber Tokens. */
const FELD =
  'w-full min-h-10 rounded-cp-control border border-cp-border bg-cp-surface-2 px-3 text-cp-base text-cp-text placeholder:text-cp-text-faint'
const FELD_KLEIN =
  'min-h-9 rounded-cp-s border border-cp-border bg-cp-surface-1 px-2 text-cp-sm text-cp-text'

export interface CreateDeviceSeed {
  /** Vorbelegter Name, z. B. vom Empty-Port-Drop (#225). */
  name?: string
  category?: string
  /** Canvas-Position, an der das Geraet landen soll (#225). */
  drop?: { x: number; y: number } | null
}

interface CreateDeviceDialogProps {
  seed: CreateDeviceSeed | null
  onClose: () => void
}

/**
 * Ports zu Gruppen zusammenfassen — der Rueckweg von `buildPorts` (#858).
 *
 * Der Dialog rechnet in Gruppen („4x BNC In"), eine Vorlage traegt einzelne
 * Ports. Ohne diese Umrechnung stuenden nach dem Uebernehmen acht Zeilen da,
 * die der Nutzer von Hand zusammenfassen muesste — genau die Arbeit, die ihm
 * die Vorlage abnehmen soll.
 *
 * Gruppiert wird nach Richtung, Steckertyp und dem Namen OHNE laufende
 * Nummer: „SDI In 1" und „SDI In 2" sind dieselbe Gruppe, „SDI In" und
 * „SDI Thru" nicht. Die Reihenfolge bleibt die der Vorlage — eine Map
 * behaelt ihre Einfuegereihenfolge, und eine alphabetische Sortierung
 * verschoebe die Anschluesse gegenueber dem Geraet.
 */
const portsZuGruppen = (ports: Port[], direction: 'in' | 'out'): PortGroupDraft[] => {
  const gruppen = new Map<string, PortGroupDraft>()
  for (const port of ports) {
    // `connectorType` ist das gepflegte Feld; `type` ist der Altbestand und
    // eine freie Zeichenkette. Was dort nicht auf der Steckerliste steht,
    // wird nicht geraten, sondern `Custom` — genau die Angabe, die es ist.
    const roh = port.connectorType ?? port.type
    const connectorType: ConnectorType = ALL_CONNECTOR_TYPES.includes(roh as ConnectorType)
      ? (roh as ConnectorType)
      : 'Custom'
    // Die laufende Nummer am Ende faellt weg, der Rest ist der Gruppenname.
    const label =
      port.name.replace(/\s+\d+$/, '').trim() || (direction === 'in' ? 'Input' : 'Output')
    const key = `${connectorType}|${label}`
    const vorhanden = gruppen.get(key)
    if (vorhanden) vorhanden.count = Number(vorhanden.count) + 1
    else gruppen.set(key, { id: uuidv4(), direction, count: 1, connectorType, label })
  }
  return [...gruppen.values()]
}

/**
 * Ein aufklappbarer Abschnitt. Eigener Zustand statt `<details>`, weil der
 * Dialog ihn von aussen oeffnet: nach einer Vorlage oder einem Ausfuellen
 * stehen Ports da, und die sollen sichtbar sein, ohne dass man sie sucht.
 */
const Abschnitt = ({
  titel,
  zusatz,
  offen,
  onToggle,
  children,
}: {
  titel: string
  zusatz?: ReactNode
  offen: boolean
  onToggle: () => void
  children: ReactNode
}) => (
  <section className="rounded-cp-card bg-cp-surface-2">
    <button
      type="button"
      aria-expanded={offen}
      onClick={onToggle}
      className="flex min-h-11 w-full items-center gap-2 rounded-cp-card px-3 text-left text-cp-base font-semibold text-cp-text hover:bg-cp-surface-3"
    >
      <Icon
        icon={ChevronRight}
        size="sm"
        className={`shrink-0 text-cp-text-muted transition-transform ${offen ? 'rotate-90' : ''}`}
      />
      <span className="flex-1">{titel}</span>
      {zusatz && <span className="text-cp-xs font-normal text-cp-text-muted">{zusatz}</span>}
    </button>
    {offen && <div className="space-y-2 px-3 pb-3">{children}</div>}
  </section>
)

/** Zahlenfeld mit Beschriftung; leer bleibt leer (kein Pflichtfeld). */
const ZahlFeld = ({
  label,
  value,
  onChange,
  placeholder,
  step = 1,
}: {
  label: string
  value: number | ''
  onChange: (v: number | '') => void
  placeholder?: string
  step?: number
}) => (
  <label className="flex items-center gap-2">
    <span className="w-44 text-cp-text-muted">{label}</span>
    <input
      type="number"
      min={0}
      step={step}
      value={value}
      onChange={(event) => onChange(event.target.value ? Number(event.target.value) : '')}
      placeholder={placeholder}
      className={`${FELD_KLEIN} w-24 tabular-nums`}
    />
  </label>
)

/**
 * Dialog „Geraet anlegen" (#1383).
 *
 * Vorher stand er inline in `LibraryPanel` und zeigte alles auf einmal:
 * Name, Kategorie, Rack, Foto, Ausfuellen, Port-Gruppen, vier Knoepfe. Wer
 * nur schnell ein Geraet haben wollte, sah ein Formular.
 *
 * Jetzt zuerst die Suche: das Namensfeld sucht in der Bibliothek, ein Treffer
 * fuellt alles. Sichtbar bleiben nur Name und Kategorie; Ports, Ausfuellen
 * und Rack klappen auf. Kein Feld ist Pflicht — „Speichern + Platzieren" mit
 * leerem Namen legt ein „Neues Geraet" an.
 *
 * Gemountet wird er nur, solange er offen ist. Damit ist jeder Entwurf beim
 * naechsten Oeffnen weg, ohne dass ein Reset jedes Feld kennen muss.
 */
export const CreateDeviceDialog = ({ seed, onClose }: CreateDeviceDialogProps) => {
  const t = useTranslation()
  const addEquipment = useProjectStore((state) => state.addEquipment)
  const equipmentCount = useProjectStore((state) => state.project.equipment.length)
  const equipmentItems = useProjectStore((state) => state.project.equipment)
  const customLibrary = useProjectStore((state) => state.customLibrary)
  const addCustomTemplate = useProjectStore((state) => state.addCustomTemplate)
  const addKnownCategories = useProjectStore((state) => state.addKnownCategories)

  const [name, setName] = useState(seed?.name ?? '')
  // #1039 — Vorgabe 'Other', nie 'Cameras'.
  const [category, setCategory] = useState(seed?.category || 'Other')
  const [isRackDeviceDraft, setIsRackDeviceDraft] = useState(false)
  const [rackUnitsDraft, setRackUnitsDraft] = useState<number | ''>('')
  // 2026-09-28 — ohne Vorgabe-Gruppen. Ports kommen, wenn sie bekannt sind —
  // oder durch ein Kabel, das auf das Geraet gezogen wird.
  const [groups, setGroups] = useState<PortGroupDraft[]>([])
  const [fotosBehalten, setFotosBehalten] = useState<Foto[]>([])
  const [ausfuellLaeuft, setAusfuellLaeuft] = useState(false)
  // Die Quelle kommt aus den Einstellungen und nicht aus einem Knopf daneben (#858).
  const ausfuellQuelle = useSettingsStore((s) => s.ausfuellQuelle)
  /** #858 — welche Vorlage uebernommen wurde: steht als Beleg unter dem
   *  Namen und schaltet die Trefferliste ab. */
  const [presetName, setPresetName] = useState<string | null>(null)
  const [suggestError, setSuggestError] = useState('')
  const [suggestInfo, setSuggestInfo] = useState('')
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false)
  const [aiKeyDraft, setAiKeyDraft] = useState('')
  const [portsOffen, setPortsOffen] = useState(false)
  const [ausfuellenOffen, setAusfuellenOffen] = useState(false)
  const [rackOffen, setRackOffen] = useState(false)
  // #1393 — eigener Kartenrahmen oder eigene Karte. Leer heisst „kein Wert", nie geraten.
  const [kartenArt, setKartenArt] = useState<'keine' | 'rahmen' | 'karte'>('keine')
  const [kartenOffen, setKartenOffen] = useState(false)
  const [rahmenSlots, setRahmenSlots] = useState<number | ''>('')
  const [rahmenBudgetW, setRahmenBudgetW] = useState<number | ''>('')
  const [rahmenSlotW, setRahmenSlotW] = useState<number | ''>('')
  const [kartenFamilie, setKartenFamilie] = useState('')
  const [kartenBreite, setKartenBreite] = useState<number | ''>('')
  const [kartenLeistungW, setKartenLeistungW] = useState<number | ''>('')
  /**
   * Woher die aktuellen Port-Gruppen stammen — und der Beleg dazu. Keiner der
   * Wege (KI, Web, Vorlage, Foto) ist ein Datenblatt; bei einer Vorlage erbt
   * jedes spaetere Geraet die geratenen Ports, deshalb wandert der Beleg mit.
   */
  const [groupsOrigin, setGroupsOrigin] = useState<string | null>(null)

  const nextPosition = useMemo(
    () => nextPlacementPosition(equipmentCount, equipmentItems),
    [equipmentCount, equipmentItems],
  )

  /**
   * Die Vorlagen, aus denen man beim Anlegen abschreiben kann (#858).
   *
   * Die Liste IST die lokale Bibliothek — `runLibraryMigration` legt alle
   * Kataloge dort ab, also stehen die mitgelieferten Geraete und die eigenen
   * in derselben Aufzaehlung.
   */
  const presetTreffer = useMemo(() => {
    // #955 — das NAMENSFELD ist die Suche, kein zweites Feld. Wer von Hand
    // anlegt, tippt weiter und die Liste verschwindet mit dem ersten Zeichen,
    // das nicht mehr passt. Nach der Uebernahme ist die Liste weg.
    const q = name.trim().toLowerCase()
    if (q.length < 2 || presetName) return []
    return customLibrary
      .filter(
        (tpl) =>
          tpl.name.toLowerCase().includes(q) || (tpl.category ?? '').toLowerCase().includes(q),
      )
      .slice(0, 6)
  }, [customLibrary, name, presetName])

  /**
   * Eine Vorlage in die Felder des Dialogs schreiben.
   *
   * Ports werden zu GRUPPEN zusammengefasst (`portsZuGruppen`). Der NAME
   * bekommt einen Zusatz: `addCustomTemplate` schreibt nach Name, ohne Zusatz
   * waere das Original still ueberschrieben.
   */
  const presetUebernehmen = (tpl: EquipmentTemplate) => {
    setName(`${tpl.name} ${t('library.create.preset.suffix', '(copy)')}`)
    setCategory(tpl.category ?? 'Other')
    setIsRackDeviceDraft(!!tpl.isRackDevice)
    setRackUnitsDraft(tpl.isRackDevice ? (tpl.rackUnits ?? 1) : '')
    setGroups([...portsZuGruppen(tpl.inputs, 'in'), ...portsZuGruppen(tpl.outputs, 'out')])
    // Die Herkunft der Ports wandert MIT.
    setGroupsOrigin(
      format(t('library.origin.preset', 'Copied from the library entry "{name}"'), { name: tpl.name }),
    )
    setPresetName(tpl.name)
    setSuggestError('')
    setSuggestInfo('')
    setPortsOffen(true)
    setRackOffen(!!tpl.isRackDevice)
    // Rahmen oder Karte mit abschreiben; gesteckte Karten bleiben ausserhalb der Vorlage.
    const r = tpl.kartenrahmen
    const k = tpl.karte
    setKartenArt(r ? 'rahmen' : k ? 'karte' : 'keine')
    setKartenOffen(!!(r || k))
    setRahmenSlots(r?.slots ?? '')
    setRahmenBudgetW(r?.budgetW ?? '')
    setRahmenSlotW(r?.slotLeistungW ?? '')
    setKartenFamilie(r?.familie ?? k?.familie ?? '')
    setKartenBreite(k?.slotBreite ?? '')
    setKartenLeistungW(k?.leistungW ?? '')
  }

  /** Die Vorlage wieder loswerden: zurueck zum leeren Entwurf. */
  const presetVerwerfen = () => {
    setName('')
    setCategory('Other')
    setIsRackDeviceDraft(false)
    setRackUnitsDraft('')
    setGroups([])
    setGroupsOrigin(null)
    setPresetName(null)
    setSuggestError('')
    setSuggestInfo('')
    setKartenArt('keine')
    setRahmenSlots('')
    setRahmenBudgetW('')
    setRahmenSlotW('')
    setKartenFamilie('')
    setKartenBreite('')
    setKartenLeistungW('')
  }

  const hintsToLocalDrafts = (hints: PortGroupHint[]): PortGroupDraft[] =>
    hints.map((h) => ({
      id: uuidv4(),
      direction: h.direction,
      count: h.count,
      connectorType: h.connectorType,
      label: h.label,
    }))

  /** Treffer der Websuche, der KI oder eines Datenblatts in die Gruppen uebernehmen. */
  const ergebnisUebernehmen = (ergebnis: AusfuellErgebnis) => {
    if (ergebnis.hints.length === 0) {
      setSuggestError(
        ergebnis.quelle === 'ki'
          ? t('library.suggest.ai.noPorts', 'The model returned no ports.')
          : ergebnis.schnipsel
            ? format(
                t(
                  'library.suggest.web.noPlugs',
                  'No connectors detected in the {source} snippet. Refine manufacturer + model.',
                ),
                { source: ergebnis.fundstelle ?? 'web' },
              )
            : ergebnis.eingeschraenkt
              ? t(
                  'library.suggest.web.browserOnly',
                  'The full web search only runs in the desktop app. In the browser only Wikipedia is asked - upload a datasheet or use the AI source instead.',
                )
              : t('library.suggest.web.noHit', 'No hit on the web. Refine manufacturer + model.'),
      )
      return
    }
    setGroups(hintsToLocalDrafts(ergebnis.hints))
    setPortsOffen(true)
    if (ergebnis.quelle === 'ki') {
      setGroupsOrigin(
        ergebnis.fundstelle
          ? format(t('library.origin.aiDatasheet', 'AI reading of {source} — check against the datasheet'), {
              source: ergebnis.fundstelle,
            })
          : t('library.origin.ai', 'AI suggestion with web search — check against the datasheet'),
      )
      setSuggestInfo(
        format(t('library.suggest.ai.ok', '{n} port group(s) accepted from {provider}.'), {
          n: ergebnis.hints.length,
          provider: getAiProviderConfig(getSelectedAiProvider()).label,
        }),
      )
    } else {
      // Der Web-Weg bringt Fundstelle UND Schnipsel mit; der Schnipsel macht
      // die Angabe nachpruefbar und wird gekuerzt aufbewahrt.
      setGroupsOrigin(
        format(
          t('library.origin.web', 'Derived from {source} (connectors counted in the text): "{snippet}"'),
          {
            source: ergebnis.fundstelle ?? 'web',
            snippet: (ergebnis.schnipsel ?? '').replace(/\s+/g, ' ').trim().slice(0, 160),
          },
        ),
      )
      setSuggestInfo(
        format(t('library.suggest.web.ok', '{n} port group(s) accepted from {source}.'), {
          n: ergebnis.hints.length,
          source: ergebnis.fundstelle ?? 'web',
        }),
      )
    }
  }

  /** Datenblatt-Upload: PDF ueber den Hauptprozess (`unpdf`), HTML/Text direkt. */
  const handleDatenblatt = async (file: File) => {
    setSuggestError('')
    setSuggestInfo('')
    setAusfuellLaeuft(true)
    try {
      const istPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
      const text = istPdf
        ? await cablePlannerApi.webSearch.pdfText(new Uint8Array(await file.arrayBuffer()))
        : /\.html?$/i.test(file.name)
          ? (new DOMParser().parseFromString(await file.text(), 'text/html').body?.innerText ?? '')
          : await file.text()
      if (!text.trim()) {
        setSuggestError(
          istPdf && !hasDesktopBridge
            ? t('library.datasheet.desktopOnly', 'PDF datasheets can only be read in the desktop app.')
            : t('library.datasheet.noText', 'No text found in the datasheet (scanned image?).'),
        )
        return
      }
      ergebnisUebernehmen(await datenblattAusfuellen(text, file.name, name, category))
    } catch (err) {
      setSuggestError(
        err instanceof Error ? err.message : t('library.suggest.failed', 'Filling in failed.'),
      )
    } finally {
      setAusfuellLaeuft(false)
    }
  }

  /** DER EINE Ausfuellen-Knopf (#858); die Quelle steht in den Einstellungen. */
  const handleAusfuellen = async () => {
    setSuggestError('')
    setSuggestInfo('')
    // Der Schluessel des GEWAEHLTEN Anbieters (2026-09-28), nicht fest Gemini.
    // Gelesen statt gehalten: er kann sich aendern, waehrend der Dialog offen ist.
    if (ausfuellQuelle === 'ki' && !getApiKey(getSelectedAiProvider())) {
      setAiKeyDraft('')
      setAiSettingsOpen(true)
      setSuggestError(
        format(
          t(
            'library.suggest.ai.noKeyFor',
            'No API key for {provider}. Enter one, pick another provider in the settings, or switch the source to web search.',
          ),
          { provider: getAiProviderConfig(getSelectedAiProvider()).label },
        ),
      )
      return
    }
    setAusfuellLaeuft(true)
    try {
      const ergebnis = await felderAusfuellen(ausfuellQuelle, name, category)
      ergebnisUebernehmen(ergebnis)
    } catch (err) {
      setSuggestError(
        err instanceof Error ? err.message : t('library.suggest.failed', 'Filling in failed.'),
      )
    } finally {
      setAusfuellLaeuft(false)
    }
  }

  const updateGroup = (id: string, patch: Partial<PortGroupDraft>) => {
    setGroups((current) => current.map((group) => (group.id === id ? { ...group, ...patch } : group)))
  }

  const addGroup = (direction: 'in' | 'out') => {
    setGroups((current) => [...current, defaultGroup(direction)])
  }

  const removeGroup = (id: string) => {
    setGroups((current) => current.filter((group) => group.id !== id))
  }

  /**
   * Die Fotos aus der Port-Erkennung an das gerade platzierte Geraet haengen.
   * `addEquipment` vergibt die Id im Store; das neue Geraet ist das letzte.
   */
  const fotosAnsNeueGeraet = () => {
    if (fotosBehalten.length === 0) return
    const st = useProjectStore.getState()
    const neu = st.project.equipment.at(-1)
    if (!neu) return
    for (const f of fotosBehalten) st.addFoto({ ...f, zeigtAuf: { equipmentId: neu.id } })
  }

  const buildTemplate = (): EquipmentTemplate => {
    const basis = templateFromGroups({
      name: name.trim() || t('library.create.defaultName', 'New device'),
      category: category.trim() || 'Other',
      groups,
      rackUnits: isRackDeviceDraft ? (rackUnitsDraft === '' ? 1 : rackUnitsDraft) : undefined,
    })
    const { inputs, outputs } = basis
    const familie = kartenFamilie.trim()
    const rahmen: Kartenrahmen | undefined =
      kartenArt === 'rahmen'
        ? {
            slots: rahmenSlots === '' ? 1 : Math.max(1, Math.round(rahmenSlots)),
            ...(rahmenBudgetW !== '' ? { budgetW: rahmenBudgetW } : {}),
            ...(rahmenSlotW !== '' ? { slotLeistungW: rahmenSlotW } : {}),
            ...(familie ? { familie } : {}),
          }
        : undefined
    const karteDraft: Karte | undefined =
      kartenArt === 'karte'
        ? {
            ...(familie ? { familie } : {}),
            ...(kartenBreite !== '' ? { slotBreite: Math.max(1, Math.round(kartenBreite)) } : {}),
            ...(kartenLeistungW !== '' ? { leistungW: kartenLeistungW } : {}),
          }
        : undefined
    return {
      ...basis,
      ...(rahmen ? { kartenrahmen: rahmen } : {}),
      ...(karteDraft ? { karte: karteDraft } : {}),
      // Die Herkunft wandert in die Vorlage mit; festgehalten wird die
      // Port-Zahl, damit eine spaetere Aenderung den Beleg als ueberholt zeigt.
      ...(groupsOrigin && (inputs.length > 0 || outputs.length > 0)
        ? {
            specSource: {
              ...(inputs.length > 0
                ? { inputs: { value: `${inputs.length} In`, source: groupsOrigin } }
                : {}),
              ...(outputs.length > 0
                ? { outputs: { value: `${outputs.length} Out`, source: groupsOrigin } }
                : {}),
            },
          }
        : {}),
    }
  }

  const persistCategory = (template: EquipmentTemplate) => {
    const cat = template.category.trim()
    if (cat) addKnownCategories([cat])
  }

  const platzieren = (template: EquipmentTemplate) => {
    // #225 — nach einem Empty-Port-Drop an die Drop-Position, sonst springt es weg.
    const drop = seed?.drop
    addEquipment({ ...template, ...(drop ? { x: drop.x, y: drop.y } : nextPosition) })
    fotosAnsNeueGeraet()
    onClose()
  }

  const saveCustomToLibrary = () => {
    const template = buildTemplate()
    persistCategory(template)
    addCustomTemplate(template)
    onClose()
  }

  const saveCustomAndPlace = () => {
    const template = buildTemplate()
    persistCategory(template)
    addCustomTemplate(template)
    platzieren(template)
  }

  /**
   * Ein Geraet NUR fuer dieses Projekt — ohne Vorlage in der Bibliothek, also
   * auch ohne Upload an die Gemeinschaftsbibliothek. Fuer Leihgeraete,
   * Platzhalter und Einzelstuecke.
   */
  const placeOnly = () => {
    const template = buildTemplate()
    persistCategory(template)
    platzieren(template)
  }

  // Der Dialog haelt einen Entwurf: der Hintergrund-Klick fragt (B-44).
  const schutz = () => name.trim() !== '' || groups.length > 0

  const portZahl = groups.reduce((n, g) => n + (Number(g.count) || 0), 0)

  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="ghost" size="md" onClick={onClose}>
        {t('common.cancel', 'Cancel')}
      </Button>
      <Button
        size="md"
        onClick={placeOnly}
        title={t(
          'library.create.placeOnlyTitle',
          'Place the device in this project only: no template in the library, nothing is uploaded. Good for loan gear, placeholders and one-offs.',
        )}
      >
        {t('library.create.placeOnly', 'Place in project only')}
      </Button>
      <Button
        size="md"
        onClick={saveCustomToLibrary}
        title={t('library.create.saveTitle', 'Save to custom library for re-use')}
      >
        {t('library.create.save', 'Save to library')}
      </Button>
      <Button
        variant="primary"
        size="md"
        onClick={saveCustomAndPlace}
        title={t('library.create.savePlaceTitle', 'Save and drop one on the canvas')}
      >
        {t('library.create.savePlace', 'Save + place')}
      </Button>
    </div>
  )

  return (
    <ModalShell
      open
      onClose={onClose}
      title={t('library.create.title', 'Create your own device')}
      maxWidth="3xl"
      footer={footer}
      schutz={schutz}
      frage={t('library.closeUnsaved', 'Cancel creating and discard your input?')}
    >
      <div className="space-y-3 text-cp-sm">
        {/* 1 — Suche zuerst. Das Namensfeld sucht in der Bibliothek (#955). */}
        <div>
          <label htmlFor="cp-create-name" className="mb-1 block font-medium text-cp-text-secondary">
            {t('library.create.searchLabel', 'Name — or search the library')}
          </label>
          <div className="relative">
            <Icon
              icon={Search}
              size="sm"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cp-text-muted"
            />
            <input
              id="cp-create-name"
              // Der schnelle Weg: Name tippen, anlegen. Alles andere darf fehlen.
              data-autofocus
              value={name}
              placeholder={t('library.create.searchPlaceholder', 'e.g. ATEM, PTZ, Videohub …')}
              onChange={(event) => setName(event.target.value)}
              className={`${FELD} min-h-12 pl-10 text-cp-lg`}
            />
          </div>
          {presetTreffer.length > 0 && (
            <ul
              aria-label={t('library.create.preset.list', 'Matching library devices')}
              className="mt-2 space-y-1"
            >
              {presetTreffer.map((tpl) => (
                <li key={`${tpl.category}-${tpl.name}`}>
                  <button
                    type="button"
                    onClick={() => presetUebernehmen(tpl)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-cp-control bg-cp-surface-2 px-3 py-1.5 text-left hover:bg-cp-surface-3"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-cp-text">{tpl.name}</span>
                      <span className="block text-cp-xs text-cp-text-muted">
                        {format(t('library.create.preset.ports', '{cat} · {in} in / {out} out'), {
                          cat: tpl.category ?? '—',
                          in: tpl.inputs.length,
                          out: tpl.outputs.length,
                        })}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-cp-full bg-cp-accent-soft px-3 py-1 text-cp-xs font-medium text-cp-text-bright">
                      {t('library.create.preset.use', 'Use as template')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {presetName && (
            <div className="mt-2 flex items-center gap-2 rounded-cp-control bg-cp-surface-2 px-3 py-1.5 text-cp-xs text-emerald-300">
              <span className="flex-1">
                {format(t('library.create.preset.taken', 'Fields taken from "{name}". Adjust what differs.'), {
                  name: presetName,
                })}
              </span>
              <button
                type="button"
                onClick={presetVerwerfen}
                className="inline-flex h-8 w-8 items-center justify-center rounded-cp-full text-cp-text-muted hover:bg-cp-surface-3 hover:text-cp-text"
                aria-label={t('library.create.preset.clear', 'Start without template')}
                title={t('library.create.preset.clear', 'Start without template')}
              >
                <Icon icon={X} size="sm" />
              </button>
            </div>
          )}
        </div>

        {/* 2 — Kategorie: das einzige weitere sichtbare Feld. */}
        <label className="block">
          <span className="mb-1 block font-medium text-cp-text-secondary">
            {t('library.create.category', 'Category')}
          </span>
          <CategorySelect value={category} onChange={setCategory} className={FELD} />
        </label>

        {/* 3 — der Rest klappt auf. */}
        <Abschnitt
          titel={t('library.create.portGroups', 'Port groups')}
          zusatz={
            groups.length > 0
              ? format(t('library.create.portCount', '{n} ports'), { n: portZahl })
              : t('library.create.portsLater', 'optional — also later')
          }
          offen={portsOffen}
          onToggle={() => setPortsOffen((v) => !v)}
        >
          {groups.map((group) => (
            <div
              key={group.id}
              className="grid grid-cols-[minmax(0,6rem)_4.5rem_minmax(0,1fr)] items-center gap-2 rounded-cp-control bg-cp-surface-1 p-2 sm:grid-cols-[6rem_4.5rem_minmax(0,1fr)_minmax(0,1fr)_2.25rem]"
            >
              <select
                aria-label={t('library.create.direction', 'Direction')}
                value={group.direction}
                onChange={(event) =>
                  // #832 — die Vorgabe-Beschriftung folgt der Richtung.
                  updateGroup(group.id, richtungWechseln(group, event.target.value as 'in' | 'out'))
                }
                className={FELD_KLEIN}
              >
                <option value="in">{t('library.create.directionInput', 'Input')}</option>
                <option value="out">{t('library.create.directionOutput', 'Output')}</option>
              </select>
              <input
                type="number"
                min={1}
                aria-label={t('library.create.count', 'Count')}
                value={group.count}
                onChange={(event) => {
                  // #832 — ein leeres Feld BLEIBT leer (`Number('')` waere 0).
                  const roh = event.target.value
                  if (roh === '') {
                    updateGroup(group.id, { count: '' })
                    return
                  }
                  const n = Math.floor(Number(roh))
                  if (!Number.isFinite(n)) return
                  updateGroup(group.id, { count: Math.max(0, n) })
                }}
                className={`${FELD_KLEIN} tabular-nums`}
              />
              <select
                aria-label={t('library.create.connector', 'Connector')}
                value={group.connectorType}
                onChange={(event) =>
                  updateGroup(group.id, { connectorType: event.target.value as ConnectorType })
                }
                className={FELD_KLEIN}
              >
                {connectorOptions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <input
                value={group.label}
                aria-label={t('library.create.groupLabelPrefix', 'Label prefix')}
                onChange={(event) => updateGroup(group.id, { label: event.target.value })}
                placeholder={t('library.create.groupLabelPrefix', 'Label prefix')}
                className={`${FELD_KLEIN} col-span-2 sm:col-span-1`}
              />
              <button
                type="button"
                onClick={() => removeGroup(group.id)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-cp-full text-cp-text-muted hover:bg-cp-surface-3 hover:text-cp-danger"
                aria-label={t('library.create.removeGroup', 'Remove group')}
                title={t('library.create.removeGroup', 'Remove group')}
              >
                <Icon icon={Trash2} size="sm" />
              </button>
            </div>
          ))}
          {groups.length === 0 && (
            <p className="text-cp-xs text-cp-text-muted">
              {t(
                'library.create.noPortGroups',
                'No ports yet — that is fine. Add them now or later; a cable dropped onto the device adds one.',
              )}
            </p>
          )}
          {/* #832 — eine Gruppe ohne Anzahl verschwindet beim Speichern lautlos. */}
          {groups.some((g) => g.count === '' || g.count === 0) && (
            <p className="text-cp-xs text-amber-300">
              {t('library.create.emptyCount', 'A group has no count — it will produce no ports.')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="md" leftIcon={Plus} onClick={() => addGroup('in')}>
              {t('library.create.addInput', 'Inputs')}
            </Button>
            <Button size="md" leftIcon={Plus} onClick={() => addGroup('out')}>
              {t('library.create.addOutput', 'Outputs')}
            </Button>
          </div>
        </Abschnitt>

        <Abschnitt
          titel={t('library.create.fillSection', 'Fill in ports automatically')}
          zusatz={t('library.create.fillSectionHint', 'web, AI, datasheet or photo')}
          offen={ausfuellenOffen}
          onToggle={() => setAusfuellenOffen((v) => !v)}
        >
          {/* EIN Knopf (#858); die Quelle steht in den Einstellungen und wird
              hier nur GENANNT, damit niemand raten muss, wen er fragt. */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="md"
              disabled={ausfuellLaeuft}
              onClick={handleAusfuellen}
              title={t('library.create.fill.title', 'Fill the port groups in from the source chosen in the settings')}
            >
              {ausfuellLaeuft ? (
                <span className="inline-flex items-center gap-1.5">
                  <Spinner size="xs" /> {t('library.create.fill.busy', 'Filling in…')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <Icon icon={ausfuellQuelle === 'ki' ? Sparkles : Globe} size="sm" />
                  {t('library.create.fill', 'Fill in')}
                </span>
              )}
            </Button>
            <label
              className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-cp-control bg-cp-accent-soft px-4 text-cp-sm font-medium text-cp-text-bright hover:bg-cp-surface-4 ${ausfuellLaeuft ? 'pointer-events-none opacity-50' : ''}`}
              title={t('library.datasheet.title', 'Read the port groups from a datasheet (PDF, HTML or text)')}
            >
              <Icon icon={FileText} size="sm" />
              {t('library.datasheet.upload', 'Datasheet…')}
              <input
                type="file"
                accept=".pdf,.html,.htm,.txt,application/pdf,text/html,text/plain"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void handleDatenblatt(file)
                }}
              />
            </label>
            <span className="text-cp-xs text-cp-text-muted">
              {ausfuellQuelle === 'ki'
                ? t('library.create.fill.fromAi', 'from the AI model — needs an API key')
                : t('library.create.fill.fromWeb', 'from a web search — no API key needed')}
            </span>
          </div>
          {suggestError && <p className="text-cp-xs text-amber-300">{suggestError}</p>}
          {suggestInfo && <p className="text-cp-xs text-emerald-300">{suggestInfo}</p>}

          <FotoPortErkennung
            name={name}
            vokabular={connectorOptions}
            onFotosBehalten={setFotosBehalten}
            onKatalogPlatzieren={platzieren}
            onUebernehmen={({ groups: erkannt, name: modellName, herkunft }) => {
              setGroups(erkannt)
              if (modellName) setName(modellName)
              setGroupsOrigin(herkunft)
              setPresetName(null)
              setSuggestError('')
              setPortsOffen(true)
              setSuggestInfo(
                format(t('library.photo.applied', '{n} port group(s) taken from the photo.'), { n: erkannt.length }),
              )
            }}
          />

          {/* Immer erreichbar: auch bei der Websuche der Weg zum API-Schluessel. */}
          <button
            type="button"
            onClick={() => {
              setAiKeyDraft(getApiKey(getSelectedAiProvider()))
              setAiSettingsOpen((v) => !v)
            }}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-cp-control px-2 text-cp-xs text-cp-text-muted hover:bg-cp-surface-3 hover:text-cp-text"
            title={t('library.create.aiSettings', 'AI settings')}
          >
            <Icon icon={Settings} size="xs" />
            {ausfuellQuelle === 'ki'
              ? t('library.create.aiSettingsLabel', 'AI settings')
              : t('library.create.aiKeyAdd', 'Add API key (AI)')}
          </button>

          {aiSettingsOpen && (
            <div className="space-y-2 rounded-cp-control bg-cp-surface-1 p-3 text-cp-xs">
              {/* Der NAME des Anbieters steht im Titel, nicht „Gemini". */}
              <div className="font-semibold text-cp-text-bright">
                {format(t('library.create.aiKey.labelFor', '{provider} API key'), {
                  provider: getAiProviderConfig(getSelectedAiProvider()).label,
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  value={aiKeyDraft}
                  onChange={(e) => setAiKeyDraft(e.target.value)}
                  placeholder={getAiProviderConfig(getSelectedAiProvider()).keyHint}
                  className={`${FELD_KLEIN} min-w-0 flex-1 font-mono`}
                />
                <Button variant="ghost" size="md" onClick={() => setAiSettingsOpen(false)}>
                  {t('common.cancel', 'Cancel')}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setApiKey(getSelectedAiProvider(), aiKeyDraft.trim())
                    setAiSettingsOpen(false)
                    setSuggestError('')
                  }}
                >
                  {t('common.save', 'Save')}
                </Button>
              </div>
              <div className="text-cp-text-muted">
                {t('library.create.aiKey.hintPrefix', 'Stored locally in localStorage only. Create a key at')}{' '}
                {/* Die Adresse gehoert dem gewaehlten Anbieter. */}
                <a
                  href={getAiProviderConfig(getSelectedAiProvider()).consoleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {new URL(getAiProviderConfig(getSelectedAiProvider()).consoleUrl).hostname}
                </a>{' '}
                {t('library.create.aiKey.hintSuffix', '.')}
              </div>
            </div>
          )}
        </Abschnitt>

        <Abschnitt
          titel={t('library.create.rackDevice', '19" rack device')}
          zusatz={
            isRackDeviceDraft
              ? format(t('library.create.rackUnits', '{n} U'), {
                  n: rackUnitsDraft === '' ? 1 : rackUnitsDraft,
                })
              : t('library.create.rackNo', 'no')
          }
          offen={rackOffen}
          onToggle={() => setRackOffen((v) => !v)}
        >
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={isRackDeviceDraft}
                onChange={(event) => setIsRackDeviceDraft(event.target.checked)}
              />
              <span>{t('library.create.isRack', 'Is a rack device')}</span>
            </label>
            {isRackDeviceDraft && (
              <label className="inline-flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={rackUnitsDraft}
                  onChange={(event) => setRackUnitsDraft(event.target.value ? Number(event.target.value) : '')}
                  placeholder="1"
                  className={`${FELD_KLEIN} w-20 tabular-nums`}
                />
                <span className="text-cp-text-muted">{t('library.create.hePlaceholder', 'U')}</span>
              </label>
            )}
          </div>
        </Abschnitt>

        <Abschnitt
          titel={t('library.create.cards', 'Card frame or plug-in card')}
          zusatz={
            kartenArt === 'rahmen'
              ? t('library.create.cards.frame', 'frame')
              : kartenArt === 'karte'
                ? t('library.create.cards.card', 'card')
                : t('library.create.cards.none', 'no')
          }
          offen={kartenOffen}
          onToggle={() => setKartenOffen((v) => !v)}
        >
          <div
            className="flex flex-wrap items-center gap-3"
            role="radiogroup"
            aria-label={t('library.create.cards', 'Card frame or plug-in card')}
          >
            {(['keine', 'rahmen', 'karte'] as const).map((art) => (
              <label key={art} className="inline-flex min-h-9 items-center gap-2">
                <input
                  type="radio"
                  name="kartenArt"
                  className="h-4 w-4"
                  checked={kartenArt === art}
                  onChange={() => setKartenArt(art)}
                />
                <span>
                  {art === 'keine'
                    ? t('library.create.cards.neither', 'Neither')
                    : art === 'rahmen'
                      ? t('library.create.cards.isFrame', 'Card frame')
                      : t('library.create.cards.isCard', 'Plug-in card')}
                </span>
              </label>
            ))}
          </div>
          {kartenArt === 'rahmen' && (
            <div className="space-y-2">
              <ZahlFeld label={t('library.create.cards.slots', 'Slots')} value={rahmenSlots} onChange={setRahmenSlots} placeholder="20" />
              <ZahlFeld label={t('library.create.cards.budget', 'Card power, total (W)')} value={rahmenBudgetW} onChange={setRahmenBudgetW} step={0.1} />
              <ZahlFeld label={t('library.create.cards.slotPower', 'Power limit per slot (W)')} value={rahmenSlotW} onChange={setRahmenSlotW} step={0.1} />
            </div>
          )}
          {kartenArt === 'karte' && (
            <div className="space-y-2">
              <ZahlFeld label={t('library.create.cards.width', 'Slots taken')} value={kartenBreite} onChange={setKartenBreite} placeholder="1" />
              <ZahlFeld label={t('library.create.cards.power', 'Power draw (W)')} value={kartenLeistungW} onChange={setKartenLeistungW} step={0.1} />
            </div>
          )}
          {kartenArt !== 'keine' && (
            <label className="flex items-center gap-2">
              <span className="w-44 text-cp-text-muted">{t('library.create.cards.family', 'Card system')}</span>
              <input
                value={kartenFamilie}
                onChange={(event) => setKartenFamilie(event.target.value)}
                placeholder="openGear"
                className={`${FELD_KLEIN} w-40`}
              />
            </label>
          )}
          <p className="text-cp-xs text-cp-text-muted">
            {t(
              'library.create.cards.hint',
              'Only cards of the same card system fit a frame. All fields are optional; leave a value empty if the datasheet does not give it.',
            )}
          </p>
        </Abschnitt>
      </div>
    </ModalShell>
  )
}
