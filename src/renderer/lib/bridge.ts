import { tr, format } from './i18n'
import type { EmuChange, EmuKind, EmuStartRequest, EmuStatus, EmuValues } from '../types/emulator'
import { acceptFuerGeraet } from './pickFile'
import type { CablePlannerProject } from '../types/project'
import type { NetboxRack, NetboxSite, NetboxSnapshot } from '../types/netbox'
import type { ErpLine } from '../lager'
import type { ErpProjectList, ErpTestResult, ErpVendorInfo } from '../types/erp'
import type { AttachResult, ReceiptContent } from '../types/receipt'
import type { AnhangErgebnis } from '../types/anhang'
import type { IfcModellAblehnung, IfcModellErgebnis, IfcModellVerweis } from '../types/ifcModell'
import type { LauscherZustand, OscEmpfang, OscLauscherConfig } from '../types/showControl'
import { downloadBlob } from './downloadBlob'
import { createWebDeviceLibraryApi } from './deviceLibraryWeb'
import { createWebCloudApi, type CloudBridge } from './cloudWeb'
import type { DeviceLibraryApi } from '../types/deviceLibrary'

export type StreamSnapshotResult =
  | { ok: true; dataUri: string; fetchedAt: string }
  | {
      ok: false
      code:
        | 'invalid-url'
        | 'unreachable'
        | 'http'
        | 'not-image'
        | 'too-large'
        | 'desktop-only'
        // Nachtrag #946
        | 'not-local'
        | 'no-ffmpeg'
        | 'unsupported'
        | 'busy'
      status?: number
    }

/** Nachtrag #946 — was die Kachel beim Main-Prozess anfragt. */
export interface StreamSnapshotRequest {
  /** Schluesselbund-Account der Zugangsdaten (`zugangsSchluessel`). */
  credentialId: string
  weg: 'http' | 'ffmpeg'
  protocol: string
  url: string
}

/** larszu/lz-scopes#15 — Anfrage fuer Live-Scopes; Riegel in `streamScopeService.ts`. */
export interface StreamScopeRequest {
  /** Vom Renderer gewaehlt; benennt den MessagePort, der zurueckkommt. */
  id: string
  credentialId: string
  protocol: string
  url: string
  depth: 8 | 16
  width: number
}

export type StreamScopeStartResult =
  | { ok: true }
  | { ok: false; code: 'invalid-url' | 'unsupported' | 'not-local' | 'no-ffmpeg' | 'busy' | 'desktop-only' }

/** Ein Bildschirm dieses Rechners, fuer die Testbild-Ausgabe. */
export interface TestPatternScreen {
  id: number
  label: string
  width: number
  height: number
  primary: boolean
}

/**
 * BEDARF 133 — was die Freigabe anbietet, und was sie zurueckhaelt.
 *
 * `withheld` ist kein Zusatz, sondern die zweite Haelfte der Auskunft: eine
 * zurueckgehaltene Adresse, die niemand nennt, ist fuer den Nutzer dasselbe
 * wie eine, die es nicht gibt — und dann sucht er den Fehler in der
 * Netzwerktechnik statt in einer Entscheidung, die diese Anwendung getroffen
 * hat.
 */
/**
 * B-6 — die Antwort des Tally-Pi, wie sie aus main zurueckkommt.
 *
 * `error` ist gesetzt, WANN IMMER `ok` false ist, und nie leer. Ein
 * Fehlschlag ohne Grund waere fuer den Nutzer dasselbe wie kein Fehlschlag:
 * er saehe „ging nicht" und wuesste nicht, ob die Adresse falsch ist, der Pi
 * aus, oder die Karte abgelehnt wurde.
 */
export interface PiAntwort {
  ok: boolean
  status?: number
  json?: unknown
  text?: string
  error?: string
}

/** #872 — was der lokale MCP-Server ueber sich sagt. Ohne das Token. */
export interface McpStatus {
  running: boolean
  port: number
  url: string
  /** Vor weniger als zwei Minuten hat ein Client gefragt. */
  verbunden: boolean
  /** #873 — ob schreibende Werkzeuge angeboten werden. */
  schreibenErlaubt: boolean
  /** #1068 — Wunschport belegt, Server laeuft auf einem zufaelligen. */
  ausweichPort: boolean
}

export interface McpEinstellungen {
  an: boolean
  schreibenErlaubt: boolean
  port: number
}

export interface MobileShareInfo {
  port: number
  urls: string[]
  hasProject: boolean
  withheld: { address: string; reach: string; reason: string }[]
}

type OpenProjectResponse = {
  filePath: string
  data: CablePlannerProject
}

/** Ein ausgegebenes Dokument, wie es im Register steht. */
export interface DocumentLogRecord {
  docId: string
  label: string
  /** Der Stand, der auf dem Blatt steht. Acht Hex-Zeichen. */
  stand: string
  emittedAt: string
  project: string
  projectPath?: string
  /**
   * BEDARF 11 — wer das Blatt bekommen hat (Abteilung, Rolle oder Name).
   *
   * Freitext und keine Aufzaehlung: welche Abteilungen es gibt, weiss dieses
   * Programm nicht, und eine feste Liste draengte die Haelfte der Faelle in
   * „Sonstige" — womit die Trennung wieder weg waere, um die es geht.
   * Fehlt das Feld, ist der Empfaenger nicht genannt; das ist etwas anderes
   * als „an niemanden".
   */
  recipient?: string
}

export interface DocumentLogFile {
  version: 1
  entries: DocumentLogRecord[]
  /** Wie viele Eintraege der Verfall entfernt hat — nie verschwiegen. */
  dropped: number
}

export interface AtemInputSummary {
  inputId: number
  longName: string
  shortName: string
  /** InternalPortType: External=0, Black=1, ColorBars=2, ColorGenerator=3,
   *  MediaPlayerFill=4, MediaPlayerKey=5, SuperSource=6, ExternalDirect=7,
   *  MEOutput=128, Auxiliary=129, Mask=130, MultiViewer=131. */
  portType?: number
  /** ExternalPortType bitmask: SDI=1, HDMI=2, Component=4, Composite=8,
   *  SVideo=16, XLR=32, AESEBU=64, RCA=128, Internal=256, TSJack=512,
   *  MADI=1024, TRSJack=2048, RJ45=4096. */
  externalPortType?: number
  /** true wenn der ATEM noch seine Werks-Default-Labels traegt. Wir
   *  pre-fillen aus dem Canvas nur wenn entweder default oder leer,
   *  damit eine bestehende User-Beschriftung nicht ueberschrieben wird. */
  areNamesDefault?: boolean
  sourceAvailability?: number
}

/** v7.9.128 — Vollstaendiger State-Dump eines Videohubs (parsed). */
export interface VideohubState {
  protocolVersion?: string
  modelName?: string
  friendlyName?: string
  uniqueId?: string
  videoInputs?: number
  videoOutputs?: number
  inputLabels: Record<number, string>
  outputLabels: Record<number, string>
  outputLocks: Record<number, 'unlocked' | 'locked-other' | 'locked-self'>
  routing: Record<number, number>
  takeMode?: boolean
}

export interface AtemMultiviewerWindow {
  windowIndex: number
  sourceId: number
  longName: string
  shortName: string
  portType?: number
  safeTitle?: boolean
  audioMeter?: boolean
  /** #1457 — Fenster kennt den Schalter (ATEM Mini: nein). */
  supportsSafeTitle?: boolean
  supportsAudioMeter?: boolean
}

export interface AtemMultiviewer {
  index: number
  layout: number
  programPreviewSwapped: boolean
  windows: AtemMultiviewerWindow[]
}

export interface AtemStateSummary {
  productIdentifier: string
  model?: number
  apiVersion?: { major: number; minor: number }
  mixEffects?: number
  auxiliaries?: number
  inputs: AtemInputSummary[]
  multiViewers?: (AtemMultiviewer | null)[]
  /**
   * Was gerade auf Sendung ist — je Mix-Effect. Optional, weil eine aeltere
   * `main`-Fassung (etwa im Browser-Betrieb) das Feld nicht liefert; die
   * Tally-Anzeige zeigt dann nichts statt etwas Erfundenes.
   */
  mixEffectStates?: {
    index: number
    programInput?: number
    previewInput?: number
    inTransition?: boolean
  }[]
}

export interface AtemConnectResult {
  ip: string
  summary: AtemStateSummary | null
}

/** #413/#471 — eine im LAN per mDNS gefundene, offene Live-Session. */
export interface DiscoveredCollabSession {
  name: string
  room: string
  project: string
  host: string
  signaling: string
  address: string
}

