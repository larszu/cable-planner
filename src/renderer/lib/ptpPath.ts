// Der PTP-Pfad (#1363): von jeder erklaerten Uhr durch die Switche ihres
// Netzes bis zu den Geraeten. Je Link ist das der Uhr zugewandte Ende Leader,
// das andere Follower. `ptpPlan.ts` kennt Domaenen und Rollen, aber nicht,
// welcher Switch zwischen Uhr und Empfaenger liegt.
//
// REIN: keine Uhr, kein Store, kein IO.
import type { Cable } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import type { PtpRole } from '../types/network'
import type { CsvCell, CsvTable } from './csv'
import { spalten } from './kanonisch'
import type { MediaTopology, NetLink } from './mediaNetwork'
import { deviceInterfaces } from './networkInterfaces'
import { portDisplayLabel } from './portLabel'
import { befund, satz, type Satz } from './satz'
import { AUDIO_MULTICAST, VIDEO_MULTICAST } from './venueNetworkRequest'

export interface PtpHop {
  netId: string
  netName: string
  /** Die Uhr, von der dieser Pfad ausgeht. */
  clockId: string
  domain: number | undefined
  /** Abstand zur Uhr in Links, ab 1. */
  hop: number
  leaderId: string
  leaderPort: string
  followerId: string
  followerPort: string
  /** Rolle des Geraets am Follower-Ende. */
  followerRole: PtpRole
}

export type PtpPathFindingKind = 'no-clock' | 'not-boundary' | 'domain-mismatch'

export const PTP_PATH_FINDING_LABEL: Readonly<Record<PtpPathFindingKind, string>> = {
  'no-clock': 'Network without a clock',
  'not-boundary': 'Switch on the clock path is not a boundary clock',
  'domain-mismatch': 'Device on another domain than its clock',
}

export const PTP_PATH_FINDING_SEVERITY: Readonly<Record<PtpPathFindingKind, 'warning' | 'info'>> = {
  'no-clock': 'warning',
  'not-boundary': 'info',
  'domain-mismatch': 'warning',
}

export interface PtpPathFinding {
  kind: PtpPathFindingKind
  text: string
  satz?: Satz
  netId: string
  deviceIds: string[]
}

export interface PtpPath {
  hops: PtpHop[]
  findings: PtpPathFinding[]
}

const rolle = (e: EquipmentItem | undefined): PtpRole => {
  const rollen = e ? deviceInterfaces(e).map((n) => n.ptpRole ?? 'unspecified') : []
  return rollen.find((r) => r === 'grandmaster') ?? rollen.find((r) => r === 'boundary') ?? rollen.find((r) => r === 'slave') ?? 'unspecified'
}

const domaenen = (e: EquipmentItem | undefined): number[] => [
  ...new Set((e ? deviceInterfaces(e) : []).map((n) => n.ptpDomain).filter((d): d is number => typeof d === 'number')),
]

