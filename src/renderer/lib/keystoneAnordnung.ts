// #1465 — Keystone-Module einer Patchblende in 2D anordnen, serienweise
// beschriften und die Anordnung pruefen (die 3D-Ansicht zeichnet die Stecker
// aus denselben panelPosX/Y). Baut auf portRaster auf; REIN.
import type { Port } from '../types/equipment'
import { portsImRaster, rasterFuer, type PortRaster } from './portRaster'

/** Serien-Etikett: Praefix + laufende Nummer ab `start`. */
export const serienLabel = (prefix: string, start: number, index: number): string => `${prefix}${start + index}`

/** Raster fuer `anzahl` Module; ohne Spaltenangabe eine Reihe (19"-Standard). */
export const keystoneRaster = (anzahl: number, spalten?: number): PortRaster =>
  rasterFuer(anzahl, { spalten: spalten && spalten > 0 ? spalten : Math.max(1, anzahl) })

export const keystoneAnordnen = <P extends Port>(ports: readonly P[], spalten?: number): P[] =>
  portsImRaster(ports, keystoneRaster(ports.length, spalten))

/** Hinweise (kein Sperren): doppelte Etiketten, gleiche oder ausserhalb liegende Positionen. */
export function keystonePruefung(ports: readonly Pick<Port, 'name' | 'panelPosX' | 'panelPosY'>[]): string[] {
  const out: string[] = []
  const namen = new Set<string>()
  const orte = new Set<string>()
  for (const p of ports) {
    if (namen.has(p.name)) out.push(`duplicate label: ${p.name}`)
    namen.add(p.name)
    const x = p.panelPosX
    const y = p.panelPosY
    if (x === undefined || y === undefined) continue
    if (x < 0 || x > 1 || y < 0 || y > 1) out.push(`outside the plate: ${p.name}`)
    const k = `${Math.round(x * 1000)}/${Math.round(y * 1000)}`
    if (orte.has(k)) out.push(`same position: ${p.name}`)
    orte.add(k)
  }
  return out
}
