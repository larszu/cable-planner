import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { distributionConfig, isExactPrivateSigningCI, assertPublicPackaging, PRIVATE_CI_REF } from '../scripts/distribution-channel.mjs'
const pin = 'a'.repeat(40)
const exact = { LZ_DISTRIBUTION_CHANNEL:'protected', LZ_RELEASE_DATUM:'2026-12-24', CI:'true',GITHUB_ACTIONS:'true', GITHUB_EVENT_NAME:'push',GITHUB_REF_TYPE:'branch',GITHUB_REPOSITORY:'larszu/cable-planner',GITHUB_REPOSITORY_ID:'1217867297',GITHUB_ACTOR_ID:'209382770',RUNNER_ENVIRONMENT:'github-hosted',GITHUB_REF:PRIVATE_CI_REF,GITHUB_WORKFLOW_REF:`larszu/cable-planner/.github/workflows/private-cable-signing.yml@${PRIVATE_CI_REF}`,GITHUB_SHA:pin,GITHUB_WORKFLOW_SHA:pin,GITHUB_JOB:'sign-private-cable',LZ_PRIVATE_SIGNING_LANE:'one-time-cable-20261224',LZ_PRIVATE_SOURCE_SHA:pin, LZ_PRIVATE_SOURCE_TREE:'b'.repeat(40) }
describe('exact one-off paid signing lane',()=>{
  it('only exact protected build lane is admitted; ordinary packager still cannot run',()=>{
    expect(isExactPrivateSigningCI(exact)).toBe(true)
    expect(distributionConfig(exact)).toEqual({channel:'protected',preview:false,releaseDate:'2026-12-24'})
    expect(()=>assertPublicPackaging('/unused',exact)).toThrow(/packaging is blocked/)
  })
  it.each(Object.keys(exact).filter(k=>k!=='LZ_RELEASE_DATUM'&&k!=='LZ_DISTRIBUTION_CHANNEL'))('rejects altered %s',(key)=>{
    const env={...exact,[key]:'bad'}
    expect(isExactPrivateSigningCI(env)).toBe(false)
    // CI=false alone would otherwise still see GITHUB_ACTIONS; exact guard remains.
    expect(()=>distributionConfig(env)).toThrow(/public CI is blocked/)
  })
})

// The only exact CI exception must remain write-only and branch-specific.
it('one-off workflow never publishes ordinary Actions artifacts or releases',()=>{
  const y=readFileSync(join(__dirname,'..','.github','workflows','private-cable-signing.yml'),'utf8')
  expect(y).toContain('branches: [dot/private-paid-cable-signing-20261224]')
  expect(y).toContain('contents: read')
  expect(y).toContain('persist-credentials: false')
  expect(y).toContain('--publish never')
  expect(y).not.toMatch(/uses:\s*(actions\/(upload-artifact|upload-pages-artifact)|softprops\/action-gh-release)/)
  expect(y).not.toMatch(/^\s*(workflow_dispatch|pull_request|tags):/m)
})