export function buildPtpPath(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  topo: MediaTopology,
): PtpPath {
  const byId = new Map(equipment.map((e) => [e.id, e]))
  const kabel = new Map(cables.map((c) => [c.id, c]))
  const name = (id: string) => byId.get(id)?.name ?? id
  const portName = (l: NetLink, geraet: string): string => {
    const c = l.cableIds.map((id) => kabel.get(id)).find((x) => x && (x.fromEquipmentId === geraet || x.toEquipmentId === geraet))
    if (!c) return ''
    const portId = c.fromEquipmentId === geraet ? c.fromPortId : c.toPortId
    const e = byId.get(geraet)
    const p = e ? [...e.inputs, ...e.outputs].find((x) => x.id === portId) : undefined
    return p ? portDisplayLabel(p) : ''
  }
  const uhren = equipment.filter((e) => rolle(e) === 'grandmaster')
  /** Geraete mit taktabhaengiger Essenz — Licht ueber IP haengt an keinem PTP. */
  const getaktet = new Set(
    topo.ports.filter((p) => VIDEO_MULTICAST.has(p.standard) || AUDIO_MULTICAST.has(p.standard)).map((p) => p.equipmentId),
  )

  const hops: PtpHop[] = []
  const findings: PtpPathFinding[] = []
  const gemeldet = new Set<string>()

  for (const net of topo.nets) {
    if (!net.media) continue
    const links = topo.links.filter((l) => l.netId === net.id)
    const nachbarn = new Map<string, { zu: string; link: NetLink }[]>()
    for (const l of links) {
      nachbarn.set(l.a, [...(nachbarn.get(l.a) ?? []), { zu: l.b, link: l }])
      nachbarn.set(l.b, [...(nachbarn.get(l.b) ?? []), { zu: l.a, link: l }])
    }
    const imNetz = [...nachbarn.keys()]
    const uhrenHier = uhren.filter((u) => nachbarn.has(u.id))
    const braucht = imNetz.filter((id) => getaktet.has(id))

    if (uhrenHier.length === 0) {
      // Nur melden, wenn irgendwo eine Uhr erklaert ist: ein Plan ohne jede
      // PTP-Angabe hat die Erinnerung `st2110-no-ptp`, nicht je Netz eine Warnung.
      if (uhren.length && braucht.length) {
        findings.push({
          kind: 'no-clock',
          ...befund(
            satz('ptpPath.text.noClock', '{netz} carries clocked essence for {n} device(s), and no declared clock is connected to it.', {
              netz: net.name,
              n: braucht.length,
            }),
          ),
          netId: net.id,
          deviceIds: net.switchIds,
        })
      }
      continue
    }

    const domainsHier = new Set(uhrenHier.flatMap((u) => domaenen(u)))
    for (const uhr of uhrenHier) {
      const domain = domaenen(uhr)[0]
      const tiefe = new Map<string, number>([[uhr.id, 0]])
      const offen = [uhr.id]
      while (offen.length) {
        const k = offen.shift()!
        if (k !== uhr.id && !topo.netOfSwitch.has(k)) continue
        for (const n of nachbarn.get(k) ?? []) {
          if (tiefe.has(n.zu)) continue
          tiefe.set(n.zu, tiefe.get(k)! + 1)
          offen.push(n.zu)
          hops.push({
            netId: net.id,
            netName: net.name,
            clockId: uhr.id,
            domain,
            hop: tiefe.get(n.zu)!,
            leaderId: k,
            leaderPort: portName(n.link, k),
            followerId: n.zu,
            followerPort: portName(n.link, n.zu),
            followerRole: rolle(byId.get(n.zu)),
          })
        }
      }
    }

    for (const id of net.switchIds) {
      if (rolle(byId.get(id)) !== 'unspecified' || gemeldet.has(`bc:${id}`) || !braucht.length) continue
      gemeldet.add(`bc:${id}`)
      findings.push({
        kind: 'not-boundary',
        ...befund(
          satz(
            'ptpPath.text.notBoundary',
            '{switch} sits between the clock and the devices in {netz} and states no PTP role. A switch that forwards PTP unaware adds jitter with every hop; ST 2059-2 expects a boundary or transparent clock.',
            { switch: name(id), netz: net.name },
          ),
        ),
        netId: net.id,
        deviceIds: [id],
      })
    }

    if (domainsHier.size) {
      for (const id of imNetz) {
        if (uhrenHier.some((u) => u.id === id)) continue
        const eigene = domaenen(byId.get(id))
        // Ein Geraet an zwei Netzen darf je Netz eine andere Domaene fahren:
        // gemeldet wird nur, wenn KEINE seiner Domaenen zu einer Uhr hier passt.
        if (!eigene.length || eigene.some((d) => domainsHier.has(d)) || gemeldet.has(`dom:${net.id}:${id}`)) continue
        gemeldet.add(`dom:${net.id}:${id}`)
        findings.push({
          kind: 'domain-mismatch',
          ...befund(
            satz('ptpPath.text.domainMismatch', '{geraet} is on PTP domain {eigene}; the clock that reaches it through {netz} is on domain {uhr}.', {
              geraet: name(id),
              eigene: eigene.join(', '),
              netz: net.name,
              uhr: [...domainsHier].join(', '),
            }),
          ),
          netId: net.id,
          deviceIds: [id],
        })
      }
    }
  }
  return { hops, findings }
}

/** Eine Zeile je Link auf dem Weg von der Uhr. */
export function ptpPathTable(path: PtpPath, equipment: readonly EquipmentItem[]): CsvTable {
  const name = new Map(equipment.map((e) => [e.id, e.name]))
  const rows: CsvCell[][] = path.hops.map((h) => [
    h.netName,
    name.get(h.clockId) ?? h.clockId,
    h.domain ?? '',
    h.hop,
    name.get(h.leaderId) ?? h.leaderId,
    h.leaderPort,
    name.get(h.followerId) ?? h.followerId,
    h.followerPort,
    h.followerRole === 'unspecified' ? '' : h.followerRole,
  ])
  return {
    headers: spalten(['Network', 'Clock', 'Domain', 'Hop', 'Leader', 'Leader port', 'Follower', 'Follower port', 'Role']),
    rows,
  }
}
