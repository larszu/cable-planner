// ───────────────────────────────────────────────────────────────────────────
// Der lokale MCP-Server (#872, Stufe 1 — nur lesend).
//
// ═══════════════════════════════════════════════════════════════════════════
// ER LIEST KEINE DATEIEN, ER FRAGT DEN PLAN
// ═══════════════════════════════════════════════════════════════════════════
//
// Die Architektur aus #872 ist verbindlich und hat einen Grund:
//
//     „Der MCP-Server liest und schreibt nie direkt `.cableplan`-Dateien –
//      das würde `healProjectPositions`, Undo und Autosave umgehen und beim
//      nächsten Speichern überschrieben."
//
// Eine Datei auf der Platte ist der Stand des letzten Speicherns. Was auf dem
// Bildschirm steht, ist der Stand von jetzt. Ein Assistent, der den ersten
// meldet, waehrend der Mensch den zweiten sieht, ist schlimmer als keiner.
//
// Deshalb: die Frage kommt hier an, geht per IPC in den Renderer, wird dort
// aus `projectStore` beantwortet (`lib/mcpWerkzeuge.ts`) und kommt zurueck.
//
// ═══════════════════════════════════════════════════════════════════════════
// SICHERHEIT
// ═══════════════════════════════════════════════════════════════════════════
//
// Vier Riegel, und jeder liegt gegen etwas Bestimmtes:
//
//   AUS als Vorgabe      Ein Server, den niemand eingeschaltet hat, laeuft
//                        nicht. Der Schalter steht in den Einstellungen.
//   nur 127.0.0.1        Gebunden an das Loopback-Gerät. Kein Hallen-WLAN,
//                        kein Gast-Netz, keine Frage nach der Firewall.
//   Paarungs-Token       `Authorization: Bearer …`, im Schluesselbund
//                        (`mcpTokenService`). Ohne Token 401, und zwar BEVOR
//                        ein Koerper gelesen wird.
//   Host-Pruefung        Gegen DNS-Rebinding: eine Webseite, die
//                        `http://127.0.0.1:<port>` aufruft, traegt einen
//                        fremden `Host`/`Origin` — der SDK-Transport lehnt
//                        ihn ab (`enableDnsRebindingProtection`).
//
// Was das NICHT schuetzt: einen anderen Prozess auf DEMSELBEN Rechner, der
// das Token aus dem Schluesselbund lesen darf. Wer so weit ist, hat ohnehin
// Zugriff auf die Plandateien.
// ───────────────────────────────────────────────────────────────────────────
import { hasNativePro, requireNativePro } from '../ipc/nativeEntitlementIpc.js'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { mcpTokenService } from '../services/credentialsService.js'

/** Wie der Server die Antwort aus dem Renderer holt. */
export type PlanFrager = (
  werkzeug: string,
  args: Record<string, unknown>,
) => Promise<{ daten: Record<string, unknown>; text: string }>

interface McpState {
  server: Server | null
  port: number
  token: string
  /** Wann zuletzt ein Client geantwortet bekam — fuer die Anzeige. */
  letzterZugriff: number | null
  frager: PlanFrager | null
  /**
   * #873 — darf der Client auch SCHREIBEN?
   *
   * Zweiter Schalter, und ausdruecklich nicht derselbe: „Claude darf meinen
   * Plan lesen" und „Claude darf meinen Plan aendern" sind zwei
   * Entscheidungen. Dieselbe Teilung wie beim Handy (BEDARF 109), und aus
   * demselben Grund — wer nur fragen wollte, soll nicht aus Versehen
   * zugestimmt haben, dass geaendert wird.
   */
  schreibenErlaubt: boolean
  /** #1068 — der gewuenschte Port war belegt, der Server lief auf einen zufaelligen aus. */
  ausweichPort: boolean
}

const state: McpState = {
  server: null,
  port: 0,
  token: '',
  letzterZugriff: null,
  frager: null,
  schreibenErlaubt: false,
  ausweichPort: false,
}

