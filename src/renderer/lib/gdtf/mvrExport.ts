// ───────────────────────────────────────────────────────────────────────────
// MVR schreiben (#1410, Welle 5): die Raumobjekte des Plans als Szene fuer
// Lichtpult und Visualisierer (DIN SPEC 15801, MVR 1.6). Gegenstueck zu
// `mvr.ts` (lesen).
//
//  Traverse            -> Truss
//  Kettenzug, Dead Hang, Bridle -> Support (mit ChainLength in mm)
//  Objekt mit LED-Wand -> VideoScreen
//  alles andere        -> SceneObject
//
// Die Objekte stehen flach in EINER Ebene, mit Weltlage in Millimetern (die
// `raumSzene` hat die Traeger schon aufgeloest). Geometrien und Gewichte
// gehen nicht mit: MVR kennt fuer Truss/Support kein Gewicht, und ein Modell
// liefert der Plan nicht. Ids, die keine UUID sind, werden stabil zu einer
// UUID (v5) umgerechnet, damit zweimal Exportieren dieselben Ids ergibt.
// REIN: keine Uhr, kein Store.
// ───────────────────────────────────────────────────────────────────────────
import { strToU8, zipSync } from 'fflate'
import { v5 as uuidV5 } from 'uuid'
import type { RaumObjekt } from '../../types/raum'
import { raumSzene, type RaumSzene } from '../raumSzene'
import type { MvrArt } from './mvr'

/** Namensraum der abgeleiteten UUIDs (fest, damit der Export wiederholbar ist). */
const NAMENSRAUM = '3b6f1c1e-5a3d-4c36-9d62-0f6d3a0b8c11'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const mvrUuid = (id: string): string => (UUID.test(id) ? id.toLowerCase() : uuidV5(id, NAMENSRAUM))

export function mvrArtVon(o: RaumObjekt): MvrArt {
  if (o.typ === 'traverse') return 'Truss'
  if (o.typ === 'kettenzug' || o.typ === 'deadhang' || o.typ === 'bridle') return 'Support'
  if (o.ledWandId || o.typ === 'videowand') return 'VideoScreen'
  return 'SceneObject'
}

const xmlText = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const mm = (m: number) => String(Math.round(m * 1000))
const zahl = (n: number) => String(Number(n.toFixed(6)))

/** `{u}{v}{w}{o}`: Drehung um die Hochachse, Lage in mm. */
const matrix = (x: number, y: number, z: number, drehungDeg: number): string => {
  const a = (drehungDeg * Math.PI) / 180
  const c = zahl(Math.cos(a))
  const s = zahl(Math.sin(a))
  return `{${c},${s},0}{${zahl(-Number(s))},${c},0}{0,0,1}{${mm(x)},${mm(y)},${mm(z)}}`
}

export interface MvrExportOptionen {
  /** Name der Ebene; Voreinstellung „cable-planner“. */
  ebene?: string
  /** Name des erzeugenden Programms. */
  programm?: string
  version?: string
}

export function mvrXml(objekte: readonly RaumObjekt[], opt: MvrExportOptionen = {}, szene: RaumSzene = raumSzene(objekte)): string {
  const roh = new Map(objekte.map((o) => [o.id, o]))
  const knoten = szene.objekte.map((s) => {
    const o = roh.get(s.id)!
    const art = mvrArtVon(o)
    const zeilen = [
      `<${art} uuid="${mvrUuid(o.id)}" name="${xmlText(o.name)}">`,
      `<Matrix>${matrix(s.pos.x, s.pos.y, s.pos.z, o.drehungDeg ?? 0)}</Matrix>`,
      '<Geometries/>',
    ]
    if (art === 'Support' && s.kettenlaengeM !== undefined) zeilen.push(`<ChainLength>${mm(s.kettenlaengeM)}</ChainLength>`)
    zeilen.push(`</${art}>`)
    return zeilen.join('')
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<GeneralSceneDescription verMajor="1" verMinor="6">',
    `<UserData><Data provider="${xmlText(opt.programm ?? 'cable-planner')}" ver="${xmlText(opt.version ?? '1')}"/></UserData>`,
    '<Scene><Layers>',
    `<Layer uuid="${mvrUuid(`layer:${opt.ebene ?? 'cable-planner'}`)}" name="${xmlText(opt.ebene ?? 'cable-planner')}"><ChildList>`,
    ...knoten,
    '</ChildList></Layer>',
    '</Layers></Scene>',
    '</GeneralSceneDescription>',
  ].join('\n')
}

/** Die `.mvr`-Datei (ZIP mit `GeneralSceneDescription.xml`). */
export function mvrExport(objekte: readonly RaumObjekt[], opt: MvrExportOptionen = {}): Uint8Array {
  return zipSync({ 'GeneralSceneDescription.xml': strToU8(mvrXml(objekte, opt)) })
}
