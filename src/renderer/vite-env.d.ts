/// <reference types="vite/client" />

/** Build-time constants injected by `vite.config.ts` via `define`. They
 *  come from package.json so the renderer can show them in the About
 *  dialog and StatusBar without an IPC round-trip. */
declare const __APP_VERSION__: string
declare const __APP_DESCRIPTION__: string
declare const __APP_AUTHOR__: string
declare const __APP_BUILD_DATE__: string
/** Free/Pro (lib/lizenz.ts): Erscheinungsdatum dieser Version (JJJJ-MM-TT). */
declare const __LZ_RELEASE_DATUM__: string | undefined
/** Free/Pro: '1' schaltet die Lizenzpflicht zum Ausprobieren vorab ein (LZ_LIZENZPFLICHT=1). */
declare const __LZ_LIZENZPFLICHT__: string | undefined

/** Locked at renderer build time; protected is a local candidate, not a published release. */
declare const __LZ_DISTRIBUTION_CHANNEL__: string | undefined
