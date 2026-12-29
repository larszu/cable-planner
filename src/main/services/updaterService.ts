import { currentUpdateProof } from '../ipc/nativeEntitlementIpc.js'
import electronUpdater from 'electron-updater'
import { app, ipcMain, shell, type BrowserWindow } from 'electron'
import { spawnSync } from 'node:child_process'
import { readDistributionMarker } from '../util/distributionMarker.js'
import path from 'node:path'
import { isNewerVersion } from '../util/versionCompare.js'
import { decideInstallMode, releasePageUrl, type UpdateInstallMode } from '../util/updateInstallMode.js'

const { autoUpdater } = electronUpdater

// Purchased packages must never ingest the public GitHub channel: an older
// public release is unrestricted and can replace a licence-protected build.
// Protected builds use the authenticated resolver. Installation is always manual.
export function usesPublicUpdateChannel(marker: unknown, packaged: boolean): boolean {
  if (!marker || typeof marker !== 'object') return !packaged
  const m = marker as Record<string, unknown>
  return m.channel === 'public' && m.preview === false && m.releaseDate === null
}
const publicUpdatesAllowed = (): boolean => {
  return usesPublicUpdateChannel(readDistributionMarker(), app.isPackaged === true)
}
function isProtected() {
  const marker = readDistributionMarker() as {channel?:string,preview?:boolean} | undefined
  return app.isPackaged && marker?.channel === 'protected' && marker.preview === false
}

async function protectedCheck(current: string) {
  const lizenz = currentUpdateProof()
  if (!isProtected() || !lizenz) return {ok:false,current,message:'A valid Cable Planner Pro licence is required.'}
  const mac = process.platform === 'darwin'
  const win = process.platform === 'win32'
  const selection = {
    produkt:'lz-cable-planner', komponente:'desktop',
    system:mac?'macos':win?'windows':process.platform, arch:mac?'universal':process.arch,
    format:mac?'dmg':win?(process.env.PORTABLE_EXECUTABLE_FILE?'portable-exe':'exe'):process.env.APPIMAGE?'AppImage':'deb',
  }
  const response = await fetch('https://lizenz.zumpelars.de/api/downloads/resolve', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({...selection,lizenz}),
  })
  if (!response.ok) throw Error('Update service HTTP '+response.status)
  const data = await response.json() as Record<string,string>
  if (currentUpdateProof()!==lizenz || Object.entries(selection).some(([k,v])=>data[k]!==v) ||
      !/^\d+\.\d+\.\d+$/.test(data.version) || !/^\d{4}-\d{2}-\d{2}$/.test(data.datum)) throw Error('Invalid update metadata')
  return {ok:true,current,latest:data.version,releaseDate:data.datum,available:isNewerVersion(data.version,current),manual:'protected'}
}

/**
 * #pre-sale — In-App-Auto-Update via electron-updater.
 *
 * Liest die beim Build eingebettete `app-update.yml` (publish: github in
 * electron-builder.js) und prüft die GitHub-Releases auf neue Versionen.
 *
 * Zwei Wege (#1378, siehe util/updateInstallMode):
 *  - auto: prüfen, herunterladen und neu starten sind DREI Schritte, und die
 *    letzten beiden löst der Nutzer aus (#1544). Kein stiller Download, keine
 *    Installation beim Beenden, der niemand zugestimmt hat.
 *  - manuell (macOS ohne Developer-ID, Windows portable): kein Download; die
 *    App meldet die neue Version und öffnet auf Wunsch die Release-Seite.
 *    Ein "Neu starten", das nichts installiert, gibt es dort nicht mehr.
 *
 * Alle Events werden als 'updater:status' an den Renderer gespiegelt
 * (checking · available · not-available · downloading · downloaded · error ·
 * manual-available), damit das UI Fortschritt, Resultat UND Fehler zeigt.
 */
let eventsWired = false
let activeWin: BrowserWindow | null = null
let mode: UpdateInstallMode | null = null
/** Seit dem letzten "Jetzt neu starten" schon ein Fehler gemeldet? Dann schweigt der Wächter. */
let errorSinceQuit = false

/** Wie lange nach "Jetzt neu starten" die App spätestens beendet sein muss. */
const QUIT_WATCHDOG_MS = 20_000

const send = (state: string, version?: string, extra?: Record<string, unknown>) => {
  if (activeWin && !activeWin.isDestroyed()) {
    activeWin.webContents.send('updater:status', { state, version, ...extra })
  }
}

const readCodesign = (): string | null => {
  // …/LZ Cable Planner.app/Contents/MacOS/LZ Cable Planner → …/LZ Cable Planner.app
  const bundle = path.resolve(app.getPath('exe'), '..', '..', '..')
  const r = spawnSync('codesign', ['-dv', '--verbose=2', bundle], { encoding: 'utf8', timeout: 5000 })
  if (r.error) return null
  return `${r.stdout ?? ''}${r.stderr ?? ''}`
}

const installMode = (): UpdateInstallMode => {
  mode ??= decideInstallMode({
    platform: process.platform,
    portable: !!process.env.PORTABLE_EXECUTABLE_FILE,
    codesignOutput: process.platform === 'darwin' ? readCodesign() : null,
  })
  return mode
}

const configure = () => {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
}

type UpdateInfoLike = {
  version: string
  releaseDate?: string
  releaseNotes?: string | { version: string; note: string | null }[] | null
}

