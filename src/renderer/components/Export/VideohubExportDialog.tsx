import { useEffect, useMemo, useRef, useState } from 'react'
import { X, SlidersHorizontal, List, Link, Wand2, ClipboardList, Search, Lock, Download, Loader2, Upload, Tag, ChevronDown, ChevronRight, RotateCcw, Grid3x3} from 'lucide-react'
import { Icon } from '../shared/Icon'
import { useProjectStore } from '../../store/projectStore'
import {
  emptyVideohubRouting,
  legacySalvoKey,
  mergeLegacySalvos,
  routingDifferences,
} from '../../lib/videohubRouting'
import type { Port, VideohubSalvo } from '../../types/equipment'
import { useTranslation, format as fmt } from '../../lib/i18n'
import { videohubPresetForDevice } from '../../lib/deviceKind'
import { downloadBlob } from '../../lib/downloadBlob'
import { exportDeviceConfig } from '../../lib/deviceConfigExport'
import { buildExportFilenameWithSuffix } from '../../lib/exportFilename'
import { buildVideohubControlLabelsPdf } from '../../lib/exportVideohubLabels'
import {
  buildVideohubLabelTxt,
  buildVideohubRoutingDump,
  buildVideohubRoutingCommand,
  buildVideohubInputLabelsCommand,
  buildVideohubOutputLabelsCommand,
  parseVideohubLabelsTxt,
  videohubPresets,
} from '../../lib/exportVideohub'
import { pickTextFile } from '../../lib/pickFile'
import { infoDialog } from '../../lib/infoDialog'
import { VideohubRoutingMatrix } from './VideohubRoutingMatrix'
import { VideohubRoutingList } from './VideohubRoutingList'
import { VideohubQuickPatch } from './VideohubQuickPatch'
import { quickPatchCommand, quickPatchUnbestaetigt } from '../../lib/videohubQuickPatch'
import { cablePlannerApi, hasDesktopBridge, type VideohubState } from '../../lib/bridge'
import { portDisplayLabel } from '../../lib/portLabel'
import { roleLabelsByPort } from '../../lib/labelDerivation'
import { isWithinDistance } from '../../lib/levenshtein'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { promptDialog } from '../../lib/promptDialog'
import {
  changeoverTable,
  salvoById,
  salvoChanges,
  salvoFindings,
  salvoTable,
  type PortLabels,
} from '../../lib/salvoSheet'
import { toCsv } from '../../lib/csv'
import { useBackdropClose } from '../../hooks/useBackdropClose'
import { NumberInput } from '../shared/NumberInput'
import { satzText } from '../../lib/satz'
import { BodyPortal } from '../shared/BodyPortal'

// #237 — Stop-Words die im Smart-Routing nicht zum Score beitragen.
// "out"/"in" matched sonst auf praktisch jeden Port-Namen weil beide
// Seiten so heissen; "pgm"/"pvw" matchen ATEM-Outputs faelschlich
// gegen alles was den String enthaelt (z.B. "Program Monitor").
// Hardware-Standard-Token kommen weg weil die nichts ueber das
// _Routing_ aussagen — z.B. ein SDI-Cam-Output und ein SDI-Hub-Output
// haben "sdi" gemeinsam ohne dass sie verbunden sein muessen.
const SMART_ROUTING_STOP_WORDS = new Set<string>([
  'out',
  'output',
  'in',
  'input',
  'video',
  'audio',
  'signal',
  'port',
  'sdi',
  'hdmi',
  'bnc',
  'rj45',
  'xlr',
  'fiber',
  'pgm',
  'pvw',
  'program',
  'preview',
])

interface Props {
  onClose: () => void
  preselectedDeviceId?: string
  initialShowMatrix?: boolean
}

type Format = 'labels' | 'routing'
type SendStatus = 'idle' | 'sending' | 'ok' | 'error'

const buildDefaultRouting = (totalIn: number, totalOut: number): Record<number, number> => {
  const r: Record<number, number> = {}
  for (let i = 0; i < totalOut; i++) r[i] = i < totalIn ? i : 0
  return r
}

/**
 * BEDARF 121 — der Umbau-Zettel.
 *
 *   > A printed paper sheet of routes is RE-KEYED INTO A 40x40 VIDEOHUB
 *   > BEFORE EVERY CHANGEOVER.
 *
 * Belegt an `bitfocus/companion-module-bmd-videohub#9` (2020-10, weiterhin
 * offen): „I have a paper sheet of routes for our BMD 40x40 that I need to
 * manually enter before each change over" — eine Halle, die zwischen Baseball
 * und Softball wechselt.
 *
 * Der volle Zustand steht als eigenes Blatt daneben; er ist der Zettel, den
 * es heute schon gibt. Der NEUE Zettel ist der Unterschied: wer vierzig
 * Zeilen abtippt, tippt achtunddreissig davon unveraendert ab.
 */
