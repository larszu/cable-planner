// #1469 — Zonen (Rahmen) fuer die Uebergabe: Inhalt finden, Signalfluss von
// links nach rechts ausrichten, Patchliste des Ausschnitts.
//
// Es bewegen sich nur Geraete. Kabel haengen an Port-IDs und folgen damit von
// selbst; Beschriftungen, Kennungen und Geraetereferenzen liegen am Geraet und
// bleiben unberuehrt. Die Rechnung ist rein, die Oberflaeche schreibt das
// Ergebnis in einem Schritt (ein Undo).

import type { Cable } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import type { LocationFrame } from '../types/location'
import { locationForEquipment } from './equipmentLocation'

export interface ZonenGeraet {
  id: string
  x: number
  y: number
  w: number
  h: number
}

/** Geraete, deren Mittelpunkt im Rahmen liegt (wie beim Gruppenzug). */
export const zonenInhalt = (zone: LocationFrame, equipment: readonly EquipmentItem[]): EquipmentItem[] =>
  equipment.filter((e) => locationForEquipment(e, [zone]) === zone)

/** Kabel, die in der Zone anfangen oder enden. */
export const zonenKabel = (inhalt: readonly EquipmentItem[], cables: readonly Cable[]): Cable[] => {
  const ids = new Set(inhalt.map((e) => e.id))
  return cables.filter((c) => ids.has(c.fromEquipmentId) || ids.has(c.toEquipmentId))
}

/**
 * Links nach rechts: Spalte = laengster Weg von einer Quelle (Kabelrichtung
 * von -> nach; eine Schleife bricht an der Stelle ab, an der sie sich schliesst). Innerhalb einer Spalte sortiert der Mittelwert der Nachbarn in
 * der Spalte davor — das haelt Mehrfachverbindungen kreuzungsarm. Das Ergebnis
 * liegt im Rahmen, rastert ueber `snap` und enthaelt nur bewegte Geraete.
 */
export const zoneLinksNachRechts = (
  zone: Pick<LocationFrame, 'x' | 'y' | 'width' | 'height'>,
  geraete: readonly ZonenGeraet[],
  cables: readonly Pick<Cable, 'fromEquipmentId' | 'toEquipmentId'>[],
  opts: { snap: (v: number) => number; abstandX?: number; abstandY?: number; kopf?: number },
): Map<string, { x: number; y: number }> => {
  const result = new Map<string, { x: number; y: number }>()
  if (geraete.length === 0) return result
  const abstandX = opts.abstandX ?? 80
  const abstandY = opts.abstandY ?? 40
  const kopf = opts.kopf ?? 48
  const ids = new Set(geraete.map((g) => g.id))
  const vor = new Map<string, Set<string>>()
  const nach = new Map<string, Set<string>>()
  for (const g of geraete) {
    vor.set(g.id, new Set())
    nach.set(g.id, new Set())
  }
  const ordnung = new Map(geraete.map((g, i) => [g.id, i]))
  for (const c of cables) {
    const a = c.fromEquipmentId
    const b = c.toEquipmentId
    if (a === b || !ids.has(a) || !ids.has(b)) continue
    const [von, zu] = [a, b]
    nach.get(von)!.add(zu)
    vor.get(zu)!.add(von)
  }
  const spalte = new Map<string, number>()
  const rang = (id: string, besucht: Set<string>): number => {
    if (spalte.has(id)) return spalte.get(id)!
    if (besucht.has(id)) return 0
    besucht.add(id)
    let r = 0
    for (const v of vor.get(id)!) r = Math.max(r, rang(v, besucht) + 1)
    besucht.delete(id)
    spalte.set(id, r)
    return r
  }
  for (const g of geraete) rang(g.id, new Set())

  const spalten: ZonenGeraet[][] = []
  for (const g of geraete) {
    const s = spalte.get(g.id)!
    ;(spalten[s] ??= []).push(g)
  }
  const mitte = new Map<string, number>()
  let x = zone.x + abstandX / 2
  spalten.forEach((spalteGeraete, si) => {
    if (!spalteGeraete) return
    const schluessel = (g: ZonenGeraet): number => {
      const nb = [...vor.get(g.id)!].map((v) => mitte.get(v)).filter((m): m is number => m != null)
      return nb.length ? nb.reduce((a, b) => a + b, 0) / nb.length : g.y + g.h / 2
    }
    const sortiert = [...spalteGeraete].sort((a, b) => schluessel(a) - schluessel(b) || (ordnung.get(a.id)! - ordnung.get(b.id)!))
    let y = zone.y + kopf
    for (const g of sortiert) {
      const nx = opts.snap(x)
      const ny = opts.snap(y)
      mitte.set(g.id, ny + g.h / 2)
      if (nx !== g.x || ny !== g.y) result.set(g.id, { x: nx, y: ny })
      y += g.h + abstandY
    }
    x += Math.max(...spalteGeraete.map((g) => g.w)) + abstandX
    void si
  })
  return result
}

/** Platz, den die ausgerichtete Zone braucht (Rahmen waechst nie von selbst). */
export const zoneBedarf = (
  zone: Pick<LocationFrame, 'x' | 'y' | 'width' | 'height'>,
  geraete: readonly ZonenGeraet[],
  neu: ReadonlyMap<string, { x: number; y: number }>,
): { width: number; height: number } => {
  let maxX = zone.x + zone.width
  let maxY = zone.y + zone.height
  for (const g of geraete) {
    const p = neu.get(g.id) ?? g
    maxX = Math.max(maxX, p.x + g.w + 40)
    maxY = Math.max(maxY, p.y + g.h + 40)
  }
  return { width: maxX - zone.x, height: maxY - zone.y }
}

/** Zeilen der Patchliste einer Zone: Nr., Von, Nach, Typ. Gleiche Kabel wie im Plan. */
export const zonenPatchZeilen = (
  inhalt: readonly EquipmentItem[],
  cables: readonly Cable[],
  allEquipment: readonly EquipmentItem[],
): string[][] => {
  const name = (id: string): string => {
    const e = allEquipment.find((q) => q.id === id)
    return e ? e.shortName || e.name : id
  }
  const zeilen = zonenKabel(inhalt, cables).map((c, i) => [
    c.cableNumber || String(i + 1),
    `${name(c.fromEquipmentId)}`,
    `${name(c.toEquipmentId)}`,
    String(c.type ?? ''),
  ])
  zeilen.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
  return [['Nr.', 'Von', 'Nach', 'Typ'], ...zeilen]
}
