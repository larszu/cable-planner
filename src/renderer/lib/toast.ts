// Ein kurzer Hinweis unten am Fenster, der von selbst geht — mit hoechstens
// einer Aktion. Fuer das, was gerade passiert ist und sich mit einem Klick
// anders haben laesst (#1381: „Als Raumplan eingefuegt – Stattdessen als
// Etagenplan"), nicht fuer Fehler: die gehen weiter ueber `infoDialog`.
//
// Immer nur einer: ein neuer ersetzt den alten. Zwei gestapelte Hinweise
// zu zwei Handgriffen hiesse, der erste gilt noch, obwohl schon weiter-
// gearbeitet wurde.
import { create } from 'zustand'

export interface ToastAktion {
  label: string
  onClick: () => void
}

export interface ToastEintrag {
  id: number
  text: string
  aktion?: ToastAktion
}

interface ToastState {
  eintrag: ToastEintrag | null
  schliessen: (id?: number) => void
}

export const useToast = create<ToastState>((set, get) => ({
  eintrag: null,
  schliessen: (id) => {
    if (id === undefined || get().eintrag?.id === id) set({ eintrag: null })
  },
}))

/** Lang genug, um den Satz zu lesen und zur Aktion zu greifen. */
export const TOAST_DAUER_MS = 8000

let naechste = 1
let uhr: ReturnType<typeof setTimeout> | undefined

export function zeigeToast(text: string, aktion?: ToastAktion, dauerMs = TOAST_DAUER_MS): number {
  const id = naechste++
  useToast.setState({ eintrag: { id, text, ...(aktion ? { aktion } : {}) } })
  if (uhr !== undefined) clearTimeout(uhr)
  uhr = setTimeout(() => useToast.getState().schliessen(id), dauerMs)
  return id
}
