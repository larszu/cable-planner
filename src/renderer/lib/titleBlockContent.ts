/**
 * Inhalt des Schriftfelds — EINE Quelle fuer Raster- und Vektor-PDF.
 * Vorher hatte jeder Weg seine eigene Zeilenliste; Revision, Stand und QR
 * kamen nur in die Raster-Kopie, und das Vektor-PDF lief stumm hinterher.
 * Die Wege unterscheiden sich nur noch darin, WIE sie zeichnen.
 */
import QRCode from 'qrcode'
import type { ProjectMetadata } from '../types/project'
import type { DocumentStamp } from './documentStamp'
import { buildDocQrPayload } from './qrPayload'
import { satz, satzKanonisch } from './satz'
import { paperFormatName, titleBlockRowVisible, type SheetInfo, type TitleBlockRow } from './titleBlockScale'

const fmtDate = (iso?: string): string => {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

/** Zeilen, die es nur gibt, wenn sie etwas zu sagen haben. */
const OPTIONAL = new Set<TitleBlockRow>(['sheet', 'eventStart', 'printedAt', 'format', 'revision', 'stand'])

export const titleBlockRows = (
  meta: ProjectMetadata,
  stamp?: DocumentStamp,
  sheet?: SheetInfo,
): [string, string][] => {
  const all: [TitleBlockRow, string, string | undefined][] = [
    ['name', 'Projekt', meta.name],
    ['sheet', 'Plan', sheet?.title],
    ['projectNumber', 'Projekt-Nr.', meta.projectNumber],
    ['client', 'Kunde', meta.client],
    ['contractor', 'Auftragnehmer', meta.contractor],
    ['author', 'Planer', meta.author],
    ['eventStart', 'Projektdatum', meta.eventStart && fmtDate(meta.eventStart)],
    ['createdAt', 'Erstellt', fmtDate(meta.createdAt)],
    ['updatedAt', 'Geändert', fmtDate(meta.updatedAt)],
    ['printedAt', 'Gedruckt', sheet && sheet.printedAt.toLocaleString()],
    ['format', 'Format', sheet && paperFormatName(sheet.widthMm, sheet.heightMm)],
    // #412 — nur wenn eine Revision festgeschrieben ist. Initiative 4 — mit
    // Stempel sagt die Zeile dazu, ob der Plan seitdem weitergelaufen ist:
    // „Rev 2" allein liest sich auf Papier als *dieser Ausdruck ist Rev 2*.
    [
      'revision',
      'Revision',
      meta.revision &&
        (stamp?.drifted
          ? satzKanonisch(satz('rest.stamp.drifted', '{rev} + changes', { rev: meta.revision }))
          : meta.revision),
    ],
    ['stand', 'Stand', stamp && `#${stamp.fingerprint}`],
  ]
  return all
    .filter(([row, , v]) => {
      if (!titleBlockRowVisible(meta.titleBlock, row)) return false
      // Die Stammdaten bleiben als Zeile stehen und zeigen „—", damit das
      // Feld vollstaendig wirkt.
      return OPTIONAL.has(row) ? !!v : true
    })
    .map(([, k, v]) => [k, v || '—'])
}

/** ADR-004 — Stand-Code fuer den Rueckweg vom Blatt. Der Stand steht im Code
 *  selbst, nicht in einer Datenbank: das Blatt muss ohne Netz aussagefaehig
 *  sein. Kein QR ist besser als kein PDF; die Stand-Zeile traegt ihn als Text. */
export const titleBlockQr = async (
  meta: ProjectMetadata,
  stamp?: DocumentStamp,
): Promise<string | undefined> => {
  if (!stamp || meta.titleBlock?.qr === false) return undefined
  try {
    return await QRCode.toDataURL(buildDocQrPayload('plan', stamp.fingerprint, stamp.revision), {
      margin: 0,
      width: 128,
    })
  } catch {
    return undefined
  }
}
