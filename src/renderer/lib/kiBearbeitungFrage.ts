// #1384 — KI-Modus: eine Anweisung an den OFFENEN Plan („lege alle Kabel von
// X zu Y den Weg des markierten Kabels entlang") in Bearbeitungen uebersetzen.
//
// Das Modell bekommt einen knappen Plan (Geraete mit Ports, Kabel mit Enden,
// je mit Kurzzeichen) und die Auswahl, und antwortet mit derselben
// Bearbeitungsliste, die MCP `edit_plan` nimmt. Ohne Websuche: gefragt ist
// der Plan, und Suchen sind das, was eine Abfrage teuer macht (aiModus.ts).
//
// Will der Mensch neue Geraete, antwortet das Modell `newDevices: true`, und
// der Dialog nimmt den bisherigen Weg (Plan aus Beschreibung erzeugen).
import { completeWithAI } from './aiSuggestions'
import type { CablePlannerProject } from '../types/project'
import type { Auswahl } from './planBearbeitung'
import { portDisplayLabel } from './portLabel'

const kurz = (id: string) => `@${id.slice(0, 8)}`

export const bearbeitungsKontext = (
  plan: Pick<CablePlannerProject, 'equipment' | 'cables'>,
  auswahl: Auswahl,
): string => {
  const byId = new Map(plan.equipment.map((e) => [e.id, e]))
  const port = (eqId: string, pId: string) => {
    const e = byId.get(eqId)
    const p = e && [...e.inputs, ...e.outputs].find((x) => x.id === pId)
    return `${e ? kurz(e.id) : '?'} ${p ? portDisplayLabel(p) : '?'}`
  }
  const geraete = plan.equipment.map(
    (e) =>
      `${kurz(e.id)} | ${e.name} | at ${Math.round(e.x)},${Math.round(e.y)} | in: ${e.inputs.map(portDisplayLabel).join(', ') || '-'} | out: ${e.outputs.map(portDisplayLabel).join(', ') || '-'}`,
  )
  const kabel = plan.cables.map(
    (c) => `${kurz(c.id)} | ${c.cableNumber || c.name || '-'} | ${port(c.fromEquipmentId, c.fromPortId)} -> ${port(c.toEquipmentId, c.toPortId)}`,
  )
  const gewaehlt = [
    auswahl.geraetId ? `device ${kurz(auswahl.geraetId)}` : '',
    ...auswahl.kabelIds.map((id, i) => `cable ${kurz(id)}${i === 0 && auswahl.kabelIds.length > 1 ? ' (lead)' : ''}`),
  ].filter(Boolean)
  return [
    `DEVICES (${geraete.length}) — ref | name | position | ports:`,
    ...geraete,
    '',
    `CABLES (${kabel.length}) — ref | number | from -> to:`,
    ...kabel,
    '',
    `SELECTED ON THE CANVAS: ${gewaehlt.join(', ') || 'nothing'}`,
  ].join('\n')
}

export const BEARBEITUNG_PROMPT = (kontext: string, anweisung: string): string => `You edit an existing AV cable plan.

PLAN (refer to devices and cables by their @ref, or "selected" for the canvas selection):
${kontext}

INSTRUCTION:
${anweisung.trim()}

Respond with ONLY valid JSON: {"edits": [...], "newDevices": false}
Edit ops:
- {"op":"route_along","leadCable":ref,"cables"?:[ref],"from"?:deviceRef,"to"?:deviceRef,"offset"?:px} lays cables parallel along the lead cable's path. Without "cables": every cable from "from" to "to" (default: the lead cable's devices). offset default 8 px = "slightly apart".
- {"op":"reconnect","cable":ref,"end":"from"|"to","device":ref,"port":portName}
- {"op":"move_device","device":ref,"x"?:n,"y"?:n,"dx"?:n,"dy"?:n}
- {"op":"rename_device","device":ref,"name":text}
- {"op":"delete_cable","cable":ref}
- {"op":"add_cable","from":ref,"fromPort":portName,"to":ref,"toPort":portName}
- {"op":"set_zone","device":ref,"zone":zoneName} moves a device into a zone (room frame) that exists in the plan
- {"op":"set_own_id","device":ref,"id":text} sets the device's own ID
"this cable", "the marked cable" and similar mean "selected". If the instruction needs devices that are not in the plan,
answer {"edits": [], "newDevices": true}. Never invent refs.`

export interface BearbeitungsAntwort {
  edits: unknown[]
  newDevices: boolean
}

export const leseBearbeitungsAntwort = (roh: string): BearbeitungsAntwort => {
  const json = roh.slice(roh.indexOf('{'), roh.lastIndexOf('}') + 1)
  const o = JSON.parse(json) as { edits?: unknown; newDevices?: unknown }
  return { edits: Array.isArray(o.edits) ? o.edits : [], newDevices: o.newDevices === true }
}

export const frageBearbeitung = async (
  plan: Pick<CablePlannerProject, 'equipment' | 'cables'>,
  auswahl: Auswahl,
  anweisung: string,
): Promise<BearbeitungsAntwort> =>
  leseBearbeitungsAntwort(await completeWithAI(BEARBEITUNG_PROMPT(bearbeitungsKontext(plan, auswahl), anweisung), [], { webSearch: false }))