/**
 * Die Änderungen als reiner Text. GitHub liefert sie als HTML; angezeigt werden
 * sie in einem Dialog, der nur Text kennt.
 */
export const releaseNotesText = (notes: UpdateInfoLike['releaseNotes'], max = 600): string => {
  const roh = Array.isArray(notes) ? notes.map((n) => n.note ?? '').join('\n') : (notes ?? '')
  const text = roh
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>|<\/(p|h\d|ul|ol|div)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text
}

const details = (info: UpdateInfoLike | undefined) => ({
  releaseDate: info?.releaseDate,
  notes: releaseNotesText(info?.releaseNotes),
})

const wireEvents = (win: BrowserWindow): void => {
  activeWin = win
  if (eventsWired) return
  eventsWired = true
  autoUpdater.on('checking-for-update', () => send('checking'))
  autoUpdater.on('update-available', (info: UpdateInfoLike) => {
    // Im manuellen Weg meldet `manual-available` die Version samt Grund.
    if (installMode().auto) send('available', info.version, details(info))
  })
  autoUpdater.on('update-not-available', (info: { version: string }) => send('not-available', info.version))
  autoUpdater.on('download-progress', (p: { percent: number }) => send('downloading', undefined, { percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info: { version: string }) => send('downloaded', info.version))
  autoUpdater.on('error', (err: Error) => {
    errorSinceQuit = true
    send('error', undefined, { message: err?.message ?? String(err) })
  })
}

export function initAutoUpdater(win: BrowserWindow): void {
  configure()
  if (!publicUpdatesAllowed()) return
  wireEvents(win)
  const m = installMode()
  if (m.auto) {
    autoUpdater.checkForUpdates().catch((err: Error) => {
      console.error('[updater] auto-check failed:', err?.message ?? err)
    })
    return
  }
  autoUpdater
    .checkForUpdates()
    .then((result) => {
      const latest = result?.updateInfo?.version
      if (latest && isNewerVersion(latest, app.getVersion())) {
        send('manual-available', latest, { reason: m.reason, ...details(result?.updateInfo as UpdateInfoLike | undefined) })
      }
    })
    .catch((err: Error) => {
      console.error('[updater] auto-check failed:', err?.message ?? err)
    })
}

export function registerUpdaterIpc(getWin: () => BrowserWindow | null): void {
  ipcMain.handle('updater:check', async () => {
    const current = app.getVersion()
    try {
      if (!publicUpdatesAllowed()) return await protectedCheck(current)
      const win = getWin()
      if (win) wireEvents(win)
      configure()
      const m = installMode()
      const result = await autoUpdater.checkForUpdates()
      const latest = result?.updateInfo?.version
      // electron-updater meldet nur die neueste Release-Version. Update nur, wenn
      // sie ECHT neuer ist (SemVer) — nicht bei bloßer Abweichung (kein Downgrade,
      // korrekt bei 8.10 > 8.9). Siehe util/versionCompare.
      const available = !!latest && isNewerVersion(latest, current)
      return {
        ok: true,
        current,
        latest: latest ?? current,
        available,
        manual: m.auto ? undefined : m.reason,
        ...details(result?.updateInfo as UpdateInfoLike | undefined),
      }
    } catch (err) {
      // Dev/unpackaged (keine app-update.yml), offline, kein Release → sauber melden.
      return { ok: false, current, message: (err as Error)?.message ?? String(err) }
    }
  })

  ipcMain.handle('updater:download', async () => {
    // Im manuellen Weg gibt es nichts zu laden: die App könnte es nicht einspielen.
    if (!publicUpdatesAllowed() || !installMode().auto) return false
    try {
      await autoUpdater.downloadUpdate()
      return true
    } catch (err) {
      // electron-updater meldet Ladefehler auch als `error`-Ereignis; das zeigt die Oberfläche.
      console.error('[updater] download failed:', (err as Error)?.message ?? err)
      return false
    }
  })

  ipcMain.handle('updater:open-download', async (_e, version?: unknown) => {
    if (isProtected() && currentUpdateProof()) {
      await shell.openExternal('https://lizenz.zumpelars.de/konto?sprache=' + (app.getLocale().startsWith('de') ? 'de' : 'en'))
      return true
    }
    if (!publicUpdatesAllowed()) return false
    await shell.openExternal(releasePageUrl(typeof version === 'string' ? version : undefined))
    return true
  })

  ipcMain.handle('updater:quit-and-install', () => {
    if (!publicUpdatesAllowed()) return false
    // Nach dem Renderer-Return ausführen, damit das IPC sauber zurückkehrt.
    errorSinceQuit = false
    setImmediate(() => {
      if (!publicUpdatesAllowed()) return
      try {
        autoUpdater.quitAndInstall()
      } catch (err) {
        send('error', undefined, { message: (err as Error)?.message ?? String(err) })
        return
      }
      // Läuft die App danach noch, hat der Installer still aufgegeben (#1378:
      // auf dem Mac wartete quitAndInstall ewig auf Squirrel). Dann sagen,
      // statt den Nutzer vor einem Knopf ohne Wirkung stehen zu lassen.
      setTimeout(() => {
        if (errorSinceQuit) return
        send('error', undefined, {
          message: 'The app is still running, so the update was not installed.',
          stuck: true,
        })
      }, QUIT_WATCHDOG_MS).unref()
    })
    return true
  })
}
