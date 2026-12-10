/**
 * Faktor fuer das Schriftfeld unten rechts im PDF. Das Feld ist fuer ein
 * A3-Querblatt bemessen und waechst mit der Blattflaeche mit — sonst schrumpft
 * es auf grossen Plaenen zur Briefmarke. Nie kleiner als 1, nie breiter als
 * knapp die Haelfte des Blatts.
 *
 * `unitsPerPt` rechnet die Blatteinheit um: 1 fuer pt, 4/3 fuer CSS-px.
 */
export const titleBlockScale = (
  pageWidth: number,
  pageHeight: number,
  baseWidth: number,
  unitsPerPt = 1,
): number => {
  const a3W = 1191 * unitsPerPt
  const a3H = 842 * unitsPerPt
  const byArea = Math.sqrt((pageWidth * pageHeight) / (a3W * a3H))
  const byWidth = (pageWidth * 0.45) / baseWidth
  return Math.max(1, Math.min(byArea, byWidth))
}

/** Zeilen des Schriftfelds, in der Reihenfolge auf dem Blatt. */
export const TITLE_BLOCK_ROWS = [
  'name',
  'sheet',
  'projectNumber',
  'client',
  'contractor',
  'author',
  'eventStart',
  'createdAt',
  'updatedAt',
  'printedAt',
  'format',
  'revision',
  'stand',
] as const
export type TitleBlockRow = (typeof TITLE_BLOCK_ROWS)[number]

/** Wie das Schriftfeld im PDF aussieht. Wandert mit dem Projekt. */
export interface TitleBlockOptions {
  /** false = kein Schriftfeld. */
  show?: boolean
  qr?: boolean
  logos?: boolean
  /** Abgewaehlte Zeilen. */
  hidden?: TitleBlockRow[]
  /** 'auto' = mit dem Blatt wachsen, sonst fester Faktor (1 = A3-Groesse). */
  size?: 'auto' | number
  /** false = kein Randraster (1–n / A–n) zum Verweisen. */
  zones?: boolean
}

/** Was das Schriftfeld ueber das BLATT sagt — kommt vom Druckweg, nicht aus dem Projekt. */
export interface SheetInfo {
  /** Name des Plans auf diesem Blatt („Ebene: Video"). */
  title?: string
  widthMm: number
  heightMm: number
  printedAt: Date
}

const ISO_A: [string, number, number][] = [
  ['A0', 1189, 841],
  ['A1', 841, 594],
  ['A2', 594, 420],
  ['A3', 420, 297],
  ['A4', 297, 210],
]

/** „A1 quer", sonst die Masse — ein freies Blatt hat keinen Namen. */
export const paperFormatName = (widthMm: number, heightMm: number): string => {
  const [lang, kurz] = widthMm >= heightMm ? [widthMm, heightMm] : [heightMm, widthMm]
  const iso = ISO_A.find(([, l, k]) => Math.abs(l - lang) <= 2 && Math.abs(k - kurz) <= 2)
  return iso
    ? `${iso[0]} ${widthMm >= heightMm ? 'quer' : 'hoch'}`
    : `${Math.round(widthMm)} × ${Math.round(heightMm)} mm`
}

/**
 * Das Randraster: Felder von rund 200 mm, Spalten als Zahlen, Zeilen als
 * Buchstaben. A1 quer ergibt 1–4 / A–C, A3 quer 1–2 / A.
 */
export const zoneGrid = (widthMm: number, heightMm: number): { columns: string[]; rows: string[] } => {
  const n = (mm: number) => Math.max(1, Math.min(26, Math.round(mm / 200)))
  return {
    columns: Array.from({ length: n(widthMm) }, (_, i) => String(i + 1)),
    rows: Array.from({ length: n(heightMm) }, (_, i) => String.fromCharCode(65 + i)),
  }
}

export const zonesVisible = (opts: TitleBlockOptions | undefined): boolean =>
  opts?.show !== false && opts?.zones !== false

export const resolveTitleBlockScale = (
  opts: TitleBlockOptions | undefined,
  pageWidth: number,
  pageHeight: number,
  baseWidth: number,
  unitsPerPt = 1,
): number => {
  const size = opts?.size ?? 'auto'
  if (size === 'auto') return titleBlockScale(pageWidth, pageHeight, baseWidth, unitsPerPt)
  return Math.max(0.5, Math.min(size, (pageWidth * 0.9) / baseWidth))
}

export const titleBlockRowVisible = (opts: TitleBlockOptions | undefined, row: TitleBlockRow) =>
  !opts?.hidden?.includes(row)
