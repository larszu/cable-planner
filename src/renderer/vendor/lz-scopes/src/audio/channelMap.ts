// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Channel routing per panel (#183): slot k of the layout (its name and direction) shows stream
// channel map[k]. Text form "1,2,3,4,5,6" (1-based), e.g. "1,2,5,6,3,4" when a 5.1 stream comes
// in as L R Ls Rs C LFE but the layout expects L R C LFE Ls Rs. Empty or invalid entries keep
// the channel's own position; the same source may feed two slots. Stored with the panel.

/** Routing table for `n` slots: 0-based stream channel per slot. */
export function resolveChannelMap(text: string | undefined, n: number): number[] {
  const parts = (text ?? '').split(/[,;\s]+/).filter((x) => x !== '');
  return Array.from({ length: n }, (_, i) => {
    const v = parts[i] === undefined ? NaN : Number(parts[i]);
    return Number.isInteger(v) && v >= 1 && v <= n ? v - 1 : i;
  });
}

export const isIdentityMap = (m: number[]) => m.every((v, i) => v === i);

/** Text for a routing table (inverse of resolveChannelMap). */
export function channelMapText(m: number[]): string { return isIdentityMap(m) ? '' : m.map((v) => v + 1).join(','); }

/** Swap two slots in a routing table. */
export function swapSlots(m: number[], a: number, b: number): number[] {
  const o = m.slice();
  if (a >= 0 && b >= 0 && a < o.length && b < o.length) [o[a], o[b]] = [o[b], o[a]];
  return o;
}
