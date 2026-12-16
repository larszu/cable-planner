// ───────────────────────────────────────────────────────────────────────────
// Wo ist der Katalog duenn — dort, wo die Zielkunden arbeiten? (#878, AK 1)
//
// #878 nennt fuenf Bereiche und eine Beobachtung („knapp 1.000 Eintraege,
// davon ueber ein Drittel Mikrofone"). Beides stand als Prosa im Issue und
// nirgends im Baum. Diese Datei haelt die NACHGEMESSENEN Zahlen fest:
//
//   1. Die Beobachtung, gegengerechnet — die Schieflage stimmt, die
//      Groessenordnung nicht.
//   2. Ein Bereich steht bei NULL, und das ist eine andere Auskunft als
//      „wenig".
//   3. Die Ratsche: die heutigen Staende, damit ein Auffuellen sichtbar wird.
//   4. Die Bereiche zaehlen woertlich, nicht per Teilzeichenkette.
//   5. Luecken- und Beleg-Messung lesen dieselbe Katalog-Liste.
//   6. Derselbe Baum ergibt denselben Bericht.
// ───────────────────────────────────────────────────────────────────────────
import { describe, it, expect } from 'vitest'
import { katalogLuecken, ZIELBEREICHE } from '../src/renderer/lib/katalogLuecken'
import { CATALOGUES, evidenceReport } from '../src/renderer/lib/catalogueEvidence'
import { LED_PROCESSOR_CATALOG } from '../src/renderer/lib/ledProcessorCatalog'

const stand = (id: string) => katalogLuecken().proBereich.find((b) => b.id === id)!

