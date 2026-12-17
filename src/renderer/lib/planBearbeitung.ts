// ───────────────────────────────────────────────────────────────────────────
// #1384 — einen BESTEHENDEN Plan mit der KI bearbeiten.
//
// Leitbeispiel (Lars, 01.12.2026): „Lege alle Kabel von Gerät X zu Gerät Y
// den Weg von diesem markierten Kabel entlang, leicht versetzt."
//
// Das Modell (KI-Modus in der App oder ein MCP-Client) beschreibt, WAS es
// aendern will, als Liste von `Bearbeitung`en. Diese Datei rechnet daraus
// einen Vorschlag — eine Zeile je Aenderung plus die abgelehnten Wuensche
// mit Grund — und wendet ihn erst an, wenn der Mensch zugestimmt hat. Der
// Aufrufer klammert das Anwenden in EINEN Undo-Schritt.
//
// „dieses markierte Kabel" ist `selected`: jede Kabel- und Geraeteangabe
// darf so heissen und meint die Auswahl auf der Zeichenflaeche. So muss das
// Modell keine Id raten, die der Mensch nie gesehen hat.
//
// Beim Anwenden wird NEU gerechnet, nicht der Vorschlag von vorhin
// abgespielt: zwischen Vorschlag und Zustimmung kann der Mensch weiter
// gearbeitet haben, und ein Weg, der fuer die alte Geraeteposition gerechnet
// wurde, waere jetzt falsch.
//
// Was nicht geht: Geraete loeschen (wie beim MCP-Schreibweg, siehe
// mcpSchreiben.ts) und Schalten.
// ───────────────────────────────────────────────────────────────────────────
import type { CablePlannerProject } from '../types/project'
import type { Cable } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import { findeGeraet, findePort } from './mcpAufloesen'
import { cablesEndingAt } from './portOccupancy'
import { portDisplayLabel } from './portLabel'
import { BUENDEL_ABSTAND, buendelWegeAusProjekt, type Punkt } from './kabelBuendel'
import { fuehreSchreibwerkzeugAus, type Aktionen } from './mcpSchreiben'
import type { Raster } from './raster'
import { format, tr } from './i18n'

/** Was auf der Zeichenflaeche ausgewaehlt ist. */
export interface Auswahl {
  geraetId?: string
  /** Erstes = Leitkabel (wie beim Buendeln, #1308). */
  kabelIds: string[]
}

export const auswahlAus = (s: {
  selectedEquipmentId?: string
  selectedCableId?: string
  kabelAuswahl?: string[]
}): Auswahl => ({
  geraetId: s.selectedEquipmentId,
  kabelIds: s.kabelAuswahl?.length ? [...s.kabelAuswahl] : s.selectedCableId ? [s.selectedCableId] : [],
})

export type Bearbeitung =
  | { op: 'route_along'; leadCable: string; cables?: string[]; from?: string; to?: string; offset?: number }
  | { op: 'reconnect'; cable: string; end: 'from' | 'to'; device: string; port: string }
  | { op: 'move_device'; device: string; x?: number; y?: number; dx?: number; dy?: number }
  | { op: 'rename_device'; device: string; name: string }
  | { op: 'delete_cable'; cable: string }
  | { op: 'add_cable'; from: string; fromPort: string; to: string; toPort: string; type?: string; length?: number }
  | { op: 'set_zone'; device: string; zone: string }
  | { op: 'set_own_id'; device: string; id: string }

export const BEARBEITUNG_OPS = ['route_along', 'reconnect', 'move_device', 'rename_device', 'delete_cable', 'add_cable', 'set_zone', 'set_own_id'] as const

/** Hoechstens so viele Bearbeitungen je Vorschlag. */
export const BEARBEITUNG_MAX = 200

type Schritt =
  | { art: 'wege'; wege: Map<string, Punkt[]> }
  | { art: 'umstecken'; kabelId: string; ende: 'source' | 'target'; geraetId: string; portId: string }
  | { art: 'geraet'; id: string; patch: Partial<Pick<EquipmentItem, 'x' | 'y' | 'name' | 'internalNumber'>> }
  | { art: 'loeschen'; kabelId: string }
  | { art: 'neu'; args: Record<string, unknown> }

export interface Aenderung {
  /** Die Zeile, die der Mensch bestaetigt. */
  text: string
  schritt: Schritt
}

