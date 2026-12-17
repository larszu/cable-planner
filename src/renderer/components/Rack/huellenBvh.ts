/**
 * #1410 — Suchbaum (three-mesh-bvh, MIT) fuer die IFC-Huelle: der Strahl
 * trifft ein Netz mit vielen Dreiecken ohne alle zu pruefen, und der Treffer
 * kann auf Ecke/Kante einrasten. Unter `Rack/`, weil es three.js braucht;
 * erreicht nur aus der lazy geladenen `IfcHuelle3D`.
 */
import { Vector3, type BufferGeometry, type Mesh } from 'three'
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'
import { BVH_MAX_DREIECKE, snapAufDreieck, type SnapErgebnis } from '../../lib/huellenSnap'

/** Baut den Suchbaum, wenn das Netz klein genug ist; sonst bleibt es beim normalen Raycast. */
export function bvhBauen(g: BufferGeometry): boolean {
  if (g.boundsTree) return true
  const n = g.index ? g.index.count / 3 : g.getAttribute('position').count / 3
  if (n > BVH_MAX_DREIECKE) return false
  g.boundsTree = new MeshBVH(g)
  return true
}

export const schnellerRaycast = acceleratedRaycast

/** Treffer (Dreieck a, b, c im Netz) in Szenenkoordinaten einrasten lassen. */
export function treffSnap(netz: Mesh, face: { a: number; b: number; c: number }, punkt: Vector3): SnapErgebnis {
  const pos = netz.geometry.getAttribute('position')
  netz.updateMatrixWorld()
  const ecke = (i: number): [number, number, number] => {
    const v = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(netz.matrixWorld)
    return [v.x, v.y, v.z]
  }
  return snapAufDreieck([punkt.x, punkt.y, punkt.z], [ecke(face.a), ecke(face.b), ecke(face.c)])
}
