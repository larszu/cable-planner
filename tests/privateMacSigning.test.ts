import { mkdtempSync, mkdirSync, chmodSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { PRIVATE_ARGS, privateMacPreflight } from '../scripts/private-mac-signing.mjs'

// No secrets, no package/sign commands. Exercise preflight with a synthetic
// source repository and only fake credential-presence strings.
const fake = { LZ_DISTRIBUTION_CHANNEL:'protected', LZ_RELEASE_DATUM:'2026-12-24', CSC_LINK:'fixture', CSC_KEY_PASSWORD:'fixture', APPLE_API_KEY:'fixture', APPLE_API_KEY_ID:'fixture', APPLE_API_ISSUER:'fixture' }
describe('private macOS signer preflight', () => {
  it('rejects public/CI, absent credentials and publish-enabled CLI', () => {
    expect(() => privateMacPreflight('/unused',{},PRIVATE_ARGS,'darwin')).toThrow(/local, protected/)
    expect(() => privateMacPreflight('/unused',{ ...fake, CI:'true' },PRIVATE_ARGS,'darwin')).toThrow(/local-only/)
    expect(() => privateMacPreflight('/unused', { ...fake, CSC_LINK:'' }, PRIVATE_ARGS,'darwin')).toThrow(/credentials required/)
    expect(() => privateMacPreflight('/unused',fake,['--publish','always'],'darwin')).toThrow(/exact CLI/)
    expect(() => privateMacPreflight('/unused',fake,PRIVATE_ARGS,'darwin')).toThrow(/source commit/)
  })
  it.skipIf(process.platform !== 'darwin')('requires exact clean source and empty owned private output', () => {
    const root=realpathSync(mkdtempSync(join(tmpdir(),'lz-sign-stage-')))
    try {
      const repo=join(root,'src'), out=join(root,'private')
      mkdirSync(repo); mkdirSync(out, {mode:0o700})
      const git=(...args:string[])=>execFileSync('/usr/bin/git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
      git('init','-q');writeFileSync(join(repo,'fixture'),'hello');git('add','fixture');git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','-c','core.hooksPath=/dev/null','commit','-qm','fixture')
      const env={...fake,LZ_PRIVATE_SOURCE_SHA:git('rev-parse','HEAD'),LZ_PRIVATE_OUTPUT:out}
      expect(privateMacPreflight(repo,env,PRIVATE_ARGS,'darwin')).toMatchObject({head:env.LZ_PRIVATE_SOURCE_SHA,output:out})
      expect(()=>privateMacPreflight(repo,{...env,LZ_PRIVATE_SOURCE_SHA:'0'.repeat(40)},PRIVATE_ARGS,'darwin')).toThrow(/source commit differs/)
      chmodSync(out,0o755);expect(()=>privateMacPreflight(repo,env,PRIVATE_ARGS,'darwin')).toThrow(/mode 0700/);chmodSync(out,0o700)
      writeFileSync(join(out,'unrelated'),'do not overwrite');expect(()=>privateMacPreflight(repo,env,PRIVATE_ARGS,'darwin')).toThrow(/empty private output/);rmSync(join(out,'unrelated'))
      writeFileSync(join(repo,'fixture'),'modified');expect(()=>privateMacPreflight(repo,env,PRIVATE_ARGS,'darwin')).toThrow(/not clean/)
    } finally { rmSync(root,{recursive:true,force:true}) }
  })
})