export interface Vorschlag {
  aenderungen: Aenderung[]
  /** Wuensche, die nicht gingen — mit Grund, damit das Modell nicht raet. */
  abgelehnt: string[]
  /** Hinweise zu Aenderungen, die trotzdem gehen. */
  hinweise: string[]
}

type Plan = Pick<CablePlannerProject, 'cables' | 'equipment' | 'intercom'> & Partial<Pick<CablePlannerProject, 'locations'>>

const SELECTED = 'selected'

const kabelName = (c: Cable) => c.cableNumber || c.name || c.id.slice(0, 8)

const portName = (e: EquipmentItem | undefined, id: string) => {
  const p = e ? [...e.inputs, ...e.outputs].find((x) => x.id === id) : undefined
  return p ? portDisplayLabel(p) : id
}

const ende = (plan: Plan, geraetId: string, portId: string) => {
  const e = plan.equipment.find((x) => x.id === geraetId)
  return `${e?.name ?? '?'} › ${portName(e, portId)}`
}

const kabelText = (plan: Plan, c: Cable) =>
  `${kabelName(c)} (${ende(plan, c.fromEquipmentId, c.fromPortId)} → ${ende(plan, c.toEquipmentId, c.toPortId)})`

/** `@1a2b3c4d` ist das Kurzzeichen, das der KI-Kontext verwendet. */
const passtKurz = (id: string, ref: string) => ref.startsWith('@') && ref.length > 4 && id.startsWith(ref.slice(1))

const findeKabel = (plan: Plan, ref: unknown, auswahl: Auswahl): { ok: true; wert: Cable } | { ok: false; fehler: string } => {
  const r = typeof ref === 'string' ? ref.trim() : ''
  if (r === SELECTED) {
    const c = plan.cables.find((k) => k.id === auswahl.kabelIds[0])
    return c ? { ok: true, wert: c } : { ok: false, fehler: tr('kiEdit.noSelectedCable', 'No cable is selected on the canvas.') }
  }
  const treffer = plan.cables.filter((c) => c.id === r || passtKurz(c.id, r) || c.cableNumber === r || c.name === r)
  if (treffer.length === 1) return { ok: true, wert: treffer[0] }
  return {
    ok: false,
    fehler: treffer.length
      ? format(tr('kiEdit.cableAmbiguous', '"{ref}" names {n} cables - use the id.'), { ref: r, n: treffer.length })
      : format(tr('kiEdit.noCable', 'No cable "{ref}".'), { ref: r }),
  }
}

const findeGeraetMitAuswahl = (plan: Plan, ref: unknown, auswahl: Auswahl) => {
  const r = typeof ref === 'string' ? ref.trim() : ''
  if (r === SELECTED) {
    const e = plan.equipment.find((x) => x.id === auswahl.geraetId)
    return e
      ? ({ ok: true, wert: e } as const)
      : ({ ok: false, fehler: tr('kiEdit.noSelectedDevice', 'No device is selected on the canvas.') } as const)
  }
  const kurz = plan.equipment.filter((e) => passtKurz(e.id, r))
  if (kurz.length === 1) return { ok: true, wert: kurz[0] } as const
  return findeGeraet(plan as CablePlannerProject, r)
}

const zahl = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/**
 * Den Vorschlag rechnen. Rein: aendert nichts. Jede Bearbeitung sieht den
 * Plan so, wie die vorigen ihn hinterlassen — erst ein Kabel loeschen, dann
 * auf den frei gewordenen Eingang stecken, geht in einem Vorschlag.
 */
