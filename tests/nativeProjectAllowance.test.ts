// @vitest-environment node
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({ dir: '', marker: '{}', path: '', channels: new Map<string, (...v: unknown[]) => unknown>() }))
vi.mock('electron', () => ({
  app: { isPackaged: true, getPath: () => fake.dir },
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [fake.path] }) },
  ipcMain: { handle: (name: string, handler: (...v: unknown[]) => unknown) => fake.channels.set(name, handler) },
}))
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return { ...actual, readFileSync: (p: unknown, ...args: unknown[]) => String(p).endsWith('distribution-channel.json') ? fake.marker : (actual.readFileSync as (...v: unknown[]) => unknown)(p, ...args) }
})
// Import after isolated userData exists: project module binds recents on import.
const call = (name: string, ...args: unknown[]) => fake.channels.get(name)!({}, ...args)

describe('native protected Free new project allowance', () => {
  it('only one concurrent confirmed New; reopening and saving existing plans remains unrestricted; public mode unchanged', async () => {
    fake.dir = await mkdtemp(path.join(tmpdir(), 'cable-test-project-'))
    try {
      const { registerNativeEntitlementIpc } = await import('../src/main/ipc/nativeEntitlementIpc')
      const { registerProjectIpc } = await import('../src/main/ipc/projectIpc')
      fake.marker = JSON.stringify({ channel: 'protected', preview: false, releaseDate: '2026-12-24' })
      registerNativeEntitlementIpc(); registerProjectIpc()
      expect(await Promise.all([call('project:new'), call('project:new')])).toEqual(expect.arrayContaining([true, false]))
      registerNativeEntitlementIpc(); registerProjectIpc()
      expect(await call('project:new')).toBe(false)
      fake.path = path.join(fake.dir, 'legacy.cableplan')
      await writeFile(fake.path, JSON.stringify({ metadata: { name: 'Existing plan' }, equipment: [], cables: [] }))
      const opened = await call('project:open') as { data: unknown }
      expect(opened.data).toMatchObject({ metadata: { name: 'Existing plan' } })
      expect(await call('project:save', opened.data, fake.path)).toBe(fake.path)
      expect(JSON.parse(await readFile(fake.path, 'utf8'))).toMatchObject({ metadata: { name: 'Existing plan' } })
      fake.marker = JSON.stringify({ channel: 'public', preview: false, releaseDate: null })
      registerNativeEntitlementIpc()
      expect(await call('project:new')).toBe(true)
      expect(await call('project:new')).toBe(true)
    } finally { await rm(fake.dir, { recursive: true, force: true }) }
  })
})
