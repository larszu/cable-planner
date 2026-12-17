// #414 — KI-Plan-Generierung aus Text-Prompt (erste Ausbaustufe).
//
// Nimmt eine Klartext-Beschreibung ("2 Kameras über SDI in einen Switcher,
// PGM-Out auf einen Recorder") und lässt das ausgewählte AI-Modell daraus
// Geräte + Verbindungen vorschlagen. Das Ergebnis wird NICHT direkt in den
// Store geschrieben — der Caller (Dialog) zeigt es zur Review und fügt es
// erst nach Bestätigung ein.
//
// Bewusst klein gehalten: ein flaches { devices, connections }-Schema,
// gemappt auf EquipmentItem + Cable. Reicher werdende Felder (Standards,
// Power, Racks) sind eine spätere Ausbaustufe von #414.

import { v4 as uuid } from 'uuid'
import { completeWithAI } from './aiSuggestions'
import { ALL_CONNECTOR_TYPES } from '../types/equipment'
import type { EquipmentItem, Port, ConnectorType } from '../types/equipment'
import type { Cable, CableType } from '../types/cable'
import { format, tr } from './i18n'

interface RawDevice {
  name?: unknown
  category?: unknown
  inputs?: unknown
  outputs?: unknown
  zone?: unknown
  id?: unknown
}
interface RawConnection {
  from?: unknown
  fromPort?: unknown
  to?: unknown
  toPort?: unknown
  connector?: unknown
}

/** Platzhalter fuer einen fehlenden Geraetenamen in der Warnung. */
const UNBEKANNT = '?'

export interface GeneratedPlan {
  equipment: EquipmentItem[]
  cables: Cable[]
  /** Klartext-Warnungen (z.B. Verbindung auf unbekanntes Gerät verworfen). */
  warnings: string[]
  /** Optional: Zone je Geraete-Id, wie das Modell sie genannt hat. Fehlt = keine. */
  zonen?: Record<string, string>
}

const PROMPT = (description: string): string => `You are an AV systems engineer. Convert the
following plain-language system description into a JSON object describing the devices and
their cable connections. Respond with ONLY valid JSON, no prose, in exactly this shape:

{
  "devices": [
    { "name": "Camera 1", "category": "Kameras", "inputs": ["Power"], "outputs": ["SDI Out"], "zone": "Stage", "id": "CAM-01" }
  ],
  "connections": [
    { "from": "Camera 1", "fromPort": "SDI Out", "to": "Switcher", "toPort": "SDI In 1", "connector": "BNC" }
  ]
}

Rules:
- Use connector values from this list only: ${ALL_CONNECTOR_TYPES.join(', ')}.
- Port names in "connections" should match port names you listed on the devices.
- "zone" (room or area name) and "id" (own ID) are optional; leave them out when the description does not name them.
- Keep it minimal and correct; do not invent devices not implied by the description.
- Categories should be short German nouns (Kameras, Video, Audio, Netzwerk, Monitore, Strom, Sonstiges).

Description:
${description}`

/** Extrahiert das erste JSON-Objekt aus einer Modell-Antwort. */
const extractJson = (text: string): unknown => {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end === -1 || end < start) {
    throw new Error(tr('err.planGen.noJson', 'No JSON answer received from the model.'))
  }
  return JSON.parse(body.slice(start, end + 1))
}

const asStringArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : []

const coerceConnector = (v: unknown): ConnectorType => {
  if (typeof v === 'string') {
    const hit = ALL_CONNECTOR_TYPES.find((c) => c.toLowerCase() === v.toLowerCase())
    if (hit) return hit
  }
  return 'Custom'
}

/**
 * Der Beleg, den ein generiertes Geraet traegt. Wortlaut bewusst nah an dem
 * des Port-Vorschlags: der Nutzer soll beide als dieselbe Sorte Angabe lesen.
 */
const AI_PLAN_SOURCE = 'AI-Plangenerierung aus einer Beschreibung — nicht aus einem Datenblatt'

const makePort = (name: string, connector: ConnectorType): Port => ({
  id: uuid(),
  name,
  type: connector,
  connectorType: connector,
})

/**
 * Baut aus der Beschreibung einen reviewbaren Plan. Geräte werden in einem
 * einfachen Raster platziert; Verbindungen auf vorhandene Ports gemappt (oder
 * — wenn ein Port-Name nicht existiert — am passenden Gerät neu angelegt).
 */
