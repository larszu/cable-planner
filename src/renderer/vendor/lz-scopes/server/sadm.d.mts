// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
export interface SadmSummary {
  version: string | null; frameType: string | null; start: string | null; duration: string | null;
  programmes: { id: string | null; name: string | null; language: string | null }[];
  contents: string[]; objects: string[]; channels: Record<string, number>; tracks: number;
}
export function sniffSadm(bytes: ArrayLike<number>): { kind: 'xml' | 'gzip'; offset: number } | null;
export function parseSadmXml(text: string): SadmSummary | null;
export function sadmLine(s: SadmSummary | null): string;
export function decodeSadm(bytes: Uint8Array, gunzip: (b: Uint8Array) => Uint8Array | Promise<Uint8Array>): Promise<SadmSummary | null>;
export class SadmAssembler {
  constructor(gunzipSync: (b: Uint8Array) => Uint8Array);
  push(bytes: Uint8Array): SadmSummary | null;
}
