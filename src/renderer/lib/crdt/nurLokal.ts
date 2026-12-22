// ───────────────────────────────────────────────────────────────────────────
// „Nur lokal": was im lokalen Modus als LAN gilt, und die Sperre fuer alles
// andere.
//
// WARUM ES DAS GIBT. Der Schalter versprach „nichts verlaesst das LAN", liess
// aber nur den Signaling-Relay weg, den die App selbst eingetragen haette.
// Zwei Bibliotheken fuellen fehlende Angaben still mit oeffentlichen Servern:
//
//   • simple-peer setzt ohne `iceServers` STUN von Google und Twilio ein.
//   • y-webrtc setzt ohne `signaling` seinen oeffentlichen Server ein.
//
// Weglassen genuegt also nicht, beides muss ausdruecklich LEER gesetzt sein.
//
// Und die Gegenseite redet mit: Ist sie nicht im lokalen Modus, schickt sie
// Kandidaten mit ihrer oeffentlichen Adresse (srflx) oder der ihres
// TURN-Servers (relay). Wer die annimmt, schickt Pakete dorthin. Deshalb
// filtert `lokalesWrtc` auch, was von aussen hereinkommt.
//
// OHNE STUN GEHT ES IM LAN WEITER: Die Rechner tauschen Host-Kandidaten aus,
// also ihre eigenen Adressen. In der Desktop-App stehen sie im Klartext
// (gemessen, Electron 42). Browser verbergen sie hinter `<uuid>.local` und
// loesen sie per mDNS im selben Netz auf; `.local` gilt hier darum als LAN.
// ───────────────────────────────────────────────────────────────────────────

/** Namen, die nach RFC 6762/8375 bzw. ICANN nie im oeffentlichen DNS stehen. */
const LAN_ENDUNGEN = ['.local', '.home.arpa', '.internal']

const istLanIpv4 = (host: string): boolean => {
  const teile = host.split('.').map(Number)
  if (teile.length !== 4 || teile.some((t) => !Number.isInteger(t) || t < 0 || t > 255)) return false
  const [a, b] = teile
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

/** Loopback, Link-Local (fe80::/10) und Unique-Local (fc00::/7) — ohne den
 *  Bereich von Tailscale: das VPN laeuft uebers Internet, sein IPv4-Bereich
 *  100.64/10 zaehlt oben ebenso wenig. */
const istLanIpv6 = (host: string): boolean =>
  !host.startsWith('fd7a:115c:a1e0:') && (host === '::1' || /^fe[89ab][0-9a-f]:/.test(host) || /^f[cd][0-9a-f]{2}:/.test(host))

/** Liegt der Host im eigenen Netz? Im Zweifel nein. */
export const istLanHost = (roh: string): boolean => {
  const host = roh.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!host) return false
  if (host.includes(':')) return istLanIpv6(host)
  if (/^[\d.]+$/.test(host)) return istLanIpv4(host)
  // Ein Name ohne Punkt (`regie-pc`) wird nur im eigenen Netz aufgeloest.
  return !host.includes('.') || LAN_ENDUNGEN.some((e) => host.endsWith(e))
}

/** Nur die Signaling-Server, die im eigenen Netz stehen. */
export const nurLanSignaling = (server: readonly string[]): string[] =>
  server.filter((adresse) => {
    try {
      const url = new URL(adresse)
      return (url.protocol === 'ws:' || url.protocol === 'wss:') && istLanHost(url.hostname)
    } catch {
      return false
    }
  })

/**
 * Darf dieser ICE-Kandidat der Gegenseite benutzt werden? Aufbau (RFC 8839):
 * `candidate:<foundation> <component> <proto> <prio> <adresse> <port> typ <typ> …`
 */
export const istLanKandidat = (kandidat: string): boolean => {
  const feld = kandidat.trim().replace(/^a=/, '').split(/\s+/)
  const adresse = (feld[4] ?? '').toLowerCase()
  const istAdresse = adresse.includes(':') || /^[\d.]+$/.test(adresse) || adresse.endsWith('.local')
  return feld[6] === 'typ' && feld[7] === 'host' && istAdresse && istLanHost(adresse)
}

/** Entfernt aus einer SDP jeden Kandidaten, der nicht im LAN liegt. */
export const sdpNurLan = (sdp: string): string =>
  sdp
    .split(/\r?\n/)
    .filter((zeile) => !zeile.startsWith('a=candidate:') || istLanKandidat(zeile))
    .join('\r\n')

/**
 * WebRTC-Bausteine fuer simple-peer (`opts.wrtc`), die nur das LAN kennen.
 * Erst beim Verbinden gebaut: `RTCPeerConnection` gibt es nur im Browser.
 */
export const lokalesWrtc = () => {
  class NurLokalPeerConnection extends RTCPeerConnection {
    constructor(config?: RTCConfiguration) {
      super({ ...config, iceServers: [] })
    }

    override setRemoteDescription(beschreibung?: RTCSessionDescriptionInit): Promise<void> {
      if (!beschreibung?.sdp) return super.setRemoteDescription(beschreibung as RTCSessionDescriptionInit)
      return super.setRemoteDescription({ type: beschreibung.type, sdp: sdpNurLan(beschreibung.sdp) })
    }

    override addIceCandidate(kandidat?: RTCIceCandidateInit | null): Promise<void> {
      // Leerer Kandidat = „das waren alle", kein Ziel.
      if (kandidat?.candidate && !istLanKandidat(kandidat.candidate)) return Promise.resolve()
      return super.addIceCandidate(kandidat)
    }
  }
  return { RTCPeerConnection: NurLokalPeerConnection, RTCSessionDescription, RTCIceCandidate }
}
