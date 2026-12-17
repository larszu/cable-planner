// #1410 — die Punktwolke im Worker lesen. Der Worker ist ein eigener Chunk und
// wird erst hier erzeugt; nach EINER Datei wird er beendet.
import type { WolkeErgebnis } from './punktwolke'

export function punktwolkeImWorker(daten: ArrayBuffer): Promise<WolkeErgebnis> {
  const w = new Worker(new URL('./punktwolkeWorker.ts', import.meta.url), { type: 'module' })
  return new Promise<WolkeErgebnis>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<WolkeErgebnis>) => resolve(e.data)
    w.onerror = (e) => reject(new Error(e.message || 'worker'))
    w.postMessage({ daten }, [daten])
  }).finally(() => w.terminate())
}
