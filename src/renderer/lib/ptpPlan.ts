// ───────────────────────────────────────────────────────────────────────────
// Der Zeit-Plan (Bedarf 73, P2). Welche PTP-Domaenen der Aufbau hat, wer
// darin die Uhr ist, und wo sich zwei Welten denselben Takt teilen sollen,
// ohne dass es geht.
//
//   > PTP domain number, grandmaster and boundary-clock topology live
//   > nowhere. No Excel network-documentation template in the German or
//   > English source set has a column for them. ST 2059-2 defaults to domain
//   > 127 while AES67 commonly uses domain 0, so mixed 2110/AES67 rigs
//   > receive packets with wrong media clocks.
//
// ─── WARUM DAS EIN BEFUND UND KEINE EINSTELLUNG IST ────────────────────────
//
// Der Plan weiss, welche Essenz ueber welches Geraet laeuft — die Standards
// haengen seit langem an den Kabeln. Er kann daraus die FRAGE stellen. Er
// kann sie nicht beantworten: ob dieser Aufbau eine Domaene oder zwei haben
// soll, entscheidet ein Mensch mit einem Boundary-Clock-Switch. Deshalb
// nennt diese Datei Widersprueche und setzt keine Zahlen.
//
// Dieselbe Haltung wie beim IGMP-Widerspruch in `venueNetworkRequest`
// (Bedarf 23): der Konflikt gehoert VOR den Aufbau gelegt, nicht aufgeloest.
//
// ─── DIE FUENF BEFUNDE, UND WARUM JEDER EINEN EIGENEN NAMEN HAT ────────────
//
// `domain-clash`   Zwei Essenz-Familien auf EINER Domaene. Das ist der
//                  belegte Schaden. Welches Profil die Domaene auch traegt —
//                  die andere Familie haengt am falschen Medientakt.
// `profile-clash`  Eine Domaene, zwei Profile. Physikalisch dieselbe Domaene,
//                  zwei Vorstellungen davon, was darin gilt.
// `off-default`    Profil und Domaene passen nicht zur Vorgabe des Profils.
//                  KEIN Fehler — abweichende Domaenen sind ueblich und oft
//                  Absicht. Aber es ist die Zahl, die man beim Fehlersuchen
//                  als Erstes sehen will, und sie steht nirgends.
// `no-grandmaster` Eine Domaene ohne Uhr. Der Aufbau laeuft trotzdem an: das
//                  BMCA waehlt irgendein Geraet. Welches, weiss dann niemand.
// `two-grandmaster` Zwei erklaerte Uhren in einer Domaene. Auch das laeuft an,
//                  und auch hier waehlt das BMCA — nur hat diesmal jemand
//                  eine Absicht gehabt, und der Plan sagt nicht, welche.
//
// `unspecified` ist NIRGENDS ein Befund. Ein Geraet ohne PTP-Angabe ist ein
// Geraet, das niemand befragt hat; das als Fehler zu melden wuerde jeden
// bestehenden Plan mit Warnungen fluten und die fuenf echten Befunde darin
// begraben.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────

import { befund, satz, undListe, type Satz } from './satz'
import type { EquipmentItem } from '../types/equipment'
import type { Cable } from '../types/cable'
import type { NetworkInterface, PtpProfile } from '../types/network'
import { PTP_PROFILE_DEFAULT_DOMAIN } from '../types/network'
import type { SignalStandard } from '../types/cableSpec'
import type { CsvCell, CsvTable } from './csv'
import { kanonisch, spalten } from './kanonisch'
import { allDeviceInterfaces, interfaceLabel } from './networkInterfaces'
import { AUDIO_MULTICAST, VIDEO_MULTICAST } from './venueNetworkRequest'
import { buildMediaTopology, type MediaTopology } from './mediaNetwork'

/**
 * Die Essenz-Familie, deren Takt von PTP abhaengt.
 *
 * Genau die beiden, die der Bedarf gegeneinanderstellt. `LIGHTING_MULTICAST`
 * (sACN/Art-Net) steht bewusst nicht dabei: Licht ueber IP haengt an keinem
 * PTP-Takt, und es hier mitzuzaehlen wuerde einen Widerspruch melden, den es
 * nicht gibt.
 */
export type EssenceFamily = 'audio' | 'video'

const familyOf = (std: SignalStandard | undefined): EssenceFamily | null => {
  if (!std) return null
  // ST 2110-30/-31 ist Audio, laeuft aber unter ST 2059-2 auf derselben
  // Domaene wie das Video — kein Zusammenstoss, sondern der Normalfall.
  if (std === 'ST2110-30' || std === 'ST2110-31') return 'video'
  if (AUDIO_MULTICAST.has(std)) return 'audio'
  if (VIDEO_MULTICAST.has(std)) return 'video'
  return null
}