const ChangeoverSheet = ({
  salvos,
  labels,
  deviceName,
  onLog,
}: {
  salvos: VideohubSalvo[]
  labels: PortLabels
  deviceName: string
  onLog: (text: string, ok?: boolean) => void
}) => {
  const t = useTranslation()
  const [vonId, setVonId] = useState<string>('')
  const [nachId, setNachId] = useState<string>('')

  const von = salvoById(salvos, vonId)
  const nach = salvoById(salvos, nachId)
  const aenderungen = useMemo(
    () => (von && nach ? salvoChanges(von.routing, nach.routing) : []),
    [von, nach],
  )
  const befunde = useMemo(() => salvoFindings(salvos), [salvos])

  const ladeCsv = (suffix: string, table: { headers: string[]; rows: unknown[][] }) => {
    downloadBlob(
      buildExportFilenameWithSuffix(deviceName, suffix, 'csv'),
      toCsv(table.headers, table.rows as never),
      'text/csv;charset=utf-8',
    )
    onLog(`${suffix} als CSV geladen`)
  }

  const selCls =
    'rounded border border-cyan-800/60 bg-cyan-950/40 px-1 py-0.5 text-cp-xs text-cyan-100'

  return (
    <div className="mb-2 border border-cyan-800/40 bg-cp-surface-2/40 p-2">
      <div className="mb-1 flex flex-wrap items-center gap-1 text-cp-xs">
        <span className="text-cyan-300">{t('salvo.changeover', 'Changeover from')}</span>
        <select value={vonId} onChange={(e) => setVonId(e.target.value)} className={selCls}>
          <option value="">{t('salvo.pick', '\u2014 pick a set \u2014')}</option>
          {salvos.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <span className="text-cyan-300">{t('salvo.to', 'to')}</span>
        <select value={nachId} onChange={(e) => setNachId(e.target.value)} className={selCls}>
          <option value="">{t('salvo.pick', '\u2014 pick a set \u2014')}</option>
          {salvos.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {von && nach && (
          <button
            type="button"
            onClick={() =>
              ladeCsv('umbau', changeoverTable(von.routing, nach.routing, labels))
            }
            className="ml-auto bg-cyan-700 px-2 py-0.5 text-white hover:bg-cyan-600"
          >
            <Icon icon={Download} size="xs" className="mr-1 inline-block align-text-bottom" />
            {t('salvo.exportChangeover', 'Changeover sheet')}
          </button>
        )}
        {nach && (
          <button
            type="button"
            onClick={() => ladeCsv('satz', salvoTable(nach.routing, labels))}
            className="border border-cyan-800/60 px-2 py-0.5 text-cyan-100 hover:bg-cyan-900/40"
          >
            <Icon icon={Download} size="xs" className="mr-1 inline-block align-text-bottom" />
            {t('salvo.exportFull', 'Full set')}
          </button>
        )}
      </div>

      {von && nach && (
        <div className="text-cp-xs">
          {aenderungen.length === 0 ? (
            /* Ein leeres Blatt ist hier eine ANTWORT und kein Fehler: die
               beiden Saetze sind gleich, es ist nichts umzustecken. */
            <span className="text-emerald-300">
              {t('salvo.noChange', 'No difference \u2014 nothing to re-patch for this changeover.')}
            </span>
          ) : (
            <span className="text-cyan-200">
              {fmt(
                t('salvo.changeCount', '{n} of {total} crosspoints change.'),
                { n: aenderungen.length, total: Object.keys(nach.routing).length },
              )}
            </span>
          )}
        </div>
      )}

      {befunde.length > 0 && (
        <ul className="mt-1 flex flex-col gap-0.5 text-cp-xs">
          {befunde.map((b, idx) => (
            <li
              key={`${b.kind}:${b.subject}:${idx}`}
              className={b.severity === 'error' ? 'text-red-400' : 'text-amber-300/90'}
            >
              {satzText(b.satz, t)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export const VideohubExportDialog = ({ onClose, preselectedDeviceId, initialShowMatrix }: Props) => {
  // Phase 3 der UI-Pruefung: Escape, Fokus-Falle und Fokus-Rueckgabe kommen
  // aus dem Haken statt aus eigenem Boilerplate. Der Dialog kennt kein
  // `open` — er wird bedingt gemountet —, also ist der erste Parameter `true`.
  const { panelRef, titleId, dialogProps } = useDialogA11y(true, onClose)
  const t = useTranslation()
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const updateEquipment = useProjectStore((s) => s.updateEquipment)
  const sourceIdentities = useProjectStore((s) => s.project.sourceIdentities)

  // B-28 — portId → Rollenname. Dieselbe Karte fuer JEDEN Ausgabeweg dieses
  // Dialogs: Vorschau, .txt-Download, Label-PDF, TCP-Push und die Tabelle in
  // der Oberflaeche. Vier davon standen vorher mit eigenem `portDisplayLabel`
  // da; genau so entsteht ein Weg, der die Rolle nicht kennt.
  const roleLabels = useMemo(
    () => roleLabelsByPort(equipment, cables, sourceIdentities ?? []),
    [equipment, cables, sourceIdentities],
  )
  const labelOf = (port: Port | undefined, fallback: string): string =>
    (port ? roleLabels.get(port.id) ?? portDisplayLabel(port) : '') || fallback
  const [deviceId, setDeviceId] = useState<string>(() => {
    if (preselectedDeviceId && equipment.some((e) => e.id === preselectedDeviceId)) {
      return preselectedDeviceId
    }
    // Default to the first device that looks like a Videohub
    const vh = equipment.find((e) => /videohub|crosspoint|crossbar|router/i.test(e.name))
    return vh?.id ?? equipment[0]?.id ?? ''
  })
  const [format, setFormat] = useState<Format>('routing')
  const initialDevice = equipment.find((e) => e.id === deviceId)
  // Gleicher Ausdruck wie initialDevice, nur unter dem Namen, den der Rest der
  // Datei nutzt. Frueher doppelt weiter unten definiert — was verhinderte, dass
  // Code oberhalb davon auf das Geraet zugreifen kann.
  const device = initialDevice
  // BEDARF 121 — die Beschriftungen fuer den Umbau-Zettel kommen aus
  // DERSELBEN Aufloesung wie Vorschau, .txt, Label-PDF und TCP-Push
  // (`labelOf`). Ein eigener `portDisplayLabel`-Aufruf waere der fuenfte Weg,
  // und genau so entsteht einer, der die Rolle nicht kennt.
  const portLabels: PortLabels = useMemo(
    () => ({
      inputs: (initialDevice?.inputs ?? []).map((p) => labelOf(p, '')),
      outputs: (initialDevice?.outputs ?? []).map((p) => labelOf(p, '')),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialDevice, roleLabels],
  )
  // Kein Raten: Geraetetyp-ID → expliziter Katalog-Preset-Key; sonst 'custom'
  // mit den echten BNC-Port-Zahlen des Geraets (siehe videohubPresetForDevice).
  const initialPreset = initialDevice
    ? videohubPresetForDevice(initialDevice)
    : { key: 'custom', customInputs: 16, customOutputs: 16 }
  const [presetKey, setPresetKey] = useState<string>(initialPreset.key)
  // #387 — Wenn presetKey === 'custom', steuern customInputs/customOutputs
  // die Routing-Matrix-Groesse statt den Preset-Werten.
  const [customInputs, setCustomInputs] = useState<number>(initialPreset.customInputs)
  const [customOutputs, setCustomOutputs] = useState<number>(initialPreset.customOutputs)
  const [friendlyName, setFriendlyName] = useState<string>('')
  // v7.9.128 — Default: Matrix offen. Vorher war's default zu — User
  // musste extra klicken, deshalb hat er die Salvos/Activity-Log-
  // Sektionen die unter dem Matrix-Toggle haengen nicht gesehen.
  const [showMatrix, setShowMatrix] = useState(initialShowMatrix ?? true)
  // v7.9.129 — Routing-View-Modus: Crosspoint-Matrix oder Listen-
  // Ansicht mit Dropdowns. User-Wunsch: "ergaenze zusaetzlich auch
  // diese dropdown moeglichkeit". Default = Matrix, persistiert in
  // sessionStorage damit Tab-Wechsel die Auswahl behaelt.
  // v7.9.131 — Achsen-Orientierung: wer ist links/oben?
  // 'outputs-rows' (Default): Outputs auf der vertikalen Achse, Inputs
  //                            auf der horizontalen — wie heute.
  // 'inputs-rows':            Inputs auf der vertikalen Achse, Outputs
  //                            auf der horizontalen.
  // Persistiert in sessionStorage; gilt fuer Matrix UND List.
  // ROUTING-DATEN bleiben gleich: routing[outputIdx] = inputIdx.
  // Wir aendern nur die visuelle Darstellung.
  const [axisOrientation, setAxisOrientation] = useState<'outputs-rows' | 'inputs-rows'>(() => {
    try {
      return sessionStorage.getItem('cable-planner.videohub.axis') === 'inputs-rows'
        ? 'inputs-rows'
        : 'outputs-rows'
    } catch {
      return 'outputs-rows'
    }
  })
  const toggleAxis = () => {
    const next = axisOrientation === 'outputs-rows' ? 'inputs-rows' : 'outputs-rows'
    setAxisOrientation(next)
    try {
      sessionStorage.setItem('cable-planner.videohub.axis', next)
    } catch {
      /* ignore */
    }
  }
  const [routingView, setRoutingView] = useState<'matrix' | 'list'>(() => {
    try {
      const raw = sessionStorage.getItem('cable-planner.videohub.routing-view')
      return raw === 'list' ? 'list' : 'matrix'
    } catch {
      return 'matrix'
    }
  })
  // v7.9.130 — Toggle "Verkabelung anzeigen". Wenn an (Default), wird
  // an jedes Input/Output-Label das angeschlossene Geraet aus den
  // Canvas-Kabeln angehaengt (z.B. "1 SDI In ← Sony PMW-F5").
  // Wenn aus, sieht der User nur die nackten Port-Namen — sinnvoll
  // wenn die Connection-Info schon redundant ist (Hub-Labels eh
  // gleich beschriftet) oder die Spalten zu voll werden.
  const [showConnections, setShowConnections] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('cable-planner.videohub.show-connections') !== 'off'
    } catch {
      return true
    }
  })
  const toggleShowConnections = () => {
    const next = !showConnections
    setShowConnections(next)
    try {
      sessionStorage.setItem(
        'cable-planner.videohub.show-connections',
        next ? 'on' : 'off',
      )
    } catch {
      /* ignore */
    }
  }
  // v7.9.130 — Zusatztoggle "Input-Label" (nur wirksam wenn Verkabelung
  // an). Wenn an: zeigt zusaetzlich den Port-Namen am angeschlossenen
  // Geraet, also "PortName ← DeviceName · DeviceInPort" statt nur
  // "PortName ← DeviceName". Hilft bei Geraeten mit vielen
  // gleichartigen Ports (z.B. ATEM-Outputs) das richtige zu finden.
  const [showConnectionPorts, setShowConnectionPorts] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('cable-planner.videohub.show-connection-ports') === 'on'
    } catch {
      return false
    }
  })
  const toggleShowConnectionPorts = () => {
    const next = !showConnectionPorts
    setShowConnectionPorts(next)
    try {
      sessionStorage.setItem(
        'cable-planner.videohub.show-connection-ports',
        next ? 'on' : 'off',
      )
    } catch {
      /* ignore */
    }
  }
  const setAndPersistRoutingView = (v: 'matrix' | 'list') => {
    setRoutingView(v)
    try {
      sessionStorage.setItem('cable-planner.videohub.routing-view', v)
    } catch {
      /* ignore */
    }
  }
  // ADR-001 / Inkrement 0 — das geplante Routing lebt im Projekt, nicht im
  // Dialog. Frueher war es reiner Komponenten-State und beim Schliessen weg,
  // weshalb exportVideohub.ts jeden Ausgang auf Eingang 0 setzen musste
  // ("the canvas has no routing data yet"). Gespeichertes gewinnt; ohne
  // gespeicherten Stand bleibt der Preset-Default.
  const [routing, setRouting] = useState<Record<number, number>>(() => {
    const stored = initialDevice?.videohubRouting?.planned
    if (stored && Object.keys(stored).length > 0) return { ...stored }
    if (initialPreset.key === 'custom') {
      return buildDefaultRouting(initialPreset.customInputs, initialPreset.customOutputs)
    }
    const p = videohubPresets.find((x) => x.key === initialPreset.key) ?? videohubPresets[0]
    return buildDefaultRouting(p.inputs, p.outputs)
  })

  // TCP send state
  // #250 Comment: Wenn das Geraet in den Eigenschaften eine IP hat,
  // soll das IP-Feld hier vorausgefuellt sein.
  const [vhHost, setVhHost] = useState(() => initialDevice?.ipAddress?.trim() || '192.168.1.1')
  const [vhPort, setVhPort] = useState('9990')
  const [sendStatus, setSendStatus] = useState<SendStatus>('idle')
  const [sendMessage, setSendMessage] = useState('')

  // Issue #248 — mDNS-Auto-Discovery (Bonjour). User klickt "Suchen",
  // wir scannen 3 s lang auf _blackmagic._tcp und filtern auf Videohubs.
  type DiscoveredVh = { name: string; ip: string; port: number; model?: string }
  const [discovering, setDiscovering] = useState(false)
  const [discovered, setDiscovered] = useState<DiscoveredVh[] | null>(null)
  const handleDiscover = async () => {
    if (!hasDesktopBridge) return
    setDiscovering(true)
    setDiscovered(null)
    try {
      const list = await cablePlannerApi.videohub.discover({ timeoutMs: 3000 })
      setDiscovered(list)
      logEvent(`Discovery: ${list.length} Videohub(s) gefunden`, list.length > 0)
    } catch (err) {
      logEvent(`Discovery: Fehler — ${err instanceof Error ? err.message : String(err)}`, false)
      setDiscovered([])
    } finally {
      setDiscovering(false)
    }
  }

  // v7.9.128 — VideoHubSim-inspired UI-Features:
  //
  // 1) Activity-Log: jede Sende-Aktion (Routing-Push, Salvo-Apply,
  //    Verbindungs-Versuch) wird zeit-gestempelt protokolliert.
  //    State only — wird nicht persistiert, frisch pro Dialog-Open.
  type LogEntry = { ts: number; text: string; ok: boolean }
  const [activityLog, setActivityLog] = useState<LogEntry[]>([])
  const logEvent = (text: string, ok = true) =>
    setActivityLog((prev) => [{ ts: Date.now(), text, ok }, ...prev].slice(0, 50))

  // 2) Connection-History: zuletzt benutzte IP/Port-Kombinationen.
  //    LocalStorage, max 8 Eintraege, frischeste oben.
  type ConnEntry = { host: string; port: string; lastUsed: number }
  const CONN_HISTORY_KEY = 'cable-planner.videohub.connections'
  const [connHistory, setConnHistory] = useState<ConnEntry[]>(() => {
    try {
      const raw = localStorage.getItem(CONN_HISTORY_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw) as ConnEntry[]
      if (!Array.isArray(parsed)) return []
      return parsed.slice(0, 8)
    } catch {
      return []
    }
  })
  const persistConnHistory = (list: ConnEntry[]) => {
    try {
      localStorage.setItem(CONN_HISTORY_KEY, JSON.stringify(list.slice(0, 8)))
    } catch {
      /* ignore quota */
    }
  }
  const recordConnection = (host: string, port: string) => {
    setConnHistory((prev) => {
      const filtered = prev.filter((c) => !(c.host === host && c.port === port))
      const next = [{ host, port, lastUsed: Date.now() }, ...filtered].slice(0, 8)
      persistConnHistory(next)
      return next
    })
  }

  // 3) Salvos: benannte Routing-Snapshots zum spaeteren Wiederherstellen.
  //    ADR-001 / Inkrement 0 — liegen jetzt im Projekt statt in localStorage.
  //    Damit sind sie versioniert, mit dem Projekt teilbar und exportierbar.
  //    Altdaten aus localStorage werden beim ersten Oeffnen uebernommen, nicht
  //    destruktiv und nicht stillschweigend: Projekt-Salvos gewinnen bei
  //    Namensgleichheit, und die Anzahl wandert ins Log.
  type Salvo = VideohubSalvo
  const salvos: Salvo[] = device?.videohubRouting?.salvos ?? []
  const persistSalvos = (list: Salvo[]) => {
    if (!deviceId) return
    const current = device?.videohubRouting ?? emptyVideohubRouting()
    updateEquipment(deviceId, { videohubRouting: { ...current, salvos: list } })
  }
  const setSalvos = persistSalvos

  // Geplantes Routing ins Projekt schreiben — aber nur, wenn es sich vom
  // gespeicherten Stand unterscheidet. Ohne diesen Vergleich wuerde schon das
  // blosse Oeffnen des Dialogs das Projekt als geaendert markieren.
  const storedPlanned = device?.videohubRouting?.planned
  useEffect(() => {
    if (!deviceId || !device) return
    const stored = device.videohubRouting?.planned ?? {}
    const same =
      Object.keys(stored).length === Object.keys(routing).length &&
      Object.entries(routing).every(([o, i]) => stored[Number(o)] === i)
    if (same) return
    const current = device.videohubRouting ?? emptyVideohubRouting()
    updateEquipment(deviceId, { videohubRouting: { ...current, planned: { ...routing } } })
    // device absichtlich nicht in den Deps: der Effekt schreibt es selbst und
    // wuerde sich sonst erneut ausloesen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routing, deviceId, storedPlanned])

  // Einmalige Uebernahme der Salvos aus dem alten localStorage-Schluessel.
  // Nicht destruktiv, und die Anzahl wandert ins Log statt still zu
  // verschwinden — stiller Datenverlust beim Import ist laut Recherche der
  // schaedlichste Integrationsfehler ueberhaupt.
  const migratedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!deviceId || !device || migratedRef.current === deviceId) return
    migratedRef.current = deviceId
    const legacy = ((): unknown => {
      try {
        const raw = localStorage.getItem(legacySalvoKey(deviceId))
        return raw ? JSON.parse(raw) : null
      } catch {
        return null
      }
    })()
    if (!Array.isArray(legacy) || legacy.length === 0) return
    const current = device.videohubRouting ?? emptyVideohubRouting()
    const { routing: merged, imported } = mergeLegacySalvos(current, legacy)
    if (imported > 0) {
      updateEquipment(deviceId, { videohubRouting: merged })
      logEvent(`${imported} Salvo(s) aus lokalem Speicher ins Projekt übernommen`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId, device])
  const saveSalvo = async () => {
    const name = (await promptDialog(t('export.salvoNamePrompt', 'Salvo name (= save routing snapshot):')))?.trim()
    if (!name) return
    const next: Salvo[] = [
      // Läuft im saveSalvo-Click-Handler, nicht im Render — randomUUID ist hier korrekt.
      { id: crypto.randomUUID(), name, routing: { ...routing }, createdAt: new Date().toISOString() },
      ...salvos.filter((s) => s.name !== name),
    ]
    setSalvos(next)
    persistSalvos(next)
    logEvent(`Salvo gespeichert: "${name}" (${Object.keys(routing).length} Routen)`)
  }
  const recallSalvo = (s: Salvo) => {
    setRouting({ ...s.routing })
    logEvent(`Salvo geladen: "${s.name}"`)
  }
  const deleteSalvo = (id: string) => {
    const next = salvos.filter((s) => s.id !== id)
    setSalvos(next)
    persistSalvos(next)
  }

  // v7.9.128 — Live-State vom Hub (Labels + Routing + Locks). Wird per
  // "Status laden"-Button gefuellt. Wenn vorhanden, gewinnen die echten
  // Hub-Labels gegenueber den Canvas-Defaults.
  const [hubState, setHubState] = useState<VideohubState | null>(null)
  const [readingState, setReadingState] = useState(false)

  const handleReadState = async () => {
    if (!device) return
    const port = parseInt(vhPort, 10)
    if (!vhHost.trim() || isNaN(port)) {
      logEvent('Status-Read abgebrochen: ungültige IP/Port', false)
      return
    }
    setReadingState(true)
    logEvent(`Status-Read von ${vhHost.trim()}:${port} …`)
    try {
      const result = await cablePlannerApi.videohub.readState({
        host: vhHost.trim(),
        port,
      })
      if (result.ok && result.state) {
        setHubState(result.state)
        // Initiative 10 — der Status-Read ueberschreibt den Plan NICHT mehr.
        //
        // Vorher stand hier `setRouting({ ...result.state.routing })`. Da das
        // geplante Routing seit ADR-001 ins Projekt persistiert wird, hat ein
        // Klick auf "Status lesen" die geplante Kreuzschiene still durch das
        // ersetzt, was der Hub im Moment gerade tut — und mitgespeichert. Was
        // der Hub tut, ist eine Beobachtung; was im Plan steht, eine Absicht.
        // Beide in dieselbe Variable zu schreiben macht die Absicht
        // unauffindbar. Die Differenz steht jetzt im Hub-Status und wird auf
        // Wunsch uebernommen.
        const labels = Object.keys(result.state.inputLabels).length
        const locks = Object.values(result.state.outputLocks).filter(
          (v) => v !== 'unlocked',
        ).length
        logEvent(
          `Status geladen: ${result.state.modelName ?? 'Unbekannt'} · ` +
            `${labels} Labels · ${locks} Locks · Routing ${Object.keys(result.state.routing).length}`,
        )
        recordConnection(vhHost.trim(), String(port))
      } else {
        logEvent(`Status-Read Fehler: ${result.message}`, false)
      }
    } catch (e) {
      logEvent(
        `Exception bei Status-Read: ${e instanceof Error ? e.message : String(e)}`,
        false,
      )
    } finally {
      setReadingState(false)
    }
  }

  const rawPreset = videohubPresets.find((p) => p.key === presetKey) ?? videohubPresets[0]
  // #387 — Custom-Mode: User-spezifische Inputs/Outputs Anzahl ueberschreibt
  // die Preset-Defaults; das spaeter abgeleitete preset-Objekt wird so
  // dimensioniert.
  const preset = presetKey === 'custom'
    ? { ...rawPreset, inputs: customInputs, outputs: customOutputs }
    : rawPreset

  // #250 Comment: Bei Geraete-Wechsel die IP aus den Geraete-Eigenschaften
  // ins TCP-Host-Feld uebernehmen. Nur wenn der User noch nicht selbst
  // editiert hat (= das Feld auf einem Default oder einer vorigen
  // Geraete-IP steht) und das neue Geraet eine IP hat. Wir lassen also
  // dem User die Moeglichkeit, manuell zu uebersteuern und dann nicht
  // beim Geraete-Switch wieder ueberschrieben zu werden.
  const lastDeviceIpRef = useRef<string | null>(initialDevice?.ipAddress?.trim() || null)
  useEffect(() => {
    const newIp = device?.ipAddress?.trim()
    if (!newIp) return
    if (vhHost === '192.168.1.1' || vhHost === lastDeviceIpRef.current) {
      setVhHost(newIp)
    }
    lastDeviceIpRef.current = newIp
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId])

  // v7.9.119 / Issue #237 — XP Smart Routing.
  // Analysiert die Canvas-Kabel des selektierten Videohub-Devices:
  //   inputConn[i]  → was haengt am Input i (Source-Device + Port)
  //   outputConn[i] → was haengt am Output i (Destination-Device + Port)
  // Wird in den Matrix-Labels angezeigt damit der User sieht 'aha
  // Output 12 versorgt Monitor Buhne' beim Routing setzen.
  const connections = useMemo(() => {
    const inputConn = new Map<number, { sourceName: string; portName: string }>()
    const outputConn = new Map<number, { destName: string; portName: string }>()
    if (!device) return { inputConn, outputConn }
    for (const c of cables) {
      // Kabel endet AN diesem Videohub-Input
      if (c.toEquipmentId === device.id) {
        const idx = device.inputs.findIndex((p) => p.id === c.toPortId)
        if (idx >= 0) {
          const sourceEq = equipment.find((e) => e.id === c.fromEquipmentId)
          const sourcePort = sourceEq?.outputs.find((p) => p.id === c.fromPortId)
          inputConn.set(idx, {
            // User-Request: volle Geraete-Namen in Videohub-Labels,
            // nicht die Short-Form-Variante. ShortName ist
            // weiterhin fuer Endpoint-Labels (Cable-Edge) reserviert.
            sourceName: sourceEq?.name ?? '?',
            portName: sourcePort?.name ?? '?',
          })
        }
      }
      // Kabel startet AN diesem Videohub-Output
      if (c.fromEquipmentId === device.id) {
        const idx = device.outputs.findIndex((p) => p.id === c.fromPortId)
        if (idx >= 0) {
          const destEq = equipment.find((e) => e.id === c.toEquipmentId)
          const destPort = destEq?.inputs.find((p) => p.id === c.toPortId)
          outputConn.set(idx, {
            destName: destEq?.name ?? '?',
            portName: destPort?.name ?? '?',
          })
        }
      }
    }
    return { inputConn, outputConn }
  }, [device, cables, equipment])

  /** v7.9.119 / Issue #237 — Erzeugt einen Routing-Vorschlag basierend
   *  auf den Canvas-Verbindungen. Heuristik:
   *  1. Fuer jeden Output mit angeschlossener Destination: suche einen
   *     Input dessen Source-Geraet einen Token (≥2 Zeichen) mit dem
   *     Destination-Geraet teilt. So matched z.B. 'Monitor Buhne'
   *     mit 'Cam Buhne Hauptseite' ueber das Token 'buhne'.
   *  2. Wenn kein Match: Diagonal (Output N → Input N % totalInputs).
   *  Trifft nicht perfekt aber gibt einen sinnvollen Startpunkt — der
   *  User justiert per Matrix nach. */
  // #237 — Token-Extraction. Wir splitten zusaetzlich an Letter/Digit-
  // Grenzen damit "DSM1, DSM2, DSM3" alle das Token "dsm" + "1/2/3"
  // produzieren — dann matched ATEM-Input "DSM" auf alle drei Outputs.
  // Sonst waeren "dsm1" und "dsm" gar nicht als Treffer erkannt.
  // Stop-Words (out/in/sdi/pgm/...) werden hier rausgefiltert, sodass
  // sie weder im Source- noch im Dest-Token-Set landen — sonst matchen
  // sie jeden Port faelschlich gegen jeden.
  const tokensOf = (name: string): string[] => {
    const raw = name
      .toLowerCase()
      .split(/[^a-z0-9äöüß]+/)
      .filter((t) => t.length >= 1)
    const out = new Set<string>()
    for (const t of raw) {
      if (t.length >= 2 && !SMART_ROUTING_STOP_WORDS.has(t)) out.add(t)
      // Letter-Cluster trennen ("dsm1" -> "dsm" + "1").
      const parts = t.match(/[a-zäöüß]+|\d+/gi) ?? []
      for (const p of parts) {
        const pLow = p.toLowerCase()
        if (p.length >= 2 && !SMART_ROUTING_STOP_WORDS.has(pLow)) out.add(pLow)
      }
    }
    return [...out]
  }
  // #237 — Fuzzy-Token-Overlap: ein dest-Token zaehlt als Treffer wenn
  // exakt in srcTokens vorhanden ODER ein srcToken mit Edit-Distanz <= 1
  // existiert (1 Tippfehler erlaubt). Edit-Distanz nur auf Tokens >= 4
  // Zeichen anwenden — sonst matched "in" auf "im"/"an" und das ist
  // nicht hilfreich. Exact-Matches wiegen 1.0, Fuzzy-Matches 0.7 damit
  // ein exakter Treffer einen 1-Char-Tippfehler-Treffer immer schlaegt.
  const fuzzyOverlapScore = (destTokens: string[], srcTokens: string[]): number => {
    let score = 0
    const srcSet = new Set(srcTokens)
    for (const d of destTokens) {
      if (srcSet.has(d)) {
        score += 1
        continue
      }
      if (d.length >= 4) {
        for (const s of srcTokens) {
          if (s.length >= 4 && isWithinDistance(d, s, 1)) {
            score += 0.7
            break
          }
        }
      }
    }
    return score
  }
  const generateSmartRouting = () => {
    const next: Record<number, number> = {}
    for (let outIdx = 0; outIdx < preset.outputs; outIdx++) {
      let bestInput = outIdx < preset.inputs ? outIdx : 0
      const dest = connections.outputConn.get(outIdx)
      if (dest) {
        const destTokens = tokensOf(dest.destName + ' ' + dest.portName)
        let bestScore = 0
        for (const [inIdx, src] of connections.inputConn) {
          if (inIdx >= preset.inputs) continue
          const srcTokens = tokensOf(src.sourceName + ' ' + src.portName)
          const overlap = fuzzyOverlapScore(destTokens, srcTokens)
          if (overlap > bestScore) {
            bestScore = overlap
            bestInput = inIdx
          }
        }
      }
      next[outIdx] = bestInput
    }
    setRouting(next)
  }

  const preview = useMemo(() => {
    if (!device) return ''
    if (format === 'labels') {
      return buildVideohubLabelTxt(device, {
        totalInputs: preset.inputs,
        totalOutputs: preset.outputs,
        roleLabels,
      })
    }
    return buildVideohubRoutingDump(device, {
      modelName: preset.model,
      friendlyName: friendlyName.trim() || device.name,
      totalInputs: preset.inputs,
      totalOutputs: preset.outputs,
      routing,
      roleLabels,
    })
  }, [device, format, preset, friendlyName, routing, roleLabels])

  const handleExport = () => {
    if (!device) return
    // v7.9.116 — Einheitlicher Stempel: YYYYMMDD_<device>_NNN_<preset>-<suffix>.txt
    const baseSuffix = format === 'labels' ? 'labels' : 'routing'
    const fileName = buildExportFilenameWithSuffix(
      device.name || 'Videohub',
      `${preset.key}_${baseSuffix}`,
      'txt',
    )
    // BEDARF 43 — die Datei geht mit einem Herkunfts-Blatt daneben raus.
    // Ohne es liegen auf dem Rechner des Freelancers fuenf aehnlich benannte
    // Dateien, und welche zu welcher Show gehoert, weiss niemand mehr.
    exportDeviceConfig(
      device.name || 'Blackmagic Videohub',
      format === 'labels' ? 'Anschluss-Beschriftungen' : 'Kreuzschienen-Routing',
      fileName,
      preview,
      'text/plain;charset=utf-8',
    )
  }

  // #502 — Druckbare Beschriftungs-Labels (Smart-Control-Raster) als PDF,
  // gefüllt mit den effektiven Eingangs-/Ausgangs-Namen des Geräts.
  const handleExportLabelsPdf = () => {
    if (!device) return
    const pdf = buildVideohubControlLabelsPdf(device.name || 'Videohub', [
      { heading: t('videohub.labelsPdf.inputs', 'Inputs / Sources'), labels: computeEffectiveInputLabels() },
      { heading: t('videohub.labelsPdf.outputs', 'Outputs'), labels: computeEffectiveOutputLabels() },
    ])
    const fileName = buildExportFilenameWithSuffix(
      device.name || 'Videohub',
      `${preset.key}_control-labels`,
      'pdf',
    )
    downloadBlob(fileName, pdf.output('blob') as Blob, 'application/pdf')
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(preview).catch(() => {})
  }

  /**
   * #389 — Labels.txt re-import. Liest eine Standard-Videohub-Labels-
   * Datei und schreibt die Port-Namen zurueck auf das aktuelle Canvas-
   * Geraet. Existierende Port-Definitionen (connectorType, contentLabel,
   * etc.) bleiben erhalten — nur `name` wird ueberschrieben.
   */
  const handleImportLabels = async () => {
    if (!device) return
    const picked = await pickTextFile('.txt,text/plain')
    if (!picked) return
    const parsed = parseVideohubLabelsTxt(picked.content)
    const setEquipment = useProjectStore.getState().updateEquipment
    const nextInputs = device.inputs.map((p, idx) => {
      const lbl = parsed.inputs[idx]
      return lbl ? { ...p, name: lbl } : p
    })
    const nextOutputs = device.outputs.map((p, idx) => {
      const lbl = parsed.outputs[idx]
      return lbl ? { ...p, name: lbl } : p
    })
    setEquipment(device.id, { inputs: nextInputs, outputs: nextOutputs })
    const updatedIn = parsed.inputs.filter((x) => x).length
    const updatedOut = parsed.outputs.filter((x) => x).length
    // Beide Saetze standen bis 2026-09-10 roh und auf Deutsch hier — in einem
    // Repo mit Quellsprache `en`, und kein Waechter sah sie: es ist kein
    // JSX-Text, kein Attribut und kein `t()`-Fallback, sondern eine ganz
    // gewoehnliche Zuweisung an eine Variable, die spaeter im Dialog landet.
    const warningSummary =
      parsed.warnings.length > 0
        ? `\n\n${fmt(
            t('export.labelsImportWarnings', '{n} lines were not recognised:'),
            { n: parsed.warnings.length },
          )}\n${parsed.warnings.slice(0, 5).join('\n')}`
        : ''
    await infoDialog(t('export.labelsImported', 'Labels.txt imported'), {
      body:
        fmt(t('export.labelsImportBody', '{in} inputs and {out} outputs relabelled.'), {
          in: updatedIn,
          out: updatedOut,
        }) + warningSummary,
      tone: 'success',
    })
  }

  // v7.9.128 — Effektive Labels die zum Hub gepusht werden. Reihenfolge:
  //   1. Hub-State-Label (wenn vom Hub geladen, dient aber NUR als Default-
  //      Anzeige; beim Send gewinnt Canvas damit der User nicht versehentlich
  //      Hub-Labels in Canvas zurueckschreibt nach Offline-Edit).
  //   2. Canvas-Port-Name + optionaler Source-Suffix (` ← SourceDevice`).
  // Wenn der User in der Matrix die Labels per Doppelklick aendern wuerde
  // (folgt in einem spaeteren Commit), wuerde der Override hier eingreifen.
  const computeEffectiveInputLabels = (): string[] =>
    Array.from({ length: preset.inputs }, (_, i) => {
      // #286 — contentLabel (PGM/PVW/Cam1) gewinnt vor port.name.
      const port = device?.inputs[i]
      const portName = labelOf(port, `In ${i + 1}`)
      const conn = connections.inputConn.get(i)
      return conn ? `${portName} <- ${conn.sourceName}` : portName
    })
  const computeEffectiveOutputLabels = (): string[] =>
    Array.from({ length: preset.outputs }, (_, i) => {
      const port = device?.outputs[i]
      const portName = labelOf(port, `Out ${i + 1}`)
      const conn = connections.outputConn.get(i)
      return conn ? `${portName} -> ${conn.destName}` : portName
    })

  // Generischer TCP-Send mit beliebigem Block-Inhalt.
  const sendBlock = async (block: string, what: string): Promise<boolean> => {
    if (!device) return false
    const portNum = parseInt(vhPort, 10)
    if (!vhHost.trim() || isNaN(portNum)) {
      setSendStatus('error')
      setSendMessage(t('export.invalidIpPort', 'Please enter a valid IP and port.'))
      logEvent(`${what}: abgebrochen — ungültige IP/Port`, false)
      return false
    }
    setSendStatus('sending')
    setSendMessage('')
    logEvent(`${what}: sende an ${vhHost.trim()}:${portNum} …`)
    try {
      const result = await cablePlannerApi.videohub.sendRouting({
        host: vhHost.trim(),
        port: portNum,
        block,
      })
      setSendStatus(result.ok ? 'ok' : 'error')
      setSendMessage(`${what}: ${result.message}`)
      logEvent(`${what}: ${result.ok ? 'OK' : 'Fehler'} — ${result.message}`, result.ok)
      if (result.ok) recordConnection(vhHost.trim(), String(portNum))
      return result.ok
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unbekannter Fehler'
      setSendStatus('error')
      setSendMessage(`${what}: ${msg}`)
      logEvent(`${what}: Exception — ${msg}`, false)
      return false
    }
  }

  const handleSendRouting = async () => {
    const block = buildVideohubRoutingCommand(routing, preset.outputs)
    await sendBlock(block, 'Routing-Push')
  }
  /** #1184 — Schnellpatch live: nur die getippten Kreuzpunkte senden, danach
   *  den Hub zuruecklesen und im Protokoll belegen, ob er sie traegt. Ohne
   *  Rueckleseprobe gilt der Patch als nicht bestaetigt, nicht als geschaltet. */
  const handleQuickPatchLive = async (xp: Record<number, number>) => {
    const block = quickPatchCommand(xp)
    const ok = await sendBlock(block, `Quick patch [${block.trim().split('\n').slice(1).join(' | ')}]`)
    if (!ok) return
    const port = parseInt(vhPort, 10)
    try {
      const r = await cablePlannerApi.videohub.readState({ host: vhHost.trim(), port })
      if (!r.ok || !r.state) {
        logEvent(t('videohub.quick.logNoReadback', 'Quick patch sent, read-back failed — not confirmed.'), false)
        return
      }
      setHubState(r.state)
      const offen = quickPatchUnbestaetigt(xp, r.state.routing)
      if (offen.length === 0) {
        logEvent(fmt(t('videohub.quick.logConfirmed', 'Quick patch confirmed by read-back ({n} crosspoints).'), { n: Object.keys(xp).length }))
      } else {
        logEvent(fmt(t('videohub.quick.logUnconfirmed', 'Quick patch NOT confirmed for output(s) {list}.'), { list: offen.join(', ') }), false)
      }
    } catch (e) {
      logEvent(`${t('videohub.quick.logNoReadback', 'Quick patch sent, read-back failed — not confirmed.')} ${e instanceof Error ? e.message : ''}`, false)
    }
  }
  const handleSendLabels = async () => {
    const inLabels = computeEffectiveInputLabels()
    const outLabels = computeEffectiveOutputLabels()
    const block =
      buildVideohubInputLabelsCommand(inLabels, preset.inputs) +
      buildVideohubOutputLabelsCommand(outLabels, preset.outputs)
    await sendBlock(block, 'Labels-Push')
  }
  const handleSendBoth = async () => {
    const inLabels = computeEffectiveInputLabels()
    const outLabels = computeEffectiveOutputLabels()
    const block =
      buildVideohubInputLabelsCommand(inLabels, preset.inputs) +
      buildVideohubOutputLabelsCommand(outLabels, preset.outputs) +
      buildVideohubRoutingCommand(routing, preset.outputs)
    await sendBlock(block, 'Labels+Routing-Push')
  }

  // B-44 — der Hintergrund schliesst, aus derselben Quelle wie ueberall.
  const backdrop = useBackdropClose(onClose)

  return (
    <BodyPortal>
    <div
      {...backdrop}
      className="fixed inset-0 z-50 flex items-center justify-center cp-scrim p-6"
    >
      <div
        ref={panelRef}
        aria-labelledby={titleId}
        {...dialogProps}
        className="flex max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden border border-cp-border bg-cp-surface-1 p-4 text-cp-text"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 id={titleId} className="flex items-center gap-2 text-cp-xl font-semibold"><Icon icon={SlidersHorizontal} size="sm" /> {t('export.dialogTitle', 'Configure Videohub · Labels + Routing')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="bg-cp-surface-4 px-2 py-1 text-cp-xs hover:bg-cp-surface-5"
            aria-label={t('common.close', 'Close')}
          >
            <Icon icon={X} size="sm" />
          </button>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-3 text-cp-base">
          <label className="block">
            {t('videohub.deviceOnCanvas', 'Device on the canvas')}
            <select
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
            >
              <option value="">— {t('videohub.pickDevice', 'Pick device')} —</option>
              {equipment.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.inputs.length}/{e.outputs.length})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            {t('export.videohubModel', 'Videohub model')}
            <select
              value={presetKey}
              onChange={(e) => {
                const key = e.target.value
                setPresetKey(key)
                const p = videohubPresets.find((x) => x.key === key) ?? videohubPresets[0]
                if (key === 'custom') {
                  setRouting(buildDefaultRouting(customInputs, customOutputs))
                } else {
                  setRouting(buildDefaultRouting(p.inputs, p.outputs))
                }
              }}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
            >
              {videohubPresets.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.model}{p.key === 'custom' ? '' : ` (${p.inputs}×${p.outputs})`}
                </option>
              ))}
            </select>
          </label>

          {/* #387 — Custom-Mode: User-spezifische Inputs/Outputs Anzahl. */}
          {presetKey === 'custom' && (
            <div className="col-span-2 grid grid-cols-2 gap-2 border border-sky-700/40 bg-sky-950/20 p-2">
              <label className="block text-cp-xs text-cp-text-secondary">
                {t('export.customInputs', 'Inputs')}
                <NumberInput
                  min={1}
                  max={1024}
                  value={customInputs}
                  onChange={(v) => {
                    setCustomInputs(v)
                    setRouting(buildDefaultRouting(v, customOutputs))
                  }}
                  className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
                />
              </label>
              <label className="block text-cp-xs text-cp-text-secondary">
                {t('export.customOutputs', 'Outputs')}
                <NumberInput
                  min={1}
                  max={1024}
                  value={customOutputs}
                  onChange={(v) => {
                    setCustomOutputs(v)
                    setRouting(buildDefaultRouting(customInputs, v))
                  }}
                  className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5"
                />
              </label>
            </div>
          )}

          <label className="block">
            {t('export.fileExportFormat', 'File export format')}
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as Format)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
              title={t('videohub.formatTitle', 'Determines only the format of the preview / file output below. The direct TCP push (Labels/Routing buttons) is independent.')}
            >
              <option value="routing">{t('videohub.optFullRouting', 'Full routing dump (Protocol 2.5)')}</option>
              <option value="labels">{t('videohub.optLabelsOnly', 'Labels only (Input, n, name)')}</option>
            </select>
          </label>

          <label className="block">
            Friendly Name {format === 'labels' && <span className="text-cp-text-faint">{t('export.ignored', '(ignored)')}</span>}
            <input
              value={friendlyName}
              placeholder={device?.name ?? ''}
              onChange={(e) => setFriendlyName(e.target.value)}
              className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-2"
            />
          </label>
        </div>

        {device && (device.inputs.length > preset.inputs || device.outputs.length > preset.outputs) && (
          <div className="mb-2 bg-amber-950 p-2 text-cp-xs text-amber-300">
            {t('export.portOverflowWarnPre', 'Warning: The device has more ports')} ({device.inputs.length} IN / {device.outputs.length} OUT){' '}
            {t('export.portOverflowWarnMid', 'than the selected model')} ({preset.inputs}×{preset.outputs}).{' '}
            {t('export.portOverflowWarnPost', 'Surplus ports will be truncated.')}
          </div>
        )}

        {/* ── Routing Matrix ─────────────────────────────────────────── */}
        {/* v7.9.128 — Matrix immer sichtbar (kein format='routing'-Gating
            mehr). Funktioniert offline, beim TCP-Push wird Routing UND/ODER
            Labels separat verschickt — siehe unten. */}
        <div className="mb-3">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMatrix((m) => !m)}
              className="bg-cp-surface-4 px-2 py-1 text-cp-xs hover:bg-cp-surface-5"
            >
              <Icon icon={showMatrix ? ChevronDown : ChevronRight} size="xs" className="mr-1 inline" />
              {t('export.routingView', 'Routing view')}
            </button>
            {/* v7.9.129 — View-Mode-Switch: Matrix oder Liste */}
            {showMatrix && (
              <div className="flex overflow-hidden border border-cp-border text-cp-xs">
                <button
                  type="button"
                  onClick={() => setAndPersistRoutingView('matrix')}
                  className={`px-2 py-1 ${
                    routingView === 'matrix'
                      ? 'bg-cp-accent text-cp-accent-text'
                      : 'bg-cp-surface-2 text-cp-text-secondary hover:bg-cp-surface-4'
                  }`}
                  title={t('videohub.matrixView', 'Crosspoint matrix')}
                >
                  <Icon icon={Grid3x3} size="xs" className="mr-1 inline" />
                  {t('export.matrixToggle', 'Matrix')}
                </button>
                <button
                  type="button"
                  onClick={() => setAndPersistRoutingView('list')}
                  className={`px-2 py-1 ${
                    routingView === 'list'
                      ? 'bg-cp-accent text-cp-accent-text'
                      : 'bg-cp-surface-2 text-cp-text-secondary hover:bg-cp-surface-4'
                  }`}
                  title={t('videohub.listView', 'List view with dropdown per output')}
                >
                  <Icon icon={List} size="xs" className="mr-1 inline-block align-text-bottom" />{t('export.listToggle', 'List')}
                </button>
              </div>
            )}
            <span className="text-cp-xs text-cp-text-faint">
              {preset.inputs} {t('export.inputsAbbr', 'in')} × {preset.outputs} {t('export.outputsAbbr', 'out')}
            </span>
            {/* v7.9.131 — Achsen-Swap. Toggle zwischen "Outputs links/
                Inputs oben" und "Inputs links/Outputs oben". Wirkt
                fuer Matrix UND List. */}
            <button
              type="button"
              onClick={toggleAxis}
              title={
                axisOrientation === 'outputs-rows'
                  ? t('export.axisSwapTitleToInputs', 'Swap axes: inputs left, outputs top/as picker')
                  : t('export.axisSwapTitleToOutputs', 'Swap axes: outputs left, inputs top/as picker')
              }
              className="border border-cp-border bg-cp-surface-2 px-2 py-1 text-cp-xs text-cp-text-bright hover:bg-cp-surface-4"
            >
              {axisOrientation === 'outputs-rows'
                ? `⇅ ${t('export.axisSwapOutIn', 'Swap Out·In')}`
                : `⇅ ${t('export.axisSwapInOut', 'Swap In·Out')}`}
            </button>
            {/* v7.9.130 — Verkabelung-Toggle. Zeigt/versteckt das
                "← Verbundenes Geraet"-Suffix in den Labels. */}
            <button
              type="button"
              onClick={toggleShowConnections}
              title={
                showConnections
                  ? t('export.hideConnInfo', 'Hide connection info (port name only)')
                  : t('export.showConnInfo', 'Show connection info (← connected device)')
              }
              className={` border px-2 py-1 text-cp-xs ${
                showConnections
                  ? 'border-sky-700 bg-sky-900/40 text-sky-200'
                  : 'border-cp-border bg-cp-surface-1 text-cp-text-muted hover:bg-cp-surface-2'
              }`}
            >
              <Icon icon={Link} size="xs" className="mr-1 inline-block align-text-bottom" />{showConnections ? t('export.cablingOn', 'Cabling on') : t('export.cablingOff', 'Cabling off')}
            </button>
            {/* v7.9.130 — Zusatztoggle "Input-Label" (Port-Name am
                angeschlossenen Geraet). Andere Farb-Palette als
                Verkabelung-Toggle damit User auf einen Blick sieht
                dass das zwei unabhaengige Toggles sind: Verkabelung
                -> sky, Input-Label -> emerald. */}
            {showConnections && (
              <button
                type="button"
                onClick={toggleShowConnectionPorts}
                title={
                  showConnectionPorts
                    ? t('export.hideConnPorts', 'Hide port names of connected devices')
                    : t('export.showConnPorts', 'Show port names of connected devices')
                }
                className={` border px-2 py-1 text-cp-xs ${
                  showConnectionPorts
                    ? 'border-emerald-700 bg-emerald-900/40 text-emerald-200'
                    : 'border-cp-border bg-cp-surface-1 text-cp-text-muted hover:bg-cp-surface-2'
                }`}
              >
                {showConnectionPorts ? `· ${t('export.inputLabelOn', 'Input label on')}` : `· ${t('export.inputLabelOff', 'Input label off')}`}
              </button>
            )}
            {/* v7.9.119 / Issue #237 — Smart-Routing Vorschlag aus
                Canvas-Verbindungen. Heuristik: pro Output das beste
                Token-Match in den Input-Sources. Fallback: Diagonal. */}
            <button
              type="button"
              onClick={generateSmartRouting}
              className="ml-auto bg-cp-accent text-cp-accent-text px-2 py-1 text-cp-xs text-purple-50 hover:bg-cp-accent-hover"
              title={t('videohub.suggestTitle', 'Suggests a routing based on the cables on the canvas. Best-match by device-name similarity; falls back to diagonal. Editable in the matrix.')}
            >
              <Icon icon={Wand2} size="xs" className="mr-1 inline-block align-text-bottom" />{t('export.smartRouting', 'Smart routing')}
            </button>
            <button
              type="button"
              onClick={() => setRouting(buildDefaultRouting(preset.inputs, preset.outputs))}
              className="bg-cp-surface-2 px-2 py-1 text-cp-xs hover:bg-cp-surface-4"
              title={t('videohub.resetDiag', 'Reset diagonal routing (output N → input N)')}
            >
              <Icon icon={RotateCcw} size="xs" className="mr-1 inline" />
              {t('export.reset', 'Reset')}
            </button>
          </div>
          {/* #1184 — Schnellpatch per Kuerzel (i1o4o7). In den Plan per
              Enter/Knopf, live nur ueber den eigenen Knopf mit Rueckleseprobe. */}
          {device && (
            <VideohubQuickPatch
              totalInputs={preset.inputs}
              totalOutputs={preset.outputs}
              inputLabels={computeEffectiveInputLabels()}
              outputLabels={computeEffectiveOutputLabels()}
              lockedOutputs={
                new Set(
                  Object.entries(hubState?.outputLocks ?? {})
                    .filter(([, v]) => v === 'locked-other')
                    .map(([k]) => Number(k)),
                )
              }
              onApplyPlan={(xp) => {
                setRouting((r) => ({ ...r, ...xp }))
                logEvent(fmt(t('videohub.quick.logPlan', 'Quick patch applied to the plan ({n} crosspoints).'), { n: Object.keys(xp).length }))
              }}
              onPatchLive={hasDesktopBridge ? (xp) => { void handleQuickPatchLive(xp) } : undefined}
              busy={sendStatus === 'sending'}
            />
          )}
          {showMatrix && (() => {
            // v7.9.128/129 — Labels einmal berechnen, an Matrix ODER
            // Liste durchreichen. Hub-Labels gewinnen wenn vom Hub
            // geladen ("Status laden"). Sonst Canvas-Port-Name +
            // (wenn verkabelt) die Source/Dest aus dem Canvas.
            // v7.9.130 — Connection-Suffix-Builder + parallel
            // strukturierte Parts fuer farb-kodierte Anzeige.
            const inputLabelParts = Array.from({ length: preset.inputs }, (_, i) => {
              const hubLabel = hubState?.inputLabels?.[i]
              if (hubLabel) return { port: hubLabel }
              // #286 — Canvas-Port: contentLabel bevorzugt vor port.name.
              const p = device?.inputs[i]
              const portName = labelOf(p, `In ${i + 1}`)
              const conn = connections.inputConn.get(i)
              if (!conn || !showConnections) return { port: portName }
              return {
                port: portName,
                connDevice: conn.sourceName,
                connPort:
                  showConnectionPorts && conn.portName && conn.portName !== '?'
                    ? conn.portName
                    : undefined,
              }
            })
            const outputLabelParts = Array.from({ length: preset.outputs }, (_, i) => {
              const hubLabel = hubState?.outputLabels?.[i]
              const lockState = hubState?.outputLocks?.[i]
              const lockBadge =
                lockState === 'locked-self'
                  ? ' 🔒'
                  : lockState === 'locked-other'
                    ? ' 🔒❗'
                    : ''
              if (hubLabel) return { port: hubLabel, lockBadge }
              const p = device?.outputs[i]
              const portName = labelOf(p, `Out ${i + 1}`)
              const conn = connections.outputConn.get(i)
              if (!conn || !showConnections) return { port: portName, lockBadge }
              return {
                port: portName,
                connDevice: conn.destName,
                connPort:
                  showConnectionPorts && conn.portName && conn.portName !== '?'
                    ? conn.portName
                    : undefined,
                lockBadge,
              }
            })
            // Plain-Text-Variante fuer Tooltips / List-Mode-Fallback /
            // Export-Filenamen.
            const inputLabelArr = inputLabelParts.map((p) =>
              p.connPort
                ? `${p.port} ← ${p.connDevice} · ${p.connPort}`
                : p.connDevice
                  ? `${p.port} ← ${p.connDevice}`
                  : p.port,
            )
            const outputLabelArr = outputLabelParts.map((p) =>
              (p.connPort
                ? `${p.port} → ${p.connDevice} · ${p.connPort}`
                : p.connDevice
                  ? `${p.port} → ${p.connDevice}`
                  : p.port) + (p.lockBadge ?? ''),
            )
            const onRoute = (output: number, input: number) =>
              setRouting((r) => ({ ...r, [output]: input }))
            // v7.9.131 — Bei isSwapped tauschen wir die Label-/
            // Parts-Arrays + transponieren die Routing-Map damit das
            // Visual transpose ohne Matrix-Refactor funktioniert.
            // Multicast-Verlust: routing[output]=input ist one-to-one
            // pro Output, aber many-Outputs-pro-Input. In "inputs-rows"
            // bilden wir input->erstesOutput ab (verliert weitere
            // Outputs die auf den gleichen Input gehen — siehe Plan
            // fuer Multicast-Anzeige im Folge-Commit).
            const isSwap = axisOrientation === 'inputs-rows'
            const matrixInputLabels = isSwap ? outputLabelArr : inputLabelArr
            const matrixOutputLabels = isSwap ? inputLabelArr : outputLabelArr
            const matrixInputParts = isSwap ? outputLabelParts : inputLabelParts
            const matrixOutputParts = isSwap ? inputLabelParts : outputLabelParts
            const matrixRouting = isSwap
              ? (() => {
                  const r: Record<number, number> = {}
                  for (const [outStr, inIdx] of Object.entries(routing)) {
                    const inputIdx = inIdx as number
                    if (r[inputIdx] === undefined) {
                      r[inputIdx] = parseInt(outStr, 10)
                    }
                  }
                  return r
                })()
              : routing
            const matrixOnRoute = isSwap
              ? (rowIdx: number, colIdx: number) => onRoute(colIdx, rowIdx)
              : onRoute
            const matrixTotalIn = isSwap ? preset.outputs : preset.inputs
            const matrixTotalOut = isSwap ? preset.inputs : preset.outputs
            if (routingView === 'list') {
              return (
                <VideohubRoutingList
                  totalInputs={matrixTotalIn}
                  totalOutputs={matrixTotalOut}
                  inputLabels={matrixInputLabels}
                  outputLabels={matrixOutputLabels}
                  routing={matrixRouting}
                  onRoute={matrixOnRoute}
                />
              )
            }
            return (
              <VideohubRoutingMatrix
                totalInputs={matrixTotalIn}
                totalOutputs={matrixTotalOut}
                inputLabels={matrixInputLabels}
                outputLabels={matrixOutputLabels}
                inputLabelParts={matrixInputParts}
                outputLabelParts={matrixOutputParts}
                routing={matrixRouting}
                onRoute={matrixOnRoute}
                axisOrientation={axisOrientation}
              />
            )
          })()}
        </div>

        {/* v7.9.128 — Salvos: benannte Routing-Snapshots speichern/laden.
            Inspiriert von VideoHubSim. Pro Device + Preset gespeichert in
            localStorage. Immer sichtbar (nicht mehr von showMatrix
            abhaengig). */}
        <div className="mb-3 border border-cyan-700/40 bg-cyan-950/20 p-2">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-cp-xs text-cyan-300">
              {t('export.salvosHeader', 'Salvos (routing snapshots)')}
            </div>
            <button
              type="button"
              onClick={() => void saveSalvo()}
              className="bg-cyan-700 px-2 py-0.5 text-cp-xs text-white hover:bg-cyan-600"
              title={t('videohub.saveSalvo', 'Save current routing as named snapshot')}
            >
              + {t('export.saveCurrentRouting', 'Save current routing')}
            </button>
          </div>
          {/* BEDARF 121 — der Umbau-Zettel.
              „I have a paper sheet of routes for our BMD 40x40 that I need to
              MANUALLY ENTER BEFORE EACH CHANGE OVER" (bmd-videohub#9). Wer
              vor dem Umbau alle vierzig Zeilen abtippt, tippt achtunddreissig
              davon unveraendert ab. Der Zettel, der die Arbeit spart, ist
              nicht der Zustand, sondern der UNTERSCHIED. */}
          {salvos.length > 0 && (
            <ChangeoverSheet
              salvos={salvos}
              labels={portLabels}
              deviceName={device?.name || 'Videohub'}
              onLog={logEvent}
            />
          )}
          {salvos.length === 0 ? (
            <div className="text-cp-xs text-cp-text-muted">
              {t('export.noSalvos', 'No salvos yet. Save the current crosspoint distribution and recall it later with one click.')}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1">
              {salvos.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-1 border border-cyan-800/60 bg-cyan-950/40 px-1.5 py-0.5 text-cp-xs"
                >
                  <button
                    type="button"
                    onClick={() => recallSalvo(s)}
                    className="text-cyan-100 hover:text-white"
                    title={`Salvo "${s.name}" laden (${Object.keys(s.routing).length} Routen, ${new Date(s.createdAt).toLocaleString('de-DE')})`}
                  >
                    <Icon icon={ClipboardList} size="xs" className="mr-1 inline-block align-text-bottom" />{s.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSalvo(s.id)}
                    className="text-cp-text-faint hover:text-red-400"
                    title={t('videohub.deleteSalvo', 'Delete salvo')}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── TCP Senden ─────────────────────────────────────────────── */}
        {/* v7.9.128 — Immer sichtbar. Separate Buttons fuer Labels-Push,
            Routing-Push, Beides. So baut der User offline alles auf und
            pusht das ans Hub wenn er im richtigen Netz ist — ggf. nur
            Teilmengen (z.B. nur Labels nach Re-Labelling, ohne Routing
            zu touchen). */}
        <div className="mb-3 border border-cp-surface-5 bg-cp-surface-2/60 p-2">
          <div className="mb-2 text-cp-xs text-cp-text-muted">
            {t(
              'vhx.push.heading',
              'Send to Videohub (TCP) — edit offline, push from here once online',
            )}
            {!hasDesktopBridge && (
              <span className="ml-2 text-amber-400">{t('vhx.desktopOnly', '· desktop app only')}</span>
            )}
          </div>
          <div className="flex items-end gap-2">
            <label className="block flex-1 text-cp-xs">
              IP-Adresse
              <div className="mt-1 flex items-stretch gap-1">
                <input
                  value={vhHost}
                  onChange={(e) => {
                    setVhHost(e.target.value)
                    setSendStatus('idle')
                  }}
                  placeholder="192.168.1.1"
                  className="flex-1 border border-cp-border bg-cp-surface-3 p-1.5 font-mono text-cp-xs"
                />
                {/* v7.9.128 — Connection-History: zuletzt benutzte
                    IP/Port-Kombinationen. Wird beim erfolgreichen Send
                    automatisch gepflegt. */}
                {connHistory.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const idx = parseInt(e.target.value, 10)
                      if (isNaN(idx)) return
                      const pick = connHistory[idx]
                      if (pick) {
                        setVhHost(pick.host)
                        setVhPort(pick.port)
                        setSendStatus('idle')
                      }
                    }}
                    title={t('videohub.recentConns', 'Recent connections')}
                    className="w-10 border border-cp-border bg-cp-surface-3 px-1 text-cp-xs"
                  >
                    <option value="">▼</option>
                    {connHistory.map((c, i) => (
                      <option key={`${c.host}-${c.port}-${c.lastUsed}`} value={i}>
                        {c.host}:{c.port}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </label>
            <label className="block w-20 text-cp-xs">
              Port
              <input
                value={vhPort}
                onChange={(e) => {
                  setVhPort(e.target.value)
                  setSendStatus('idle')
                }}
                placeholder="9990"
                className="mt-1 w-full border border-cp-border bg-cp-surface-3 p-1.5 font-mono text-cp-xs"
              />
            </label>
            <button
              type="button"
              onClick={() => { void handleDiscover() }}
              disabled={!hasDesktopBridge || discovering}
              title={t('videohub.mdnsTitle', 'Discover Videohubs on the local network via mDNS/Bonjour (3 s scan).')}
              className="bg-teal-700 px-3 py-1.5 text-cp-xs hover:bg-teal-600 disabled:opacity-50"
            >
              <Icon icon={Search} size="xs" className="mr-1 inline-block align-text-bottom" />{discovering ? t('export.searching', 'Searching…') : t('export.search', 'Search')}
            </button>
            <button
              type="button"
              onClick={() => { void handleReadState() }}
              disabled={!device || !hasDesktopBridge || readingState}
              title={t('videohub.loadStatus', 'Pull current hub state: labels + routing + locks. Routing flows into the matrix, labels appear in columns/rows.')}
              className="bg-cp-accent text-cp-accent-text px-3 py-1.5 text-cp-xs hover:bg-cp-accent-hover disabled:opacity-50"
            >
              <Icon icon={readingState ? Loader2 : Download} size="xs" className={`mr-1 inline-block align-text-bottom ${readingState ? 'animate-spin' : ''}`} />{readingState ? t('export.loading', 'Loading…') : t('export.loadStatusBtn', 'Load status')}
            </button>
          </div>
          {/* Issue #248 — Ergebnisliste der Discovery. Klick auf einen
              Eintrag uebernimmt IP+Port in die Eingabefelder. */}
          {discovered !== null && (
            <div className="mt-2 border border-teal-800 bg-teal-950/30 p-2 text-cp-xs">
              {discovered.length === 0 ? (
                <div className="text-cp-text-muted">
                  {t(
                    'vhx.noneFound',
                    'No Videohub found via mDNS. (Firewalls or separate subnets block Bonjour — then enter the IP by hand.)',
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <div className="mb-1 text-cp-xs text-teal-300">
                    {fmt(
                      t('vhx.discover.found', 'Found ({n}) — click to take over IP/port'),
                      { n: discovered.length },
                    )}
                  </div>
                  {discovered.map((d) => (
                    <button
                      key={`${d.ip}:${d.port}`}
                      type="button"
                      onClick={() => {
                        setVhHost(d.ip)
                        setVhPort(String(d.port))
                        setSendStatus('idle')
                      }}
                      className="flex items-center justify-between gap-2 border border-cp-border bg-cp-surface-1 px-2 py-1 text-left hover:border-teal-500 hover:bg-cp-surface-2"
                    >
                      <span className="truncate font-semibold text-cp-text">
                        {d.name}
                        {d.model && (
                          <span className="ml-1 text-cp-xs font-normal text-cp-text-muted">
                            · {d.model}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-mono text-cp-text-secondary">
                        {d.ip}:{d.port}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {/* v7.9.128 — Drei getrennte Push-Buttons. User kann nur
              Labels oder nur Routing oder beides zusammen pushen. */}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { void handleSendLabels() }}
              disabled={!device || !hasDesktopBridge || sendStatus === 'sending'}
              title={t('videohub.sendLabelsTitle', 'Send INPUT LABELS + OUTPUT LABELS only. Routing on the hub stays untouched.')}
              className="bg-cp-accent text-cp-accent-text px-3 py-1.5 text-cp-xs hover:bg-cp-accent-hover disabled:opacity-50"
            >
              <Icon icon={sendStatus === 'sending' ? Loader2 : Upload} size="xs" className={`mr-1 inline-block align-text-bottom ${sendStatus === 'sending' ? 'animate-spin' : ''}`} />{sendStatus === 'sending' ? '…' : t('export.sendLabels', 'Send labels')}
            </button>
            <button
              type="button"
              onClick={() => { void handleSendRouting() }}
              disabled={!device || !hasDesktopBridge || sendStatus === 'sending'}
              title={t('videohub.sendRoutingTitle', 'Send VIDEO OUTPUT ROUTING only. Labels on the hub unchanged.')}
              className="bg-cp-accent text-cp-accent-text px-3 py-1.5 text-cp-xs hover:bg-cp-accent-hover disabled:opacity-50"
            >
              <Icon icon={sendStatus === 'sending' ? Loader2 : Upload} size="xs" className={`mr-1 inline-block align-text-bottom ${sendStatus === 'sending' ? 'animate-spin' : ''}`} />{sendStatus === 'sending' ? '…' : t('export.sendRouting', 'Send routing')}
            </button>
            <button
              type="button"
              onClick={() => { void handleSendBoth() }}
              disabled={!device || !hasDesktopBridge || sendStatus === 'sending'}
              title={t('videohub.sendBothTitle', 'Labels + routing in ONE push (three blocks back-to-back).')}
              className="bg-purple-800 px-3 py-1.5 text-cp-xs font-semibold hover:bg-purple-700 disabled:opacity-50"
            >
              <Icon icon={sendStatus === 'sending' ? Loader2 : Upload} size="xs" className={`mr-1 inline-block align-text-bottom ${sendStatus === 'sending' ? 'animate-spin' : ''}`} />{sendStatus === 'sending' ? '…' : t('export.sendBoth', 'Send labels + routing')}
            </button>
          </div>
          {hubState && (
            <div className="mt-1.5 border border-sky-700/40 bg-sky-950/30 p-1.5 text-cp-xs text-sky-100">
              <span className="font-semibold">{t('videohub.hubStatus', 'Hub status:')}</span>{' '}
              {hubState.modelName ?? t('export.unknown', 'Unknown')}{' '}
              {hubState.friendlyName && `("${hubState.friendlyName}")`}
              {hubState.videoInputs && hubState.videoOutputs && (
                <span className="ml-1 text-cp-accent">
                  {' '}· {hubState.videoInputs}×{hubState.videoOutputs}
                </span>
              )}
              {(() => {
                const lockedCount = Object.values(hubState.outputLocks).filter(
                  (v) => v !== 'unlocked',
                ).length
                return lockedCount > 0 ? (
                  <span className="ml-2 bg-amber-900/40 px-1 py-0.5 text-amber-200">
                    <Icon icon={Lock} size="xs" className="mr-1 inline-block align-text-bottom" />{lockedCount} Output{lockedCount !== 1 ? 's' : ''} {t('export.locked', 'locked')}
                  </span>
                ) : null
              })()}
              {/* Plan gegen Geraet: die Differenz sichtbar machen, statt sie
                  still aufzuloesen. Uebernehmen ist eine Entscheidung. */}
              {(() => {
                const diff = routingDifferences(routing, hubState.routing)
                if (diff.length === 0) {
                  return (
                    <span className="ml-2 text-emerald-300">
                      {t('videohub.routingMatches', 'Routing matches the plan.')}
                    </span>
                  )
                }
                return (
                  <span className="ml-2">
                    <span className="bg-amber-900/40 px-1 py-0.5 text-amber-200">
                      {fmt(
                        t('videohub.routingDiffers', '{n} crosspoint(s) differ from the plan'),
                        { n: diff.length },
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRouting({ ...hubState.routing })
                        logEvent(
                          `Hub-Routing in den Plan übernommen (${diff.length} Kreuzpunkte geändert).`,
                        )
                      }}
                      className="ml-1.5 border border-sky-600/60 px-1.5 py-0.5 text-sky-100 hover:bg-sky-900/40"
                      title={t(
                        'videohub.adoptTitle',
                        'Replaces the planned routing with the hub state that was read. Until then the plan stays unchanged — a status read is an observation, not a plan change.',
                      )}
                    >
                      {t('videohub.adopt', 'adopt into the plan')}
                    </button>
                  </span>
                )
              })()}
            </div>
          )}
          {sendStatus !== 'idle' && (
            <div
              className={`mt-1.5 p-1.5 text-cp-xs ${
                sendStatus === 'ok'
                  ? 'bg-emerald-950 text-emerald-300'
                  : sendStatus === 'error'
                    ? 'bg-red-950 text-red-300'
                    : 'bg-cp-surface-4 text-cp-text-secondary'
              }`}
            >
              {sendStatus === 'ok' && '✓ '}
              {sendStatus === 'error' && '✗ '}
              {sendMessage}
            </div>
          )}
          {/* v7.9.128 — Activity-Log (VideoHubSim-Style): rolling list
              der letzten 50 Events (Sende-Versuche, Salvos, Connection-
              Wechsel). Hilft beim Debuggen ("warum sagt Hub jetzt
              NAK"). Wird beim Dialog-Close vergessen. */}
          {activityLog.length > 0 && (
            <details className="mt-2 text-cp-xs">
              <summary className="cursor-pointer text-cp-text-muted hover:text-cp-text-bright">
                Activity-Log ({activityLog.length})
              </summary>
              <div className="mt-1 max-h-32 space-y-0.5 overflow-auto border border-cp-border-muted bg-cp-surface-3/60 p-1.5 font-mono">
                {activityLog.map((e, i) => (
                  <div
                    key={`${e.ts}-${i}`}
                    className={`whitespace-nowrap ${
                      e.ok ? 'text-cp-text-secondary' : 'text-red-300'
                    }`}
                  >
                    <span className="text-cp-text-faint">
                      {new Date(e.ts).toLocaleTimeString('de-DE')}
                    </span>{' '}
                    {e.text}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        <div className="mb-2 text-cp-xs text-cp-text-muted">{t('videohub.preview', 'Preview')}</div>
        <textarea
          readOnly
          value={preview}
          className="flex-1 min-h-[150px] border border-cp-border bg-cp-surface-3 p-2 font-mono text-cp-xs text-cp-text-bright"
        />

        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!device}
            className="bg-cp-surface-4 px-3 py-1 text-cp-base hover:bg-cp-surface-5 disabled:opacity-50"
          >
            {t('export.toClipboard', 'To clipboard')}
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={!device}
            className="bg-cp-ok text-white px-3 py-1 text-cp-base hover:brightness-110 disabled:opacity-50"
          >
            {t('export.saveAsFile', 'Save as file')}
          </button>
          {/* #389 — Labels.txt re-import: liest die Standard-Labels.txt
              (wie Videohub Setup sie exportiert) und schreibt die Port-
              Namen zurueck auf das aktuelle Canvas-Geraet. */}
          {format === 'labels' && device && (
            <button
              type="button"
              onClick={() => void handleImportLabels()}
              className="bg-cp-accent text-cp-accent-text px-3 py-1 text-cp-base hover:bg-cp-accent-hover"
              title={t('export.importLabelsTitle', 'Import Labels.txt — write port names from a file (e.g. from Videohub Setup) onto this device.')}
            >
              <Icon icon={Upload} size="xs" className="mr-1 inline" />
              {t('export.importLabels', 'Import Labels.txt')}
            </button>
          )}
          {/* #502 — Druckbare Beschriftungs-Labels (Smart-Control-Raster) als
              PDF, gefüllt mit den Quell-/Output-Namen. */}
          {device && (
            <button
              type="button"
              onClick={handleExportLabelsPdf}
              className="inline-flex items-center gap-1 bg-cp-accent text-cp-accent-text px-3 py-1 text-cp-base hover:bg-cp-accent-hover"
              title={t('videohub.labelsPdfTitle', 'Generate printable label strips (Smart Control grid) as PDF — to print and cut out.')}
            >
              <Icon icon={Tag} size="sm" />
              {t('videohub.labelsPdf', 'Labels PDF')}
            </button>
          )}
        </div>
      </div>
    </div>
    </BodyPortal>
  )
}

