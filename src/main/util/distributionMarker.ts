import { readFileSync } from 'node:fs'

/** Read the packaged renderer marker, never a user/environment supplied channel. */
export function readDistributionMarker(): unknown {
  try { return JSON.parse(readFileSync(new URL('../../renderer/distribution-channel.json', import.meta.url), 'utf8')) }
  catch { return undefined }
}