export type CablePlannerApi = {
  /** Initiative 9 — Stream-Key je Ausspielziel. Der Wert steht NIE im
   *  Projekt; siehe `types/delivery.ts`. */
  streamKey: {
    get: (id: string) => Promise<string | null>
    has: (id: string) => Promise<boolean>
    save: (id: string, key: string) => Promise<boolean>
    delete: (id: string) => Promise<boolean>
  }
  credentials: {
    /**
     * `getToken` fehlt mit Absicht. Das Rentman-Token bleibt im
     * Main-Prozess; der Renderer fragt nur, OB eines hinterlegt ist.
     * Siehe `src/main/ipc/credentialsIpc.ts`.
     */
    hasToken: () => Promise<boolean>
    saveToken: (token: string) => Promise<boolean>
    deleteToken: () => Promise<boolean>
    testToken: () => Promise<{ ok: boolean; message: string }>
  }
  /** Echte Suchergebnisse (DuckDuckGo-HTML + Treffer-Seiten), nur am Desktop. */
  webSearch: {
    search: (query: string) => Promise<{
      hits: { title: string; url: string; snippet: string }[]
      pages: { url: string; text: string }[]
    }>
    /** Klartext eines PDF-Datenblatts (leer, wenn nicht lesbar). */
    pdfText: (bytes: Uint8Array) => Promise<string>
  }
  rentman: {
    getProjects: () => Promise<unknown[]>
    getProjectEquipment: (projectId: string) => Promise<unknown[]>
    getEquipment: () => Promise<unknown[]>
    getEquipmentFolders: () => Promise<unknown[]>
    addProjectEquipment: (
      projectId: string,
      equipmentId: string,
      quantity?: number,
    ) => Promise<unknown>
    /** v7.9.110 — Batch-Export in eine 'CablePlanner'-Group im Rentman-
     *  Projekt. Gruppe wird angelegt falls nicht vorhanden. */
    exportToCablePlannerGroup: (
      projectId: string,
      items: Array<{ equipmentId: string; quantity: number }>,
    ) => Promise<{
      added: number
      failed: Array<{ equipmentId: string; quantity: number; error: string }>
      groupId: string | null
      groupCreated: boolean
      subprojectId: string | null
    }>
    /** Das Material des GANZEN Projekts im Lager reservieren. Der Export tut
     *  das nicht von selbst; vor dem Aufruf fragen. */
    reserveProject: (projectId: string) => Promise<boolean>
  }
  /**
   * Roadmap-Initiative 5 — Register der ausgegebenen Dokumente. Im Browser
   * gibt es keinen dauerhaften Speicher dafuer; der Fallback fuehrt es fuer
   * die Sitzung im Speicher und sagt es der Oberflaeche ueber `persistent`.
   */
  documentLog: {
    read: () => Promise<DocumentLogFile>
    append: (entry: DocumentLogRecord) => Promise<DocumentLogFile>
    clear: () => Promise<DocumentLogFile>
  }
  /**
   * Bedarf 97 — Belegdateien an Auslagenzeilen. Im Browser gibt es keinen Ort
   * neben dem Projekt; der Fallback lehnt deshalb benannt ab („noch nicht
   * gespeichert") statt so zu tun, als haette er den Beleg genommen.
   */
  receipt: {
    pick: (projectPath?: string) => Promise<{ canceled: boolean; results: AttachResult[] }>
    attach: (projectPath: string | undefined, sourcePath: string) => Promise<AttachResult>
    read: (projectPath: string | undefined, storedAs: string) => Promise<ReceiptContent>
    reveal: (projectPath: string | undefined, storedAs: string) => Promise<boolean>
  }
  /**
   * Anhänge neben dem Projekt. Im Browser gibt es keinen Ort dafür; der
   * Fallback lehnt benannt ab und meldet jede Datei als nicht vorhanden,
   * statt eine Ablage vorzutäuschen.
   */
  attachment: {
    pick: (projectPath?: string) => Promise<{ canceled: boolean; results: AnhangErgebnis[] }>
    present: (projectPath: string | undefined, storedAs: string[]) => Promise<Record<string, boolean>>
    reveal: (projectPath: string | undefined, storedAs: string) => Promise<boolean>
    /** #1186 — Bild oder PDF fuer die Vorschau; `null` fuer alles andere. */
    preview: (projectPath: string | undefined, storedAs: string) => Promise<{ mediaType: string; daten: Uint8Array } | null>
  }
  /**
   * #1357 — das verknuepfte IFC-Modell (Huelle im Gebaeude 3D). Im Browser
   * gibt es keinen Pfad: der Fallback haelt die gewaehlte Datei fuer diese
   * Sitzung im Speicher, nach dem Neuladen ist sie neu zu waehlen.
   */
  ifcModel: {
    /** Pfad einer im Dateidialog gewaehlten Datei; im Browser der blosse Name. */
    pathForFile: (file: File) => string
    link: (projectPath: string | undefined, absPath: string) => Promise<IfcModellErgebnis>
    read: (
      projectPath: string | undefined,
      pfad: string,
    ) => Promise<{ ok: true; daten: Uint8Array; verweis: IfcModellVerweis } | { ok: false; reason: IfcModellAblehnung }>
    pack: (projectPath: string | undefined, pfad: string) => Promise<IfcModellErgebnis>
  }
  /**
   * E-23 — der eingehende OSC-Lauscher.
   *
   * `start` gibt IMMER einen Zustand zurueck, auch den gescheiterten: aus
   * einem stillen `undefined` liest jemand „laeuft wohl", und genau das ist
   * die Entwarnung, die E-23 ausschliesst.
   */
  showControl: {
    start: (config: OscLauscherConfig) => Promise<LauscherZustand>
    stop: () => Promise<LauscherZustand>
    state: () => Promise<{ zustand: LauscherZustand; meldungen: OscEmpfang[] }>
    clear: () => Promise<{ zustand: LauscherZustand; meldungen: OscEmpfang[] }>
    onUpdate: (
      cb: (payload: { zustand: LauscherZustand; meldungen: OscEmpfang[] }) => void,
    ) => () => void
  }
  /**
   * B-6 / E-7 — der Direktweg zum Tally-Pi.
   *
   * `read` und `write` getrennt: der Schreibvorgang loescht auf dem Pi jede
   * Rolle, die der Plan nicht nennt. Wer ihn ausloest, soll vorher gesehen
   * haben, was verschwindet.
   *
   * Beide antworten IMMER mit `{ ok }` und im Fehlerfall mit `error` — nie
   * mit `undefined`. Aus einem stillen Ergebnis liest jemand „ist auf dem
   * Pi", und das ist der Glaube, gegen den dieser Weg gebaut ist.
   */
  tally: {
    read: (adresse: string) => Promise<PiAntwort>
    write: (adresse: string, devices: unknown[]) => Promise<PiAntwort>
  }
  /**
   * Die LZ Camera Bridge des Raums. In der Desktop-App ein WebSocket im
   * Main-Prozess; im Browser ein WebSocket des Renderers — die Bruecke steht
   * im selben Netz und spricht nur JSON, deshalb ist das hier ausnahmsweise
   * kein „braucht die Desktop-App".
   */
  /** #1240 Stufe 5: die Simulation als ATEM bzw. Videohub im Netz. Nur in der Desktop-App. */
  emulator: {
    start: (req: EmuStartRequest) => Promise<EmuStatus>
    stop: (kind: EmuKind) => Promise<EmuStatus>
    status: (kind: EmuKind) => Promise<EmuStatus>
    update: (kind: EmuKind, equipmentId: string, values: EmuValues) => Promise<EmuStatus>
    onChanged: (cb: (c: EmuChange) => void) => () => void
  }
  /** Green-GO live ueber OSC (Geraeteskript osc-remote.gg5t). Nur in der Desktop-App: UDP geht im Browser nicht. */
  greengo: {
    connect: (a: { host: string; port: number }) => Promise<{ ok: boolean; message: string }>
    disconnect: () => Promise<{ ok: boolean; message: string }>
    send: (path: string, args: number[]) => Promise<{ ok: boolean; message: string }>
    status: () => Promise<{ connected: boolean; host: string | null; port: number | null; lastHeard: number }>
    onEvent: (cb: (msg: Record<string, unknown>) => void) => () => void
  }
  camera: {
    connect: (address: { host: string; port: number }) => Promise<{ ok: boolean; message: string }>
    disconnect: () => Promise<{ ok: boolean; message: string }>
    send: (msg: { type: string } & Record<string, unknown>) => Promise<{ ok: boolean; message: string }>
    status: () => Promise<{ connected: boolean; address: { host: string; port: number } | null }>
    onEvent: (cb: (msg: Record<string, unknown>) => void) => () => void
  }
  project: {
    newProject: () => Promise<boolean>
    openProject: () => Promise<OpenProjectResponse | null>
    saveProject: (project: CablePlannerProject, currentPath?: string) => Promise<string | null>
    saveProjectAs: (project: CablePlannerProject) => Promise<string | null>
    getRecentProjects: () => Promise<string[]>
    /**
     * Roadmap-Initiative 5 — zweiten Plan-Stand nur zum VERGLEICHEN lesen.
     * Laedt nichts und schreibt nichts in die Recent-Liste. `data: null`
     * heisst „Datei gewaehlt, aber kein lesbares JSON" — der Aufrufer sagt
     * das dem Nutzer, statt an einem Parse-Fehler zu sterben.
     */
    openForCompare: () => Promise<{ filePath: string; data: unknown } | null>
    /** v7.9.3 — Viewer-File-Export (.cpviewer Extension). */
    exportViewer: (project: CablePlannerProject) => Promise<string | null>
    /** v7.9.3 — Annotations aus einer Viewer-Datei zurück-importieren. */
    importAnnotations: () => Promise<{ filePath: string; annotations: unknown[] } | null>
    /** #pre-sale — beim Kaltstart per OS-Doppelklick übergebene Datei abholen. */
    getLaunchFile: () => Promise<OpenProjectResponse | null>
    /** #pre-sale — bei laufender App geöffnete Datei (second-instance/open-file). */
    onOpenExternal: (cb: (payload: OpenProjectResponse) => void) => () => void
  }
  /** #597 — self-hosted NetBox-Instanz. baseUrl kommt aus den Settings und
   *  wird im Main-Prozess validiert; das Token bleibt im Schlüsselbund und
   *  wird nie an den Renderer zurückgegeben (daher nur `hasToken`). */
  netbox: {
    saveToken: (token: string) => Promise<boolean>
    hasToken: () => Promise<boolean>
    deleteToken: () => Promise<boolean>
    normalizeUrl: (url: string) => Promise<{ ok: true; url: string } | { ok: false; message: string }>
    testConnection: (baseUrl: string) => Promise<{ ok: boolean; message: string; version?: string }>
    getSites: (baseUrl: string) => Promise<NetboxSite[]>
    getRacks: (baseUrl: string, siteId?: number) => Promise<NetboxRack[]>
    fetchSnapshot: (
      baseUrl: string,
      scope: 'site' | 'rack',
      scopeId: number,
    ) => Promise<NetboxSnapshot>
  }
  /** Übrige Mietsoftware. Offene Felder (Adresse, Subdomain, Benutzer)
   *  kommen aus den Einstellungen und werden im Main-Prozess geprüft; die
   *  Geheimnisse bleiben im Schlüsselbund und kommen nie zurück — deshalb
   *  nur `hasSecrets`. */
  erp: {
    vendors: () => Promise<ErpVendorInfo[]>
    hasSecrets: (vendor: string) => Promise<Record<string, boolean>>
    /** `fields` nennt die Adresse, fuer die das Geheimnis gilt. Main gibt es
     *  an keine andere weiter. */
    saveSecret: (vendor: string, field: string, value: string, fields: Record<string, string>) => Promise<boolean>
    deleteSecrets: (vendor: string) => Promise<boolean>
    test: (vendor: string, fields: Record<string, string>) => Promise<ErpTestResult>
    projects: (vendor: string, fields: Record<string, string>, search?: string) => Promise<ErpProjectList>
    lines: (vendor: string, fields: Record<string, string>, projectId: string) => Promise<ErpLine[]>
  }
  /** #1240 Stufe 6 — IS-04-Registry einlesen. Die URL nur im Desktop. */
  nmos: {
    openFile: () => Promise<{ ok: true; value: { fileName: string; text: string } } | { ok: false; message: string } | null>
    fetchRegistry: (
      url: string,
    ) => Promise<{ ok: true; value: { url: string; resources: Record<string, unknown[]> } } | { ok: false; message: string }>
  }
  graphml: {
    openFile: () => Promise<{ filePath: string; fileName: string; xml: string } | null>
  }
  atem: {
    connect: (ip: string) => Promise<AtemConnectResult>
    disconnect: () => Promise<{ ok: boolean }>
    getState: () => Promise<AtemStateSummary | null>
    setInputName: (payload: {
      inputId: number
      longName: string
      shortName: string
    }) => Promise<{ ok: boolean }>
    bulkSetInputNames: (payload: {
      entries: { inputId: number; longName: string; shortName: string }[]
    }) => Promise<{ count: number }>
    getEvents: () => Promise<string[]>
    getStatus: () => Promise<{ connected: boolean; ip: string | null }>
    /** #1457 — Safe-Title/Audiometer eines Multiviewer-Fensters schalten (ATEM-Fensterindex). */
    setMvWindowFlag: (args: {
      mvIndex: number
      windowIndex: number
      flag: 'safeTitle' | 'audioMeter'
      enabled: boolean
    }) => Promise<{ ok: boolean }>
    applyMvConfig: (config: {
      multiViewers: {
        index: number
        layout: number
        programPreviewSwapped?: boolean
        windows: { windowIndex: number; sourceId: number }[]
      }[]
    }) => Promise<{ applied: number }>
    /** #288 — Live-MV-Setup vom verbundenen ATEM auslesen. Liefert die
     *  Konfiguration im CP-Quadranten-Schema (windowIndex 0..3 + 10..43),
     *  passt also direkt in AtemMvConfig.multiViewers. */
    readMvConfig: () => Promise<{
      multiViewers: Array<{
        index: number
        layout: number
        programPreviewSwapped: boolean
        windows: Array<{ windowIndex: number; sourceId: number }>
      }>
    }>
    /** v7.9.52 — OpenSwitcher-style Live-Audio-State lesen. */
    readAudioConfig: () => Promise<{
      matrix?: {
        sources: Array<{ id: number; name: string }>
        outputs: Array<{ id: number; sourceId: number; name: string }>
      }
      classicMixer?: {
        programOutGain: number
        programOutBalance: number
        programOutFollowFadeToBlack: boolean
        audioFollowVideoCrossfadeTransition: boolean
        inputs: Array<{
          id: number
          mixOption: 'Off' | 'On' | 'AudioFollowVideo'
          gain: number | null
          balance: number
        }>
      }
      inputLabels?: Record<number, { shortName: string; longName: string; externalPortType?: string }>
    } | null>
    /** v7.9.52 — OpenSwitcher-style: Push einer kompletten oder partiellen
     *  AtemAudioConfig direkt an den verbundenen Switcher. Umgeht den
     *  XML-Import-Schritt von ATEM Software Control. */
    applyAudioConfig: (config: {
      matrix?: { outputs: Array<{ id: number; sourceId: number }> }
      classicMixer?: {
        inputs: Array<{
          id: number
          mixOption: 'Off' | 'On' | 'AudioFollowVideo'
          gain: number | null
          balance: number
        }>
      }
      inputLabels?: Record<number, { shortName: string; longName: string }>
    }) => Promise<{ matrixApplied: number; classicApplied: number; labelsApplied: number }>
    onEvent: (cb: (line: string) => void) => () => void
    /** v7.9.53 — mDNS-Auto-Discovery für ATEM-Switcher im lokalen Netz.
     *  Sucht für timeoutMs (Default 3000) nach "_blackmagic._tcp"-Services. */
    discover: (params?: { timeoutMs?: number }) => Promise<
      Array<{ name: string; ip: string; port: number; model?: string }>
    >
  }
  /** S-2 — Mischer und Kreuzschienen schalten. */
  switcher: {
    send: (
      action: import('../types/switcherControl').ControlAction,
    ) => Promise<{ ok: boolean; message: string }>
    /** S-4 — die eingerichteten Verbindungen einer Companion-Instanz. */
    companionConnections: (params: { host: string; port: number }) => Promise<{
      ok: boolean
      message: string
      connections: unknown
    }>
  }
  /** ATEM-Eingangslabel folgt der Videohub-Route. */
  atemLabelFollow: {
    start: (links: import('./atemLabelFollow').LabelFollowLink[]) => Promise<import('./atemLabelFollow').FollowStatus>
    update: (links: import('./atemLabelFollow').LabelFollowLink[]) => Promise<import('./atemLabelFollow').FollowStatus>
    stop: () => Promise<import('./atemLabelFollow').FollowStatus>
    status: () => Promise<import('./atemLabelFollow').FollowStatus>
    onStatus: (cb: (status: import('./atemLabelFollow').FollowStatus) => void) => () => void
  }
  videohub: {
    sendRouting: (params: { host: string; port: number; block: string }) => Promise<{ ok: boolean; message: string }>
    readState: (params: { host: string; port: number }) => Promise<{
      ok: boolean
      message: string
      state: VideohubState | null
    }>
    /** Issue #248 — mDNS-Auto-Discovery fuer Videohubs (Bonjour). */
    discover: (params?: { timeoutMs?: number }) => Promise<
      Array<{ name: string; ip: string; port: number; model?: string }>
    >
  }
  /** #413/#471 — LAN-Auffindbarkeit offener Live-Kollaborations-Sessions. */
  collabDiscovery: {
    /** Bewirbt die laufende Session per mDNS, damit andere sie finden. */
    advertise: (info: {
      room: string
      project: string
      host: string
      signaling: string
    }) => Promise<{ ok: boolean }>
    /** Nimmt die Bewerbung zurück (Session beendet/Raum gewechselt). */
    unadvertise: () => Promise<{ ok: boolean }>
    /** Durchsucht das LAN für `timeoutMs` nach offenen Sessions. */
    browse: (params?: { timeoutMs?: number }) => Promise<DiscoveredCollabSession[]>
  }
  /** #413 — Lokaler LAN-Signaling-Server für WebRTC-Hosts (siehe
   *  signalingServer.ts). Liefert die `ws://<lan-ip>:<port>`-Adresse, die der
   *  Host via mDNS bewirbt und Beitretende automatisch übernehmen. */
  signaling: {
    start: () => Promise<{ url: string; port: number }>
    stop: () => Promise<{ ok: boolean }>
  }
  logs: {
    rendererError: (payload: { message: string; stack?: string; source?: string }) => void
    /** Absoluter Pfad von `renderer-error.log`; im Browser `null` (keine Datei). */
    path: () => Promise<string | null>
  }
  updater: {
    check: () => Promise<{
      ok: boolean
      current: string
      latest?: string
      available?: boolean
      /** #1378 — gesetzt, wenn die App das Update NICHT selbst einspielen kann. */
      manual?: 'mac-unsigned' | 'portable' | 'protected'
      message?: string
      releaseDate?: string
      notes?: string
    }>
    /** #1544 — erst nach Zustimmung. Fertig meldet `onStatus` mit `downloaded`. */
    download: () => Promise<boolean>
    quitAndInstall: () => Promise<boolean>
    /** Öffnet die Release-Seite der Version im Browser. */
    openDownload: (version?: string) => Promise<boolean>
    onStatus: (
      cb: (s: {
        state: string
        version?: string
        percent?: number
        message?: string
        reason?: 'mac-unsigned' | 'portable'
        stuck?: boolean
        releaseDate?: string
        notes?: string
      }) => void,
    ) => () => void
  }
  sync: {
    readFile: (filePath: string) => Promise<string>
    writeFile: (filePath: string, data: string) => Promise<void>
    exists: (filePath: string) => Promise<boolean>
    acquireLock: (dirPath: string, owner: string) => Promise<{ ok: boolean; lockedBy?: string }>
    releaseLock: (dirPath: string, owner: string) => Promise<void>
  }
  print: {
    /** v7.9.27 — PDF nativ über Electron-Hauptprozess drucken statt
     *  iframe.contentWindow.print(). Liefert true wenn der Print-
     *  Dialog erfolgreich abgeschlossen wurde, false bei Cancel
     *  oder Fehler. */
    pdfBytes: (bytes: Uint8Array) => Promise<boolean>
  }
  library: {
    /** v7.9.33 — Zentraler Library-Ordner (userData/library/). */
    getFolderPath: () => Promise<string>
    revealFolder: () => Promise<string>
    scan: () => Promise<
      Array<{
        kind: 'device' | 'group'
        fileName: string
        fileVersion: number
        modifiedAt: string
        payload: unknown
      }>
    >
    write: (params: {
      kind: 'device' | 'group'
      name: string
      payload: unknown
    }) => Promise<{ fileName: string; fileVersion: number; modifiedAt: string }>
    deleteItem: (params: { kind: 'device' | 'group'; name: string }) => Promise<boolean>
  }
  /** Geraetebibliothek. Desktop: Abruf und Token im Main-Prozess; Web: direkt, Token in localStorage. */
  deviceLibrary: DeviceLibraryApi
  /** #946 — Standbild fuer die Stream-Vorschau, geholt im Main-Prozess. */
  streamPreview: {
    snapshot: (req: StreamSnapshotRequest) => Promise<StreamSnapshotResult>
  }
  /** larszu/lz-scopes#15 — Live-Scopes; die Bilder kommen ueber einen MessagePort (`lib/scopeFeed.ts`). */
  streamScope: {
    start: (req: StreamScopeRequest) => Promise<StreamScopeStartResult>
    stop: (id: string) => Promise<void>
  }
  /** larszu/lz-scopes#15 — Testbild im Vollbild auf einem Bildschirm dieses Rechners. */
  testPattern: {
    screens: () => Promise<TestPatternScreen[]>
    show: (displayId: number, png: Uint8Array) => Promise<{ ok: boolean }>
    close: (displayId?: number) => Promise<void>
  }
  /** Nachtrag #946 — Zugangsdaten der Geraete-Streams. Kein `get`: nur main braucht sie. */
  streamCredential: {
    has: (id: string) => Promise<boolean>
    save: (id: string, secrets: string) => Promise<boolean>
    delete: (id: string) => Promise<boolean>
  }
  /** #871/#870 — Cloud-Projekte mit dem Konto der Geraetebibliothek. Typisiert in `lib/cloud.ts`. */
  cloud: CloudBridge
  /** #872 — der lokale MCP-Server. Nur lesend, aus als Vorgabe. */
  mcp: {
    start: () => Promise<McpStatus & { token: string }>
    stop: () => Promise<{ ok: boolean }>
    status: () => Promise<McpStatus>
    setSchreibmodus: (an: boolean) => Promise<McpStatus>
    einstellungen: () => Promise<McpEinstellungen>
    setPort: (port: number) => Promise<McpEinstellungen>
    token: () => Promise<{ token: string }>
    resetToken: () => Promise<{ token: string }>
    onFrage: (
      cb: (frage: { id: string; werkzeug: string; args: Record<string, unknown> }) => void,
    ) => () => void
    beantworten: (antwort: {
      id: string
      daten?: Record<string, unknown>
      text?: string
      fehler?: string
    }) => void
  }
  mobileShare: {
    start: () => Promise<MobileShareInfo>
    stop: () => Promise<{ ok: boolean }>
    status: () => Promise<MobileShareInfo & { running: boolean }>
    setProject: (project: unknown) => Promise<{ ok: boolean }>
    /** Bedarf 39 — der fertige Crew-Kalender fuer den abonnierbaren Feed. */
    setCrewCalendar: (ics: string | null) => Promise<{ ok: boolean }>
    /** B-42 Inkrement 2b — der berechnete Pruefbild-Plan fuer den Rundgang. */
    setPatternPlan: (json: string | null) => Promise<{ ok: boolean }>
    /** Bedarf 109 — ob das Handy zurueckschreiben darf. Vorgabe: nur lesen. */
    setWriteMode: (
      mode: 'read-only' | 'contribute',
    ) => Promise<{ ok: boolean; writeMode: 'read-only' | 'contribute' }>
    getWriteMode: () => Promise<{ writeMode: 'read-only' | 'contribute' }>
    /**
     * E-3 — Zugriff auf die Anlagen-Zugangscodes. Gibt den zweiten Token
     * EINMAL beim Einschalten zurueck; nachschlagen kann man ihn nicht.
     */
    setPincodeAccess: (on: boolean) => Promise<{ ok: boolean; token: string }>
    /** E-3 — die Codes im Hauptprozess hinterlegen. Sie gehen nirgends sonst hin. */
    setPincodes: (
      codes: { label: string; value: string }[] | null,
    ) => Promise<{ ok: boolean; on: boolean; count: number }>
    pincodeStatus: () => Promise<{ on: boolean; count: number }>
    /**
     * BEDARF 133 — Adressen ueber das LAN hinaus freigeben.
     *
     * Ausdruecklich und nur fuer diese Sitzung: `stop` setzt es im
     * Main-Prozess zurueck. Eine Freigabe, die sich aus der Netzwerkkarte
     * ergibt, ist keine Entscheidung.
     */
    setAllowBeyondLan: (allow: boolean) => Promise<MobileShareInfo>
    /** v7.9.3 — Listener für CheckState-Updates vom Mobile-Viewer.
     *  Wird vom Renderer registriert; der Main-Prozess schickt
     *  'mobileShare:checksUpdate' Events sobald POST /checks
     *  reinkommt. Gibt eine Unsubscribe-Funktion zurück. */
    /** B-42 Inkrement 2b — eine Sichtpruefung vom Rundgang, vom Telefon. */
    onPatternCheck: (
      cb: (check: {
        quelleId: string
        equipmentId: string
        portId?: string
        gesehen: string
        gesehenerName?: string
        by?: string
        note?: string
      }) => void,
    ) => () => void
    onChecksUpdate: (
      cb: (checks: { ports: Record<string, boolean>; cables: Record<string, boolean> }) => void,
    ) => () => void
    /** v7.9.54 — Listener für Mobile-Cable-Add-Events. */
    onCableAdded: (
      cb: (cable: {
        fromEquipmentId: string
        fromPortId: string
        toEquipmentId: string
        toPortId: string
        name?: string
        type?: string
        length?: number
        color?: string
        notes?: string
      }) => void,
    ) => () => void
    /** Feld-Rückkanal — Listener für Mobile-Pending-Change-Meldungen. */
    onPendingChange: (
      cb: (change: {
        author?: string
        kind: string
        target?: { type: 'cable' | 'equipment'; id?: string; name?: string }
        summary: string
        patch?: Record<string, unknown>
      }) => void,
    ) => () => void
    /** #884 — Listener für Fotos vom Telefon. */
    onFoto: (
      cb: (foto: {
        dataUri: string
        breite: number
        hoehe: number
        zeigtAuf?: { equipmentId?: string; cableId?: string }
        notiz?: string
      }) => void,
    ) => () => void
  }
}

