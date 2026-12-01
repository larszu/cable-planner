// @vitest-environment node
import dgram from 'node:dgram'
import net from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { AtemEmulator, MAX_CLIENTS, MAX_HELLOS } from '../src/main/services/emulator/atemEmulator'
import { VIDEOHUB_MAX_BUFFER, VideohubEmulator } from '../src/main/services/emulator/videohubEmulator'
import type { AtemEmuTopology } from '../src/main/services/emulator/emulatorTypes'

// #1348 — ATEM Software Control 10.2 hing am Emulator in einer Schleife
// (rund 85 GB Speicher): nach dem Zustand schickte es eine Begruessung mit
// Inhalt 0x04, der Emulator antwortete mit neuer Sitzung und ganzem Zustand,
// und das immer wieder. Mitgeschnitten am 01.12.2026:
//   C> NEW_SESSION 0100000000000000   <S NEW_SESSION 0200…   C> ACK
//   <S Zustand …                      C> NEW_SESSION 0400000000000000   <S NEW_SESSION 0200… (Schleife)
// Dieser Test spielt den Absender mit rohen UDP-Paketen nach.

const TOPO: AtemEmuTopology = {
  productName: 'Emulator ATEM Test',
  mixEffects: 1,
  keyersPerMe: 0,
  downstreamKeyers: 0,
  aux: 0,
  mediaPlayers: 0,
  superSources: 0,
  superSourceBoxes: 0,
  stills: 0,
  macros: 0,
  sources: [{ id: 1, longName: 'Camera 1', shortName: 'CAM1', internalPortType: 0 }],
}

