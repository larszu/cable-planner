// @vitest-environment node
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { productManifest, releaseManifest, verifyReleaseManifest } from '../scripts/asset-provenance.mjs'

let root: string
const exe = 'LZ-Cable-Planner-1.2.3-x64.exe'
const dmg = 'LZ-Cable-Planner-1.2.3-universal.dmg'

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lz-provenance-test-'))
  await mkdir(join(root, 'docs/screenshots'), { recursive: true })
  for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'docs/screenshots/hero.png', 'docs/screenshots/patch-sheets.png', 'docs/screenshots/rack-3d.png']) await writeFile(join(root, file), file)
  await writeFile(join(root, 'package.json'), JSON.stringify({ version: '1.2.3' }))
  await writeFile(join(root, exe), 'synthetic installer')
  await writeFile(join(root, dmg), 'synthetic disk image')
  await writeFile(join(root, 'latest.yml'), 'synthetic updater')
  await writeFile(join(root, 'private-token.txt'), 'not part of public material')
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

describe('passive ownership and release provenance', () => {
  it('is deterministic and identifies only explicitly allowlisted public material', async () => {
    const first = await productManifest(root)
    expect(await productManifest(root)).toEqual(first)
    expect(first).toMatchObject({ schema: 'lz.product-provenance/1', product: 'LZ Cable Planner', version: '1.2.3', source: { commit: null, tree: null, trackedCheckout: 'unavailable' } })
    expect(first.materials.map((entry: { path: string }) => entry.path)).toEqual(['LICENSE', 'THIRD_PARTY_NOTICES.md', 'docs/screenshots/hero.png', 'docs/screenshots/patch-sheets.png', 'docs/screenshots/rack-3d.png'])
    expect(first.materials[0].sha256).toBe(createHash('sha256').update('LICENSE').digest('hex'))
    expect(JSON.stringify(first)).not.toContain(root)
    expect(JSON.stringify(first)).not.toContain('private-token')
    expect(JSON.stringify(first)).not.toContain('not part of public material')
  })

  it('detects changed material bytes without modifying the original or claiming a signature', async () => {
    const original = await productManifest(root)
    await writeFile(join(root, 'docs/screenshots/hero.png'), 'changed example')
    const changed = await productManifest(root)
    expect(changed.materials[2].sha256).not.toBe(original.materials[2].sha256)
    expect(await readFile(join(root, 'docs/screenshots/hero.png'), 'utf8')).toBe('changed example')
    expect(changed).not.toHaveProperty('signature')
  })

  it('hashes each accepted release file and detects byte changes or missing/extra assets', async () => {
    const product = await productManifest(root)
    const manifest = await releaseManifest(root, product)
    expect(await releaseManifest(root, product)).toEqual(manifest)
    expect(manifest.assets.map((a) => a.path)).toEqual([dmg, exe, 'latest.yml'].sort())
    expect(await verifyReleaseManifest(root, manifest)).toBe(true)
    await writeFile(join(root, exe), 'Synthetic installer')
    expect(await verifyReleaseManifest(root, manifest)).toBe(false)
    await writeFile(join(root, exe), 'synthetic installer')
    await rm(join(root, dmg))
    expect(await verifyReleaseManifest(root, manifest)).toBe(false)
    await writeFile(join(root, dmg), 'synthetic disk image')
    await writeFile(join(root, 'LZ-Cable-Planner-1.2.3-x64.deb'), 'unexpected artifact')
    expect(await verifyReleaseManifest(root, manifest)).toBe(false)
    expect(JSON.stringify(manifest)).not.toContain('private-token')
  })

  it('does not mix an installer from another product version into the manifest', async () => {
    const product = await productManifest(root)
    await writeFile(join(root, 'LZ-Cable-Planner-0.9.9-x64.exe'), 'wrong version')
    await expect(releaseManifest(root, product)).rejects.toThrow('version does not match')
  })

  it('rejects duplicate flattened release names and forged entries', async () => {
    const product = await productManifest(root)
    const manifest = await releaseManifest(root, product)
    await expect(verifyReleaseManifest(root, { ...manifest, assets: [{ ...manifest.assets[0], path: '../private-token.txt' }] })).rejects.toThrow('Invalid or duplicate')
    await mkdir(join(root, 'windows'))
    await writeFile(join(root, 'windows', exe), 'duplicate basename')
    await expect(releaseManifest(root, product)).rejects.toThrow('Duplicate')
  })

  it('refuses links to non-release or non-material data', async () => {
    const product = await productManifest(root)
    await rm(join(root, exe))
    await symlink(join(root, 'private-token.txt'), join(root, exe))
    await expect(releaseManifest(root, product)).rejects.toThrow('Not a regular provenance file')
    await rm(join(root, 'docs/screenshots/hero.png'))
    await symlink(join(root, 'private-token.txt'), join(root, 'docs/screenshots/hero.png'))
    await expect(productManifest(root)).rejects.toThrow('Not a regular provenance file')
  })
})
