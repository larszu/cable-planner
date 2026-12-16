/**
 * Was die App zeigt, wenn der Renderer-Prozess stirbt (`render-process-gone`).
 *
 * Ohne Behandlung bleibt das Fenster stehen, aber leer: die ErrorBoundary im
 * Renderer kann nichts mehr zeigen, weil der Prozess, in dem sie laeuft, weg
 * ist. Der Main-Prozess fragt deshalb selbst: neu laden oder beenden. Der
 * offene Plan liegt als Autosave im lokalen Speicher und kommt beim Neuladen
 * zurueck.
 *
 * Der Main-Prozess hat keine Uebersetzungstabelle; Deutsch bei deutscher
 * Systemsprache, sonst Englisch.
 */

/** `clean-exit` ist ein gewolltes Ende (Fenster zu, App beendet), kein Absturz. */
export function istAbsturz(reason: string): boolean {
  return reason !== 'clean-exit'
}

export interface AbsturzDialog {
  type: 'error'
  title: string
  message: string
  detail: string
  buttons: [string, string]
  defaultId: 0
  cancelId: 1
}

/** Knopf 0 = neu laden, Knopf 1 = beenden. */
export function absturzDialog(locale: string, reason: string, exitCode: number): AbsturzDialog {
  const de = locale.toLowerCase().startsWith('de')
  const ursache = `${reason}, exit code ${exitCode}`
  return de
    ? {
        type: 'error',
        title: 'LZ Cable Planner',
        message: 'Die Programmoberfläche wurde unerwartet beendet.',
        detail:
          `Ursache: ${ursache}.\n\n` +
          'Neu laden stellt den zuletzt automatisch gesicherten Stand des Plans wieder her. ' +
          'Die Meldung steht auch in renderer-error.log im Benutzerordner der App.',
        buttons: ['Neu laden', 'Beenden'],
        defaultId: 0,
        cancelId: 1,
      }
    : {
        type: 'error',
        title: 'LZ Cable Planner',
        message: 'The user interface stopped unexpectedly.',
        detail:
          `Reason: ${ursache}.\n\n` +
          'Reload restores the last autosaved state of the plan. ' +
          'The message is also written to renderer-error.log in the app’s user data folder.',
        buttons: ['Reload', 'Quit'],
        defaultId: 0,
        cancelId: 1,
      }
}
