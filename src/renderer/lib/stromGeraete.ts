// #1460 — Geraete aus der Bibliothek fuer die freie Strom-Seite (strom.html).
// Keine zweite Datenhaltung: die Namen und Leistungen kommen aus denselben
// Katalog-Templates wie im Planer, die Leistung ueber dieselbe Engstelle
// (`wattsWithSource`). Geraete ohne Leistungsangabe fehlen in der Liste — die
// Seite rechnet nicht mit einer geratenen Zahl.
import { listDeviceTypes, resolveDeviceType } from './deviceTypeRegistry'
import { wattsWithSource } from './equipmentSelectors'
import type { EquipmentItem } from '../types/equipment'

import type { StromGeraet } from './stromSuche'

let liste: StromGeraet[] | null = null

/** Alle Bibliotheks-Geraete mit angegebener Leistung, nach Name sortiert. */
export const stromGeraete = (): StromGeraet[] => {
  liste ??= listDeviceTypes().flatMap((c): StromGeraet[] => {
    const t = resolveDeviceType(c.id)?.template
    if (!t) return []
    const { watts } = wattsWithSource({ ...t, id: c.id, x: 0, y: 0 } as EquipmentItem)
    return watts > 0 ? [{ id: c.id, name: c.name, ...(c.category ? { category: c.category } : {}), watts: Math.round(watts) }] : []
  })
  return liste
}