export const FAMILY_LABEL: Record<EssenceFamily, string> = {
  audio: 'Audio (Dante / AES67)',
  video: 'ST 2110 (-20 / -22 / -30 / -31 / -40)',
}

export const PROFILE_LABEL: Record<PtpProfile, string> = {
  'st2059-2': 'SMPTE ST 2059-2',
  aes67: 'AES67',
  default: 'IEEE 1588 Default',
  unspecified: 'not stated',
}

export type PtpFindingKind =
  | 'domain-clash'
  | 'profile-clash'
  | 'off-default'
  | 'no-grandmaster'
  | 'two-grandmaster'

export interface PtpFinding {
  kind: PtpFindingKind
  /** Die betroffene Domaene. */
  domain: number
  /** Menschenlesbare Begruendung mit den Zahlen, um die es geht. */
  text: string
  satz?: Satz
  /** Beteiligte Geraete, fuer den Sprung in den Plan. */
  deviceIds: string[]
}

export interface PtpMember {
  equipmentId: string
  /** „Kamera 1 · Dante Sec". */
  label: string
  profile: PtpProfile
  role: NonNullable<NetworkInterface['ptpRole']>
  /** Welche PTP-abhaengige Essenz ueber DIESES Geraet laeuft. */
  families: EssenceFamily[]
}

export interface PtpDomain {
  domain: number
  members: PtpMember[]
  /** Die Profile, die in dieser Domaene erklaert sind (ohne `unspecified`). */
  profiles: PtpProfile[]
  /** Die Essenz-Familien, die in dieser Domaene zusammenkommen. */
  families: EssenceFamily[]
  grandmasters: string[]
}

export interface PtpPlan {
  domains: PtpDomain[]
  findings: PtpFinding[]
  /**
   * Geraete, ueber die PTP-abhaengige Essenz laeuft und die KEINE Domaene
   * nennen. Kein Befund (siehe Kopf), aber die Liste, die man beim Ausfuellen
   * abarbeitet.
   */
  withoutDomain: string[]
  /** Traegt der Plan ueberhaupt PTP-abhaengige Essenz? */
  needsPtp: boolean
}

/**
 * Welche PTP-abhaengigen Familien ueber ein Geraet laufen — aus dem
 * Kabelgraph, nicht aus einem Feld.
 *
 * Abgeleitet aus demselben Grund wie ueberall: ein gespeichertes Feld waere
 * ab dem ersten umgesteckten Kabel falsch, und beim Zeit-Plan faellt das erst
 * am Showtag auf.
 */
export function familiesByDevice(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  topo: MediaTopology = buildMediaTopology(equipment, cables),
): Map<string, EssenceFamily[]> {
  const out = new Map<string, Set<EssenceFamily>>()
  const add = (id: string, fam: EssenceFamily) => {
    const s = out.get(id) ?? new Set<EssenceFamily>()
    s.add(fam)
    out.set(id, s)
  }
  const known = new Set(equipment.map((e) => e.id))
  for (const c of cables) {
    const fam = familyOf(c.standard)
    if (!fam) continue
    if (known.has(c.fromEquipmentId)) add(c.fromEquipmentId, fam)
    if (known.has(c.toEquipmentId)) add(c.toEquipmentId, fam)
  }
  // Am Netz haengende Anschluesse zaehlen auch ohne eigenes Kabel (#1363).
  for (const p of topo.ports) {
    const fam = familyOf(p.standard)
    if (fam) add(p.equipmentId, fam)
  }
  const m = new Map<string, EssenceFamily[]>()
  for (const [id, s] of out) m.set(id, [...s].sort())
  return m
}