import { STORAGE_KEYS } from './storageKeys'

const TOKEN_KEY = STORAGE_KEYS.webToken
const RECENTS_KEY = STORAGE_KEYS.webRecents

export const hasDesktopBridge = Boolean(window.cablePlanner)

const loadRecents = (): string[] => {
  try {
    const raw = localStorage.getItem(RECENTS_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

const saveRecents = (items: string[]) => {
  localStorage.setItem(RECENTS_KEY, JSON.stringify(items.slice(0, 10)))
}

const pushRecent = (item: string) => {
  const next = [item, ...loadRecents().filter((entry) => entry !== item)]
  saveRecents(next)
}

// zugangsdaten: eigener speicherweg
//
// Das ist "Projekt als Datei speichern" — die eigene Datei des Nutzers, die er
// gleich wieder oeffnet. Hier zu strippen waere kein Schutz, sondern
// Datenverlust: beim naechsten Oeffnen fehlten die Zugangsdaten seiner eigenen
// Anlage. Die Marke steht an der Stelle und nicht in einer Ausnahmeliste in
// `tests/credentialExits.test.ts` — eine Liste dort waere wieder der
// Kenntnisstand ihres Autors, und genau das war der Fehler, den die Pruefung
// abloest.
const downloadJson = (project: CablePlannerProject, suggestedFileName: string) =>
  downloadBlob(suggestedFileName, JSON.stringify(project, null, 2), 'application/json')

/**
 * Normalise whatever the user pasted into the Rentman token field.
 * JWTs consist strictly of [A-Za-z0-9._-] so we can aggressively strip
 * whitespace, newlines, zero-width/BOM characters, surrounding quotes and
 * a leading "Bearer " / "bearer " prefix that users sometimes include
 * when copying from Rentman's UI.
 */
const normalizeToken = (raw: string | null | undefined): string => {
  if (!raw) return ''
  let t = String(raw)
  // Strip BOM, zero-width and non-breaking spaces that commonly sneak in on paste.
  // eslint-disable-next-line no-control-regex
  t = t.replace(/[\u0000-\u001f\u007f-\u00a0\u2000-\u200f\u2028-\u202f\u205f-\u206f\ufeff]/g, '')
  t = t.trim()
  // Repeatedly strip surrounding quotes and "Bearer " prefixes until stable.
  for (let i = 0; i < 3; i++) {
    const before = t
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
      t = t.slice(1, -1).trim()
    }
    if (/^bearer\s+/i.test(t)) {
      t = t.replace(/^bearer\s+/i, '').trim()
    }
    if (t === before) break
  }
  // JWT charset only — discard anything else.
  t = t.replace(/[^A-Za-z0-9._-]/g, '')
  return t
}

const isLikelyJwt = (t: string): boolean => /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t)

const getWebToken = async () => {
  const token = normalizeToken(localStorage.getItem(TOKEN_KEY))
  if (!token) {
    throw new Error('No Rentman token configured. Open Settings and save your token.')
  }
  return token
}

const extractArray = (data: unknown): unknown[] => {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>
    if (Array.isArray(record.data)) return record.data
    if (Array.isArray(record.results)) return record.results
    if (Array.isArray(record.items)) return record.items
    if (record.response && typeof record.response === 'object') {
      const nested = record.response as Record<string, unknown>
      if (Array.isArray(nested.data)) return nested.data
    }
  }
  return []
}

