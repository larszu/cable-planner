export interface LocationFrame {
  id: string
  name: string
  x: number
  y: number
  width: number
  height: number
  color: string // hex colour for border / title accent
  /** Optional floor / level (e.g. "EG", "1.OG", "Basement").
   *  #911 — der NAME einer Etage aus `project.floors`; dort stehen Reihenfolge
   *  und Hoehe. Ein Name ohne Eintrag dort wird beim Laden nachgetragen. */
  floor?: string
  /** #952 — Raumnummer (z. B. "2.14"), frei, getrennt vom Namen. */
  roomNumber?: string
  /** Vorbelegung für neue Kabel mit Quelle in diesem Rahmen. */
  kabelVorgabe?: { specId?: string; kabelwegId?: string; reserveProzent?: number }
  /** #952 — Postanschrift. Ist sie gesetzt, zeigt der Inspektor eine OSM-Karte. */
  address?: string
  /** #952 — aufgeloeste Koordinaten zu `address` (siehe `lib/standortKarte.ts`). */
  geo?: { lat: number; lon: number; for: string }
  /** #1463 — Aufbautag der Zone (ISO-Datum), fuer die Packliste je Aufbauabschnitt. */
  aufbautag?: string
  /** #1463 — Veranstaltungstag der Zone (ISO-Datum). */
  veranstaltungstag?: string
  /** #1463 — Job-ID der Zone; fehlt sie, gilt die Projektnummer. */
  jobId?: string
  /** Free-form notes about the location. */
  notes?: string
  /** When true, dragging the frame also moves contained equipment (group drag). Defaults to false. */
  moveContents?: boolean
  /** v7.9.67 / #178 — When true the frame can't be dragged or resized.
   *  Per-frame opt-in via Rechtsklick → "Position sperren". */
  positionLocked?: boolean
  /**
   * Der Rahmen ist ein Steigschacht (senkrechte Trasse), kein Raum. Die
   * 3D-Ansicht zeichnet ihn durch alle Etagen, und Kabel zwischen Etagen
   * laufen durch den naechstgelegenen statt als Luftlinie.
   */
  steigschacht?: boolean
  /**
   * #1352 — GlobalId des `IfcSpace`, aus dem der Rahmen importiert wurde.
   * Verhindert Dubletten beim erneuten Import und ist der Bezug fuer
   * BCF-Punkte (#1356).
   */
  ifcGuid?: string
  /**
   * #1356 — Grundflaeche des Raums im IFC-Modell, in Metern und in den
   * Achsen des Modells (Z oben, Y nach Norden). Damit laesst sich eine Stelle
   * im Rahmen zurueck in Modellkoordinaten rechnen — fuer die Kamera eines
   * BCF-Punkts, die BIMcollab sonst irgendwo hinstellt. Der Rahmen auf dem
   * Canvas darf sich danach verschieben oder strecken: gerechnet wird
   * relativ zu seinen Kanten.
   */
  ifcBox?: { minX: number; maxX: number; minY: number; maxY: number }
  /**
   * #1359 — Waende des Rahmens mit Fenstern, als Seite auf dem Plan. Grundlage
   * fuer die Frage, wann Sonne auf eine LED-Wand oder in eine Kamera faellt
   * (`lib/sonnenBlendung.ts`), solange die IFC-Huelle (#1357) keine echten
   * Fensterflaechen liefert.
   */
  fenster?: FensterSeite[]
}

/** #1359 — eine Wand des Rahmens, wie sie auf dem Plan liegt. */
export type FensterSeite = 'oben' | 'rechts' | 'unten' | 'links'
export const FENSTER_SEITEN: readonly FensterSeite[] = ['oben', 'rechts', 'unten', 'links']

/**
 * #911 — eine Etage des Projekts.
 *
 * Der Name ist der Schluessel: die Rahmen tragen ihn in `floor`, und das
 * bleibt so, weil Viewer, Mobil-Ansicht, Asset-Register und die Live-
 * Kollaboration (die nur Rahmen abgleicht) ihn dort lesen. Die Liste fuegt
 * hinzu, was ein Freitext nicht kann: eine Reihenfolge (von unten nach oben
 * = Reihenfolge in `project.floors`) und eine Hoehe. Ein Tippfehler ist
 * damit keine neue Etage mehr, sondern eine Auswahl.
 */
export interface Floor {
  name: string
  /** Fussbodenhoehe ueber dem Bezugspunkt in Metern, wenn bekannt. Fehlt sie,
   *  ist sie nicht angegeben — nicht 0. */
  elevationM?: number
}