export interface McpStatus {
  running: boolean
  port: number
  /** #873 — ob schreibende Werkzeuge angeboten werden. */
  schreibenErlaubt: boolean
  /** Das Token steht NICHT hier — es geht nur ueber einen eigenen Weg. */
  url: string
  /** Vor weniger als zwei Minuten hat ein Client gefragt. */
  verbunden: boolean
  /** #1068 — Wunschport belegt; Clients mit gespeicherter Adresse finden ihn nicht. */
  ausweichPort: boolean
}

const ZWEI_MINUTEN = 2 * 60 * 1000

export const getMcpStatus = (): McpStatus => ({
  running: !!state.server,
  port: state.port,
  schreibenErlaubt: state.schreibenErlaubt,
  url: state.server ? `http://127.0.0.1:${state.port}/mcp` : '',
  verbunden: !!state.letzterZugriff && Date.now() - state.letzterZugriff < ZWEI_MINUTEN,
  ausweichPort: state.ausweichPort,
})

/**
 * #873 — den Schreibmodus setzen. Er wirkt erst beim naechsten Start: die
 * Werkzeugliste steht im Server, und ein Client, der sie schon geholt hat,
 * bekommt sie nicht nachtraeglich geaendert.
 */
export const setMcpSchreibmodus = (an: boolean): void => {
  state.schreibenErlaubt = an === true
}

/** Der Renderer haengt sich hier ein; ohne ihn antwortet kein Werkzeug. */
export const setMcpPlanFrager = (frager: PlanFrager | null): void => {
  state.frager = frager
}

const werkzeugAntwort = async (werkzeug: string, args: Record<string, unknown>) => {
  if (!hasNativePro()) return { content: [{ type: 'text' as const, text: 'A valid Cable Planner Pro licence is required.' }], isError: true }
  if (!state.frager) {
    // Kein „leeres Ergebnis": ein Modell liest eine leere Liste als „es gibt
    // nichts" und sagt das dem Menschen weiter.
    return {
      content: [{ type: 'text' as const, text: 'The planner window is not ready to answer yet.' }],
      isError: true,
    }
  }
  const antwort = await state.frager(werkzeug, args)
  state.letzterZugriff = Date.now()
  return {
    content: [{ type: 'text' as const, text: antwort.text }],
    structuredContent: antwort.daten,
  }
}

/**
 * Die Werkzeuge. Alle `readOnlyHint: true` — Stufe 1 schreibt nichts, und das
 * steht im Schema und nicht nur in der Beschreibung.
 */
