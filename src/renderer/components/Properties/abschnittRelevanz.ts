import type { EquipmentItem, Port } from '../../types/equipment'
import { siehtAusWieDisplay } from '../../lib/displayHeuristik'

/**
 * ISSUE #1420 — „Geraete-Eigenschaften mit allen Modulen aktiv ist sehr
 * unuebersichtlich, generell noch sehr voll." (Lars, 2026-12-01)
 *
 * Zwei Fragen je Abschnitt, an EINER Stelle beantwortet statt in jedem
 * Abschnitt anders:
 *
 *   sichtbar   Passt der Abschnitt zu diesem Geraet? DMX an einem Monitor,
 *              Hausanschluss ohne Gebaeudedatei, Schaltung an einem Geraet
 *              ohne Ein- UND Ausgang — das ist Laerm. Aber: ein Abschnitt, in
 *              dem schon etwas steht, bleibt IMMER sichtbar. Sonst waere ein
 *              Wert, den jemand an einem falsch kategorisierten Geraet
 *              eingetragen hat, unerreichbar — die Heuristik darf irren, die
 *              Daten duerfen dabei nicht verschwinden.
 *   leer       Steht in keinem Feld des Abschnitts etwas? Dann ist er eine
 *              Zeile („DMX · nicht gesetzt  +") statt eines Kastens.
 *
 * `felder` ist die Liste der Geraetefelder, die der Abschnitt bearbeitet.
 * `tests/eigenschaftenAbschnitte.test.ts` gleicht sie gegen ALLE Felder von
 * `EquipmentItem` ab: ein neues Feld muss einem Abschnitt oder einer
 * begruendeten Ausnahme zugeordnet werden.
 */

export interface AbschnittKontext {
  /** Liegt eine Gebaeudedatei (Facility-Planner) im Projekt? */
  hausAuskunft: boolean
}

interface Regel {
  felder: readonly (keyof EquipmentItem)[]
  /** Passt der Abschnitt zur Art des Geraets? Fehlt sie, passt er immer. */
  passt?: (e: EquipmentItem, k: AbschnittKontext) => boolean
}

const text = (e: EquipmentItem) => `${e.category ?? ''} ${e.name ?? ''}`.toLowerCase()
const ports = (e: EquipmentItem): Port[] => [...(e.inputs ?? []), ...(e.outputs ?? [])]
const steckerText = (p: Port) => `${(p as { type?: string }).type ?? ''} ${p.connectorType ?? ''}`.toLowerCase()

const istLicht = (e: EquipmentItem) =>
  /licht|light|lamp|leuchte|scheinwerfer|fixture|dimmer|moving|fresnel|spot|wash|\bpar\b|\bled\b|fluter|strahler/.test(text(e)) ||
  ports(e).some((p) => steckerText(p).includes('dmx'))

const istStrom = (e: EquipmentItem) =>
  /power|strom|verteil|distro|dimmer|\bups\b|usv|pdu|stromkreis|sicherung/.test(text(e))

const istAdapter = (e: EquipmentItem) =>
  e.isConverter === true || /adapter|konverter|converter|wandler/.test(text(e))

const hatNetz = (e: EquipmentItem) =>
  !!e.ipAddress ||
  /network|netzwerk|switch|router|kamera|camera|\bpc\b|computer|server|encoder|decoder|stream|ndi/.test(text(e)) ||
  ports(e).some((p) => /rj45|ethercon|ethernet|sfp|gg45|fiber|faser|opticalcon|lan/.test(steckerText(p)))

const istBildSenke = (e: EquipmentItem) =>
  (e.inputs?.length ?? 0) > 0 &&
  (siehtAusWieDisplay(e) ||
    /record|rekord|mixer|mischer|switcher|router|kreuzschiene|multiview|encoder|capture|stream|projector|beamer|media server|led processing|converter|konverter|video/.test(
      text(e),
    ))

