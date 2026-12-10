// ───────────────────────────────────────────────────────────────────────────
// Geraeteprofile IDK (#1240, Stufe 7). Quelle: das Spec-Sheet (PDF) auf
// idkav.com. Gelesen am 26.11.2026.
//
// Eine Ebene: „Video and embedded audio can be switched simultaneously“.
// Bewusst LEER: Ausgangssperre (nur „Button security lockout“ fuer das
// Bedienfeld), Take-Modus, Breakaway, Salvos; „Preset memory (32 settings)“
// sind gespeicherte Kreuzpunkt-Zustaende, das Modell zaehlt sie nicht.
// ───────────────────────────────────────────────────────────────────────────
import type { SwitchingProfile } from './types'

/** FDX-S32U: „It provides up to 32 inputs and 32 outputs.“ — Vollausbau. */
export const PROFILE_IDK_FDX_S32U: SwitchingProfile = {
  role: 'router',
  manufacturerUrl: 'https://www.idkav.com/content/documents/specsheets/fdx-s32u_s_ver.1.7.0_en.pdf',
  blocks: { inputs: 32 },
  outputs: 32,
  levels: [{ id: 'video', label: 'Video' }],
}

/** IMP-S41U: „HDMI switcher with two (2) inputs/four (4) inputs and one (1) output“ — das S41U ist die 4-Eingangs-Fassung. */
export const PROFILE_IDK_IMP_S41U: SwitchingProfile = {
  role: 'router',
  manufacturerUrl: 'https://www.idkav.com/content/documents/specsheets/imp-s_s_ver.1.1.0_en.pdf',
  blocks: { inputs: 4 },
  outputs: 1,
  levels: [{ id: 'video', label: 'Video' }],
}
