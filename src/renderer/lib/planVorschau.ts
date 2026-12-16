// #1468 — Der Planvorschlag der KI vor dem Einfuegen: Zeilen, die man
// bearbeiten kann (Name, Typ, Menge, entfernen), gegen die Bibliothek
// geprueft. Hinweise statt Sperren: ein unbekanntes Geraet laesst sich
// trotzdem uebernehmen.
import type { EquipmentItem } from '../types/equipment'
import type { Cable } from '../types/cable'
import { v4 as uuid } from 'uuid'
import { eindeutigerKatalogTyp } from './deviceTypeMatch'
import type { GeneratedPlan } from './planGeneration'

export interface VorschauZeile {
  id: string
  name: string
  category: string
  /** Wie viele Exemplare eingefuegt werden; 0 = Zeile weglassen. */
  menge: number
}

export const MENGE_MAX = 50

export const zeilenAus = (plan: GeneratedPlan): VorschauZeile[] =>
  plan.equipment.map((e) => ({ id: e.id, name: e.name, category: e.category, menge: 1 }))

/** Steht der Name eindeutig in der Geraetebibliothek? */
export const inBibliothek = (name: string): boolean => !!eindeutigerKatalogTyp({ name })

const kopie = (e: EquipmentItem, name: string, n: number): EquipmentItem => ({
  ...e,
  id: uuid(),
  name,
  x: e.x + 30 * n,
  y: e.y + 30 * n,
  inputs: e.inputs.map((p) => ({ ...p, id: uuid() })),
  outputs: e.outputs.map((p) => ({ ...p, id: uuid() })),
})

/** Der Plan, wie ihn die bearbeiteten Zeilen beschreiben. Kabel haengen am ersten Exemplar. */
export const planAusZeilen = (plan: GeneratedPlan, zeilen: VorschauZeile[]): GeneratedPlan => {
  const proId = new Map(zeilen.map((z) => [z.id, z]))
  const alt = new Map(plan.equipment.map((e) => [e.id, e.name]))
  const equipment: EquipmentItem[] = []
  const behalten = new Set<string>()
  for (const e of plan.equipment) {
    const z = proId.get(e.id)
    if (!z) continue
    const menge = Math.min(MENGE_MAX, Math.max(0, Math.floor(Number.isFinite(z.menge) ? z.menge : 1)))
    if (menge === 0) continue
    const name = z.name.trim() || e.name
    behalten.add(e.id)
    equipment.push({ ...e, name, category: z.category.trim() || e.category })
    for (let n = 2; n <= menge; n++) equipment.push(kopie({ ...e, category: z.category.trim() || e.category }, `${name} ${n}`, n - 1))
  }
  const name = new Map(equipment.map((e) => [e.id, e.name]))
  const cables: Cable[] = plan.cables
    .filter((c) => behalten.has(c.fromEquipmentId) && behalten.has(c.toEquipmentId))
    .map((c) => {
      const war = `${alt.get(c.fromEquipmentId)} → ${alt.get(c.toEquipmentId)}`
      return c.name === war ? { ...c, name: `${name.get(c.fromEquipmentId)} → ${name.get(c.toEquipmentId)}` } : c
    })
  return { equipment, cables, warnings: plan.warnings }
}

/** Hinweise zur Vorschau: unbekannte Geraete, doppelte Namen, widerspruechliche Ports. */
export const pruefeVorschau = (plan: GeneratedPlan, zeilen: VorschauZeile[], text: (s: string, p: Record<string, string>) => string): string[] => {
  const hinweise: string[] = []
  const neu = planAusZeilen(plan, zeilen)
  for (const z of zeilen) {
    if (z.menge > 0 && !inBibliothek(z.name)) hinweise.push(text('unknown', { name: z.name }))
  }
  const gesehen = new Set<string>()
  for (const e of neu.equipment) {
    const k = e.name.trim().toLowerCase()
    if (gesehen.has(k)) hinweise.push(text('duplicate', { name: e.name }))
    gesehen.add(k)
  }
  const belegt = new Map<string, number>()
  for (const c of neu.cables) {
    for (const key of [`${c.fromEquipmentId}:${c.fromPortId}`, `${c.toEquipmentId}:${c.toPortId}`]) belegt.set(key, (belegt.get(key) ?? 0) + 1)
    const von = neu.equipment.find((e) => e.id === c.fromEquipmentId)?.outputs.find((p) => p.id === c.fromPortId)
    const nach = neu.equipment.find((e) => e.id === c.toEquipmentId)?.inputs.find((p) => p.id === c.toPortId)
    if (von && nach && von.connectorType && nach.connectorType && von.connectorType !== nach.connectorType && von.connectorType !== 'Custom' && nach.connectorType !== 'Custom') {
      hinweise.push(text('connector', { cable: c.name, a: String(von.connectorType), b: String(nach.connectorType) }))
    }
  }
  for (const [key, n] of belegt) {
    if (n < 2) continue
    const [eid, pid] = key.split(':')
    const e = neu.equipment.find((x) => x.id === eid)
    const p = [...(e?.inputs ?? []), ...(e?.outputs ?? [])].find((x) => x.id === pid)
    hinweise.push(text('portTwice', { device: e?.name ?? '?', port: p?.name ?? '?' }))
  }
  return hinweise
}
