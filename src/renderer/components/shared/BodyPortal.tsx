// #1305 — Dialog-Overlays haengen am <body>, nicht dort, wo sie im Baum stehen.
//
// `position: fixed` bezieht sich NICHT immer auf das Fenster: ein Vorfahre mit
// `transform`, `filter`, `backdrop-filter` oder `contain` wird zum
// Bezugsrahmen. Genau das traf den Kabeltyp-Editor in den Einstellungen: das
// Einstellungs-Panel traegt fuer das Verschieben immer `transform:
// translate(...)` und dazu `overflow: hidden`. Das „inset-0" des Editors war
// damit das Panel, nicht das Fenster, und alles unterhalb der Panelkante —
// einschliesslich „Speichern" — war abgeschnitten und nicht erreichbar.
//
// Ein Portal nimmt das Overlay aus jedem solchen Vorfahren heraus. React-
// Ereignisse laufen trotzdem den React-Baum hinauf (Escape, Fokus-Falle und
// `useBackdropClose` pruefen `target === currentTarget`, bleiben also richtig).
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

export const BodyPortal = ({ children }: { children: ReactNode }) =>
  typeof document === 'undefined' ? <>{children}</> : createPortal(children, document.body)
