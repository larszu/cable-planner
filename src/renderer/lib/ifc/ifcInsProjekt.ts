// #1352 — ein gelesenes IFC-Gebaeude als Etagen und Rahmen ins Projekt.
//
// Rein und ohne web-ifc: die Rechnung ist testbar, ohne ein Modell zu laden.
//
// MASSSTAB. Ein Raum wird so gross, wie er im Modell ist, im Massstab der
// Laengen-Schaetzung (`metersPer100px`) — derselbe, mit dem das Gebaeude 3D
// zeichnet und Kabellaengen geschaetzt werden. Ein kalibrierter Hallenplan
// setzt diesen Massstab; dann passen Plan und Modell zueinander.
//
// LAGE. Die Modellkoordinaten sind oft georeferenziert (Kilometer vom
// Ursprung). Das Gebaeude wird deshalb als Ganzes verschoben: rechts neben
// das, was schon auf dem Canvas liegt, oder an den Anfang einer leeren
// Flaeche. Die Raeume behalten ihre Lage zueinander, auch ueber Etagen.
// Auch Geraete zaehlen als belegt: ein Rahmen, der ueber einem Geraet
// landet, nimmt es auf (lib/equipmentLocation) — es stuende ploetzlich in
// einem fremden Raum.
//
// WIEDERHOLTER IMPORT. Ein Raum, dessen IFC-GlobalId schon an einem Rahmen
// steht, wird nicht doppelt angelegt. Eine vorhandene Etage behaelt ihre
// Hoehe; fehlt ihr eine, nimmt sie die aus dem Modell.

import type { Floor, LocationFrame } from '../../types/location'
import { etagenSchluessel } from '../etagen'
import type { IfcGebaeude } from './ifcGebaeude'

export const IFC_RAUM_FARBE = '#38bdf8'
const RAND_PX = 100

export interface IfcImportErgebnis {
  floors: Floor[]
  neueRahmen: Omit<LocationFrame, 'id'>[]
  /** Raeume, die es (nach GlobalId) schon gibt. */
  schonDa: number
  /**
   * #1356 — schon vorhandene Rahmen, denen die Modell-Grundflaeche fehlt
   * (importiert, bevor es `ifcBox` gab). Ein zweiter Import traegt sie nach.
   */
  ergaenzt: { id: string; ifcBox: NonNullable<LocationFrame['ifcBox']> }[]
}

/** Draufsicht von web-ifc (x rechts, z nach Sueden) zurueck in IFC-Achsen (Y nach Norden). */
export const ifcBoxAus = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) => ({
  minX: r.minX,
  maxX: r.maxX,
  minY: -r.maxZ,
  maxY: -r.minZ,
})

export function ifcInsProjekt(
  gebaeude: IfcGebaeude,
  projekt: {
    floors?: readonly Floor[]
    locations?: readonly LocationFrame[]
    equipment?: readonly { x: number; y: number; width?: number; height?: number }[]
  },
  metersPer100px: number,
): IfcImportErgebnis {
  const pxJeM = 100 / metersPer100px
  const vorhanden = projekt.locations ?? []

  const floors: Floor[] = [...(projekt.floors ?? [])]
  const index = new Map(floors.map((f, i) => [etagenSchluessel(f.name), i]))
  // Neue Etagen in Hoehenreihenfolge: eine Etage ohne Hoehe bleibt an ihrer
  // Stelle im Modell (stabil sortiert nur ueber die mit Hoehe).
  for (const e of gebaeude.etagen) {
    const i = index.get(etagenSchluessel(e.name))
    if (i === undefined) {
      index.set(etagenSchluessel(e.name), floors.length)
      floors.push({ name: e.name, ...(e.elevationM !== undefined ? { elevationM: e.elevationM } : {}) })
    } else if (floors[i].elevationM === undefined && e.elevationM !== undefined) {
      floors[i] = { ...floors[i], elevationM: e.elevationM }
    }
  }
  const nachHoehe = floors.every((f) => f.elevationM !== undefined)
  if (nachHoehe) floors.sort((a, b) => a.elevationM! - b.elevationM!)

  const bekannt = new Set(vorhanden.map((l) => l.ifcGuid).filter(Boolean))
  const neu = gebaeude.raeume.filter((r) => !r.guid || !bekannt.has(r.guid))
  const ergaenzt = vorhanden.flatMap((l) => {
    if (!l.ifcGuid || l.ifcBox) return []
    const r = gebaeude.raeume.find((x) => x.guid === l.ifcGuid)
    return r ? [{ id: l.id, ifcBox: ifcBoxAus(r) }] : []
  })
  if (neu.length === 0) return { floors, neueRahmen: [], schonDa: gebaeude.raeume.length, ergaenzt }

  const minX = Math.min(...gebaeude.raeume.map((r) => r.minX))
  const minZ = Math.min(...gebaeude.raeume.map((r) => r.minZ))
  const belegt = [
    ...vorhanden.map((l) => ({ x: l.x, y: l.y, r: l.x + l.width })),
    ...(projekt.equipment ?? []).map((e) => ({ x: e.x, y: e.y, r: e.x + (e.width ?? 0) })),
  ]
  // Ein schon importierter Raum desselben Modells ist der Anker: neue Raeume
  // landen dann neben ihren Geschwistern statt rechts von allem.
  const anker = gebaeude.raeume
    .map((r) => ({ r, l: r.guid ? vorhanden.find((l) => l.ifcGuid === r.guid) : undefined }))
    .find((a) => a.l)
  const rechts = anker
    ? anker.l!.x - (anker.r.minX - minX) * pxJeM
    : belegt.length > 0 ? Math.max(...belegt.map((b) => b.r)) + RAND_PX : RAND_PX
  const oben = anker
    ? anker.l!.y - (anker.r.minZ - minZ) * pxJeM
    : belegt.length > 0 ? Math.min(...belegt.map((b) => b.y)) : RAND_PX

  const neueRahmen = neu.map((r) => ({
    name: r.name,
    x: Math.round(rechts + (r.minX - minX) * pxJeM),
    y: Math.round(oben + (r.minZ - minZ) * pxJeM),
    width: Math.max(1, Math.round((r.maxX - r.minX) * pxJeM)),
    height: Math.max(1, Math.round((r.maxZ - r.minZ) * pxJeM)),
    color: IFC_RAUM_FARBE,
    moveContents: true,
    ...(r.etage ? { floor: r.etage } : {}),
    ...(r.roomNumber ? { roomNumber: r.roomNumber } : {}),
    ...(r.guid ? { ifcGuid: r.guid } : {}),
    ifcBox: ifcBoxAus(r),
  }))
  return { floors, neueRahmen, schonDa: gebaeude.raeume.length - neu.length, ergaenzt }
}
