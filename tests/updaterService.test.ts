import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// #1378 — der Dienst selbst, gegen gemockte electron/electron-updater:
// verschluckt er Fehler nach "Jetzt neu starten" noch, und lädt er im
// manuellen Weg (ad-hoc signierter Mac) trotzdem herunter?

const { handlers, sent, updater } = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { EventEmitter } = require('node:events') as typeof import('node:events')
  return {
    handlers: new Map<string, (...args: unknown[]) => unknown>(),
    sent: [] as Array<{ state: string; message?: string; stuck?: boolean }>,
    updater: Object.assign(new EventEmitter(), {
      autoDownload: true,
      autoInstallOnAppQuit: true,
      checkForUpdates: vi.fn(async () => ({ updateInfo: { version: '9.9.0' } })),
      checkForUpdatesAndNotify: vi.fn(async () => null),
      quitAndInstall: vi.fn(),
    }),
  }
})

vi.mock('electron-updater', () => ({ default: { autoUpdater: updater } }))
vi.mock('electron', () => ({
  app: { getVersion: () => '9.0.0', getPath: () => '/Applications/X.app/Contents/MacOS/X' },
  ipcMain: { handle: (ch: string, fn: (...a: unknown[]) => unknown) => handlers.set(ch, fn) },
  shell: { openExternal: vi.fn(async () => undefined) },
}))
vi.mock('node:child_process', () => {
  // So signiert electron-builder mit `identity: '-'` (ad-hoc).
  const spawnSync = () => ({ stdout: '', stderr: 'Signature=adhoc\nTeamIdentifier=not set\n' })
  return { spawnSync, default: { spawnSync } }
})

const win = {
  isDestroyed: () => false,
  webContents: { send: (_ch: string, s: { state: string }) => sent.push(s) },
}

const platform = process.platform
const setPlatform = (p: NodeJS.Platform) => Object.defineProperty(process, 'platform', { value: p })

beforeEach(() => {
  vi.resetModules()
  handlers.clear()
  sent.length = 0
  updater.removeAllListeners()
  updater.quitAndInstall.mockReset()
})
afterEach(() => {
  setPlatform(platform)
  vi.useRealTimers()
})

const load = async () => {
  const mod = await import('../src/main/services/updaterService')
  mod.registerUpdaterIpc(() => win as never)
  return mod
}

describe('updaterService', () => {
  it('ad-hoc signierter Mac: kein Download, Ergebnis sagt "manuell"', async () => {
    setPlatform('darwin')
    await load()
    const r = (await handlers.get('updater:check')!()) as { available: boolean; manual?: string }
    expect(r.available).toBe(true)
    expect(r.manual).toBe('mac-unsigned')
    expect(updater.autoDownload).toBe(false)
    expect(updater.autoInstallOnAppQuit).toBe(false)
  })

  it('Windows installiert: lädt automatisch', async () => {
    setPlatform('win32')
    await load()
    const r = (await handlers.get('updater:check')!()) as { manual?: string }
    expect(r.manual).toBeUndefined()
    expect(updater.autoDownload).toBe(true)
  })

  it('reicht einen Installationsfehler an den Renderer weiter', async () => {
    setPlatform('win32')
    await load()
    await handlers.get('updater:check')!()
    updater.emit('error', new Error('Code signature did not pass validation'))
    expect(sent.at(-1)).toMatchObject({ state: 'error', message: 'Code signature did not pass validation' })
  })

  it('meldet, wenn die App nach "Jetzt neu starten" weiterläuft', async () => {
    vi.useFakeTimers()
    setPlatform('win32')
    await load()
    await handlers.get('updater:check')!()
    handlers.get('updater:quit-and-install')!()
    await vi.advanceTimersByTimeAsync(25_000)
    expect(updater.quitAndInstall).toHaveBeenCalledOnce()
    expect(sent.filter((s) => s.state === 'error')).toEqual([expect.objectContaining({ stuck: true })])
  })

  it('der Wächter schweigt, wenn schon ein echter Fehler gemeldet ist', async () => {
    vi.useFakeTimers()
    setPlatform('win32')
    await load()
    await handlers.get('updater:check')!()
    updater.quitAndInstall.mockImplementation(() => updater.emit('error', new Error('boom')))
    handlers.get('updater:quit-and-install')!()
    await vi.advanceTimersByTimeAsync(25_000)
    expect(sent.filter((s) => s.state === 'error')).toEqual([expect.objectContaining({ message: 'boom' })])
  })
})
