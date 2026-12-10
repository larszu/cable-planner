import type { StateCreator } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type { GroupPreset } from '../../types/equipment'
import { persistGroupPresets } from '../groupPresetsPersist'
import type { ProjectState } from '../projectStore'
import { itemFromEquipment } from '../../lib/rackPreset'
import type { Cable } from '../../types/cable'
import type { EquipmentItem } from '../../types/equipment'
import { missingCables, missingItems, staleMembers } from '../../lib/groupInstances'
import { isProjectLocked, touchProject } from '../projectStoreHelpers'
import { scheduleProjectAutosave } from '../projectAutosave'

/**
 * #308 — GroupPreset-CRUD-Slice. Reine Verwaltungs-Actions auf
 * state.groupPresets: addGroupPreset (Import), saveGroupPreset
 * (aktuelle Auswahl als Preset einfangen), deleteGroupPreset,
 * renameGroupPreset, setGroupPresets, reorderGroupPresets.
 *
 * Nicht hier: placeGroupPreset / insertBlackBoxRack /
 * replaceCanvasRackWithPreset — die instanzieren Equipment+Cables auf
 * dem Canvas und brauchen `project`-Schreibzugriff inkl. touchProject
 * + scheduleProjectAutosave. Die bleiben vorerst in projectStore.ts
 * weil sie kreuzdomain mutieren.
 */
export type GroupPresetSlice = Pick<
  ProjectState,
  | 'addGroupPreset'
  | 'saveGroupPreset'
  | 'updateGroupCopies'
  | 'deleteGroupPreset'
  | 'renameGroupPreset'
  | 'setGroupPresets'
  | 'reorderGroupPresets'
>

