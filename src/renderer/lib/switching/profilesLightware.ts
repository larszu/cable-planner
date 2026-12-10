// ───────────────────────────────────────────────────────────────────────────
// Geraeteprofile Lightware MX2 (#1240, Stufe 7). Quelle je Profil: die
// A&E-Spezifikation (PDF) von Lightware. Gelesen am 26.11.2026.
//
// „Matrix size: n inputs x n outputs“; Bedienfeld mit „Take/Autotake
// switching, output lock“. Eine Ebene: das 24x24-Blatt sagt ausdruecklich
// „there is no independent audio layer“; die anderen beiden nennen keine
// eigene Audio-Ebene.
//
// Bewusst LEER: Breakaway (nicht genannt).
// ───────────────────────────────────────────────────────────────────────────
import type { SwitchingProfile } from './types'

const mx2 = (model: string, n: number): SwitchingProfile => ({
  role: 'router',
  manufacturerUrl: `https://assets.prod.pim.lightware.com/assets/File-Downloads/Technical-Documents/A%26E-Specifications/${model}_AE_Specification.pdf`,
  blocks: { inputs: n },
  outputs: n,
  levels: [{ id: 'video', label: 'Video' }],
  features: { locks: true, takeMode: true },
})

export const PROFILE_LIGHTWARE_MX2_16 = mx2('MX2-16x16-HDMI20-R', 16)
export const PROFILE_LIGHTWARE_MX2_24 = mx2('MX2-24x24-HDMI20-R', 24)
export const PROFILE_LIGHTWARE_MX2_48 = mx2('MX2-48x48-HDMI20-A-R', 48)

// ─── Weitere Lightware-Kreuzschienen (#1240, Stufe 7) ────────────────────
// MX-FR33L / MX-FR65R: Lightware-Produktbroschuere (beim Verleiher
// gehostet, gibt das Datenblatt wieder). MX2-32x32: A&E-Spezifikation.
// MX2-8x8-HDMI20-Audio-L: Lightware-Kurzanleitung der MX2-Familie (beim
// Haendler gehostet). Gelesen am 26.11.2026.
//
// Bewusst LEER: Sperren und Take bei MX-FR und MX2-32x32 (in diesen Blaettern
// nicht genannt), Breakaway, Salvo-Anzahl (Salvos nennt die Broschuere nur
// bei den Fernbedienpanels, nicht beim Rahmen), eine eigene Audio-Ebene.

const FR_BRIEF = 'https://www.rentex.com/wp-content/uploads/2016/08/Lightware-MX-FR33L-Product-Brief.pdf'

const einfach = (url: string, n: number): SwitchingProfile => ({
  role: 'router',
  manufacturerUrl: url,
  blocks: { inputs: n },
  outputs: n,
  levels: [{ id: 'video', label: 'Video' }],
})

/** MX-FR33L: „Custom I/O sizes: from 9x9 to 33x33 (Single-Link DVI or HDMI)“ — Vollausbau. */
export const PROFILE_LIGHTWARE_MX_FR33L = einfach(FR_BRIEF, 33)
/** MX-FR65R: „from 9x9 to 65x65“ — Vollausbau. */
export const PROFILE_LIGHTWARE_MX_FR65R = einfach(FR_BRIEF, 65)
/** MX2-32x32-HDMI20-A-R: „Matrix size: 32 inputs x 32 outputs“. */
export const PROFILE_LIGHTWARE_MX2_32 = einfach(
  'https://assets.prod.pim.lightware.com/assets/File-Downloads/Technical-Documents/A%26E-Specifications/MX2-32x32-HDMI20-A-R_AE_Specification.pdf',
  32,
)

/**
 * MX2-8x8-HDMI20-Audio-L: Modellname 8x8; „Output Lock* Locks one or more
 * outputs“ (Stern gilt fuer „-L, -Audio, -Audio-L“), „The commands are only
 * realized when the Take button is pressed“.
 */
export const PROFILE_LIGHTWARE_MX2_8_AUDIO_L: SwitchingProfile = {
  ...einfach('https://dvsgroup.com/f/media/150', 8),
  features: { locks: true, takeMode: true },
}
