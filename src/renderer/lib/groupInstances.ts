// Platzierte Kopien einer Geraetegruppe (#1363, Breakout 1–3): welche Geraete
// im Plan aus welcher Gruppe stammen, und was ihnen gegenueber dem Stand der
// Gruppe fehlt. Uebernommen wird, was die Gruppe beschreibt — Anschluesse,
// fehlende Geraete, fehlende Kabel untereinander. Geloescht wird nichts: ein
// Geraet, das die Gruppe nicht mehr fuehrt, bleibt in der Kopie stehen.
//
// REIN: keine Uhr, kein Store, kein IO.
import type { Cable } from '../types/cable'
import type { EquipmentItem, GroupPreset, Port } from '../types/equipment'

type Item = GroupPreset['items'][number]
type Stub = GroupPreset['cables'][number]

/** Kopie -> ihre Geraete, nach Platz in der Gruppe sortiert. */
export const groupCopies = (
  equipment: readonly EquipmentItem[],
  presetId: string,
): Map<string, EquipmentItem[]> => {
  const m = new Map<string, EquipmentItem[]>()
  for (const e of equipment) {
    const g = e.groupInstance
    if (g?.presetId !== presetId) continue
    m.set(g.id, [...(m.get(g.id) ?? []), e])
  }
  for (const liste of m.values()) liste.sort((a, b) => a.groupInstance!.index - b.groupInstance!.index)
  return m
}

const anschluesse = (ports: readonly Port[]): string =>
  ports.map((p) => `${p.name}|${p.connectorType}|${p.standard ?? ''}`).join('\n')

const weichtAb = (e: EquipmentItem, item: Item): boolean =>
  anschluesse(e.inputs) !== anschluesse(item.inputs) || anschluesse(e.outputs) !== anschluesse(item.outputs)

/** Geraete, deren Anschluesse nicht mehr dem Stand der Gruppe entsprechen. */
export const staleMembers = (
  equipment: readonly EquipmentItem[],
  preset: GroupPreset,
): { equipmentId: string; item: Item }[] => {
  const out: { equipmentId: string; item: Item }[] = []
  for (const liste of groupCopies(equipment, preset.id).values())
    for (const e of liste) {
      const item = preset.items[e.groupInstance!.index]
      if (item && weichtAb(e, item)) out.push({ equipmentId: e.id, item })
    }
  return out
}

/** Eintraege der Gruppe, die einer Kopie fehlen — mit dem Platz, an den sie gehoeren. */
export const missingItems = (
  equipment: readonly EquipmentItem[],
  preset: GroupPreset,
): { instanceId: string; index: number; item: Item; x: number; y: number }[] => {
  const out: { instanceId: string; index: number; item: Item; x: number; y: number }[] = []
  for (const [instanceId, liste] of groupCopies(equipment, preset.id)) {
    const anker = liste.find((e) => preset.items[e.groupInstance!.index])
    if (!anker) continue
    const von = preset.items[anker.groupInstance!.index]
    const da = new Set(liste.map((e) => e.groupInstance!.index))
    preset.items.forEach((item, index) => {
      if (da.has(index)) return
      out.push({
        instanceId,
        index,
        item,
        x: anker.x - von.offsetX + item.offsetX,
        y: anker.y - von.offsetY + item.offsetY,
      })
    })
  }
  return out
}

/** Kabel der Gruppe, die es in einer Kopie zwischen denselben Anschluessen nicht gibt. */
export const missingCables = (
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  preset: GroupPreset,
): { stub: Stub; fromEquipmentId: string; fromPortId: string; toEquipmentId: string; toPortId: string }[] => {
  const vorhanden = new Set(cables.flatMap((c) => [`${c.fromPortId}>${c.toPortId}`, `${c.toPortId}>${c.fromPortId}`]))
  const portId = (e: EquipmentItem | undefined, name: string) =>
    e ? [...e.outputs, ...e.inputs].find((p) => p.name === name)?.id : undefined
  const out: ReturnType<typeof missingCables> = []
  for (const liste of groupCopies(equipment, preset.id).values()) {
    const jeIndex = new Map(liste.map((e) => [e.groupInstance!.index, e]))
    for (const stub of preset.cables) {
      const von = jeIndex.get(stub.fromItemIndex)
      const nach = jeIndex.get(stub.toItemIndex)
      const a = portId(von, stub.fromPortName)
      const b = portId(nach, stub.toPortName)
      if (!von || !nach || !a || !b || vorhanden.has(`${a}>${b}`)) continue
      out.push({ stub, fromEquipmentId: von.id, fromPortId: a, toEquipmentId: nach.id, toPortId: b })
    }
  }
  return out
}

/** Wie viele Kopien eine Uebernahme veraendern wuerde. */
export const copiesBehind = (
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  preset: GroupPreset,
): number => {
  const jeGeraet = new Map(equipment.map((e) => [e.id, e.groupInstance?.id]))
  return new Set([
    ...staleMembers(equipment, preset).map((s) => jeGeraet.get(s.equipmentId)),
    ...missingItems(equipment, preset).map((m) => m.instanceId),
    ...missingCables(equipment, cables, preset).map((c) => jeGeraet.get(c.fromEquipmentId)),
  ]).size
}
