import type { Port } from '../types/equipment'

/**
 * #1228 — Die Art eines Ports steht an EINER Stelle.
 *
 * Ein Port ist Eingang, Ausgang oder bidirektional. Eingang und Ausgang sagt
 * schon die Liste, in der er steht (`inputs` / `outputs`); das Feld
 * `direction` traegt nur noch `bidirectional`. Bis 2026-11 gab es daneben in
 * der Ports-Sektion ein Feld „Richtung" mit „nur Eingang" / „nur Ausgang" —
 * dieselbe Angabe ein zweites Mal, und sie konnte der Liste widersprechen
 * (ein Port unter „Eingaenge" mit „nur Ausgang").
 *
 * `ordnePortArten` raeumt alte Daten auf: die doppelte Angabe faellt weg, und
 * ein Port, dessen Feld der Liste widersprach, wandert in die Liste, die das
 * Feld meinte. Das Feld war bisher massgeblich (`portRichtung`), also aendert
 * sich am Verhalten nichts — nur der Widerspruch ist weg. Die Kabel zeigen
 * auf die Port-Id und bleiben stecken.
 */
export interface PortListen {
  inputs: Port[]
  outputs: Port[]
}

const ohneRichtung = (port: Port): Port => {
  const { direction: _weg, ...rest } = port
  void _weg
  return rest
}

export const ordnePortArten = <T extends PortListen>(listen: T): T => {
  const gerichtet = (p: Port) => p.direction === 'in' || p.direction === 'out'
  if (!listen.inputs.some(gerichtet) && !listen.outputs.some(gerichtet)) return listen
  // Gewanderte Ports haengen hinten an; die eigenen behalten ihre Reihenfolge.
  const inputs = listen.inputs.filter((p) => p.direction !== 'out').map((p) => (p.direction === 'in' ? ohneRichtung(p) : p))
  const outputs = listen.outputs.filter((p) => p.direction !== 'in').map((p) => (p.direction === 'out' ? ohneRichtung(p) : p))
  inputs.push(...listen.outputs.filter((p) => p.direction === 'in').map(ohneRichtung))
  outputs.push(...listen.inputs.filter((p) => p.direction === 'out').map(ohneRichtung))
  return { ...listen, inputs, outputs }
}

const NETZ_STECKER = new Set([
  'Ethernet/RJ45', 'etherCON', 'GG45', 'SFP', 'SFP+', 'SFP28', 'QSFP', 'QSFP28', 'QSFP-DD',
])
const NETZ_STANDARD = /^(Eth-|NDI|Dante$|AES67$|ST2110|AVB$|AES50$|SRT$|RTMP$|HLS$|RTSP$|Art-Net$|sACN$|PTP$)/
const NETZ_NAME = /sfp|\blan\b|ethernet|network|netzwerk|\bndi\b|dante|aes67/i

/**
 * Ein Netzwerk-Port (Ethernet, SFP, Dante, AES67, NDI …) hat keine Richtung:
 * ein Switch-Port steckt in den Port des ATEM wie in den des Videohubs, und
 * im Katalog stehen sie nur deshalb unter „Eingaenge", weil der Port eine
 * Buchse ist. Ohne diese Regel lehnte `connect_many` Switch → ATEM als
 * Eingang → Eingang ab (gefunden in #1056). Sie steht hier einmal, nicht je
 * Geraet. Ein ausdruecklich gesetztes `direction` gewinnt; ein SDI-/HDMI-
 * Standard am Port schliesst ihn aus (SDI ueber SFP bleibt gerichtet).
 */
export const istNetzwerkPort = (p: Port): boolean => {
  if (p.standard) return NETZ_STANDARD.test(p.standard)
  if (NETZ_STECKER.has(p.connectorType)) return true
  const faser = p.connectorType === 'Fiber' || p.connectorType === 'Fiber Optic LC'
  return faser && NETZ_NAME.test(p.name)
}

/** Richtung eines Ports in seiner Liste, Netzwerk-Ports bidirektional. */
export const portArtInListe = (p: Port, liste: 'in' | 'out'): 'in' | 'out' | 'bidirectional' =>
  p.direction ?? (istNetzwerkPort(p) ? 'bidirectional' : liste)