export const createGroupPresetSlice: StateCreator<ProjectState, [], [], GroupPresetSlice> = (set, get) => ({
  addGroupPreset: (preset) =>
    set((state) => {
      const next = [...state.groupPresets.filter((p) => p.id !== preset.id), preset]
      persistGroupPresets(next)
      return { groupPresets: next }
    }),
  saveGroupPreset: (name, equipmentIds) =>
    set((state) => {
      const gewaehlt = state.project.equipment.filter((e) => equipmentIds.includes(e.id))
      if (gewaehlt.length < 2) return {}
      // #1363 — eine Gruppe gleichen Namens wird FORTGESCHRIEBEN, nicht ersetzt:
      // sie behaelt ihre Id und die Plaetze ihrer Geraete, damit die uebrigen
      // Kopien im Plan den neuen Stand uebernehmen koennen.
      const alt = state.groupPresets.find(
        (p) => !p.rack && p.name.trim().toLowerCase() === name.trim().toLowerCase(),
      )
      const kopieId = (alt && gewaehlt.find((e) => e.groupInstance?.presetId === alt.id)?.groupInstance?.id) ?? uuidv4()
      const platz = new Map<string, number>()
      let frei = alt ? alt.items.length : 0
      for (const e of gewaehlt) {
        const g = e.groupInstance
        const bleibt = alt && g?.presetId === alt.id && g.id === kopieId && g.index < alt.items.length
        if (bleibt && ![...platz.values()].includes(g.index)) platz.set(e.id, g.index)
      }
      for (const e of gewaehlt) if (!platz.has(e.id)) platz.set(e.id, frei++)

      const minX = Math.min(...gewaehlt.map((e) => e.x))
      const minY = Math.min(...gewaehlt.map((e) => e.y))
      // Plaetze, deren Geraet in dieser Kopie fehlt, behalten ihren Eintrag.
      const items: GroupPreset['items'] = alt ? [...alt.items] : []
      for (const e of gewaehlt)
        items[platz.get(e.id)!] = { ...itemFromEquipment(e), offsetX: e.x - minX, offsetY: e.y - minY }

      const portName = (e: EquipmentItem, portId: string) =>
        [...e.outputs, ...e.inputs].find((p) => p.id === portId)?.name ?? ''
      const byId = new Map(gewaehlt.map((e) => [e.id, e]))
      const cables: GroupPreset['cables'] = state.project.cables
        .filter((c) => byId.has(c.fromEquipmentId) && byId.has(c.toEquipmentId))
        .map((c) => ({
          fromItemIndex: platz.get(c.fromEquipmentId)!,
          fromPortName: portName(byId.get(c.fromEquipmentId)!, c.fromPortId),
          toItemIndex: platz.get(c.toEquipmentId)!,
          toPortName: portName(byId.get(c.toEquipmentId)!, c.toPortId),
          name: c.name,
          type: c.type,
          length: c.length ?? 0,
          color: c.color,
          standard: c.standard,
        }))
      const gesehen = new Set(gewaehlt.map((e) => platz.get(e.id)!))
      for (const stub of alt?.cables ?? [])
        if (!gesehen.has(stub.fromItemIndex) || !gesehen.has(stub.toItemIndex)) cables.push(stub)

      const preset: GroupPreset = { id: alt?.id ?? uuidv4(), name: alt?.name ?? name, items, cables }
      const next = alt
        ? state.groupPresets.map((p) => (p.id === alt.id ? preset : p))
        : [...state.groupPresets, preset]
      persistGroupPresets(next)
      if (isProjectLocked(state)) return { groupPresets: next }
      // Die Auswahl ist ab jetzt selbst eine Kopie der Gruppe.
      const project = touchProject({
        ...state.project,
        equipment: state.project.equipment.map((e) =>
          platz.has(e.id) ? { ...e, groupInstance: { id: kopieId, presetId: preset.id, index: platz.get(e.id)! } } : e,
        ),
      })
      scheduleProjectAutosave(project)
      return { groupPresets: next, project }
    }),
  updateGroupCopies: (presetId) => {
    const preset = get().groupPresets.find((p) => p.id === presetId)
    if (!preset || isProjectLocked(get())) return 0
    const vorher = get().project
    const betroffen = new Set<string | undefined>()
    const kopieVon = (id: string) => get().project.equipment.find((e) => e.id === id)?.groupInstance?.id
    // 1) Anschluesse: derselbe Tausch wie beim Geraete-Update — Ports werden
    //    zugeordnet, Kabel ziehen mit, das Geraet bleibt die Basis.
    for (const s of staleMembers(vorher.equipment, preset)) {
      betroffen.add(kopieVon(s.equipmentId))
      get().replaceEquipmentWithTemplate(s.equipmentId, s.item)
    }
    // 2) Fehlende Geraete, 3) fehlende Kabel untereinander.
    set((state) => {
      const neu: EquipmentItem[] = missingItems(state.project.equipment, preset).map((m) => {
        betroffen.add(m.instanceId)
        return {
          ...m.item,
          id: uuidv4(),
          x: m.x,
          y: m.y,
          inputs: m.item.inputs.map((p) => ({ ...p, id: uuidv4() })),
          outputs: m.item.outputs.map((p) => ({ ...p, id: uuidv4() })),
          groupInstance: { id: m.instanceId, presetId: preset.id, index: m.index },
        } as EquipmentItem
      })
      const equipment = [...state.project.equipment, ...neu]
      const kabel: Cable[] = missingCables(equipment, state.project.cables, preset).map((c) => {
        betroffen.add(equipment.find((e) => e.id === c.fromEquipmentId)?.groupInstance?.id)
        return {
          id: uuidv4(),
          name: c.stub.name,
          type: c.stub.type as Cable['type'],
          length: c.stub.length,
          color: c.stub.color ?? '#64748b',
          fromEquipmentId: c.fromEquipmentId,
          fromPortId: c.fromPortId,
          toEquipmentId: c.toEquipmentId,
          toPortId: c.toPortId,
          notes: '',
          standard: c.stub.standard as Cable['standard'],
        }
      })
      if (!neu.length && !kabel.length) return {}
      const project = touchProject({ ...state.project, equipment, cables: [...state.project.cables, ...kabel] })
      scheduleProjectAutosave(project)
      return { project }
    })
    return betroffen.size
  },
  deleteGroupPreset: (id) =>
    set((state) => {
      const next = state.groupPresets.filter((p) => p.id !== id)
      persistGroupPresets(next)
      return { groupPresets: next }
    }),
  renameGroupPreset: (id, newName) =>
    set((state) => {
      const trimmed = newName.trim()
      if (!trimmed) return state
      const next = state.groupPresets.map((p) =>
        p.id === id ? { ...p, name: trimmed } : p,
      )
      persistGroupPresets(next)
      return { groupPresets: next }
    }),
  setGroupPresets: (presets) =>
    set(() => {
      persistGroupPresets(presets)
      return { groupPresets: presets }
    }),
  /** v7.9.6 — Reorder groupPresets. Accepts the desired ID order;
   *  anything not in the list is appended at the end so partial
   *  reorders (e.g. only racks, only non-racks) don't lose entries. */
  reorderGroupPresets: (newOrder) =>
    set((state) => {
      const idToPreset = new Map(state.groupPresets.map((p) => [p.id, p]))
      const ordered: GroupPreset[] = []
      const seen = new Set<string>()
      for (const id of newOrder) {
        const p = idToPreset.get(id)
        if (p && !seen.has(id)) {
          ordered.push(p)
          seen.add(id)
        }
      }
      for (const p of state.groupPresets) {
        if (!seen.has(p.id)) ordered.push(p)
      }
      persistGroupPresets(ordered)
      return { groupPresets: ordered }
    }),
})
