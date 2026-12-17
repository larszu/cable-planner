// ───────────────────────────────────────────────────────────────────────────
// Multicast: Mitschnitt oder IGMP-Snooping-Tabelle gegen den Plan stellen
// (#1391, Stufe 2 aus #1372).
//
// Der Plan (`multicastPlan.ts`) sagt, welche Gruppen es geben soll und wer sie
// abonniert. Das Netz sagt, was wirklich passiert. Dieser Baustein liest eines
// von beidem ein und stellt es nebeneinander. Er liest nur: nichts wird im Plan
// veraendert, jeder Unterschied ist ein Hinweis, keine Sperre.
//
// Zwei Quellen, ein Zwischenformat (`NetzBeobachtung`):
//   - Textexport einer IGMP-Snooping-Tabelle. Ein Export je Hersteller sieht
//     anders aus; gelesen wird die gemeinsame Form: je Zeile eine
//     Multicast-Gruppe, ggf. VLAN davor und eine Port-Liste dahinter
//     („Gi1/0/3, Gi1/0/5" oder „Et1 Et2"). Annahme, nicht herstellerbelegt.
//   - Klassisches pcap (Ethernet, IPv4): IGMP-Reports/-Leaves (Mitglieder,
//     mit Absender-IP) und UDP-Pakete an Multicast-Adressen (Sender).
//     Ein Mitschnitt kennt keine Switch-Ports, also gibt es daraus keinen
//     Port-Vergleich.
//
// Keine Anlagen-IPs im Repo: Tests und Beispiele benutzen nur die
// Dokumentationsbereiche (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24).
// ───────────────────────────────────────────────────────────────────────────

import type { EquipmentItem } from '../types/equipment'
import type { Cable } from '../types/cable'
import type { MulticastAssignment } from '../types/multicast'
import { intToIp, ipToInt, isMulticastAddress } from './multicastPlan'
import { buildMediaTopology, type MediaTopology } from './mediaNetwork'
import { portDisplayLabel } from './portLabel'
import { befund, satz, type Satz } from './satz'

export interface BeobachteteGruppe {
  address: string
  /** Switch-Ports mit Abonnenten (nur aus einer Snooping-Tabelle). */
  ports: string[]
  vlan?: string
  /** Absender-IPs, die an die Gruppe senden (aus pcap). */
  senders: string[]
  /** Absender-IPs, die die Gruppe abonniert haben (IGMP-Reports, aus pcap). */
  members: string[]
  /** Ziel-UDP-Ports, die an die Gruppe gesehen wurden (aus pcap). */
  udpPorts: number[]
}

export interface NetzBeobachtung {
  quelle: 'igmp-tabelle' | 'pcap'
  groups: BeobachteteGruppe[]
  /** Zeilen/Pakete, die nicht gelesen werden konnten — nur zum Anzeigen. */
  uebersprungen: number
}

const leer = (address: string): BeobachteteGruppe => ({
  address,
  ports: [],
  senders: [],
  members: [],
  udpPorts: [],
})

const hinzu = <T,>(liste: T[], x: T) => {
  if (!liste.includes(x)) liste.push(x)
}

// ───────────────────────────────────────────────────────────────────────────
// Textexport einer IGMP-Snooping-Tabelle
// ───────────────────────────────────────────────────────────────────────────

const IP = /\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/

/**
 * Liest eine Snooping-Tabelle als Text. Je Zeile die erste Multicast-Adresse;
 * davor eine kleine Zahl oder „Vlan 100" ist das VLAN, was hinter Typ/Version-
 * Woertern („igmp", „dynamic", „v2" …) steht, sind die Ports.
 */
