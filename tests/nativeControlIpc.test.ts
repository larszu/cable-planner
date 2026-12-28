// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  channels: new Map<string, (...args: unknown[]) => unknown>(),
  marker: '{}', connect: vi.fn(async () => ({})), disconnect: vi.fn(async () => {}),
  switcher: vi.fn(async () => ({ ok: true })), ensure: vi.fn(async () => 'synthetic-only'),
  save: vi.fn(async () => ({})), token: vi.fn(async () => 'synthetic-only'),
}))
vi.mock('electron', () => ({
  app: { isPackaged: true }, BrowserWindow: { getAllWindows: () => [] },
  ipcMain: { handle: (name: string, handler: (...args: unknown[]) => unknown) => fake.channels.set(name, handler), on: vi.fn() },
}))
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return { ...actual, readFileSync: (path: unknown, ...args: unknown[]) => String(path).endsWith('distribution-channel.json') ? fake.marker : (actual.readFileSync as (...v: unknown[]) => unknown)(path, ...args) }
})
vi.mock('../src/main/services/atemSession.js', () => ({
  connectAtem: fake.connect, connectedAtem: () => null, disconnectAtem: fake.disconnect,
  atemStatus: () => ({}), atemEvents: () => [], pushAtemEvent: vi.fn(),
}))
vi.mock('../src/main/services/switcherControl/index.js', () => ({
  sendControlAction: fake.switcher, companionConnections: vi.fn(),
}))
vi.mock('../src/main/services/credentialsService.js', () => ({
  mcpTokenService: { ensure: fake.ensure, get: fake.token, reset: fake.token },
}))
vi.mock('../src/main/mcp/mcpEinstellungen.js', () => ({
  ladeMcpEinstellungen: async () => ({ an: true, port: 4192, schreibenErlaubt: false }),
  speichereMcpEinstellungen: fake.save,
}))
import { registerNativeEntitlementIpc } from '../src/main/ipc/nativeEntitlementIpc'
import { registerAtemIpc } from '../src/main/ipc/atemIpc'
import { registerAtemLabelFollowIpc } from '../src/main/ipc/atemLabelFollowIpc'
import { registerVideohubIpc } from '../src/main/ipc/videohubIpc'
import { registerSwitcherIpc } from '../src/main/ipc/switcherIpc'
import { registerMcpIpc } from '../src/main/ipc/mcpIpc'
import { startMcpServer } from '../src/main/mcp/mcpServer'
const call = (name: string, ...args: unknown[]) => fake.channels.get(name)!({}, ...args)

let register = () => {
  registerNativeEntitlementIpc(); registerAtemIpc(); registerAtemLabelFollowIpc()
  registerVideohubIpc(); registerSwitcherIpc()
}
beforeEach(() => { fake.channels.clear(); vi.clearAllMocks() })

describe('native protected control IPC', () => {
  it('rejects all 20 non-cleanup ATEM, Videohub and switcher routes before native service dispatch', () => {
    fake.marker = JSON.stringify({ channel: 'protected', preview: false, releaseDate: '2026-12-24' })
    register()
    expect(call('licence:native-sync', { gueltig: true })).toBe(false)
    const clean = new Set(['atem:disconnect', 'atemLabelFollow:stop', 'licence:native-sync'])
    const routes = [...fake.channels.keys()].filter(k => !clean.has(k))
    expect(routes.length).toBe(20)
    for (const route of routes) expect(() => call(route)).toThrow(/Pro licence/)
    expect(fake.connect).not.toHaveBeenCalled(); expect(fake.switcher).not.toHaveBeenCalled()
  })
  it('preserves public behavior and allows protected Free cleanup', async () => {
    fake.marker = JSON.stringify({ channel: 'public', preview: false, releaseDate: null })
    register()
    await expect(call('atem:connect', 'synthetic')).resolves.toEqual({ ip: 'synthetic', summary: null })
    await expect(call('switcher:send', { protocol: 'atem' })).resolves.toEqual({ ok: true })
    expect(fake.connect).toHaveBeenCalledOnce(); expect(fake.switcher).toHaveBeenCalledOnce()
    fake.marker = '{}'; registerNativeEntitlementIpc()
    await expect(call('atem:disconnect')).resolves.toEqual({ ok: true })
  })
  it('blocks MCP privileged routes, remembered autostart, and direct service start before token access', async () => {
    fake.marker = JSON.stringify({ channel: 'protected', preview: false, releaseDate: '2026-12-24' })
    registerNativeEntitlementIpc(); registerMcpIpc()
    const routes = [...fake.channels.keys()].filter(k => k.startsWith('mcp:') && k !== 'mcp:stop')
    expect(routes).toHaveLength(7)
    for (const route of routes) expect(() => call(route)).toThrow(/Pro licence/)
    await expect(startMcpServer()).rejects.toThrow(/Pro licence/)
    expect(fake.ensure).not.toHaveBeenCalled(); expect(fake.token).not.toHaveBeenCalled(); expect(fake.save).not.toHaveBeenCalled()
  })
})
