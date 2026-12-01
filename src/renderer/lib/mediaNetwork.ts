// Das Mediennetz, abgeleitet aus dem Plan (#1363).
//
// Ein Netz ist die Menge der Switche, die untereinander verkabelt sind. Ein
// Geraet haengt daran ueber ein Kabel oder ueber „Switch" an einer
// Schnittstelle. Daraus folgen Rot/Blau, moegliche Empfaenger je Fluss und die
// Last je Link — ohne eigenes Feld.
//
// LAST JE LINK ist der ungeblockte Fall: fuer einen Link, der das Netz in zwei
// Seiten teilt, je Standard das Kleinere aus „was die eine Seite sendet" und
// „was die andere empfangen kann". Wer wirklich was abonniert, entscheidet
// der Controller im Betrieb; ausgelegt wird auf den Fall, dass es jeder tut.
// Links in einem Ring oder Verbund (keine Bruecke) bleiben ohne Zahl — wie
// sich die Last dort verteilt, steht nicht im Plan.
//
// REIN: keine Uhr, kein Store, kein IO.
import type { Cable } from '../types/cable'
import type { ConnectorType, EquipmentItem, Port } from '../types/equipment'
import type { NetworkInterfaceRole } from '../types/network'
import { kabelLastMbps, linkCapacityMbpsForStandard, type SignalStandard } from '../types/cableSpec'
import type { VideoFormatId } from '../types/videoFormat'
import { detectNetworkDevice } from './deviceKind'
import { deviceInterfaces } from './networkInterfaces'
import { durchBlenden, gegenendenJePort, isPatchPanelDevice } from './patchPanel'
import { portDisplayLabel } from './portLabel'
import { AUDIO_MULTICAST, LIGHTING_MULTICAST, VIDEO_MULTICAST } from './venueNetworkRequest'

export const isEssenceStandard = (s: SignalStandard | undefined): s is SignalStandard =>
  !!s && (VIDEO_MULTICAST.has(s) || AUDIO_MULTICAST.has(s) || LIGHTING_MULTICAST.has(s))

/** Was ein Steckplatz traegt, wo der Port keinen Ethernet-Standard nennt. */
const STECKPLATZ_MBPS: Partial<Record<ConnectorType, number>> = {
  SFP: 1000,
  'SFP+': 10000,
  SFP28: 25000,
  QSFP: 40000,
  QSFP28: 100000,
  'QSFP-DD': 400000,
}

export const portCapacityMbps = (p: Port | undefined): number | undefined =>
  linkCapacityMbpsForStandard(p?.standard) ?? (p ? STECKPLATZ_MBPS[p.connectorType] : undefined)

export interface MediaNet {
  /** Kleinste Switch-Id des Netzes — stabil, solange der Switch bleibt. */
  id: string
  /** Name des ersten Switches, bei mehreren mit „+n". */
  name: string
  switchIds: string[]
  /** Aus den Rollen der Schnittstellen, die in dieses Netz zeigen. */
  role: NetworkInterfaceRole
  /** Traegt es Medien? Steuer- und Verwaltungsnetze nicht. */
  media: boolean
}

export interface NetLink {
  /** Erste Kabel-Id, sonst `a|b` (nur ueber die Schnittstelle erklaert). */
  id: string
  /** Parallele Kabel zwischen denselben beiden Enden zaehlen als ein Verbund. */
  cableIds: string[]
  a: string
  b: string
  netId: string
  /** Summe der parallelen Kabel; `undefined`, sobald eines nichts nennt. */
  capacityMbps?: number
}

export interface EssencePort {
  equipmentId: string
  portId: string
  /** „Kamera 1 · IP OUT 1". */
  label: string
  standard: SignalStandard
  mbps: number
  richtung: 'send' | 'receive'
}

export interface MediaTopology {
  nets: MediaNet[]
  netOfSwitch: ReadonlyMap<string, string>
  links: NetLink[]
  /** Geraet (kein Switch) -> Mediennetze, an denen es haengt, Rot vor Blau. */
  netsOfDevice: ReadonlyMap<string, string[]>
  /** Essenz-Anschluesse der Geraete, die an einem Mediennetz haengen. */
  ports: EssencePort[]
}

/**
 * Die Essenz-Anschluesse der genannten Geraete: Ausgaenge senden, Eingaenge
 * empfangen. Der Standard steht am Port, sonst am ersten Kabel daran.
 */
