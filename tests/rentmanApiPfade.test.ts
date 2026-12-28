import { describe, expect, it, vi } from 'vitest'
import axios from 'axios'
import clientSrc from '../src/main/services/rentmanApiClient.ts?raw'
import bridgeSrc from '../src/renderer/lib/bridge.ts?raw'
import spec from './fixtures/rentman-openapi-pfade.json'
import { stripComments } from './support/stripComments'

// ───────────────────────────────────────────────────────────────────────────
// JEDER RENTMAN-PFAD MUSS IN DER SPEZIFIKATION STEHEN.
//
// WARUM ES DAS GIBT: die Vorgaengerfassung des Clients hat zwoelf Patch-
// Versionen (v7.9.110 bis v7.9.122) damit verbracht, 403/404/422 zu deuten.
// Die Kommentare lesen sich wie eine Fehlersuche: erst Token-Sanitization,
// dann unsichtbare Zeichen, dann numerische statt String-IDs, dann ein
// „Plan-Tier"-Verdacht, dann ein ehrliches „entweder Rechte ODER Endpoint".
//
// Keine dieser Erklaerungen stimmte. FUENF VON ACHT SCHREIBPFADEN GAB ES
// NICHT:
//
//   POST /equipmentgroups        -> POST /projects/{id}/projectequipmentgroup
//   GET  /equipmentgroups        -> GET  /subprojects/{id}/projectequipmentgroup
//   POST /projectequipment       -> POST /projectequipmentgroup/{id}/:addEquipment
//   GET  /equipmentfolders       -> GET  /folders?itemtype=equipment
//   POST /files                  -> gibt es nicht (nur lesend, kein Upload)
//
// Ein 403 auf einen Pfad, den es nicht gibt, sieht aus wie ein Rechteproblem.
// Genau deshalb hat es so lange gedauert: die Fehlermeldung zeigte immer in
// die falsche Richtung, und jede Runde „Rechte pruefen" bestaetigte den
// Verdacht ein bisschen mehr.
//
// Diese Pruefung kostet nichts und haette alle zwoelf Runden gespart. Sie
// liest die Pfade AUS DEM QUELLTEXT -- nicht aus einer gepflegten Liste, die
// nur kennt, woran ihr Autor gedacht hat.
//
// Die Pfadliste in `fixtures/rentman-openapi-pfade.json` ist aus
// `https://api.rentman.net/` -> `oas.json` gezogen. Rentman fuehrt nur EINE
// API-Fassung und migriert Integrationen automatisch mit; wer die Fixture
// aktualisiert, zieht sie dort neu und laesst diesen Test sagen, was dabei
// weggefallen ist.
// ───────────────────────────────────────────────────────────────────────────

const pfade = spec.pfade as Record<string, string[]>

/** `/projects/${encodeURIComponent(x)}/subprojects` -> `/projects/{id}/subprojects` */
const alsSchablone = (roh: string): string =>
  roh
    // Template-Platzhalter -> {id}
    .replace(/\$\{[^}]*\}/g, '{id}')
    // Query-Teil gehoert nicht zum Pfad
    .replace(/\?.*$/, '')
    // Doppelte Schraegstriche aus zusammengesetzten Teilen
    .replace(/\/{2,}/g, '/')
    // Eine ausgeschriebene Id (die Schreib-Probe des Verbindungstests nimmt
    // bewusst die Gruppe 0, die es nicht gibt) ist derselbe Pfad wie {id}.
    .replace(/\/\d+(?=\/|$)/g, '/{id}')

/**
 * Alle Rentman-Pfade aus einem Quelltext.
 *
 * Gesucht wird nach Template-Strings und Zeichenketten, die mit `/` anfangen
 * und in einem `client.get(...)`, `client.post(...)`, `fetchAll(...)`,
 * `fetchRentmanPaginated(...)` oder einer api.rentman.net-URL stehen.
 */
