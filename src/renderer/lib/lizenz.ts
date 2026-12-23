// ───────────────────────────────────────────────────────────────────────────
// Free/Pro nach lz-lizenz (Issue #1485).
//
// Die Prüfung läuft offline über die signierte Lizenzdatei (Ed25519, Vendor-
// Kopie in `vendor/lz-lizenz`). Keine Telemetrie, kein Konto, kein Online-
// Zwang. Ohne Lizenz ist alles Freie unbegrenzt nutzbar.
//
// SOLANGE DIE LIZENZPFLICHT AUS IST (Katalog `lizenzpflicht: false`, bis zum
// Shop-Start), SPERRT NICHTS: `darf()` liefert für jede Funktion true, Pro-
// Funktionen tragen nur ein leises Etikett „Pro“. Zum Ausprobieren des späteren
// Verhaltens: `LZ_LIZENZPFLICHT=1 npm run dev` (oder beim Bauen gesetzt).
//
// Das Pro-Paket „Cloud“ (devices.zumpelars.de/pro, Konto) ist ein eigener Weg
// und hat mit dieser Datei nichts zu tun.
// ───────────────────────────────────────────────────────────────────────────
import { useSyncExternalStore } from 'react'
import {
  beobachteLizenz,
  darf,
  gesperrt,
  istPro,
  istProFunktion,
  lizenzpflicht,
  lizenzZustand,
  meldung,
  pruefeLizenz,
  setzeLizenz,
  setzeLizenzpflicht,
  type Pruefergebnis,
} from '../vendor/lz-lizenz/index.js'
import { STORAGE_KEYS } from './storageKeys'

export const PRODUKT = 'lz-cable-planner'
export const KAUFEN_URL = 'https://lizenz.zumpelars.de/kaufen/lz-cable-planner'

/**
 * Funktionskennungen aus `lz-lizenz/katalog/produkte.json`. Der Typ hält
 * Tippfehler schon beim Bauen fern; `darf()` würfe zur Laufzeit.
 */
export type ProFunktion =
  | 'projekte-unbegrenzt'
  | 'device-library'
  | 'eigene-racks'
  | 'rentman'
  | 'pdf-export'
  | 'stromkreise'
  | 'atem-konfig'
  | 'videohub-konfig'
  | 'geraetesteuerung'
  | 'ki-assistent'
  | 'mcp'
  | 'buendel'

/**
 * Pro-Funktionen, die diese Version wirklich abfragt. Die übrigen führt der
 * Katalog als Pro, die App fragt sie aber noch nicht ab (Issue #1540). Bis
 * dahin sind sie in jeder Edition frei.
 */
export const ABGEFRAGT: readonly ProFunktion[] = [
  'projekte-unbegrenzt',
  'device-library',
  'eigene-racks',
  'rentman',
  'stromkreise',
  'atem-konfig',
  'videohub-konfig',
  'geraetesteuerung',
  'ki-assistent',
  'mcp',
  'buendel',
]

/**
 * Bewusst noch nicht abgefragt (Issue #1540): in jeder Edition frei.
 * `pdf-export` wartet auf die Entscheidung, welche PDFs in Free das
 * Wasserzeichen tragen.
 */
export const NOCH_NICHT_ABGEFRAGT: readonly ProFunktion[] = ['pdf-export']

/** Erscheinungsdatum dieser Version (JJJJ-MM-TT), zur Bauzeit von `vite.config.ts` eingesetzt. */
export const RELEASE_DATUM: string =
  typeof __LZ_RELEASE_DATUM__ === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(__LZ_RELEASE_DATUM__)
    ? __LZ_RELEASE_DATUM__
    : '2026-12-17'

// Vertrauenswürdige öffentliche Schlüssel (Kennung → base64url der 32 Rohbytes).
// Produktivschlüssel lz-2027-a (erzeugt 16.12.2026; privater Teil nur auf dem Lizenzserver).
export const SCHLUESSEL: Readonly<Record<string, string>> = Object.freeze({
  'lz-2027-a': 'R7DmFM5Mk8BGR122ojwtThgmByfG37DRC8eBxLU3vTQ',
})

// Öffentlich bekannter Testschlüssel aus lz-lizenz/testvektoren. Er darf nie in
// einer ausgelieferten App stehen; `scripts/lizenz-schluessel.mjs` lässt jeden
// Release-Bau scheitern, der ihn (oder gar keinen Schlüssel) in SCHLUESSEL enthält.
export const TESTSCHLUESSEL: Readonly<Record<string, string>> = Object.freeze({
  'test-1': 'aBPtOveDiiI5u7i9dyZpcYDzCbBld9yeAWl-JVpIHR0',
})