export const generatePlanFromPrompt = async (description: string): Promise<GeneratedPlan> => {
  // Eigene Obergrenze statt der des KI-Modus: ein ganzer Plan ist laenger als
  // eine Port-Liste, und abgeschnittenes JSON ist nicht billiger, sondern
  // unbrauchbar.
  const text = await completeWithAI(PROMPT(description), [], { maxTokens: 16000 })
  const parsed = extractJson(text) as {
    devices?: unknown
    connections?: unknown
  }
  const rawDevices = Array.isArray(parsed.devices) ? (parsed.devices as RawDevice[]) : []
  const rawConns = Array.isArray(parsed.connections) ? (parsed.connections as RawConnection[]) : []
  const warnings: string[] = []

  // Geräte im Raster anlegen (4 Spalten).
  const COL_W = 300
  const ROW_H = 180
  const COLS = 4
  const equipment: EquipmentItem[] = []
  const byName = new Map<string, EquipmentItem>()
  const zonen: Record<string, string> = {}
  rawDevices.forEach((d, i) => {
    const name = typeof d.name === 'string' && d.name.trim() ? d.name.trim() : `Device ${i + 1}`
    const category = typeof d.category === 'string' && d.category.trim() ? d.category.trim() : 'Other'
    const inputs = asStringArray(d.inputs).map((n) => makePort(n, 'Custom'))
    const outputs = asStringArray(d.outputs).map((n) => makePort(n, 'Custom'))
    const item: EquipmentItem = {
      id: uuid(),
      name,
      category,
      inputs,
      outputs,
      x: (i % COLS) * COL_W + 80,
      y: Math.floor(i / COLS) * ROW_H + 80,
      width: 220,
      height: 60,
      ...(typeof d.id === 'string' && d.id.trim() ? { internalNumber: d.id.trim() } : {}),
      // Dieselbe Kennzeichnung wie beim AI-Port-Vorschlag (#650): diese Ports
      // hat ein Modell aus einer Beschreibung abgeleitet, nicht aus einem
      // Datenblatt. Ohne sie stuenden sie ununterscheidbar neben geplanten,
      // und Pruefung 18 bliebe still — hier sogar fuer einen ganzen Plan auf
      // einmal.
      //
      // SEIT E-1 (2026-09-08) tragen auch die KABEL sie. Hier stand, das sei
      // eine eigene Frage, weil „eine erfundene Verbindung womoeglich mehr als
      // eine Markierung wert" sei — und genau dieser Satz hat sie beantwortet:
      // Ein erfundener Port ist eine Behauptung ueber ein Geraet, eine
      // erfundene Verbindung eine ueber die ANLAGE. Sie geht in die
      // Kabelliste, die jemand mit ins Lager nimmt.
      ...(inputs.length > 0 || outputs.length > 0
        ? {
            specSource: {
              ...(inputs.length > 0
                ? {
                    inputs: {
                      value: `${inputs.length} In`,
                      source: AI_PLAN_SOURCE,
                    },
                  }
                : {}),
              ...(outputs.length > 0
                ? {
                    outputs: {
                      value: `${outputs.length} Out`,
                      source: AI_PLAN_SOURCE,
                    },
                  }
                : {}),
            },
          }
        : {}),
    }
    equipment.push(item)
    if (typeof d.zone === 'string' && d.zone.trim()) zonen[item.id] = d.zone.trim()
    // Erstes Vorkommen eines Namens gewinnt.
    if (!byName.has(name)) byName.set(name, item)
  })

  // Verbindungen mappen.
  const cables: Cable[] = []
  const findOrAddPort = (
    item: EquipmentItem,
    portName: string,
    side: 'inputs' | 'outputs',
    connector: ConnectorType,
  ): Port => {
    const existing = [...item.inputs, ...item.outputs].find((p) => p.name.toLowerCase() === portName.toLowerCase())
    if (existing) return existing
    const port = makePort(portName, connector)
    item[side].push(port)
    return port
  }

  for (const c of rawConns) {
    const fromName = typeof c.from === 'string' ? c.from.trim() : ''
    const toName = typeof c.to === 'string' ? c.to.trim() : ''
    const fromEq = byName.get(fromName)
    const toEq = byName.get(toName)
    if (!fromEq || !toEq) {
      warnings.push(
        format(tr('warn.planGen.skipped', 'Connection {von} → {nach} skipped (unknown device).'), {
          von: fromName || UNBEKANNT,
          nach: toName || UNBEKANNT,
        }),
      )
      continue
    }
    const connector = coerceConnector(c.connector)
    const fromPort = findOrAddPort(
      fromEq,
      typeof c.fromPort === 'string' && c.fromPort.trim() ? c.fromPort.trim() : 'Out',
      'outputs',
      connector,
    )
    const toPort = findOrAddPort(
      toEq,
      typeof c.toPort === 'string' && c.toPort.trim() ? c.toPort.trim() : 'In',
      'inputs',
      connector,
    )
    // CableType schließt DIN/DisplayPort/USB aus → auf 'Custom' abbilden.
    const cableType: CableType =
      connector === 'DIN' || connector === 'DisplayPort' || connector === 'USB' ? 'Custom' : connector
    cables.push({
      id: uuid(),
      name: `${fromEq.name} → ${toEq.name}`,
      // E-1 — die Verbindung als solche stammt vom Modell. Der Schluessel ist
      // `connection` und nicht etwa `length`: geraten ist hier, DASS es diese
      // Strecke gibt, nicht wie lang sie ist.
      specSource: {
        connection: {
          value: `${fromEq.name} → ${toEq.name}`,
          source: AI_PLAN_SOURCE,
        },
      },
      type: cableType,
      length: 0,
      color: '#64748b',
      fromEquipmentId: fromEq.id,
      fromPortId: fromPort.id,
      toEquipmentId: toEq.id,
      toPortId: toPort.id,
      notes: '',
    })
  }

  return { equipment, cables, warnings, ...(Object.keys(zonen).length ? { zonen } : {}) }
}