const pfadeAus = (rohSrc: string): Set<string> => {
  // Kommentare raus: sie nennen gerade die Pfade, die es NICHT mehr gibt --
  // die Archaeologie, die den Rueckbau verhindert. Ein Guard, der sie liest,
  // meldet den Fehler, den der Kommentar beschreibt.
  const src = stripComments(rohSrc)
  const gefunden = new Set<string>()

  // client.get(`/foo/${x}`) / client.post('/foo') / fetchAll(`/foo`)
  const aufrufe = /(?:client\.(?:get|post|put|delete)|fetchAll|fetchRentmanPaginated|fetchRentmanJson)\(\s*[`'"]([^`'"]+)[`'"]/g
  for (const m of src.matchAll(aufrufe)) gefunden.add(m[1])

  // Absolute URLs, z. B. in der Schreib-Probe des Verbindungstests.
  const urls = /https:\/\/api\.rentman\.net(\/[^`'"\s)]+)/g
  for (const m of src.matchAll(urls)) gefunden.add(m[1])

  // Der Proxy-Praefix der Web-Fassung.
  const proxy = /['"`]\/api\/rentman(\/[^`'"\s)]*)/g
  for (const m of src.matchAll(proxy)) gefunden.add(m[1])

  // Die Seiten-Helfer setzen einen bereits geprueften Pfad mit `limit`/`offset`
  // zusammen (`${path}${sep}limit=…`). Ein String, der mit einem Platzhalter
  // ANFAENGT, ist kein Pfad, sondern so eine Zusammensetzung.
  for (const p of [...gefunden]) {
    if (p.startsWith('${')) gefunden.delete(p)
  }
  return gefunden
}

const quellen: Array<[string, string]> = [
  ['src/main/services/rentmanApiClient.ts', clientSrc],
  ['src/renderer/lib/bridge.ts', bridgeSrc],
]

describe('Rentman-Pfade stehen in der Open API', () => {
  it('die Fixture ist die Fassung, gegen die der Client geschrieben ist', () => {
    expect(spec.version).toBe('1.23.0')
    expect(Object.keys(pfade).length).toBeGreaterThan(200)
    expect(clientSrc).toContain("RENTMAN_API_VERSION = '1.23.0'")
  })

  it.each(quellen)('%s ruft nur Pfade auf, die es gibt', (_datei, src) => {
    const unbekannt: string[] = []
    for (const roh of pfadeAus(src)) {
      const schablone = alsSchablone(roh)
      if (!(schablone in pfade)) unbekannt.push(`${roh}  (geprüft als ${schablone})`)
    }
    expect(
      unbekannt,
      'Diese Pfade kennt die Rentman Open API ' +
        `${spec.version} nicht. Ein 403 oder 404 darauf ist KEIN Rechteproblem — ` +
        'der Pfad existiert nicht. Richtigen Pfad in oas.json nachsehen ' +
        '(https://api.rentman.net/), nicht die Token-Rechte prüfen.',
    ).toEqual([])
  })

  it('die fünf erfundenen Pfade kommen nicht zurück', () => {
    // Namentlich, damit niemand sie „nur zum Ausprobieren" wieder einbaut.
    const erfunden = ['/equipmentgroups', '/equipmentfolders']
    const alleQuellen = quellen.map(([, s]) => stripComments(s)).join('\n')
    for (const p of erfunden) {
      expect(
        // Wortgrenze: `/equipmentgroups` soll treffen,
        // `/projectequipmentgroup` nicht.
        new RegExp(`['"\`]${p}(?![a-z])`).test(alleQuellen),
        `${p} gibt es in der Rentman-API nicht.`,
      ).toBe(false)
    }
    // Ein schreibender Zugriff auf /files und /projectequipment ebenso.
    expect(alleQuellen).not.toMatch(/client\.post\(\s*['"`]\/files/)
    expect(alleQuellen).not.toMatch(/client\.post\(\s*['"`]\/projectequipment['"`]/)
  })

  it('der Schreibweg benutzt die Pfade, die schreiben dürfen', () => {
    // Positivprobe: die drei Schritte des Exports und das getrennte Reservieren.
    expect(pfade['/projects/{id}/projectequipmentgroup']).toContain('POST')
    expect(pfade['/projectequipmentgroup/{id}/:addEquipment']).toContain('POST')
    expect(pfade['/subprojects/{id}/projectequipmentgroup']).toContain('GET')
    expect(pfade['/projects/{id}/:reserveEquipment']).toContain('POST')
    expect(pfade['/folders']).toContain('GET')

    expect(clientSrc).toContain('/projectequipmentgroup')
    expect(clientSrc).toContain(':addEquipment')
    expect(clientSrc).toContain(':reserveEquipment')
    expect(clientSrc).toContain('/folders?itemtype=equipment')
  })

  it('/files hat keinen Upload — die App behauptet das auch nicht mehr', () => {
    // In der ganzen Spezifikation kommt kein multipart vor. Wer die Funktion
    // wieder einbaut, soll hier sehen, dass sie nicht an der App scheitert.
    expect(pfade['/files']).toEqual(['GET'])
    expect(pfade['/projects/{id}/files']).toEqual(['GET'])
    expect(stripComments(clientSrc)).not.toContain('FormData')
    expect(stripComments(bridgeSrc)).not.toContain('addProjectFile')
  })
})

describe('Export und Reservierung sind zwei Schritte', () => {
  /** Ein Client, dessen Aufrufe mitgeschrieben statt verschickt werden. */
  const mitschnitt = async (antworte: (methode: string, url: string) => { status: number; data: unknown }) => {
    const aufrufe: string[] = []
    const erzeugen = axios.create.bind(axios)
    vi.spyOn(axios, 'create').mockImplementation((cfg) =>
      erzeugen({
        ...cfg,
        adapter: async (c) => {
          const methode = (c.method ?? 'get').toUpperCase()
          aufrufe.push(`${methode} ${c.url}`)
          const { status, data } = antworte(methode, c.url ?? '')
          const antwort = { data, status, statusText: '', headers: {}, config: c }
          if (!c.validateStatus?.(status)) throw new axios.AxiosError(`HTTP ${status}`, 'ERR', c, null, antwort)
          return antwort
        },
      }),
    )
    const { createRentmanApiClient } = await import('../src/main/services/rentmanApiClient')
    return { client: createRentmanApiClient('TOKEN'), aufrufe }
  }

  const projekt = (methode: string, url: string) => {
    if (url.includes('/subprojects?') || url.endsWith('/subprojects')) return { status: 200, data: { data: [{ id: 42 }] } }
    if (methode === 'GET') return { status: 200, data: { data: [{ id: 7, name: 'CablePlanner' }] } }
    return { status: 200, data: { data: { id: 1 } } }
  }

  it('der Export reserviert nicht', async () => {
    // `:reserveEquipment` gleicht das GANZE Projekt ab und entfernt dabei auch
    // Reservierungen, die der Cable Planner nie angefasst hat. v9.20.0 rief es
    // nach jedem Export selbst auf, ohne dass jemand gefragt wurde.
    const { client, aufrufe } = await mitschnitt(projekt)
    await client.exportEquipmentToCablePlannerGroup('5', [{ equipmentId: '12', quantity: 2 }])
    expect(aufrufe.some((a) => a.includes(':addEquipment'))).toBe(true)
    expect(aufrufe.filter((a) => a.includes(':reserveEquipment'))).toEqual([])
  })

  it('Reservieren ist ein eigener Aufruf', async () => {
    const { client, aufrufe } = await mitschnitt(projekt)
    await client.reserveProjectEquipment('5')
    expect(aufrufe).toEqual(['POST /projects/5/:reserveEquipment'])
  })

  it.each([
    // Das Recht wird vor der Gruppe geprüft: 404 heisst, der Token dürfte.
    [404, 'ja'],
    [403, 'nein'],
    // Kein Urteil über das Recht. Bis v9.20.0 stand hier „Lesen und Schreiben".
    [429, 'unklar'],
    [500, 'unklar'],
  ])('Verbindungstest: Schreibprobe %i ergibt „%s"', async (status, erwartet) => {
    const { client } = await mitschnitt((methode) =>
      methode === 'POST' ? { status, data: {} } : { status: 200, data: { data: [] } },
    )
    expect(await client.testAccess()).toMatchObject({ schreiben: erwartet })
  })
})
