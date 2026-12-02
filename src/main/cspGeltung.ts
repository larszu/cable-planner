/**
 * Fuer welche Antworten die Content-Security-Policy der App gesetzt wird.
 *
 * NUR fuer die eigene Seite (`file://`). Die Regel steht in
 * `session.defaultSession.webRequest.onHeadersReceived` und trifft damit JEDE
 * Antwort der Sitzung — auch das Dokument im OSM-Rahmen (#952). Bekam das
 * unsere `frame-ancestors 'none'` und `default-src 'self'` aufgesetzt, hat
 * Chromium den Rahmen blockiert: im gepackten Fenster blieb die Karte leer
 * (gemessen am 2026-12-02: „Framing https://www.openstreetmap.org/ violates
 * … frame-ancestors 'none'"). Fremde Seiten tragen ihre eigene Policy.
 */
export const eigeneAntwort = (url: string): boolean => url.startsWith('file://')
