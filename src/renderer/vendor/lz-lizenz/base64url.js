/** Base64url ohne Auffüllzeichen (RFC 4648 §5), ohne Abhängigkeit von Buffer, damit es auch im Browser läuft. */
const ZEICHEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const WERT = new Map([...ZEICHEN].map((z, i) => [z, i]));
export function kodiere(bytes) {
    let aus = '';
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
        aus += ZEICHEN[(n >> 18) & 63] + ZEICHEN[(n >> 12) & 63] + ZEICHEN[(n >> 6) & 63] + ZEICHEN[n & 63];
    }
    const rest = bytes.length - i;
    if (rest === 1) {
        const n = bytes[i] << 16;
        aus += ZEICHEN[(n >> 18) & 63] + ZEICHEN[(n >> 12) & 63];
    }
    else if (rest === 2) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
        aus += ZEICHEN[(n >> 18) & 63] + ZEICHEN[(n >> 12) & 63] + ZEICHEN[(n >> 6) & 63];
    }
    return aus;
}
/** Wirft bei jedem Zeichen außerhalb des Alphabets und bei unmöglicher Länge. */
export function dekodiere(text) {
    if (text.length % 4 === 1)
        throw new Error('base64url: ungültige Länge');
    const aus = new Uint8Array(Math.floor((text.length * 3) / 4));
    let puffer = 0;
    let bits = 0;
    let j = 0;
    for (const z of text) {
        const w = WERT.get(z);
        if (w === undefined)
            throw new Error('base64url: ungültiges Zeichen');
        puffer = (puffer << 6) | w;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            aus[j++] = (puffer >> bits) & 0xff;
        }
    }
    // Nicht-kanonische Restbits ablehnen, damit eine Lizenz genau eine Schreibweise hat.
    if (bits > 0 && (puffer & ((1 << bits) - 1)) !== 0)
        throw new Error('base64url: nicht kanonisch');
    return aus.subarray(0, j);
}