describe('#878 — Katalog-Luecken in den Zielbereichen', () => {
  it('1. die Beobachtung aus dem Issue, gegengerechnet', () => {
    const b = katalogLuecken()
    // „knapp 1.000 Eintraege" — es sind 469 (467 am 2026-09-19, +2 LED-
    // Prozessoren am 2026-09-23). Die Zahl im Issue war geschaetzt;
    // diese ist gezaehlt, und sie ist die, gegen die geplant wird.
    // 468 seit 2026-09-27: USW-16 ist im USW-16-PoE aufgegangen.
    // 490: +22 aus #907 (Clear-Com, Brompton, Luminex, NETGEAR, Lightware,
    // Decimator), jeder mit Datenblatt.
    // 498: +8 Nachzuegler am 2026-09-28.
    // 1837: +1 ATEM 2 M/E Constellation HD (#1032).
    // 1842: +5 Crestron (#1067).
    // 1842 -> 2067 -> 2114 am 2026-10-21: Event-/Verleih-Kataloge (PixelHue, Barco, PIXERA, Projektoren, Verleihbestand).
    // 2114 -> 2140 am 2026-11-14: #1199.
    // 2145 -> 2151 am 2026-11-26: Sony XVS/MVS (#1240).
    // 2151 -> 2153 am 2026-11-26: Panasonic AV-HS410, AV-HS6000 (#1240)
    // 2153 -> 2156 am 2026-11-26: For-A HVS-100, HVS-2000, HVS-6000 (#1240)
    // 2156 -> 2160 am 2026-11-26: Grass Valley K-Frame SXP, CXP, VXP, V-series (#1240)
    // 2160 -> 2163 am 2026-11-26: Evertz EQX16, EQX26, EQT-1616-3G-C (#1240)
    // 2171 -> 2173 am 2026-12-01: tally-pi, tally-pi I/O-Interface (#1063).
    // 2184 -> 2189: weitere Kartenrahmen (#1393).
    // 2189 -> 2191: Kamera + Objektiv aus multicam-planner nachgezogen.
    // 2173 -> 2184: openGear-Rahmen und Karten (#1393).
    expect(b.eintraegeGesamt).toBe(2191)
    expect(b.eintraegeGesamt).toBe(evidenceReport().entries)

    // „ueber ein Drittel Mikrofone" — das stimmt, und zwar deutlich.
    // ─── DIE SCHIEFLAGE IST UMGEZOGEN, NICHT WEG ───────────────────────────
    //
    // #878 warf „ueber ein Drittel Mikrofone" vor. Nach der Uebernahme aus
    // dem multicam-planner sind es 184 von 1854 (9,9 %) — dafuer stellen die
    // Objektive 835. Der Katalog ist also weiterhin schief, nur an einer
    // anderen Stelle, und das gehoert hierher statt in eine Erfolgsmeldung.
    expect(b.groessteKategorie.kategorie).toBe('Lenses')
    // 835 -> 836 am 2026-12-02: ein Objektiv aus dem multicam-planner nachgezogen.
    expect(b.groessteKategorie.eintraege).toBe(836)
    expect(b.groessteKategorie.anteil).toBeGreaterThan(1 / 3)
  })

  it('2. „gar nicht" ist eine andere Auskunft als „wenig"', () => {
    const b = katalogLuecken()
    // LED-Prozessoren (Novastar, Brompton, Megapixel) haben keine duenne
    // Kategorie — sie haben KEINE. Faellt nur auf, wer gegen eine Soll-Liste
    // zaehlt statt die vorhandenen Kataloge aufzuzaehlen.
    // 2026-09-23: nicht mehr leer. Die Kategorie hatte keine Eintraege, weil
    // die Herstellerdatenblaetter von hier aus nicht erreichbar waren — nicht,
    // weil niemand daran gedacht haette. Seit sie es sind, stehen zwei
    // belegte Eintraege da (#878).
    expect(b.leereBereiche).toEqual([])
    // 2026-09-27: vier weitere Brompton (S8, S4, T1, XD) aus #907.
    // 6 -> 16 am 2026-10-21: PixelHue, NovaStar, ROE Evision.
    expect(stand('led-prozessoren').eintraege).toBe(16)
    expect(stand('led-prozessoren').belegt).toBe(16)
  })

  it('3. die Ratsche: die Staende von heute', () => {
    // Wer einen Bereich auffuellt, macht diese Zeilen rot und zieht die Zahl
    // nach. Ein Ziel, das niemand nachrechnet, ist ein Vorsatz.
    // 385 -> 381 am 2026-09-28: vier erfundene Kameras sind im
    // multicam-planner bei dessen Datenblatt-Verifikation herausgeflogen.
    // 381 -> 384 am 2026-10-21: Marshall CV355-30X-IP, CV350-10X/-10XB (Verleihbestand).
    // 384 -> 385 am 2026-12-02: AVMatrix Eagle P20 aus dem multicam-planner.
    expect(stand('kameras').eintraege).toBe(385)
    // 2026-09-27 aus #907: +2 Lightware, +1 Decimator (MD-DUCC; MD-QUAD
    // steht unter „Video"), +5 Luminex, +5 NETGEAR, +4 Clear-Com, +4 Brompton.
    expect(stand('konverter').eintraege).toBe(73) // +5 openGear-Karten (#1393); +AJA FS2; +28 Konverter aus PixelHue und Verleihbestand (2026-10-21); +6 aus #1199 (2026-11-14)
    // 90 -> 96 am 2026-09-28: drei Cisco-Switches (C9300-24U, C9300X-48HXN,
    // Nexus 93108TC-EX) und drei Crestron-Streamer, die unter „Networking"
    // laufen (DM-NVX-350/-351/-D30).
    // 96 -> 97 am 2026-10-20: Crestron DM-NVX-E30 (#1067).
    expect(stand('netzwerk').eintraege).toBe(133) // +19 aus Verleihbestand (2026-10-21); +17 IP/NDI aus #1199 (2026-11-14)
    expect(stand('intercom').eintraege).toBe(14) // +FreeSpeak II Base; +Clear-Com Arcadia (2026-10-21)
    // 6 -> 16 am 2026-10-21: PixelHue, NovaStar, ROE Evision.
    expect(stand('led-prozessoren').eintraege).toBe(16)
    // 528 -> 524: dieselben vier Kameras wie oben.
    // 524 -> 530: die sechs neuen Netzwerk-Eintraege (drei Cisco, drei Crestron).
    // 530 -> 531: DM-NVX-E30 (#1067).
    expect(katalogLuecken().eintraegeInBereichen).toBe(621) // +1 Kamera aus multicam-planner (2026-12-02); +5 openGear-Karten (#1393); +61 aus den Event-/Verleih-Katalogen (2026-10-21); +23 aus #1199 (2026-11-14)

    // Und die Breite, nicht nur die Menge: Kameras hingen und haengen an
    // EINEM Katalog. Ein Bereich mit einem Hersteller ist kein bestueckter
    // Bereich, sondern ein bestuecktes Haus.
    expect(stand('kameras').kataloge).toEqual(['broadcastEvent', 'broadcastNachtragB', 'camera', 'cameraBody'])
    // Intercom haengt seit 2026-09-27 an zwei Haeusern (Clear-Com Encore).
    expect(stand('intercom').kataloge).toEqual(['broadcastEvent', 'clearcom', 'greengo'])
    expect(stand('konverter').kataloge.length).toBeGreaterThan(2)

    // Was dazukommt, kommt mit Datenblatt (#878: „Lieber
    // Herstellerdatenblaetter als Quelle"). Die Konverter sind heute
    // vollstaendig belegt — das bleibt so.
    expect(stand('konverter').belegt).toBe(stand('konverter').eintraege)
    // Dasselbe fuer die neue Kategorie: sie faengt belegt an und bleibt es.
    expect(stand('led-prozessoren').belegt).toBe(stand('led-prozessoren').eintraege)
    // Und sie haengt an ZWEI Herstellern. Ein Bereich mit einem Hersteller
    // ist kein bestueckter Bereich, sondern ein bestuecktes Haus — die Zeilen
    // darueber sagen das ueber Kameras und Intercom, und es gilt hier auch.
    const hersteller = LED_PROCESSOR_CATALOG.map((e) => e.template.name.split(' ')[0])
    expect(new Set(hersteller).size).toBe(2)
  })

  it('4. die Bereiche zaehlen woertlich', () => {
    // Ein `includes` auf der Kategorie haette „Video Converter" auch unter
    // „Video" gezaehlt und die Konverter-Luecke mit Mischern zugedeckt.
    const probe = [{
      name: 'test',
      entries: [
        { deviceTypeId: 'a', template: { name: 'A', category: 'Video', manufacturerUrl: 'x' } },
        { deviceTypeId: 'b', template: { name: 'B', category: 'Converter', manufacturerUrl: '' } },
      ],
    }]
    const b = katalogLuecken(probe)
    expect(b.proBereich.find((x) => x.id === 'konverter')!.eintraege).toBe(1)
    expect(b.proBereich.find((x) => x.id === 'konverter')!.belegt).toBe(0)
    expect(b.eintraegeGesamt).toBe(2)
  })

  it('5. Luecken- und Beleg-Messung lesen dieselbe Liste', () => {
    // Vorgabe-Argument beider Funktionen ist dasselbe `CATALOGUES`. Zwei
    // Listen koennten abweichen, und beide Berichte saehen richtig aus.
    expect(katalogLuecken().eintraegeGesamt)
      .toBe(CATALOGUES.reduce((s, k) => s + k.entries.length, 0))
    // Die fuenf Bereiche sind eine Abschrift des Akzeptanzkriteriums.
    expect(ZIELBEREICHE.map((z) => z.id)).toEqual([
      'kameras', 'konverter', 'netzwerk', 'led-prozessoren', 'intercom',
    ])
  })

  it('6. derselbe Baum ergibt denselben Bericht', () => {
    expect(katalogLuecken()).toEqual(katalogLuecken())
    // Die Katalog-Namen je Bereich stehen sortiert, auch bei unsortierter
    // Eingabe — dieselbe Regel wie bei `evidenceReport` (ADR-004).
    const durcheinander = [
      { name: 'zeta', entries: [{ deviceTypeId: 'z', template: { name: 'Z', category: 'Intercom', manufacturerUrl: '' } }] },
      { name: 'alpha', entries: [{ deviceTypeId: 'a', template: { name: 'A', category: 'Intercom', manufacturerUrl: '' } }] },
    ]
    expect(katalogLuecken(durcheinander).proBereich.find((b) => b.id === 'intercom')!.kataloge)
      .toEqual(['alpha', 'zeta'])
  })
})
