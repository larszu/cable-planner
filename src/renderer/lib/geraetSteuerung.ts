import type { EquipmentItem } from '../types/equipment'
import { isCameraDevice } from './cameraBridgeSite'
import { detectDeviceKind } from './deviceKind'
import { siehtAusWieDisplay } from './displayHeuristik'

/**
 * #1420 — was an einem Geraet LIVE bedient wird. REIN.
 *
 * Bis 2026-12 standen Kamerasteuerung, Green-GO live, Testbild und das
 * Live-Bild der Streams als Abschnitte in den Eigenschaften, zwischen
 * Feldern wie Spannung und Abmessungen. Eine laufende Verbindung ist keine
 * Eigenschaft. Sie gehoert in die Steuerung am Geraet (Hausregel „Steuerung
 * am Geraet im Canvas", Vorbild ATEM-Innenansicht); die Eigenschaften zeigen
 * nur noch den Knopf „Steuern".
 */
export type SteuerTeil = 'kamera' | 'greengo' | 'testbild' | 'stream'

export const steuerTeile = (e: EquipmentItem): SteuerTeil[] => {
  const teile: SteuerTeil[] = []
  if (isCameraDevice(e)) teile.push('kamera')
  if (detectDeviceKind(e) === 'greengo') teile.push('greengo')
  if (siehtAusWieDisplay(e)) teile.push('testbild')
  // Live-Bild und Scopes brauchen beide einen Strom, den das Geraet SENDET.
  if ((e.streams ?? []).some((s) => !!s.url?.trim() && s.direction !== 'receive')) teile.push('stream')
  return teile
}

export const hatSteuerung = (e: EquipmentItem): boolean => steuerTeile(e).length > 0
