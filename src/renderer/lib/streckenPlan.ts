// #1466 — Genordete Lagepläne mit linearen WGS84-Achsen (EPSG:4326).
// Der Bildausschnitt ist lokal. Im Gebäude stehen nur die Wegpunkte.
export interface GeoPunkt { lat: number; lon: number }
export interface Ausschnitt { nord: number; sued: number; west: number; ost: number }

export function grad(text: string, grenze: 90 | 180): number | undefined {
  const wert = text.trim().replace(',', '.')
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(wert)) return undefined
  const n = Number(wert)
  return Math.abs(n) <= grenze ? n : undefined
}

export function planGrenzen(felder: Record<keyof Ausschnitt, string>): Ausschnitt | undefined {
  const nord = grad(felder.nord, 90)
  const sued = grad(felder.sued, 90)
  const west = grad(felder.west, 180)
  const ost = grad(felder.ost, 180)
  if (nord === undefined || sued === undefined || west === undefined || ost === undefined ||
      nord <= sued || ost <= west || ost - west > 180) return undefined
  return { nord, sued, west, ost }
}

export function punktAufPlan(a: Ausschnitt, p: GeoPunkt) {
  return { x: (p.lon - a.west) / (a.ost - a.west), y: (a.nord - p.lat) / (a.nord - a.sued) }
}

export function planZuGeo(a: Ausschnitt, x: number, y: number): GeoPunkt {
  const anteil = (v: number) => Math.max(0, Math.min(1, v))
  return { lat: a.nord - anteil(y) * (a.nord - a.sued), lon: a.west + anteil(x) * (a.ost - a.west) }
}

export function geoPunkt(p: unknown): p is GeoPunkt {
  if (!p || typeof p !== 'object') return false
  const { lat, lon } = p as Partial<GeoPunkt>
  return typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lon === 'number' && Math.abs(lon) <= 180
}
