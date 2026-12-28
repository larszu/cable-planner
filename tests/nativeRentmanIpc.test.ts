// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest'
const fake = vi.hoisted(() => ({
  channels: new Map<string, (...args: unknown[]) => unknown>(),
  marker: '{}', token: vi.fn(async () => 'synthetic-not-real'), projects: vi.fn(async () => []),
}))
vi.mock('electron', () => ({ app: { isPackaged: true }, ipcMain: { handle: (name: string, handler: (...args: unknown[]) => unknown) => fake.channels.set(name, handler) } }))
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return { ...actual, readFileSync: (path: unknown, ...args: unknown[]) => String(path).endsWith('distribution-channel.json') ? fake.marker : (actual.readFileSync as (...v: unknown[]) => unknown)(path, ...args) }
})
vi.mock('../src/main/services/credentialsService.js', () => ({ credentialsService: { getToken: fake.token } }))
vi.mock('../src/main/services/rentmanApiClient.js', () => ({ createRentmanApiClient: () => ({ getProjects: fake.projects }) }))
import { registerNativeEntitlementIpc } from '../src/main/ipc/nativeEntitlementIpc'
import { registerRentmanIpc } from '../src/main/ipc/rentmanIpc'
const call = (name: string, ...args: unknown[]) => fake.channels.get(name)!({}, ...args)
beforeEach(() => { fake.channels.clear(); fake.token.mockClear(); fake.projects.mockClear() })
describe('real registered Rentman IPC dispatch through native guard', () => {
  it('rejects every Rentman IPC route in protected Free before network/credentials', () => {
    fake.marker = JSON.stringify({ channel: 'protected', preview: false, releaseDate: '2026-12-24' })
    registerNativeEntitlementIpc(); registerRentmanIpc()
    expect(call('licence:native-sync', { gueltig: true })).toBe(false)
    const routes = [...fake.channels.keys()].filter(k => k.startsWith('rentman:'))
    expect(routes.length).toBe(7)
    for (const route of routes) expect(() => call(route)).toThrow(/Pro licence/)
    expect(fake.token).not.toHaveBeenCalled(); expect(fake.projects).not.toHaveBeenCalled()
  })
  it('preserves public IPC behaviour and blocks malformed markers', async () => {
    fake.marker = JSON.stringify({ channel: 'public', preview: false, releaseDate: null })
    registerNativeEntitlementIpc(); registerRentmanIpc()
    await expect(call('rentman:get-projects')).resolves.toEqual([])
    expect(fake.projects).toHaveBeenCalledOnce()
    fake.marker = '{'; registerNativeEntitlementIpc()
    expect(() => call('rentman:get-projects')).toThrow(/Pro licence/)
  })
})
