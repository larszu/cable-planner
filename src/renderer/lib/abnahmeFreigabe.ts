// #1464 — Digitale Abnahme für einen festen Planstand.
//
// Die Crew bestätigt die Ausführung, der Kunde gibt genau diesen Stand frei.
// Der Stand ist eine festgeschriebene Revision (`ProjectRevision`); die
// Abnahme hängt an ihrer Id und trägt den Fingerabdruck der Zeichnung von
// damals (`planFingerprint`).
//
// Regeln:
//  * Keine Pflichtfelder, keine Sperren: Crew und Kunde unterschreiben
//    getrennt, jeder mit Datum, wann er will.
//  * Eine Unterschrift ist endgültig. Hat der Kunde freigegeben, ändert sich
//    der Datensatz nicht mehr — auch nicht, wenn der Plan danach weiterläuft.
//  * Das PDF wird NUR aus dem Datensatz gerechnet (nie aus dem lebenden Plan),
//    damit ein späterer Druck dasselbe Dokument ergibt.
//  * Spätere Planänderungen erscheinen als Hinweis (`abnahmeHinweis`), nicht
//    als Eingriff in das Dokument.
//
// REIN: keine Uhr (kommt vom Aufrufer), kein Store, kein IO — außer dem PDF.

import jsPDF from 'jspdf'
import type { CablePlannerProject, ProjectRevision } from '../types/project'
import { planFingerprint } from './documentStamp'
import { pdfText } from './pdfHelpers'
import { maengel } from './abnahme'
import { locationForEquipment } from './equipmentLocation'

export interface OffenerPunkt {
  punkt: string
  /** Wer sich kümmert; leer = nicht festgelegt. */
  zustaendig: string
}

export interface Unterschrift {
  name: string
  /** ISO-Datum (YYYY-MM-DD) oder volle ISO-Zeit. */
  datum: string
}

/** Ein eingefrorenes Arbeitsblatt-Stück: Ort und seine Geräte. */
export interface AbnahmeZeile {
  ort: string
  geraete: string[]
}

export interface Abnahme {
  id: string
  revisionId: string
  revisionLabel: string
  projekt: string
  erstelltAm: string
  /** `planFingerprint` des Revisions-Snapshots. */
  fingerabdruck: string
  anzahlGeraete: number
  anzahlKabel: number
  zeilen: AbnahmeZeile[]
  offenePunkte: OffenerPunkt[]
  crew?: Unterschrift
  kunde?: Unterschrift
}

export const abnahmeFreigegeben = (a: Abnahme): boolean => !!a.kunde

/** Offene Punkte aus dem, was der Plan schon weiss (Störung, Messung, Meldung, Restpunkt). */
const vorschlagPunkte = (snap: CablePlannerProject): OffenerPunkt[] =>
  maengel(snap).map((m) => ({ punkt: `${m.betrifft} (${m.art})`, zustaendig: '' }))

/** Arbeitsblatt aus dem Snapshot einer Revision. */
export const abnahmeAusRevision = (
  rev: ProjectRevision,
  id: string,
  now: Date,
  offenePunkte?: OffenerPunkt[],
): Abnahme => {
  const snap = rev.snapshot
  const orte = snap.locations ?? []
  const nachOrt = new Map<string, string[]>()
  for (const e of snap.equipment ?? []) {
    const ort = locationForEquipment(e, orte)?.name ?? ''
    const liste = nachOrt.get(ort) ?? []
    liste.push(e.name)
    nachOrt.set(ort, liste)
  }
  const zeilen: AbnahmeZeile[] = [...nachOrt.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ort, geraete]) => ({ ort, geraete: geraete.sort((a, b) => a.localeCompare(b)) }))
  return {
    id,
    revisionId: rev.id,
    revisionLabel: rev.label,
    projekt: snap.metadata?.name || '',
    erstelltAm: now.toISOString(),
    fingerabdruck: planFingerprint(snap),
    anzahlGeraete: (snap.equipment ?? []).length,
    anzahlKabel: (snap.cables ?? []).length,
    zeilen,
    offenePunkte: (offenePunkte ?? vorschlagPunkte(snap as CablePlannerProject)).filter((p) => p.punkt.trim()),
  }
}

