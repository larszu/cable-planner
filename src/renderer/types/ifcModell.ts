/**
 * #1357 — das IFC-Modell des Architekten, VERKNUEPFT (nicht im Projekt).
 * Abschrift von `src/main/services/ifcModelStore.ts`; dort steht, warum.
 */
export interface IfcModellVerweis {
  /** Dateiname, zum Anzeigen. */
  datei: string
  /** Relativ zur Projektdatei, mit `/`; absolut nur, solange das Projekt noch keinen Ort hatte. */
  pfad: string
  bytes: number
}

export type IfcModellAblehnung =
  | 'not-ifc'
  | 'missing'
  | 'too-large'
  | 'no-project-path'
  | 'not-a-file'
  | 'unsupported-type'
  | 'unreadable'
  | 'outside-project'

export type IfcModellErgebnis = { ok: true; verweis: IfcModellVerweis } | { ok: false; reason: IfcModellAblehnung }
