import { contextBridge, ipcRenderer, webUtils } from 'electron'

type UpdaterStatus = {
  state: string
  version?: string
  percent?: number
  message?: string
  reason?: 'mac-unsigned' | 'portable' | 'protected'
  stuck?: boolean
  releaseDate?: string
  notes?: string
}

contextBridge.exposeInMainWorld('cablePlanner', {
  nativeLicenceSync: (text: string | null) => ipcRenderer.invoke('licence:native-sync', text) as Promise<boolean>,
  // Initiative 9 — Stream-Keys je Ausspielziel. Eigener Namensraum, weil ein
  // Kanal eine Domaene ist: `credentials:*` gehoert den Integrationen
  // (Rentman, NetBox), `streamKey:*` den Zielen des Projekts.
  streamKey: {
    get: (id: string) => ipcRenderer.invoke('streamKey:get', id) as Promise<string | null>,
    has: (id: string) => ipcRenderer.invoke('streamKey:has', id) as Promise<boolean>,
    save: (id: string, key: string) => ipcRenderer.invoke('streamKey:save', id, key) as Promise<boolean>,
    delete: (id: string) => ipcRenderer.invoke('streamKey:delete', id) as Promise<boolean>,
  },
  credentials: {
    // `getToken` gibt es nicht mehr: das Rentman-Token verlaesst den
    // Main-Prozess nicht. Siehe `ipc/credentialsIpc.ts`.
    hasToken: () => ipcRenderer.invoke('credentials:has-token') as Promise<boolean>,
    saveToken: (token: string) => ipcRenderer.invoke('credentials:save-token', token) as Promise<boolean>,
    deleteToken: () => ipcRenderer.invoke('credentials:delete-token') as Promise<boolean>,
    testToken: () =>
      ipcRenderer.invoke('credentials:test-token') as Promise<{
        ok: boolean
        message: string
      }>,
  },
  webSearch: {
    search: (query: string) =>
      ipcRenderer.invoke('webSearch:search', query) as Promise<{
        hits: { title: string; url: string; snippet: string }[]
        pages: { url: string; text: string }[]
      }>,
    pdfText: (bytes: Uint8Array) => ipcRenderer.invoke('webSearch:pdf-text', bytes) as Promise<string>,
  },
  rentman: {
    getProjects: () => ipcRenderer.invoke('rentman:get-projects') as Promise<unknown[]>,
    getProjectEquipment: (projectId: string) =>
      ipcRenderer.invoke('rentman:get-project-equipment', projectId) as Promise<unknown[]>,
    getEquipment: () => ipcRenderer.invoke('rentman:get-equipment') as Promise<unknown[]>,
    getEquipmentFolders: () => ipcRenderer.invoke('rentman:get-equipment-folders') as Promise<unknown[]>,
    addProjectEquipment: (projectId: string, equipmentId: string, quantity?: number) =>
      ipcRenderer.invoke('rentman:add-project-equipment', projectId, equipmentId, quantity) as Promise<unknown>,
    /** v7.9.110 — Batch-Export in eine 'CablePlanner'-EquipmentGroup im
     *  Rentman-Projekt. Gruppe wird angelegt falls nicht vorhanden,
     *  sonst wiederverwendet. */
    exportToCablePlannerGroup: (
      projectId: string,
      items: Array<{ equipmentId: string; quantity: number }>,
    ) =>
      ipcRenderer.invoke('rentman:export-to-cableplanner-group', projectId, items) as Promise<{
        added: number
        failed: Array<{ equipmentId: string; quantity: number; error: string }>
        groupId: string | null
        groupCreated: boolean
        subprojectId: string | null
      }>,
    reserveProject: (projectId: string) =>
      ipcRenderer.invoke('rentman:reserve-project', projectId) as Promise<boolean>,
  },
  // #597 — NetBox-Instanz (self-hosted). Die Basis-URL kommt aus den
  // Renderer-Settings und wird bei jedem Aufruf mitgegeben; das Token
  // liegt im OS-Schlüsselbund und verlässt den Main-Prozess nie.
  netbox: {
    saveToken: (token: string) => ipcRenderer.invoke('netbox:save-token', token) as Promise<boolean>,
    hasToken: () => ipcRenderer.invoke('netbox:has-token') as Promise<boolean>,
    deleteToken: () => ipcRenderer.invoke('netbox:delete-token') as Promise<boolean>,
    normalizeUrl: (url: string) =>
      ipcRenderer.invoke('netbox:normalize-url', url) as Promise<
        { ok: true; url: string } | { ok: false; message: string }
      >,
    testConnection: (baseUrl: string) =>
      ipcRenderer.invoke('netbox:test-connection', baseUrl) as Promise<{
        ok: boolean
        message: string
        version?: string
      }>,
    getSites: (baseUrl: string) =>
      ipcRenderer.invoke('netbox:get-sites', baseUrl) as Promise<Record<string, unknown>[]>,
    getRacks: (baseUrl: string, siteId?: number) =>
      ipcRenderer.invoke('netbox:get-racks', baseUrl, siteId) as Promise<Record<string, unknown>[]>,
    fetchSnapshot: (baseUrl: string, scope: 'site' | 'rack', scopeId: number) =>
      ipcRenderer.invoke('netbox:fetch-snapshot', baseUrl, scope, scopeId) as Promise<unknown>,
  },
  // Uebrige Mietsoftware (easyjob, HireHop, OnRent Events, Flex). Wie `netbox`:
  // offene Felder je Aufruf, Geheimnisse bleiben in main -- es gibt bewusst
  // kein `getSecret`.
  erp: {
    vendors: () => ipcRenderer.invoke('erp:vendors') as Promise<unknown[]>,
    hasSecrets: (vendor: string) =>
      ipcRenderer.invoke('erp:has-secrets', vendor) as Promise<Record<string, boolean>>,
    saveSecret: (vendor: string, field: string, value: string, fields: Record<string, string>) =>
      ipcRenderer.invoke('erp:save-secret', vendor, field, value, fields) as Promise<boolean>,
    deleteSecrets: (vendor: string) => ipcRenderer.invoke('erp:delete-secrets', vendor) as Promise<boolean>,
    test: (vendor: string, fields: Record<string, string>) =>
      ipcRenderer.invoke('erp:test', vendor, fields) as Promise<unknown>,
    projects: (vendor: string, fields: Record<string, string>, search?: string) =>
      ipcRenderer.invoke('erp:projects', vendor, fields, search) as Promise<unknown>,
    lines: (vendor: string, fields: Record<string, string>, projectId: string) =>
      ipcRenderer.invoke('erp:lines', vendor, fields, projectId) as Promise<unknown[]>,
  },
  // Geraetebibliothek. Wie `netbox`: URL je Aufruf, Token bleibt in main.
  // Die Antworttypen stehen in `src/renderer/lib/bridge.ts`.
  deviceLibrary: {
    hasToken: () => ipcRenderer.invoke('deviceLibrary:has-token') as Promise<boolean>,
    signIn: (server: string, login: string, password: string) =>
      ipcRenderer.invoke('deviceLibrary:sign-in', server, login, password) as Promise<unknown>,
    verifySecondFactor: (server: string, challenge: string, code: string) =>
      ipcRenderer.invoke('deviceLibrary:verify-second-factor', server, challenge, code) as Promise<unknown>,
    currentUser: (server: string) => ipcRenderer.invoke('deviceLibrary:current-user', server) as Promise<unknown>,
    signOut: (server: string) => ipcRenderer.invoke('deviceLibrary:sign-out', server) as Promise<void>,
    sync: (server: string, after: number) =>
      ipcRenderer.invoke('deviceLibrary:sync', server, after) as Promise<unknown>,
    propose: (
      server: string,
      core: Record<string, unknown>,
      facet: Record<string, unknown>,
      opts?: { slug?: string; comment?: string },
    ) => ipcRenderer.invoke('deviceLibrary:propose', server, core, facet, opts) as Promise<unknown>,
    confirm: (server: string, versionId: number, input: { method: string; firmware?: string; note?: string }) =>
      ipcRenderer.invoke('deviceLibrary:confirm', server, versionId, input) as Promise<unknown>,
    unconfirm: (server: string, versionId: number) =>
      ipcRenderer.invoke('deviceLibrary:unconfirm', server, versionId) as Promise<unknown>,
    dispute: (server: string, versionId: number, reason: string) =>
      ipcRenderer.invoke('deviceLibrary:dispute', server, versionId, reason) as Promise<unknown>,
    upload: (server: string, items: unknown[]) =>
      ipcRenderer.invoke('deviceLibrary:upload', server, items) as Promise<unknown>,
  },
  // #946 — Standbild fuer die Stream-Vorschau. Antworttyp in `bridge.ts`.
  streamPreview: {
    snapshot: (req: { credentialId: string; weg: 'http' | 'ffmpeg'; protocol: string; url: string }) =>
      ipcRenderer.invoke('streamPreview:snapshot', req) as Promise<unknown>,
  },
  // larszu/lz-scopes#15 — Live-Scopes. Die Bilder kommen ueber einen
  // MessagePort, den main mit `streamScope:port` schickt (siehe unten).
  streamScope: {
    start: (req: { id: string; credentialId: string; protocol: string; url: string; depth: 8 | 16; width: number }) =>
      ipcRenderer.invoke('streamScope:start', req) as Promise<unknown>,
    stop: (id: string) => ipcRenderer.invoke('streamScope:stop', id) as Promise<void>,
  },
  // larszu/lz-scopes#15 — Testbild im Vollbild auf einem Bildschirm dieses Rechners.
  testPattern: {
    screens: () => ipcRenderer.invoke('testPattern:screens') as Promise<unknown>,
    show: (displayId: number, png: Uint8Array) =>
      ipcRenderer.invoke('testPattern:show', displayId, png) as Promise<{ ok: boolean }>,
    close: (displayId?: number) => ipcRenderer.invoke('testPattern:close', displayId) as Promise<void>,
  },
  // Nachtrag #946 — Zugangsdaten der Geraete-Streams im Schluesselbund. Kein
  // `get`: den Klartext braucht nur der Standbild-Abruf im Main-Prozess.
  streamCredential: {
    has: (id: string) => ipcRenderer.invoke('streamCredential:has', id) as Promise<boolean>,
    save: (id: string, secrets: string) =>
      ipcRenderer.invoke('streamCredential:save', id, secrets) as Promise<boolean>,
    delete: (id: string) => ipcRenderer.invoke('streamCredential:delete', id) as Promise<boolean>,
  },
  // Cloud-Projekte (#871/#870): eine Operation aus fester Liste (cloudService).
  cloud: {
    call: (server: string, op: string, args: unknown[]) =>
      ipcRenderer.invoke('cloud:call', server, op, args) as Promise<unknown>,
  },
  // #1240 Stufe 6 — IS-04-Registry als Datei oder ueber die Query API.
  nmos: {
    openFile: () =>
      ipcRenderer.invoke('nmos:open-file') as Promise<
        { ok: true; value: { fileName: string; text: string } } | { ok: false; message: string } | null
      >,
    fetchRegistry: (url: string) =>
      ipcRenderer.invoke('nmos:fetch-registry', url) as Promise<
        { ok: true; value: { url: string; resources: Record<string, unknown[]> } } | { ok: false; message: string }
      >,
  },
  graphml: {
    openFile: () =>
      ipcRenderer.invoke('graphml:open-file') as Promise<{
        filePath: string
        fileName: string
        xml: string
      } | null>,
  },
  project: {
    newProject: () => ipcRenderer.invoke('project:new') as Promise<boolean>,
    openProject: () => ipcRenderer.invoke('project:open') as Promise<unknown | null>,
    saveProject: (project: unknown, currentPath?: string) =>
      ipcRenderer.invoke('project:save', project, currentPath) as Promise<string | null>,
    saveProjectAs: (project: unknown) => ipcRenderer.invoke('project:save-as', project) as Promise<string | null>,
    getRecentProjects: () => ipcRenderer.invoke('project:get-recent') as Promise<string[]>,
    // Roadmap-Initiative 5 — zweiten Stand nur zum Vergleichen lesen.
    // `data: null` heisst „Datei gewaehlt, aber kein lesbares JSON".
    openForCompare: () =>
      ipcRenderer.invoke('project:open-for-compare') as Promise<
        { filePath: string; data: unknown } | null
      >,
    // v7.9.3 — Viewer-File Export + Annotations-Re-Import.
    exportViewer: (project: unknown) =>
      ipcRenderer.invoke('project:export-viewer', project) as Promise<string | null>,
    importAnnotations: () =>
      ipcRenderer.invoke('project:import-annotations') as Promise<
        { filePath: string; annotations: unknown[] } | null
      >,
    // #pre-sale — Datei-Verknüpfung: beim Kaltstart per OS-Doppelklick
    // übergebene Datei abholen (null wenn ohne Datei gestartet).
    getLaunchFile: () =>
      ipcRenderer.invoke('project:get-launch-file') as Promise<
        { filePath: string; data: unknown } | null
      >,
    // #pre-sale — bei laufender App geöffnete Datei (second-instance/open-file).
    onOpenExternal: (cb: (payload: { filePath: string; data: unknown }) => void) => {
      const listener = (_e: unknown, payload: { filePath: string; data: unknown }) => cb(payload)
      ipcRenderer.on('project:open-external', listener)
      return () => ipcRenderer.removeListener('project:open-external', listener)
    },
  },
  atem: {
    connect: (ip: string) => ipcRenderer.invoke('atem:connect', ip) as Promise<unknown>,
    disconnect: () => ipcRenderer.invoke('atem:disconnect') as Promise<{ ok: boolean }>,
    getState: () => ipcRenderer.invoke('atem:state') as Promise<unknown | null>,
    setInputName: (payload: { inputId: number; longName: string; shortName: string }) =>
      ipcRenderer.invoke('atem:set-input-name', payload) as Promise<{ ok: boolean }>,
    bulkSetInputNames: (payload: {
      entries: { inputId: number; longName: string; shortName: string }[]
    }) => ipcRenderer.invoke('atem:bulk-set-input-names', payload) as Promise<{ count: number }>,
    getEvents: () => ipcRenderer.invoke('atem:get-events') as Promise<string[]>,
    getStatus: () =>
      ipcRenderer.invoke('atem:get-status') as Promise<{ connected: boolean; ip: string | null }>,
    setMvWindowFlag: (args: {
      mvIndex: number
      windowIndex: number
      flag: 'safeTitle' | 'audioMeter'
      enabled: boolean
    }) => ipcRenderer.invoke('atem:set-mv-window-flag', args) as Promise<{ ok: boolean }>,
    applyMvConfig: (config: unknown) =>
      ipcRenderer.invoke('atem:apply-mv-config', config) as Promise<{ applied: number }>,
    /** #288 — Live-MV-Setup vom verbundenen ATEM lesen. */
    readMvConfig: () =>
      ipcRenderer.invoke('atem:read-mv-config') as Promise<{
        multiViewers: Array<{
          index: number
          layout: number
          programPreviewSwapped: boolean
          windows: Array<{ windowIndex: number; sourceId: number }>
        }>
      }>,
    /** v7.9.52 — Liest Live-Audio-State (Fairlight Matrix + Classic Mixer
     *  + Input-Labels) als AtemAudioConfig vom verbundenen ATEM. */
    readAudioConfig: () =>
      ipcRenderer.invoke('atem:read-audio-config') as Promise<{
        matrix?: { sources: Array<{ id: number; name: string }>; outputs: Array<{ id: number; sourceId: number; name: string }> }
        classicMixer?: unknown
        inputLabels?: Record<number, { shortName: string; longName: string; externalPortType?: string }>
      } | null>,
    /** v7.9.52 — Push einer kompletten oder partiellen AtemAudioConfig
     *  zurück an den verbundenen ATEM. Zählt erfolgreich gesendete
     *  Commands pro Sektion. */
    applyAudioConfig: (config: unknown) =>
      ipcRenderer.invoke('atem:apply-audio-config', config) as Promise<{
        matrixApplied: number
        classicApplied: number
        labelsApplied: number
      }>,
    onEvent: (cb: (line: string) => void) => {
      const listener = (_event: unknown, line: string) => cb(line)
      ipcRenderer.on('atem:event', listener)
      return () => ipcRenderer.removeListener('atem:event', listener)
    },
    /** v7.9.53 — mDNS-Auto-Discovery für ATEM-Switcher. Liefert nach
     *  timeoutMs (Default 3000) eine Liste aller _blackmagic._tcp-Services
     *  im lokalen Netzwerk. */
    discover: (params?: { timeoutMs?: number }) =>
      ipcRenderer.invoke('atem:discover', params) as Promise<
        Array<{ name: string; ip: string; port: number; model?: string }>
      >,
  },
  // S-2 — das Schalten von Mischern und Kreuzschienen. Eigene Domaene, weil
  // die Aufgabe fuer viele Geraete existiert; `videohub:*` und `atem:*`
  // bleiben, was sie sind (Export bzw. Dialog des jeweiligen Herstellers).
  switcher: {
    send: (action: unknown) =>
      ipcRenderer.invoke('switcher:send', action) as Promise<{ ok: boolean; message: string }>,
    /** S-4 — welche Geraete stehen in dieser Companion-Instanz? Ein LESEN. */
    companionConnections: (params: { host: string; port: number }) =>
      ipcRenderer.invoke('switcher:companionConnections', params) as Promise<{
        ok: boolean
        message: string
        connections: unknown
      }>,
  },
  // ATEM-Eingangslabel folgt der Videohub-Route. Eigene Domaene: sie liest
  // vom Hub und schreibt in den Mischer, gehoert also keinem der beiden.
  atemLabelFollow: {
    start: (links: unknown) => ipcRenderer.invoke('atemLabelFollow:start', links) as Promise<unknown>,
    update: (links: unknown) => ipcRenderer.invoke('atemLabelFollow:update', links) as Promise<unknown>,
    stop: () => ipcRenderer.invoke('atemLabelFollow:stop') as Promise<unknown>,
    status: () => ipcRenderer.invoke('atemLabelFollow:status') as Promise<unknown>,
    onStatus: (cb: (status: unknown) => void) => {
      const listener = (_event: unknown, status: unknown) => cb(status)
      ipcRenderer.on('atemLabelFollow:status', listener)
      return () => ipcRenderer.removeListener('atemLabelFollow:status', listener)
    },
  },
  videohub: {
    sendRouting: (params: { host: string; port: number; block: string }) =>
      ipcRenderer.invoke('videohub:send', params) as Promise<{ ok: boolean; message: string }>,
    readState: (params: { host: string; port: number }) =>
      ipcRenderer.invoke('videohub:read-state', params) as Promise<{
        ok: boolean
        message: string
        state: {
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
        } | null
      }>,
    discover: (params?: { timeoutMs?: number }) =>
      ipcRenderer.invoke('videohub:discover', params) as Promise<
        Array<{ name: string; ip: string; port: number; model?: string }>
      >,
  },
  // #413/#471 — mDNS-Auffindbarkeit offener Live-Kollaborations-Sessions im LAN.
  collabDiscovery: {
    advertise: (info: { room: string; project: string; host: string; signaling: string }) =>
      ipcRenderer.invoke('collabDiscovery:advertise', info) as Promise<{ ok: boolean }>,
    unadvertise: () =>
      ipcRenderer.invoke('collabDiscovery:unadvertise') as Promise<{ ok: boolean }>,
    browse: (params?: { timeoutMs?: number }) =>
      ipcRenderer.invoke('collabDiscovery:browse', params) as Promise<
        Array<{
          name: string
          room: string
          project: string
          host: string
          signaling: string
          address: string
        }>
      >,
  },
  // #413 — Lokaler LAN-Signaling-Server: der WebRTC-Host startet ihn, wenn
  // kein eigener Signaling-Server konfiguriert ist, und bewirbt die Adresse.
  signaling: {
    start: () =>
      ipcRenderer.invoke('signaling:start') as Promise<{ url: string; port: number }>,
    stop: () => ipcRenderer.invoke('signaling:stop') as Promise<{ ok: boolean }>,
  },
  /**
   * Roadmap-Initiative 5 — Register der ausgegebenen Dokumente. Getrennt vom
   * Projektfile: es haelt fest, was DIESE Maschine ausgegeben hat, und reist
   * bewusst nicht mit dem Plan mit.
   */
  documentLog: {
    read: () => ipcRenderer.invoke('documentLog:read') as Promise<unknown>,
    append: (entry: unknown) =>
      ipcRenderer.invoke('documentLog:append', entry) as Promise<unknown>,
    clear: () => ipcRenderer.invoke('documentLog:clear') as Promise<unknown>,
  },
  // Bedarf 97 — die Belegdatei haengt an der Auslagenzeile. Der Renderer
  // reicht nur Zeichenketten hin; jede Pfadpruefung passiert in main.
  receipt: {
    pick: (projectPath?: string) =>
      ipcRenderer.invoke('receipt:pick', projectPath) as Promise<unknown>,
    attach: (projectPath: string | undefined, sourcePath: string) =>
      ipcRenderer.invoke('receipt:attach', projectPath, sourcePath) as Promise<unknown>,
    read: (projectPath: string | undefined, storedAs: string) =>
      ipcRenderer.invoke('receipt:read', projectPath, storedAs) as Promise<unknown>,
    reveal: (projectPath: string | undefined, storedAs: string) =>
      ipcRenderer.invoke('receipt:reveal', projectPath, storedAs) as Promise<boolean>,
  },
  // Anhänge neben dem Projekt (Messprotokolle, Herstellerunterlagen,
  // Konfig-Sicherungen). Nur Zeichenketten hin; kein Kanal oeffnet eine Datei.
  attachment: {
    pick: (projectPath?: string) =>
      ipcRenderer.invoke('attachment:pick', projectPath) as Promise<unknown>,
    present: (projectPath: string | undefined, storedAs: string[]) =>
      ipcRenderer.invoke('attachment:present', projectPath, storedAs) as Promise<unknown>,
    reveal: (projectPath: string | undefined, storedAs: string) =>
      ipcRenderer.invoke('attachment:reveal', projectPath, storedAs) as Promise<boolean>,
    preview: (projectPath: string | undefined, storedAs: string) =>
      ipcRenderer.invoke('attachment:preview', projectPath, storedAs) as Promise<unknown>,
  },
  // #1357 — das verknuepfte IFC-Modell. `pathForFile` ist kein IPC: Electron
  // nennt den Pfad einer gewaehlten Datei seit v32 nur noch ueber webUtils.
  ifcModel: {
    pathForFile: (file: File) => webUtils.getPathForFile(file),
    link: (projectPath: string | undefined, absPath: string) =>
      ipcRenderer.invoke('ifcModel:link', projectPath, absPath) as Promise<unknown>,
    read: (projectPath: string | undefined, pfad: string) =>
      ipcRenderer.invoke('ifcModel:read', projectPath, pfad) as Promise<unknown>,
    pack: (projectPath: string | undefined, pfad: string) =>
      ipcRenderer.invoke('ifcModel:pack', projectPath, pfad) as Promise<unknown>,
  },
  /**
   * E-23 — der eingehende OSC-Lauscher.
   *
   * `start` gibt IMMER einen Zustand zurueck, auch wenn nicht gebunden werden
   * konnte: aus einem stillen `undefined` liest jemand „laeuft wohl", und
   * genau das ist die Entwarnung, die E-23 ausschliesst.
   */
  showControl: {
    start: (config: { aktiv: boolean; adresse: string; port: number }) =>
      ipcRenderer.invoke('showControl:start', config) as Promise<unknown>,
    stop: () => ipcRenderer.invoke('showControl:stop') as Promise<unknown>,
    state: () => ipcRenderer.invoke('showControl:state') as Promise<unknown>,
    clear: () => ipcRenderer.invoke('showControl:clear') as Promise<unknown>,
    onUpdate: (cb: (payload: unknown) => void) => {
      const handler = (_e: unknown, payload: unknown) => cb(payload)
      ipcRenderer.on('showControl:update', handler)
      return () => ipcRenderer.removeListener('showControl:update', handler)
    },
  },
  /**
   * B-6 / E-7 — der Direktweg zum Tally-Pi. Lesen und Schreiben getrennt:
   * der Schreibvorgang loescht Rollen, die der Plan nicht nennt, und wer das
   * ausloest, soll vorher gesehen haben, was verschwindet.
   *
   * Die Adresse wird hier NICHT geprueft — das passiert in main
   * (`tallyPushService.pruefeZiel`), wie es die Repo-Regel verlangt. Eine
   * zweite Pruefung hier waere die zweite Wahrheit: sie liefe irgendwann
   * auseinander, und die im Renderer waere die nachgiebigere.
   */
  tally: {
    read: (adresse: string) => ipcRenderer.invoke('tally:read', adresse) as Promise<unknown>,
    write: (adresse: string, devices: unknown[]) =>
      ipcRenderer.invoke('tally:write', adresse, devices) as Promise<unknown>,
  },
  // Green-GO live: OSC an ein Geraet mit dem Skript osc-remote.gg5t.
  greengo: {
    connect: (a: { host: string; port: number }) =>
      ipcRenderer.invoke('greengo:connect', a) as Promise<{ ok: boolean; message: string }>,
    disconnect: () => ipcRenderer.invoke('greengo:disconnect') as Promise<{ ok: boolean; message: string }>,
    send: (path: string, args: number[]) =>
      ipcRenderer.invoke('greengo:send', path, args) as Promise<{ ok: boolean; message: string }>,
    status: () =>
      ipcRenderer.invoke('greengo:status') as Promise<{ connected: boolean; host: string | null; port: number | null; lastHeard: number }>,
    onEvent: (cb: (msg: unknown) => void) => {
      const listener = (_event: unknown, msg: unknown) => cb(msg)
      ipcRenderer.on('greengo:event', listener)
      return () => ipcRenderer.removeListener('greengo:event', listener)
    },
  },
  // #1240 Stufe 5: die Simulation als ATEM bzw. Videohub im Netz anbieten.
  emulator: {
    start: (req: unknown) => ipcRenderer.invoke('emulator:start', req) as Promise<unknown>,
    stop: (kind: string) => ipcRenderer.invoke('emulator:stop', kind) as Promise<unknown>,
    status: (kind: string) => ipcRenderer.invoke('emulator:status', kind) as Promise<unknown>,
    update: (kind: string, equipmentId: string, values: unknown) =>
      ipcRenderer.invoke('emulator:update', kind, equipmentId, values) as Promise<unknown>,
    onChanged: (cb: (c: unknown) => void) => {
      const listener = (_event: unknown, c: unknown) => cb(c)
      ipcRenderer.on('emulator:changed', listener)
      return () => ipcRenderer.removeListener('emulator:changed', listener)
    },
  },
  // Die LZ Camera Bridge des Raums: EIN WebSocket im Main-Prozess, jede
  // Nachricht der Bruecke kommt unveraendert als `camera:event` zurueck.
  camera: {
    connect: (address: { host: string; port: number }) =>
      ipcRenderer.invoke('camera:connect', address) as Promise<{ ok: boolean; message: string }>,
    disconnect: () => ipcRenderer.invoke('camera:disconnect') as Promise<{ ok: boolean; message: string }>,
    send: (msg: unknown) => ipcRenderer.invoke('camera:send', msg) as Promise<{ ok: boolean; message: string }>,
    status: () =>
      ipcRenderer.invoke('camera:status') as Promise<{ connected: boolean; address: { host: string; port: number } | null }>,
    onEvent: (cb: (msg: unknown) => void) => {
      const listener = (_event: unknown, msg: unknown) => cb(msg)
      ipcRenderer.on('camera:event', listener)
      return () => ipcRenderer.removeListener('camera:event', listener)
    },
  },
  logs: {
    rendererError: (payload: { message: string; stack?: string; source?: string }) =>
      ipcRenderer.send('logs:renderer-error', payload),
    path: () => ipcRenderer.invoke('logs:path') as Promise<string>,
  },
  updater: {
    check: () =>
      ipcRenderer.invoke('updater:check') as Promise<{
        ok: boolean
        current: string
        latest?: string
        available?: boolean
        manual?: 'mac-unsigned' | 'portable'
        message?: string
        releaseDate?: string
        notes?: string
      }>,
    download: () => ipcRenderer.invoke('updater:download') as Promise<boolean>,
    quitAndInstall: () => ipcRenderer.invoke('updater:quit-and-install') as Promise<boolean>,
    openDownload: (version?: string) => ipcRenderer.invoke('updater:open-download', version) as Promise<boolean>,
    onStatus: (
      cb: (s: UpdaterStatus) => void,
    ) => {
      const listener = (_e: unknown, s: UpdaterStatus) => cb(s)
      ipcRenderer.on('updater:status', listener)
      return () => ipcRenderer.removeListener('updater:status', listener)
    },
  },
  sync: {
    readFile: (filePath: string) =>
      ipcRenderer.invoke('sync:read-file', filePath) as Promise<string>,
    writeFile: (filePath: string, data: string) =>
      ipcRenderer.invoke('sync:write-file', filePath, data) as Promise<void>,
    exists: (filePath: string) =>
      ipcRenderer.invoke('sync:exists', filePath) as Promise<boolean>,
    acquireLock: (dirPath: string, owner: string) =>
      ipcRenderer.invoke('sync:acquire-lock', dirPath, owner) as Promise<{
        ok: boolean
        lockedBy?: string
      }>,
    releaseLock: (dirPath: string, owner: string) =>
      ipcRenderer.invoke('sync:release-lock', dirPath, owner) as Promise<void>,
  },
  print: {
    /** v7.9.27 — PDF-Bytes ans Main schicken, das öffnet die in einer
     *  Hidden-BrowserWindow und ruft webContents.print(). Robuster als
     *  iframe.contentWindow.print() das Microsoft-Print-to-PDF in
     *  manchen Fällen kaputte Dateien schreiben lässt. */
    pdfBytes: (bytes: Uint8Array) =>
      ipcRenderer.invoke('print:pdf-bytes', bytes) as Promise<boolean>,
    /** v7.9.97 — Vektor-PDF: Renderer schickt fertiges HTML mit
     *  foreignObject-SVG-Canvas + Page-Size in microns, Main rendert
     *  via Chromium printToPDF. Liefert die PDF-Bytes zurück. Text
     *  bleibt vektoriell und durchsuchbar.
     *  v7.9.104 — optional `scale` 0..1 fuer Paper-Fit. */
    canvasPdfVector: (params: {
      html: string
      widthMicrons: number
      heightMicrons: number
      scale?: number
    }) =>
      ipcRenderer.invoke('canvas:export-pdf-vector', params) as Promise<Uint8Array>,
  },
  library: {
    /** v7.9.33 — Zentraler Library-Ordner (userData/library/). Jedes
     *  Gerät/Gruppe liegt als eigene Datei (.cpdevice/.cpgroup); damit
     *  überleben sie App-Reinstalls und können per Dropbox o.ä. synchron
     *  zwischen Systemen gehalten werden. */
    getFolderPath: () =>
      ipcRenderer.invoke('library:get-folder-path') as Promise<string>,
    revealFolder: () =>
      ipcRenderer.invoke('library:reveal-folder') as Promise<string>,
    scan: () =>
      ipcRenderer.invoke('library:scan') as Promise<
        Array<{
          kind: 'device' | 'group'
          fileName: string
          fileVersion: number
          modifiedAt: string
          payload: unknown
        }>
      >,
    write: (params: { kind: 'device' | 'group'; name: string; payload: unknown }) =>
      ipcRenderer.invoke('library:write', params) as Promise<{
        fileName: string
        fileVersion: number
        modifiedAt: string
      }>,
    deleteItem: (params: { kind: 'device' | 'group'; name: string }) =>
      ipcRenderer.invoke('library:delete', params) as Promise<boolean>,
  },
  // #872 — der lokale MCP-Server. Nur lesend, aus als Vorgabe.
  mcp: {
    start: () =>
      ipcRenderer.invoke('mcp:start') as Promise<{
        running: boolean
        port: number
        url: string
        verbunden: boolean
        schreibenErlaubt: boolean
        ausweichPort: boolean
        token: string
      }>,
    stop: () => ipcRenderer.invoke('mcp:stop') as Promise<{ ok: boolean }>,
    status: () =>
      ipcRenderer.invoke('mcp:status') as Promise<{
        running: boolean
        port: number
        url: string
        verbunden: boolean
        schreibenErlaubt: boolean
        ausweichPort: boolean
      }>,
    setSchreibmodus: (an: boolean) =>
      ipcRenderer.invoke('mcp:setSchreibmodus', an) as Promise<{
        running: boolean
        port: number
        url: string
        verbunden: boolean
        schreibenErlaubt: boolean
        ausweichPort: boolean
      }>,
    einstellungen: () =>
      ipcRenderer.invoke('mcp:einstellungen') as Promise<{ an: boolean; schreibenErlaubt: boolean; port: number }>,
    setPort: (port: number) =>
      ipcRenderer.invoke('mcp:setPort', port) as Promise<{ an: boolean; schreibenErlaubt: boolean; port: number }>,
    token: () => ipcRenderer.invoke('mcp:token') as Promise<{ token: string }>,
    resetToken: () => ipcRenderer.invoke('mcp:resetToken') as Promise<{ token: string }>,
    /**
     * Die Fragen des Servers. Der Renderer beantwortet sie aus dem Store —
     * `beantworten` schickt die Antwort mit derselben Kennung zurueck.
     */
    onFrage: (
      cb: (frage: { id: string; werkzeug: string; args: Record<string, unknown> }) => void,
    ) => {
      const listener = (
        _event: unknown,
        frage: { id: string; werkzeug: string; args: Record<string, unknown> },
      ) => cb(frage)
      ipcRenderer.on('mcp:frage', listener)
      return () => ipcRenderer.removeListener('mcp:frage', listener)
    },
    beantworten: (antwort: {
      id: string
      daten?: Record<string, unknown>
      text?: string
      fehler?: string
    }) => ipcRenderer.send('mcp:antwort', antwort),
  },
  mobileShare: {
    start: () =>
      ipcRenderer.invoke('mobileShare:start') as Promise<{
        port: number
        urls: string[]
        hasProject: boolean
        // BEDARF 133 — Adressen, die es gibt und die NICHT angeboten werden.
        // Eine zurueckgehaltene Adresse, die niemand nennt, ist fuer den
        // Nutzer dasselbe wie eine, die es nicht gibt.
        withheld: { address: string; reach: string; reason: string }[]
      }>,
    stop: () => ipcRenderer.invoke('mobileShare:stop') as Promise<{ ok: boolean }>,
    status: () =>
      ipcRenderer.invoke('mobileShare:status') as Promise<{
        running: boolean
        port: number
        urls: string[]
        hasProject: boolean
        withheld: { address: string; reach: string; reason: string }[]
      }>,
    // BEDARF 133 — Adressen ueber das LAN hinaus freigeben. Ausdruecklich und
    // nur fuer diese Sitzung: `stop` setzt es zurueck.
    setAllowBeyondLan: (allow: boolean) =>
      ipcRenderer.invoke('mobileShare:setAllowBeyondLan', allow) as Promise<{
        port: number
        urls: string[]
        hasProject: boolean
        withheld: { address: string; reach: string; reason: string }[]
      }>,
    setProject: (project: unknown) =>
      ipcRenderer.invoke('mobileShare:setProject', project) as Promise<{ ok: boolean }>,
    /** Bedarf 39 — der fertige Crew-Kalender fuer den abonnierbaren Feed. */
    setCrewCalendar: (ics: string | null) =>
      ipcRenderer.invoke('mobileShare:setCrewCalendar', ics) as Promise<{ ok: boolean }>,
    /** B-42 Inkrement 2b — der berechnete Pruefbild-Plan fuer den Rundgang. */
    setPatternPlan: (json: string | null) =>
      ipcRenderer.invoke('mobileShare:setPatternPlan', json) as Promise<{ ok: boolean }>,
    setWriteMode: (mode: 'read-only' | 'contribute') =>
      ipcRenderer.invoke('mobileShare:setWriteMode', mode) as Promise<{
        ok: boolean
        writeMode: 'read-only' | 'contribute'
      }>,
    getWriteMode: () =>
      ipcRenderer.invoke('mobileShare:getWriteMode') as Promise<{
        writeMode: 'read-only' | 'contribute'
      }>,
    /**
     * E-3 — Zugriff auf die Anlagen-Zugangscodes ein- oder ausschalten.
     * Gibt beim Einschalten den zweiten Token EINMAL zurueck; es gibt
     * bewusst keinen Weg, ihn spaeter nachzuschlagen.
     */
    setPincodeAccess: (on: boolean) =>
      ipcRenderer.invoke('mobileShare:setPincodeAccess', on) as Promise<{
        ok: boolean
        token: string
      }>,
    /** E-3 — die Codes in main hinterlegen. Sie verlassen den Renderer nur hierhin. */
    setPincodes: (codes: { label: string; value: string }[] | null) =>
      ipcRenderer.invoke('mobileShare:setPincodes', codes) as Promise<{
        ok: boolean
        on: boolean
        count: number
      }>,
    pincodeStatus: () =>
      ipcRenderer.invoke('mobileShare:pincodeStatus') as Promise<{ on: boolean; count: number }>,
    // v7.9.3 — Subscriber für Mobile-Check-State-Updates. Main schickt
    // 'mobileShare:checksUpdate' wenn POST /checks reinkommt; Renderer
    // updated daraufhin project.checkState im Store.
    onChecksUpdate: (
      cb: (checks: { ports: Record<string, boolean>; cables: Record<string, boolean> }) => void,
    ) => {
      const listener = (
        _event: unknown,
        checks: { ports: Record<string, boolean>; cables: Record<string, boolean> },
      ) => cb(checks)
      ipcRenderer.on('mobileShare:checksUpdate', listener)
      return () => ipcRenderer.removeListener('mobileShare:checksUpdate', listener)
    },
    // B-42 Inkrement 2b — der Rundgang hat eine Sichtpruefung gemeldet.
    // Der Renderer stempelt den Zeitpunkt (die Uhr eines fremden Telefons
    // kann beliebig falsch gehen) und lehnt ab, was auf ein unbekanntes
    // Geraet zeigt.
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
    ) => {
      const listener = (
        _event: unknown,
        check: {
          quelleId: string
          equipmentId: string
          portId?: string
          gesehen: string
          gesehenerName?: string
          by?: string
          note?: string
        },
      ) => cb(check)
      ipcRenderer.on('mobileShare:patternCheck', listener)
      return () => ipcRenderer.removeListener('mobileShare:patternCheck', listener)
    },
    // v7.9.54 — Mobile-User hat ein Kabel via Dropdown-UI im Phone
    // hinzugefügt. Renderer fügt es ins Projekt ein mit addedFromMobile=true.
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
    ) => {
      const listener = (
        _event: unknown,
        cable: {
          fromEquipmentId: string
          fromPortId: string
          toEquipmentId: string
          toPortId: string
          name?: string
          type?: string
          length?: number
          color?: string
          notes?: string
        },
      ) => cb(cable)
      ipcRenderer.on('mobileShare:cableAdded', listener)
      return () => ipcRenderer.removeListener('mobileShare:cableAdded', listener)
    },
    // Feld-Rückkanal — Mobile-User hat eine Korrektur/ein Problem gemeldet.
    // Renderer legt sie in die Review-Queue (project.pendingChanges).
    onPendingChange: (
      cb: (change: {
        author?: string
        kind: string
        target?: { type: 'cable' | 'equipment'; id?: string; name?: string }
        summary: string
        patch?: Record<string, unknown>
      }) => void,
    ) => {
      const listener = (
        _event: unknown,
        change: {
          author?: string
          kind: string
          target?: { type: 'cable' | 'equipment'; id?: string; name?: string }
          summary: string
          patch?: Record<string, unknown>
        },
      ) => cb(change)
      ipcRenderer.on('mobileShare:pendingChange', listener)
      return () => ipcRenderer.removeListener('mobileShare:pendingChange', listener)
    },
    // #884 — ein Foto vom Telefon. Der Renderer haengt es an den Plan.
    onFoto: (
      cb: (foto: {
        dataUri: string
        breite: number
        hoehe: number
        zeigtAuf?: { equipmentId?: string; cableId?: string }
        notiz?: string
      }) => void,
    ) => {
      const listener = (
        _event: unknown,
        foto: {
          dataUri: string
          breite: number
          hoehe: number
          zeigtAuf?: { equipmentId?: string; cableId?: string }
          notiz?: string
        },
      ) => cb(foto)
      ipcRenderer.on('mobileShare:foto', listener)
      return () => ipcRenderer.removeListener('mobileShare:foto', listener)
    },
  },
})

// larszu/lz-scopes#15 — der MessagePort der Live-Scopes. contextBridge kann
// keinen Port durchreichen; das Muster aus der Electron-Doku („MessagePorts",
// isolierte Welt → Hauptwelt) ist `window.postMessage` mit Transfer. Der
// Renderer (`lib/scopeFeed.ts`) nimmt nur Ports mit einer Id an, die er selbst
// gerade angefragt hat, und nur von `window` selbst. `'*'`, weil das gepackte
// Fenster von `file://` laedt und dort keinen benennbaren Ursprung hat — der
// Empfaenger ist dasselbe Fenster.
ipcRenderer.on('streamScope:port', (event, msg: { id?: unknown }) => {
  if (typeof msg?.id !== 'string' || event.ports.length !== 1) return
  // tsconfig.preload kennt kein DOM; `globalThis` ist hier das Fenster.
  const fenster = globalThis as unknown as { postMessage: (m: unknown, origin: string, transfer: unknown[]) => void }
  fenster.postMessage({ lzScopePort: msg.id }, '*', [...event.ports])
})