export function essencePorts(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  defaultVideoFormat?: VideoFormatId,
): EssencePort[] {
  const amPort = new Map<string, Cable>()
  for (const c of cables) {
    if (!isEssenceStandard(c.standard)) continue
    for (const k of [`${c.fromEquipmentId}:${c.fromPortId}`, `${c.toEquipmentId}:${c.toPortId}`]) if (!amPort.has(k)) amPort.set(k, c)
  }
  const ports: EssencePort[] = []
  for (const e of equipment) {
    const lies = (liste: readonly Port[], richtung: EssencePort['richtung']) => {
      for (const p of liste) {
        const c = amPort.get(`${e.id}:${p.id}`)
        const standard = isEssenceStandard(p.standard) ? p.standard : c?.standard
        if (!isEssenceStandard(standard)) continue
        ports.push({
          equipmentId: e.id,
          portId: p.id,
          label: `${e.name} · ${portDisplayLabel(p)}`,
          standard,
          mbps: kabelLastMbps({ standard, videoFormat: c?.videoFormat }, defaultVideoFormat) ?? 0,
          richtung,
        })
      }
    }
    lies(e.outputs, 'send')
    lies(e.inputs, 'receive')
  }
  return ports
}

const LEER: MediaTopology = { nets: [], netOfSwitch: new Map(), links: [], netsOfDevice: new Map(), ports: [] }

const STROM = /230V|power|schuko|^IEC|NEMA|Cam-Lok|Eurostecker/i
const ROLLEN_RANG: Record<NetworkInterfaceRole, number> = {
  'media-primary': 0,
  unspecified: 1,
  'media-secondary': 2,
  control: 3,
  management: 4,
}