const fetchRentmanJson = async (path: string): Promise<unknown> => {
  const token = await getWebToken()
  if (!isLikelyJwt(token)) {
    throw new Error(
      `Token does not look like a Rentman JWT (expected three dot-separated base64url segments). Open Settings and paste the token again.`,
    )
  }
  const authHeader = `Bearer ${token}`
  const response = await fetch(`/api/rentman${path}`, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'follow',
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
    },
  })

  const text = await response.text()
  if (!response.ok) {
    // Ohne Ausschnitt des Tokens: Fehlertexte landen in Protokollen und
    // Bildschirmfotos.
    throw new Error(`Rentman request failed (${response.status}) on ${path}. Server said: ${text.slice(0, 500)}`)
  }
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error(`Rentman returned non-JSON response: ${text.slice(0, 200)}`)
  }
}

/**
 * Rentman defaults to a small page size (usually 25). We paginate using
 * `limit` + `offset` until fewer than `limit` rows come back.
 */
const fetchRentmanPaginated = async (basePath: string): Promise<unknown[]> => {
  const limit = 300
  const joiner = basePath.includes('?') ? '&' : '?'
  const all: unknown[] = []
  let offset = 0

  while (true) {
    const body = await fetchRentmanJson(`${basePath}${joiner}limit=${limit}&offset=${offset}`)
    const page = extractArray(body)
    all.push(...page)
    if (page.length < limit) break
    offset += limit
  }

  return all
}

