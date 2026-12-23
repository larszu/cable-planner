// ───────────────────────────────────────────────────────────────────────────
// #1543 — Kabel Ader für Ader durchmessen, gegen die Belegung im Plan.
//
// Gekreuzte Adern sind bei Steuerkabeln oft Absicht. Die Werkstatt braucht
// deshalb nicht „1:1 oder nicht", sondern je Pin an Ende A den erwarteten
// Gegenpin aus DIESER Belegung (`Cable.belegung`, lib/steckerBelegung.ts).
//
// WAS IM FELD „PIN B" STEHT
//   leer          derselbe Pin wie an A (Regel der Belegung)
//   -, nc, offen  absichtlich frei: hier darf nichts verbunden sein
//   ?             unbekannt: wird nicht beurteilt und nie als bestanden gezählt
// Derselbe Pin A in mehreren Zeilen ist eine Mehrfachverbindung; gemessen
// werden müssen dann genau alle diese Gegenpins.
//
// GEÄNDERTE BELEGUNG = NEUE PRÜFUNG. Der Stand der Belegung und die Kennung
// des Kabels stehen in der Prüfung. Passt eines nicht mehr, ist sie veraltet —
// das gilt auch für ein kopiertes Kabel, das nie jemand gemessen hat.
//
// Die Liste sagt nichts über Spannungsfestigkeit oder Signalqualität.
//
// REIN: keine Uhr (das Datum kommt herein), kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { Cable } from '../types/cable'
import type { AdernPruefung, BelegungsZeile } from '../types/stecker'
import { druckblatt, esc, fmt, tabelle, type Uebersetzen } from './druckblatt'

export type AderErgebnis = 'ok' | 'abweichung' | 'offen' | 'unbekannt'
export type PruefErgebnis = 'bestanden' | 'abweichung' | 'unvollstaendig' | 'veraltet'

export interface PruefZeile {
  pin: string
  /** Erwartete Gegenpins; leer = absichtlich frei; `null` = unbekannt. */
  soll: string[] | null
  ader: string
  signal: string
  /** Eintrag wie getippt; leer = noch nicht gemessen. */
  ist: string
  ergebnis: AderErgebnis
}

const FREI = /^(-|–|—|nc|n\/c|offen|open|frei)$/i
const UNBEKANNT = /^\?+$/

/** Eine Messung lesen: „3", „3, 4" oder „offen". `null` = nichts eingetragen. */
const leseMessung = (text: string): string[] | null => {
  const s = text.trim()
  if (!s) return null
  if (FREI.test(s)) return []
  const pins = s.split(/[\s,;+/]+/).filter(Boolean)
  return pins.length > 0 ? pins : null
}

const gleich = (a: readonly string[], b: readonly string[]): boolean => {
  const x = new Set(a.map((p) => p.toLowerCase()))
  const y = new Set(b.map((p) => p.toLowerCase()))
  return x.size === y.size && [...x].every((p) => y.has(p))
}

/** Der Stand der Belegung als Text; ändert sich eine Zeile, ändert er sich. */
export const belegungsStand = (zeilen: readonly BelegungsZeile[]): string =>
  JSON.stringify(zeilen.map((z) => [z.pin.trim(), (z.pinB ?? z.pin).trim(), z.ader ?? '', z.signal ?? '']))

/** Kurzform des Stands für das Blatt (FNV-1a, nur zum Vergleichen). */
export const standKurz = (stand: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < stand.length; i += 1) h = Math.imul(h ^ stand.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0').toUpperCase()
}

type PruefKabel = Pick<Cable, 'id' | 'belegung' | 'adernPruefung'>

/** Gehört die gespeicherte Prüfung zu diesem Kabel und zu dieser Belegung? */
export const pruefungAktuell = (cable: PruefKabel): boolean =>
  !!cable.adernPruefung &&
  cable.adernPruefung.kabelId === cable.id &&
  cable.adernPruefung.stand === belegungsStand(cable.belegung?.zeilen ?? [])

/** Die Prüfliste: eine Zeile je Pin an Ende A, in der Reihenfolge der Belegung. */
export const pruefListe = (cable: PruefKabel): PruefZeile[] => {
  const gemessen = pruefungAktuell(cable) ? cable.adernPruefung!.gemessen : {}
  const jePin = new Map<string, BelegungsZeile[]>()
  for (const z of cable.belegung?.zeilen ?? []) {
    const pin = z.pin.trim()
    if (!pin) continue
    const liste = jePin.get(pin)
    if (liste) liste.push(z)
    else jePin.set(pin, [z])
  }
  return [...jePin].map(([pin, zeilen]) => {
    const ziele = zeilen.map((z) => (z.pinB?.trim() ? z.pinB.trim() : pin))
    const soll = ziele.some((p) => UNBEKANNT.test(p)) ? null : [...new Set(ziele.filter((p) => !FREI.test(p)))]
    const ist = Object.hasOwn(gemessen, pin) && typeof gemessen[pin] === 'string' ? gemessen[pin] : ''
    const messung = leseMessung(ist)
    const text = (feld: 'ader' | 'signal') => [...new Set(zeilen.map((z) => z[feld]).filter(Boolean))].join(', ')
    return {
      pin,
      soll,
      ader: text('ader'),
      signal: text('signal'),
      ist,
      ergebnis: soll === null ? 'unbekannt' : messung === null ? 'offen' : gleich(messung, soll) ? 'ok' : 'abweichung',
    }
  })
}

