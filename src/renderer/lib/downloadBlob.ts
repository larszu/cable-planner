/**
 * Single download helper used by every export path in the renderer.
 *
 * Before this module existed each caller hand-rolled the same pattern
 * (`document.createElement('a')` + `URL.createObjectURL` + `click()` +
 * deferred `revokeObjectURL`). That copy-pasted boilerplate showed up
 * in 14+ places — Settings, GreenGo, ATEM, Cable BOM, Videohub, image
 * export, intercom matrix, project save fallback, …
 *
 * Putting it here lets future tweaks (Safari workarounds, telemetry,
 * progress callbacks) happen in one spot.
 *
 * ── Why there is a second way (iPhone/iPad app, docs/ios.md) ─────────
 *
 * In the Capacitor shell the page is served from `capacitor://localhost`
 * and there is no download folder: `<a download>` does nothing, silently
 * and without an error. Every export — plan PDF, cable list, rack STL,
 * labels, rundown, inventory, the viewer file — would be dead on the
 * phone while looking like it worked.
 *
 * So in the native shell the file is written to the app's `Documents/`
 * folder and the iOS share sheet opens on top of it: from there it goes
 * to Files, Mail, AirDrop or any app that takes the type. `Documents/`
 * is visible in the Files app (`UIFileSharingEnabled`), so an export
 * survives a swiped-away sheet. The two Capacitor modules are imported
 * on demand, so nothing of them reaches the browser bundle.
 */

type DownloadContent = ArrayBuffer | Uint8Array | Blob | string

const inferType = (content: DownloadContent, override?: string): string => {
  if (override) return override
  if (typeof content === 'string') return 'application/octet-stream'
  if (content instanceof Blob) return content.type || 'application/octet-stream'
  return 'application/octet-stream'
}

const toBlob = (content: DownloadContent, mimeType: string): Blob => {
  if (content instanceof Blob) return content
  if (typeof content === 'string') return new Blob([content], { type: mimeType })
  // Cast — TS 6 disallows ArrayBufferLike-backed Uint8Array as BlobPart
  // even though it's structurally fine for the runtime Blob constructor.
  return new Blob([content as unknown as BlobPart], { type: mimeType })
}

/**
 * Trigger a browser download. Returns void; the caller doesn't need
 * to handle the temporary anchor lifecycle. Filename is sanitised
 * (forward/back-slashes replaced) so a project name with a path
 * separator can't leak into the OS save-as dialog.
 */
export const downloadBlob = (
  filename: string,
  content: DownloadContent,
  mimeType?: string,
): void => {
  const cleanName = sauberName(filename)
  const blob = toBlob(content, inferType(content, mimeType))
  if (istNativeHuelle()) {
    // Fire and forget, like the browser path: the caller gets no promise.
    // Failures land in the console, not in a dialog the caller never asked for.
    void aufsTelefon(blob, cleanName).catch((e: unknown) => console.error('[ios] export failed', e))
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = cleanName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  // Defer revoke so Safari has time to start the download. 1 s is the
  // conventional grace period used by file-saver and friends.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** A data: URL as a file — same two ways. */
export const downloadDataUrl = async (filename: string, dataUrl: string): Promise<void> => {
  downloadBlob(filename, await (await fetch(dataUrl)).blob())
}

/** True when the app runs inside the native shell (iPhone/iPad). */
export const istNativeHuelle = (): boolean => {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return cap?.isNativePlatform?.() === true
}

/** Leading dots out too: a name like "../x" must not lead out of Documents/. */
const sauberName = (filename: string): string =>
  filename.replace(/[/\\?%*:|"<>]/g, '-').replace(/^\.+/, '').trim() || 'download'

/**
 * Blob → base64, the way `Filesystem.writeFile` wants it. Over
 * `arrayBuffer()` rather than `FileReader.readAsDataURL`, which would build
 * a whole `data:` URL only to have its head cut off again. In chunks,
 * because `String.fromCharCode(...everything)` blows the stack on a large
 * PDF or an STL.
 */
const alsBase64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let raw = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) raw += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(raw)
}

const aufsTelefon = async (blob: Blob, name: string): Promise<void> => {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ])
  await Filesystem.writeFile({ path: name, data: await alsBase64(blob), directory: Directory.Documents })
  const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Documents })
  // A swiped-away sheet throws; the file is in Documents/ either way.
  await Share.share({ title: name, files: [uri] }).catch(() => {})
}
