// Waermelast und Materialbedarf je Rack (#1467).
//
// Die Rackbelegung wird nie gespeichert, sondern aus dem Geraetebestand
// abgeleitet (`rackInstanceId` am Geraet). Wer ein Geraet in ein anderes Rack
// verschiebt, aendert nur dieses Feld; Summen, Hinweise und Export folgen
// automatisch, weil alle Ansichten dieselbe Funktion nutzen.
import type { Cable } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import type { CsvTable } from './csv'
import { wattsWithSource } from './equipmentSelectors'

/** 1 W Verlustleistung = 3,412 BTU/h. */
export const BTU_PRO_WATT = 3.412
export const wattZuBtu = (w: number): number => Math.round(w * BTU_PRO_WATT)

export interface RackBilanz {
  rackId: string
  label: string
  geraete: number
  watts: number
  btu: number
  /** Geraete ohne Leistungsangabe (zaehlen als 0 W, sind aber nicht "kalt"). */
  ohneAngabe: number
  /** Geraete, deren Wert aus V x A errechnet ist (Schaetzung). */
  geschaetzt: number
  kabelAnzahl: number
  kabelMeter: number
  /** Kabel mit mindestens einem Ende ausserhalb des Racks. */
  kabelExtern: number
  kostenEUR: number
  /** Geraete ohne Preis. */
  ohnePreis: number
}

/** Je Rack eine Bilanz, nach Label sortiert. Geraete ohne Rack fehlen. */
export function rackBilanzen(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
): RackBilanz[] {
  const map = new Map<string, RackBilanz>()
  const rackVon = new Map<string, string>()
  for (const e of equipment) {
    const id = e.rackInstanceId
    if (!id) continue
    rackVon.set(e.id, id)
    let b = map.get(id)
    if (!b) {
      b = {
        rackId: id, label: 'Rack', geraete: 0, watts: 0, btu: 0, ohneAngabe: 0, geschaetzt: 0,
        kabelAnzahl: 0, kabelMeter: 0, kabelExtern: 0, kostenEUR: 0, ohnePreis: 0,
      }
      map.set(id, b)
    }
    if (e.rackInstanceLabel && b.label === 'Rack') b.label = e.rackInstanceLabel
    const w = wattsWithSource(e)
    b.geraete += 1
    b.watts += w.watts
    if (w.source === 'none') b.ohneAngabe += 1
    if (w.source === 'derived') b.geschaetzt += 1
    if (typeof e.priceEUR === 'number') b.kostenEUR += e.priceEUR
    else b.ohnePreis += 1
  }
  for (const c of cables) {
    const a = rackVon.get(c.fromEquipmentId)
    const z = rackVon.get(c.toEquipmentId)
    for (const id of new Set([a, z])) {
      if (!id) continue
      const b = map.get(id)!
      b.kabelAnzahl += 1
      b.kabelMeter += c.length ?? 0
      if (a !== z) b.kabelExtern += 1
    }
  }
  for (const b of map.values()) b.btu = wattZuBtu(b.watts)
  return [...map.values()].sort((x, y) => x.label.localeCompare(y.label) || x.rackId.localeCompare(y.rackId))
}

/** Kurzer Hinweis auf unsichere Werte, leer wenn alles belegt ist. */
export function bilanzHinweis(b: RackBilanz): string[] {
  const out: string[] = []
  if (b.ohneAngabe > 0) out.push(`${b.ohneAngabe} ohne Leistungsangabe`)
  if (b.geschaetzt > 0) out.push(`${b.geschaetzt} aus V x A geschaetzt`)
  return out
}

/** Strombedarf, Waerme, Kabelwege, Mengen und Kosten in einer Tabelle (CSV/PDF/XLSX). */
export function rackBilanzTabelle(bilanzen: readonly RackBilanz[]): CsvTable {
  return {
    headers: [
      'Rack', 'Geraete', 'Leistung (W)', 'Waerme (BTU/h)', 'Ohne Leistungsangabe', 'Geschaetzt (V x A)',
      'Kabel', 'Kabel (m)', 'Kabel nach aussen', 'Kosten (EUR)', 'Geraete ohne Preis',
    ],
    rows: bilanzen.map((b) => [
      b.label, b.geraete, Math.round(b.watts), b.btu, b.ohneAngabe, b.geschaetzt,
      b.kabelAnzahl, Math.round(b.kabelMeter * 10) / 10, b.kabelExtern,
      Math.round(b.kostenEUR * 100) / 100, b.ohnePreis,
    ]),
  }
}