export function parseIgmpTabelle(text: string): NetzBeobachtung {
  const nachAdresse = new Map<string, BeobachteteGruppe>()
  let uebersprungen = 0
  for (const zeile of text.split(/\r?\n/)) {
    const t = zeile.trim()
    if (!t || /^[-=+\s]+$/.test(t)) continue
    const m = IP.exec(t)
    if (!m || ipToInt(m[1]) === null || !isMulticastAddress(m[1])) {
      // Kopfzeilen („Vlan Group Type …") zaehlen nicht als uebersprungen.
      if (/\d/.test(t) && !/^(vlan|group|vid)\b/i.test(t)) uebersprungen++
      continue
    }
    const adresse = m[1]
    const g = nachAdresse.get(adresse) ?? leer(adresse)
    nachAdresse.set(adresse, g)
    const davor = t.slice(0, m.index)
    const vlan = /(?:vlan\s*)?(\d{1,4})\s*[:,]?\s*$/i.exec(davor)
    if (vlan && !g.vlan) g.vlan = vlan[1]
    const dahinter = t
      .slice(m.index + adresse.length)
      .replace(/(?<![\w/])(ports?|igmp|snooping|dynamic|static|v[123]|version\s*\d|include|exclude|\d+s?)(?![\w/])\s*:?/gi, ' ')
    for (const roh of dahinter.split(/[,\s]+/)) {
      const p = roh.replace(/^[([]|[)\]]$/g, '')
      // Ein Port hat Buchstaben und meist eine Nummer („Gi1/0/3", „Et1", „1/1/4").
      if (p && (/[a-z].*\d/i.test(p) || /^\d+(\/\d+)+$/.test(p))) hinzu(g.ports, p)
    }
  }
  return { quelle: 'igmp-tabelle', groups: sortiert(nachAdresse), uebersprungen }
}

const sortiert = (m: Map<string, BeobachteteGruppe>): BeobachteteGruppe[] =>
  [...m.values()].sort((a, b) => (ipToInt(a.address) ?? 0) - (ipToInt(b.address) ?? 0))

// ───────────────────────────────────────────────────────────────────────────
// Klassisches pcap
// ───────────────────────────────────────────────────────────────────────────

/**
 * Liest ein klassisches pcap (Magic a1b2c3d4 / d4c3b2a1, auch Nanosekunden-
 * Variante) mit Ethernet-Rahmen, optional mit einem 802.1Q-Tag. pcapng wird
 * nicht gelesen; der Aufrufer bekommt dann `null` und sagt das im Klartext.
 */
export function parsePcap(bytes: Uint8Array): NetzBeobachtung | null {
  if (bytes.length < 24) return null
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const magic = dv.getUint32(0, false)
  let klein: boolean
  if (magic === 0xa1b2c3d4 || magic === 0xa1b23c4d) klein = false
  else if (magic === 0xd4c3b2a1 || magic === 0x4d3cb2a1) klein = true
  else return null
  if (dv.getUint32(20, klein) !== 1) return null // nur Ethernet

  const nachAdresse = new Map<string, BeobachteteGruppe>()
  const gruppe = (a: string) => {
    let g = nachAdresse.get(a)
    if (!g) nachAdresse.set(a, (g = leer(a)))
    return g
  }
  let uebersprungen = 0
  let pos = 24
  while (pos + 16 <= bytes.length) {
    const len = dv.getUint32(pos + 8, klein)
    const start = pos + 16
    pos = start + len
    if (len < 14 || pos > bytes.length) {
      uebersprungen++
      if (pos > bytes.length) break
      continue
    }
    let o = start + 12
    let typ = dv.getUint16(o, false)
    if (typ === 0x8100) {
      o += 4
      typ = dv.getUint16(o, false)
    }
    o += 2
    if (typ !== 0x0800 || o + 20 > start + len) {
      uebersprungen++
      continue
    }
    const ihl = (bytes[o] & 0x0f) * 4
    const proto = bytes[o + 9]
    const quelle = intToIp(dv.getUint32(o + 12, false))
    const ziel = intToIp(dv.getUint32(o + 16, false))
    const nutz = o + ihl
    const ende = start + len
    if (proto === 2 && nutz + 8 <= ende) {
      const typIgmp = bytes[nutz]
      if (typIgmp === 0x16 || typIgmp === 0x12) {
        // v2-/v1-Report: Gruppe steht im Rumpf.
        const gr = intToIp(dv.getUint32(nutz + 4, false))
        if (isMulticastAddress(gr)) hinzu(gruppe(gr).members, quelle)
      } else if (typIgmp === 0x22) {
        // v3-Report: Gruppen-Records ab Byte 8; Typ 3/4/5 (to-ex, allow, ...) sind Beitritte.
        const n = dv.getUint16(nutz + 6, false)
        let r = nutz + 8
        for (let i = 0; i < n && r + 8 <= ende; i++) {
          const recTyp = bytes[r]
          const aux = bytes[r + 1]
          const quellen = dv.getUint16(r + 2, false)
          const gr = intToIp(dv.getUint32(r + 4, false))
          const beitritt = recTyp === 1 || recTyp === 2 || recTyp === 4 || (recTyp === 3 && quellen > 0)
          if (beitritt && isMulticastAddress(gr)) hinzu(gruppe(gr).members, quelle)
          r += 8 + quellen * 4 + aux * 4
        }
      }
      // 0x17 (Leave) und 0x11 (Query) zeigen keine Mitgliedschaft.
    } else if (proto === 17 && isMulticastAddress(ziel) && nutz + 8 <= ende) {
      const g = gruppe(ziel)
      hinzu(g.senders, quelle)
      hinzu(g.udpPorts, dv.getUint16(nutz + 2, false))
    }
  }
  return { quelle: 'pcap', groups: sortiert(nachAdresse), uebersprungen }
}

