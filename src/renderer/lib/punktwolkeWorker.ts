// #1410 — liest eine LAS-Datei abseits der Oberflaeche (Rahmen um `leseLas`).
import { leseLas } from './punktwolke'

self.onmessage = (e: MessageEvent<{ daten: ArrayBuffer }>) => {
  const r = leseLas(e.data.daten)
  if (r.ok) self.postMessage(r, { transfer: [r.wolke.positionen.buffer] })
  else self.postMessage(r)
}
