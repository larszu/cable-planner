// ───────────────────────────────────────────────────────────────────────────
// #1356 — Maengel und Notizen am Ort.
//
// Ein Punkt im Gebaeude: „Bodentank 2.14 fehlt", „Leerrohr zu klein",
// „Netzwerkdose hinter dem Schrank". Er zeigt AUF etwas, wie ein Foto
// (`FotoZiel`): ein Geraet, ein Kabel, einen Raum oder eine Stelle im Plan.
// Dieselbe Form und kein zweites Zielmodell — wer Fotos zuordnen kann, kann
// Notizen zuordnen. Die Fotos einer Notiz zeigen ihrerseits auf sie
// (`FotoZiel.notizId`); die Bilddaten liegen also nur einmal im Plan.
//
// Alles ausser der Id ist freiwillig. Eine Notiz ohne Titel ist eine
// Stecknadel mit Foto, und auch die ist vor Ort mehr wert als keine.
//
// AUSTAUSCH. Architekt und Bauleitung arbeiten mit BCF (BIMcollab, Dalux,
// Solibri). Die Id ist deshalb eine UUID in Kleinschreibung — genau die Form
// einer BCF-Topic-Guid, damit derselbe Punkt nach Export und Re-Import
// derselbe bleibt statt doppelt dazustehen (`lib/bcf.ts`).
// ───────────────────────────────────────────────────────────────────────────
import type { FotoZiel } from './foto'

export type NotizStatus = 'offen' | 'erledigt'

/** Ein Kommentar aus der BCF-Runde — er wird mitgefuehrt und zurueckgegeben. */
export interface NotizKommentar {
  id: string
  /** ISO-Zeitpunkt. */
  am: string
  von: string
  text: string
}

export interface Notiz {
  /** UUID, klein — zugleich die BCF-Topic-Guid. */
  id: string
  titel?: string
  text?: string
  /** Fehlt = offen. */
  status?: NotizStatus
  zustaendig?: string
  /** Faellig am, nur der Tag (YYYY-MM-DD). */
  faellig?: string
  /** Worauf sie zeigt — dieselbe Form wie bei Fotos. */
  zeigtAuf?: Omit<FotoZiel, 'notizId' | 'deviceTypeId'>
  /** Wer sie angelegt hat; fehlt, wenn niemand es sagte. */
  von?: string
  /** ISO-Zeitpunkt der Anlage. */
  angelegtAm: string
  /** ISO-Zeitpunkt der letzten Aenderung. */
  geaendertAm?: string
  kommentare?: NotizKommentar[]
  /**
   * Was aus einem BCF kam und hier kein eigenes Feld hat: Typ und Status im
   * Wortlaut der Gegenseite („Clash", „Resolved"). Beim Export geht der
   * Wortlaut zurueck, solange niemand den Status hier geaendert hat — sonst
   * wuerde aus „Resolved" bei jedem Austausch „Closed".
   */
  bcf?: { typ?: string; status?: string }
}

export const istOffen = (n: Pick<Notiz, 'status'>): boolean => n.status !== 'erledigt'