/** Offene Punkte dürfen bis zur Kundenfreigabe ergänzt werden. */
export const mitOffenenPunkten = (a: Abnahme, punkte: OffenerPunkt[]): Abnahme =>
  abnahmeFreigegeben(a)
    ? a
    : { ...a, offenePunkte: punkte.filter((p) => p.punkt.trim()) }

export const crewBestaetigt = (a: Abnahme, name: string, now: Date): Abnahme =>
  abnahmeFreigegeben(a) || !name.trim()
    ? a
    : { ...a, crew: { name: name.trim(), datum: now.toISOString() } }

export const kundeGibtFrei = (a: Abnahme, name: string, now: Date): Abnahme =>
  a.kunde || !name.trim() ? a : { ...a, kunde: { name: name.trim(), datum: now.toISOString() } }

/**
 * Hinweis, wenn der Plan seit der Revision weitergelaufen ist. `undefined`,
 * wenn die Revision fehlt (gelöscht) oder alles gleich ist.
 */
export const abnahmeHinweis = (
  a: Abnahme,
  project: CablePlannerProject,
): 'plan-geaendert' | 'revision-fehlt' | undefined => {
  const rev = (project.revisions ?? []).find((r) => r.id === a.revisionId)
  if (!rev) return 'revision-fehlt'
  const { revisions: _r, ...jetzt } = project
  void _r
  return planFingerprint(jetzt) !== a.fingerabdruck ? 'plan-geaendert' : undefined
}

const datum = (iso: string): string => iso.slice(0, 10)

export type Uebersetzer = (key: string, fallback: string) => string

export const abnahmePdf = (a: Abnahme, t: Uebersetzer = (_k, en) => en): Blob => {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 48
  let y = margin

  const zeile = (text: string, size = 10, fett = false, einzug = 0) => {
    pdf.setFont('helvetica', fett ? 'bold' : 'normal')
    pdf.setFontSize(size)
    const teile = pdf.splitTextToSize(text, pageW - margin * 2 - einzug) as string[]
    for (const t of teile) {
      if (y > pageH - margin) {
        pdf.addPage()
        y = margin
      }
      pdfText(pdf, t, margin + einzug, y)
      y += size + 4
    }
  }

  pdf.setTextColor(20)
  zeile(`${t('freigabe.pdf.title', 'Acceptance')}: ${a.projekt || '-'}`, 16, true)
  zeile(`${t('freigabe.pdf.revision', 'Revision')} ${a.revisionLabel} | ${t('freigabe.pdf.planId', 'Plan ID')} ${a.fingerabdruck} | ${t('freigabe.pdf.created', 'created')} ${datum(a.erstelltAm)}`, 9)
  y += 6
  zeile(`${a.anzahlGeraete} ${t('freigabe.devices', 'devices')}, ${a.anzahlKabel} ${t('freigabe.cables', 'cables')}`, 10, true)
  for (const z of a.zeilen) {
    zeile(z.ort || t('freigabe.pdf.noRoom', 'No room'), 10, true)
    zeile(z.geraete.join(', ') || '-', 9, false, 10)
  }
  y += 6
  zeile(t('freigabe.open.title', 'Open items'), 11, true)
  if (a.offenePunkte.length === 0) zeile(t('freigabe.pdf.none', 'None.'), 9, false, 10)
  for (const p of a.offenePunkte) {
    zeile(`- ${p.punkt}${p.zustaendig ? ` (${p.zustaendig})` : ''}`, 9, false, 10)
  }
  y += 10
  zeile(t('freigabe.crew', 'Crew confirmation'), 11, true)
  zeile(
    a.crew ? `${a.crew.name}, ${datum(a.crew.datum)}` : t('freigabe.pdf.crewOpen', 'not yet confirmed'),
    10,
    false,
    10,
  )
  zeile(t('freigabe.client', 'Client approval'), 11, true)
  zeile(
    a.kunde ? `${a.kunde.name}, ${datum(a.kunde.datum)}` : t('freigabe.pdf.clientOpen', 'not yet approved'),
    10,
    false,
    10,
  )
  return pdf.output('blob')
}
