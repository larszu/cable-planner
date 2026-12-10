// #1357 — die Huelle im Worker lesen. Diese Datei selbst importiert web-ifc
// nicht; der Worker ist ein eigener Chunk und wird erst hier erzeugt.
import type { IfcHuelle } from './ifcHuelle'

export function huelleImWorker(daten: Uint8Array): Promise<IfcHuelle> {
  const w = new Worker(new URL('./ifcHuelleWorker.ts', import.meta.url), { type: 'module' })
  // Der Puffer wird uebergeben, nicht kopiert: ein 200-MB-Modell laege sonst zweimal im Speicher.
  const puffer = daten.byteOffset === 0 && daten.byteLength === daten.buffer.byteLength ? daten.buffer : daten.slice().buffer
  return new Promise<IfcHuelle>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<{ ok: true; huelle: IfcHuelle } | { ok: false; fehler: string }>) =>
      e.data.ok ? resolve(e.data.huelle) : reject(new Error(e.data.fehler))
    w.onerror = (e) => reject(new Error(e.message || 'worker'))
    w.postMessage({ daten: puffer }, [puffer as ArrayBuffer])
  }).finally(() => w.terminate())
}
