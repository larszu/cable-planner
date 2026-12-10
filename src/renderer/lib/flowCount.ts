// Fluesse je Geraet (#1363): wie viele Sender und Empfaenger ein Gateway
// traegt, mit welcher Last, und ob das ueber seine Grenze geht.
//
// REIN: keine Uhr, kein Store, kein IO.
import type { Cable } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import type { VideoFormatId } from '../types/videoFormat'
import type { CsvTable } from './csv'
import { detectNetworkDevice } from './deviceKind'
import { spalten } from './kanonisch'
import { essencePorts } from './mediaNetwork'

export interface DeviceFlows {
  equipmentId: string
  name: string
  senders: number
  receivers: number
  sendMbps: number
  receiveMbps: number
  /** Die Grenze des Geraets, wo eine genannt ist. */
  maxSenders?: number
  maxReceivers?: number
}

export const flowsOverLimit = (f: DeviceFlows): boolean =>
  (f.maxSenders !== undefined && f.senders > f.maxSenders) ||
  (f.maxReceivers !== undefined && f.receivers > f.maxReceivers)

/** Eine Zeile je Geraet, das Essenz sendet oder empfaengt. Switche reichen nur weiter. */
export function deviceFlows(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  defaultVideoFormat?: VideoFormatId,
): DeviceFlows[] {
  const geraete = equipment.filter((e) => detectNetworkDevice(e) !== 'switch')
  const zeilen = new Map<string, DeviceFlows>()
  for (const p of essencePorts(geraete, cables, defaultVideoFormat)) {
    let z = zeilen.get(p.equipmentId)
    if (!z) {
      const e = geraete.find((x) => x.id === p.equipmentId)!
      z = {
        equipmentId: e.id,
        name: e.name,
        senders: 0,
        receivers: 0,
        sendMbps: 0,
        receiveMbps: 0,
        ...(e.flowLimit?.senders !== undefined ? { maxSenders: e.flowLimit.senders } : {}),
        ...(e.flowLimit?.receivers !== undefined ? { maxReceivers: e.flowLimit.receivers } : {}),
      }
      zeilen.set(e.id, z)
    }
    if (p.richtung === 'send') {
      z.senders += 1
      z.sendMbps += p.mbps
    } else {
      z.receivers += 1
      z.receiveMbps += p.mbps
    }
  }
  return [...zeilen.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

export function deviceFlowsTable(rows: readonly DeviceFlows[]): CsvTable {
  return {
    headers: spalten(['Device', 'Sending flows', 'Max. senders', 'Receiving flows', 'Max. receivers', 'Send Mbps', 'Receive Mbps']),
    rows: rows.map((r) => [
      r.name,
      r.senders,
      r.maxSenders ?? '',
      r.receivers,
      r.maxReceivers ?? '',
      Math.round(r.sendMbps),
      Math.round(r.receiveMbps),
    ]),
  }
}
