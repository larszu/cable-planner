// #1357 — liest die Huelle eines IFC-Modells abseits der Oberflaeche.
//
// Ein Architektenmodell mit 50 MB braucht Sekunden und Hunderte MB WASM-
// Speicher. Im Hauptthread stuende dabei die ganze App; hier steht nur der
// Worker, und `huelleLaden.ts` beendet ihn nach EINEM Modell — so gibt der
// Browser den WASM-Speicher sofort zurueck, statt ihn bis zum Neustart zu
// halten. Die Netze gehen als uebertragene Puffer zurueck, nicht kopiert.
//
// Einer von zwei Orten, die web-ifc importieren (tests/ifcBundleGrenze.test.ts).
import * as W from 'web-ifc'
import wasmUrl from 'web-ifc/web-ifc.wasm?url'
import type { IfcApiTeil } from './ifcGebaeude'
import { leseIfcHuelle } from './ifcHuelle'

self.onmessage = async (e: MessageEvent<{ daten: ArrayBuffer }>) => {
  try {
    const a = new W.IfcAPI()
    // Einzelner Thread wie in ifcLaden.ts: kein SharedArrayBuffer ohne COOP/COEP.
    await a.Init(() => wasmUrl, true)
    const huelle = await leseIfcHuelle(a as unknown as IfcApiTeil, W, new Uint8Array(e.data.daten))
    const transfer = huelle.teile.flatMap((t) => [t.positionen.buffer, t.indizes.buffer]) as ArrayBuffer[]
    self.postMessage({ ok: true, huelle }, { transfer })
  } catch (err) {
    self.postMessage({ ok: false, fehler: String((err as Error)?.message ?? err) })
  }
}
