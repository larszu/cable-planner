// Punktwolken als Kulisse im Gebaeude 3D (#1410). Gelesen wird nur LAS
// (unkomprimiert) und nur, wenn die Datei klein ist; LAZ und E57 brauchen
// einen Decoder, der hier nicht mitgeliefert wird, und die Ansicht sagt das.
// Rein (ArrayBuffer rein, Zahlen raus), damit der Worker nur ein Rahmen ist.

/** Groesste Datei, die gelesen wird (Bytes). Alles darueber bleibt aus: kein Speicher-Risiko durch eine Kulisse. */
export const PUNKTWOLKE_MAX_BYTES = 64 * 1024 * 1024
/** Soviele Punkte werden hoechstens gezeichnet (gleichmaessig ausgeduennt). */
export const PUNKTWOLKE_MAX_PUNKTE = 300_000

export type WolkeAblehnung = 'laz' | 'e57' | 'zu-gross' | 'unbekannt' | 'leer'

export interface Punktwolke {
  /** x, y, z je Punkt in Metern, LAS-Achsen (z oben), um `mitte` verschoben. */
  positionen: Float32Array
  anzahl: number
  /** Punkte in der Datei (vor dem Ausduennen). */
  gesamt: number
  /** Mitte der Huellbox in der Datei (x, y) und kleinstes z, in Metern. */
  mitte: [number, number, number]
  /** Ausdehnung (x, y, z) in Metern. */
  groesse: [number, number, number]
}

export type WolkeErgebnis = { ok: true; wolke: Punktwolke } | { ok: false; grund: WolkeAblehnung }

export function leseLas(daten: ArrayBuffer): WolkeErgebnis {
  if (daten.byteLength > PUNKTWOLKE_MAX_BYTES) return { ok: false, grund: 'zu-gross' }
  const b = new Uint8Array(daten, 0, Math.min(8, daten.byteLength))
  const kopf = String.fromCharCode(...b)
  if (kopf.startsWith('ASTM-E57')) return { ok: false, grund: 'e57' }
  if (!kopf.startsWith('LASF') || daten.byteLength < 227) return { ok: false, grund: 'unbekannt' }
  const v = new DataView(daten)
  const format = v.getUint8(104)
  // Bit 7 (und 6) des Formats kennzeichnen LAZ.
  if (format & 0xc0) return { ok: false, grund: 'laz' }
  const versionMinor = v.getUint8(25)
  const offsetDaten = v.getUint32(96, true)
  const laenge = v.getUint16(105, true)
  let n = v.getUint32(107, true)
  if (versionMinor >= 4 && daten.byteLength >= 375) {
    const gross = v.getBigUint64(247, true)
    if (gross > 0n && gross < BigInt(Number.MAX_SAFE_INTEGER)) n = Number(gross)
  }
  if (laenge < 12 || n === 0) return { ok: false, grund: 'leer' }
  n = Math.min(n, Math.floor((daten.byteLength - offsetDaten) / laenge))
  if (n <= 0) return { ok: false, grund: 'leer' }
  const sx = v.getFloat64(131, true), sy = v.getFloat64(139, true), sz = v.getFloat64(147, true)
  const ox = v.getFloat64(155, true), oy = v.getFloat64(163, true), oz = v.getFloat64(171, true)
  const schritt = Math.max(1, Math.ceil(n / PUNKTWOLKE_MAX_PUNKTE))
  const anzahl = Math.ceil(n / schritt)
  const roh = new Float64Array(anzahl * 3)
  let k = 0
  const mn = [Infinity, Infinity, Infinity]
  const mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < n; i += schritt) {
    const p = offsetDaten + i * laenge
    const x = v.getInt32(p, true) * sx + ox
    const y = v.getInt32(p + 4, true) * sy + oy
    const z = v.getInt32(p + 8, true) * sz + oz
    if (!Number.isFinite(x + y + z)) continue
    roh[k * 3] = x; roh[k * 3 + 1] = y; roh[k * 3 + 2] = z
    k += 1
    if (x < mn[0]!) mn[0] = x
    if (y < mn[1]!) mn[1] = y
    if (z < mn[2]!) mn[2] = z
    if (x > mx[0]!) mx[0] = x
    if (y > mx[1]!) mx[1] = y
    if (z > mx[2]!) mx[2] = z
  }
  if (k === 0) return { ok: false, grund: 'leer' }
  const mitte: [number, number, number] = [(mn[0]! + mx[0]!) / 2, (mn[1]! + mx[1]!) / 2, mn[2]!]
  // Float32 reicht erst nach dem Verschieben: Landeskoordinaten liegen bei Millionen.
  const positionen = new Float32Array(k * 3)
  for (let i = 0; i < k; i++) {
    positionen[i * 3] = roh[i * 3]! - mitte[0]
    positionen[i * 3 + 1] = roh[i * 3 + 1]! - mitte[1]
    positionen[i * 3 + 2] = roh[i * 3 + 2]! - mitte[2]
  }
  return { ok: true, wolke: { positionen, anzahl: k, gesamt: n, mitte, groesse: [mx[0]! - mn[0]!, mx[1]! - mn[1]!, mx[2]! - mn[2]!] } }
}