const isForbiddenForPath = (error: unknown, path: string): boolean => {
  if (!(error instanceof Error)) return false
  return error.message.includes('Rentman request failed (403)') && error.message.includes(`on ${path}`)
}

/** Im Browser gibt es keinen OS-Schluesselbund. Der Stream-Key liegt dann im
 *  `localStorage` — dieselbe Notloesung, die der Rentman-Token dort seit
 *  jeher nutzt.
 *
 *  Was das ist und was nicht: es haelt die EINE Zusage, auf die es ankommt —
 *  der Key steht nicht im Projekt und wandert nicht mit der `.avplan`. Es ist
 *  KEIN Ersatz fuer den Schluesselbund: `localStorage` ist unverschluesselt
 *  und jedem Skript auf derselben Herkunft zugaenglich. Deshalb ist die
 *  Desktop-App der vorgesehene Ort fuer echte Keys, und deshalb steht das
 *  hier statt in einem Kommentar, den niemand liest. */
const STREAM_KEY_WEB_PREFIX = 'cablePlanner.streamKey.'

/** Browser-Weg zur Bruecke: ein WebSocket des Renderers, siehe `CablePlannerApi.camera`. */
const webCameraBridge = (() => {
  // Eine Antwortform; der Text kommt immer gewickelt herein (tr), leer bei Erfolg.
  const antwort = (ok: boolean, text: string) => ({ ok, message: text })
  const nein = (text: string) => antwort(false, text)
  const JA_VERBUNDEN = antwort(true, '')
  let ws: WebSocket | null = null
  let address: { host: string; port: number } | null = null
  const listeners = new Set<(msg: Record<string, unknown>) => void>()
  const emit = (msg: Record<string, unknown>) => {
    for (const l of listeners) l(msg)
  }
  return {
    connect: (a: { host: string; port: number }) =>
      new Promise<{ ok: boolean; message: string }>((resolve) => {
        const host = a.host.trim()
        const port = Number.isInteger(a.port) && a.port > 0 ? a.port : 9700
        if (!host) return resolve(nein(tr('bridge.camera.noAddress', 'No bridge address.')))
        if (ws && ws.readyState === WebSocket.OPEN && address?.host === host && address.port === port) {
          return resolve(JA_VERBUNDEN)
        }
        ws?.close()
        let settled = false
        const sock = new WebSocket(`ws://${host}:${port}`)
        ws = sock
        address = { host, port }
        sock.onopen = () => {
          settled = true
          emit({ type: 'bridge', status: 'connected', address })
          resolve(JA_VERBUNDEN)
        }
        sock.onmessage = (ev) => {
          try {
            emit(JSON.parse(String(ev.data)))
          } catch {
            /* nur JSON */
          }
        }
        sock.onerror = () => {
          if (!settled) {
            settled = true
            resolve(nein(format(tr('bridge.camera.noAnswer', 'Bridge {addr} does not answer.'), { addr: `${host}:${port}` })))
          }
        }
        sock.onclose = () => {
          if (ws === sock) {
            ws = null
            emit({ type: 'bridge', status: 'disconnected' })
          }
          if (!settled) {
            settled = true
            resolve(nein(format(tr('bridge.camera.refused', 'Bridge {addr} did not accept the connection.'), { addr: `${host}:${port}` })))
          }
        }
      }),
    disconnect: async () => {
      ws?.close()
      ws = null
      return JA_VERBUNDEN
    },
    send: async (msg: { type: string } & Record<string, unknown>) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return nein(tr('bridge.camera.notConnected', 'Not connected to the bridge.'))
      ws.send(JSON.stringify(msg))
      return JA_VERBUNDEN
    },
    status: async () => ({ connected: Boolean(ws && ws.readyState === WebSocket.OPEN), address }),
    onEvent: (cb: (msg: Record<string, unknown>) => void) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
  }
})()

