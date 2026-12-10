// v7.9.45 — Geteiltes Mount-/Style-Fundament für die imperativen
// Promise-basierten Modal-Dialoge (confirmDialog, infoDialog,
// promptDialog). Vorher hatte jeder dieser drei Dateien sein eigenes
// createRoot-Lifecycle + Backdrop-Styles + Modal-Card-Styles + Keyboard-
// Handler — ~50 Zeilen Boilerplate pro Datei, mit subtilen Style-
// Abweichungen die mit der Zeit auseinandergedriftet sind.
//
// Jetzt: mountModal() kümmert sich um createRoot+unmount+container-
// remove. Die Style-Konstanten + Keyboard-Hook leben hier zentral.

import { useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

/** Mount an imperative one-shot modal. Returns a promise that resolves
 *  when the modal calls its resolver. The render function gets a
 *  `resolve` callback — call it with the result value to dismiss the
 *  modal and resolve the promise. */
export const mountModal = <T,>(
  render: (resolve: (value: T) => void) => ReactNode,
): Promise<T> => {
  return new Promise<T>((resolve) => {
    // a11y: Fokus beim Schließen an das auslösende Element zurückgeben.
    const prevFocus = document.activeElement as HTMLElement | null
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    let erledigt = false
    const done = (value: T) => {
      // Esc kann ueber zwei Wege kommen (Dialog-Kopf und Fenster-Hoerer);
      // ein zweites `unmount` auf einem abgebauten Baum wirft.
      if (erledigt) return
      erledigt = true
      root.unmount()
      container.remove()
      prevFocus?.focus?.()
      resolve(value)
    }
    root.render(render(done))
  })
}

/** Wire Escape + (optional) Enter zur Promise-Resolver-Funktion. */
export const useModalKeyboard = (
  onEscape: () => void,
  onEnter?: () => void,
): void => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onEscape()
      } else if (
        onEnter &&
        e.key === 'Enter' &&
        // Enter auf einem Knopf (Abbrechen, das X) loest DIESEN Knopf aus und
        // nicht die Bestaetigung — sonst bestaetigte Enter auf „Abbrechen".
        !(e.target instanceof Element && e.target.closest('button, select, textarea'))
      ) {
        e.preventDefault()
        onEnter()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onEscape, onEnter])
}

/** Helper für onMouseDown am Backdrop: ruft onClose nur dann auf, wenn
 *  der Klick wirklich am Backdrop war (nicht durchgereicht aus dem
 *  Modal-Inhalt). */
export const backdropMouseDown = <E extends React.MouseEvent<HTMLElement>>(
  onClose: () => void,
) => (e: E) => {
  if (e.target === e.currentTarget) onClose()
}

export type { ReactNode }

/** Text unter dem Titel einer Rueckfrage. */
export const RUECKFRAGE_TEXT = 'whitespace-pre-line text-cp-sm text-cp-text-secondary'
/** Eingabefeld in einer Rueckfrage. */
export const RUECKFRAGE_FELD =
  'w-full rounded-cp-control border border-cp-border-strong bg-cp-bg px-2 py-1.5 text-cp-base text-cp-text'
