// ───────────────────────────────────────────────────────────────────────────
// Luma- und Chroma-Key fuer das simulierte Ergebnisbild (#1376).
//
// REIN: rechnet auf RGBA-Puffern, kein Canvas. `Ergebnisbild` holt die
// Pixel und legt das Ergebnis zurueck. Ziel ist ein Key-Test mit echten
// Bildern („stanzt das Gruen sauber?“, „wo bleibt der Schatten stehen?“),
// keine Nachbildung der Hersteller-Keyer: Clip/Gain und Farbton/Bereich sind
// die Regler, die jeder Mischer in dieser Form hat; die Kurven dahinter sind
// eigene und nicht die eines bestimmten Geraets.
// ───────────────────────────────────────────────────────────────────────────
import type { InnerMatrix } from './internalMatrix'
import type { KeyerState, SwitchingState } from './types'

/**
 * Wie ein Keyer stanzt. `matte` ist die Quelle, deren Helligkeit (luma)
 * bzw. Alphakanal (alpha) die Deckkraft vorgibt; fehlt sie, stanzt der Fill
 * sich selbst. Chroma nimmt immer den Fill.
 */
export type KeySpec =
  | { type: 'luma'; matte?: string; clip: number; gain: number }
  | { type: 'alpha'; matte: string }
  | { type: 'chroma'; hue: number; range: number }

export const KEY_DEFAULTS = { clip: 0.1, gain: 0.5, hue: 120, range: 60 } as const

const LEAF_KINDS = new Set(['input', 'black', 'bars', 'color', 'mediaPlayer'])

/**
 * Die Stanzvorschrift eines Keyers aus Zustand und Kreuzpunkten. Pattern
 * und DVE stanzen nicht ueber Pixel (`undefined`): die Form steht schon in
 * den Zeichenschritten. Ein DSK stanzt wie ein Luma-Keyer.
 */
export function keySpecFor(
  matrix: InnerMatrix,
  routes: ReadonlyMap<string, string>,
  state: SwitchingState,
  keyerId: string,
): KeySpec | undefined {
  const ks: KeyerState = state.keyers?.[keyerId] ?? {}
  const type = ks.type ?? 'luma'
  if (type === 'pattern' || type === 'dve') return undefined
  if (type === 'chroma') return { type, hue: ks.hue ?? KEY_DEFAULTS.hue, range: ks.range ?? KEY_DEFAULTS.range }
  const keySrc = routes.get(`${keyerId}/key`)
  const block = keySrc ? matrix.byId.get(keySrc) : undefined
  // Key-Signal eines Mediaplayers: dessen Alphakanal (PNG-Transparenz).
  if (block?.kind === 'derived' && block.tap === 'mediaKey' && block.parent) return { type: 'alpha', matte: block.parent }
  // Ohne Key-Quelle stanzt ein Mediaplayer mit seinem eigenen Alphakanal:
  // ein PNG mit Transparenz liegt dann so auf dem Bild, wie es gemalt ist.
  const fill = routes.get(`${keyerId}/fill`)
  if (!keySrc && fill && matrix.byId.get(fill)?.kind === 'mediaPlayer') return { type: 'alpha', matte: fill }
  const matte = block && LEAF_KINDS.has(block.kind) ? block.id : undefined
  return { type: 'luma', ...(matte ? { matte } : {}), clip: ks.clip ?? KEY_DEFAULTS.clip, gain: ks.gain ?? KEY_DEFAULTS.gain }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** Deckkraft aus Helligkeit (BT.709), 0…1. */
export const lumaAlpha = (r: number, g: number, b: number, clip: number, gain: number): number => {
  const y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return clamp01((y - clip) / Math.max(0.01, 1 - gain))
}

/** Deckkraft gegen eine Stanzfarbe, 0 = ausgestanzt. Graues bleibt stehen. */
export const chromaAlpha = (r: number, g: number, b: number, hue: number, range: number): number => {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const sat = (max - min) / 255
  if (max === min) return 1
  const d = max - min
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  if (h < 0) h += 360
  const diff = Math.abs(((h - hue + 540) % 360) - 180)
  const hueHit = clamp01(1 - (diff - range / 2) / 15)
  const satHit = clamp01((sat - 0.1) / 0.15)
  return 1 - hueHit * satHit
}

/**
 * Den Key in `fill` (RGBA, gleich gross wie `matte`) einrechnen. Luma und
 * Chroma multiplizieren den Alphakanal des Fills (PNG-Transparenz bleibt);
 * `alpha` ersetzt ihn durch den der Key-Quelle — sonst wuerde ein PNG, das
 * sich selbst stanzt, an weichen Kanten doppelt durchsichtig.
 */
export function applyKey(fill: Uint8ClampedArray, matte: Uint8ClampedArray | null, spec: KeySpec): void {
  const m = matte ?? fill
  for (let i = 0; i < fill.length; i += 4) {
    let a: number
    if (spec.type === 'alpha') {
      fill[i + 3] = m[i + 3]
      continue
    }
    if (spec.type === 'luma') a = lumaAlpha(m[i], m[i + 1], m[i + 2], spec.clip, spec.gain)
    else a = chromaAlpha(fill[i], fill[i + 1], fill[i + 2], spec.hue, spec.range)
    fill[i + 3] = Math.round(fill[i + 3] * a)
  }
}
