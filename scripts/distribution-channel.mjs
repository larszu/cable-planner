// Local protected renderer candidate. This is deliberately not yet a release
// channel: lz-lizenz #23 private builder/registry, native entitlement gates,
// signed updater and PDF policy remain rollout gates.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const MARKER = 'distribution-channel.json'

const validDate = (d) => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  const p = new Date(d + 'T00:00:00.000Z')
  return Number.isFinite(p.getTime()) && p.toISOString().slice(0, 10) === d
}

// One independently approved public-repository hosted signing job only.
// This does not bypass the ordinary packager's protected marker refusal.
// The pinned commit is an Environment-scoped value controlled by the owner,
// never a workflow input or a value inferred from the current checkout.
export const PRIVATE_CI_REF = 'refs/heads/dot/private-paid-cable-signing-20261224'
export function isExactPrivateSigningCI(env = process.env) {
  const pin = env.LZ_PRIVATE_SOURCE_SHA
  return !!pin && /^[a-f0-9]{40}$/.test(pin) && /^[a-f0-9]{40}$/.test(env.LZ_PRIVATE_SOURCE_TREE ?? '') &&
    env.CI === 'true' && env.GITHUB_ACTIONS === 'true' &&
    env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF_TYPE === 'branch' &&
    env.GITHUB_REPOSITORY === 'larszu/cable-planner' && env.GITHUB_REPOSITORY_ID === '1217867297' &&
    env.GITHUB_ACTOR_ID === '209382770' && env.RUNNER_ENVIRONMENT === 'github-hosted' &&
    env.GITHUB_REF === PRIVATE_CI_REF &&
    env.GITHUB_WORKFLOW_REF === `larszu/cable-planner/.github/workflows/private-cable-signing.yml@${PRIVATE_CI_REF}` &&
    env.GITHUB_SHA === pin && env.GITHUB_WORKFLOW_SHA === pin &&
    env.GITHUB_JOB === 'sign-private-cable' && env.LZ_PRIVATE_SIGNING_LANE === 'one-time-cable-20261224'
}

export function distributionConfig(env = process.env) {
  const channel = env.LZ_DISTRIBUTION_CHANNEL || 'public'
  if (channel !== 'public' && channel !== 'protected') throw new Error('Invalid LZ_DISTRIBUTION_CHANNEL.')
  const preview = env.LZ_LIZENZPFLICHT === '1'
  if (preview && (env.CI || env.GITHUB_ACTIONS)) throw new Error('Licence preview is local-only; public CI is blocked.')
  if (channel === 'protected') {
    // An ordinary CI workflow may deploy its renderer or attach public assets.
    // The later approved private builder must replace this hold explicitly.
    if ((env.CI || env.GITHUB_ACTIONS) && !isExactPrivateSigningCI(env)) throw new Error('Protected candidate is local-only; public CI is blocked.')
    if (env.LZ_LIZENZPFLICHT) throw new Error('Protected mode cannot use a preview licence override.')
    if (!validDate(env.LZ_RELEASE_DATUM)) throw new Error('Protected candidate requires an explicit valid immutable release date.')
    return { channel, preview: false, releaseDate: env.LZ_RELEASE_DATUM }
  }
  return { channel: 'public', preview, releaseDate: null }
}

// Call in beforePack after renderer compilation, not at config import:
// stale protected/preview output must not become an ordinary public installer
// even when the operator forgot to carry the environment variable over.
export function assertPublicPackaging(projectDir, env = process.env) {
  const requested = distributionConfig(env)
  if (requested.channel !== 'public' || requested.preview) throw new Error('Protected/preview packaging is blocked pending private release gates.')
  let marker
  try { marker = JSON.parse(readFileSync(join(projectDir, 'dist', 'renderer', MARKER), 'utf8')) }
  catch { throw new Error('Renderer distribution marker missing or invalid; rebuild the public renderer.') }
  if (marker?.channel !== 'public' || marker.preview !== false) {
    throw new Error('Refusing to package protected/preview renderer as a public installer.')
  }
}
