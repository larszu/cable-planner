// Native offline verification for the protected candidate; independent of renderer state.
// This does not open the packaging hold. IPC wiring and signed manifest remain separate gates.
import { createPublicKey, verify } from 'node:crypto'

const produkt = 'lz-cable-planner'
const productionKey = 'R7DmFM5Mk8BGR122ojwtThgmByfG37DRC8eBxLU3vTQ'
const format = 'lz-lizenz/1'
const prefix = format + '.'
const date = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s
}
const object = (s: unknown): s is Record<string, unknown> => !!s && typeof s === 'object' && !Array.isArray(s)
function decode(s: unknown): Buffer {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]+$/.test(s)) throw Error('encoding')
  const b = Buffer.from(s, 'base64url')
  if (b.toString('base64url') !== s) throw Error('noncanonical')
  return b
}
/** Testable primitive. Only the sealed production entry below is for IPC use. */
export function verifyNativeEnvelope(text: unknown, releaseDate: string, keys: Readonly<Record<string, string>>): boolean {
  if (typeof text !== 'string' || text.length > 16_384 || !date(releaseDate)) return false
  try {
    const env: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (!object(env) || env.format !== format || typeof env.schluessel !== 'string' || !Object.hasOwn(keys, env.schluessel)) return false
    const data = decode(env.daten), signature = decode(env.signatur), publicKey = decode(keys[env.schluessel])
    if (signature.length !== 64 || publicKey.length !== 32) return false
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKey.toString('base64url') }, format: 'jwk' })
    if (!verify(null, Buffer.from(prefix + env.daten), key, signature)) return false
    const p: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data))
    if (!object(p) || !date(p.ausgestellt)) return false
    const today = new Date().toISOString().slice(0, 10)
    if (p.v === 2) {
      if (!date(p.nutzungBis) || today > p.nutzungBis || today < p.ausgestellt || today < releaseDate) return false
    } else if (p.v !== 1 || 'nutzungBis' in p) return false
    return p.produkt === produkt && p.edition === 'pro' &&
      typeof p.id === 'string' && /^L-[A-Z0-9]{4,32}$/.test(p.id) &&
      typeof p.kaeufer === 'string' && /^k_[a-z0-9]{8,64}$/.test(p.kaeufer) &&
      date(p.ausgestellt) && date(p.updatesBis) && p.updatesBis >= p.ausgestellt && p.updatesBis >= releaseDate
  } catch { return false }
}
const keys = Object.freeze({ 'lz-2027-a': productionKey })
export function verifyProductionEntitlement(text: unknown, releaseDate: string): boolean {
  return verifyNativeEnvelope(text, releaseDate, keys)
}
