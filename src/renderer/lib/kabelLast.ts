// Kabel als Last in der Traversenbilanz (#1409). Aus Kabeln, die an Geraeten
// haengen, die ein Raumobjekt darstellt, wird ein Gewicht je Objekt (`kabelKg`
// der Rigging-Rechnung). Das Kabelgewicht je Meter ist ein RICHTWERT je
// Steckertyp (Annahme, im Protokoll genannt); ohne Laenge oder ohne bekannten
// Typ zaehlt das Kabel nicht und die Summe bleibt „mindestens".
import type { Cable } from '../types/cable'
import type { RaumObjekt } from '../types/raum'

/** Typische Kabelgewichte in kg/m (Richtwerte fuer uebliche Kabel dieses Typs). */
export const KABEL_KG_PRO_M: Readonly<Record<string, number>> = {
  XLR: 0.07,
  BNC: 0.09,
  HDMI: 0.1,
  'Ethernet/RJ45': 0.05,
  Fiber: 0.04,
  'USB-C': 0.05,
}

export const KABEL_LAST_ANNAHME = 'Kabelgewicht je Meter nach Steckertyp als Richtwert (XLR 0,07, BNC 0,09, HDMI 0,10, RJ45 0,05, Fiber 0,04 kg/m); Kabel zwischen zwei Objekten je zur Haelfte.'

export interface KabelLast {
  /** kg je Raumobjekt-Id (nur Objekte mit Geraet am Kabel). */
  kabelKg: Record<string, number>
  /** Kabel, deren Gewicht nicht zu bestimmen war (keine Laenge oder unbekannter Typ). */
  ohneGewicht: number
}

export function kabelLast(objekte: readonly RaumObjekt[], cables: readonly Cable[]): KabelLast {
  const objektVon = new Map<string, string>()
  for (const o of objekte) if (o.equipmentId && !objektVon.has(o.equipmentId)) objektVon.set(o.equipmentId, o.id)
  const kabelKg: Record<string, number> = {}
  let ohneGewicht = 0
  for (const c of cables) {
    const a = objektVon.get(c.fromEquipmentId)
    const b = objektVon.get(c.toEquipmentId)
    if (!a && !b) continue
    const proM = KABEL_KG_PRO_M[c.type]
    if (proM === undefined || !(typeof c.length === 'number' && c.length > 0)) { ohneGewicht += 1; continue }
    const kg = proM * c.length
    const enden = [a, b].filter((x): x is string => !!x)
    for (const id of enden) kabelKg[id] = Number(((kabelKg[id] ?? 0) + kg / (a && b ? 2 : 1)).toFixed(4))
  }
  return { kabelKg, ohneGewicht }
}
