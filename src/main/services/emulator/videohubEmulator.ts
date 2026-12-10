// ───────────────────────────────────────────────────────────────────────────
// Videohub-Emulator, TCP 9990 (#1240, Stufe 5).
//
// Das Text-Protokoll aus der oeffentlichen Blackmagic-Doku (Videohub
// Developer Information im Handbuch): Bloecke aus Kopfzeile, Zeilen und
// Leerzeile. Beim Verbinden schickt das Geraet PROTOCOL PREAMBLE, VIDEOHUB
// DEVICE, die Beschriftungen, Sperren und das Routing und zum Schluss
// END PRELUDE. Ein Block des Pults wird mit ACK oder NAK beantwortet; eine
// Aenderung geht danach an ALLE verbundenen Pulte. Ein Block mit Kopfzeile
// und ohne Zeilen fragt den Stand ab.
//
// CONFIGURATION: traegt „Take Mode: true|false“; ein Pult liest und setzt es
// mit demselben Block.
//
// Monitor-Ausgaenge (grosse Videohubs): eigene Zaehlung ab 0 mit eigenen
// Bloecken VIDEO MONITORING OUTPUT ROUTING:, MONITORING OUTPUT LABELS: und
// VIDEO MONITORING OUTPUT LOCKS:; VIDEOHUB DEVICE: nennt ihre Zahl.
//
// Sperren: „L“ = von jemand anderem gesperrt, „O“ = von mir, „U“ = frei;
// ein Pult schickt O (sperren), U (freigeben) oder F (Freigabe erzwingen).
// Was der Plan sperrt, ist fuer jedes Pult „L“ und laesst sich nicht
// freigeben — der Plan ist hier der Besitzer. Ein „L“ VOM Pult nennt die
// Doku (Videohub Ethernet Protocol 2.3, Stand 12/2023) nicht; wie ein echtes
// Geraet darauf antwortet, ist ungeprueft (#1348). Der Emulator nimmt es wie
// „O“. Den Besitz bindet die Doku an die IP-Adresse des Pults.
// ───────────────────────────────────────────────────────────────────────────
import net from 'node:net'
import type { EmuValues, VideohubEmuTopology } from './emulatorTypes.js'

export const VIDEOHUB_PROTOCOL_VERSION = '2.8'

export interface VideohubEmulatorOptions {
  host: string
  port: number
  topology: VideohubEmuTopology
  values: EmuValues
  onChange?: (changed: EmuValues) => void
}

interface Conn {
  sock: net.Socket
  buf: string
  /**
   * Besitzer seiner Sperren. Die Blackmagic-Doku (Videohub Ethernet Protocol
   * 2.3, „O“ = „owned by the current client (i.e., locked from the same IP
   * address)“) bindet den Besitz an die Adresse, nicht an die Verbindung.
   */
  owner: string
}

/** Eigene Grenzen des Emulators (#1348), keine Werte eines echten Geraets. */
export const VIDEOHUB_MAX_CLIENTS = 16
/** Ein Block, der laenger ist, kommt von keinem Pult: Verbindung zu. */
export const VIDEOHUB_MAX_BUFFER = 64 * 1024

export class VideohubEmulator {
  private server: net.Server | null = null
  private conns = new Set<Conn>()
  private values: EmuValues
  /** Ausgang -> Pult, das ihn gesperrt hat (Haupt- und Monitor-Ausgaenge getrennt). */
  private clientLocks = new Map<number, string>()
  private monitorLocks = new Map<number, string>()

  constructor(private readonly opts: VideohubEmulatorOptions) {
    this.values = { ...opts.values }
  }

  get clientCount(): number {
    return this.conns.size
  }

  snapshot(): EmuValues {
    return { ...this.values }
  }

  start(): Promise<{ address: string; port: number }> {
    return new Promise((resolve, reject) => {
      const srv = net.createServer((sock) => this.accept(sock))
      this.server = srv
      srv.once('error', reject)
      srv.listen(this.opts.port, this.opts.host, () => {
        srv.off('error', reject)
        const a = srv.address() as net.AddressInfo
        resolve({ address: a.address, port: a.port })
      })
    })
  }

  stop(): void {
    for (const c of this.conns) c.sock.destroy()
    this.conns.clear()
    this.server?.close()
    this.server = null
  }

  /** Aenderungen aus dem Plan uebernehmen und an alle Pulte melden. */
  update(changed: EmuValues): void {
    const keys = Object.keys(changed).filter((k) => this.values[k] !== changed[k])
    for (const k of keys) this.values[k] = changed[k]
    if (keys.length) this.broadcastKeys(keys)
  }

  private get t() {
    return this.opts.topology
  }

  private block(header: string, lines: string[]): string {
    return `${header}\n${lines.map((l) => `${l}\n`).join('')}\n`
  }

  private get monitors(): number {
    return this.t.monitorOutputs ?? 0
  }

