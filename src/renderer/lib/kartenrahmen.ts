// #1393 — Karten in Rahmen stecken und ziehen. Reine Rechnung, kein Store,
// keine Sprache: Fehler kommen als Code zurueck, die Oberflaeche beschriftet.
// Das Modell steht in `types/kartenrahmen.ts`.
import { v4 as uuidv4 } from 'uuid'
import type { EquipmentItem, EquipmentTemplate, Port } from '../types/equipment'
import type { GesteckteKarte, Kartenrahmen } from '../types/kartenrahmen'

export type SteckFehler = 'kein-rahmen' | 'keine-karte' | 'familie' | 'voll' | 'belegt' | 'ausserhalb'

type Rahmen = Pick<EquipmentItem, 'kartenrahmen' | 'inputs' | 'outputs'>

export const slotBreiteVon = (breite: number | undefined): number =>
  Math.max(1, Math.round(breite ?? 1))

/** Belegung je Slot (Index 0 = Slot 1). Ueberlappende Karten: die erste gewinnt. */
export const slotBelegung = (rahmen: Kartenrahmen): Array<GesteckteKarte | undefined> => {
  const plaetze: Array<GesteckteKarte | undefined> = Array.from({ length: Math.max(0, rahmen.slots) })
  for (const k of [...(rahmen.karten ?? [])].sort((a, b) => a.slot - b.slot)) {
    for (let s = k.slot; s < k.slot + slotBreiteVon(k.slotBreite); s++) {
      if (s >= 1 && s <= plaetze.length && !plaetze[s - 1]) plaetze[s - 1] = k
    }
  }
  return plaetze
}

const passtAb = (
  plaetze: Array<GesteckteKarte | undefined>,
  slot: number,
  breite: number,
  raster: number,
): boolean => {
  if (slot < 1 || slot + breite - 1 > plaetze.length) return false
  if (raster > 1 && breite >= raster && (slot - 1) % raster !== 0) return false
  for (let s = slot; s < slot + breite; s++) if (plaetze[s - 1]) return false
  return true
}

/**
 * Der Slot, in den eine Karte dieser Breite kommt: der gewuenschte, sonst der
 * erste freie von links — so wie man einen Rahmen von Hand bestueckt.
 */
export const findeSlot = (
  rahmen: Kartenrahmen,
  breite: number,
  wunsch?: number,
): number | SteckFehler => {
  const plaetze = slotBelegung(rahmen)
  const raster = Math.max(1, Math.round(rahmen.raster ?? 1))
  if (wunsch !== undefined) {
    // Auf den falschen Slot eines Rasters gezogen: an den Anfang des Rasters,
    // so wie die Karte im echten Rahmen auch nur dort hineingeht.
    const start = raster > 1 && breite >= raster && wunsch >= 1 ? wunsch - ((wunsch - 1) % raster) : wunsch
    if (start < 1 || start + breite - 1 > plaetze.length) return 'ausserhalb'
    return passtAb(plaetze, start, breite, raster) ? start : 'belegt'
  }
  for (let s = 1; s <= plaetze.length; s++) if (passtAb(plaetze, s, breite, raster)) return s
  return 'voll'
}

const familieNorm = (f: string | undefined) => f?.trim().toLowerCase() || undefined

/** Prueft, ob die Vorlage eine Karte ist, die in diesen Rahmen passt. */
export const pruefeKarte = (rahmen: Kartenrahmen | undefined, vorlage: Pick<EquipmentTemplate, 'karte'>): SteckFehler | null => {
  if (!rahmen) return 'kein-rahmen'
  if (!vorlage.karte) return 'keine-karte'
  const a = familieNorm(rahmen.familie)
  const b = familieNorm(vorlage.karte.familie)
  if (a && b && a !== b) return 'familie'
  return null
}

const kartenPort = (p: Port, slot: number, kartenId: string): Port => {
  const name = p.name ?? ''
  return {
    ...p,
    id: uuidv4(),
    // Mit Slot-Praefix: in Patchliste und Etikett steht nur der Portname, und
    // zwanzig Karten mit je einem „SDI In 1" waeren dort ununterscheidbar.
    name: `S${slot} ${name}`.trim(),
    originalName: p.originalName ?? name,
    type: p.type ?? p.connectorType ?? 'Custom',
    connectorType: p.connectorType ?? 'Custom',
    kartenId,
  }
}

export type SteckErgebnis =
  | { patch: Rahmen; karte: GesteckteKarte }
  | { fehler: SteckFehler }

