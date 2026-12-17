// ───────────────────────────────────────────────────────────────────────────
// glTF (GLB) der Zoomsicht (#1411): Raeume als durchscheinende Kasten,
// Raumobjekte als Quader nach Rolle gefaerbt. Fuer die AR-Begleitseite
// (`<model-viewer>`) und jeden Betrachter, der glTF kann.
//
// REIN, ohne three.js: ein Einheitswuerfel, je Objekt ein Knoten mit
// Skalierung, Drehung (Hochachse) und Lage. Koordinaten wie `zoomSicht`:
// Meter, y oben, das ist auch die Achsenlage von glTF.
// USDZ ist nicht dabei: iOS-AR ist laut Konzept zurueckgestellt.
// ───────────────────────────────────────────────────────────────────────────
import type { HausSzeneRaum } from '../haus/hausSzene'
import type { ZoomObjekt } from './zoomSicht'

const FARBEN: Record<ZoomObjekt['rolle'], [number, number, number]> = {
  traeger: [0.655, 0.545, 0.98], verbindung: [0.96, 0.62, 0.043], last: [0.204, 0.827, 0.6], frei: [0.58, 0.64, 0.72],
}

// Einheitswuerfel: 6 Seiten, je 4 Ecken (Normalen pro Seite), 12 Dreiecke.
const SEITEN: Array<{ n: [number, number, number]; ecken: Array<[number, number, number]> }> = [
  { n: [1, 0, 0], ecken: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
  { n: [-1, 0, 0], ecken: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
  { n: [0, 1, 0], ecken: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
  { n: [0, -1, 0], ecken: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
  { n: [0, 0, 1], ecken: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, -1], ecken: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
]

const wuerfel = () => {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  SEITEN.forEach((s, i) => {
    for (const e of s.ecken) { pos.push(...e); nor.push(...s.n) }
    const b = i * 4
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  })
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint16Array(idx) }
}

const auf4 = (n: number) => (n + 3) & ~3

export interface GlbEingabe {
  raeume?: readonly HausSzeneRaum[]
  objekte: readonly ZoomObjekt[]
}

/** Die Szene als GLB. Leere Eingabe ergibt eine gueltige, leere Szene. */
export function glbVonSicht(e: GlbEingabe): Uint8Array {
  const w = wuerfel()
  const bin = new Uint8Array(auf4(w.pos.byteLength) + auf4(w.nor.byteLength) + auf4(w.idx.byteLength))
  bin.set(new Uint8Array(w.pos.buffer), 0)
  bin.set(new Uint8Array(w.nor.buffer), auf4(w.pos.byteLength))
  bin.set(new Uint8Array(w.idx.buffer), auf4(w.pos.byteLength) + auf4(w.nor.byteLength))

  const materialien: unknown[] = [
    ...(['traeger', 'verbindung', 'last', 'frei'] as const).map((r) => ({
      name: r, pbrMetallicRoughness: { baseColorFactor: [...FARBEN[r], 1], metallicFactor: 0, roughnessFactor: 0.8 },
    })),
    { name: 'raum', alphaMode: 'BLEND', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.22, 0.74, 0.97, 0.16], metallicFactor: 0, roughnessFactor: 1 } },
  ]
  const meshes = [0, 1, 2, 3, 4].map((m) => ({
    primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: m }],
  }))
  const rolleMesh: Record<ZoomObjekt['rolle'], number> = { traeger: 0, verbindung: 1, last: 2, frei: 3 }
  const knoten: unknown[] = []
  for (const r of e.raeume ?? []) {
    knoten.push({
      name: r.name, mesh: 4,
      scale: [r.breite, r.hoehe, r.tiefe],
      translation: [r.x + r.breite / 2, r.y + r.hoehe / 2, r.z + r.tiefe / 2],
    })
  }
  for (const o of e.objekte) {
    const a = (-o.drehungDeg * Math.PI) / 360 // halber Winkel, Drehung um Y
    knoten.push({
      name: o.name, mesh: rolleMesh[o.rolle],
      scale: o.groesse.map((g) => Math.max(g, 0.01)),
      translation: o.mitte,
      ...(o.drehungDeg ? { rotation: [0, Math.sin(a), 0, Math.cos(a)] } : {}),
    })
  }
  const json = {
    asset: { version: '2.0', generator: 'cable-planner' },
    scene: 0,
    scenes: [{ nodes: knoten.map((_, i) => i) }],
    nodes: knoten, meshes, materials: materialien,
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: w.pos.byteLength, target: 34962 },
      { buffer: 0, byteOffset: auf4(w.pos.byteLength), byteLength: w.nor.byteLength, target: 34962 },
      { buffer: 0, byteOffset: auf4(w.pos.byteLength) + auf4(w.nor.byteLength), byteLength: w.idx.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
  }
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json))
  const jsonLen = auf4(jsonBytes.byteLength)
  const gesamt = 12 + 8 + jsonLen + 8 + bin.byteLength
  const aus = new Uint8Array(gesamt)
  const v = new DataView(aus.buffer)
  v.setUint32(0, 0x46546c67, true) // "glTF"
  v.setUint32(4, 2, true)
  v.setUint32(8, gesamt, true)
  v.setUint32(12, jsonLen, true)
  v.setUint32(16, 0x4e4f534a, true) // "JSON"
  aus.set(jsonBytes, 20)
  aus.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonLen)
  const b0 = 20 + jsonLen
  v.setUint32(b0, bin.byteLength, true)
  v.setUint32(b0 + 4, 0x004e4942, true) // "BIN\0"
  aus.set(bin, b0 + 8)
  return aus
}

/** Die JSON-Kopf eines GLB lesen (fuer Tests und Plausibilitaet). */
export function glbJson(glb: Uint8Array): { nodes: Array<{ name?: string; scale?: number[]; translation?: number[] }> } & Record<string, unknown> {
  const v = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const len = v.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + len)))
}
