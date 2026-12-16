// ───────────────────────────────────────────────────────────────────────────
// Welche Katalog-Zeile trägt ein Datenblatt? (Initiative 11, Schritt 2/3)
//
// `INITIATIVE-11-SCOPING.md` nennt den Zweck des Schritts wörtlich:
//
//   > Step 2 alone would make a claim testable that the suite currently only
//   > asserts.
//
// Genau das ist diese Datei. Was hier geprüft wird, und warum jede Zeile davon
// nötig ist:
//
//  1. DIE 253 KOMMENTARE SIND SCHON DATEN. Der Plan hielt das für den nächsten
//     Schritt; nachgemessen ist es der vorletzte. Geprüft wird nicht die
//     Behauptung, sondern der Zustand: jeder `// Quelle:`-Kommentar steht als
//     `manufacturerUrl` im Eintrag darunter.
//
//  2. DIE ABDECKUNG WIRD GERECHNET, NICHT ERINNERT. 253 von 412. Die Zahl
//     stand als Prosa im Backlog und nirgends im Code.
//
//  3. DIE RATSCHE. Ein Katalog, der heute vollständig belegt ist, darf morgen
//     keinen unbelegten Eintrag dazubekommen — sonst sinkt die Abdeckung
//     lautlos, und die einzige Stelle, die es merkt, ist niemand.
//
//  4. „KEIN BELEG" IST EINE AUSSAGE. `unsourced` (Katalog-Eintrag ohne
//     Datenblatt) und `no-type` (Gerät aus keinem Katalog) sind verschiedene
//     Auskünfte; als leeres Feld sahen beide gleich aus.
//
//  5. DIE LISTE HIER UND DAS REGISTER LESEN DIESELBEN KATALOGE. Ein
//     sechzehnter Katalog, der nur im Register steht, hieße: die Abdeckung
//     sieht besser aus, als sie ist.
//
//  6. DERSELBE BAUM ERGIBT DENSELBEN BERICHT.
//
//  7. DER WEG IST VERDRAHTET.
// ───────────────────────────────────────────────────────────────────────────
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { CATALOGUES, evidenceForType, evidenceReport } from '../src/renderer/lib/catalogueEvidence'

// `__dirname` und nicht `import.meta.url`: unter vitest ist die Modul-URL
// nicht zwingend `file:`, und `readdirSync` verlangt einen Pfad. Dieselbe
// Bauform wie in `architekturAussagen.test.ts`.
const ROOT = join(__dirname, '..')
const LIB = join(ROOT, 'src', 'renderer', 'lib')

const lies = (...teile: string[]): string => readFileSync(join(ROOT, ...teile), 'utf8')

const ohneKommentare = (...teile: string[]): string =>
  lies(...teile)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')

