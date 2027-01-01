import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyNativeEnvelope, verifyProductionEntitlement } from '../src/main/util/nativeEntitlement'
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const keys = { test: publicKey.export({ format: 'jwk' }).x! }
const payload = { v: 1, id: 'L-TEST', produkt: 'lz-cable-planner', edition: 'pro', kaeufer: 'k_0123456789', ausgestellt: '2026-12-01', updatesBis: '2027-12-01' }
function make(p = payload, key = 'test') {
  const daten = Buffer.from(JSON.stringify(p)).toString('base64url')
  return JSON.stringify({ format: 'lz-lizenz/1', schluessel: key, daten, signatur: sign(null, Buffer.from('lz-lizenz/1.' + daten), privateKey).toString('base64url') })
}
const release = '2026-12-24'
describe('native Cable Planner licence validation', () => {
  it('accepts signed eligible release and inclusive last-covered date', () => {
    expect(verifyNativeEnvelope(make(), release, keys)).toBe(true)
    expect(verifyNativeEnvelope(make(), '2027-12-01', keys)).toBe(true)
    expect(verifyNativeEnvelope(make(), '2027-12-02', keys)).toBe(false)
  })
  it('rejects forged entitlement, malformed dates, signatures, unrelated products', () => {
    for (const p of [{ ...payload, produkt: 'lz-scopes' }, { ...payload, edition: 'free' }, { ...payload, updatesBis: '2027-02-31' }, { ...payload, kaeufer: 'fake' }]) expect(verifyNativeEnvelope(make(p), release, keys)).toBe(false)
    for (const t of [undefined, '', {}, JSON.stringify({ gueltig: true }), make().replace('test', 'unknown'), make().replace(/"signatur":"./, '"signatur":"!')]) expect(verifyNativeEnvelope(t, release, keys)).toBe(false)
    expect(verifyNativeEnvelope(make(), '2026-02-31', keys)).toBe(false)
    expect(verifyNativeEnvelope(make(), release, { test: 'A'.repeat(43) })).toBe(false)
  })
  it('sealed production entry rejects ephemeral/renamed test key', () => {
    expect(verifyProductionEntitlement(make(), release)).toBe(false)
    expect(verifyProductionEntitlement(make(payload, 'lz-2027-a'), release)).toBe(false)
  })
})

import { nativeEntitlement } from '../src/main/util/nativeEntitlementState'
describe('native Pro IPC policy', () => {
  it('only public marker or unpackaged dev can run ungated', () => {
    expect(() => nativeEntitlement({ channel: 'public', preview: false, releaseDate: null }).require()).not.toThrow()
    expect(() => nativeEntitlement(null, true).require()).not.toThrow()
    for (const marker of [null, {}, { channel: 'public', preview: true }, { channel: 'protected', preview: false, releaseDate: release }]) {
      const p = nativeEntitlement(marker)
      expect(p.update(make())).toBe(false)
      expect(() => p.require()).toThrow(/Pro licence/)
      expect(p.update(null)).toBe(false)
    }
  })
})

it('checks signed usage expiry independently of version coverage', () => {
  const valid = { ...payload, v: 2, ausgestellt: '2000-01-01', nutzungBis: '9999-12-31' }
  expect(verifyNativeEnvelope(make(valid), '2020-01-01', keys)).toBe(true)
  const expired = { ...valid, nutzungBis: '2021-01-01' }
  expect(verifyNativeEnvelope(make(expired), '2020-01-01', keys)).toBe(false)
  expect(verifyNativeEnvelope(make({ ...payload, v: 2 }), release, keys)).toBe(false)
})
