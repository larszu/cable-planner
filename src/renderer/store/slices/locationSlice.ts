import type { StateCreator } from 'zustand'
import { ohneVerwaisteRahmenplaene } from '../../lib/grundriss/etagenPlaene'
import { v4 as uuidv4 } from 'uuid'
import type { LocationFrame } from '../../types/location'
import { useUiStore } from '../uiStore'
import { aktuellesRaster } from '../../lib/aktuellesRaster'
import { etagenSchluessel, heileEtagen } from '../../lib/etagen'
import { isProjectLocked, touchProject } from '../projectStoreHelpers'
import type { ProjectState } from '../projectStore'

/**
 * #308 — Location-Slice. Verwaltet das Anlegen, Verschieben, Aendern und
 * Löschen von Location-Frames (Bühnen-/Raum-Markierungen auf dem Canvas).
 *
 * Eigenständige Slice weil:
 *  - klar abgegrenzte Domain (alle 6 Actions arbeiten primaer auf
 *    `state.project.locations`)
 *  - keine ueberlappenden Schreib-Pfade mit anderen Slices
 *  - klein genug fuer einen ueberschaubaren Migration-Schritt
 */
export type LocationSlice = Pick<
  ProjectState,
  | 'addLocation'
  | 'addLocationAroundEquipment'
  | 'pasteLocations'
  | 'updateLocation'
  | 'deleteLocation'
  | 'deleteLocationWithContents'
  | 'moveLocationWithContents'
  | 'setFloors'
  | 'importGebaeude'
  | 'setNordDeg'
  | 'setIfcModell'
  | 'renameFloor'
  | 'removeFloor'
>

/** Groesse eines neuen Rahmens — und die, auf die ein Doppelklick auf einen
 *  seiner Griffe zuruecksetzt (#1423). */
export const RAHMEN_VORGABE = { width: 360, height: 240 } as const

