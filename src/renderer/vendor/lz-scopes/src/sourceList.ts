// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Source list order and short descriptions (sidebar rows and the panel head's source picker).
// Pure functions, no DOM: unit-tested in test/sourceList.test.ts.

export type SourceGroup = 'devices' | 'network' | 'files' | 'test' | 'cameras';
export const SOURCE_GROUPS: readonly SourceGroup[] = ['devices', 'network', 'files', 'test', 'cameras'];

/** The part of a source that decides its group; kept structural so tests need no Source. */
export interface GroupInput { kind: string; url?: string; derived?: boolean }

/** Which group a source belongs to: devices, network, files & this computer, test & sound, cameras. */
export function sourceGroup(s: GroupInput): SourceGroup {
  if (s.derived || s.kind === 'camera' || s.kind === 'split') return 'cameras';
  switch (s.kind) {
    case 'webcam': return 'devices';
    case 'screen': case 'file': case 'folder': return 'files';
    case 'pattern': case 'audio': return 'test';
    case 'stream': {
      const u = (s.url ?? '').trim().toLowerCase();
      if (/^(decklink|aja|device):/.test(u)) return 'devices';
      if (/^(file|folder):/.test(u)) return 'files';
      if (/^test:|^sim:/.test(u)) return 'test';
      return 'network';
    }
    default: return 'network';
  }
}

/** What shortFormat reads of a source: the picture size and, from the stream info, the source frame rate. */
export interface FormatInput { width: number; height: number; info?: { sourceHeight?: number; sourceFps?: number; fps?: number; interlaced?: boolean } | null }

/** Short format of a source: "1080p25", "1080i50" (field rate), or "960×540" when the rate is unknown; empty while nothing is decoded. */
export function shortFormat(s: FormatInput): string {
  if (!s.width || !s.height) return '';
  const fps = s.info?.sourceFps ?? s.info?.fps ?? 0;
  const h = s.info?.sourceHeight || s.height;
  if (!(fps > 0)) return `${s.width}×${s.height}`;
  const r = Math.round(fps * (s.info?.interlaced ? 2 : 1) * 100) / 100;
  return `${h}${s.info?.interlaced ? 'i' : 'p'}${Number.isInteger(r) ? r : r.toFixed(2)}`;
}

/** Sources grouped in the fixed group order, each keeping its list position (the number in the panels). */
export function groupSources<T>(list: readonly T[], of: (x: T) => GroupInput): { group: SourceGroup; items: { item: T; index: number }[] }[] {
  const out = SOURCE_GROUPS.map((group) => ({ group, items: [] as { item: T; index: number }[] }));
  list.forEach((item, index) => out.find((g) => g.group === sourceGroup(of(item)))!.items.push({ item, index }));
  return out.filter((g) => g.items.length);
}