/**
 * Das Gesamtergebnis. Eine Abweichung schlägt „unvollständig": sie steht fest,
 * auch wenn noch Adern fehlen. Unbekannte Adern machen die Prüfung nie
 * bestanden. `null` = es gibt nichts zu prüfen oder noch keine Messung.
 */
export const pruefErgebnis = (cable: PruefKabel): PruefErgebnis | null => {
  const zeilen = pruefListe(cable)
  if (!cable.adernPruefung || zeilen.length === 0) return null
  if (!pruefungAktuell(cable)) return cable.adernPruefung.kabelId === cable.id ? 'veraltet' : null
  if (zeilen.some((z) => z.ergebnis === 'abweichung')) return 'abweichung'
  return zeilen.every((z) => z.ergebnis === 'ok') ? 'bestanden' : 'unvollstaendig'
}

/**
 * Eine Messung eintragen. Eine veraltete Prüfung wird dabei NICHT
 * weitergeführt, sondern neu begonnen: ihre Werte gehören zu einer anderen
 * Belegung. Bleibt nichts Gemessenes übrig, verschwindet die Prüfung.
 */
export const mitMessung = (cable: PruefKabel, pin: string, wert: string, am: string): AdernPruefung | undefined => {
  const gemessen = { ...(pruefungAktuell(cable) ? cable.adernPruefung!.gemessen : {}) }
  if (wert.trim()) Object.defineProperty(gemessen, pin, { value: wert, enumerable: true, writable: true, configurable: true })
  else delete gemessen[pin]
  if (Object.keys(gemessen).length === 0) return undefined
  return { kabelId: cable.id, stand: belegungsStand(cable.belegung?.zeilen ?? []), am, gemessen }
}

export const pruefErgebnisText = (e: PruefErgebnis | null, t: Uebersetzen): string => {
  switch (e) {
    case 'bestanden':
      return t('adernPruefung.passed', 'All wires match the plan')
    case 'abweichung':
      return t('adernPruefung.deviates', 'Deviation from the plan')
    case 'unvollstaendig':
      return t('adernPruefung.incomplete', 'Incomplete')
    case 'veraltet':
      return t('adernPruefung.outdated', 'Pinout changed since the test, please test again')
    default:
      return t('adernPruefung.none', 'Not tested yet')
  }
}

export const aderErgebnisText = (e: AderErgebnis, t: Uebersetzen): string => {
  switch (e) {
    case 'ok':
      return t('adernPruefung.wire.ok', 'OK')
    case 'abweichung':
      return t('adernPruefung.wire.deviates', 'Deviation')
    case 'offen':
      return t('adernPruefung.wire.missing', 'not measured')
    case 'unbekannt':
      return t('adernPruefung.wire.unknown', 'no target set')
  }
}

export const sollText = (soll: string[] | null, t: Uebersetzen): string =>
  soll === null ? '?' : soll.length === 0 ? t('adernPruefung.open', 'open') : soll.join(', ')

/** Das Prüfblatt: Kabel, Stand der Belegung, Datum, Liste, Ergebnis. */
export const pruefblattHtml = (
  e: { cable: Cable; von: string; nach: string; steckerA?: string; steckerB?: string },
  t: Uebersetzen,
): string => {
  const { cable } = e
  const name = cable.cableNumber || cable.name
  const aktuell = pruefungAktuell(cable)
  const ende = (seite: string, ort: string, stecker?: string) =>
    `${t('belegung.sheet.end', 'End')} ${seite}: ${[ort, stecker].filter(Boolean).join(' · ')}`
  return druckblatt(
    { titel: `${t('adernPruefung.sheet', 'Wire test')} ${name}` },
    `<p>${esc(ende('A', e.von, e.steckerA))}<br>${esc(ende('B', e.nach, e.steckerB))}</p>
<p>${esc(
      fmt(t('adernPruefung.sheetState', 'Pinout state {state} · tested {date}'), {
        state: standKurz(belegungsStand(cable.belegung?.zeilen ?? [])),
        date: aktuell ? cable.adernPruefung!.am.slice(0, 10) : '—',
      }),
    )}</p>
<h2>${esc(pruefErgebnisText(pruefErgebnis(cable), t))}</h2>
${tabelle(
  [
    t('belegung.col.pinA', 'Pin A'),
    t('adernPruefung.expected', 'Expected at B'),
    t('adernPruefung.measured', 'Measured at B'),
    t('belegung.col.wire', 'Wire'),
    t('belegung.col.signal', 'Signal'),
    t('adernPruefung.result', 'Result'),
  ],
  pruefListe(cable).map((z) => [z.pin, sollText(z.soll, t), z.ist, z.ader, z.signal, aderErgebnisText(z.ergebnis, t)]),
  '',
)}
<p class="hinweis">${esc(
      t(
        'adernPruefung.disclaimer',
        'Documents the connections measured on the unplugged cable. Pin numbers as marked on the connector; the view is in its datasheet. No statement about dielectric strength or signal quality.',
      ),
    )}</p>`,
  )
}
