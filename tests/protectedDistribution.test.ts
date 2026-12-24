import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyPairSync, sign } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { assertPublicPackaging, distributionConfig, MARKER } from '../scripts/distribution-channel.mjs'

const localProtected = { LZ_DISTRIBUTION_CHANNEL: 'protected', LZ_RELEASE_DATUM: '2026-12-23' }
const testDate = '2026-12-23'

describe('local protected channel cannot become an ordinary public release', () => {
  it('public default remains ungated and preview only works locally', () => {
    expect(distributionConfig({})).toEqual({ channel: 'public', preview: false, releaseDate: null })
    expect(distributionConfig({ LZ_LIZENZPFLICHT: '1' }).preview).toBe(true)
    expect(() => distributionConfig({ LZ_LIZENZPFLICHT: '1', CI: 'true' })).toThrow(/local-only/)
  })

  it('protected requires explicit valid release date and refuses public CI and preview override', () => {
    expect(distributionConfig(localProtected)).toEqual({ channel: 'protected', preview: false, releaseDate: testDate })
    for (const date of [undefined, '2026-02-31', '2026-12-23T00:00:00Z']) {
      expect(() => distributionConfig({ ...localProtected, LZ_RELEASE_DATUM: date })).toThrow(/release date/)
    }
    expect(() => distributionConfig({ ...localProtected, GITHUB_ACTIONS: 'true' })).toThrow(/local-only/)
    expect(() => distributionConfig({ ...localProtected, LZ_LIZENZPFLICHT: '0' })).toThrow(/override/)
    expect(() => distributionConfig({ LZ_DISTRIBUTION_CHANNEL: 'pro' })).toThrow(/Invalid/)
  })

  it('an actual marker plus explicit public distribution are required by the packaging guard', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lz-dist-test-'))
    try {
      const out = join(dir, 'dist', 'renderer')
      mkdirSync(out, { recursive: true })
      const marker = join(out, MARKER)
      expect(() => assertPublicPackaging(dir, {})).toThrow(/marker/)
      writeFileSync(marker, JSON.stringify(distributionConfig(localProtected)))
      const config = (await import('../electron-builder.js')).default
      expect(() => config.beforePack({ packager: { projectDir: dir } })).toThrow(/protected\/preview/i)
      // The public-packager positive fixture must not inherit the dedicated
      // paid signing job's ambient channel. First assertion above tested the
      // actual inherited environment; the following explicitly test public.
      vi.stubEnv('LZ_DISTRIBUTION_CHANNEL', 'public')
      vi.stubEnv('LZ_RELEASE_DATUM', undefined)
      vi.stubEnv('LZ_LIZENZPFLICHT', undefined)
      expect(() => config.beforePack({ packager: { projectDir: dir } })).toThrow(/protected\/preview/i)
      expect(() => assertPublicPackaging(dir, {})).toThrow('protected/preview')
      expect(() => assertPublicPackaging(dir, localProtected)).toThrow(/blocked/)
      writeFileSync(marker, JSON.stringify(distributionConfig({ LZ_LIZENZPFLICHT: '1' })))
      expect(() => assertPublicPackaging(dir, {})).toThrow('protected/preview')
      writeFileSync(marker, JSON.stringify(distributionConfig({})))
      expect(() => assertPublicPackaging(dir, {})).not.toThrow()
      const lib = join(dir, 'src', 'renderer', 'lib')
      mkdirSync(lib, { recursive: true })
      const key = 'R7DmFM5Mk8BGR122ojwtThgmByfG37DRC8eBxLU3vTQ'
      writeFileSync(join(lib, 'lizenz.ts'), `export const SCHLUESSEL = Object.freeze({ 'prod': '${key}' })`)
      const assets = join(out,'assets')
      mkdirSync(assets)
      const bundle = join(assets,'index-test.js')
      writeFileSync(bundle,'no verification key')
      expect(() => config.beforePack({ packager: { projectDir: dir } })).toThrow(/missing from the compiled renderer/)
      writeFileSync(bundle,key)
      expect(() => config.beforePack({ packager: { projectDir: dir } })).not.toThrow()
      writeFileSync(bundle,key + 'aBPtOveDiiI5u7i9dyZpcYDzCbBld9yeAWl-JVpIHR0')
      expect(() => config.beforePack({ packager: { projectDir: dir } })).toThrow(/Known test key/)
      expect(() => assertPublicPackaging(dir, { LZ_LIZENZPFLICHT: '1' })).toThrow(/blocked/)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const key = { 'wegwerf-1': publicKey.export({ format: 'jwk' }).x! }
const payload = (updatesBis: string) => {
  const daten = Buffer.from(JSON.stringify({ v: 1, id: 'L-TEST', produkt: 'lz-cable-planner', edition: 'pro', kaeufer: 'k_' + '0'.repeat(24), ausgestellt: '2026-12-01', updatesBis })).toString('base64url')
  return JSON.stringify({ format: 'lz-lizenz/1', schluessel: 'wegwerf-1', daten, signatur: sign(null, Buffer.from('lz-lizenz/1.' + daten), privateKey).toString('base64url') })
}
const fakeLicence = { gueltig: true, grund: 'ok', edition: 'pro', verlaengerungFuerNeuere: false, lizenz: { v: 1, id: 'L-TEST', produkt: 'lz-cable-planner', edition: 'pro', kaeufer: 'k_' + '0'.repeat(24), ausgestellt: '2026-12-01', updatesBis: '2099-12-31' } } as const

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})
async function protectedModule() {
  vi.resetModules()
  vi.stubGlobal('__LZ_DISTRIBUTION_CHANNEL__', 'protected')
  vi.stubGlobal('__LZ_RELEASE_DATUM__', testDate)
  vi.stubGlobal('__LZ_LIZENZPFLICHT__', '0')
  return import('../src/renderer/lib/lizenz')
}

describe('protected renderer trusts actual verification only', () => {
  it('vendor preview toggle and forged result cannot unlock Pro', async () => {
    const L = await protectedModule()
    const vendor = await import('../src/renderer/vendor/lz-lizenz/index.js')
    vendor.setzeLizenzpflicht(L.PRODUKT, false)
    vendor.setzeLizenz(L.PRODUKT, fakeLicence)
    expect(L.lizenzpflichtAn()).toBe(true)
    expect(L.laeuftAlsPro()).toBe(false)
    for (const f of [...L.ABGEFRAGT, ...L.NOCH_NICHT_ABGEFRAGT]) expect(L.darfFunktion(f), f).toBe(false)
    expect(L.darfNeuAnlegen()).toBe(true)
  })

  it('a correctly signed arbitrary test key still cannot activate protected Pro', async () => {
    const L = await protectedModule()
    const text = payload('2099-12-31')
    const map = new Map<string,string>()
    const s = { getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>void map.set(k,v),removeItem:(k:string)=>void map.delete(k) }
    const result = await L.einspielen(text, { speicher:s, schluessel:key })
    expect(result.grund).toBe('schluessel-unbekannt')
    expect(map.size).toBe(0)
    const { STORAGE_KEYS } = await import('../src/renderer/lib/storageKeys')
    s.setItem(STORAGE_KEYS.lizenz,text)
    expect((await L.ladeGespeicherte({speicher:s,schluessel:key}))?.grund).toBe('schluessel-unbekannt')
    expect(L.laeuftAlsPro()).toBe(false)
    expect(s.getItem(STORAGE_KEYS.lizenz)).toBe(text)
  })

  it('existing unrestricted projects do not consume the protected Free allowance', async () => {
    const L = await protectedModule()
    const { STORAGE_KEYS } = await import('../src/renderer/lib/storageKeys')
    const map = new Map<string,string>([[STORAGE_KEYS.lizenzNeuAngelegt, JSON.stringify(['older-a','older-b','older-c'])]])
    const s = { getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>void map.set(k,v),removeItem:(k:string)=>void map.delete(k) }
    expect(L.angelegteProjekte(s)).toBe(0)
    expect(L.darfNeuAnlegen(s)).toBe(true)
    L.merkeNeuAngelegt('new-free',s)
    expect(L.darfNeuAnlegen(s)).toBe(false)
    expect(map.get(STORAGE_KEYS.lizenzNeuAngelegt)).toContain('older-c')
    expect(map.get(STORAGE_KEYS.lizenzNeuAngelegtGeschuetzt)).toBe(JSON.stringify(['new-free']))
  })

  it('protected UI shows the real Free gate instead of the Pro dialog', async () => {
    const L = await protectedModule()
    const { createElement, act } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { ProSchranke } = await import('../src/renderer/components/shared/ProSchloss')
    const { LizenzTab } = await import('../src/renderer/components/Settings/tabs/LizenzTab')
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    try {
      act(() => root.render(createElement(ProSchranke, { funktion:'atem-konfig', offen:true, onClose:()=>{}, children:createElement('div',{id:'forbidden-pro-content'}) })))
      expect(document.getElementById('forbidden-pro-content')).toBeNull()
      expect(document.querySelector('[data-testid="pro-hinweis-atem-konfig"]')).not.toBeNull()
      act(() => root.render(createElement(LizenzTab)))
      expect(document.querySelector('[data-testid="lizenz-status"]')).not.toBeNull()
      expect(document.querySelector(`a[href="${L.KAUFEN_URL}"]`)).not.toBeNull()
    } finally {
      act(() => root.unmount())
      host.remove()
    }
  })

  it('protected build with invalid injected release date fails closed', async () => {
    vi.resetModules()
    vi.stubGlobal('__LZ_DISTRIBUTION_CHANNEL__','protected')
    vi.stubGlobal('__LZ_RELEASE_DATUM__','2026-02-31')
    await expect(import('../src/renderer/lib/lizenz')).rejects.toThrow(/release date/)
  })

  it('signed covered release remains Pro after update cutoff; later release is Free', async () => {
    // Test the identical offline verifier with an ephemeral private key only.
    // The protected app never trusts this key (regression above).
    const { pruefeLizenz } = await import('../src/renderer/vendor/lz-lizenz/index.js')
    const text = payload('2027-01-01')
    const covered = await pruefeLizenz(text,{produkt:'lz-cable-planner',releaseDatum:'2027-01-01',heute:'2099-12-31',schluessel:key})
    expect(covered).toMatchObject({gueltig:true,edition:'pro',verlaengerungFuerNeuere:true})
    const after = await pruefeLizenz(text,{produkt:'lz-cable-planner',releaseDatum:'2027-01-02',heute:'2099-12-31',schluessel:key})
    expect(after).toMatchObject({gueltig:false,grund:'updates-abgelaufen'})
  })
})
