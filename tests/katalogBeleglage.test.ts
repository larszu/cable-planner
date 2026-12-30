// ───────────────────────────────────────────────────────────────────────────
// Sagt der Kopf einer Katalog-Datei die Wahrheit über ihre Beleglage?
//
// ─── DER BEFUND, GEMESSEN 2026-09-09 ───────────────────────────────────────
//
// Vier der sechs Kataloge ohne einen einzigen `manufacturerUrl` behaupten in
// ihrer Kopfzeile genau das Gegenteil:
//
//   blackmagicCatalog.ts  32 Einträge, 0 Belege — „port counts taken from the
//                         official datasheets"
//   cameraCatalog.ts      20 Einträge, 0 Belege — „sourced from official
//                         datasheets / manufacturer spec pages"
//   monitorCatalog.ts     36 Einträge, 0 Belege — „sourced from official
//                         datasheets"
//   ubiquitiCatalog.ts    40 Einträge, 0 Belege — „based on the official
//                         datasheets / ui.com spec pages"
//
// Das sind 128 Einträge, deren Kopf ein Datenblatt nennt, das niemand
// hinterlegt hat. Die beiden übrigen (`greengo`, `misc`) behaupten es nicht;
// `misc` nennt sogar eine andere, tatsächlich vorhandene Quelle („Verified
// against a professional rental-house Rentman inventory, April 2026").
//
// ─── WARUM DAS EINE PRÜFUNG WERT IST UND KEIN KOMMENTAR-GESCHMACK ──────────
//
// Der Nutzer hat es als Symptom gemeldet: „die presets an Geräten die es gibt
// stimmen häufig nicht ganz genau". Wer daraufhin eine Port-Zahl nachsehen
// will, liest den Kopf, findet „taken from the official datasheets" und hört
// auf zu suchen — obwohl im Eintrag darunter kein Link steht, mit dem er es
// nachprüfen könnte. Die Behauptung ist damit schlimmer als ein leeres Feld:
// sie behauptet Prüfbarkeit, die es nicht gibt. Dieselbe Defektform, gegen die
// `catalogueEvidence.ts` schon die ZAHLEN absichert — nur stand die Prosa
// darüber bisher außerhalb jeder Messung.
//
// ─── WAS DIESE DATEI PRÜFT ─────────────────────────────────────────────────
//
// Eine Regel, in BEIDE Richtungen scharf:
//
//   0 Belege  → der Kopf trägt die BELEGLAGE-Zeile und behauptet in seiner
//               Prosa kein Datenblatt.
//   ≥1 Beleg  → der Kopf trägt die BELEGLAGE-Zeile NICHT.
//
// Die zweite Hälfte ist die wichtigere: sie sorgt dafür, dass die Zeile
// wieder verschwindet, sobald jemand die Belege nachträgt. Eine Markierung,
// die nach der Reparatur stehen bleibt, ist beim nächsten Lesen wieder eine
// Lüge — nur in die andere Richtung.
//
// ─── WAS SIE AUSDRÜCKLICH NICHT PRÜFT ──────────────────────────────────────
//
// Nur den KOPF, also den ersten Kommentarblock. Weiter unten stehen
// Feld-Kommentare, die ebenfalls ein Datenblatt nennen (`blackmagicCatalog`:
// „Datenblatt-Fakt statt Port-Zähl-Schätzung"). Die bleiben stehen, und zwar
// bewusst: der Kopf sagt jetzt die Beleglage der ganzen Datei, und damit ist
// eine solche Zeile darunter eingeordnet statt freistehend. Wer sie einzeln
// prüfen will, braucht eine andere Prüfung als diese — diese sagt es hier,
// damit niemand sie für gründlicher hält, als sie ist.
//
// Und sie prüft NICHT, ob die Zahlen stimmen. Das kann von hier aus niemand:
// die Hersteller-Domänen laufen in den Egress-Filter (B-11, dreimal
// nachgemessen, zuletzt 2026-09-09). Diese Datei sorgt dafür, dass der
// Zustand dransteht — nicht dafür, dass er sich ändert.
// ───────────────────────────────────────────────────────────────────────────
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { evidenceReport } from '../src/renderer/lib/catalogueEvidence'

const LIB = join(__dirname, '..', 'src', 'renderer', 'lib')

/**
 * Die Zeile, die „hier ist kein Beleg" sagt.
 *
 * Wörtlich und ohne Spielraum, damit sie greppbar bleibt und nicht in fünf
 * Umschreibungen zerfällt.
 */
const BELEGLAGE = '// BELEGLAGE: kein Datenblatt-Link je Eintrag (B-11).'

/** Was als Datenblatt-Behauptung gilt — deutsch wie englisch. */
const BEHAUPTUNG = /datasheet|datenblatt|spec page|spezifikationsseite/i

