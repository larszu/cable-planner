import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../renderer/index.css'
import { ArApp } from './ArApp'

// Begleitseite fuer AR (ar.html, #1411): kein Konto, kein Store, keine IPC-
// Bruecke. Die Seite zeigt ein GLB aus dem Cable Planner (Raumsicht -> "AR
// model") auf dem Tablet; das Programm selbst bleibt am Rechner.
const hell = window.matchMedia('(prefers-color-scheme: light)')
const setzeThema = () => {
  document.documentElement.dataset.theme = hell.matches ? 'light' : 'dark'
}
setzeThema()
hell.addEventListener('change', setzeThema)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ArApp />
  </StrictMode>,
)
