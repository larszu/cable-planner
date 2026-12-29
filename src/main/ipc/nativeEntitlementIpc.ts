import { app, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { nativeEntitlement } from '../util/nativeEntitlementState.js'

// No environment-based override can unlock an installed package. The private
// packaging gate is deliberately still held until its signed manifest exists.
let entitlement = nativeEntitlement(null)
let updateProof: string | undefined
export function currentUpdateProof() { return hasNativePro() ? updateProof : undefined }
const revoked = new Set<() => void>()
export function requireNativePro() { entitlement.require() }
export function hasNativePro() {
  try { requireNativePro(); return true } catch { return false }
}
export function onNativeProRevoked(callback: () => void) { revoked.add(callback) }
export function registerNativeEntitlementIpc() {
  let marker: unknown
  try { marker = JSON.parse(readFileSync(fileURLToPath(new URL('../../renderer/distribution-channel.json', import.meta.url)), 'utf8')) } catch { /* fail closed */ }
  entitlement = nativeEntitlement(marker, !app.isPackaged && !!process.env.VITE_DEV_SERVER_URL)
  ipcMain.handle('licence:native-sync', (_event, text: unknown) => {
    const before = hasNativePro()
    const allowed = entitlement.update(text)
    updateProof = allowed && typeof text === "string" ? text : undefined
    if (before && !allowed) for (const callback of revoked) callback()
    return allowed
  })
}
/** Explicit Pro-only IPC registration; keep original result and rejection semantics. */
export function handleNativePro<T extends unknown[], R>(channel: string, handler: (event: IpcMainInvokeEvent, ...args: T) => R) {
  ipcMain.handle(channel, (event, ...args: T) => {
    requireNativePro()
    return handler(event, ...args)
  })
}