/**
 * Der Kopf einer Katalog-Datei: der erste zusammenhaengende Kommentarblock.
 *
 * NICHT einfach „die ersten Zeilen der Datei". `blackmagicCatalog.ts` stellt
 * seine `import`-Zeilen VOR den Kopf, und eine Prüfung, die schon dort
 * abbricht, liest einen leeren Kopf — und ist auf jeder Behauptung darin
 * grün. Genau so lief der erste Entwurf dieser Datei: Prüfung 2 war grün,
 * während im Kopf „taken from the official datasheets" stand. Deshalb
 * überspringt der Lauf `import`/`export … from`-Zeilen und Leerzeilen und
 * nimmt den ersten Kommentarblock, der danach kommt.
 */
const kopf = (datei: string): string => {
  const zeilen = readFileSync(join(LIB, datei), 'utf8').split('\n')
  const gesammelt: string[] = []
  for (const z of zeilen) {
    const t = z.trim()
    const istKommentar = t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')
    if (istKommentar) {
      gesammelt.push(t)
      continue
    }
    // Vor dem Kopf darf Leerraum und Import stehen; danach beendet die erste
    // Nicht-Kommentar-Zeile den Block.
    if (gesammelt.length > 0) break
    if (t === '' || /^(import|export)\b.*\bfrom\b/.test(t)) continue
    break
  }
  return gesammelt.join('\n')
}

/** `blackmagic` → `blackmagicCatalog.ts`. Gilt für alle 16 Namen. */
const dateiFuer = (name: string): string => `${name}Catalog.ts`

describe('B-11 — der Kopf einer Katalog-Datei sagt seine Beleglage', () => {
  const bericht = evidenceReport()

  it('kennzeichnet genau die Kataloge ohne Herstellerlink', () => {
    const kataloge = bericht.perCatalogue.filter((c) => c.entries > 0)
    expect(kataloge.length).toBeGreaterThan(5)
    for (const c of kataloge) {
      const datei = dateiFuer(c.name)
      const text = kopf(datei)
      const schnitt = text.indexOf(BELEGLAGE)
      expect(schnitt >= 0, `${datei} hat ${c.sourced} Belege`).toBe(c.sourced === 0)
      // Die Erläuterung unter der Markierung darf die fehlenden Datenblätter nennen.
      if (c.sourced === 0) {
        expect(BEHAUPTUNG.test(text.slice(0, schnitt)), datei).toBe(false)
      }
    }
  })

  it('nennt im Rig-Katalog die tatsächlich importierten Herstellerlinks', () => {
    const rig = bericht.perCatalogue.find((c) => c.name === 'rig')!
    expect(kopf('rigCatalog.ts')).toContain(`${rig.entries} Eintraege, davon ${rig.sourced} mit Datenblatt-Link.`)
  })

  it('die Zählung stammt aus dem einen Bericht, nicht aus einer zweiten Rechnung', () => {
    // Ohne diese Zeile wäre nicht festgehalten, dass hier `evidenceReport()`
    // gelesen wird und nicht noch einmal per Regex gezählt. Zwei Rechnungen
    // über dieselben Kataloge laufen auseinander — der Kopf von
    // `catalogueEvidence.ts` nennt genau das als Grund für die Engstelle.
    expect(bericht.perCatalogue.map((c) => c.name)).toContain('blackmagic')
    expect(bericht.entries).toBe(bericht.sourced + bericht.unsourced)
    // 45 -> 26 am 2026-09-27: 19 Eintraege mit geoeffnetem Herstellerbeleg.
    // 26 -> 17 am 2026-09-27: acht auf das belegte Herstellermodell
    // umgestellt, USW-16 im USW-16-PoE aufgegangen.
    // 158 -> 104 am 2026-09-28: die Schwester-Planner haben ihre Belege selbst
    // nachgezogen. 54 Eintraege sind hier belegt geworden, ohne dass jemand
    // eine Adresse in dieses Repo geschrieben hat.
    // 104 -> 99: der Licht-Planer fuehrt den Beleg jetzt in ZWEI Feldern, und
    // die Uebernahme liest beide (`datasheetUrl ?? manufacturerUrl`). Fuenf
    // Leuchten waren nur unter dem zweiten Namen belegt.
    // 99 -> 94 am 2026-11-13: fuenf Atomos-Monitor-Recorder belegt.
    // 94 -> 91 am 2026-11-16: NEC MultiSync P402, P461, X461S belegt.
    // 91 -> 82 am 2026-11-18: acht Objektive und Sony PMW-EX3 belegt.
    // 82 -> 81 am 2026-12-22: JVC DT-V24L3D belegt.
    // 81 -> 63: 18 Rigs mit Herstellerquelle (#1600).
    expect(bericht.unsourced).toBe(63)
  })
})
