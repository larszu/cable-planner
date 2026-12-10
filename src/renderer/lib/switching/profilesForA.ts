// ───────────────────────────────────────────────────────────────────────────
// Geraeteprofil For-A HVS-490 (#1240, Stufe 7). Quelle: Produktseite auf
// for-a.com. Gelesen am 26.11.2026.
//
// Eingaenge: „16 video inputs are provided, expandable to 40“; im 4K-Betrieb
// „up to 10 4K inputs“ und „1 M/E + 1 MELite“. Keyer: „4 keyers + 4
// FLEXaKEYs“ je M/E-Bus; gezaehlt werden die 4 Keyer der M/E.
//
// MELite: „Two MELites are provided, and an optional HVS-49IO card brings the
// total to four“; im 4K-Betrieb „1 M/E + 1 MELite“.
//
// Bewusst LEER: Downstream-Keyer, Mediaplayer, Standbilder, DVEs, Makros
// (die Seite nennt keine Anzahl).
// ───────────────────────────────────────────────────────────────────────────
import type { SwitchingProfile } from './types'

const PRODUCT = 'https://www.for-a.com/products/hvs490/'

/** „2 M/Es“, „Aux buses (12)“, „three displays of multi viewer output“. */
export const PROFILE_FORA_HVS_490: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: PRODUCT,
  blocks: { inputs: 40, mixEffects: 2, subMixEffects: 4, upstreamKeyersPerMe: 4, aux: 12, multiviewers: 3 },
  modes: [
    { id: 'hd', label: 'HD', limits: { inputs: 40, mixEffects: 2 } },
    { id: '4k', label: '4K', limits: { inputs: 10, mixEffects: 1, subMixEffects: 1 } },
  ],
}

// ─── HVS-100, HVS-2000, HVS-6000 (#1240, Stufe 7) ────────────────────────
// Quelle: das Spezifikationsblatt (PDF) auf for-a.com. Gelesen am 26.11.2026.
// Gezaehlt wird der hoechste Ausbau, den das Blatt nennt (Optionskarten).
// „Still/Clip store n channels“ = Mediaplayer.
//
// Bewusst LEER: Farb-/Matte-Generatoren (ohne Anzahl), DVEs bei HVS-2000 und
// HVS-6000 (2D- und 3D-DVE getrennt gezaehlt, das Modell kennt eine Zahl),
// beim HVS-100 die M/E-Zahl (nicht genannt) und Makros („Event memory“ sind
// gespeicherte Zustaende, keine Makros).

/**
 * HVS-100: „Max.: 14 (SDI x 14)“, „KEY/DSK x 4 (KEY x 2 and DSK x 2)“, „DVE
 * channel x 4 (2D)“ („Only 2 DVE engines are available at 1080p“),
 * „Multiviewer channel x 1“, „2 still buffers“, SDI-Ausgaenge „AUX1-AUX4“.
 */
export const PROFILE_FORA_HVS_100: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: 'https://for-a.com/products/hvsxt100_xt110/items/HVS-100_110_E_E6R4_211221.pdf',
  blocks: { inputs: 14, upstreamKeyers: 2, downstreamKeyers: 2, dves: 4, multiviewers: 1, stills: 2, aux: 4 },
  modes: [{ id: '1080p', label: '1080p', limits: { dves: 2 } }],
}

const HVS2000_DATASHEET = 'https://www.for-a.com/products/hvs2000/items/HVS-2000_E_E9R2_E2R8_250416.pdf'

/**
 * HVS-2000: „Number of M/Es Standard: 2 HVS-2000ME installed: 3“, „Max: 48“
 * Eingaenge, „KEY x 4 per M/E“, „AUX Outputs Standard: 14, Max: 18“,
 * „Still/Clip Store 4 channels … Stills: 4“, „100 macros“, Multiviewer „2
 * channels … (2 channels added by HVS-2000ME)“. Aus dem Datenblatt: „3M/E +
 * exclusive 4 MELite“ und „HVS-2000ME … Adds 3M/E along with 4 keyers, 4
 * DSKs“. 4K-Betrieb: „SDI input x 6 (Max 12)“, „KEYER 2 channels“,
 * „Multi-viewer 2 channels“.
 */
export const PROFILE_FORA_HVS_2000: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: 'https://www.for-a.com/download_file.php?id=39819&product_id=28106',
  sources: { subMixEffects: HVS2000_DATASHEET, downstreamKeyers: HVS2000_DATASHEET },
  blocks: {
    inputs: 48,
    mixEffects: 3,
    subMixEffects: 4,
    upstreamKeyersPerMe: 4,
    downstreamKeyers: 4,
    aux: 18,
    mediaPlayers: 4,
    stills: 4,
    multiviewers: 4,
    macros: 100,
  },
  modes: [
    { id: 'hd', label: 'HD/SD', limits: { inputs: 48, mixEffects: 3 } },
    { id: '4k', label: '4K', limits: { inputs: 12, upstreamKeyers: 2, multiviewers: 2 } },
  ],
}

/**
 * HVS-6000: „HVS-6000ME x 2 + HVS-6000ME4: 4M/E“, „Standard: 24, Max: 80“,
 * „KEY … Std: 8 channels (4 per M/E), Max. 16 channels“, „DSK (HVS-6000 only)
 * 4 channels“, „MV Out: 4“, „Still/Clip store … UHD 4K: 4 channels …
 * FullHD/HD: 8 channels“, „100 macros“.
 */
export const PROFILE_FORA_HVS_6000: SwitchingProfile = {
  role: 'mixer',
  manufacturerUrl: 'https://www.for-a.com/download_file.php?id=39826&product_id=28400',
  blocks: {
    inputs: 80,
    mixEffects: 4,
    upstreamKeyers: 16,
    upstreamKeyersPerMe: 4,
    downstreamKeyers: 4,
    mediaPlayers: 8,
    multiviewers: 4,
    macros: 100,
  },
  modes: [
    { id: 'hd', label: 'FullHD/HD', limits: { mediaPlayers: 8 } },
    { id: '4k', label: 'UHD 4K', limits: { mediaPlayers: 4 } },
  ],
}