export const createLocationSlice: StateCreator<ProjectState, [], [], LocationSlice> = (set, get) => ({
  pasteLocations: (locations, offset) => {
    if (locations.length === 0 || isProjectLocked(get())) return []
    const copies: LocationFrame[] = locations.map((l) => ({
      ...l,
      id: uuidv4(),
      x: l.x + offset.dx,
      y: l.y + offset.dy,
      // Eine Kopie ist frei verschiebbar, auch wenn das Original gesperrt war.
      positionLocked: undefined,
    }))
    set((state) => ({
      project: touchProject({
        ...state.project,
        locations: [...(state.project.locations ?? []), ...copies],
      }),
    }))
    return copies.map((l) => l.id)
  },
  addLocation: (partial) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      // #1431 — Lage und Groesse auf dem Raster (wie bei addLocationAroundEquipment),
      // sonst rastet ein spaeterer vollstaendiger Abgleich den Rahmen ein und er springt.
      const ui = useUiStore.getState()
      const g = ui.snapToGrid && ui.gridSize > 0 ? ui.gridSize : 0
      const r = (v: number) => (g ? Math.round(v / g) * g : v)
      const loc: LocationFrame = {
        id: uuidv4(),
        name: partial?.name ?? 'Location',
        x: r(partial?.x ?? 100),
        y: r(partial?.y ?? 100),
        width: r(partial?.width ?? RAHMEN_VORGABE.width),
        height: r(partial?.height ?? RAHMEN_VORGABE.height),
        color: partial?.color ?? '#38bdf8',
        // v7.9.81 / #194 — Default ist jetzt 'Inhalt mitbewegen' = true.
        // Erwartung: wenn ich eine Location verschiebe, geht der Inhalt
        // mit (Equipment, Cable-Waypoints). User kann das pro Location
        // in den Properties wieder ausschalten falls gewünscht. Resize
        // ist davon unberührt — der zieht nur den Rahmen.
        moveContents: partial?.moveContents ?? true,
      }
      return {
        project: touchProject({
          ...state.project,
          locations: [...(state.project.locations ?? []), loc],
        }),
        selectedLocationId: loc.id,
      }
    }),
  addLocationAroundEquipment: (equipmentIds, partial) =>
    set((state) => {
      const ids = new Set(equipmentIds)
      const items = state.project.equipment.filter((e) => ids.has(e.id))
      if (items.length === 0) return {}
      const PAD = 40
      const TITLE_PAD = 24
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const e of items) {
        const w = e.width ?? aktuellesRaster().DEFAULT_WIDTH
        const h = e.height ?? 140
        if (e.x < minX) minX = e.x
        if (e.y < minY) minY = e.y
        if (e.x + w > maxX) maxX = e.x + w
        if (e.y + h > maxY) maxY = e.y + h
      }
      // #1431 — Auf dem Raster, nach aussen gerundet (der Rahmen umschliesst
      // weiterhin alles). Ein Rahmen daneben wurde bei jedem vollstaendigen
      // Abgleich (Strg+Z, Laden) nachtraeglich eingerastet und sprang.
      const ui = useUiStore.getState()
      const g = ui.snapToGrid && ui.gridSize > 0 ? ui.gridSize : 0
      const ab = (v: number) => (g ? Math.floor(v / g) * g : v)
      const auf = (v: number) => (g ? Math.ceil(v / g) * g : v)
      const x0 = ab(minX - PAD)
      const y0 = ab(minY - TITLE_PAD - PAD)
      const loc: LocationFrame = {
        id: uuidv4(),
        name: partial?.name ?? 'Neue Location',
        x: x0,
        y: y0,
        width: auf(maxX + PAD) - x0,
        height: auf(maxY + PAD) - y0,
        color: partial?.color ?? '#38bdf8',
        ...(partial?.width ? { width: partial.width } : {}),
        ...(partial?.height ? { height: partial.height } : {}),
        // v7.9.81 / #194 — Default Move-Contents = true (siehe addLocation).
        moveContents: partial?.moveContents ?? true,
      }
      return {
        project: touchProject({
          ...state.project,
          locations: [...(state.project.locations ?? []), loc],
        }),
        selectedLocationId: loc.id,
      }
    }),
  updateLocation: (id, patch) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      return {
        project: touchProject({
          ...state.project,
          locations: (state.project.locations ?? []).map((l) =>
            l.id === id ? { ...l, ...patch } : l,
          ),
        }),
      }
    }),
  deleteLocation: (id) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      return {
        project: touchProject(
          ohneVerwaisteRahmenplaene({
            ...state.project,
            locations: (state.project.locations ?? []).filter((l) => l.id !== id),
          }),
        ),
        selectedLocationId:
          state.selectedLocationId === id ? undefined : state.selectedLocationId,
      }
    }),
  deleteLocationWithContents: (id) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      const loc = (state.project.locations ?? []).find((l) => l.id === id)
      if (!loc) return {}
      const containedIds = new Set(
        state.project.equipment
          .filter((e) => {
            const cx = e.x + (e.width ?? 0) / 2
            const cy = e.y + (e.height ?? 0) / 2
            return (
              cx >= loc.x &&
              cx <= loc.x + loc.width &&
              cy >= loc.y &&
              cy <= loc.y + loc.height
            )
          })
          .map((e) => e.id),
      )
      return {
        project: touchProject(
          ohneVerwaisteRahmenplaene({
            ...state.project,
            locations: (state.project.locations ?? []).filter((l) => l.id !== id),
            equipment: state.project.equipment.filter((e) => !containedIds.has(e.id)),
            cables: state.project.cables.filter(
              (c) =>
                !containedIds.has(c.fromEquipmentId) && !containedIds.has(c.toEquipmentId),
            ),
          }),
        ),
        selectedLocationId:
          state.selectedLocationId === id ? undefined : state.selectedLocationId,
      }
    }),
  moveLocationWithContents: (id, dx, dy, containedEquipmentIds) =>
    set((state) => {
      if (!dx && !dy) return {}
      const containedSet = new Set(containedEquipmentIds)
      // Shift waypoints of any cable where at least one endpoint is a contained
      // equipment item - keeps the cable aligned with the moved device.
      const nextCables = state.project.cables.map((c) => {
        if (!c.waypoints || c.waypoints.length === 0) return c
        if (!containedSet.has(c.fromEquipmentId) && !containedSet.has(c.toEquipmentId)) {
          return c
        }
        return {
          ...c,
          waypoints: c.waypoints.map((w) => ({ x: w.x + dx, y: w.y + dy })),
        }
      })
      return {
        project: touchProject({
          ...state.project,
          locations: (state.project.locations ?? []).map((l) =>
            l.id === id ? { ...l, x: l.x + dx, y: l.y + dy } : l,
          ),
          equipment: state.project.equipment.map((e) =>
            containedSet.has(e.id) ? { ...e, x: e.x + dx, y: e.y + dy } : e,
          ),
          cables: nextCables,
        }),
      }
    }),
  // #911 — Etagen. Die Liste wird bei jedem Schreiben gegen die Rahmen
  // geheilt: eine Etage, die noch ein Rahmen nennt, kann nicht aus der Liste
  // verschwinden, ohne dass der Rahmen sie verliert (dafuer: removeFloor).
  setFloors: (floors) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      return {
        project: touchProject({
          ...state.project,
          floors: heileEtagen(floors, state.project.locations ?? []),
        }),
      }
    }),
  setNordDeg: (grad) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      const n = ((grad % 360) + 360) % 360
      return { project: touchProject({ ...state.project, nordDeg: n === 0 ? undefined : n }) }
    }),
  setIfcModell: (verweis) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      return { project: touchProject({ ...state.project, ifcModell: verweis }) }
    }),
  importGebaeude: (floors, rahmen, ergaenzt = []) => {
    if (isProjectLocked(get())) return []
    const neu = rahmen.map((r) => ({ ...r, id: uuidv4() }))
    const box = new Map(ergaenzt.map((e) => [e.id, e.ifcBox]))
    set((state) => {
      const alt = (state.project.locations ?? []).map((l) => (box.has(l.id) ? { ...l, ifcBox: box.get(l.id) } : l))
      const locations = [...alt, ...neu]
      return {
        project: touchProject({ ...state.project, locations, floors: heileEtagen(floors, locations) }),
      }
    })
    return neu.map((l) => l.id)
  },
  renameFloor: (alt, neu) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      const name = neu.trim()
      if (!name) return state
      const altKey = etagenSchluessel(alt)
      const floors = state.project.floors ?? []
      // Umbenennen auf eine vorhandene ANDERE Etage wuerde zwei zu einer
      // verschmelzen — das ist kein Umbenennen, und still passieren darf es nicht.
      if (floors.some((f) => etagenSchluessel(f.name) === etagenSchluessel(name) && etagenSchluessel(f.name) !== altKey)) {
        return state
      }
      const locations = (state.project.locations ?? []).map((l) =>
        l.floor?.trim() && etagenSchluessel(l.floor) === altKey ? { ...l, floor: name } : l,
      )
      return {
        project: touchProject({
          ...state.project,
          locations,
          floors: heileEtagen(
            floors.map((f) => (etagenSchluessel(f.name) === altKey ? { ...f, name } : f)),
            locations,
          ),
        }),
      }
    }),
  removeFloor: (name) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      const key = etagenSchluessel(name)
      const locations = (state.project.locations ?? []).map((l) => {
        if (!l.floor?.trim() || etagenSchluessel(l.floor) !== key) return l
        const rest = { ...l }
        delete rest.floor
        return rest
      })
      return {
        project: touchProject({
          ...state.project,
          locations,
          floors: heileEtagen(
            (state.project.floors ?? []).filter((f) => etagenSchluessel(f.name) !== key),
            locations,
          ),
        }),
      }
    }),
})