// ───────────────────────────────────────────────────────────────────────────
// Der Abgleich
// ───────────────────────────────────────────────────────────────────────────

export type AbgleichArt = 'nicht-im-plan' | 'ohne-mitglied' | 'anderer-port' | 'anderer-udp-port'

export const ABGLEICH_ART_LABEL: Readonly<Record<AbgleichArt, string>> = {
  'nicht-im-plan': 'Group in the network, not in the plan',
  'ohne-mitglied': 'Group in the plan, no member in the network',
  'anderer-port': 'Receiver on a different port than planned',
  'anderer-udp-port': 'UDP port differs from the plan',
}

export interface AbgleichBefund {
  art: AbgleichArt
  address: string
  /** Fluss-Schluessel aus dem Plan, falls die Gruppe dort steht. */
  flowKey?: string
  satz: Satz
  text: string
}

export interface PlanGruppe {
  address: string
  flowKey: string
  label: string
  port: number
  /** Switch-Ports, an denen die Empfaenger laut Kabelplan haengen („Switch · Port 3"). */
  empfaengerPorts: { geraet: string; switchName: string; portLabel: string }[]
}

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '')

/** Die geplanten Gruppen samt den Switch-Ports ihrer Empfaenger. */
export function planGruppen(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  assignments: readonly MulticastAssignment[],
  flows: readonly { key: string; label: string; equipmentId: string; standard: string }[],
  topo: MediaTopology = buildMediaTopology(equipment, cables),
): PlanGruppe[] {
  const byId = new Map(equipment.map((e) => [e.id, e]))
  const portLabel = (e: EquipmentItem | undefined, portId: string) => {
    const p = [...(e?.outputs ?? []), ...(e?.inputs ?? [])].find((x) => x.id === portId)
    return p ? portDisplayLabel(p) : portId
  }
  const flussByKey = new Map(flows.map((f) => [f.key, f]))
  const out: PlanGruppe[] = []
  for (const a of assignments) {
    const f = flussByKey.get(a.flowKey)
    if (!f) continue
    // Empfaenger = Geraete, die ein Essenz-Eingang gleichen Standards am Netz des Senders haben.
    const netze = topo.netsOfDevice.get(f.equipmentId) ?? []
    const ziele = topo.ports.filter(
      (p) =>
        p.richtung === 'receive' &&
        p.standard === f.standard &&
        p.equipmentId !== f.equipmentId &&
        (topo.netsOfDevice.get(p.equipmentId) ?? []).some((n) => netze.includes(n)),
    )
    const ports: PlanGruppe['empfaengerPorts'] = []
    for (const z of ziele) {
      for (const c of cables) {
        const geraet = byId.get(z.equipmentId)
        const zuSwitch =
          c.fromEquipmentId === z.equipmentId && topo.netOfSwitch.has(c.toEquipmentId)
            ? { sw: c.toEquipmentId, port: c.toPortId }
            : c.toEquipmentId === z.equipmentId && topo.netOfSwitch.has(c.fromEquipmentId)
              ? { sw: c.fromEquipmentId, port: c.fromPortId }
              : null
        if (!zuSwitch || !geraet) continue
        const sw = byId.get(zuSwitch.sw)
        ports.push({
          geraet: geraet.name,
          switchName: sw?.name ?? zuSwitch.sw,
          portLabel: portLabel(sw, zuSwitch.port),
        })
      }
    }
    out.push({ address: a.address, flowKey: a.flowKey, label: f.label, port: a.port, empfaengerPorts: ports })
  }
  return out
}