// Entwickler-Schalter: Lizenzpflicht vorab einschalten, um die spätere Grenze zu sehen.
if (typeof __LZ_LIZENZPFLICHT__ === 'string' && __LZ_LIZENZPFLICHT__ === '1') {
  setzeLizenzpflicht(PRODUKT, true)
}

type Speicher = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const standardSpeicher = (): Speicher | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** Darf die Funktion jetzt benutzt werden? Bei ausgeschalteter Lizenzpflicht immer. */
export const darfFunktion = (f: ProFunktion): boolean => darf(PRODUKT, f)
/** Gesperrt = Pro-Funktion, Lizenzpflicht an, keine gültige Lizenz. Dann Schloss und „In Pro“. */
export const istGesperrt = (f: ProFunktion): boolean => gesperrt(PRODUKT, f)
/** Gehört die Funktion zu Pro? Für das leise Etikett, auch wenn nichts gesperrt ist. */
export const istProKennung = (f: ProFunktion): boolean => istProFunktion(PRODUKT, f)
export const lizenzpflichtAn = (): boolean => lizenzpflicht(PRODUKT)
export const laeuftAlsPro = (): boolean => istPro(PRODUKT)
export const zustand = (): Pruefergebnis | undefined => lizenzZustand(PRODUKT)

/**
 * #1544 — Bliebe die App mit einer Version von diesem Tag Pro? Wer eine gültige
 * Lizenz hat und auf eine Version nach `updatesBis` aktualisiert, verlöre Pro;
 * das muss vor dem Laden und vor dem Installieren auffallen. Ohne Lizenz und
 * ohne Lizenzpflicht gibt es nichts zu verlieren. Ein fehlendes oder ungültiges Datum
 * sperrt die Aktualisierung einer gültigen Pro-Version.
 */
export const updateDeckt = (releaseDatum: string | undefined, ergebnis = zustand()): boolean => {
  const tag = releaseDatum?.slice(0, 10) ?? ''
  if (!lizenzpflichtAn() || !ergebnis?.gueltig || !ergebnis.lizenz) return true
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) return false
  const parsed = new Date(`${tag}T00:00:00.000Z`)
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== tag) return false
  return tag <= ergebnis.lizenz.updatesBis
}

/** Verständlicher Satz zum Prüfergebnis (aus lz-lizenz, deutsch oder englisch). */
export const lizenzText = (sprache: 'de' | 'en', ergebnis: Pruefergebnis): string => meldung(ergebnis, sprache)

const pruefe = (inhalt: string, schluessel: Readonly<Record<string, string>>) =>
  pruefeLizenz(inhalt, { produkt: PRODUKT, releaseDatum: RELEASE_DATUM, schluessel })

/**
 * Beim Start: gespeicherte Lizenz prüfen. Was nicht (mehr) passt, bleibt
 * liegen — eine spätere Version mit neuem Schlüssel kann es vielleicht lesen.
 */
export async function ladeGespeicherte({
  speicher = standardSpeicher(),
  schluessel = SCHLUESSEL,
}: { speicher?: Speicher | null; schluessel?: Readonly<Record<string, string>> } = {}): Promise<Pruefergebnis | undefined> {
  const inhalt = speicher?.getItem(STORAGE_KEYS.lizenz)
  if (!inhalt) {
    setzeLizenz(PRODUKT, undefined)
    return undefined
  }
  const ergebnis = await pruefe(inhalt, schluessel)
  setzeLizenz(PRODUKT, ergebnis)
  return ergebnis
}

/**
 * Neue Lizenzdatei einspielen. Gespeichert wird nur, was zum Cable Planner
 * gehört und echt signiert ist — auch mit abgelaufenen Updates, damit die
 * Verlängerung später nur die neue Datei braucht. Danach hat man zwei Dateien:
 * Die ältere ersetzt die neuere nicht, dann kommt das Ergebnis der neueren mit
 * `behalten: true` zurück.
 */
