// ───────────────────────────────────────────────────────────────────────────
// #1542 — Namen im Plan gegen die Namen in der NMOS-Registry.
//
// ZUGEORDNET WIRD NUR ÜBER DIE UUID, nie über den Namen. In einer echten
// Anlage heißen oft Dutzende Empfänger „Audio Input"; eine Zuordnung über den
// Namen träfe irgendeinen davon. Fehlt die Kennung auf einer Seite oder steht
// sie im Plan zweimal (kopiertes Gerät), bleibt die Zeile ungeklärt und lässt
// sich nicht übernehmen.
//
// Geschrieben wird nur in den Plan. Für die Gegenrichtung gibt es eine
// Änderungsliste; an Live-Geräte geht nichts.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { EquipmentItem, Port } from '../../types/equipment'
import type { CsvTable } from '../csv'
import { portDisplayLabel } from '../portLabel'
import type { Is04ImportPreview } from './importIs04'

export type NamenArt = 'device' | 'sender' | 'receiver'
export type NamenStatus = 'gleich' | 'anders' | 'ungeklaert'

export interface NamenZeile {
  key: string
  art: NamenArt
  /** Gerät im Plan. */
  equipmentId: string
  geraet: string
  /** Port im Plan; fehlt bei Gerätezeilen und bei Ressourcen ohne Port. */
  portId?: string
  nmosId: string
  planName: string
  /** Name aus der Registry; leer, wenn dort keiner vergeben ist. */
  empfangen: string
  status: NamenStatus
  /** Derselbe empfangene Name kommt an diesem Gerät mehrfach vor. */
  mehrfach: boolean
}

/** Die Vorschau setzt für einen fehlenden Namen die Kennung ein; hier zählt sie nicht als Name. */
const nameOderLeer = (label: string, id: string): string => (label === id ? '' : label.trim())

const zaehle = (werte: readonly string[]): Map<string, number> => {
  const n = new Map<string, number>()
  for (const w of werte) if (w) n.set(w, (n.get(w) ?? 0) + 1)
  return n
}

export const vergleicheNamen = (
  preview: Is04ImportPreview,
  equipment: readonly EquipmentItem[],
): NamenZeile[] => {
  const zeilen: NamenZeile[] = []
  const geraeteIds = zaehle(equipment.map((e) => e.nmosId ?? ''))
  const portIds = zaehle(equipment.flatMap((e) => [...e.inputs, ...e.outputs].map((p) => p.nmosId ?? '')))
  const status = (eindeutig: boolean, plan: string, empfangen: string): NamenStatus =>
    !eindeutig || !empfangen ? 'ungeklaert' : plan === empfangen ? 'gleich' : 'anders'

  for (const e of equipment) {
    const d = e.nmosId ? preview.devices.find((x) => x.nmosId === e.nmosId) : undefined
    if (!d) continue
    const basis = { equipmentId: e.id, geraet: e.name }
    const name = nameOderLeer(d.name, d.nmosId)
    zeilen.push({
      ...basis,
      key: `${e.id}:device`,
      art: 'device',
      nmosId: d.nmosId,
      planName: e.name,
      empfangen: name,
      status: status(geraeteIds.get(d.nmosId) === 1, e.name, name),
      mehrfach: false,
    })
    const seite = (art: 'sender' | 'receiver', ports: readonly Port[], ressourcen: Is04ImportPreview['devices'][number]['senders']) => {
      const vonId = new Map(ressourcen.filter((r) => r.id).map((r) => [r.id, r]))
      const haeufig = zaehle(ressourcen.map((r) => nameOderLeer(r.label, r.id)))
      const gesehen = new Set<string>()
      for (const p of ports) {
        const r = p.nmosId ? vonId.get(p.nmosId) : undefined
        if (p.nmosId) gesehen.add(p.nmosId)
        const empfangen = r ? nameOderLeer(r.label, r.id) : ''
        const planName = portDisplayLabel(p)
        zeilen.push({
          ...basis,
          key: `${e.id}:${p.id}`,
          art,
          portId: p.id,
          nmosId: p.nmosId ?? '',
          planName,
          empfangen,
          status: status(!!r && portIds.get(p.nmosId!) === 1, planName, empfangen),
          mehrfach: (haeufig.get(empfangen) ?? 0) > 1,
        })
      }
      ressourcen.forEach((r, i) => {
        if (r.id && gesehen.has(r.id)) return
        const empfangen = nameOderLeer(r.label, r.id)
        zeilen.push({
          ...basis,
          key: `${e.id}:${art}:${r.id || i}`,
          art,
          nmosId: r.id,
          planName: '',
          empfangen,
          status: 'ungeklaert',
          mehrfach: (haeufig.get(empfangen) ?? 0) > 1,
        })
      })
    }
    seite('receiver', e.inputs, d.receivers)
    seite('sender', e.outputs, d.senders)
  }
  return zeilen
}

/**
 * Die gewählten empfangenen Namen als Änderungen am Plan, je Gerät eine.
 * Übernommen wird nur, was eindeutig zugeordnet ist UND abweicht. Trägt ein
 * Port eine eigene Inhaltsbezeichnung, wird sie ersetzt: sie ist der Name, den
 * der Plan zeigt.
 */
export const namenUebernehmen = (
  zeilen: readonly NamenZeile[],
  gewaehlt: ReadonlySet<string>,
  equipment: readonly EquipmentItem[],
): { id: string; patch: Partial<EquipmentItem> }[] => {
  const ziel = zeilen.filter((z) => z.status === 'anders' && gewaehlt.has(z.key))
  return equipment.flatMap((e) => {
    const meine = ziel.filter((z) => z.equipmentId === e.id)
    if (meine.length === 0) return []
    const jePort = new Map(meine.filter((z) => z.portId).map((z) => [z.portId!, z.empfangen]))
    const um = (p: Port): Port => {
      const neu = jePort.get(p.id)
      if (neu === undefined) return p
      return p.contentLabel?.trim() ? { ...p, contentLabel: neu } : { ...p, name: neu }
    }
    const patch: Partial<EquipmentItem> = {}
    const geraet = meine.find((z) => z.art === 'device')
    if (geraet) patch.name = geraet.empfangen
    if (jePort.size > 0) {
      patch.inputs = e.inputs.map(um)
      patch.outputs = e.outputs.map(um)
    }
    return [{ id: e.id, patch }]
  })
}

/** Änderungsliste für die Gegenrichtung: was am Gerät umzubenennen wäre. */
export const namenAenderungsliste = (
  zeilen: readonly NamenZeile[],
  gewaehlt: ReadonlySet<string>,
  kopf: readonly string[],
): CsvTable => ({
  headers: [...kopf],
  rows: zeilen
    .filter((z) => z.status === 'anders' && gewaehlt.has(z.key))
    .map((z) => [z.geraet, z.art, z.nmosId, z.empfangen, z.planName]),
})