export function buildMediaTopology(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  defaultVideoFormat?: VideoFormatId,
): MediaTopology {
  const byId = new Map(equipment.map((e) => [e.id, e]))
  const switchIds = new Set(equipment.filter((e) => detectNetworkDevice(e) === 'switch').map((e) => e.id))
  if (switchIds.size === 0) return LEER

  const portOf = (eqId: string, portId: string): Port | undefined => {
    const e = byId.get(eqId)
    return e ? [...e.inputs, ...e.outputs].find((p) => p.id === portId) : undefined
  }
  const enden = gegenendenJePort(cables)
  /** Vom Kabelende durch Blenden bis zum Geraet. */
  const hinter = (equipmentId: string, portId: string) =>
    switchIds.has(equipmentId) ? { equipmentId, portId } : durchBlenden({ equipmentId, portId }, byId, enden).ende

  // ── Kanten: jedes Kabel, das an einem Switch endet ────────────────────────
  interface Kante { a: string; b: string; cableIds: string[]; mbps: number; offen: boolean }
  const kanten = new Map<string, Kante>()
  const kante = (a: string, b: string): Kante => {
    const [x, y] = a < b ? [a, b] : [b, a]
    const k = `${x}|${y}`
    let e = kanten.get(k)
    if (!e) kanten.set(k, (e = { a: x, b: y, cableIds: [], mbps: 0, offen: false }))
    return e
  }
  // Ein Weg Switch – Patchfeld – Switch besteht aus zwei Kabeln, ist aber ein Link.
  const verbraucht = new Set<string>()
  for (const c of cables) {
    const vonSw = switchIds.has(c.fromEquipmentId)
    const nachSw = switchIds.has(c.toEquipmentId)
    if (!vonSw && !nachSw) continue
    const pVon = portOf(c.fromEquipmentId, c.fromPortId)
    const pNach = portOf(c.toEquipmentId, c.toPortId)
    if (c.layer === 'power' || STROM.test(pVon?.connectorType ?? '') || STROM.test(pNach?.connectorType ?? '')) continue
    if (verbraucht.has(`${c.fromEquipmentId}:${c.fromPortId}`) || verbraucht.has(`${c.toEquipmentId}:${c.toPortId}`)) continue
    const von = hinter(c.fromEquipmentId, c.fromPortId)
    const nach = hinter(c.toEquipmentId, c.toPortId)
    const a = byId.get(von.equipmentId)
    const b = byId.get(nach.equipmentId)
    if (!a || !b || a.id === b.id) continue
    if ((!switchIds.has(a.id) && isPatchPanelDevice(a)) || (!switchIds.has(b.id) && isPatchPanelDevice(b))) continue
    verbraucht.add(`${von.equipmentId}:${von.portId}`).add(`${nach.equipmentId}:${nach.portId}`)
    const e = kante(a.id, b.id)
    e.cableIds.push(c.id)
    const caps = [
      portCapacityMbps(pVon),
      portCapacityMbps(pNach),
      portCapacityMbps(portOf(von.equipmentId, von.portId)),
      portCapacityMbps(portOf(nach.equipmentId, nach.portId)),
    ].filter((n): n is number => n !== undefined)
    if (caps.length) e.mbps += Math.min(...caps)
    else e.offen = true
  }

  // ── Schnittstellen: Zugehoerigkeit ohne Kabel, und die Rolle des Netzes ───
  const stimmen = new Map<string, NetworkInterfaceRole[]>()
  const stimme = (switchId: string, role: NetworkInterfaceRole) => {
    if (role === 'unspecified') return
    stimmen.set(switchId, [...(stimmen.get(switchId) ?? []), role])
  }
  for (const e of equipment) {
    for (const nic of deviceInterfaces(e)) {
      if (switchIds.has(e.id)) {
        stimme(e.id, nic.role)
        continue
      }
      const amPort = nic.portId
        ? (enden.get(nic.portId) ?? []).map((x) => hinter(x.equipmentId, x.portId).equipmentId).find((id) => switchIds.has(id))
        : undefined
      const sw = nic.switchEquipmentId && switchIds.has(nic.switchEquipmentId) ? nic.switchEquipmentId : amPort
      if (!sw) continue
      stimme(sw, nic.role)
      if (!kanten.has(e.id < sw ? `${e.id}|${sw}` : `${sw}|${e.id}`)) kante(e.id, sw).offen = true
    }
  }

  // ── Netze: Switche, die untereinander verkabelt sind ──────────────────────
  const eltern = new Map<string, string>([...switchIds].map((id) => [id, id]))
  const wurzel = (id: string): string => {
    let w = id
    while (eltern.get(w) !== w) w = eltern.get(w)!
    eltern.set(id, w)
    return w
  }
  for (const e of kanten.values()) {
    if (!switchIds.has(e.a) || !switchIds.has(e.b)) continue
    const [x, y] = [wurzel(e.a), wurzel(e.b)].sort()
    if (x !== y) eltern.set(y, x)
  }
  const gruppen = new Map<string, string[]>()
  for (const id of [...switchIds].sort()) {
    const w = wurzel(id)
    gruppen.set(w, [...(gruppen.get(w) ?? []), id])
  }
  const netOfSwitch = new Map<string, string>()
  const nets: MediaNet[] = [...gruppen.values()].map((ids) => {
    const zahl = new Map<NetworkInterfaceRole, number>()
    for (const r of ids.flatMap((id) => stimmen.get(id) ?? [])) zahl.set(r, (zahl.get(r) ?? 0) + 1)
    const role = [...zahl.entries()].sort((x, y) => y[1] - x[1] || ROLLEN_RANG[x[0]] - ROLLEN_RANG[y[0]])[0]?.[0] ?? 'unspecified'
    const namen = ids.map((id) => byId.get(id)!.name).sort((x, y) => x.localeCompare(y, 'de'))
    for (const id of ids) netOfSwitch.set(id, ids[0])
    return {
      id: ids[0],
      name: namen.length > 1 ? `${namen[0]} +${namen.length - 1}` : namen[0],
      switchIds: ids,
      role,
      media: role !== 'control' && role !== 'management',
    }
  })
  nets.sort((x, y) => ROLLEN_RANG[x.role] - ROLLEN_RANG[y.role] || x.name.localeCompare(y.name, 'de'))
  const netById = new Map(nets.map((n) => [n.id, n]))

  const links: NetLink[] = []
  const netsOfDevice = new Map<string, string[]>()
  for (const e of kanten.values()) {
    const sw = switchIds.has(e.a) ? e.a : e.b
    const netId = netOfSwitch.get(sw)!
    links.push({
      id: e.cableIds[0] ?? `${e.a}|${e.b}`,
      cableIds: e.cableIds,
      a: e.a,
      b: e.b,
      netId,
      ...(e.cableIds.length && !e.offen ? { capacityMbps: e.mbps } : {}),
    })
    const geraet = !switchIds.has(e.a) ? e.a : !switchIds.has(e.b) ? e.b : undefined
    if (geraet && netById.get(netId)!.media && !netsOfDevice.get(geraet)?.includes(netId))
      netsOfDevice.set(geraet, [...(netsOfDevice.get(geraet) ?? []), netId])
  }
  const rang = new Map(nets.map((n, i) => [n.id, i]))
  for (const liste of netsOfDevice.values()) liste.sort((x, y) => rang.get(x)! - rang.get(y)!)

  const ports = essencePorts(
    equipment.filter((e) => netsOfDevice.has(e.id)),
    cables,
    defaultVideoFormat,
  )
  return { nets, netOfSwitch, links, netsOfDevice, ports }
}

/** Empfaenger, die einen Sender ueber ein gemeinsames Mediennetz erreichen koennen. */
export const reachableReceivers = (topo: MediaTopology, equipmentId: string, standard: SignalStandard): EssencePort[] => {
  const netze = topo.netsOfDevice.get(equipmentId) ?? []
  return topo.ports.filter(
    (p) =>
      p.richtung === 'receive' &&
      p.standard === standard &&
      p.equipmentId !== equipmentId &&
      (topo.netsOfDevice.get(p.equipmentId) ?? []).some((n) => netze.includes(n)),
  )
}

