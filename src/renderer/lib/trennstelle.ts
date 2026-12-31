import type { Cable, CableWaypoint } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import { aufWeg } from './wegpunktEinfuegen'

// Prüfprotokolle, feste Trassen und belegte Adern lassen sich nicht
// eindeutig auf zwei neue Strecken verteilen. Keine Daten still verwerfen.
export function teilbar(c: Cable) {
  return !(c.wireless || c.offPage || c.isTieLine || c.kabelwegId || c.hausStreckeId || c.hausKette?.length ||
    c.anschlussId || c.netboxId != null || c.qrId || c.graphmlEdgeId || c.fuehrung3d?.length ||
    c.ausstattung?.length || c.installStatus || c.testResult || c.adernPruefung || c.belegung ||
    c.needsConverter || c.terminationFrom || c.terminationTo || c.steckerVon || c.steckerNach)
}

export function trennstelle(c: Cable, klick: CableWaypoint, weg: CableWaypoint[] | undefined,
  name: string, meter: number | undefined, id: string, zweitesId: string) {
  if (!teilbar(c) || !name.trim() || !Number.isFinite(klick.x) || !Number.isFinite(klick.y)) return
  const gesamt = c.length ?? 0
  if (gesamt > 0 && (meter === undefined || !Number.isFinite(meter) || meter <= 0 || meter >= gesamt)) return
  const pfad = weg && weg.length >= 2 ? weg : undefined
  const schnitt = pfad ? aufWeg(pfad, klick) : undefined
  const punkt = schnitt?.punkt ?? klick
  const vorher: CableWaypoint[] = []
  const nachher: CableWaypoint[] = []
  for (const w of c.waypoints ?? []) {
    if (Math.hypot(w.x - punkt.x, w.y - punkt.y) < 1) continue
    if (pfad && schnitt && aufWeg(pfad, w).s > schnitt.s) nachher.push(w)
    else vorher.push(w)
  }
  const port = { type: 'port', connectorType: c.type, standard: c.standard }
  const geraet: EquipmentItem = {
    id, name: name.trim(), category: 'Patch Panels', isPatchPanel: true,
    x: punkt.x - 80, y: punkt.y - 42, width: 160, height: 84,
    inputs: [{ ...port, id: id + '-in', name: 'IN', direction: 'in' }],
    outputs: [{ ...port, id: id + '-out', name: 'OUT', direction: 'out' }],
  }
  const vor: Cable = {
    ...c, toEquipmentId: id, toPortId: geraet.inputs[0].id, faserNach: undefined,
    length: gesamt > 0 ? meter : c.length, lengthDerivedFrom: undefined, waypoints: vorher,
  }
  const nach: Cable = {
    ...c, id: zweitesId, fromEquipmentId: id, fromPortId: geraet.outputs[0].id, faserVon: undefined,
    length: gesamt > 0 && meter !== undefined ? Number((gesamt - meter).toPrecision(12)) : c.length,
    lengthDerivedFrom: undefined, waypoints: nachher, cableNumber: undefined, notes: '',
  }
  return { geraet, vor, nach }
}