/** Steckt `vorlage` in den Rahmen und liefert den Patch fuer das Rahmen-Geraet. */
export const steckeKarte = (
  rahmenGeraet: Rahmen,
  vorlage: EquipmentTemplate,
  wunschSlot?: number,
): SteckErgebnis => {
  const rahmen = rahmenGeraet.kartenrahmen
  const fehler = pruefeKarte(rahmen, vorlage)
  if (fehler || !rahmen) return { fehler: fehler ?? 'kein-rahmen' }
  const breite = slotBreiteVon(vorlage.karte?.slotBreite)
  const slot = findeSlot(rahmen, breite, wunschSlot)
  if (typeof slot !== 'number') return { fehler: slot }
  const leistungW = vorlage.karte?.leistungW ?? vorlage.powerWatts ?? vorlage.powerConsumptionWatts
  const karte: GesteckteKarte = {
    id: uuidv4(),
    slot,
    slotBreite: breite,
    name: vorlage.name,
    ...(vorlage.deviceTypeId ? { deviceTypeId: vorlage.deviceTypeId } : {}),
    ...(leistungW !== undefined ? { leistungW } : {}),
    ...(vorlage.manufacturerUrl ? { manufacturerUrl: vorlage.manufacturerUrl } : {}),
  }
  const karten = [...(rahmen.karten ?? []), karte].sort((a, b) => a.slot - b.slot)
  return {
    karte,
    patch: {
      kartenrahmen: { ...rahmen, karten },
      inputs: [...rahmenGeraet.inputs, ...(vorlage.inputs ?? []).map((p) => kartenPort(p, slot, karte.id))],
      outputs: [...rahmenGeraet.outputs, ...(vorlage.outputs ?? []).map((p) => kartenPort(p, slot, karte.id))],
    },
  }
}

/** Zieht eine Karte; ihre Ports verschwinden mit ihr (Kabel daran raeumt der Store). */
export const zieheKarte = (
  rahmenGeraet: Rahmen,
  kartenId: string,
): { patch: Rahmen; entfernt: Set<string> } | null => {
  const rahmen = rahmenGeraet.kartenrahmen
  if (!rahmen?.karten?.some((k) => k.id === kartenId)) return null
  const entfernt = new Set(
    [...rahmenGeraet.inputs, ...rahmenGeraet.outputs].filter((p) => p.kartenId === kartenId).map((p) => p.id),
  )
  return {
    entfernt,
    patch: {
      kartenrahmen: { ...rahmen, karten: rahmen.karten.filter((k) => k.id !== kartenId) },
      inputs: rahmenGeraet.inputs.filter((p) => !entfernt.has(p.id)),
      outputs: rahmenGeraet.outputs.filter((p) => !entfernt.has(p.id)),
    },
  }
}

export interface RahmenBilanz {
  slots: number
  belegt: number
  leistungW: number
  budgetW?: number
  /** Karten ohne Leistungsangabe — die Summe ist dann eine Untergrenze. */
  ohneLeistung: number
  ueberlast: boolean
  /** Karten, die mehr ziehen als die Slot-Grenze ihrer Slots erlaubt. */
  ueberSlotGrenze: GesteckteKarte[]
  /** Karten, die ueber den Rahmen hinausragen oder sich Slots teilen. */
  konflikte: GesteckteKarte[]
}

export const rahmenBilanz = (rahmen: Kartenrahmen): RahmenBilanz => {
  const karten = rahmen.karten ?? []
  const plaetze = slotBelegung(rahmen)
  const konflikte = karten.filter((k) => {
    const breite = slotBreiteVon(k.slotBreite)
    if (k.slot < 1 || k.slot + breite - 1 > plaetze.length) return true
    for (let s = k.slot; s < k.slot + breite; s++) if (plaetze[s - 1] !== k) return true
    return false
  })
  // Auf 0,1 W gerundet: 10 x 4,6 W sind sonst 45,99999 W.
  const leistungW = Math.round(karten.reduce((sum, k) => sum + (k.leistungW ?? 0), 0) * 10) / 10
  return {
    slots: plaetze.length,
    belegt: plaetze.filter(Boolean).length,
    leistungW,
    budgetW: rahmen.budgetW,
    ohneLeistung: karten.filter((k) => k.leistungW === undefined).length,
    ueberlast: rahmen.budgetW !== undefined && leistungW > rahmen.budgetW,
    ueberSlotGrenze:
      rahmen.slotLeistungW === undefined
        ? []
        : karten.filter(
            (k) => k.leistungW !== undefined && k.leistungW > rahmen.slotLeistungW! * slotBreiteVon(k.slotBreite),
          ),
    konflikte,
  }
}
