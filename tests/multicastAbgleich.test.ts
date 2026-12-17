import { describe, expect, it } from 'vitest'
import { gleicheAb, parseIgmpTabelle, parsePcap, type PlanGruppe } from '../src/renderer/lib/multicastAbgleich'

// Nur synthetische Daten, Dokumentationsbereiche (192.0.2.0/24, 198.51.100.0/24).
const ip = (a: string) => a.split('.').map(Number)

function pcap(pakete: number[][]): Uint8Array {
  const kopf = [0xd4, 0xc3, 0xb2, 0xa1, 2, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0, 1, 0, 0, 0]
  const out = [...kopf]
  for (const p of pakete) {
    const l = p.length
    out.push(0, 0, 0, 0, 0, 0, 0, 0, l & 255, l >> 8, 0, 0, l & 255, l >> 8, 0, 0, ...p)
  }
  return new Uint8Array(out)
}
const eth = [1, 0, 0x5e, 0, 0, 1, 2, 0, 0, 0, 0, 1, 0x08, 0x00]
const ipkopf = (proto: number, src: string, dst: string, laenge: number) => [
  0x45, 0, 0, laenge, 0, 0, 0, 0, 1, proto, 0, 0, ...ip(src), ...ip(dst),
]
const udp = (src: string, dst: string, port: number) => [
  ...eth, ...ipkopf(17, src, dst, 28), 0x13, 0x88, port >> 8, port & 255, 0, 8, 0, 0,
]
const report = (src: string, gruppe: string) => [
  ...eth, ...ipkopf(2, src, gruppe, 28), 0x16, 0, 0, 0, ...ip(gruppe),
]

const plan: PlanGruppe[] = [
  { address: '239.100.0.1', flowKey: 'a:p', label: 'Kamera 1', port: 20000, empfaengerPorts: [{ geraet: 'Mixer', switchName: 'SW1', portLabel: 'Gi1/0/3' }] },
  { address: '239.100.0.2', flowKey: 'b:p', label: 'Kamera 2', port: 20000, empfaengerPorts: [] },
]

describe('Multicast-Abgleich (#1391)', () => {
  it('liest eine Snooping-Tabelle', () => {
    const t = parseIgmpTabelle(
      'Vlan Group Type Version Port List\n---\n100 239.100.0.1 igmp v2 Gi1/0/5, Gi1/0/6\n100 239.100.0.9 igmp v2 Gi1/0/7\n100 224.0.0.251 igmp v2 Gi1/0/1',
    )
    expect(t.groups.map((g) => g.address)).toEqual(['224.0.0.251', '239.100.0.1', '239.100.0.9'])
    expect(t.groups[1].ports).toEqual(['Gi1/0/5', 'Gi1/0/6'])
    expect(t.groups[1].vlan).toBe('100')
  })

  it('meldet Gruppe nicht im Plan, ohne Mitglied und anderen Port', () => {
    const t = parseIgmpTabelle('100 239.100.0.1 igmp v2 Gi1/0/5\n100 239.100.0.9 igmp v2 Gi1/0/7\n100 224.0.0.251 igmp v2 Gi1/0/1')
    const b = gleicheAb(t, plan)
    expect(b.map((x) => `${x.art}:${x.address}`).sort()).toEqual([
      'anderer-port:239.100.0.1',
      'nicht-im-plan:239.100.0.9',
      'ohne-mitglied:239.100.0.2',
    ])
  })

  it('stimmt ueberein, wenn der Port passt', () => {
    const t = parseIgmpTabelle('100 239.100.0.1 igmp v2 Gi1/0/3\n100 239.100.0.2 igmp v2 Gi1/0/4')
    expect(gleicheAb(t, plan)).toEqual([])
  })

  it('liest pcap: Sender, Reports und UDP-Port', () => {
    const o = parsePcap(
      pcap([udp('192.0.2.10', '239.100.0.1', 20001), report('192.0.2.20', '239.100.0.2'), udp('192.0.2.11', '239.100.0.7', 20000)]),
    )!
    expect(o.quelle).toBe('pcap')
    const g = Object.fromEntries(o.groups.map((x) => [x.address, x]))
    expect(g['239.100.0.1'].senders).toEqual(['192.0.2.10'])
    expect(g['239.100.0.1'].udpPorts).toEqual([20001])
    expect(g['239.100.0.2'].members).toEqual(['192.0.2.20'])
    expect(gleicheAb(o, plan).map((x) => x.art).sort()).toEqual(['anderer-udp-port', 'nicht-im-plan'])
  })

  it('lehnt Nicht-pcap ab', () => {
    expect(parsePcap(new Uint8Array(40))).toBeNull()
  })
})
