// Einrasten von Stuetzpunkten auf der IFC-Huelle (#1410). Rein und ohne
// three.js: ein Treffpunkt auf einem Dreieck rastet auf die naechste Ecke,
// sonst auf die naechste Kante ein, sofern sie innerhalb der Toleranz liegt;
// sonst bleibt der Treffpunkt. Ein Vorschlag der Sicht, nie Pflicht.
export type V3 = readonly [number, number, number]

/** Toleranz in Metern, in der eingerastet wird. */
export const SNAP_TOLERANZ_M = 0.15

export type SnapArt = 'ecke' | 'kante' | 'flaeche'

export interface SnapErgebnis {
  punkt: [number, number, number]
  art: SnapArt
}

const sub = (a: V3, b: V3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const abstand = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Naechster Punkt auf der Strecke a-b. */
export function naechsterAufStrecke(p: V3, a: V3, b: V3): [number, number, number] {
  const ab = sub(b, a)
  const len2 = dot(ab, ab)
  const t = len2 < 1e-18 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2))
  return [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]
}

/** Treffpunkt `p` auf dem Dreieck `d` einrasten lassen. */
export function snapAufDreieck(p: V3, d: readonly [V3, V3, V3], toleranz = SNAP_TOLERANZ_M): SnapErgebnis {
  let ecke: V3 | undefined
  let eckeAbstand = toleranz
  for (const v of d) {
    const a = abstand(p, v)
    if (a <= eckeAbstand) { ecke = v; eckeAbstand = a }
  }
  if (ecke) return { punkt: [ecke[0], ecke[1], ecke[2]], art: 'ecke' }
  let kante: [number, number, number] | undefined
  let kanteAbstand = toleranz
  for (let i = 0; i < 3; i++) {
    const q = naechsterAufStrecke(p, d[i]!, d[(i + 1) % 3]!)
    const a = abstand(p, q)
    if (a <= kanteAbstand) { kante = q; kanteAbstand = a }
  }
  if (kante) return { punkt: kante, art: 'kante' }
  return { punkt: [p[0], p[1], p[2]], art: 'flaeche' }
}

/** Ab dieser Dreieckszahl wird kein Suchbaum gebaut (Aufbau bliebe im Hauptthread spuerbar). */
export const BVH_MAX_DREIECKE = 600_000
