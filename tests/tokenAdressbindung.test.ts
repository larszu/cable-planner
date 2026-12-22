import { beforeEach, describe, expect, it, vi } from 'vitest'

// ---------------------------------------------------------------------------
// Ein Token gehoert zu dem Server, fuer den es hinterlegt wurde.
//
// Bei NetBox und der Geraetebibliothek kommt die Adresse mit jedem Aufruf aus
// dem Renderer. Kein Kanal gibt das Token heraus -- aber bis v9.20.0 genuegte
// ein Aufruf mit fremder Adresse, und main schickte es dorthin.
// Fuer die Mietsoftware prueft das `erpApi.test.ts`.
// ---------------------------------------------------------------------------

const bund = new Map<string, string>()
vi.mock('keytar', () => ({
  default: {
    getPassword: async (_s: string, k: string) => bund.get(k) ?? null,
    setPassword: async (_s: string, k: string, w: string) => void bund.set(k, w),
    deletePassword: async (_s: string, k: string) => bund.delete(k),
  },
}))

const { netboxCredentialsService } = await import('../src/main/services/credentialsService')
const { tokenStore } = await import('../src/main/services/deviceLibraryService')

beforeEach(() => bund.clear())

describe('NetBox', () => {
  it('gibt das Token nur für die Instanz, an die es gebunden ist', async () => {
    await netboxCredentialsService.saveToken('abc')
    expect(await netboxCredentialsService.getTokenFuer('https://netbox.example')).toBe('abc')
    await expect(netboxCredentialsService.getTokenFuer('https://fremd.example')).rejects.toThrow('neu eintragen')
    expect(await netboxCredentialsService.getTokenFuer('https://netbox.example')).toBe('abc')
  })

  it('neu eintragen löst die alte Bindung, löschen auch', async () => {
    await netboxCredentialsService.saveToken('abc')
    await netboxCredentialsService.getTokenFuer('https://alt.example')
    await netboxCredentialsService.saveToken('def')
    expect(await netboxCredentialsService.getTokenFuer('https://neu.example')).toBe('def')
    await netboxCredentialsService.deleteToken()
    expect(bund.size).toBe(0)
  })
})

describe('Gerätebibliothek und Cloud-Projekte', () => {
  it('ein anderer Server gilt als nicht angemeldet, die Anmeldung bleibt', async () => {
    await tokenStore.set('abc', 'https://devices.example')
    expect(await tokenStore.getFuer('https://fremd.example')).toBeNull()
    expect(await tokenStore.getFuer('https://devices.example')).toBe('abc')
    expect(await tokenStore.hat()).toBe(true)
    await tokenStore.clear()
    expect(bund.size).toBe(0)
  })

  it('eine Anmeldung aus einer älteren Fassung bleibt gültig und wird gebunden', async () => {
    bund.set('device-library-token', 'abc')
    expect(await tokenStore.getFuer('https://devices.example')).toBe('abc')
    expect(await tokenStore.getFuer('https://fremd.example')).toBeNull()
  })
})
