import type { Cable, Kabelweg } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import type { LocationFrame } from '../types/location'
import { locationForEquipment } from './equipmentLocation'

export function bereichKabel(quelle?: EquipmentItem, rahmen: LocationFrame[] = [], wege: Kabelweg[] = []) {
  if (!quelle) return
  const ort = locationForEquipment(quelle, rahmen)
  const regel = ort?.kabelVorgabe
  if (!ort || !regel) return
  const weg = wege.find(w => w.id === regel.kabelwegId)
  const reserve = typeof regel.reserveProzent === 'number' && Number.isFinite(regel.reserveProzent) && regel.reserveProzent >= 0
    ? regel.reserveProzent : undefined
  if (!weg && reserve === undefined && !regel.specId) return
  return { name: ort.name, specId: regel.specId, reserveProzent: reserve, weg }
}

export function kabelReserve(c: Cable, standard: number) {
  return typeof c.reserveProzent === 'number' && Number.isFinite(c.reserveProzent) && c.reserveProzent >= 0 ? c.reserveProzent : standard
}