  private labels(prefix: 'in' | 'out' | 'monout', n: number, idx?: number[]): string[] {
    const fallback = prefix === 'in' ? 'Input' : prefix === 'out' ? 'Output' : 'Monitor'
    return (idx ?? [...Array(n).keys()]).map((i) => `${i} ${String(this.values[`${prefix}.${i}`] ?? `${fallback} ${i + 1}`)}`)
  }

  private routing(idx?: number[], monitor = false): string[] {
    const key = monitor ? 'mon' : 'route'
    return (idx ?? [...Array(monitor ? this.monitors : this.t.outputs).keys()]).map(
      (o) => `${o} ${typeof this.values[`${key}.${o}`] === 'number' ? this.values[`${key}.${o}`] : 0}`,
    )
  }

  private lockChar(o: number, conn: Conn, monitor = false): string {
    if (this.values[`${monitor ? 'monlock' : 'lock'}.${o}`] === true) return 'L'
    const owner = (monitor ? this.monitorLocks : this.clientLocks).get(o)
    if (owner === undefined) return 'U'
    return owner === conn.owner ? 'O' : 'L'
  }

  private locks(conn: Conn, idx?: number[], monitor = false): string[] {
    return (idx ?? [...Array(monitor ? this.monitors : this.t.outputs).keys()]).map((o) => `${o} ${this.lockChar(o, conn, monitor)}`)
  }

  private deviceBlock(): string {
    return this.block('VIDEOHUB DEVICE:', [
        'Device present: true',
        `Model name: Blackmagic Videohub (${this.t.friendlyName})`,
        `Friendly name: ${this.t.friendlyName}`,
        'Unique ID: 00000000EE00',
        `Video inputs: ${this.t.inputs}`,
        'Video processing units: 0',
        `Video outputs: ${this.t.outputs}`,
        `Video monitoring outputs: ${this.monitors}`,
        'Serial ports: 0',
      ])
  }

  private configBlock(): string {
    return this.block('CONFIGURATION:', [`Take Mode: ${this.values.takeMode === true}`])
  }

  private prelude(conn: Conn): string {
    return [
      this.block('PROTOCOL PREAMBLE:', [`Version: ${VIDEOHUB_PROTOCOL_VERSION}`]),
      this.deviceBlock(),
      this.block('INPUT LABELS:', this.labels('in', this.t.inputs)),
      this.block('OUTPUT LABELS:', this.labels('out', this.t.outputs)),
      this.block('VIDEO OUTPUT LOCKS:', this.locks(conn)),
      this.block('VIDEO OUTPUT ROUTING:', this.routing()),
      ...(this.monitors
        ? [
            this.block('MONITORING OUTPUT LABELS:', this.labels('monout', this.monitors)),
            this.block('VIDEO MONITORING OUTPUT LOCKS:', this.locks(conn, undefined, true)),
            this.block('VIDEO MONITORING OUTPUT ROUTING:', this.routing(undefined, true)),
          ]
        : []),
      this.configBlock(),
      this.block('END PRELUDE:', []),
    ].join('')
  }

  private accept(sock: net.Socket): void {
    if (this.conns.size >= VIDEOHUB_MAX_CLIENTS) {
      sock.destroy()
      return
    }
    const conn: Conn = { sock, buf: '', owner: sock.remoteAddress ?? '' }
    this.conns.add(conn)
    sock.setEncoding('utf8')
    sock.on('data', (d: string) => {
      conn.buf += d.replace(/\r\n/g, '\n')
      if (conn.buf.length > VIDEOHUB_MAX_BUFFER) {
        sock.destroy()
        return
      }
      let i: number
      while ((i = conn.buf.indexOf('\n\n')) !== -1) {
        const raw = conn.buf.slice(0, i)
        conn.buf = conn.buf.slice(i + 2)
        if (raw.trim()) this.handle(conn, raw)
      }
    })
    const drop = () => {
      this.conns.delete(conn)
      // Die Sperren gehoeren der Adresse: frei erst, wenn von ihr keine Verbindung mehr steht.
      if ([...this.conns].some((c) => c.owner === conn.owner)) return
      for (const map of [this.clientLocks, this.monitorLocks]) for (const [o, owner] of [...map]) if (owner === conn.owner) map.delete(o)
    }
    sock.on('close', drop)
    sock.on('error', drop)
    sock.write(this.prelude(conn))
  }