export const ABSCHNITTE: Record<string, Regel> = {
  network: {
    felder: [
      'ipAddress', 'subnetMask', 'macAddress', 'gateway', 'managementVlanId', 'networkInterfaces',
      'primaryInterfaceRole', 'igmpQuerier', 'flowLimit', 'username', 'password',
      'serialNumber', 'inventoryUnitId', 'assetTag', 'internalNumber',
    ],
  },
  'network-config': {
    felder: ['vlans', 'dnsServers', 'mgmtUrl', 'firmware', 'portVlans'],
  },
  streams: { felder: ['streams'], passt: hatNetz },
  'source-identity': { felder: ['sourceIdentityId'], passt: (e) => (e.outputs?.length ?? 0) > 0 },
  modes: { felder: ['modes', 'activeModeId'] },
  power: { felder: ['powerConsumptionWatts', 'voltage', 'currentAmps'] },
  circuit: { felder: ['circuitKind'], passt: (e) => istLicht(e) || istStrom(e) },
  switching: {
    felder: ['plannedCrosspoints', 'controlTarget', 'controlProtocol', 'controlPort', 'controlText', 'controlCompanion', 'labelFollow'],
    passt: (e) => (e.inputs?.length ?? 0) > 0 && (e.outputs?.length ?? 0) > 0,
  },
  'camera-control': {
    felder: ['cameraControlPath', 'cameraControlFamily', 'cameraControlPort', 'bridgeCameraNumber'],
  },
  adapter: { felder: ['adapter'], passt: istAdapter },
  'sink-profile': { felder: ['senkenprofil'], passt: istBildSenke },
  dmx: {
    felder: ['dmxProfil', 'dmxModusId', 'dmxUniverse', 'dmxAdresse', 'dmxAdresseFestgesetzt'],
    passt: istLicht,
  },
  haus: { felder: ['hausPunktId', 'hausKlinkeId'], passt: (_e, k) => k.hausAuskunft },
  dimensions: { felder: ['widthMm', 'heightMm', 'depthMm'] },
  optional: {
    felder: ['manufacturerUrl', 'imageUrl', 'icon', 'priceEUR', 'rentPricePerDay', 'rentCurrency', 'verifiedBy', 'rentmanId'],
  },
  flags: {
    felder: ['nodeColor', 'packed', 'collapsed', 'isPatchPanel', 'isConverter', 'tcRole', 'tallyRole', 'embedderRole', 'isDistributionAmp'],
  },
  rack: {
    felder: ['isRackDevice', 'rackUnits', 'netboxPath', 'frontPanelImageUrl', 'rearPanelImageUrl', 'frontPanelCrop', 'rearPanelCrop'],
  },
  catalogue: { felder: ['deviceTypeId'] },
  lifecycle: {
    felder: [
      'installStatus', 'warrantyUntil', 'maintenanceIntervalDays', 'serviceHistory',
      'ownership', 'stockLocation', 'purchaseDate', 'supplier',
    ],
  },
}

/** Ein Wert gilt als gesetzt, wenn er mehr ist als die Vorgabe: `false`, `''`,
 *  leere Listen und leere Objekte sind „nichts eingetragen", `0` ist ein Wert. */
export const istGesetzt = (wert: unknown): boolean => {
  if (wert === undefined || wert === null || wert === false) return false
  if (typeof wert === 'string') return wert.trim().length > 0
  if (typeof wert === 'number') return !Number.isNaN(wert)
  if (Array.isArray(wert)) return wert.length > 0
  if (typeof wert === 'object') return Object.keys(wert as object).length > 0
  return true
}

export const abschnittHatDaten = (id: string, e: EquipmentItem): boolean =>
  (ABSCHNITTE[id]?.felder ?? []).some((f) => istGesetzt(e[f]))

/** Leer heisst: der Abschnitt ist bekannt UND in keinem seiner Felder steht etwas.
 *  Unbekannte Abschnitte (Aktionen wie Drucken) sind nie „leer". */
export const abschnittLeer = (id: string, e: EquipmentItem): boolean =>
  id in ABSCHNITTE && !abschnittHatDaten(id, e)

export const abschnittSichtbar = (id: string, e: EquipmentItem, k: AbschnittKontext): boolean => {
  const regel = ABSCHNITTE[id]
  if (!regel?.passt) return true
  return regel.passt(e, k) || abschnittHatDaten(id, e)
}