const hello = (payload0: number, session = 0x1234) => {
  const b = Buffer.alloc(20)
  b.writeUInt16BE((0x02 << 11) | 20, 0)
  b.writeUInt16BE(session, 2)
  b.writeUInt8(payload0, 12)
  return b
}
const ack = (session: number) => {
  const b = Buffer.alloc(12)
  b.writeUInt16BE((0x10 << 11) | 12, 0)
  b.writeUInt16BE(session, 2)
  return b
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface Peer {
  sock: dgram.Socket
  got: Buffer[]
  send: (b: Buffer) => void
}
const peer = async (port: number): Promise<Peer> => {
  const sock = dgram.createSocket('udp4')
  const got: Buffer[] = []
  sock.on('message', (m) => got.push(m))
  await new Promise<void>((r) => sock.bind(0, '127.0.0.1', () => r()))
  return { sock, got, send: (b) => sock.send(b, port, '127.0.0.1') }
}
const isHelloReply = (m: Buffer) => (m.readUInt8(0) >> 3) & 0x02

describe('ATEM-Emulator: begrenzt gegen ablehnende oder fremde Pulte', () => {
  let emu: AtemEmulator
  const peers: Peer[] = []
  afterEach(() => {
    emu?.stop()
    for (const p of peers.splice(0)) p.sock.close()
  })

  const start = async (dropMs?: number, helloWindowMs?: number) => {
    emu = new AtemEmulator({
      host: '127.0.0.1',
      port: 0,
      topology: TOPO,
      values: { 'me.0.pgm': 1 },
      ...(dropMs ? { dropMs } : {}),
      ...(helloWindowMs ? { helloWindowMs } : {}),
    })
    return (await emu.start()).port
  }

  it('eine Begruessung, die nicht „verbinden“ heisst, beendet die Sitzung ohne neue Antwort', async () => {
    const p = await peer(await start())
    peers.push(p)
    p.send(hello(0x01))
    await wait(100)
    expect(p.got.filter(isHelloReply)).toHaveLength(1)
    p.send(ack(0x1234))
    await wait(150)
    expect(emu.clientCount).toBe(1)
    const before = p.got.length
    for (let i = 0; i < 20; i++) p.send(hello(0x04))
    await wait(300)
    expect(emu.clientCount).toBe(0)
    expect(p.got.slice(before).filter(isHelloReply)).toHaveLength(0)
  })

  it('zu viele Begruessungen von einer Adresse: nur die ersten bekommen eine Sitzung', async () => {
    const port = await start()
    const p = await peer(port)
    peers.push(p)
    for (let i = 0; i < 30; i++) p.send(hello(0x01, 0x1000 + i))
    await wait(300)
    expect(p.got.filter(isHelloReply)).toHaveLength(MAX_HELLOS)
  })

  it('hoechstens MAX_CLIENTS Pulte gleichzeitig', async () => {
    // Kurzes Begruessungsfenster, damit nur die Grenze der Pulte greift.
    const port = await start(undefined, 20)
    for (let i = 0; i < MAX_CLIENTS + 3; i++) {
      const p = await peer(port)
      peers.push(p)
      p.send(hello(0x01))
      await wait(40)
    }
    await wait(150)
    const answered = peers.filter((p) => p.got.some(isHelloReply)).length
    expect(answered).toBe(MAX_CLIENTS)
  })

  it('wer sendet, aber nie quittiert, fliegt nach der Frist raus; danach kein Nachsenden mehr', async () => {
    const p = await peer(await start(600))
    peers.push(p)
    p.send(hello(0x01))
    await wait(80)
    p.send(ack(0x1234))
    // Weiter Pakete schicken (haelt lastSeen frisch), aber den Zustand nie quittieren.
    const keepTalking = setInterval(() => {
      const b = Buffer.alloc(12)
      b.writeUInt16BE((0x01 << 11) | 12, 0)
      b.writeUInt16BE(0x8001, 2)
      p.send(b)
    }, 100)
    await wait(1200)
    clearInterval(keepTalking)
    expect(emu.clientCount).toBe(0)
    const n = p.got.length
    await wait(700)
    expect(p.got.length).toBe(n)
  })
})

describe('Videohub-Emulator: Besitz je Adresse, begrenzte Puffer (#1348)', () => {
  let vh: VideohubEmulator
  afterEach(() => vh?.stop())

  const open = (port: number) =>
    new Promise<{ s: net.Socket; buf: () => string }>((resolve) => {
      let buf = ''
      const s = net.connect(port, '127.0.0.1')
      s.on('data', (d) => {
        buf += d.toString()
        if (buf.includes('END PRELUDE:')) resolve({ s, buf: () => buf })
      })
    })

  it('eine Sperre gehoert der IP-Adresse: eine zweite Verbindung von dort sieht „O“', async () => {
    vh = new VideohubEmulator({ host: '127.0.0.1', port: 0, topology: { friendlyName: 'Emulator VH', inputs: 4, outputs: 4 }, values: {} })
    const { port } = await vh.start()
    const a = await open(port)
    const b = await open(port)
    a.s.write('VIDEO OUTPUT LOCKS:\n2 O\n\n')
    await wait(150)
    expect(b.buf()).toMatch(/VIDEO OUTPUT LOCKS:\n2 O\n/)
    a.s.destroy()
    await wait(100)
    // b steht noch: die Sperre bleibt.
    b.s.write('VIDEO OUTPUT LOCKS:\n\n')
    await wait(150)
    expect(b.buf().split('VIDEO OUTPUT LOCKS:').pop()).toMatch(/^\n0 U\n1 U\n2 O\n/)
    b.s.destroy()
  })

  it('ein Block ohne Ende sprengt den Puffer nicht: die Verbindung geht zu', async () => {
    vh = new VideohubEmulator({ host: '127.0.0.1', port: 0, topology: { friendlyName: 'Emulator VH', inputs: 4, outputs: 4 }, values: {} })
    const { port } = await vh.start()
    const a = await open(port)
    const closed = new Promise<void>((r) => a.s.on('close', () => r()))
    a.s.write('x'.repeat(VIDEOHUB_MAX_BUFFER + 10))
    await closed
    await wait(50)
    expect(vh.clientCount).toBe(0)
  })
})