/**
 * Stellt Beobachtung und Plan nebeneinander. Gruppen, die mit Absicht nicht im
 * Plan stehen koennen (Link-Local 224.0.0.0/24, SSDP/mDNS), werden nicht
 * gemeldet: sie gehoeren dem Netz, nicht dem Medienplan.
 */
export function gleicheAb(beobachtung: NetzBeobachtung, plan: readonly PlanGruppe[]): AbgleichBefund[] {
  const befunde: AbgleichBefund[] = []
  const imPlan = new Map(plan.map((p) => [p.address, p]))
  const imNetz = new Map(beobachtung.groups.map((g) => [g.address, g]))
  const netzIntern = (a: string) => {
    const n = ipToInt(a)
    return n !== null && n >= 0xe0000000 && n <= 0xe00000ff
  }

  for (const g of beobachtung.groups) {
    if (netzIntern(g.address)) continue
    const p = imPlan.get(g.address)
    if (!p) {
      befunde.push({
        art: 'nicht-im-plan',
        address: g.address,
        ...befund(
          satz('multicast.abgleich.nichtImPlan', '{address} is visible in the network{ports}, but is in no assignment of the plan.', {
            address: g.address,
            ports: g.ports.length ? ` (${g.ports.join(', ')})` : '',
          }),
        ),
      })
      continue
    }
    if (g.udpPorts.length > 0 && !g.udpPorts.includes(p.port)) {
      befunde.push({
        art: 'anderer-udp-port',
        address: g.address,
        flowKey: p.flowKey,
        ...befund(
          satz('multicast.abgleich.udpPort', '{address} ({label}): UDP port {geplant} is planned, the capture shows {gesehen}.', {
            address: g.address,
            label: p.label,
            geplant: p.port,
            gesehen: g.udpPorts.join(', '),
          }),
        ),
      })
    }
    // Port-Vergleich nur, wenn Tabelle UND Plan Ports kennen.
    if (beobachtung.quelle === 'igmp-tabelle' && g.ports.length > 0 && p.empfaengerPorts.length > 0) {
      const gesehen = new Set(g.ports.map(norm))
      const fehlend = p.empfaengerPorts.filter((e) => !gesehen.has(norm(e.portLabel)))
      if (fehlend.length > 0) {
        befunde.push({
          art: 'anderer-port',
          address: g.address,
          flowKey: p.flowKey,
          ...befund(
            satz('multicast.abgleich.port', '{address} ({label}): planned {geplant}; the table lists {gesehen}.', {
              address: g.address,
              label: p.label,
              geplant: fehlend.map((e) => `${e.geraet} @ ${e.switchName} ${e.portLabel}`).join(', '),
              gesehen: g.ports.join(', '),
            }),
          ),
        })
      }
    }
  }
  for (const p of plan) {
    const g = imNetz.get(p.address)
    const mitglieder = g ? g.ports.length + g.members.length : 0
    // Ein pcap ohne Reports sagt nichts ueber eine Gruppe, die dort auftaucht; gemeldet wird nur,
    // was gar nicht vorkommt oder (Tabelle) keinen Port traegt.
    if (!g || (beobachtung.quelle === 'igmp-tabelle' && mitglieder === 0)) {
      befunde.push({
        art: 'ohne-mitglied',
        address: p.address,
        flowKey: p.flowKey,
        ...befund(
          satz('multicast.abgleich.ohneMitglied', '{address} ({label}) is planned, but has no member in the network.', {
            address: p.address,
            label: p.label,
          }),
        ),
      })
    }
  }
  return befunde
}
