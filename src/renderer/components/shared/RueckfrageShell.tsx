import type { ReactNode } from 'react'
import { DialogActions, ModalShell } from './ModalShell'

/** Rahmen fuer die Rueckfragen (`confirmDialog`, `promptDialog` …): derselbe
 *  `ModalShell` wie jedes andere Fenster — Titel links, X oben rechts,
 *  Aktionen unten rechts mit der Primaeraktion ganz rechts (#1387). Vorher
 *  trugen sie eigene Inline-Stile ohne X. `zIndex` 10000, weil eine Rueckfrage
 *  auch ueber einem offenen Dialog stehen muss. */
export const RueckfrageShell = ({
  title,
  titleIcon,
  onCancel,
  actions,
  maxWidth = 'md',
  children,
}: {
  title: ReactNode
  titleIcon?: ReactNode
  onCancel: () => void
  actions: ReactNode
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl'
  children?: ReactNode
}) => (
  <ModalShell
    open
    onClose={onCancel}
    title={title}
    titleIcon={titleIcon}
    maxWidth={maxWidth}
    zIndex={10000}
    footer={<DialogActions>{actions}</DialogActions>}
  >
    {children}
  </ModalShell>
)