const baueServer = (): McpServer => {
  const mcp = new McpServer({ name: 'cable-planner', version: '1' })
  const seite = {
    limit: z.number().int().positive().max(200).optional().describe('How many rows to return (default 50).'),
    offset: z.number().int().min(0).optional().describe('How many rows to skip.'),
  }

  mcp.registerTool(
    'list_devices',
    {
      title: 'List devices',
      description: 'Devices in the open plan, with their port counts. Filter by name or category.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        query: z.string().optional().describe('Substring of the device name.'),
        category: z.string().optional().describe('Exact category, as the plan stores it.'),
        ...seite,
      },
    },
    async (args) => werkzeugAntwort('list_devices', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'device_ports',
    {
      title: 'Ports of a device',
      description:
        'Every input and output of one device, with connector type and signal standard, plus its network interfaces (IP, VLAN) and the streams it sends or receives (RTSP, SRT, NDI …).',
      annotations: { readOnlyHint: true },
      inputSchema: { deviceId: z.string().describe('Device id or exact device name.') },
    },
    async (args) => werkzeugAntwort('device_ports', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'trace_signal',
    {
      title: 'Trace the signal',
      description:
        'Every path that starts at one device, through patch panels and converters, to where it arrives.',
      annotations: { readOnlyHint: true },
      inputSchema: { deviceId: z.string().describe('Device id or exact device name.') },
    },
    async (args) => werkzeugAntwort('trace_signal', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'list_cables',
    {
      title: 'List cables',
      description: 'Cables in the plan with type, length and both ends. A length nobody entered is null, not 0.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        query: z.string().optional().describe('Substring of name, type, number or either end.'),
        ...seite,
      },
    },
    async (args) => werkzeugAntwort('list_cables', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'plan_findings',
    {
      title: 'Plan check findings',
      description:
        'What the plan check says: open ports, mismatched links, missing figures. The same check the status bar counts.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        severity: z.enum(['error', 'warning', 'info']).optional(),
        limit: seite.limit,
      },
    },
    async (args) => werkzeugAntwort('plan_findings', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'search_library',
    {
      title: 'Search the device library',
      description:
        'Templates in the device library (what the library sidebar shows), with every port, rack height in RU (19" height units; null = not a rack device) and the manufacturer link. Every word of the query must appear in the name or category. Use the exact "template" value with add_device.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        query: z.string().optional().describe('Words of the template name, e.g. "Studio Camera G2".'),
        category: z.string().optional().describe('Substring of the category, e.g. "Monitors".'),
        limit: z.number().int().positive().max(50).optional().describe('How many templates to return (default 10).'),
        offset: seite.offset,
      },
    },
    async (args) => werkzeugAntwort('search_library', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'verify_cabling',
    {
      title: 'Check cabling against a list',
      description:
        'Compare an expected cable list with the plan. Devices and ports by exact name or id (case only forgiven when unique). Reports missing, extra (only cables between devices the list names), wrong port, wrong direction and unresolvable rows; deviations = 0 means the plan matches.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        expected: z
          .array(
            z.object({
              from: z.string().describe('Sending device, name or id.'),
              fromPort: z.string().describe('Output port name or id.'),
              to: z.string().describe('Receiving device, name or id.'),
              toPort: z.string().describe('Input port name or id.'),
            }),
          )
          .max(500),
      },
    },
    async (args) => werkzeugAntwort('verify_cabling', args as Record<string, unknown>),
  )

  // #873 — die schreibenden Werkzeuge. NUR wenn der zweite Schalter an ist;
  // sonst existieren sie fuer den Client gar nicht. Ein Werkzeug, das immer
  // „nicht erlaubt" antwortet, ist dieselbe Sorte Luege wie ein Knopf, der
  // jedes Mal 403 bekommt (ADR-005).
  mcp.registerTool(
    'list_locations',
    {
      title: 'List rooms',
      description: 'Room frames (locations) of the plan with id, floor, position, size and the devices inside - the same assignment the canvas shows.',
      annotations: { readOnlyHint: true },
      inputSchema: { floor: z.string().optional().describe('Only rooms on this floor.') },
    },
    async (args) => werkzeugAntwort('list_locations', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'list_floors',
    {
      title: 'List floors',
      description: 'Floors of the plan, bottom to top, with elevation in metres (null = not stated) and room count.',
      annotations: { readOnlyHint: true },
      inputSchema: {},
    },
    async (args) => werkzeugAntwort('list_floors', args as Record<string, unknown>),
  )

  mcp.registerTool(
    'camera_signal_map',
    {
      title: 'Camera signal map',
      description:
        'Where each camera arrives: switcher input, multiviewer tile and the intercom channel its operator listens to, plus which audio channel at the computer carries which microphone or instrument. Traced through converters, patch panels, routers and radio links. Anything the plan does not state clearly is left out and listed under gaps with the reason.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        switcher: z.string().optional().describe('Switcher id or exact name. Default: the one with the most cameras.'),
        multiviewer: z.number().int().positive().optional().describe('Multiviewer number on that switcher, from 1.'),
        captureDevice: z.string().optional().describe('Id or exact name of the computer that records the audio.'),
        cueChannel: z.string().optional().describe('Intercom channel for camera cues, used where an operator listens to several.'),
        deskIsOneToOne: z.boolean().optional().describe('Set true only if the user confirmed that input n of the desk or stage box is channel n at the computer.'),
      },
    },
    async (args) => werkzeugAntwort('camera_signal_map', args as Record<string, unknown>),
  )

  // #1384 — „dieses markierte Kabel": was der Mensch gerade ausgewaehlt hat.
  mcp.registerTool(
    'get_selection',
    {
      title: 'Current selection',
      description:
        'What the user has selected on the canvas: one device and/or cables (the first cable is the lead cable). In edit_plan, "selected" refers to exactly this.',
      annotations: { readOnlyHint: true },
      inputSchema: {},
    },
    async (args) => werkzeugAntwort('get_selection', args as Record<string, unknown>),
  )

  if (state.schreibenErlaubt) {
    // #1384 — einen bestehenden Plan bearbeiten. Schreibt NICHT selbst: der
    // Vorschlag erscheint im Planer, der Mensch uebernimmt oder verwirft ihn.
    mcp.registerTool(
      'edit_plan',
      {
        title: 'Propose edits to the plan',
        description:
          'Propose edits to the open plan. Nothing changes until the user confirms in the planner; applied edits are one undo step. Devices and cables by id, exact name or cable number; "selected" means the canvas selection (see get_selection). Ops: route_along {leadCable, cables?, from?, to?, offset?} lays cables parallel along the path of the lead cable (without cables: every cable running between the devices named in from and to, default the two devices of the lead cable; offset in px, default 8 = slightly apart); reconnect {cable, end: "from"|"to", device, port}; move_device {device, x?, y? | dx?, dy?}; rename_device {device, name}; delete_cable {cable}; add_cable {from, fromPort, to, toPort, type?, length?} between existing devices; set_zone {device, zone} moves a device into the named zone (room frame); set_own_id {device, id} sets the own ID (internal number) of the device. Example: "lay all cables from X to Y along the selected cable" = [{op:"route_along", leadCable:"selected", from:"X", to:"Y"}].',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          edits: z
            .array(
              z
                .object({
                  op: z.enum(['route_along', 'reconnect', 'move_device', 'rename_device', 'delete_cable', 'add_cable', 'set_zone', 'set_own_id']),
                })
                .passthrough(),
            )
            .min(1)
            .max(200),
        },
      },
      async (args) => werkzeugAntwort('edit_plan', args as Record<string, unknown>),
    )

    // #1183 — Bedienung fuer Stream Deck/Companion: dieselben Befehle wie die
    // Tastenkuerzel. `status` liefert die Rueckmeldung fuer die Tasten.
    mcp.registerTool(
      'ui_command',
      {
        title: 'Operate the window',
        description:
          'Run a keyboard-shortcut command in the open window: undo, redo, zoom_in, zoom_out, fit_view, select_all, duplicate, toggle_plan_check. cue_next/cue_prev step through the rundown sections and show the devices and cables linked to the section. "status" changes nothing. Every answer carries the plan-check counts (errors, warnings) and the current cue (cue, cueIndex, cueCount) for button feedback.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          action: z.enum(['status', 'undo', 'redo', 'zoom_in', 'zoom_out', 'fit_view', 'select_all', 'duplicate', 'toggle_plan_check', 'cue_next', 'cue_prev']),
        },
      },
      async (args) => werkzeugAntwort('ui_command', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'connect_ports',
      {
        title: 'Connect two ports',
        description:
          'Draw one cable from an output to an input. A reversed pair is flipped; input to input and output to output are refused, and so is an occupied input unless replace is true. Says what would fit if the two connectors do not mate. Length in metres.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          fromDeviceId: z.string().describe('Device name or id.'),
          fromPortId: z.string().describe('Port name or id, exact (case only forgiven when unique).'),
          toDeviceId: z.string().describe('Device name or id.'),
          toPortId: z.string().describe('Port name or id, exact (case only forgiven when unique).'),
          name: z.string().optional().describe('Leave empty: the label then shows the cable type.'),
          type: z.string().optional().describe('Cable type; left out, it is chosen like the cable dialog does from the two connectors.'),
          length: z.number().nonnegative().optional().describe('Metres. Leave it out rather than guessing.'),
          notes: z.string().optional(),
          color: z.string().optional(),
          replace: z.boolean().optional().describe('Replace the cable already on the input. Without it an occupied input is refused.'),
        },
      },
      async (args) => werkzeugAntwort('connect_ports', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'connect_many',
      {
        title: 'Connect many cables',
        description:
          'Draw up to 200 cables in one call and one undo step, same rules as connect_ports, with a result or error per cable. Two cables onto the same input in one call are refused. Length in metres.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          cables: z
            .array(
              z.object({
          fromDeviceId: z.string().describe('Device name or id.'),
                fromPortId: z.string().describe('Port name or id, exact (case only forgiven when unique).'),
                toDeviceId: z.string().describe('Device name or id.'),
                toPortId: z.string().describe('Port name or id, exact (case only forgiven when unique).'),
                name: z.string().optional().describe('Leave empty: the label then shows the cable type.'),
                type: z.string().optional().describe('Cable type; left out, it is chosen like the cable dialog does from the two connectors.'),
                length: z.number().nonnegative().optional().describe('Metres. Leave it out rather than guessing.'),
                notes: z.string().optional(),
                color: z.string().optional(),
                replace: z.boolean().optional().describe('Replace the cable already on the input. Without it an occupied input is refused.'),
              }),
            )
            .min(1)
            .max(200),
        },
      },
      async (args) => werkzeugAntwort('connect_many', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'add_device',
      {
        title: 'Add a library device',
        description:
          'Place a device from the library, as a double click in the library does. Template by exact name (see search_library); an unknown or ambiguous name is refused with similar names. Returns the device id and its ports.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          template: z.string().describe('Exact template name from search_library.'),
          name: z.string().optional().describe('Device name in the plan, e.g. "Camera 1".'),
          x: z.number().optional().describe('Canvas position in px; both x and y or neither.'),
          y: z.number().optional(),
        },
      },
      async (args) => werkzeugAntwort('add_device', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'create_device',
      {
        title: 'Create a custom device',
        description:
          'Create a device from port groups, as the "Create your own device" dialog does: a group of 3 with labelPrefix "SDI In" gives ports "SDI In 1" to "SDI In 3". Unknown connector types are refused. rackUnits (1-60 RU) marks it as a 19" rack device. Optionally also saved to the library.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          name: z.string(),
          category: z.string().optional().describe('Default "Other".'),
          rackUnits: z.number().int().min(1).max(60).optional().describe('19" height units (1 RU = 44.45 mm).'),
          portGroups: z
            .array(
              z.object({
                direction: z.enum(['in', 'out', 'bidirectional']),
                count: z.number().int().min(1).max(8192),
                connector: z.string().describe('Connector type as the planner names it, e.g. "BNC", "HDMI", "Ethernet/RJ45", "XLR", "Jack 6.35 mm TRS".'),
                labelPrefix: z.string().optional().describe('Port names become "<labelPrefix> 1", "<labelPrefix> 2" ...'),
              }),
            )
            .max(64)
            .optional(),
          saveToLibrary: z.boolean().optional(),
          x: z.number().optional(),
          y: z.number().optional(),
        },
      },
      async (args) => werkzeugAntwort('create_device', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'set_rack_units',
      {
        title: 'Set rack height',
        description: 'Mark a device as a 19" rack device and set its height in RU (whole number 1-60; 1 RU = 44.45 mm).',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: {
          deviceId: z.string().describe('Device name or id.'),
          rackUnits: z.number().int().min(1).max(60),
        },
      },
      async (args) => werkzeugAntwort('set_rack_units', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'arrange_rack',
      {
        title: 'Arrange devices in a rack',
        description:
          'Stack devices top to bottom into a rack and save it to the library racks, as "Arrange in rack builder" does. Cables between the listed devices become its internal cables; the plan itself is not changed. totalUnits in RU (default: used height + 3, at least 12); smaller than the devices need is refused, so is a placed rack in the list.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          deviceIds: z.array(z.string()).min(1).max(60).describe('Device names or ids, top to bottom.'),
          name: z.string().optional().describe('Rack name, default "Rack".'),
          totalUnits: z.number().int().min(1).max(60).optional(),
        },
      },
      async (args) => werkzeugAntwort('arrange_rack', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'disconnect_cable',
      {
        title: 'Remove a cable',
        description: 'Delete one cable from the plan. One undo step takes it back.',
        annotations: { readOnlyHint: false, destructiveHint: true },
        inputSchema: { cableId: z.string().describe('Cable id, number or name.') },
      },
      async (args) => werkzeugAntwort('disconnect_cable', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'set_cable',
      {
        title: 'Set cable details',
        description: 'Change name, length, notes, colour or layer of one cable.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: {
          cableId: z.string(),
          name: z.string().optional(),
          length: z.number().optional(),
          notes: z.string().optional(),
          color: z.string().optional(),
          layer: z.string().optional(),
        },
      },
      async (args) => werkzeugAntwort('set_cable', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'rename_device',
      {
        title: 'Rename a device',
        description: 'Give one device a new name. Every list and label follows the name.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: { deviceId: z.string(), name: z.string() },
      },
      async (args) => werkzeugAntwort('rename_device', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'set_device',
      {
        title: 'Set device details',
        description:
          'Change fields of one device: name, notes, IP address, subnet mask, management VLAN, serial number, category, position. Invalid IPs or masks are refused with a reason. Credentials are not written over MCP.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: {
          deviceId: z.string().describe('Device name or id.'),
          name: z.string().optional(),
          notes: z.string().optional().describe('Empty text clears it.'),
          ipAddress: z.string().optional().describe('IPv4, e.g. 192.168.1.20. Empty text clears it.'),
          subnetMask: z.string().optional().describe('Dotted, e.g. 255.255.255.0.'),
          managementVlanId: z.number().int().min(1).max(4094).nullable().optional().describe('null clears it.'),
          serialNumber: z.string().optional(),
          category: z.string().optional(),
          x: z.number().optional(),
          y: z.number().optional(),
        },
      },
      async (args) => werkzeugAntwort('set_device', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'set_devices',
      {
        title: 'Set details of many devices',
        description:
          'set_device for up to 200 devices in one call and one undo step - for a customer device list. Refused rows are reported one by one; the others are applied.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: {
          devices: z
            .array(
              z.object({
                deviceId: z.string().describe('Device name or id.'),
          name: z.string().optional(),
          notes: z.string().optional().describe('Empty text clears it.'),
          ipAddress: z.string().optional().describe('IPv4, e.g. 192.168.1.20. Empty text clears it.'),
          subnetMask: z.string().optional().describe('Dotted, e.g. 255.255.255.0.'),
          managementVlanId: z.number().int().min(1).max(4094).nullable().optional().describe('null clears it.'),
          serialNumber: z.string().optional(),
          category: z.string().optional(),
          x: z.number().optional(),
          y: z.number().optional(),
              }),
            )
            .min(1)
            .max(200),
        },
      },
      async (args) => werkzeugAntwort('set_devices', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'create_location',
      {
        title: 'Create a room',
        description:
          'Add a room frame. The floor must exist (create_floor). Without x/y it goes right of the plan; default size 600 x 400. A name that already exists is refused.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: {
          name: z.string(),
          floor: z.string().optional(),
          x: z.number().optional(),
          y: z.number().optional(),
          width: z.number().min(40).optional(),
          height: z.number().min(40).optional(),
          color: z.string().optional(),
          notes: z.string().optional(),
        },
      },
      async (args) => werkzeugAntwort('create_location', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'set_location',
      {
        title: 'Change a room',
        description:
          'Rename a room, move it to another floor, move or resize it. Moving follows the canvas: with "move contents" on, the devices inside move along.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: {
          locationId: z.string().describe('Room name or id.'),
          name: z.string().optional(),
          floor: z.string().optional().describe('Empty text removes the floor.'),
          x: z.number().optional(),
          y: z.number().optional(),
          width: z.number().min(40).optional(),
          height: z.number().min(40).optional(),
          color: z.string().optional(),
          notes: z.string().optional(),
          roomNumber: z.string().optional().describe('Room number, e.g. "2.14". Empty text removes it.'),
          address: z.string().optional().describe('Postal address; the inspector shows an OpenStreetMap map for it. Empty text removes it.'),
        },
      },
      async (args) => werkzeugAntwort('set_location', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'delete_location',
      {
        title: 'Remove a room',
        description: 'Remove one room frame. The devices inside stay where they are. One undo step takes it back.',
        annotations: { readOnlyHint: false, destructiveHint: true },
        inputSchema: { locationId: z.string().describe('Room name or id.') },
      },
      async (args) => werkzeugAntwort('delete_location', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'place_in_location',
      {
        title: 'Put devices into a room',
        description:
          'Arrange devices in rows inside a room frame - no coordinates needed. The frame grows when they do not fit. One call, one undo step.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: {
          locationId: z.string().describe('Room name or id.'),
          deviceIds: z.array(z.string()).min(1).max(200).describe('Device names or ids.'),
        },
      },
      async (args) => werkzeugAntwort('place_in_location', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'create_floor',
      {
        title: 'Create a floor',
        description: 'Add a floor on top of the list (the list runs bottom to top). elevationM in metres, optional.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: { name: z.string(), elevationM: z.number().optional() },
      },
      async (args) => werkzeugAntwort('create_floor', args as Record<string, unknown>),
    )

    mcp.registerTool(
      'set_floor',
      {
        title: 'Change a floor',
        description: 'Rename a floor (its rooms follow) or set its elevation in metres (null clears it). Renaming onto another floor is refused.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        inputSchema: {
          floor: z.string().describe('Current floor name.'),
          name: z.string().optional(),
          elevationM: z.number().nullable().optional(),
        },
      },
      async (args) => werkzeugAntwort('set_floor', args as Record<string, unknown>),
    )
  }

  return mcp
}

const unauthorized = (res: ServerResponse) => {
  res.statusCode = 401
  res.setHeader('Content-Type', 'application/json')
  res.end('{"error":"unauthorized"}')
}

/** Traegt die Anfrage das Paarungs-Token? */
const authed = (req: IncomingMessage): boolean => {
  const kopf = req.headers.authorization
  if (typeof kopf !== 'string') return false
  const wert = kopf.replace(/^Bearer\s+/i, '').trim()
  return !!state.token && wert === state.token
}

export const startMcpServer = async (wunschPort = 0): Promise<McpStatus & { token: string }> => {
  requireNativePro()
  if (state.server) return { ...getMcpStatus(), token: state.token }

  state.token = await mcpTokenService.ensure(() => randomBytes(24).toString('hex'))

  requireNativePro()
  const mcp = baueServer()
  const server = createServer((req, res) => {
    // Erst das Token, dann alles andere: eine Antwort, die ohne Token schon
    // verraet, welche Werkzeuge es gibt, ist eine Auskunft.
    if (!authed(req)) return unauthorized(res)
    if (!hasNativePro()) {
      res.statusCode = 403
      res.end('{"error":"Pro licence required"}')
      return
    }

    const transport = new StreamableHTTPServerTransport({
      // Zustandslos: jede Anfrage steht fuer sich. Der Plan liegt ohnehin im
      // Renderer, es gibt hier nichts zu behalten.
      sessionIdGenerator: undefined,
      enableDnsRebindingProtection: true,
      allowedHosts: [`127.0.0.1:${state.port}`, `localhost:${state.port}`],
    })
    void mcp
      .connect(transport)
      .then(() => transport.handleRequest(req, res))
      .catch(() => {
        if (!res.headersSent) {
          res.statusCode = 500
          res.end('{"error":"mcp failed"}')
        }
      })
  })

  // AUSDRUECKLICH 127.0.0.1 und nicht 0.0.0.0: der Unterschied ist, ob die
  // Halle mitlesen kann.
  const lauschen = (port: number) =>
    new Promise<void>((fertig, fehler) => {
      server.once('error', fehler)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', fehler)
        fertig()
      })
    })
  // #1068 — fester Port, damit ein eingetragener Client nach dem Neustart
  // wieder trifft. Ist er belegt, laeuft der Server trotzdem — auf einem
  // zufaelligen, und der Status sagt es.
  state.ausweichPort = false
  try {
    await lauschen(wunschPort)
  } catch (e) {
    if (!wunschPort || (e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e
    await lauschen(0)
    state.ausweichPort = true
  }

  if (!hasNativePro()) { server.close(); requireNativePro() }
  const adresse = server.address()
  state.server = server
  state.port = typeof adresse === 'object' && adresse ? adresse.port : 0
  state.letzterZugriff = null
  return { ...getMcpStatus(), token: state.token }
}

export const stopMcpServer = (): void => {
  state.server?.close()
  state.server = null
  state.port = 0
  state.ausweichPort = false
  state.letzterZugriff = null
}

/** Ein neues Paarungs-Token. Der Server muss danach neu gestartet werden. */
export const resetMcpToken = async (): Promise<string> => {
  state.token = await mcpTokenService.reset(() => randomBytes(24).toString('hex'))
  return state.token
}