/** Der Weg eines Flusses durch seine Netze: Kabel und Geraete bis zu jedem Empfaenger. */
export function flowPath(
  topo: MediaTopology,
  equipmentId: string,
  standard: SignalStandard,
): { cableIds: string[]; equipmentIds: string[] } {
  const ziele = new Set(reachableReceivers(topo, equipmentId, standard).map((p) => p.equipmentId))
  const kabel = new Set<string>()
  const geraete = new Set<string>([equipmentId])
  for (const netId of topo.netsOfDevice.get(equipmentId) ?? []) {
    const nachbarn = new Map<string, { zu: string; link: NetLink }[]>()
    for (const l of topo.links) {
      if (l.netId !== netId) continue
      nachbarn.set(l.a, [...(nachbarn.get(l.a) ?? []), { zu: l.b, link: l }])
      nachbarn.set(l.b, [...(nachbarn.get(l.b) ?? []), { zu: l.a, link: l }])
    }
    const her = new Map<string, { von: string; link: NetLink }>()
    const offen = [equipmentId]
    const gesehen = new Set(offen)
    while (offen.length) {
      const k = offen.shift()!
      // Endgeraete leiten nicht weiter.
      if (k !== equipmentId && !topo.netOfSwitch.has(k)) continue
      for (const n of nachbarn.get(k) ?? []) {
        if (gesehen.has(n.zu)) continue
        gesehen.add(n.zu)
        her.set(n.zu, { von: k, link: n.link })
        offen.push(n.zu)
      }
    }
    for (const ziel of ziele) {
      for (let k = ziel, s = her.get(k); s; k = s.von, s = her.get(k)) {
        geraete.add(k).add(s.von)
        for (const id of s.link.cableIds) kabel.add(id)
      }
    }
  }
  return { cableIds: [...kabel], equipmentIds: [...geraete] }
}

export interface LinkLoad {
  link: NetLink
  net: MediaNet
  /** Last von `link.a` nach `link.b` und zurueck, in Mbps. */
  ab: number
  ba: number
  /** Fluesse in der staerker belasteten Richtung. */
  flows: number
}

/** Last je Link, der sein Netz in zwei Seiten teilt. */
export function linkLoads(topo: MediaTopology): LinkLoad[] {
  const out: LinkLoad[] = []
  const portsJeGeraet = new Map<string, EssencePort[]>()
  for (const p of topo.ports) portsJeGeraet.set(p.equipmentId, [...(portsJeGeraet.get(p.equipmentId) ?? []), p])

  for (const net of topo.nets) {
    if (!net.media) continue
    const links = topo.links.filter((l) => l.netId === net.id)
    const nachbarn = new Map<string, { zu: string; link: NetLink }[]>()
    for (const l of links) {
      nachbarn.set(l.a, [...(nachbarn.get(l.a) ?? []), { zu: l.b, link: l }])
      nachbarn.set(l.b, [...(nachbarn.get(l.b) ?? []), { zu: l.a, link: l }])
    }
    const alle = [...nachbarn.keys()]
    for (const l of links) {
      const seiteA = new Set<string>([l.a])
      const offen = [l.a]
      while (offen.length) {
        for (const n of nachbarn.get(offen.pop()!) ?? []) {
          if (n.link === l || seiteA.has(n.zu)) continue
          seiteA.add(n.zu)
          offen.push(n.zu)
        }
      }
      if (seiteA.has(l.b)) continue
      const summe = (ids: Iterable<string>, richtung: EssencePort['richtung']) => {
        const m = new Map<SignalStandard, { mbps: number; n: number }>()
        for (const id of ids)
          for (const p of portsJeGeraet.get(id) ?? []) {
            if (p.richtung !== richtung) continue
            const x = m.get(p.standard) ?? { mbps: 0, n: 0 }
            m.set(p.standard, { mbps: x.mbps + p.mbps, n: x.n + 1 })
          }
        return m
      }
      const seiteB = alle.filter((id) => !seiteA.has(id))
      const last = (von: Iterable<string>, nach: Iterable<string>) => {
        const s = summe(von, 'send')
        const r = summe(nach, 'receive')
        let mbps = 0
        let n = 0
        for (const [std, x] of s) {
          const y = r.get(std)
          if (!y) continue
          mbps += Math.min(x.mbps, y.mbps)
          n += Math.min(x.n, y.n)
        }
        return { mbps, n }
      }
      const ab = last(seiteA, seiteB)
      const ba = last(seiteB, seiteA)
      out.push({ link: l, net, ab: ab.mbps, ba: ba.mbps, flows: ab.mbps >= ba.mbps ? ab.n : ba.n })
    }
  }
  return out
}