export const planeBearbeitung = (
  projekt: Plan,
  bearbeitungen: readonly unknown[],
  raster: Raster,
  auswahl: Auswahl = { kabelIds: [] },
): Vorschlag => {
  let plan: Plan = { cables: projekt.cables, equipment: projekt.equipment, intercom: projekt.intercom, locations: projekt.locations }
  const aenderungen: Aenderung[] = []
  const abgelehnt: string[] = []
  const hinweise: string[] = []
  const nein = (i: number, grund: string) => abgelehnt.push(`#${i + 1}: ${grund}`)

  bearbeitungen.slice(0, BEARBEITUNG_MAX).forEach((roh, i) => {
    const b = (roh ?? {}) as Record<string, unknown>
    switch (b.op) {
      case 'route_along': {
        const leit = findeKabel(plan, b.leadCable, auswahl)
        if (!leit.ok) return nein(i, leit.fehler)
        let ids: string[]
        if (Array.isArray(b.cables) && b.cables.length > 0) {
          ids = []
          for (const ref of b.cables) {
            if (ref === SELECTED) {
              ids.push(...auswahl.kabelIds)
              continue
            }
            const k = findeKabel(plan, ref, auswahl)
            if (k.ok) ids.push(k.wert.id)
            else nein(i, k.fehler)
          }
        } else {
          // Ohne Liste: alle Kabel derselben Richtung zwischen den beiden
          // Geraeten — vorgegeben sind die Enden des Leitkabels.
          const von = b.from === undefined ? { ok: true as const, wert: plan.equipment.find((e) => e.id === leit.wert.fromEquipmentId)! } : findeGeraetMitAuswahl(plan, b.from, auswahl)
          const nach = b.to === undefined ? { ok: true as const, wert: plan.equipment.find((e) => e.id === leit.wert.toEquipmentId)! } : findeGeraetMitAuswahl(plan, b.to, auswahl)
          if (!von.ok || !von.wert) return nein(i, von.ok ? tr('kiEdit.noDevice', 'Device missing.') : von.fehler)
          if (!nach.ok || !nach.wert) return nein(i, nach.ok ? tr('kiEdit.noDevice', 'Device missing.') : nach.fehler)
          ids = plan.cables
            .filter((c) => c.fromEquipmentId === von.wert.id && c.toEquipmentId === nach.wert.id)
            .map((c) => c.id)
          const rueck = plan.cables.filter((c) => c.fromEquipmentId === nach.wert.id && c.toEquipmentId === von.wert.id).length
          if (rueck) {
            hinweise.push(
              format(tr('kiEdit.reverseSkipped', '{n} cables run the other way ({to} → {from}) and are left as they are.'), {
                n: rueck,
                from: von.wert.name,
                to: nach.wert.name,
              }),
            )
          }
        }
        const andere = [...new Set(ids)].filter((id) => id !== leit.wert.id)
        if (andere.length === 0) return nein(i, format(tr('kiEdit.nothingToBundle', 'No other cable to lay along {lead}.'), { lead: kabelName(leit.wert) }))
        const abstand = Math.min(100, Math.max(2, zahl(b.offset) ?? BUENDEL_ABSTAND))
        const { wege, uebersprungen } = buendelWegeAusProjekt(plan, leit.wert.id, andere, raster, abstand)
        for (const id of uebersprungen) {
          const c = plan.cables.find((k) => k.id === id)
          nein(i, format(tr('kiEdit.bundleSkipped', '{cable}: device or port missing, not routed.'), { cable: c ? kabelName(c) : id }))
        }
        if (wege.size === 0) return
        if (!leit.wert.waypoints?.length) {
          hinweise.push(
            format(tr('kiEdit.leadStraight', '{lead} has no drawn path of its own; the cables follow a straight line between its ends.'), {
              lead: kabelName(leit.wert),
            }),
          )
        }
        const namen = [...wege.keys()]
          .filter((id) => id !== leit.wert.id)
          .map((id) => kabelName(plan.cables.find((c) => c.id === id)!))
        aenderungen.push({
          text: format(tr('kiEdit.line.route', 'Lay {n} cables along {lead}, {gap} px apart: {names}'), {
            n: namen.length,
            lead: kabelName(leit.wert),
            gap: abstand,
            names: namen.join(', '),
          }),
          schritt: { art: 'wege', wege },
        })
        plan = { ...plan, cables: plan.cables.map((c) => (wege.has(c.id) ? { ...c, routing: 'orthogonal', waypoints: wege.get(c.id) } : c)) }
        return
      }

      case 'reconnect': {
        const k = findeKabel(plan, b.cable, auswahl)
        if (!k.ok) return nein(i, k.fehler)
        const seite = b.end === 'from' ? 'from' : b.end === 'to' ? 'to' : null
        if (!seite) return nein(i, tr('kiEdit.endMissing', 'Say which end: "from" (output) or "to" (input).'))
        const g = findeGeraetMitAuswahl(plan, b.device, auswahl)
        if (!g.ok) return nein(i, g.fehler)
        const p = findePort(g.wert, b.port, seite)
        if (!p.ok) return nein(i, p.fehler)
        const richtig = p.wert.port.direction === 'bidirectional' || p.wert.richtung === (seite === 'from' ? 'out' : 'in')
        if (!richtig) {
          return nein(
            i,
            format(
              seite === 'to'
                ? tr('kiEdit.needsInput', '{port} is an output - the receiving end needs an input.')
                : tr('kiEdit.needsOutput', '{port} is an input - the sending end needs an output.'),
              { port: `${g.wert.name} › ${portDisplayLabel(p.wert.port)}` },
            ),
          )
        }
        const altG = seite === 'from' ? k.wert.fromEquipmentId : k.wert.toEquipmentId
        const altP = seite === 'from' ? k.wert.fromPortId : k.wert.toPortId
        if (altG === g.wert.id && altP === p.wert.port.id) return nein(i, format(tr('kiEdit.alreadyThere', '{cable} is already plugged in there.'), { cable: kabelName(k.wert) }))
        if (seite === 'to') {
          const belegt = cablesEndingAt(plan.cables, { equipmentId: g.wert.id, portId: p.wert.port.id }, k.wert.id)
          if (belegt.length) {
            return nein(
              i,
              format(tr('kiEdit.occupied', '{port} is taken by {cable} - remove or reconnect that cable first.'), {
                port: `${g.wert.name} › ${portDisplayLabel(p.wert.port)}`,
                cable: kabelName(belegt[0]),
              }),
            )
          }
        }
        aenderungen.push({
          text: format(tr('kiEdit.line.reconnect', 'Reconnect {cable}: {old} → {new}'), {
            cable: kabelName(k.wert),
            old: ende(plan, altG, altP),
            new: `${g.wert.name} › ${portDisplayLabel(p.wert.port)}`,
          }),
          schritt: { art: 'umstecken', kabelId: k.wert.id, ende: seite === 'from' ? 'source' : 'target', geraetId: g.wert.id, portId: p.wert.port.id },
        })
        plan = {
          ...plan,
          cables: plan.cables.map((c) =>
            c.id !== k.wert.id
              ? c
              : seite === 'from'
                ? { ...c, fromEquipmentId: g.wert.id, fromPortId: p.wert.port.id }
                : { ...c, toEquipmentId: g.wert.id, toPortId: p.wert.port.id },
          ),
        }
        return
      }

      case 'move_device': {
        const g = findeGeraetMitAuswahl(plan, b.device, auswahl)
        if (!g.ok) return nein(i, g.fehler)
        const x = zahl(b.x) ?? g.wert.x + (zahl(b.dx) ?? 0)
        const y = zahl(b.y) ?? g.wert.y + (zahl(b.dy) ?? 0)
        if (x === g.wert.x && y === g.wert.y) return nein(i, format(tr('kiEdit.notMoved', '{device}: no new position given.'), { device: g.wert.name }))
        const patch = { x: Math.round(x), y: Math.round(y) }
        aenderungen.push({
          text: format(tr('kiEdit.line.move', 'Move {device} from ({x0}, {y0}) to ({x}, {y})'), {
            device: g.wert.name,
            x0: Math.round(g.wert.x),
            y0: Math.round(g.wert.y),
            ...patch,
          }),
          schritt: { art: 'geraet', id: g.wert.id, patch },
        })
        plan = { ...plan, equipment: plan.equipment.map((e) => (e.id === g.wert.id ? { ...e, ...patch } : e)) }
        return
      }

      case 'rename_device': {
        const g = findeGeraetMitAuswahl(plan, b.device, auswahl)
        if (!g.ok) return nein(i, g.fehler)
        const name = typeof b.name === 'string' ? b.name.trim() : ''
        if (!name) return nein(i, tr('kiEdit.emptyName', 'A device needs a name.'))
        if (name === g.wert.name) return nein(i, format(tr('kiEdit.sameName', '{device} already has that name.'), { device: name }))
        aenderungen.push({
          text: format(tr('kiEdit.line.rename', 'Rename "{old}" to "{new}"'), { old: g.wert.name, new: name }),
          schritt: { art: 'geraet', id: g.wert.id, patch: { name } },
        })
        plan = { ...plan, equipment: plan.equipment.map((e) => (e.id === g.wert.id ? { ...e, name } : e)) }
        return
      }

      case 'delete_cable': {
        const k = findeKabel(plan, b.cable, auswahl)
        if (!k.ok) return nein(i, k.fehler)
        aenderungen.push({
          text: format(tr('kiEdit.line.delete', 'Remove cable {cable}'), { cable: kabelText(plan, k.wert) }),
          schritt: { art: 'loeschen', kabelId: k.wert.id },
        })
        plan = { ...plan, cables: plan.cables.filter((c) => c.id !== k.wert.id) }
        return
      }

      case 'add_cable': {
        const von = findeGeraetMitAuswahl(plan, b.from, auswahl)
        if (!von.ok) return nein(i, von.fehler)
        const nach = findeGeraetMitAuswahl(plan, b.to, auswahl)
        if (!nach.ok) return nein(i, nach.fehler)
        const pv = findePort(von.wert, b.fromPort, 'from')
        if (!pv.ok) return nein(i, pv.fehler)
        const pn = findePort(nach.wert, b.toPort, 'to')
        if (!pn.ok) return nein(i, pn.fehler)
        const belegt = cablesEndingAt(plan.cables, { equipmentId: nach.wert.id, portId: pn.wert.port.id })
        if (belegt.length) {
          return nein(
            i,
            format(tr('kiEdit.occupied', '{port} is taken by {cable} - remove or reconnect that cable first.'), {
              port: `${nach.wert.name} › ${portDisplayLabel(pn.wert.port)}`,
              cable: kabelName(belegt[0]),
            }),
          )
        }
        const args: Record<string, unknown> = {
          fromDeviceId: von.wert.id,
          fromPortId: pv.wert.port.id,
          toDeviceId: nach.wert.id,
          toPortId: pn.wert.port.id,
        }
        if (typeof b.type === 'string' && b.type) args.type = b.type
        if (zahl(b.length) !== undefined) args.length = b.length
        aenderungen.push({
          text: format(tr('kiEdit.line.add', 'Add cable {from} → {to}'), {
            from: `${von.wert.name} › ${portDisplayLabel(pv.wert.port)}`,
            to: `${nach.wert.name} › ${portDisplayLabel(pn.wert.port)}`,
          }),
          schritt: { art: 'neu', args },
        })
        plan = {
          ...plan,
          cables: [
            ...plan.cables,
            { id: `neu-${i}`, name: '', type: 'Custom', fromEquipmentId: von.wert.id, fromPortId: pv.wert.port.id, toEquipmentId: nach.wert.id, toPortId: pn.wert.port.id } as Cable,
          ],
        }
        return
      }

      case 'set_zone': {
        const g = findeGeraetMitAuswahl(plan, b.device, auswahl)
        if (!g.ok) return nein(i, g.fehler)
        const name = typeof b.zone === 'string' ? b.zone.trim() : ''
        const rahmen = (plan.locations ?? []).filter((l) => l.name.trim().toLowerCase() === name.toLowerCase())
        if (!name || rahmen.length === 0) {
          return nein(i, format(tr('kiEdit.noZone', 'No zone "{zone}" in the plan.'), { zone: name }))
        }
        if (rahmen.length > 1) return nein(i, format(tr('kiEdit.zoneAmbiguous', '"{zone}" names {n} zones.'), { zone: name, n: rahmen.length }))
        const z = rahmen[0]
        const mx = g.wert.x + (g.wert.width ?? 0) / 2
        const my = g.wert.y + (g.wert.height ?? 0) / 2
        if (mx >= z.x && mx <= z.x + z.width && my >= z.y && my <= z.y + z.height) {
          return nein(i, format(tr('kiEdit.alreadyInZone', '{device} is already in zone {zone}.'), { device: g.wert.name, zone: z.name }))
        }
        const patch = { x: Math.round(z.x + 24), y: Math.round(z.y + 48) }
        aenderungen.push({
          text: format(tr('kiEdit.line.zone', 'Move {device} into zone {zone}'), { device: g.wert.name, zone: z.name }),
          schritt: { art: 'geraet', id: g.wert.id, patch },
        })
        plan = { ...plan, equipment: plan.equipment.map((e) => (e.id === g.wert.id ? { ...e, ...patch } : e)) }
        return
      }

      case 'set_own_id': {
        const g = findeGeraetMitAuswahl(plan, b.device, auswahl)
        if (!g.ok) return nein(i, g.fehler)
        const kennung = typeof b.id === 'string' ? b.id.trim() : ''
        if (!kennung) return nein(i, tr('kiEdit.emptyOwnId', 'An own ID must not be empty.'))
        if (kennung === g.wert.internalNumber) return nein(i, format(tr('kiEdit.sameOwnId', '{device} already has that ID.'), { device: g.wert.name }))
        const doppelt = plan.equipment.find((e) => e.id !== g.wert.id && e.internalNumber?.trim().toLowerCase() === kennung.toLowerCase())
        if (doppelt) {
          hinweise.push(format(tr('kiEdit.ownIdTwice', 'ID "{id}" is also used by {device}.'), { id: kennung, device: doppelt.name }))
        }
        aenderungen.push({
          text: format(tr('kiEdit.line.ownId', 'Set ID of {device} to "{id}"'), { device: g.wert.name, id: kennung }),
          schritt: { art: 'geraet', id: g.wert.id, patch: { internalNumber: kennung } },
        })
        plan = { ...plan, equipment: plan.equipment.map((e) => (e.id === g.wert.id ? { ...e, internalNumber: kennung } : e)) }
        return
      }

      default:
        return nein(i, format(tr('kiEdit.unknownOp', 'Unknown op "{op}". Known: {ops}.'), { op: String(b.op), ops: BEARBEITUNG_OPS.join(', ') }))
    }
  })
  if (bearbeitungen.length > BEARBEITUNG_MAX) abgelehnt.push(`> ${BEARBEITUNG_MAX}: ${tr('kiEdit.tooMany', 'too many edits in one proposal; split them.')}`)
  return { aenderungen, abgelehnt, hinweise }
}

