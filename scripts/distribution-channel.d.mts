export const MARKER: 'distribution-channel.json'
export type DistributionConfig =
  | { channel: 'public'; preview: boolean; releaseDate: null }
  | { channel: 'protected'; preview: false; releaseDate: string }
export function distributionConfig(env?: Record<string, string | undefined>): DistributionConfig
export function assertPublicPackaging(projectDir: string, env?: Record<string, string | undefined>): void
