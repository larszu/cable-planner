// ───────────────────────────────────────────────────────────────────────────
// Live-Feeds der Eingangs-Engine von LZ Scopes (#1376, Stufe 2).
//
// LZ Scopes nimmt DeckLink, AJA, NDI, ST 2110, Bildschirm, Datei und Testbild
// auf und gibt jedes Ausgabefenster als benannten MJPEG-Feed heraus:
// `GET /api/outputs` listet sie, `GET /out/<name>.mjpeg` liefert das Bild,
// beides mit `Access-Control-Allow-Origin: *` — dadurch darf das Ergebnisbild
// die Pixel lesen und Keys darueber stanzen. Dieselbe Engine bindet die Camera
// Bridge ein (lz-camera-bridge #365, `vendor/video-inputs`).
//
// Bewusst KEIN Vendoring der Engine hier: sie braucht native Helfer
// (DeckLink-/AJA-SDK, NDI), ffmpeg und das Scopes-UI als Fenster. Der Planer
// spricht nur das kleine HTTP-Protokoll; laufen muss LZ Scopes (oder dessen
// Bridge) auf diesem oder einem Rechner im Netz.
// ───────────────────────────────────────────────────────────────────────────

/** Feed-Namen wie in LZ Scopes und der Bridge (`feedName`). */
export const FEED_NAME = /^[A-Za-z0-9_-]{1,40}$/

/**
 * Port der Engine. Fest, weil die Content-Security-Policy der Desktop-App
 * Bilder und Abfragen nur zu genau diesem Port erlaubt (`src/main/index.ts`);
 * LZ Scopes lauscht dort von Haus aus.
 */
export const FEED_PORT = 4192

/** Rechnername oder IPv4/IPv6 ohne Schema, Port und Pfad. */
const HOST = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*|\[[0-9A-Fa-f:.]+\])$/

/** Ursprung der Engine aus dem eingetragenen Rechner; `null`, wenn er nicht taugt. */
export const feedOrigin = (host: string): string | null => {
  const h = host.trim() || '127.0.0.1'
  return HOST.test(h) ? `http://${h}:${FEED_PORT}` : null
}

export const feedUrl = (origin: string, name: string): string | null =>
  FEED_NAME.test(name) ? `${origin}/out/${name}.mjpeg` : null

/** Namen der Feeds aus `/api/outputs`; Unbrauchbares faellt weg. */
export const parseFeedList = (raw: unknown): string[] =>
  Array.isArray(raw)
    ? [...new Set(raw.flatMap((r) => (r && typeof r === 'object' && typeof (r as { name?: unknown }).name === 'string' && FEED_NAME.test((r as { name: string }).name) ? [(r as { name: string }).name] : [])))]
    : []

export async function listFeeds(origin: string, signal?: AbortSignal): Promise<string[]> {
  const res = await fetch(`${origin}/api/outputs`, { redirect: 'error', signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return parseFeedList(await res.json())
}
