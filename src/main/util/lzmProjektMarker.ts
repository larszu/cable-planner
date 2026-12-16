/**
 * Zentrale Projektnummer (`2026_NNN`, Softwareprojekte `S2026_NNN`; Altformat `P2026-NNN` bleibt lesbar) aus dem Marker `.lzm-projekt.json`.
 *
 * WARUM ES DAS GIBT: Die Nummer wird zentral vergeben (Nummern-API auf der
 * Q920) und steht im Marker im Projektordner. Der Plan soll sie tragen, damit
 * sich Planungsdatei, Resolve-Projekt, Rechnung und Ordner zuordnen lassen.
 * Der Plan liest nur den Marker, er braucht kein Netz und nie die API.
 *
 * Regeln: vom Ordner der Planungsdatei aufwaerts bis zur Wurzel suchen, der
 * naechste Marker gewinnt. Eine schon eingetragene Nummer wird nie
 * ueberschrieben (der Nutzer hat Vorrang). Kaputter oder fremder Marker:
 * ignorieren, nie werfen. Eingetragen wird ins vorhandene Feld
 * `metadata.projectNumber`, das Titelblock und Exporte schon tragen.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

export const MARKER_NAME = '.lzm-projekt.json'
const NUMMER = /^(?:S?\d{4}_\d{3,}|[PS]\d{4}-\d{3,})$/

/** Nummer aus dem naechsten Marker oberhalb von `filePath`, sonst null. */
export const findeProjektNummer = (filePath: string): string | null => {
  let dir = path.dirname(path.resolve(filePath))
  for (;;) {
    try {
      const marker = JSON.parse(readFileSync(path.join(dir, MARKER_NAME), 'utf-8')) as { nummer?: unknown }
      if (typeof marker.nummer === 'string' && NUMMER.test(marker.nummer)) return marker.nummer
    } catch {
      /* kein oder kaputter Marker in diesem Ordner: weiter nach oben */
    }
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

/**
 * Traegt die Nummer in `data.metadata.projectNumber` ein, wenn dort keine
 * steht. Gibt dieselbe Struktur zurueck (mutiert nicht, wenn nichts zu tun ist).
 */
export const mitProjektNummer = <T>(data: T, filePath: string): T => {
  if (!data || typeof data !== 'object') return data
  const meta = (data as { metadata?: { projectNumber?: unknown } }).metadata
  if (!meta || typeof meta !== 'object') return data
  if (typeof meta.projectNumber === 'string' && meta.projectNumber.trim() !== '') return data
  const nummer = findeProjektNummer(filePath)
  if (!nummer) return data
  return { ...data, metadata: { ...meta, projectNumber: nummer } }
}
