// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
/** Base64url ohne Auffüllzeichen (RFC 4648 §5), ohne Abhängigkeit von Buffer, damit es auch im Browser läuft. */
export declare function kodiere(bytes: Uint8Array): string;
/** Wirft bei jedem Zeichen außerhalb des Alphabets und bei unmöglicher Länge. */
export declare function dekodiere(text: string): Uint8Array;
