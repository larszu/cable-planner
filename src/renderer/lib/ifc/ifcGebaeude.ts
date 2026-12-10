// #1352 — Etagen und Raeume aus einem IFC-Modell (BIM des Architekten).
//
// Gelesen wird mit `web-ifc` (That Open Company, MPL-2.0), unveraendert
// eingebunden. Diese Datei kennt die Bibliothek nur als Parameter: der
// Browser-Weg (`ifcLaden.ts`) laedt sie lazy samt `.wasm`, der Test nimmt
// den Node-Build. So liegt web-ifc nie im Haupt-Chunk.
//
// WAS UEBERNOMMEN WIRD, UND WAS NICHT. Fuer AV-Planung zaehlt der Raum als
// Kasten auf seiner Etage: `IfcBuildingStorey` → Etage mit Hoehe,
// `IfcSpace` → Rahmen mit Name, Raumnummer und Grundflaeche. Waende, Decken,
// Moebel bleiben im Modell (Huelle: #1357). Ein Raum ohne Geometrie wird
// nicht geraten, sondern genannt.
//
// KOORDINATEN. web-ifc liefert die Geometrie in Metern (Einheitenfaktor
// angewandt) und Y-oben, wie three.js; die Grundflaeche ist also x/z, und
// IFC-Norden (+Y) zeigt nach -z — auf dem Canvas nach oben. Die
// Storey-Hoehe (`Elevation`) ist dagegen ein Rohwert in der Laengeneinheit
// des Projekts und wird hier selbst umgerechnet.

export interface IfcEtage {
  name: string
  /** Fussbodenhoehe in m; fehlt, wenn das Modell keine angibt. */
  elevationM?: number
  guid?: string
}

export interface IfcRaum {
  name: string
  roomNumber?: string
  /** Name der Etage (`IfcEtage.name`); fehlt bei einem Raum ausserhalb jeder Etage. */
  etage?: string
  guid?: string
  /** Grundflaeche als Huellrechteck in m, Draufsicht (x nach rechts, z nach unten). */
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface IfcGebaeude {
  schema: string
  etagen: IfcEtage[]
  raeume: IfcRaum[]
  /** Namen der Raeume, die keine Geometrie haben und deshalb fehlen. */
  ohneGeometrie: string[]
}

/** Der Teil der web-ifc-API, der hier gebraucht wird. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface IfcApiTeil {
  OpenModel(data: Uint8Array, settings?: { CIRCLE_SEGMENTS?: number; COORDINATE_TO_ORIGIN?: boolean }): number
  CloseModel(id: number): void
  GetModelSchema(id: number): string
  GetLine(id: number, expressId: number): any
  GetLineIDsWithType(id: number, type: number): { size(): number; get(i: number): number }
  GetGeometry(id: number, geometryExpressId: number): any
  GetVertexArray(ptr: number, size: number): Float32Array
  GetIndexArray(ptr: number, size: number): Uint32Array
  StreamAllMeshesWithTypes(id: number, types: number[], cb: (mesh: any) => void): void
  properties: { getSpatialStructure(id: number): Promise<IfcKnoten> }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface IfcKnoten {
  expressID: number
  type: string
  children: IfcKnoten[]
}

/** Die Typ-Konstanten aus web-ifc, die hier gebraucht werden. */
export interface IfcTypen {
  IFCSPACE: number
  IFCPROJECT: number
}

export class IfcLeseFehler extends Error {}

const text = (v: unknown): string | undefined => {
  const s = (v as { value?: unknown } | null | undefined)?.value
  return typeof s === 'string' && s.trim() ? s.trim() : undefined
}
const zahl = (v: unknown): number | undefined => {
  const n = (v as { value?: unknown } | null | undefined)?.value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

const SI_PRAEFIX: Record<string, number> = { MILLI: 0.001, CENTI: 0.01, DECI: 0.1, KILO: 1000 }
const ZOLL_FUSS: Record<string, number> = { FOOT: 0.3048, INCH: 0.0254 }

/**
 * Meter je Laengeneinheit des Projekts (`IfcProject.UnitsInContext`). Ohne
 * Angabe 1 — das schreibt IFC fuer diesen Fall vor (SI-Grundeinheit).
 */
export function meterJeEinheit(api: IfcApiTeil, id: number, typen: Pick<IfcTypen, 'IFCPROJECT'>): number {
  const projekte = api.GetLineIDsWithType(id, typen.IFCPROJECT)
  if (projekte.size() === 0) return 1
  const projekt = api.GetLine(id, projekte.get(0))
  const zuweisung = projekt?.UnitsInContext?.value ? api.GetLine(id, projekt.UnitsInContext.value) : null
  for (const ref of zuweisung?.Units ?? []) {
    const einheit = api.GetLine(id, ref.value)
    if (einheit?.UnitType?.value !== 'LENGTHUNIT') continue
    if (einheit.Prefix !== undefined || einheit.Name?.value === 'METRE') {
      return einheit.Prefix?.value ? (SI_PRAEFIX[einheit.Prefix.value] ?? 1) : 1
    }
    // IfcConversionBasedUnit: Fuss/Zoll nach Namen, sonst ueber den Faktor.
    const name = String(einheit.Name?.value ?? '').toUpperCase()
    if (ZOLL_FUSS[name]) return ZOLL_FUSS[name]
    const faktor = einheit.ConversionFactor?.value ? api.GetLine(id, einheit.ConversionFactor.value) : null
    const wert = faktor?.ValueComponent?.value
    if (typeof wert === 'number' && wert > 0) return wert
  }
  return 1
}

/**
 * Etagen in Modell-Reihenfolge, und zu jedem Raum seine Etage. Ein Raum
 * gehoert zur naechsten Etage ueber ihm im Raumbaum (IfcRelAggregates).
 */
function raumbaum(wurzel: IfcKnoten): { storeys: number[]; etageVonRaum: Map<number, number> } {
  const storeys: number[] = []
  const etageVonRaum = new Map<number, number>()
  const gehe = (k: IfcKnoten, etage: number | undefined) => {
    const typ = k.type.toUpperCase()
    let hier = etage
    if (typ === 'IFCBUILDINGSTOREY') {
      storeys.push(k.expressID)
      hier = k.expressID
    } else if (typ === 'IFCSPACE' && hier !== undefined && !etageVonRaum.has(k.expressID)) {
      etageVonRaum.set(k.expressID, hier)
    }
    for (const c of k.children) gehe(c, hier)
  }
  gehe(wurzel, undefined)
  return { storeys, etageVonRaum }
}

/** Huellrechteck eines Raums in der Draufsicht, in m (Weltkoordinaten). */
function grundflaeche(api: IfcApiTeil, id: number, mesh: { geometries: { size(): number; get(i: number): { geometryExpressID: number; flatTransformation: number[] } } }) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < mesh.geometries.size(); i++) {
    const pg = mesh.geometries.get(i)
    const geo = api.GetGeometry(id, pg.geometryExpressID)
    const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize())
    const m = pg.flatTransformation
    // Je Ecke 6 Werte: Position und Normale.
    for (let k = 0; k + 2 < v.length; k += 6) {
      const x = m[0] * v[k] + m[4] * v[k + 1] + m[8] * v[k + 2] + m[12]
      const z = m[2] * v[k] + m[6] * v[k + 1] + m[10] * v[k + 2] + m[14]
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    geo.delete?.()
  }
  return Number.isFinite(minX) && maxX - minX > 1e-3 && maxZ - minZ > 1e-3 ? { minX, maxX, minZ, maxZ } : null
}

