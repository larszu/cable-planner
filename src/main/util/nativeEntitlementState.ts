import { verifyProductionEntitlement } from './nativeEntitlement.js'

/** Fail closed for missing/conflicting release metadata. Packaging remains held. */
export function nativeEntitlement(marker: unknown, development = false) {
  const m = marker && typeof marker === 'object' ? marker as Record<string, unknown> : null
  const publicMode = development || (m?.channel === 'public' && m.preview === false && m.releaseDate === null)
  const protectedDate = m?.channel === 'protected' && m.preview === false && typeof m.releaseDate === 'string' ? m.releaseDate : ''
  let pro = false
  return {
    update(text: unknown) {
      pro = Boolean(protectedDate && verifyProductionEntitlement(text, protectedDate))
      return publicMode || pro
    },
    require() {
      if (!publicMode && !pro) throw Error('A valid Cable Planner Pro licence is required.')
    },
  }
}
