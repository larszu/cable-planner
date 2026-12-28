// ───────────────────────────────────────────────────────────────────────────
// #1545 — aus der Geräte-Stückliste je Verleiher eine Mietanfrage.
//
// Bedarf ist, was der Bestand nicht deckt: die Fehlmenge bei gedeckten
// Positionen, sonst die ganze Menge. Ein Vorschlag (Namenstreffer) gilt wie in
// der Stückliste nicht als gedeckt.
//
// KEIN PREIS IST NICHT NULL EURO. Positionen ohne Tagessatz werden gezählt und
// genannt; die Summe daneben ist eine Schätzung über den Rest.
//
// Verleiher, Zuordnung und Sätze liegen NUR auf diesem Rechner
// (`mietanfrageStore`), nie in der Projektdatei: die geht an Kunden, Crew und
// in Freigaben. Verschickt wird nichts, es entstehen Entwürfe.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { PlanBom } from '../lager'
import { toCsv } from './csv'
import { spalten } from './kanonisch'
import { einsetzen } from './platzhalter'
import type { Uebersetzen } from './druckblatt'

export interface Verleiher {
  id: string
  name: string
  ort: string
  email: string
}

/** Was der Nutzer zu einer Position eingetragen hat. */
export interface MietEingabe {
  verleiherId?: string
  /** Fehlt = der berechnete Bedarf. */
  menge?: number
  /** Netto je Stück und Tag, in Cent. Fehlt = unbekannt. */
  tagessatzCent?: number
}

export interface MietPosition extends MietEingabe {
  key: string
  modell: string
  bedarf: number
  menge: number
  /** Menge × Tage × Satz; fehlt ohne Satz. */
  summeCent?: number
}

export interface MietGruppe {
  /** `null` = noch keinem Verleiher zugeordnet. */
  verleiher: Verleiher | null
  positionen: MietPosition[]
  summeCent: number
  ohnePreis: number
}

/** Stabiler Schlüssel einer Zeile: Katalogtyp, sonst der Name. */
const schluessel = (r: PlanBom['rows'][number]): string => r.deviceTypeId ?? `name:${r.model.trim().toLowerCase()}`

export const mietPositionen = (
  bom: Pick<PlanBom, 'missing'>,
  eingaben: Readonly<Record<string, MietEingabe>>,
  tage: number,
): MietPosition[] => {
  const jeKey = new Map<string, MietPosition>()
  for (const r of bom.missing) {
    const bedarf = r.outcome === 'matched-by-type' ? (r.short ?? 0) : r.quantity
    if (bedarf <= 0) continue
    const key = schluessel(r)
    const vorher = jeKey.get(key)
    if (vorher) vorher.bedarf += bedarf
    else jeKey.set(key, { key, modell: r.model, bedarf, menge: 0 })
  }
  return [...jeKey.values()].map((p) => {
    const e = eingaben[p.key] ?? {}
    const menge = e.menge ?? p.bedarf
    return {
      ...p,
      ...e,
      menge,
      ...(e.tagessatzCent !== undefined ? { summeCent: menge * tage * e.tagessatzCent } : {}),
    }
  })
}

/** Je Verleiher eine Gruppe in der Reihenfolge der Liste, Offenes zuletzt. Menge 0 fällt heraus. */
export const mietGruppen = (positionen: readonly MietPosition[], verleiher: readonly Verleiher[]): MietGruppe[] => {
  const bekannt = new Set(verleiher.map((v) => v.id))
  const gruppe = (v: Verleiher | null): MietGruppe => {
    const meine = positionen.filter(
      (p) => p.menge > 0 && (v ? p.verleiherId === v.id : !p.verleiherId || !bekannt.has(p.verleiherId)),
    )
    return {
      verleiher: v,
      positionen: meine,
      summeCent: meine.reduce((n, p) => n + (p.summeCent ?? 0), 0),
      ohnePreis: meine.filter((p) => p.summeCent === undefined).length,
    }
  }
  return [...verleiher.map(gruppe), gruppe(null)].filter((g) => g.positionen.length > 0)
}

/** Suche über Name und Ort; mehrere Wörter müssen alle vorkommen. */
export const sucheVerleiher = (liste: readonly Verleiher[], suche: string): Verleiher[] => {
  const worte = suche.toLowerCase().split(/\s+/).filter(Boolean)
  return liste.filter((v) => worte.every((w) => `${v.name} ${v.ort}`.toLowerCase().includes(w)))
}

/** „12,50" oder „12.5" → 1250. Leer oder unlesbar → `undefined`, nie 0. */
export const leseCent = (text: string): number | undefined => {
  const s = text.trim().replace(',', '.')
  return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : undefined
}

export const euro = (cent: number, sprache: string): string =>
  new Intl.NumberFormat(sprache === 'de' ? 'de-DE' : 'en-GB', { style: 'currency', currency: 'EUR' }).format(cent / 100)

export interface AnfrageKopf {
  projekt: string
  tage: number
  /** Freitext, z. B. „12.–14. März". */
  zeitraum: string
}

/**
 * Der Entwurf an einen Verleiher. Die eigene Preisschätzung steht bewusst
 * NICHT darin: sie ist die private Kalkulation, und wer sie mitschickt, nennt
 * dem Verleiher sein Budget.
 */
export const anfrageText = (g: MietGruppe, k: AnfrageKopf, t: Uebersetzen): string =>
  [
    t('mietanfrage.mail.greeting', 'Hello,'),
    '',
    einsetzen(t('mietanfrage.mail.intro', 'please send me an offer for the following equipment for “{project}”:'), {
      project: k.projekt,
    }),
    '',
    ...g.positionen.map((p) => `${p.menge} × ${p.modell}`),
    '',
    ...(k.zeitraum.trim() ? [einsetzen(t('mietanfrage.mail.period', 'Period: {period}'), { period: k.zeitraum.trim() })] : []),
    einsetzen(t('mietanfrage.mail.days', 'Rental days: {days}'), { days: k.tage }),
    '',
    t('mietanfrage.mail.ask', 'Please state price per day, availability and anything you would replace.'),
  ].join('\n')

export const anfrageBetreff = (k: AnfrageKopf, t: Uebersetzen): string =>
  einsetzen(t('mietanfrage.mail.subject', 'Rental request: {project}'), { project: k.projekt })

/** `mailto:` öffnet nur den Entwurf im Mailprogramm; gesendet wird dort von Hand. */
export const mailtoLink = (email: string, betreff: string, text: string): string =>
  `mailto:${encodeURIComponent(email.trim()).replace(/%40/g, '@')}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`

/** Untrusted catalog labels remain text when a supplier opens the CSV in a spreadsheet. */
const csvModell = (modell: string): string => /^[\s\uFEFF]*[=+@-]/.test(modell) || /^[\t\r\n]/.test(modell) ? `'${modell}` : modell

/** CSV für den Verleiher: Menge und Modell, der Preis bleibt zum Ausfüllen leer. */
export const anfrageCsv = (g: MietGruppe, k: AnfrageKopf): string =>
  toCsv(
    spalten(['Quantity', 'Model', 'Rental days', 'Price per day (net)', 'Your note']),
    g.positionen.map((p) => [p.menge, csvModell(p.modell), k.tage, '', '']),
  )