/** Der ganze Zeit-Plan. */
export function buildPtpPlan(
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  topo?: MediaTopology,
): PtpPlan {
  const families = familiesByDevice(equipment, cables, topo)
  const needsPtp = families.size > 0

  const byDomain = new Map<number, PtpMember[]>()
  const withoutDomain: string[] = []

  for (const { equipment: e, nic } of allDeviceInterfaces([...equipment])) {
    const fam = families.get(e.id) ?? []
    if (typeof nic.ptpDomain !== 'number' || !Number.isFinite(nic.ptpDomain)) {
      // Nur melden, wenn ueber das Geraet ueberhaupt PTP-abhaengige Essenz
      // laeuft — eine Steuer-NIC im Haus-Netz braucht keine Domaene, und sie
      // hier aufzufuehren waere Rauschen.
      if (fam.length && !withoutDomain.includes(e.id)) withoutDomain.push(e.id)
      continue
    }
    const liste = byDomain.get(nic.ptpDomain) ?? []
    liste.push({
      equipmentId: e.id,
      label: interfaceLabel(e, nic),
      profile: nic.ptpProfile ?? 'unspecified',
      role: nic.ptpRole ?? 'unspecified',
      families: fam,
    })
    byDomain.set(nic.ptpDomain, liste)
  }

  const domains: PtpDomain[] = [...byDomain.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([domain, members]) => ({
      domain,
      members,
      profiles: [...new Set(members.map((m) => m.profile))]
        .filter((p) => p !== 'unspecified')
        .sort(),
      families: [...new Set(members.flatMap((m) => m.families))].sort(),
      grandmasters: members.filter((m) => m.role === 'grandmaster').map((m) => m.label),
    }))

  const findings: PtpFinding[] = []
  for (const d of domains) {
    const ids = [...new Set(d.members.map((m) => m.equipmentId))]

    if (d.families.length > 1) {
      findings.push({
        kind: 'domain-clash',
        domain: d.domain,
        ...befund(
          satz(
            'ptp.text.domainClash',
            'Domain {domain} carries {familien}. ST 2059-2 defaults to 127, AES67 in practice to 0 — on a shared domain one of the two families runs on the wrong media clock. Either two domains with a boundary clock in between, or a stated reason why it works here without.',
            { domain: d.domain, familien: undListe(d.families.map((f) => FAMILY_LABEL[f])) },
          ),
        ),
        deviceIds: ids,
      })
    }

    if (d.profiles.length > 1) {
      findings.push({
        kind: 'profile-clash',
        domain: d.domain,
        ...befund(
          satz(
            'ptp.text.profileClash',
            'Domain {domain} carries two profiles: {profile}. The same domain, two ideas of what applies in it.',
            { domain: d.domain, profile: undListe(d.profiles.map((p) => satz(`ptp.profile.${p}`, PROFILE_LABEL[p]))) },
          ),
        ),
        deviceIds: ids,
      })
    }

    for (const m of d.members) {
      const vorgabe = PTP_PROFILE_DEFAULT_DOMAIN[m.profile]
      if (vorgabe !== null && vorgabe !== d.domain) {
        findings.push({
          kind: 'off-default',
          domain: d.domain,
          ...befund(
            satz(
              'ptp.text.offDefault',
              '{geraet}: profile {profil} on domain {domain}. The default of this profile is {vorgabe}. That is not an error — but it is the number you want to see first when troubleshooting.',
              { geraet: m.label, profil: satz(`ptp.profile.${m.profile}`, PROFILE_LABEL[m.profile]), domain: d.domain, vorgabe },
            ),
          ),
          deviceIds: [m.equipmentId],
        })
      }
    }

    if (d.grandmasters.length === 0) {
      findings.push({
        kind: 'no-grandmaster',
        domain: d.domain,
        ...befund(
          satz(
            'ptp.text.noGrandmaster',
            'Domain {domain} names no clock. The setup still comes up — the BMCA picks a device. Which one is then written nowhere.',
            { domain: d.domain },
          ),
        ),
        deviceIds: ids,
      })
    } else if (d.grandmasters.length > 1) {
      findings.push({
        kind: 'two-grandmaster',
        domain: d.domain,
        ...befund(
          satz(
            'ptp.text.twoGrandmasters',
            'Domain {domain} names {n} clocks ({uhren}). That comes up too, and here the BMCA chooses as well — only this time someone had an intention, and the plan does not say which.',
            { domain: d.domain, n: d.grandmasters.length, uhren: d.grandmasters.join(', ') },
          ),
        ),
        deviceIds: ids,
      })
    }
  }

  return { domains, findings, withoutDomain, needsPtp }
}

export const PTP_FINDING_LABEL: Record<PtpFindingKind, string> = {
  'domain-clash': 'Two essence families on one domain',
  'profile-clash': 'Two profiles on one domain',
  'off-default': 'Domain differs from the profile default',
  'no-grandmaster': 'Domain without a declared clock',
  'two-grandmaster': 'Domain with several declared clocks',
}


/**
 * Das Blatt: eine Zeile je Schnittstelle in einer Domaene.
 *
 * Bewusst die MITGLIEDER und nicht die Befunde. Der Bedarf sagt, dass die
 * Spalten in keiner Vorlage vorkommen — was fehlt, ist die Aufstellung, nicht
 * die Mahnung. Die Befunde stehen in der Oberflaeche daneben.
 */
export function ptpTable(plan: PtpPlan): CsvTable {
  const rows: CsvCell[][] = []
  for (const d of plan.domains) {
    for (const m of d.members) {
      rows.push([
        d.domain,
        m.label,
        kanonisch(`ptp.profile.${m.profile}`, PROFILE_LABEL[m.profile]),
        m.role === 'unspecified' ? '' : m.role,
        m.families.map((f) => FAMILY_LABEL[f]).join(' + '),
      ])
    }
  }
  return {
    headers: spalten(['Domain', 'Interface', 'Profile', 'Role', 'Essence']),
    rows,
  }
}
