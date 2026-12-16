import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../renderer/index.css'
import { StromApp } from './StromApp'

// Freie Strom-Seite (strom.html): kein Konto, kein Store, keine IPC-Bruecke.
// Die Rechnung kommt aus `renderer/lib/anschlussRechner.ts`, dieselbe wie im
// Programm. Hell/dunkel folgt dem Geraet.
const hell = window.matchMedia('(prefers-color-scheme: light)')
const setzeThema = () => {
  document.documentElement.dataset.theme = hell.matches ? 'light' : 'dark'
}
setzeThema()
hell.addEventListener('change', setzeThema)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StromApp />
  </StrictMode>,
)
