// ───────────────────────────────────────────────────────────────────────────
// „Nur lokal" darf keinen Server ausserhalb des LAN ansprechen.
//
// Der Test laeuft durch den Store, y-webrtc und simple-peer hindurch und
// ersetzt nur die beiden Stellen, an denen der Browser ins Netz geht:
// `WebSocket` und `RTCPeerConnection`. Optionen allein zu pruefen reicht hier
// nicht — die oeffentlichen Server kamen nicht aus unserem Code, sondern aus
// den Vorgaben der beiden Bibliotheken, sobald eine Angabe FEHLTE.
// ───────────────────────────────────────────────────────────────────────────
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const LAN = 'ws://192.168.1.10:41234'

const { signaling, collabDiscovery, turnFromAccount, bruecke } = vi.hoisted(() => ({
  signaling: { start: vi.fn(), stop: vi.fn() },
  collabDiscovery: { advertise: vi.fn(), unadvertise: vi.fn(), browse: vi.fn() },
  turnFromAccount: vi.fn(),
  bruecke: { da: true },
}))

vi.mock('../src/renderer/lib/bridge', async (original) => {
  const echt = await original<typeof import('../src/renderer/lib/bridge')>()
  return {
    ...echt,
    get hasDesktopBridge() {
      return bruecke.da
    },
    cablePlannerApi: { ...echt.cablePlannerApi, signaling, collabDiscovery },
  }
})
vi.mock('../src/renderer/lib/cloud', async (original) => ({
  ...(await original<typeof import('../src/renderer/lib/cloud')>()),
  turnFromAccount,
}))

import { useCollabStore } from '../src/renderer/store/collabStore'
import { istLanHost, istLanKandidat, nurLanSignaling } from '../src/renderer/lib/crdt/nurLokal'

/** Alles, was das Programm im Netz ansprechen wollte. */
let sockets: FakeSocket[] = []
let verbindungen: FakePeerConnection[] = []

class FakeSocket {
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  readyState = 1
  binaryType = ''
  constructor(public url: string) {
    sockets.push(this)
    setTimeout(() => this.onopen?.(), 0)
  }
  send(): void {}
  close(): void {
    this.onclose?.()
  }
}

class FakePeerConnection {
  signalingState = 'stable'
  iceConnectionState = 'new'
  iceGatheringState = 'new'
  connectionState = 'new'
  localDescription: unknown = null
  remoteDescription: { type: string; sdp: string } | null = null
  kandidaten: string[] = []
  constructor(public config: RTCConfiguration) {
    verbindungen.push(this)
  }
  createDataChannel() {
    return { close: () => {}, send: () => {} }
  }
  async createOffer() {
    return { type: 'offer', sdp: 'v=0\r\n' }
  }
  async createAnswer() {
    return { type: 'answer', sdp: 'v=0\r\n' }
  }
  async setLocalDescription() {}
  async setRemoteDescription(d: { type: string; sdp: string }) {
    this.remoteDescription = d
  }
  async addIceCandidate(c: { candidate: string }) {
    this.kandidaten.push(c.candidate)
  }
  getStats() {
    return Promise.resolve([])
  }
  close() {}
}

class NurFelder {
  constructor(felder: object) {
    Object.assign(this, felder)
  }
}

/** Alle ICE-Server, die eine der Verbindungen bekommen hat. */
const iceUrls = (): string[] => verbindungen.flatMap((v) => (v.config.iceServers ?? []).flatMap((s) => s.urls))

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms))

/** Der Signaling-Server liefert eine Nachricht der Gegenseite aus. */
const vonDrueben = async (data: object): Promise<void> => {
  const room = useCollabStore.getState().room
  for (const s of sockets) s.onmessage?.({ data: JSON.stringify({ type: 'publish', topic: room, data }) })
  await tick()
}

let lauf = 0

