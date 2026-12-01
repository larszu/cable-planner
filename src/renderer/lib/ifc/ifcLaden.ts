// #1352 — web-ifc lazy laden, samt `.wasm` aus dem Bundle.
//
// NUR per `import()` erreichbar (tests/ifcBundleGrenze.test.ts): web-ifc
// sind ~6 MB JavaScript und 1,6 MB WASM; im Haupt-Chunk laegen sie bei
// jedem Start, auch bei allen, die nie ein IFC oeffnen.
//
// Die `.wasm` kommt wie bei zxing (lib/barcodeScanner.ts) ueber einen
// `?url`-Import: web-ifc saehe sie sonst neben seinem Skript, wo sie im
// Bundle nicht liegt — und offline gibt es keinen zweiten Versuch.
import wasmUrl from 'web-ifc/web-ifc.wasm?url'
import { leseIfcGebaeude, type IfcApiTeil, type IfcGebaeude } from './ifcGebaeude'

let api: Promise<{ api: IfcApiTeil; typen: { IFCSPACE: number; IFCPROJECT: number } }> | null = null

const laden = async () => {
  const w = await import('web-ifc')
  const a = new w.IfcAPI()
  // Einzelner Thread: die Mehrfaden-Variante braucht SharedArrayBuffer und
  // damit COOP/COEP-Header, die weder Electron-file:// noch Pages setzen.
  await a.Init(() => wasmUrl, true)
  return { api: a as unknown as IfcApiTeil, typen: { IFCSPACE: w.IFCSPACE, IFCPROJECT: w.IFCPROJECT } }
}

export async function ifcDateiLesen(daten: Uint8Array): Promise<IfcGebaeude> {
  api ??= laden().catch((e) => {
    api = null
    throw e
  })
  const { api: a, typen } = await api
  return leseIfcGebaeude(a, typen, daten)
}
