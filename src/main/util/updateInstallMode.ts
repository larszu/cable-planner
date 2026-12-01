/**
 * #1378 — Ob die App ein Update selbst einspielen kann, oder ob nur der Weg
 * über die Release-Seite ehrlich ist.
 *
 * macOS: Squirrel.Mac übernimmt ein Update nur, wenn es die Code-Anforderung
 * der LAUFENDEN App erfüllt. Bei einer ad-hoc signierten App (electron-builder
 * `identity: '-'`) ist das ihr eigener cdhash — den erfüllt kein neuer Build,
 * die Installation scheitert also immer. Erst eine Developer-ID-Signatur
 * (TeamIdentifier gesetzt) macht Auto-Install möglich. Gemessen wird zur
 * Laufzeit, damit eine spätere echte Signatur ohne Codeänderung greift.
 *
 * Windows portable: electron-updater lädt den NSIS-Installer und installiert
 * damit eine ANDERE Kopie; die portable Datei, die der Nutzer startet, bliebe alt.
 */
export type UpdateInstallMode = { auto: true } | { auto: false; reason: 'mac-unsigned' | 'portable' }

export const RELEASES_URL = 'https://github.com/larszu/cable-planner/releases'

/** `codesign -dv --verbose=2 <App.app>` schreibt nach stderr. */
export function macSignatureAllowsAutoUpdate(codesignOutput: string): boolean {
  if (/^Signature=adhoc\s*$/m.test(codesignOutput)) return false
  const team = /^TeamIdentifier=(.+)$/m.exec(codesignOutput)?.[1]?.trim()
  return !!team && team !== 'not set'
}

export function decideInstallMode(env: {
  platform: NodeJS.Platform
  portable: boolean
  /** nur macOS; null = codesign nicht lesbar */
  codesignOutput: string | null
}): UpdateInstallMode {
  if (env.platform === 'darwin') {
    return env.codesignOutput !== null && macSignatureAllowsAutoUpdate(env.codesignOutput)
      ? { auto: true }
      : { auto: false, reason: 'mac-unsigned' }
  }
  if (env.platform === 'win32' && env.portable) return { auto: false, reason: 'portable' }
  return { auto: true }
}

export function releasePageUrl(version?: string): string {
  const v = version?.trim().replace(/^v/, '')
  return v ? `${RELEASES_URL}/tag/v${v}` : `${RELEASES_URL}/latest`
}