beforeEach(() => {
  sockets = []
  verbindungen = []
  bruecke.da = true
  signaling.start.mockResolvedValue({ url: LAN, port: 41234 })
  signaling.stop.mockResolvedValue({ ok: true })
  collabDiscovery.advertise.mockResolvedValue({ ok: true })
  collabDiscovery.unadvertise.mockResolvedValue({ ok: true })
  turnFromAccount.mockResolvedValue([{ urls: 'turn:relay.zumpelars.de:3478', username: 'u', credential: 'p' }])
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('RTCPeerConnection', FakePeerConnection)
  vi.stubGlobal('RTCSessionDescription', NurFelder)
  vi.stubGlobal('RTCIceCandidate', NurFelder)
  const s = useCollabStore.getState()
  s.setMode('webrtc')
  s.setRoom(`raum-${(lauf += 1)}`)
  s.setSignaling('')
  s.setPassword('')
  s.setIceServers('')
  s.setLocalOnly(true)
})

afterEach(async () => {
  useCollabStore.getState().stop()
  await tick()
  vi.unstubAllGlobals()
})

describe('„Nur lokal" spricht keinen Server ausserhalb des LAN an', () => {
  it('Gastgeber: nur der eigene LAN-Server, kein STUN, kein TURN', async () => {
    await useCollabStore.getState().start()
    await tick()
    expect(sockets.map((s) => s.url)).toEqual([LAN])

    await vonDrueben({ type: 'announce', from: 'gast' })
    expect(verbindungen).toHaveLength(1)
    // Ausdruecklich leer: `undefined` hiesse Google und Twilio.
    expect(verbindungen[0].config.iceServers).toEqual([])
    expect(turnFromAccount).not.toHaveBeenCalled()
  })

  it('eingetragene externe Relays, STUN- und TURN-Server bleiben aussen vor', async () => {
    const s = useCollabStore.getState()
    s.setSignaling('wss://relay.example.com')
    s.setIceServers('stun:stun.example.com:3478\nturn:turn.example.com:3478|lars|geheim')
    await s.start()
    await tick()
    await vonDrueben({ type: 'announce', from: 'gast' })

    expect(sockets.map((x) => x.url)).toEqual([LAN])
    expect(verbindungen).toHaveLength(1)
    expect(iceUrls()).toEqual([])
    // Angekuendigt wird, was wirklich gilt — nicht der ignorierte Relay.
    expect(collabDiscovery.advertise).toHaveBeenCalledWith(expect.objectContaining({ signaling: LAN }))
    // Die Eintraege selbst bleiben stehen, fuer spaeter ohne „Nur lokal".
    expect(useCollabStore.getState().signaling).toBe('wss://relay.example.com')
    expect(useCollabStore.getState().iceServers).toContain('turn.example.com')
  })

  it('Beitretender: nimmt vom Gastgeber nur die LAN-Adresse', async () => {
    await useCollabStore.getState().joinDiscovered({
      name: 'x',
      room: useCollabStore.getState().room,
      project: 'x',
      host: 'x',
      signaling: `${LAN},wss://relay.zumpelars.de,wss://y-webrtc-eu.fly.dev`,
      address: '192.168.1.10',
    })
    await tick()
    expect(sockets.map((s) => s.url)).toEqual([LAN])
    await vonDrueben({ type: 'announce', from: 'host' })
    expect(verbindungen).toHaveLength(1)
    expect(iceUrls()).toEqual([])
  })

  it('ohne LAN-Server startet nichts, statt still ins Internet auszuweichen', async () => {
    for (const fall of ['browser', 'server-start-scheitert'] as const) {
      sockets = []
      bruecke.da = fall !== 'browser'
      signaling.start.mockRejectedValue(new Error('kein Port'))
      await useCollabStore.getState().start()
      await tick()
      expect(sockets, fall).toEqual([])
      expect(useCollabStore.getState().status, fall).toBe('error')
      expect(useCollabStore.getState().error, fall).toBeTruthy()
    }
  })

  it('Kandidaten der Gegenseite: LAN ja, oeffentliche Adresse und TURN nein', async () => {
    const lan = 'candidate:1 1 udp 2122260223 6f1c0b3e-1111-4222-8333-944445555666.local 50000 typ host'
    const srflx = 'candidate:2 1 udp 1686052607 203.0.113.7 50001 typ srflx raddr 0.0.0.0 rport 0'
    const relay = 'candidate:3 1 udp 41885439 198.51.100.9 50002 typ relay raddr 203.0.113.7 rport 50001'
    await useCollabStore.getState().start()
    await tick()
    // Die eigene Peer-Id steht nur in y-webrtc; ein Announce baut die
    // Verbindung auf, danach geht es unmittelbar an die Fake-Verbindung.
    await vonDrueben({ type: 'announce', from: 'gast' })
    const pc = verbindungen[0]
    await (pc as unknown as RTCPeerConnection).setRemoteDescription({
      type: 'answer',
      sdp: `v=0\r\na=${lan}\r\na=${srflx}\r\na=${relay}\r\n`,
    })
    for (const candidate of [lan, srflx, relay]) await (pc as unknown as RTCPeerConnection).addIceCandidate({ candidate })
    expect(pc.remoteDescription?.sdp).toBe(`v=0\r\na=${lan}\r\n`)
    expect(pc.kandidaten).toEqual([lan])
  })
})