const webGreengo = (() => {
  const antwort = (ok: boolean, text: string) => ({ ok, message: text })
  const nurDesktop = () => antwort(false, tr('bridge.greengo.desktopOnly', 'Green-GO live control needs the desktop app — a browser cannot send UDP.'))
  return {
    connect: async () => nurDesktop(),
    disconnect: async () => antwort(true, ''),
    send: async () => nurDesktop(),
    status: async () => ({ connected: false, host: null, port: null, lastHeard: 0 }),
    onEvent: () => () => {},
  }
})()

const webEmulator = (() => {
  const aus = (kind: EmuKind): EmuStatus => ({
    kind,
    equipmentId: '',
    running: false,
    address: null,
    lan: false,
    clients: 0,
    error: tr('bridge.emulator.desktopOnly', 'Offering the device on the network needs the desktop app — a browser cannot open a UDP or TCP server.'),
  })
  return {
    start: async (req: EmuStartRequest) => aus(req.kind),
    stop: async (kind: EmuKind) => aus(kind),
    status: async (kind: EmuKind) => aus(kind),
    update: async (kind: EmuKind) => aus(kind),
    onChanged: () => () => {},
  }
})()

const webFallbackApi: CablePlannerApi = {
  emulator: webEmulator,
  greengo: webGreengo,
  camera: webCameraBridge,
  /**
   * E-23 im Browser: es gibt keinen UDP-Port, und das wird GESAGT statt
   * still nichts zu tun. „Nicht gebunden, weil hier kein Desktop laeuft" ist
   * eine Auskunft; ein stilles „aus" saehe aus wie „laeuft, es kommt nur
   * nichts" — und das ist die Entwarnung, gegen die E-23 geschrieben ist.
   */
  showControl: {
    start: async () => ({
      lage: 'nicht-gebunden' as const,
      grund: tr('bridge.showControl.desktopOnly', 'A browser has no port to listen on — that needs the desktop app.'),
    }),
    stop: async () => ({ lage: 'aus' as const }),
    state: async () => ({ zustand: { lage: 'aus' as const }, meldungen: [] }),
    clear: async () => ({ zustand: { lage: 'aus' as const }, meldungen: [] }),
    onUpdate: () => () => {},
  },
  /**
   * B-6 im Browser: kein Weg zum Pi, und das wird GESAGT.
   *
   * `guide_server.py` schickt keine CORS-Kopfzeilen — ein `fetch` von hier
   * scheiterte am Preflight, und mit `no-cors` waere er abgeschickt, aber
   * unlesbar. Das ist der schlimmste Fall: der Nutzer glaubte, die Karte sei
   * auf dem Pi. Deshalb wird hier gar nicht erst gesendet, sondern geantwortet.
   */
  tally: {
    read: async () => ({
      ok: false,
      error: tr('bridge.tallyPi.desktopOnly', 'Reaching the Tally Pi needs the desktop app — the Pi accepts no request from a browser.'),
    }),
    write: async () => ({
      ok: false,
      error: tr('bridge.tallyPi.desktopOnly', 'Reaching the Tally Pi needs the desktop app — the Pi accepts no request from a browser.'),
    }),
  },
  streamKey: {
    get: async (id: string) => localStorage.getItem(STREAM_KEY_WEB_PREFIX + id),
    has: async (id: string) => Boolean(localStorage.getItem(STREAM_KEY_WEB_PREFIX + id)),
    save: async (id: string, key: string) => {
      const clean = key.trim()
      if (!clean) {
        localStorage.removeItem(STREAM_KEY_WEB_PREFIX + id)
        return false
      }
      localStorage.setItem(STREAM_KEY_WEB_PREFIX + id, clean)
      return true
    },
    delete: async (id: string) => {
      localStorage.removeItem(STREAM_KEY_WEB_PREFIX + id)
      return true
    },
  },
  credentials: {
    // Kein `getToken`: auch die Web-Fassung reicht das Token nicht an den
    // Anwendungscode zurueck. Wer es zum Senden braucht, nimmt
    // `getWebToken()` -- das ist modul-intern und geht nur an api.rentman.net.
    hasToken: async () => Boolean(normalizeToken(localStorage.getItem(TOKEN_KEY) ?? '')),
    saveToken: async (token: string) => {
      const clean = normalizeToken(token)
      if (!clean) {
        localStorage.removeItem(TOKEN_KEY)
        return true
      }
      // `/api/rentman` ist ein Proxy des Entwicklungsservers (vite.config.ts).
      // Im ausgelieferten Web- und Handy-Build gibt es ihn nicht: das Token
      // laege unverschluesselt in der `localStorage` und taugte zu nichts.
      if (!import.meta.env.DEV) {
        throw new Error(
          tr('bridge.rentman.desktopOnly', 'Rentman export is only available in the desktop app, not in the web/mobile build.'),
        )
      }
      localStorage.setItem(TOKEN_KEY, clean)
      return true
    },
    deleteToken: async () => {
      localStorage.removeItem(TOKEN_KEY)
      return true
    },
    testToken: async () => {
      try {
        const body = await fetchRentmanJson('/projects?limit=1')
        const arr = extractArray(body)
        return {
          ok: true,
          message: `Rentman token works. Example result count in first page: ${arr.length}.`,
        }
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : 'Token test failed.',
        }
      }
    },
  },
  // Im Browser sperrt CORS die Ergebnisseite — die Websuche faellt dort auf
  // Wikipedia/DuckDuckGo-Kurztexte zurueck (`webPortSuggestions`).
  webSearch: {
    search: async () => ({ hits: [], pages: [] }),
    pdfText: async () => '',
  },
  rentman: {
    getProjects: () => fetchRentmanPaginated('/projects'),
    getProjectEquipment: (projectId: string) =>
      fetchRentmanPaginated(`/projects/${encodeURIComponent(projectId)}/projectequipment`),
    getEquipment: () => fetchRentmanPaginated('/equipment'),
    // Open API 1.23.0: der Ordnerbaum ist EINER fuer alles und wird ueber
    // `itemtype` gefiltert. `/equipmentfolders` gab es nie -- der alte
    // 403-Zweig lieferte deshalb immer `[]`, und die Kategorien im Import
    // hiessen still „Uncategorized".
    getEquipmentFolders: async () => {
      try {
        return await fetchRentmanPaginated('/folders?itemtype=equipment')
      } catch (error) {
        // Ein Token darf Geraete lesen duerfen, ohne den Ordnerbaum zu sehen.
        // Dann fehlt nur die Kategorie, nicht das Geraet.
        if (isForbiddenForPath(error, '/folders')) {
          return []
        }
        throw error
      }
    },
    /**
     * Schreiben geht in der Web-Fassung nicht.
     *
     * Bis hierher schickte sie `POST /api/rentman/projectequipment` -- einen
     * Endpunkt, den die Rentman-API nur LESEND kennt (geprueft gegen Open API
     * 1.23.0). Der Aufruf konnte also nie etwas bewirken; er endete mit einem
     * 403, das wie ein Rechteproblem aussah.
     *
     * Der richtige Weg braucht drei Schritte (Subprojekt, Materialgruppe,
     * `:addEquipment`). Den geht der Main-Prozess, weil nur dort das Token im Schluesselbund liegt --
     * derselbe Grund, aus dem `exportToCablePlannerGroup` hier schon immer
     * desktop-only war. Statt eines Aufrufs ins Leere steht hier jetzt
     * dieselbe ehrliche Auskunft.
     */
    addProjectEquipment: async () => {
      throw new Error(
        tr(
          'bridge.rentman.desktopOnly',
          'Rentman export is only available in the desktop app, not in the web/mobile build.',
        ),
      )
    },
    /** v7.9.110 — Web-Fallback: nicht verfuegbar in Browser-only-Builds
     *  (Mobile-Share / Web-Viewer). Der Export braucht subproject- und
     *  equipmentgroup-Lookups die mehrere API-Calls benoetigen — wenig
     *  Mehrwert ohne Token-Management via Electron-Credentials-Store. */
    exportToCablePlannerGroup: async () => {
      throw new Error(
        tr('bridge.rentman.desktopOnly', 'Rentman export is only available in the desktop app, not in the web/mobile build.'),
      )
    },
    reserveProject: async () => {
      throw new Error(
        tr('bridge.rentman.desktopOnly', 'Rentman export is only available in the desktop app, not in the web/mobile build.'),
      )
    },
  },
  receipt: {
    pick: async () => ({ canceled: false, results: [{ ok: false as const, reason: 'no-project-path' as const }] }),
    attach: async () => ({ ok: false as const, reason: 'no-project-path' as const }),
    read: async () => ({ ok: false as const, reason: 'no-project-path' as const }),
    reveal: async () => false,
  },
  attachment: {
    pick: async () => ({ canceled: false, results: [{ ok: false as const, reason: 'no-project-path' as const }] }),
    present: async (_p: string | undefined, storedAs: string[]) => Object.fromEntries(storedAs.map((s) => [s, false])),
    reveal: async () => false,
    preview: async () => null,
  },
  ifcModel: (() => {
    const sitzung = new Map<string, File>()
    return {
      pathForFile: (file: File) => {
        sitzung.set(file.name, file)
        return file.name
      },
      link: async (_p: string | undefined, name: string) => {
        const f = sitzung.get(name)
        return f
          ? { ok: true as const, verweis: { datei: f.name, pfad: f.name, bytes: f.size } }
          : { ok: false as const, reason: 'missing' as const }
      },
      read: async (_p: string | undefined, pfad: string) => {
        const f = sitzung.get(pfad)
        if (!f) return { ok: false as const, reason: 'missing' as const }
        return { ok: true as const, daten: new Uint8Array(await f.arrayBuffer()), verweis: { datei: f.name, pfad, bytes: f.size } }
      },
      pack: async () => ({ ok: false as const, reason: 'no-project-path' as const }),
    }
  })(),
  documentLog: (() => {
    // Sitzungs-Register: im Browser gibt es kein userData-Verzeichnis. Es
    // verhaelt sich sonst gleich, damit die Oberflaeche nicht zwei Faelle
    // kennen muss — nur ueberlebt es das Neuladen nicht.
    let mem: DocumentLogFile = { version: 1, entries: [], dropped: 0 }
    return {
      read: async () => mem,
      append: async (entry: DocumentLogRecord) => {
        mem = { ...mem, entries: [...mem.entries, entry] }
        return mem
      },
      clear: async () => {
        mem = { version: 1, entries: [], dropped: 0 }
        return mem
      },
    }
  })(),
  project: {
    newProject: async () => true,
    openProject: async () => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = acceptFuerGeraet('.cableplan,.json,application/json')

      return await new Promise<OpenProjectResponse | null>((resolve) => {
        input.onchange = async () => {
          const file = input.files?.[0]
          if (!file) {
            resolve(null)
            return
          }

          try {
            const text = await file.text()
            const data = JSON.parse(text) as CablePlannerProject
            pushRecent(file.name)
            resolve({ filePath: file.name, data })
          } catch {
            resolve(null)
          }
        }
        input.click()
      })
    },
    // Im Browser genauso wie am Desktop: Datei lesen, nichts laden, nichts
    // in die Recent-Liste. Der Unterschied zu `openProject` ist kein
    // Versehen, sondern der Punkt.
    openForCompare: async () => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = acceptFuerGeraet('.cableplan,.json,.cpviewer,application/json')
      return await new Promise<{ filePath: string; data: unknown } | null>((resolve) => {
        input.onchange = async () => {
          const file = input.files?.[0]
          if (!file) {
            resolve(null)
            return
          }
          try {
            resolve({ filePath: file.name, data: JSON.parse(await file.text()) as unknown })
          } catch {
            resolve({ filePath: file.name, data: null })
          }
        }
        input.click()
      })
    },
    saveProject: async (project: CablePlannerProject, currentPath?: string) => {
      const fileName = currentPath || `${project.metadata.name || 'project'}.cableplan`
      downloadJson(project, fileName)
      pushRecent(fileName)
      return fileName
    },
    saveProjectAs: async (project: CablePlannerProject) => {
      const fileName = `${project.metadata.name || 'project'}.cableplan`
      downloadJson(project, fileName)
      pushRecent(fileName)
      return fileName
    },
    getRecentProjects: async () => loadRecents(),
    exportViewer: async (project: CablePlannerProject) => {
      // Browser-Fallback: trigger Download mit .cpviewer-Extension.
      const fileName = `${project.metadata.name || 'project'}.cpviewer`
      const safe = { ...project, mode: 'viewer' as const, viewerSession: undefined }
      downloadJson(safe, fileName)
      return fileName
    },
    importAnnotations: async () => null,
    // #pre-sale — Datei-Verknüpfung ist Desktop-only; im Browser gibt es
    // keine OS-Übergabe → kein Launch-File, kein External-Open.
    getLaunchFile: async () => null,
    onOpenExternal: () => () => {},
  },
  netbox: {
    // Web-Fallback: eine NetBox-Instanz steht praktisch immer im internen
    // Netz und schickt keine CORS-Header für unseren Origin — ein Fetch aus
    // dem Browser scheitert unabhängig vom Token. Der Import braucht daher
    // den Main-Prozess.
    saveToken: async () => {
      throw new Error(tr('bridge.netbox.desktopOnly', 'NetBox integration needs the desktop app.'))
    },
    hasToken: async () => false,
    deleteToken: async () => false,
    normalizeUrl: async () => ({
      ok: false as const,
      message: tr('bridge.netbox.desktopOnly', 'NetBox integration needs the desktop app.'),
    }),
    testConnection: async () => ({
      ok: false,
      message: tr('bridge.netbox.desktopOnly', 'NetBox integration needs the desktop app.'),
    }),
    getSites: async () => {
      throw new Error(tr('bridge.netbox.desktopOnly', 'NetBox integration needs the desktop app.'))
    },
    getRacks: async () => {
      throw new Error(tr('bridge.netbox.desktopOnly', 'NetBox integration needs the desktop app.'))
    },
    fetchSnapshot: async () => {
      throw new Error(tr('bridge.netbox.desktopOnly', 'NetBox integration needs the desktop app.'))
    },
  },
  erp: {
    // Wie NetBox: diese Systeme stehen im Firmennetz oder schicken keine
    // CORS-Koepfe fuer unseren Origin. Ein Fetch aus dem Browser scheitert
    // unabhaengig vom Schluessel.
    vendors: async () => [],
    hasSecrets: async () => ({}),
    saveSecret: async () => {
      throw new Error(tr('bridge.erp.desktopOnly', 'Rental software integration needs the desktop app.'))
    },
    deleteSecrets: async () => false,
    test: async () => ({
      ok: false,
      meldung: tr('bridge.erp.desktopOnly', 'Rental software integration needs the desktop app.'),
    }),
    projects: async () => {
      throw new Error(tr('bridge.erp.desktopOnly', 'Rental software integration needs the desktop app.'))
    },
    lines: async () => {
      throw new Error(tr('bridge.erp.desktopOnly', 'Rental software integration needs the desktop app.'))
    },
  },
  nmos: {
    openFile: async () => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = acceptFuerGeraet('.json,application/json')
      return await new Promise<{ ok: true; value: { fileName: string; text: string } } | { ok: false; message: string } | null>(
        (resolve) => {
          input.onchange = async () => {
            const file = input.files?.[0]
            if (!file) return resolve(null)
            try {
              resolve({ ok: true, value: { fileName: file.name, text: await file.text() } })
            } catch (e) {
              resolve({ ok: false, message: e instanceof Error ? e.message : String(e) })
            }
          }
          input.click()
        },
      )
    },
    fetchRegistry: async () => ({
      ok: false as const,
      message: tr('bridge.nmos.desktopOnly', 'Reading a registry over the network needs the desktop app.'),
    }),
  },
  graphml: {
    // Browser fallback for dev / non-Electron contexts: use a hidden
    // <input type="file"> instead of Electron's native dialog.
    openFile: async () => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = acceptFuerGeraet('.graphml,application/xml,text/xml')
      return await new Promise<{ filePath: string; fileName: string; xml: string } | null>((resolve) => {
        input.onchange = async () => {
          const file = input.files?.[0]
          if (!file) return resolve(null)
          try {
            const xml = await file.text()
            resolve({ filePath: file.name, fileName: file.name, xml })
          } catch {
            resolve(null)
          }
        }
        input.click()
      })
    },
  },
  atem: {
    connect: async () => {
      throw new Error('ATEM control requires the desktop app (UDP socket needed).')
    },
    disconnect: async () => ({ ok: true }),
    getState: async () => null,
    setInputName: async () => {
      throw new Error('ATEM control requires the desktop app.')
    },
    bulkSetInputNames: async () => {
      throw new Error('ATEM control requires the desktop app.')
    },
    getEvents: async () => [],
    getStatus: async () => ({ connected: false, ip: null }),
    setMvWindowFlag: async () => {
      throw new Error('ATEM control requires the desktop app.')
    },
    applyMvConfig: async () => {
      throw new Error('ATEM control requires the desktop app.')
    },
    readMvConfig: async () => {
      throw new Error('ATEM control requires the desktop app.')
    },
    readAudioConfig: async () => null,
    applyAudioConfig: async () => {
      throw new Error('ATEM control requires the desktop app.')
    },
    onEvent: () => () => {},
    discover: async () => [],
  },
  switcher: {
    // Im Browser gibt es kein Netz zum Geraet. Die Antwort sagt das, statt
    // stumm nichts zu tun — ein stiller Fehlschlag beim Schalten ist
    // schlimmer als ein lauter.
    send: async () => ({
      ok: false,
      message: tr('bridge.switch.desktopOnly', 'Switching needs the desktop app.'),
    }),
    companionConnections: async () => ({
      ok: false,
      message: tr('bridge.companion.desktopOnly', 'Querying Companion needs the desktop app.'),
      connections: [],
    }),
  },
  atemLabelFollow: {
    // Ohne Desktop-App kein Netz zum Geraet: das Folgen bleibt aus und sagt es.
    start: async () => ({ running: false, hubs: [], log: ['Requires the desktop app.'] }),
    update: async () => ({ running: false, hubs: [], log: [] }),
    stop: async () => ({ running: false, hubs: [], log: [] }),
    status: async () => ({ running: false, hubs: [], log: [] }),
    onStatus: () => () => {},
  },
  videohub: {
    sendRouting: async () => ({
      ok: false,
      message: tr('bridge.tcpSend.desktopOnly', 'TCP transmission needs the desktop app.'),
    }),
    readState: async () => ({
      ok: false,
      message: tr('bridge.tcpRead.desktopOnly', 'TCP read access needs the desktop app.'),
      state: null,
    }),
    discover: async () => [],
  },
  collabDiscovery: {
    // Web-Fallback: mDNS braucht den Main-Prozess (UDP-Multicast).
    advertise: async () => ({ ok: false }),
    unadvertise: async () => ({ ok: false }),
    browse: async () => [],
  },
  signaling: {
    // Web-Fallback: ein Signaling-Server braucht den Main-Prozess (TCP-Listen).
    start: async () => {
      throw new Error(tr('bridge.signaling.desktopOnly', 'The local signaling server needs the desktop app.'))
    },
    stop: async () => ({ ok: true }),
  },
  logs: {
    rendererError: () => {},
    path: async () => null,
  },
  updater: {
    check: async () => ({ ok: false, current: '', message: tr('bridge.updates.desktopOnly', 'Updates need the desktop app.') }),
    download: async () => false,
    quitAndInstall: async () => false,
    openDownload: async () => false,
    onStatus: () => () => {},
  },
  sync: {
    readFile: async () => {
      throw new Error(tr('bridge.netSync.desktopOnly', 'Network sync needs the desktop app.'))
    },
    writeFile: async () => {
      throw new Error(tr('bridge.netSync.desktopOnly', 'Network sync needs the desktop app.'))
    },
    exists: async () => false,
    acquireLock: async () => ({ ok: false, lockedBy: undefined }),
    releaseLock: async () => {},
  },
  print: {
    pdfBytes: async () => false,
  },
  library: {
    // Web-Fallback: kein zentraler Folder verfügbar, alle ops no-op.
    getFolderPath: async () => '',
    revealFolder: async () => '',
    scan: async () => [],
    write: async () => ({
      fileName: '',
      fileVersion: 0,
      modifiedAt: new Date().toISOString(),
    }),
    deleteItem: async () => false,
  },
  deviceLibrary: createWebDeviceLibraryApi(),
  // Im Browser verbietet die Herkunft den Abruf fremder Kameras ohnehin;
  // gesagt wird es, statt ein leeres Bild zu zeigen.
  streamPreview: {
    snapshot: async () => ({ ok: false, code: 'desktop-only' as const }),
  },
  // larszu/lz-scopes#15 — ohne ffmpeg kein Strom; die Oberflaeche blendet die
  // Scopes im Browser aus (`hasDesktopBridge`), das hier ist nur der Boden.
  streamScope: {
    start: async () => ({ ok: false, code: 'desktop-only' as const }),
    stop: async () => {},
  },
  // Kein Bildschirm dieses Rechners ansprechbar; die Testbild-Funktion am
  // Display bietet im Browser stattdessen das Vollbild im eigenen Fenster an.
  testPattern: {
    screens: async () => [],
    show: async () => ({ ok: false }),
    close: async () => {},
  },
  // Nachtrag #946 — kein Schluesselbund im Browser. Die Zugangsdaten landen
  // NICHT in localStorage (anders als der Stream-Key): gebraucht werden sie
  // nur fuer die Vorschau, und die gibt es hier nicht. `save` sagt `false`,
  // die Oberflaeche sagt, dass sie verworfen wurden.
  streamCredential: {
    has: async () => false,
    save: async () => false,
    delete: async () => true,
  },
  cloud: createWebCloudApi(),
  mcp: {
    // Im Browser gibt es keinen lokalen Server — und keine Behauptung, es
    // gaebe einen.
    start: async () => {
      throw new Error(tr('bridge.mcp.desktopOnly', 'The MCP server needs the desktop app.'))
    },
    stop: async () => ({ ok: false }),
    status: async () => ({
      running: false,
      port: 0,
      url: '',
      verbunden: false,
      schreibenErlaubt: false,
      ausweichPort: false,
    }),
    setSchreibmodus: async () => ({
      running: false,
      port: 0,
      url: '',
      verbunden: false,
      schreibenErlaubt: false,
      ausweichPort: false,
    }),
    einstellungen: async () => ({ an: false, schreibenErlaubt: false, port: 4187 }),
    setPort: async (port: number) => ({ an: false, schreibenErlaubt: false, port }),
    token: async () => ({ token: '' }),
    resetToken: async () => ({ token: '' }),
    onFrage: () => () => {},
    beantworten: () => {},
  },
  mobileShare: {
    start: async () => {
      throw new Error(tr('bridge.mobile.desktopOnly', 'Phone access needs the desktop app.'))
    },
    stop: async () => ({ ok: true }),
    status: async () => ({ running: false, port: 0, urls: [], hasProject: false, withheld: [] }),
    setProject: async () => ({ ok: true }),
    setCrewCalendar: async () => ({ ok: true }),
    setPatternPlan: async () => ({ ok: true }),
    // Im Browser gibt es keinen Server — und damit auch keinen Schreibweg.
    setWriteMode: async () => ({ ok: true, writeMode: 'read-only' as const }),
    getWriteMode: async () => ({ writeMode: 'read-only' as const }),
    // Ohne Desktop-App gibt es keinen Server, der etwas herausgeben koennte —
    // und damit auch keinen Zugriff, den man einschalten kann.
    setPincodeAccess: async () => ({ ok: false, token: '' }),
    setPincodes: async () => ({ ok: false, on: false, count: 0 }),
    pincodeStatus: async () => ({ on: false, count: 0 }),
    setAllowBeyondLan: async () => {
      throw new Error(tr('bridge.mobile.desktopOnly', 'Phone access needs the desktop app.'))
    },
    onChecksUpdate: () => () => {},
    onPatternCheck: () => () => {},
    onCableAdded: () => () => {},
    onPendingChange: () => () => {},
    onFoto: () => () => {},
  },
}

export const cablePlannerApi: CablePlannerApi =
  (window.cablePlanner as CablePlannerApi | undefined) ?? webFallbackApi

// Migration: if the app previously ran without a working desktop bridge and
// stored the token in localStorage (the webFallbackApi path), move it to the
// secure keytar store and delete the localStorage copy immediately.
;(async () => {
  if (!hasDesktopBridge) return
  const legacy = localStorage.getItem(TOKEN_KEY)
  if (!legacy) return
  try {
    await cablePlannerApi.credentials.saveToken(legacy)
  } finally {
    localStorage.removeItem(TOKEN_KEY)
  }
})()