  private handle(conn: Conn, raw: string): void {
    const [header, ...rest] = raw.split('\n').map((l) => l.trimEnd())
    const lines = rest.filter((l) => l !== '')
    const pairs = lines.map((l) => /^(\d+)\s+(.*)$/.exec(l))
    const ack = () => void conn.sock.write('ACK\n\n')
    const nak = () => void conn.sock.write('NAK\n\n')
    if (header === 'PING:') return ack()
    if (header === 'CONFIGURATION:') {
      if (!lines.length) return this.answer(conn, this.configBlock())
      const m = lines.map((l) => /^Take Mode:\s*(true|false)$/i.exec(l))
      if (m.some((x) => !x)) return nak()
      ack()
      return this.change({ takeMode: m[m.length - 1]![1].toLowerCase() === 'true' })
    }
    if (pairs.some((p) => !p)) return nak()
    const items = pairs.map((p) => ({ i: Number(p![1]), rest: p![2] }))

    if (header === 'VIDEO OUTPUT ROUTING:' || (header === 'VIDEO MONITORING OUTPUT ROUTING:' && this.monitors)) {
      const mon = header !== 'VIDEO OUTPUT ROUTING:'
      const n = mon ? this.monitors : this.t.outputs
      if (!items.length) return this.answer(conn, this.block(header, this.routing(undefined, mon)))
      const ok = items.every((x) => x.i < n && /^\d+$/.test(x.rest) && Number(x.rest) < this.t.inputs && this.lockChar(x.i, conn, mon) !== 'L')
      if (!ok) return nak()
      ack()
      return this.change(Object.fromEntries(items.map((x) => [`${mon ? 'mon' : 'route'}.${x.i}`, Number(x.rest)])))
    }
    if (header === 'INPUT LABELS:' || header === 'OUTPUT LABELS:' || (header === 'MONITORING OUTPUT LABELS:' && this.monitors)) {
      const prefix = header === 'INPUT LABELS:' ? 'in' : header === 'OUTPUT LABELS:' ? 'out' : 'monout'
      const n = prefix === 'in' ? this.t.inputs : prefix === 'out' ? this.t.outputs : this.monitors
      if (!items.length) return this.answer(conn, this.block(header, this.labels(prefix, n)))
      if (!items.every((x) => x.i < n)) return nak()
      ack()
      return this.change(Object.fromEntries(items.map((x) => [`${prefix}.${x.i}`, x.rest])))
    }
    if (header === 'VIDEO OUTPUT LOCKS:' || (header === 'VIDEO MONITORING OUTPUT LOCKS:' && this.monitors)) {
      const mon = header !== 'VIDEO OUTPUT LOCKS:'
      const map = mon ? this.monitorLocks : this.clientLocks
      if (!items.length) return this.answer(conn, this.block(header, this.locks(conn, undefined, mon)))
      if (!items.every((x) => x.i < (mon ? this.monitors : this.t.outputs) && /^[OUFL]$/.test(x.rest))) return nak()
      for (const x of items) {
        if (this.values[`${mon ? 'monlock' : 'lock'}.${x.i}`] === true) return nak()
        const owner = map.get(x.i)
        if ((x.rest === 'O' || x.rest === 'L') && (owner === undefined || owner === conn.owner)) map.set(x.i, conn.owner)
        else if (x.rest === 'U' && owner === conn.owner) map.delete(x.i)
        else if (x.rest === 'F') map.delete(x.i)
        else return nak()
      }
      ack()
      for (const c of this.conns) c.sock.write(this.block(header, this.locks(c, items.map((x) => x.i), mon)))
      return
    }
    if (header === 'VIDEOHUB DEVICE:' && !items.length) return this.answer(conn, this.deviceBlock())
    return nak()
  }

  /** Abfrage: ACK, dann der Stand. */
  private answer(conn: Conn, block: string): void {
    conn.sock.write(`ACK\n\n${block}`)
  }

  private change(changed: EmuValues): void {
    const keys = Object.keys(changed).filter((k) => this.values[k] !== changed[k])
    for (const k of keys) this.values[k] = changed[k]
    // Auch ein unveraenderter Kreuzpunkt wird gemeldet: das Pult wartet darauf.
    this.broadcastKeys(Object.keys(changed))
    const real = Object.fromEntries(keys.map((k) => [k, changed[k]]))
    if (keys.length) this.opts.onChange?.(real)
  }

  private broadcastKeys(keys: string[]): void {
    const idx = (p: string) => keys.filter((k) => k.startsWith(`${p}.`)).map((k) => Number(k.split('.')[1]))
    for (const c of this.conns) {
      let out = ''
      if (idx('route').length) out += this.block('VIDEO OUTPUT ROUTING:', this.routing(idx('route')))
      if (idx('in').length) out += this.block('INPUT LABELS:', this.labels('in', this.t.inputs, idx('in')))
      if (idx('out').length) out += this.block('OUTPUT LABELS:', this.labels('out', this.t.outputs, idx('out')))
      if (idx('lock').length) out += this.block('VIDEO OUTPUT LOCKS:', this.locks(c, idx('lock')))
      if (idx('mon').length) out += this.block('VIDEO MONITORING OUTPUT ROUTING:', this.routing(idx('mon'), true))
      if (idx('monout').length) out += this.block('MONITORING OUTPUT LABELS:', this.labels('monout', this.monitors, idx('monout')))
      if (idx('monlock').length) out += this.block('VIDEO MONITORING OUTPUT LOCKS:', this.locks(c, idx('monlock'), true))
      if (keys.includes('takeMode')) out += this.configBlock()
      if (out) c.sock.write(out)
    }
  }
}