describe('Initiative 11 — trägt diese Katalog-Zeile ein Datenblatt?', () => {
  it('1. jeder `// Quelle:`-Kommentar steht auch als Feld', () => {
    const dateien = readdirSync(LIB).filter((f) => f.endsWith('Catalog.ts'))
    expect(dateien.length).toBeGreaterThan(10)

    let kommentare = 0
    for (const datei of dateien) {
      const roh = lies('src', 'renderer', 'lib', datei)
      const quellen = [...roh.matchAll(/\/\/\s*Quelle:\s*(\S+)/g)].map((m) => m[1])
      const felder = new Set([...roh.matchAll(/manufacturerUrl:\s*'([^']+)'/g)].map((m) => m[1]))
      kommentare += quellen.length
      // Ein Beleg, der nur im Kommentar steht, ist zur Laufzeit keiner.
      for (const q of quellen) {
        expect(felder.has(q), `${datei}: ${q} steht nur im Kommentar`).toBe(true)
      }
    }
    // Die Zahl aus dem Scoping-Papier — gegen den Baum gehalten, nicht geglaubt.
    // 253 + 1 + 31: `mediaStationCatalog` trug EINEN belegten Eintrag bei (die
    // Medien-Station als Plan-Endpunkt; ihr Beleg ist das Repo der Station
    // selbst). blackmagic ist 2026-09 mit 31 Belegen dazugekommen — der
    // Smartscope Duo 4K bleibt als einziger unbelegt (eingestellt, keine
    // Live-Produktseite). +2 am 2026-09-23: `ledProcessorCatalog`, der erste
    // Eintrag einer Kategorie, die bei null stand (#878).
    // +19 am 2026-09-27: Herstellerbelege fuer bis dahin unbelegte Eintraege
    // (Ubiquiti-EdgeMax-Datenblaetter/QSGs, SmallHD, TVLogic, JVC, NEC, Behringer,
    // TC Electronic, Sonnet, Atomos-QSG) — jede Seite geoeffnet, Modell darauf.
    // +8 am 2026-09-27 (zweite Runde): Katalognamen, die es beim Hersteller
    // so nicht gab, auf das belegte Modell umgestellt (SmartScope Duo 4K,
    // V-LCD173HR, V-LCD56MD-3G, LVM-075A, D*AP8, SmallHD 2403/1703, xMac mini
    // Server TB3); USW-16 ist im USW-16-PoE aufgegangen (-1 Eintrag).
    // +22 am 2026-09-27: aus dem liegengebliebenen #907 uebernommen, was main
    // noch fehlte — Clear-Com Encore (4), Brompton Tessera S8/S4/T1/XD, Luminex
    // GigaCore (5), NETGEAR M4250 (5), Lightware UCX (2), Decimator MD-DUCC/
    // MD-QUAD; jedes Datenblatt-PDF beim Hersteller abgerufen (HTTP 200).
    // +8 am 2026-09-28: Katalog-Nachzuegler aus docs/device-identity-concept.md
    // (AJA FS2, Aquilon RS alpha, TriCaster Mini 4K, FreeSpeak II Base,
    // Shure UA844+SWB/AD4D/AD4Q, Sennheiser ASA 214), Blaetter geoeffnet.
    // 1673 -> 1723 und 158 -> 104 am 2026-09-28: die Schwester-Planner haben
    // ihre Belege selbst nachgezogen (light-planner `datasheetUrl`, 69 von 84
    // statt 0; multicam 35 weitere Datenblattlinks). Die Zahl ist gestiegen,
    // ohne dass hier jemand recherchiert hat -- das ist der Sinn erzeugter
    // Kataloge.
    // 1723 -> 1732 am 2026-09-28: sechs Crestron- und drei Cisco-Eintraege,
    // jeder mit geoeffnetem Blatt. Die neun sind vollstaendig belegt, `unsourced`
    // bleibt deshalb bei 104.
    // 1732 -> 1737 am 2026-09-28: der Licht-Planer fuehrt seinen Beleg jetzt in
    // ZWEI Feldern (`datasheetUrl` das PDF, `manufacturerUrl` die
    // Produktseite), und die Uebernahme liest beide. Fuenf Leuchten, die nur
    // unter dem zweiten Namen belegt waren, zaehlen damit mit.
    // 1737 -> 1738 am 2026-10-08: ATEM 2 M/E Constellation HD (#1032).
    // 1738 -> 1743 am 2026-10-20: fuenf Crestron-Geraete (#1067).
    // 1743 -> 1968 -> 2015 am 2026-10-21: PixelHue, Barco, PIXERA, Christie, Panasonic, Epson und Verleihbestand.
    // 2015 -> 2041 am 2026-11-14 (#1199).
    // 2041 -> 2046 am 2026-11-15: fuenf Atomos-Monitor-Recorder.
    // 2046 -> 2049 am 2026-11-16: NEC MultiSync P402, P461, X461S.
    // 2049 -> 2058 am 2026-11-18: acht Objektive (Laowa, Zeiss CP.2, Sony FE 12-24 F4 G) und Sony PMW-EX3 mit Herstellerbeleg.
    // 2058 -> 2063 am 2026-11-26: ATEM 1 M/E und 4 M/E Constellation 4K/HD und 4 M/E 4K Plus (#1240).
    // 2063 -> 2069 am 2026-11-26: Sony XVS-G1, XVS-9000/7000/6000, MVS-6530/3000A (#1240).
    // 2069 -> 2071 am 2026-11-26: Panasonic AV-HS410, AV-HS6000 (#1240)
    // 2071 -> 2074 am 2026-11-26: For-A HVS-100, HVS-2000, HVS-6000 (#1240)
    // 2074 -> 2078 am 2026-11-26: Grass Valley K-Frame SXP, CXP, VXP, V-series (#1240)
    // 2078 -> 2081 am 2026-11-26: Evertz EQX16, EQX26, EQT-1616-3G-C (#1240)
    // 2109 -> 2111 am 2026-12-16: Panasonic Nocticron 42.5 und AG-AF101.
    expect(kommentare).toBe(2111)
  })

  it('2. die Abdeckung wird gerechnet', () => {
    const bericht = evidenceReport()
    // Die Summen stammen aus derselben Rechnung wie die Zeilen.
    expect(bericht.entries).toBe(bericht.perCatalogue.reduce((s, c) => s + c.entries, 0))
    expect(bericht.sourced + bericht.unsourced).toBe(bericht.entries)
    // 1743 -> 1968 -> 2015 am 2026-10-21: PixelHue, Barco, PIXERA, Christie, Panasonic, Epson und Verleihbestand.
    // 2015 -> 2041 am 2026-11-14 (#1199).
    // 2041 -> 2046 am 2026-11-15: fuenf Atomos-Monitor-Recorder.
    // 2046 -> 2049 am 2026-11-16: NEC MultiSync P402, P461, X461S.
    // 2049 -> 2058 am 2026-11-18: acht Objektive (Laowa, Zeiss CP.2, Sony FE 12-24 F4 G) und Sony PMW-EX3 mit Herstellerbeleg.
    // 2058 -> 2063 am 2026-11-26: ATEM 1 M/E und 4 M/E Constellation 4K/HD und 4 M/E 4K Plus (#1240).
    // 2063 -> 2069 am 2026-11-26: Sony XVS-G1, XVS-9000/7000/6000, MVS-6530/3000A (#1240).
    // 2069 -> 2071 am 2026-11-26: Panasonic AV-HS410, AV-HS6000 (#1240)
    // 2071 -> 2074 am 2026-11-26: For-A HVS-100, HVS-2000, HVS-6000 (#1240)
    // 2074 -> 2078 am 2026-11-26: Grass Valley K-Frame SXP, CXP, VXP, V-series (#1240)
    // 2078 -> 2081 am 2026-11-26: Evertz EQX16, EQX26, EQT-1616-3G-C (#1240)
    // 2089 -> 2091 am 2026-12-01: tally-pi, tally-pi I/O-Interface (#1063).
    // 2109 -> 2111 am 2026-12-16: Panasonic Nocticron 42.5 und AG-AF101.
    expect(bericht.sourced).toBe(2111)
    // 1831 -> 1827: der multicam-planner hat vier erfundene Kamera-Eintraege
    // entfernt (Datenblatt-Verifikation dort). Ein erzeugter Katalog, der
    // kleiner wird, weil die Quelle aufgeraeumt hat, ist ein Gewinn.
    expect(bericht.entries).toBe(2191) // +2 aus multicam-planner (Kamera AVMatrix Eagle P20, ein Objektiv),  +5 Kartenrahmen/Karten Ross OGX-FR, Cobalt HPF-9000, Evertz 7800FR, 7800DA2T-3G, 7800IDA8-3G (#1393), +11 openGear (#1393), +2 tally-pi (#1063), +1 Evertz EQT-3232-3G (#1349), +4 Displays Samsung QM55C/QM65C, LG 65UH5N-E, NEC P495 (#1067), +2 Ultrix 12RU/30RU, +1 CleanSwitch (#1349), +26 aus #1199 (2026-11-14), +5 aus #1240 (Constellation), +6 Sony (#1240), +2 Panasonic AV-HS410, AV-HS6000, +3 For-A HVS-100, HVS-2000, HVS-6000, +4 Grass Valley K-Frame SXP, CXP, VXP, V-series, +3 Evertz EQX16, EQX26, EQT-1616-3G-C

    // Kein Katalog steht mehr ganz ohne Beleg (B-11 abgeschlossen) — und die
    // Liste wird GERECHNET, nicht aufgezählt: trägt einer von ihnen morgen
    // Belege nach, fällt er von selbst heraus.
    // 2026-09-24: wieder genau EINER, und er ist benannt statt weggerechnet.
    // Die Kamera-Rigs aus dem multicam-planner fuehren dort KEINE
    // Hersteller-Adresse — nachgemessen. Eine zu erfinden waere schlimmer als
    // die Luecke; sie hier zu verstecken waere schlimmer als beides.
    const ohne = bericht.perCatalogue.filter((c) => c.sourced === 0).map((c) => c.name)
    expect(ohne).toEqual(['rig'])
    expect(bericht.perCatalogue.filter((c) => c.sourced === 0)
      .reduce((s, c) => s + c.entries, 0)).toBe(49)
  })

  it('3. die Ratsche: ein vollständig belegter Katalog bleibt es', () => {
    // Wer heute vollständig ist, ist es namentlich. Ein neuer Eintrag ohne
    // Datenblatt in einem dieser Kataloge macht diese Zeile rot — und genau
    // das ist der Zweck: die Abdeckung soll nicht lautlos sinken koennen.
    const vollstaendig = [
      'aja', 'audio', 'avNetwork', 'broadcastTools', 'lynx',
      'mediaStation', 'mic', 'ross', 'switcher', 'wirelessAudio',
    ]
    const bericht = evidenceReport()
    for (const name of vollstaendig) {
      const k = bericht.perCatalogue.find((c) => c.name === name)
      expect(k, `${name} fehlt in der Rechnung`).toBeDefined()
      expect(k!.unsourced, `${name} hat einen Eintrag ohne Datenblatt dazubekommen`).toBe(0)
    }
    // Und die Gesamtzahl der unbelegten steigt nicht. Sinken darf sie —
    // dann ist diese Zeile die Erinnerung, die Zahl nachzuziehen.
    expect(bericht.unsourced).toBeLessThanOrEqual(80)
  })

  it('4. „kein Beleg" ist eine eigene Auskunft', () => {
    const mitBeleg = CATALOGUES.find((c) => c.name === 'aja')!.entries[0]
    // Seit 2026-09-27 ist blackmagic vollstaendig belegt; der Marshall
    // V-LCD241 (Name ohne Suffix, zwei Varianten) bleibt unbelegt und taugt
    // deshalb als „unsourced"-Beispiel.
    const ohneBeleg = CATALOGUES.find((c) => c.name === 'monitor')!.entries.find(
      (e) => !e.template.manufacturerUrl,
    )!

    const a = evidenceForType(mitBeleg.deviceTypeId)
    expect(a.kind).toBe('sourced')
    if (a.kind === 'sourced') {
      expect(a.url).toBe(mitBeleg.template.manufacturerUrl)
      expect(a.catalogue).toBe('aja')
    }

    const b = evidenceForType(ohneBeleg.deviceTypeId)
    expect(b.kind).toBe('unsourced')
    if (b.kind === 'unsourced') expect(b.catalogue).toBe('monitor')

    // Kein Katalog-Typ ist etwas ANDERES als ein Typ ohne Beleg.
    expect(evidenceForType('gibt-es-nicht').kind).toBe('no-type')
    expect(evidenceForType(undefined).kind).toBe('no-type')

    // Leerraum ist kein Beleg.
    const leer = [{
      name: 'test',
      entries: [{ deviceTypeId: 'x', template: { name: 'X', manufacturerUrl: '   ' } }],
    }]
    expect(evidenceForType('x', leer).kind).toBe('unsourced')
    expect(evidenceReport(leer).sourced).toBe(0)
  })

  it('5. Rechnung und Register lesen dieselben Kataloge', () => {
    const katalogImporte = (...teile: string[]): string[] =>
      [...ohneKommentare(...teile).matchAll(/from '\.\/(\w+Catalog)'/g)].map((m) => m[1]).sort()

    const imRegister = katalogImporte('src', 'renderer', 'lib', 'deviceTypeRegistry.ts')
    const inDerRechnung = katalogImporte('src', 'renderer', 'lib', 'catalogueEvidence.ts')
    expect(imRegister.length).toBeGreaterThan(10)
    expect(inDerRechnung).toEqual(imRegister)
    expect(CATALOGUES).toHaveLength(imRegister.length)
  })

  it('6. derselbe Baum ergibt denselben Bericht', () => {
    expect(evidenceReport()).toEqual(evidenceReport())

    // Die feste Ordnung wird an einer UNSORTIERTEN Eingabe geprueft. Gegen
    // `CATALOGUES` allein waere die Zusicherung wertlos: die Liste steht
    // ohnehin alphabetisch, also saehe ein Bericht ohne jede Sortierung
    // genauso aus. Eine Gegenprobe, die den `sort` ausbaut, blieb damit
    // gruen — nachgemessen, nicht vermutet.
    const durcheinander = [
      { name: 'zeta', entries: [] },
      { name: 'alpha', entries: [] },
      { name: 'mitte', entries: [] },
    ]
    expect(evidenceReport(durcheinander).perCatalogue.map((c) => c.name))
      .toEqual(['alpha', 'mitte', 'zeta'])

    const namen = evidenceReport().perCatalogue.map((c) => c.name)
    expect(namen).toEqual([...namen].sort())
  })

  it('7. der Weg ist verdrahtet', () => {
    const panel = ohneKommentare(
      'src', 'renderer', 'components', 'Properties', 'sections', 'OptionalFieldsSection.tsx',
    )
    expect(panel).toMatch(/evidenceForType\(equipment\.deviceTypeId\)/)
    // Der fehlende Beleg wird genannt — und NUR er: `no-type` bleibt still,
    // sonst stuende an jedem von Hand angelegten Geraet eine Meldung ohne
    // Anlass.
    expect(panel).toMatch(/typBeleg\.kind === 'unsourced'/)
    expect(panel).toMatch(/manufacturerUrlNoSource/)
    expect(panel).not.toMatch(/typBeleg\.kind === 'no-type'/)
  })
})
