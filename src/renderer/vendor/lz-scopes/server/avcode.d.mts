// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
export const AV_CODE_BITS: number;
export const AV_CELLS: number;
export const AV_FLASH_S: number;
export const AV_FSK: { start: number; slot: number; f0: number; f1: number; amp: number; ramp: number };
export function avCodeBits(value: number): number[];
export function avCodeValue(bits: number[]): number | null;
export function avSecond(ms: number): number;
export function avCodeCells(w: number, h: number, value: number): { x: number; y: number; w: number; h: number; on: number }[];
export function readAvCode(px: ArrayLike<number> | ((i: number) => number), w: number, h: number, max?: number): number | null;
export function avTone(value: number, k: number, fs: number, bits?: number[]): number;
export function readAvTone(x: ArrayLike<number>, onset: number, fs: number): number | null;
export function avUnwrap(value: number, nearMs: number): number;