describe('ohne „Nur lokal" aendert sich nichts', () => {
  it('Relay, Reserve und STUN/TURN gelten weiter', async () => {
    const s = useCollabStore.getState()
    s.setLocalOnly(false)
    await s.start()
    await tick()
    expect(sockets.map((x) => x.url)).toEqual([LAN, 'wss://relay.zumpelars.de', 'wss://y-webrtc-eu.fly.dev'])
    await vonDrueben({ type: 'announce', from: 'gast' })
    expect(iceUrls()).toEqual(['turn:relay.zumpelars.de:3478'])
  })
})

describe('was als LAN gilt', () => {
  it('private Adressen und Namen ja, alles andere nein', () => {
    const ja = ['10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.0.5', '169.254.7.7', '127.0.0.1', 'localhost', 'regie-pc', 'regie.local', 'nas.home.arpa', '[fd12:3456::1]', 'fe80::1', '::1']
    const nein = ['8.8.8.8', '172.32.0.1', '192.169.0.1', '100.64.0.1', '256.1.1.1', '10.1', 'stun.l.google.com', 'relay.zumpelars.de', '10.0.0.1.example.com', 'local.example.com', '2001:db8::1', 'fd7a:115c:a1e0::1', '::ffff:8.8.8.8', '']
    expect(ja.filter((h) => !istLanHost(h))).toEqual([])
    expect(nein.filter(istLanHost)).toEqual([])
  })

  it('Signaling: Schreibtricks und fremde Protokolle fallen heraus', () => {
    expect(
      nurLanSignaling(['ws://192.168.1.10:4444', 'wss://regie.local', 'ws://0x08080808', 'ws://10.0.0.1@example.com', 'https://192.168.1.10', 'Unsinn']),
    ).toEqual(['ws://192.168.1.10:4444', 'wss://regie.local'])
  })

  it('Kandidaten: nur `host` mit LAN-Adresse', () => {
    const k = (adresse: string, typ: string) => `candidate:1 1 udp 1 ${adresse} 5000 typ ${typ}`
    expect(istLanKandidat(k('192.168.1.4', 'host'))).toBe(true)
    expect(istLanKandidat(k('192.168.1.4', 'relay'))).toBe(false)
    expect(istLanKandidat(k('203.0.113.7', 'host'))).toBe(false)
    expect(istLanKandidat(k('turn.example.com', 'host'))).toBe(false)
    expect(istLanKandidat(k('0x08080808', 'host'))).toBe(false)
    expect(istLanKandidat('Unsinn')).toBe(false)
  })
})
