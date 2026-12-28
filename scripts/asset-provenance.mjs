import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PRODUCT = 'LZ Cable Planner'
const REPOSITORY = 'https://github.com/larszu/cable-planner'
const COPYRIGHT = 'Copyright © Lars Zumpe; third-party rights remain unaffected.'
const MATERIALS = Object.freeze([
  ['LICENSE', 'licence'],
  ['THIRD_PARTY_NOTICES.md', 'third-party-notices'],
  ['docs/screenshots/hero.png', 'project-documentation-screenshot'],
  ['docs/screenshots/patch-sheets.png', 'project-documentation-screenshot'],
  ['docs/screenshots/rack-3d.png', 'project-documentation-screenshot'],
])
const RELEASE_ASSET = /^(?:LZ-Cable-Planner-[A-Za-z0-9._-]+\.(?:exe|dmg|zip|AppImage|deb)(?:\.blockmap)?|latest(?:-mac|-linux(?:-arm64)?)?\.yml)$/
const VERSION = /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.+-]+)?$/
const SHA256 = /^[0-9a-f]{64}$/
const GIT_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const slash = (path) => path.split(sep).join('/')
const lex = (a, b) => a < b ? -1 : a > b ? 1 : 0

// No file is read unless it is in the explicit public material list or matches
// the release asset naming contract. Never follow links out of the given root.
async function inspectFile(root, name) {
  const path = resolve(root, name)
  const rel = relative(root, path)
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..') throw new Error('File is outside provenance root')
  const stat = await lstat(path)
  if (!stat.isFile() || stat.isSymbolicLink() || await realpath(path) !== path) throw new Error(`Not a regular provenance file: ${slash(rel)}`)
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  return { path: slash(rel), size: stat.size, sha256: hash.digest('hex') }
}

function sourceRevision(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  try {
    const commit = git('rev-parse', '--verify', 'HEAD')
    const tree = git('rev-parse', '--verify', 'HEAD^{tree}')
    if (!GIT_SHA.test(commit) || !GIT_SHA.test(tree)) throw new Error('Invalid Git identifiers')
    return { commit, tree, trackedCheckout: git('status', '--porcelain', '--untracked-files=no') ? 'modified' : 'clean' }
  } catch {
    return { commit: null, tree: null, trackedCheckout: 'unavailable' }
  }
}

export async function productManifest(directory = ROOT) {
  const root = await realpath(directory)
  const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (typeof version !== 'string' || !VERSION.test(version)) throw new Error('Invalid product version')
  const entries = []
  for (const [path, category] of MATERIALS) entries.push({ ...await inspectFile(root, path), category })
  return {
    schema: 'lz.product-provenance/1', product: PRODUCT, repository: REPOSITORY,
    version, copyright: COPYRIGHT, source: sourceRevision(root),
    // Material fingerprints establish bytes, not exclusive rights to depicted
    // equipment, fonts or other third-party content. See the notice files.
    materials: entries.sort((a, b) => lex(a.path, b.path)),
  }
}

export async function releaseManifest(directory, product) {
  if (product?.schema !== 'lz.product-provenance/1' || product.product !== PRODUCT || typeof product.version !== 'string' || !VERSION.test(product.version)) throw new Error('Invalid product provenance manifest')
  const root = await realpath(directory)
  const assets = []
  async function scan(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      // The CI artifact root may include directories from each platform.
      // Symlinks are never followed; even a matching asset link fails closed.
      const path = join(dir, entry.name)
      if (entry.isDirectory()) await scan(path)
      else if (RELEASE_ASSET.test(entry.name)) {
        if (entry.name.startsWith('LZ-Cable-Planner-') && !entry.name.startsWith(`LZ-Cable-Planner-${product.version}-`)) throw new Error('Release asset version does not match product provenance')
        assets.push(await inspectFile(root, relative(root, path)))
      }
    }
  }
  await scan(root)
  if (!assets.length) throw new Error('No recognised Cable Planner release assets')
  assets.sort((a, b) => lex(a.path, b.path))
  if (new Set(assets.map((asset) => basename(asset.path))).size !== assets.length) throw new Error('Duplicate release asset names')
  return { schema: 'lz.release-provenance/1', product, assets }
}

export async function verifyReleaseManifest(directory, manifest) {
  if (manifest?.schema !== 'lz.release-provenance/1' || manifest.product?.product !== PRODUCT || !Array.isArray(manifest.assets) || !manifest.assets.length) throw new Error('Invalid release provenance manifest')
  const root = await realpath(directory)
  const actual = await releaseManifest(root, manifest.product)
  const seen = new Set()
  for (const recorded of manifest.assets) {
    if (typeof recorded.path !== 'string' || recorded.path.includes('\\') || !RELEASE_ASSET.test(basename(recorded.path)) || !SHA256.test(recorded.sha256) || !Number.isSafeInteger(recorded.size) || recorded.size < 0 || seen.has(recorded.path)) throw new Error('Invalid or duplicate provenance entry')
    seen.add(recorded.path)
  }
  // The verifier never opens paths supplied by a manifest. It only compares
  // the actual allowlisted assets in the caller-selected release directory.
  const recorded = [...manifest.assets].sort((a, b) => lex(a.path, b.path))
  return actual.assets.length === recorded.length && actual.assets.every((item, i) => item.path === recorded[i].path && item.size === recorded[i].size && item.sha256 === recorded[i].sha256)
}

async function writeManifest(path, manifest) {
  await mkdir(dirname(path), { recursive: true })
  // Exclusive create: never replace an existing original, installation file,
  // prior manifest, or symbolic link. A renderer build empties its output.
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' })
}

async function main(args) {
  if (args[0] === 'embed' && args.length === 1) {
    await writeManifest(join(ROOT, 'dist/renderer/lz-provenance.json'), await productManifest())
  } else if (args[0] === 'release' && args.length === 3) {
    if (!/^[A-Za-z0-9._-]+-provenance\.json$/.test(basename(args[2]))) throw new Error('Use a dedicated *-provenance.json output file')
    const product = JSON.parse(await readFile(join(ROOT, 'dist/renderer/lz-provenance.json'), 'utf8'))
    await writeManifest(resolve(args[2]), await releaseManifest(args[1], product))
  } else if (args[0] === 'verify' && args.length === 3) {
    const okay = await verifyReleaseManifest(args[1], JSON.parse(await readFile(args[2], 'utf8')))
    if (!okay) throw new Error('Release assets do not match provenance manifest')
    console.log('Release asset hashes match the provenance manifest.')
  } else {
    throw new Error('Usage: asset-provenance.mjs embed | release <asset-dir> <manifest.json> | verify <asset-dir> <manifest.json>')
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
