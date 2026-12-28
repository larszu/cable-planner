/**
 * #1378 — Was das UI auf eine Meldung des Updaters hin zeigt.
 *
 * Vorher hörte die Menüleiste nur auf `downloaded`. Scheiterte danach die
 * Installation (macOS: Squirrel.Mac verweigert ein ad-hoc signiertes Update),
 * kam das `error` nie beim Nutzer an — „Jetzt neu starten" tat einfach nichts.
 *
 * Fehler zeigen wir, sobald der Nutzer den Updater angefasst hat (Prüfen oder
 * Neustart). Ein Fehler des stillen Start-Checks (offline) bleibt still.
 */
export type UpdaterStatusLike = {
  state: string
  version?: string
  reason?: 'mac-unsigned' | 'portable'
  releaseDate?: string
  notes?: string
}

export type UpdaterUiAction =
  /** #1544 — Version gefunden, noch nichts geladen: erst fragen. */
  | { kind: 'ask-download'; version: string; releaseDate?: string; notes?: string }
  | { kind: 'offer-restart'; version: string }
  | { kind: 'offer-download'; version: string; reason: 'mac-unsigned' | 'portable'; releaseDate?: string }
  | { kind: 'show-error' }
  | { kind: 'none' }

export function updaterUiAction(s: UpdaterStatusLike, userEngaged: boolean): UpdaterUiAction {
  switch (s.state) {
    case 'available':
      // Hat der Nutzer selbst geprüft, fragt schon dessen Ergebnis. Sonst kämen zwei Fragen.
      return userEngaged
        ? { kind: 'none' }
        : { kind: 'ask-download', version: s.version ?? '', releaseDate: s.releaseDate, notes: s.notes }
    case 'downloaded':
      return { kind: 'offer-restart', version: s.version ?? '' }
    case 'manual-available':
      return { kind: 'offer-download', version: s.version ?? '', reason: s.reason ?? 'mac-unsigned', releaseDate: s.releaseDate }
    case 'error':
      return userEngaged ? { kind: 'show-error' } : { kind: 'none' }
    default:
      return { kind: 'none' }
  }
}
