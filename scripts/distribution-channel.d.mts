export const MARKER: 'distribution-channel.json'
export type DistributionConfig =
  | { channel: 'public'; preview: boolean; releaseDate: null }
  | { channel: 'protected'; preview: false; releaseDate: string }
export function distributionConfig(env?: Record<string, string | undefined>): DistributionConfig
export function assertPublicPackaging(projectDir: string, env?: Record<string, string | undefined>): void

export const PRIVATE_CI_REF: 'refs/heads/dot/private-paid-cable-signing-20261224'
export function isExactPrivateSigningCI(env?: Record<string, string | undefined>): boolean
