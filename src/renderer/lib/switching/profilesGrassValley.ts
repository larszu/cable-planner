// ───────────────────────────────────────────────────────────────────────────
// Geraeteprofile Grass Valley K-Frame (#1240, Stufe 7). Quelle: der
// Familienkatalog DS-PUB-3-0572E (XP-Frames) und das Datenblatt der
// V-series DS-PUB-2-0631B (nur noch im Archiv). Gelesen am 26.11.2026.
//
// Kayenne, Karrera und GV Korona sind Bedienpulte („work with any K-Frame
// control panel (Kayenne, Karrera, Korona and KSP)“) und bekommen kein
// Profil; das Profil haengt am Mainframe. iDPM-Kanaele = DVEs.
//
// Bewusst LEER: Aux, Farbgeneratoren, Mediaplayer/Standbilder (ImageStore
// nennt Kanalpaare und Speichergroesse, keine Plaetze), MiniME (in keiner
// Quelle genannt), DSK (K-Frame hat Keyer je M/E). Bei der V-series die
// DVEs (DPM je Keyer, iDPM nur als Option) und die VPE-Zahl: das Blatt
// nennt „Up to 2 VPEs“, „M/Es 1 to 5“ und „six (6) VPEs“ nebeneinander.
// ───────────────────────────────────────────────────────────────────────────
import type { SwitchingProfile } from './types'

const KATALOG = 'https://www.grassvalley.com/wp-content/uploads/2025/01/K-Frame_Switchers_DS-PUB-3-0572E-EN.pdf'

/** SXP: „Max. I/O … 192 x 96“, „Up to 9 M/Es, every M/E has six keyers“, „maximum 54 full-function keyers“, „Max. iDPM Channels 16“, „Multiviewer Support 5“, „999 Macros“. */
export const PROFILE_GV_KFRAME_SXP: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: KATALOG,
  blocks: { inputs: 192, mixEffects: 9, upstreamKeyers: 54, upstreamKeyersPerMe: 6, dves: 16, multiviewers: 5, macros: 999 },
}

/** CXP: „80 x 40“, „maximum of six (6) M/Es with maximum thirty-six (36) full-function keyers“, iDPM 16, „Multiviewer Support … 4“. */
export const PROFILE_GV_KFRAME_CXP: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: KATALOG,
  blocks: { inputs: 80, mixEffects: 6, upstreamKeyers: 36, dves: 16, multiviewers: 4, macros: 999 },
}

/** VXP (mit VPE-VXP): „48 x 24“, „maximum of 4 M/Es with maximum 16 full-function keyers“, „up to 4 iDPMs on VXP frames“, Multiviewer 3. */
export const PROFILE_GV_KFRAME_VXP: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: KATALOG,
  blocks: { inputs: 48, mixEffects: 4, upstreamKeyers: 16, dves: 4, multiviewers: 3, macros: 999 },
}

/** V-series: „36 inputs/18 outputs maximum“, „Up to 3 M/Es each with 4 keyers“, „2 internal multiviewers“, „999 Macros and 1000 E-MEMs“. */
export const PROFILE_GV_KFRAME_V_SERIES: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: 'https://web.archive.org/web/20250712200635/https://wwwapps.grassvalley.com/docs/DataSheets/switchers/gv_korona/GV_Korona_V-series_DS-PUB-2-0631B-EN.pdf',
  blocks: { inputs: 36, mixEffects: 3, upstreamKeyersPerMe: 4, multiviewers: 2, macros: 999 },
}
