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
      downloadUpdate: vi.fn(async () => []),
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
  updater.downloadUpdate.mockClear()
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

  // #1544 — vorher lud diese Stelle automatisch und installierte beim Beenden.
  it('Windows installiert: prüft nur, lädt erst auf Anforderung', async () => {
    setPlatform('win32')
    const mod = await load()
    mod.initAutoUpdater(win as never)
    const r = (await handlers.get('updater:check')!()) as { manual?: string; available: boolean }
    expect(r).toMatchObject({ available: true })
    expect(r.manual).toBeUndefined()
    expect([updater.autoDownload, updater.autoInstallOnAppQuit]).toEqual([false, false])
    expect(updater.checkForUpdatesAndNotify).not.toHaveBeenCalled()
    expect(updater.downloadUpdate).not.toHaveBeenCalled()
    expect(await handlers.get('updater:download')!()).toBe(true)
    expect(updater.downloadUpdate).toHaveBeenCalledOnce()
  })

  it('lädt im manuellen Weg auch auf Anforderung nichts', async () => {
    setPlatform('darwin')
    await load()
    expect(await handlers.get('updater:download')!()).toBe(false)
    expect(updater.downloadUpdate).not.toHaveBeenCalled()
  })

  it('ein gescheiterter Download wirft nicht und lässt die App laufen', async () => {
    setPlatform('win32')
    await load()
    updater.downloadUpdate.mockRejectedValueOnce(new Error('sha512 checksum mismatch'))
    expect(await handlers.get('updater:download')!()).toBe(false)
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('meldet Version, Datum und Änderungen als Text', async () => {
    setPlatform('win32')
    const mod = await load()
    mod.initAutoUpdater(win as never)
    updater.emit('update-available', { version: '9.9.0', releaseDate: '2027-01-05T08:00:00Z', releaseNotes: '<h2>Neu</h2><ul><li>A &amp; B</li><li>C</li></ul>' })
    expect(sent.at(-1)).toMatchObject({ state: 'available', version: '9.9.0', releaseDate: '2027-01-05T08:00:00Z', notes: 'Neu\n• A & B\n• C' })
    expect(mod.releaseNotesText('x'.repeat(900)).length).toBeLessThan(610)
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
