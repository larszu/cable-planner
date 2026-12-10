// ───────────────────────────────────────────────────────────────────────────
// Geraeteprofile Evertz (#1240, Stufe 7). Quelle: die Produktseiten auf
// evertz.com. Gelesen am 26.11.2026. Gezaehlt ist die quadratische
// Vollausbau-Groesse; die asymmetrische Erweiterung (EQX16 bis 288x576,
// EQX26 bis 576x1152) ist kein eigenes Feld.
//
// Bewusst LEER: Audio-Ebene und ihre Groesse (die Seiten nennen Embedding/
// De-Embedding, aber keine Audio-Matrix in Kanaelen), Daten- und Tally-
// Ebene, Sperren, Take, Breakaway und Salvos.
// ───────────────────────────────────────────────────────────────────────────
import type { SwitchingProfile } from './types'

const router = (url: string, n: number): SwitchingProfile => ({
  role: 'router',
  manufacturerUrl: url,
  blocks: { inputs: n },
  outputs: n,
  levels: [{ id: 'video', label: 'Video' }],
})

/** EQX16: „it supports 288x288 video IO“. */
export const PROFILE_EVERTZ_EQX16 = router('https://evertz.com/products/EQX16', 288)
/** EQX26: „it supports 576x576 video IO“. */
export const PROFILE_EVERTZ_EQX26 = router('https://evertz.com/products/EQX26', 576)
/** EQT-1616-3G-C: „routing of up to 16 input and 16 output 12Gbps signals“. */
export const PROFILE_EVERTZ_EQT_1616 = router('https://evertz.com/products/EQT-1616-3G-C', 16)
/** EQT-3232-3G: „32x32 SD/HD/3G router“, „Fixed at 32x32 (coaxial)“ (Datenblatt Rev. 18-1). */
export const PROFILE_EVERTZ_EQT_3232 = router('https://evertz.com/products/catalogue/EQT-3232.pdf', 32)