/** Die Store-Aktionen, die das Anwenden braucht — dieselben wie die Oberflaeche. */
export interface BearbeitungsAktionen extends Aktionen {
  buendleKabel: (byId: Map<string, Cable['waypoints']>) => void
  reconnectCable: (cableId: string, endpoint: 'source' | 'target', equipmentId: string, portId: string) => void
}

/**
 * Den Vorschlag gegen den Plan von JETZT neu rechnen und anwenden. Den
 * Undo-Schritt klammert der Aufrufer (`projectHistory.transact`).
 */
export const wendeBearbeitungAn = (
  bearbeitungen: readonly unknown[],
  raster: Raster,
  auswahl: Auswahl,
  aktionen: BearbeitungsAktionen,
): Vorschlag => {
  const v = planeBearbeitung(aktionen.aktuell(), bearbeitungen, raster, auswahl)
  for (const { schritt } of v.aenderungen) {
    switch (schritt.art) {
      case 'wege':
        aktionen.buendleKabel(schritt.wege)
        break
      case 'umstecken':
        aktionen.reconnectCable(schritt.kabelId, schritt.ende, schritt.geraetId, schritt.portId)
        break
      case 'geraet':
        aktionen.updateEquipment(schritt.id, schritt.patch)
        break
      case 'loeschen':
        aktionen.deleteCable(schritt.kabelId)
        break
      case 'neu': {
        const r = fuehreSchreibwerkzeugAus(aktionen.aktuell(), aktionen, 'connect_ports', schritt.args)
        if (!r.ok) v.abgelehnt.push(r.text)
        break
      }
    }
  }
  return v
}

/** Die Auswahl in Worten und Ids — fuer das Modell. */
export const beschreibeAuswahl = (plan: Plan, auswahl: Auswahl) => {
  const geraet = plan.equipment.find((e) => e.id === auswahl.geraetId)
  const kabel = auswahl.kabelIds
    .map((id) => plan.cables.find((c) => c.id === id))
    .filter((c): c is Cable => !!c)
    .map((c) => ({
      cableId: c.id,
      label: kabelName(c),
      from: ende(plan, c.fromEquipmentId, c.fromPortId),
      to: ende(plan, c.toEquipmentId, c.toPortId),
      fromDeviceId: c.fromEquipmentId,
      toDeviceId: c.toEquipmentId,
      hasPath: !!c.waypoints?.length,
    }))
  return {
    device: geraet ? { deviceId: geraet.id, name: geraet.name, x: geraet.x, y: geraet.y } : null,
    cables: kabel,
  }
}
