import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, realpathSync, readdirSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { distributionConfig, MARKER, isExactPrivateSigningCI } from './distribution-channel.mjs'
import { assertBuiltLicenceKeys } from './lizenz-schluessel.mjs'

const REQUIRED_CREDENTIALS = ['CSC_LINK','CSC_KEY_PASSWORD','APPLE_API_KEY','APPLE_API_KEY_ID','APPLE_API_ISSUER']
export const PRIVATE_ARGS = Object.freeze(['--config','electron-builder.private-mac.js','--mac','--universal','--publish','never'])
const fail = (why) => { throw Error(`Private signing blocked: ${why}`) }
export function privateMacPreflight(projectDir, env = process.env, args = process.argv.slice(2), platform = process.platform) {
  const mode = distributionConfig(env)
  if (mode.channel !== 'protected' || mode.preview || platform !== 'darwin' || ((env.CI || env.GITHUB_ACTIONS) && !isExactPrivateSigningCI(env))) fail('local, protected macOS only')
  if (JSON.stringify(args) !== JSON.stringify(PRIVATE_ARGS)) fail('exact CLI arguments and --publish never required')
  if (!REQUIRED_CREDENTIALS.every(k => typeof env[k] === 'string' && env[k].trim())) fail('existing Developer ID Application and notarization credentials required')
  const head = env.LZ_PRIVATE_SOURCE_SHA
  if (!/^[0-9a-f]{40}$/.test(head ?? '')) fail('exact reviewed source commit required')
  // Refuse to use local user configuration or global hooks for a signing candidate.
  const git = (...a) => execFileSync('/usr/bin/git', ['-C', projectDir, ...a], {encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
  if (git('rev-parse','HEAD') !== head || git('status','--porcelain','--untracked-files=all')) fail('source commit differs or working tree is not clean')
  if (isExactPrivateSigningCI(env) && git('rev-parse','HEAD^{tree}') !== env.LZ_PRIVATE_SOURCE_TREE) fail('source tree differs from the independent Environment pin')
  const output = env.LZ_PRIVATE_OUTPUT
  if (!output || !isAbsolute(output) || resolve(output) !== output) fail('absolute private output directory required')
  const root = realpathSync(projectDir)
  const out = realpathSync(output)
  if (out !== output || !relative(root,out).startsWith('..' + '/') || !relative(out,root).startsWith('..' + '/')) fail('output must be a separate real directory outside source')
  const st = lstatSync(output)
  if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o777) !== 0o700) fail('output must be owned and mode 0700')
  // The initial config must not package into any prior output, or overwrite a
  // historical paid release. Subsequent beforePack calls in same builder may
  // find its own architecture output, so check emptiness only here.
  if (readdirSync(output).length) fail('empty private output required')
  return { mode, head, output }
}

export function assertPrivateMacPackaging(projectDir, expected, context) {
  if (context.electronPlatformName !== 'darwin' || realpathSync(context.outDir) !== expected.output) fail('macOS and exact private output only')
  const marker = JSON.parse(readFileSync(join(projectDir,'dist','renderer',MARKER),'utf8'))
  if (marker.channel !== 'protected' || marker.preview !== false || marker.releaseDate !== expected.mode.releaseDate) fail('renderer marker mismatch')
  assertBuiltLicenceKeys(projectDir)
}

export function verifySignedMacApp(appPath) {
  const run = (binary, args) => execFileSync(binary, args, {encoding:'utf8',stdio:['ignore','pipe','pipe']})
  run('/usr/bin/codesign',['--verify','--deep','--strict',appPath])
  // Enforce Lars's Developer ID Application team using Apple's own
  // requirement evaluator; an ad-hoc, Development, or Distribution
  // signature does not satisfy this requirement.
  run('/usr/bin/codesign',['--verify','--strict','-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = "2BNUJ32453"',appPath])
  run('/usr/bin/xcrun',['stapler','validate',appPath])
  run('/usr/sbin/spctl',['--assess','--type','execute',appPath])
}