/**
 * Etagen mit Namen und Hoehe in m. Raumimport (#1352) und Huelle (#1357)
 * benennen sie hier gemeinsam: der Name ist der Schluessel, ueber den die
 * Huelle ihre Etage im Projekt findet.
 */
export function etagenBenennen(api: IfcApiTeil, id: number, storeys: readonly number[], meter: number) {
  const etagenNamen = new Map<number, string>()
  const etagen: IfcEtage[] = []
  const vergeben = new Set<string>()
  for (const sid of storeys) {
    const s = api.GetLine(id, sid)
    // Zwei Geschosse gleichen Namens (zwei Gebaeude auf einem Gelaende)
    // waeren hier eine Etage — der Etagenname ist der Schluessel (#911).
    // Sie bekommen deshalb eine laufende Nummer statt zu verschmelzen.
    let name = text(s?.Name) ?? text(s?.LongName) ?? `Storey ${etagen.length + 1}`
    for (let n = 2; vergeben.has(name.toLowerCase()); n++) name = `${text(s?.Name) ?? 'Storey'} (${n})`
    vergeben.add(name.toLowerCase())
    etagenNamen.set(sid, name)
    const hoehe = zahl(s?.Elevation)
    etagen.push({
      name,
      ...(hoehe !== undefined ? { elevationM: Math.round(hoehe * meter * 1000) / 1000 } : {}),
      ...(text(s?.GlobalId) ? { guid: text(s?.GlobalId) } : {}),
    })
  }

  return { etagen, etagenNamen }
}

export async function leseIfcGebaeude(api: IfcApiTeil, typen: IfcTypen, daten: Uint8Array): Promise<IfcGebaeude> {
  const id = api.OpenModel(daten)
  if (id < 0) throw new IfcLeseFehler('open')
  try {
    const schema = api.GetModelSchema(id)
    const meter = meterJeEinheit(api, id, typen)
    const { storeys, etageVonRaum } = raumbaum(await api.properties.getSpatialStructure(id))

    const { etagen, etagenNamen } = etagenBenennen(api, id, storeys, meter)

    const raeume: IfcRaum[] = []
    const mitGeometrie = new Set<number>()
    api.StreamAllMeshesWithTypes(id, [typen.IFCSPACE], (mesh) => {
      const flaeche = grundflaeche(api, id, mesh)
      if (!flaeche) return
      mitGeometrie.add(mesh.expressID)
      const r = api.GetLine(id, mesh.expressID)
      // Revit und Archicad schreiben die Raumnummer in `Name` und den
      // Klartext in `LongName`. Fehlt der Klartext, ist `Name` der Name.
      const lang = text(r?.LongName)
      const kurz = text(r?.Name)
      const etage = etageVonRaum.get(mesh.expressID)
      raeume.push({
        name: lang ?? kurz ?? `Space ${raeume.length + 1}`,
        ...(lang && kurz && kurz !== lang ? { roomNumber: kurz } : {}),
        ...(etage !== undefined ? { etage: etagenNamen.get(etage) } : {}),
        ...(text(r?.GlobalId) ? { guid: text(r?.GlobalId) } : {}),
        ...flaeche,
      })
    })

    const alle = api.GetLineIDsWithType(id, typen.IFCSPACE)
    const ohneGeometrie: string[] = []
    for (let i = 0; i < alle.size(); i++) {
      const sid = alle.get(i)
      if (mitGeometrie.has(sid)) continue
      const r = api.GetLine(id, sid)
      ohneGeometrie.push(text(r?.LongName) ?? text(r?.Name) ?? `#${sid}`)
    }
    return { schema, etagen, raeume, ohneGeometrie }
  } finally {
    api.CloseModel(id)
  }
}
