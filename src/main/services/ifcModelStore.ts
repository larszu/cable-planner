/**
 * `ifcModel:*` — das IFC-Modell des Architekten als Huelle im Gebaeude 3D (#1357).
 *
 * VERKNUEPFT, NICHT KOPIERT (Entscheidung 01.12.2026). Ein Architektenmodell
 * hat 20 bis 500 MB und wird vom Architekten weitergeschrieben; eine Kopie im
 * Projekt waere am naechsten Tag veraltet und machte jede Sicherung schwer.
 * Das Projekt fuehrt deshalb nur den Pfad, RELATIV zur Projektdatei — so
 * ueberlebt er das Verschieben des ganzen Projektordners und den Wechsel
 * zwischen Rechnern mit gleicher Ordnerstruktur. Wer das Projekt ohne das
 * Modell weitergibt, packt es vorher ein (`packModel`): dann liegt eine Kopie
 * in `Modelle/` neben dem Projekt und der Pfad zeigt dorthin.
 *
 * Gelesen wird nur eine Datei mit Endung `.ifc`, und nur ihr Inhalt geht an
 * den Renderer (als Bytes zum Zeichnen) — ausgefuehrt wird nichts. Der Pfad
 * darf ausserhalb des Projektordners liegen (`../Architekt/Modell.ifc`): das
 * ist der Normalfall eines verknuepften Modells, nicht der Ausnahmefall.
 */
import { stat, readFile } from 'node:fs/promises'
import path from 'node:path'
import { dateiAblegen, type AblageAblehnung, type AblageRegel } from '../util/projektAblage.js'

/** Mehr geht nicht sinnvoll ueber IPC und in den WASM-Speicher des Lesers. */
export const IFC_MAX_BYTES = 500 * 1024 * 1024

export const IFC_MODELL_DIR = 'Modelle'

/** Abschrift in `src/renderer/types/ifcModell.ts`. */
export interface IfcModellVerweis {
  datei: string
  /** Relativ zur Projektdatei mit `/`; absolut nur, solange das Projekt noch keinen Ort hat. */
  pfad: string
  bytes: number
}

export type IfcModellAblehnung = 'not-ifc' | 'missing' | 'too-large' | AblageAblehnung

const istIfc = (p: string) => path.extname(p).toLowerCase() === '.ifc'

/** `pfad` wie gespeichert — relativ zur Projektdatei, mit `/` getrennt. */
export const verweisPfad = (projectPath: string | undefined, abs: string): string => {
  if (!projectPath) return abs
  const rel = path.relative(path.dirname(path.resolve(projectPath)), abs)
  // Anderes Laufwerk unter Windows: es gibt keinen relativen Weg.
  return path.isAbsolute(rel) ? abs : rel.split(path.sep).join('/')
}

/** Der absolute Ort eines gespeicherten Pfads. */
export const modellOrt = (projectPath: string | undefined, pfad: string): string | null => {
  if (path.isAbsolute(pfad)) return path.resolve(pfad)
  if (!projectPath) return null
  return path.resolve(path.dirname(path.resolve(projectPath)), ...pfad.split('/'))
}

const pruefen = async (abs: string): Promise<{ ok: true; bytes: number } | { ok: false; reason: IfcModellAblehnung }> => {
  if (!istIfc(abs)) return { ok: false, reason: 'not-ifc' }
  const s = await stat(abs).catch(() => null)
  if (!s?.isFile()) return { ok: false, reason: 'missing' }
  if (s.size > IFC_MAX_BYTES) return { ok: false, reason: 'too-large' }
  return { ok: true, bytes: s.size }
}

export const linkModel = async (
  projectPath: string | undefined,
  absPath: string,
): Promise<{ ok: true; verweis: IfcModellVerweis } | { ok: false; reason: IfcModellAblehnung }> => {
  const abs = path.resolve(absPath)
  const p = await pruefen(abs)
  if (!p.ok) return p
  return { ok: true, verweis: { datei: path.basename(abs), pfad: verweisPfad(projectPath, abs), bytes: p.bytes } }
}

export const readModel = async (
  projectPath: string | undefined,
  pfad: string,
): Promise<{ ok: true; daten: Uint8Array; verweis: IfcModellVerweis } | { ok: false; reason: IfcModellAblehnung }> => {
  const abs = modellOrt(projectPath, pfad)
  if (!abs) return { ok: false, reason: 'missing' }
  const p = await pruefen(abs)
  if (!p.ok) return p
  const daten = new Uint8Array(await readFile(abs))
  // Ein absolut gespeicherter Pfad (verknuepft, bevor das Projekt gespeichert
  // war) kommt relativ zurueck; der Renderer uebernimmt ihn.
  return { ok: true, daten, verweis: { datei: path.basename(abs), pfad: verweisPfad(projectPath, abs), bytes: p.bytes } }
}

const REGEL: AblageRegel = {
  ordner: IFC_MODELL_DIR,
  erlaubt: { '.ifc': 'application/x-step' },
  maxBytes: IFC_MAX_BYTES,
  ersatzName: 'modell.ifc',
}

/** Eine Kopie des Modells in `Modelle/` neben das Projekt; der Verweis zeigt danach dorthin. */
export const packModel = async (
  projectPath: string | undefined,
  pfad: string,
  now: string,
): Promise<{ ok: true; verweis: IfcModellVerweis } | { ok: false; reason: IfcModellAblehnung }> => {
  if (!projectPath) return { ok: false, reason: 'no-project-path' }
  const abs = modellOrt(projectPath, pfad)
  if (!abs) return { ok: false, reason: 'missing' }
  const p = await pruefen(abs)
  if (!p.ok) return p
  const r = await dateiAblegen(projectPath, abs, now, REGEL)
  if (!r.ok) return r
  return { ok: true, verweis: { datei: path.basename(abs), pfad: r.datei.storedAs, bytes: r.datei.bytes } }
}