export async function einspielen(
  inhalt: string,
  {
    speicher = standardSpeicher(),
    schluessel = SCHLUESSEL,
  }: { speicher?: Speicher | null; schluessel?: Readonly<Record<string, string>> } = {},
): Promise<Pruefergebnis & { behalten?: true }> {
  const text = String(inhalt).trim()
  const ergebnis = await pruefe(text, schluessel)
  if (ergebnis.gueltig || ergebnis.grund === 'updates-abgelaufen') {
    const da = speicher?.getItem(STORAGE_KEYS.lizenz)
    const bisher = da ? await pruefe(da, schluessel) : undefined
    if (
      (bisher?.gueltig || bisher?.grund === 'updates-abgelaufen') &&
      (bisher.lizenz?.updatesBis ?? '') > (ergebnis.lizenz?.updatesBis ?? '')
    ) {
      setzeLizenz(PRODUKT, bisher)
      return { ...bisher, behalten: true }
    }
    speicher?.setItem(STORAGE_KEYS.lizenz, text)
    setzeLizenz(PRODUKT, ergebnis)
  }
  return ergebnis
}

export function entfernen({ speicher = standardSpeicher() }: { speicher?: Speicher | null } = {}): void {
  speicher?.removeItem(STORAGE_KEYS.lizenz)
  setzeLizenz(PRODUKT, undefined)
}

// ─── Ein Projekt in Free (`ein-projekt`, Pro: `projekte-unbegrenzt`) ─────────
//
// WIE GEZÄHLT WIRD (Entscheidung 17.12.2026; Handbuch, Grundlagen → „Lizenz und Edition“):
// Ein Projekt = einmal „Neu anlegen“ (Datei → Neues Projekt, Strg+N, Start-
// dialog „Neues Projekt“ oder „Neu aus Vorlage“) und darin einen Plan
// gestalten. Gezählt wird beim Anlegen, nicht in der Liste der zuletzt
// geöffneten Dateien: die lässt sich leeren und enthält auch fremde und
// importierte Pläne. Free hat genau EIN Anlegen; das zweite ist Pro.
//
// NIE GEZÄHLT und nie gesperrt: Öffnen, Importieren, Beispielprojekt,
// Speichern, Speichern unter, Exportieren, Cloud und Netzwerk-Sync. Wer aus
// einer älteren Version mehrere Projekte hat, öffnet, bearbeitet und
// exportiert sie weiter — nur ein weiteres „Neu anlegen“ ist Pro. Der Zähler
// beginnt mit dieser Version bei null, auch für Bestandsnutzer.
export const FREIE_PROJEKTE = 1 // Katalog: 'ein-projekt'

const leseAngelegt = (speicher: Speicher | null): string[] => {
  try {
    const roh = speicher?.getItem(STORAGE_KEYS.lizenzNeuAngelegt)
    const liste = roh ? (JSON.parse(roh) as unknown) : []
    return Array.isArray(liste) ? liste.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** Wie viele Projekte hier mit „Neu anlegen“ entstanden sind. */
export const angelegteProjekte = (speicher = standardSpeicher()): number => leseAngelegt(speicher).length

/** Darf jetzt ein weiteres Projekt angelegt werden? */
export const darfNeuAnlegen = (speicher = standardSpeicher()): boolean =>
  darfFunktion('projekte-unbegrenzt') || leseAngelegt(speicher).length < FREIE_PROJEKTE

/** Nach dem Anlegen aufrufen. Doppelte Meldungen derselben Kennung zählen einmal. */
export const merkeNeuAngelegt = (kennung: string, speicher = standardSpeicher()): void => {
  const liste = leseAngelegt(speicher)
  if (liste.includes(kennung)) return
  try {
    speicher?.setItem(STORAGE_KEYS.lizenzNeuAngelegt, JSON.stringify([...liste, kennung]))
  } catch {
    /* Speicher voll oder gesperrt: dann zählt dieses Anlegen nicht — lieber großzügig als aussperren. */
  }
}

// ─── React ─────────────────────────────────────────────────────────────────

let stand = 0
const abonnieren = (rueckruf: () => void) =>
  beobachteLizenz(() => {
    stand += 1
    rueckruf()
  })

/** Zeichnet neu, sobald eine Lizenz eingespielt oder entfernt wird. */
export const useLizenzStand = (): number => useSyncExternalStore(abonnieren, () => stand, () => stand)

/** Ist die Funktion gerade gesperrt? Rendert bei Lizenzwechsel neu. */
export const useGesperrt = (f: ProFunktion): boolean => {
  useLizenzStand()
  return istGesperrt(f)
}
