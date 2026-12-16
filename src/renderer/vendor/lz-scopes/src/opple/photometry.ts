// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Light-meter colorimetry shared by all drivers (ArgyllCMS, spectrum files): XYZ -> xy, u'v',
// CCT (McCamy), Duv, reading record and CSV (#11).
//
// The Opple Light Master driver (raw channels, matrices) is removed (12/2026), see
// docs/research/opple-light-master.md.

import type { Spectrum } from './spectrum';
import { t } from '../i18n';

// ---------------------------------------------------------------- colorimetry

export const xyzToXy = (X: number, Y: number, Z: number): [number, number] => { const s = X + Y + Z; return s === 0 ? [0, 0] : [X / s, Y / s]; };

/** CIE 1931 xy → CIE 1960 UCS u, v (u = 4x/(−2x+12y+3), v = 6y/(−2x+12y+3)). */
export function xyToUv(x: number, y: number): [number, number] {
  const d = -2 * x + 12 * y + 3;
  return [(4 * x) / d, (6 * y) / d];
}

/**
 * CCT after McCamy (1992, Color Res. Appl. 17(2) 142–144, with erratum), as given in
 * Wikipedia "Correlated color temperature", section Approximation (opened 30.09.2026):
 * CCT = −449 n³ + 3525 n² − 6823.3 n + 5520.33 with n = (x − 0.3320)/(y − 0.1858);
 * error < 2 K between 2856 K and 6504 K, a rough value outside.
 */
export function cctMcCamy(x: number, y: number) {
  if (y === 0.1858) return NaN;
  const n = (x - 0.332) / (y - 0.1858);
  return -449 * n ** 3 + 3525 * n ** 2 - 6823.3 * n + 5520.33;
}

// k0…k6 of the Planckian-locus polynomial in the angle a (Ohno, "Practical Use and
// Calculation of CCT and Duv", LEUKOS 10(1), 2014, doi 10.1080/15502724.2014.839020 –
// paper not accessible here; the coefficients are the published ones, as also given on
// waveformlighting.com "Calculate Duv from CIE 1931 xy", opened 30.09.2026).
// test/photometry.test.ts checks the result against the exact Planckian locus (Planck + CIE 1931).
const DUV_K = [-0.471106, 1.925865, -2.4243787, 1.5317403, -0.5179722, 0.0893944, -0.00616793];

/** Duv: signed distance from the Planckian locus in CIE 1960 uv (+ = above/green, − = below/magenta). */
export function duvFromUv(u: number, v: number) {
  const lfp = Math.hypot(u - 0.292, v - 0.24);
  if (lfp === 0) return 0;
  const a = Math.acos((u - 0.292) / lfp);
  let lbb = 0;
  for (let i = 0; i < 7; i++) lbb += DUV_K[i] * a ** i;
  return lfp - lbb;
}

export interface Reading {
  model: 'argyll' | 'datei'; // lang-ok: driver id
  /** illuminance in lx (Y of the meter's XYZ) */
  lux: number;
  X: number; Y: number; Z: number;
  x: number; y: number; u: number; v: number;
  cct: number; duv: number;
  /** unused by the current drivers (null) */
  mode: number | null;
  /** filter-sensor channels (none with the current drivers) */
  bands: number[];
  wavelengths: number[];
  raw: number[];
  calibrated: boolean;
  battery: number | null;
  temperature: number | null;
  ts: number;
  /** key of the meter that took it (src/opple/store.ts); unset for single readings */
  device?: string;
  /** spectrometers (drivers.ts): measured spectrum and what ArgyllCMS computed from it */
  spectrum?: Spectrum;
  cri?: { ra: number; r9: number; r: number[]; caution: boolean };
  tlci?: { qa: number; caution: boolean };
  tm30?: { rf: number; rg: number; caution: boolean };
  /** 'cd/m²' when the instrument measured luminance (no ambient mode); default lx */
  quantity?: 'lx' | 'cd/m²';
}

/** CSV of a reading history (comma, dot decimals). */
export function readingsCsv(list: Reading[], note = '') {
  const f = (v: number, d: number) => (Number.isFinite(v) ? v.toFixed(d) : '');
  // column names: stable English ids, independent of the UI language
  const head = ['time', 'model', 'lux', 'x', 'y', 'u', 'v', 'cct_k', 'duv', 'calibrated', 'temperature_c', 'channels_raw'];
  return [
    `# ${t('opple.csv.readingsHead')}` + (note ? `,"${note.replace(/"/g, '""')}"` : ''),
    head.join(','),
    ...list.map((r) => [new Date(r.ts).toISOString(), r.model, f(r.lux, 2), f(r.x, 5), f(r.y, 5), f(r.u, 5), f(r.v, 5), f(r.cct, 0), f(r.duv, 5), r.calibrated ? 'yes' : 'no', r.temperature ?? '', `"${r.raw.join(' ')}"`].join(',')),
  ].join('\n') + '\n';
}
