// Separate guarded local entry point: never used by existing public workflows.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import publicConfig from './electron-builder.js'
import { privateMacPreflight, assertPrivateMacPackaging, verifySignedMacApp } from './scripts/private-mac-signing.mjs'
const root = dirname(fileURLToPath(import.meta.url))
const expected = privateMacPreflight(root)
if (!publicConfig.mac.hardenedRuntime || !publicConfig.mac.notarize || publicConfig.mac.identity === '-') throw Error('Private signing requires Developer ID and Apple notarization; no fallback')
export default {
  ...publicConfig,
  publish: null,
  forceCodeSigning: true,
  dmg: { ...publicConfig.dmg, sign: true },
  directories: { ...publicConfig.directories, output: expected.output },
  beforePack: (context) => assertPrivateMacPackaging(context.packager.projectDir,expected,context),
  afterSign: (context) => verifySignedMacApp(join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)),
}
