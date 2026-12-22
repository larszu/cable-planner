// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import axios from 'axios'
import adapterSrc from '../src/main/services/erp/erpAdapter.ts?raw'
import reconcileSrc from '../src/renderer/lager/lib/erpReconcile.ts?raw'
import { interfaceKeys } from './support/interfaceKeys'

// ───────────────────────────────────────────────────────────────────────────
// Die Mietsoftware ausser Rentman: easyjob, HireHop, OnRent Events, Flex.
//
// WAS HIER GEPRUEFT WERDEN KANN UND WAS NICHT. Es gibt kein Testkonto bei
// einem der vier. Geprueft wird deshalb gegen die Beispielantworten aus den
// Belegen (Kopf jedes Adapters): stimmt der Pfad, stimmen die Koepfe, wird aus
// der dokumentierten Antwort die richtige Reservierung. Dass die echte
// Installation eines Kunden so antwortet, zeigt erst „Verbindung pruefen".
//
// WARUM EIN ECHTER HTTP-SERVER und kein gemocktes axios: die Fehler, um die es
// geht -- eine verfolgte Umleitung, ein falsch kodierter Parameter, ein
// vergessener Kopf --, entstehen zwischen axios und der Leitung.
// ───────────────────────────────────────────────────────────────────────────

const bund = new Map<string, string>()
vi.mock('keytar', () => ({
  default: {
    getPassword: async (_s: string, k: string) => bund.get(k) ?? null,
    setPassword: async (_s: string, k: string, w: string) => void bund.set(k, w),
    deletePassword: async (_s: string, k: string) => bund.delete(k),
  },
}))

type Handler = (event: unknown, ...args: unknown[]) => unknown
const kanaele = new Map<string, Handler>()
vi.mock('electron', () => ({
  ipcMain: { handle: (name: string, h: Handler) => void kanaele.set(name, h) },
}))

const { registerErpIpc } = await import('../src/main/ipc/erpIpc')
const { ERP_ADAPTER } = await import('../src/main/services/erp/index')
const { easyjobSitzungVergessen } = await import('../src/main/services/erp/easyjobApiClient')
const { reconcileErp } = await import('../src/renderer/lager/lib/erpReconcile')
const { erpFeldText } = await import('../src/renderer/lib/erpTexte')
const { ERP_VENDOR_IDS } = await import('../src/renderer/types/erp')

interface Anfrage {
  methode: string
  host: string
  pfad: string
  query: URLSearchParams
  kopf: IncomingMessage['headers']
  leib: string
}
interface Antwort {
  status?: number
  json?: unknown
  html?: string
  location?: string
}

let server: Server
let basis = ''
let anfragen: Anfrage[] = []
let antworte: (a: Anfrage) => Antwort = () => ({ status: 404 })

beforeAll(async () => {
  server = createServer((req, res) => {
    let leib = ''
    req.on('data', (c) => (leib += c))
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://x')
      const a: Anfrage = {
        methode: req.method ?? '',
        host: String(req.headers['x-test-host'] ?? req.headers.host),
        pfad: url.pathname,
        query: url.searchParams,
        kopf: req.headers,
        leib,
      }
      anfragen.push(a)
      const r = antworte(a)
      if (r.location) res.setHeader('location', r.location)
      res.statusCode = r.status ?? 200
      res.setHeader('content-type', r.html ? 'text/html' : 'application/json')
      res.end(r.html ?? JSON.stringify(r.json ?? {}))
    })
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  registerErpIpc()
})
afterAll(() => new Promise<void>((ok) => void server.close(() => ok())))

const erzeugen = axios.create.bind(axios)

beforeEach(() => {
  // In `beforeEach` und nicht einmal am Anfang: `restoreMocks` hebt einen Spion
  // nach jedem Test auf, und ab dem zweiten gingen die Anfragen ins echte Netz.
  //
  // Die drei Cloud-Anbieter haben feste Adressen. Ihre Anfragen werden erst
  // unmittelbar vor der Leitung auf den Testserver gelenkt; der gemeinte Host
  // steht in `x-test-host`.
  vi.spyOn(axios, 'create').mockImplementation((cfg) => {
    const client = erzeugen(cfg)
    client.interceptors.request.use((c) => {
      const ziel = new URL(c.baseURL ?? '')
      if (ziel.hostname !== '127.0.0.1') {
        c.headers.set('x-test-host', ziel.hostname)
        c.baseURL = basis + ziel.pathname.replace(/\/$/, '')
      }
      return c
    })
    return client
  })
  anfragen = []
  bund.clear()
  easyjobSitzungVergessen()
  antworte = () => ({ status: 404 })
})

const rufe = (kanal: string, ...args: unknown[]) => Promise.resolve(kanaele.get(kanal)?.({}, ...args))
const speichere = (vendor: string, feld: string, wert: string, felder: unknown) =>
  rufe('erp:save-secret', vendor, feld, wert, felder)

describe('easyjob', () => {
  const felder = () => ({ host: basis, user: 'api' })
  const beispiel = (a: Anfrage): Antwort => {
    if (a.pfad === '/token') {
      const q = new URLSearchParams(a.leib)
      return q.get('password') === 'geh eim ß'
        ? { json: { access_token: 'BEARER-1', token_type: 'bearer', expires_in: 172799 } }
        : { status: 400, json: { error: 'invalid_grant', error_description: 'User name or password are incorrect' } }
    }
    if (a.pfad === '/api.json/Common/GetGlobalWebSettings') return { json: { WebApiVersion: '6.6' } }
    if (a.kopf.authorization !== 'Bearer BEARER-1') return { status: 401 }
    if (a.pfad === '/api.json/Jobs/List/') {
      return {
        json: [
          { Id: 66, Number: '20-0021.01', Caption: 'Future Planet', DayTimeOut: '2022-02-10T07:00:00', JobState: 'Bestätigt' },
        ],
      }
    }
    if (a.pfad === '/api.json/Items/BillOfItems/') {
      return {
        json: [
          { IdST2J: 1702, IdST2JT: 1, IdST: 8, Group: 'Stage', Qty: 2, Caption: 'Christie - Boxer 4K30' },
          { IdST2J: 1714, IdST2JT: 1, IdST: 29, Group: 'Stage', Qty: 2, Caption: 'Monoblox' },
        ],
      }
    }
    return { status: 404 }
  }

  it('meldet sich an und liest die Materialliste eines Jobs', async () => {
    antworte = beispiel
    // Leerzeichen und Umlaute gehören zum Passwort und dürfen nicht
    // „gesäubert" werden.
    await speichere('easyjob', 'password', 'geh eim ß', felder())

    const liste = (await rufe('erp:projects', 'easyjob', felder(), 'Planet')) as { projekte: unknown[] }
    expect(liste.projekte).toEqual([
      { id: '66', name: 'Future Planet', nummer: '20-0021.01', start: '2022-02-10T07:00:00', status: 'Bestätigt' },
    ])
    expect(await rufe('erp:lines', 'easyjob', felder(), '66')).toEqual([
      { equipmentId: '8', name: 'Christie - Boxer 4K30', qty: 2, kind: 'device', isSetChild: false },
      { equipmentId: '29', name: 'Monoblox', qty: 2, kind: 'device', isSetChild: false },
    ])

    const jobs = anfragen.find((a) => a.pfad === '/api.json/Jobs/List/')
    expect(jobs?.query.get('style')).toBe('List')
    expect(jobs?.query.get('searchtext')).toBe('Planet')
    expect(jobs?.query.get('startdate')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(anfragen.find((a) => a.pfad.includes('BillOfItems'))?.query.get('id')).toBe('66')
    expect(anfragen.every((a) => a.kopf['ej-webapi-client'] === 'ThirdParty')).toBe(true)
    // Ein Token für beide Abrufe.
    expect(anfragen.filter((a) => a.pfad === '/token')).toHaveLength(1)
  })

  it('unterscheidet falsches Passwort und falsche Adresse', async () => {
    antworte = beispiel
    await speichere('easyjob', 'password', 'falsch', felder())
    expect(await rufe('erp:test', 'easyjob', felder())).toEqual({
      ok: false,
      meldung: 'easyjob: Benutzername oder Passwort ist falsch.',
    })
    antworte = () => ({ json: {} })
    expect(await rufe('erp:test', 'easyjob', felder())).toMatchObject({
      ok: false,
      meldung: expect.stringContaining('kein easyjob-WebApi-Dienst'),
    })
  })

  it('meldet sich bei einem abgelaufenen Token genau einmal neu an', async () => {
    let gueltig = false
    antworte = (a) => {
      if (a.pfad === '/token') return beispiel(a)
      if (!gueltig) {
        gueltig = true
        return { status: 401 }
      }
      return beispiel(a)
    }
    await speichere('easyjob', 'password', 'geh eim ß', felder())
    expect(await rufe('erp:lines', 'easyjob', felder(), '66')).toHaveLength(2)
    expect(anfragen.filter((a) => a.pfad === '/token')).toHaveLength(2)
  })

  it('verlangt http:// oder https:// statt eines zu raten', async () => {
    await expect(speichere('easyjob', 'password', 'x', { host: 'server:8008', user: 'api' })).rejects.toThrow('http://')
    expect(bund.size).toBe(0)
  })
})

describe('HireHop', () => {
  const felder = { host: 'https://myhirehop.com/' }

  it('bietet Jobs an und keine Projekte, liest die gebuchte Menge', async () => {
    antworte = (a) => {
      if (a.kopf['x-token'] !== 'TOKEN') return { json: { error: 1 } }
      if (a.pfad === '/php_functions/search_list.php') {
        return {
          json: {
            page: 1,
            total: 1,
            data: [
              { ID: 'j12', kind: 1, NUMBER: 12, JOB_NAME: 'Gala', OUT_DATE: '2027-01-10 08:00' },
              // Ohne die Prüfung auf `kind` würde daraus Job 12 -- ein anderer Auftrag.
              { ID: 'p12', kind: 6, NUMBER: 12, JOB_NAME: 'Tour' },
            ],
          },
        }
      }
      return {
        json: {
          rows: [
            { TYPE: 0, TITLE: 'Video', LIST_ID: 0, ordered: 0 },
            { TYPE: 2, TITLE: 'Kamera', LIST_ID: 7, ordered: 3, scanned: 1, remain: 2 },
            { TYPE: 1, TITLE: 'Gaffa', LIST_ID: 7, ordered: '5' },
            { TYPE: 3, TITLE: 'Sonderbau', LIST_ID: 1, ordered: 1 },
            { TYPE: 4, TITLE: 'Techniker', LIST_ID: 2, ordered: 2 },
          ],
        },
      }
    }
    await speichere('hirehop', 'token', 'TOKEN', felder)
    const liste = (await rufe('erp:projects', 'hirehop', felder, '')) as { projekte: { id: string }[] }
    expect(liste.projekte.map((p) => p.id)).toEqual(['12'])

    const zeilen = (await rufe('erp:lines', 'hirehop', felder, '12')) as { name: string; qty: number; kind: string }[]
    expect(zeilen.filter((z) => z.kind === 'device').map((z) => [z.name, z.qty])).toEqual([
      ['Kamera', 3],
      ['Gaffa', 5],
      ['Sonderbau', 1],
    ])
    // Mietartikel 7 und Verkaufsartikel 7 sind zwei Artikel.
    expect(reconcileErp([], [], zeilen as never, 'fremd').rows).toHaveLength(3)
    expect(anfragen.every((a) => a.host === 'myhirehop.com')).toBe(true)
    expect(anfragen.at(-1)?.query.get('kind')).toBe('2')
    expect(anfragen.at(-1)?.query.get('main_id')).toBe('12')
  })

  it('schickt das Token an keinen anderen Host', async () => {
    for (const host of ['hirehop.net.example.com', 'example.com', 'http://127.0.0.1', 'hirehop.net@example.com']) {
      await expect(speichere('hirehop', 'token', 'TOKEN', { host })).rejects.toThrow('keine HireHop-Adresse')
    }
    expect(bund.size).toBe(0)
  })
})

describe('OnRent Events (Current RMS)', () => {
  const felder = { subdomain: 'firma.current-rms.com' }

  it('holt die Positionen mit und zählt Zubehör, das jemand dazugelegt hat', async () => {
    antworte = (a) => {
      if (a.kopf['x-auth-token'] !== 'KEY' || a.kopf['x-subdomain'] !== 'firma') return { status: 401 }
      if (a.pfad === '/api/v1/opportunities') {
        return { json: { opportunities: [{ id: 5, subject: 'Messe', number: 'Q-5', status_name: 'Reserved' }] } }
      }
      return {
        json: {
          opportunity: {
            id: 5,
            opportunity_items: [
              { name: 'Video', opportunity_item_type: 0, item_id: null, quantity: '1.0' },
              { name: 'Kamera', opportunity_item_type: 1, item_type: 'Product', item_id: 9, quantity: '2.0' },
              { name: 'Akku', opportunity_item_type: 2, item_type: 'Product', item_id: 10, quantity: '4.0', accessory_inclusion_type: 2, accessory_mode: 0 },
              { name: 'Gehäuse', opportunity_item_type: 2, item_type: 'Product', item_id: 11, quantity: '2.0', accessory_mode: 2 },
              { name: 'Operator', opportunity_item_type: 1, item_type: 'Service', item_id: 3, quantity: '1.0' },
            ],
          },
        },
      }
    }
    await speichere('currentrms', 'token', 'KEY', felder)
    const liste = (await rufe('erp:projects', 'currentrms', felder, 'mess')) as { projekte: { status: string }[] }
    expect(liste.projekte[0].status).toBe('Reserved')
    expect(anfragen[0].query.get('filtermode')).toBe('all')
    expect(anfragen[0].query.get('q[s][]')).toBe('id desc')

    const zeilen = await rufe('erp:lines', 'currentrms', felder, '5')
    expect(anfragen.at(-1)?.query.get('include[]')).toBe('opportunity_items')
    const bericht = reconcileErp([], [], zeilen as never, 'fremd')
    expect(bericht.rows.map((r) => [r.label, r.erpQty])).toEqual([
      ['Akku', 4],
      ['Kamera', 2],
    ])
    expect(bericht.ignored.map((i) => i.label)).toEqual(['Video', 'Gehäuse', 'Operator'])
  })

  it('verwechselt „Positionen fehlen" nicht mit „nichts reserviert"', async () => {
    await speichere('currentrms', 'token', 'KEY', felder)
    antworte = () => ({ json: { opportunity: { id: 5 } } })
    await expect(rufe('erp:lines', 'currentrms', felder, '5')).rejects.toThrow('ohne Positionen')
    antworte = () => ({ json: { opportunity: { id: 5, opportunity_items: [] } } })
    expect(await rufe('erp:lines', 'currentrms', felder, '5')).toEqual([])
  })

  it('nennt bei 401 das Ablaufdatum der Schlüssel', async () => {
    await speichere('currentrms', 'token', 'ALT', felder)
    antworte = () => ({ status: 401 })
    expect(await rufe('erp:test', 'currentrms', felder)).toMatchObject({
      ok: false,
      meldung: expect.stringContaining('90 Tagen'),
    })
  })
})

describe('Flex', () => {
  const felder = { subdomain: 'firma' }
  const L = '838a13a0-8492-11ee-9ae0-e2999141f70a'
  const knoten = (id: string, displayName: string, requiredQty: number, group = false) => ({
    id,
    displayName,
    resourceId: group ? null : `r-${displayName}`,
    group,
    leaf: !group,
    lineQtyInfo: { requiredQty },
  })

  it('steigt in Gruppen ab, blättert und zählt jeden Artikel einmal', async () => {
    antworte = (a) => {
      if (a.kopf['x-auth-token'] !== 'KEY') return { status: 401 }
      if (a.pfad === '/f5/api/element/search') {
        return { json: { content: [{ id: L, documentNumber: '26-0001', definitionName: 'Pull Sheet' }], totalPages: 1 } }
      }
      if (a.pfad === '/f5/api/eqlist-line-item/nodes-by-ids') {
        return { json: [knoten('g1', 'Video\n', 0, true), knoten('a1', 'Strip', 1)] }
      }
      if (a.pfad === '/f5/api/eqlist-line-item/node-list/g1') {
        return a.query.get('page') === '0'
          ? { json: { content: [knoten('a2', 'SDI 5', 6), knoten('g2', 'FOH', 0, true)], totalPages: 2 } }
          : { json: { content: [knoten('a3', 'SDI 10', 2)], totalPages: 2 } }
      }
      if (a.pfad === '/f5/api/eqlist-line-item/node-list/g2') {
        return { json: { content: [knoten('a4', 'SDI 5', 1)], totalPages: 1 } }
      }
      return { status: 404 }
    }
    await speichere('flex', 'token', 'KEY', felder)
    expect(await rufe('erp:projects', 'flex', felder, '26-')).toMatchObject({
      projekte: [{ id: L, nummer: '26-0001', status: 'Pull Sheet' }],
      abgeschnitten: false,
    })
    const zeilen = await rufe('erp:lines', 'flex', felder, L)
    expect(reconcileErp([], [], zeilen as never, 'fremd').rows.map((r) => [r.label, r.erpQty])).toEqual([
      ['SDI 10', 2],
      ['SDI 5', 7],
      ['Strip', 1],
    ])
    expect(anfragen.filter((a) => a.pfad.includes('node-list')).every((a) => a.query.get('equipmentListId') === L)).toBe(true)
    expect(anfragen.every((a) => a.host === 'firma.flexrentalsolutions.com')).toBe(true)
  })

  it('nennt Pfade, die die Installation nicht führt', async () => {
    const paths: Record<string, unknown> = { '/api/element/search': {}, '/api/eqlist-line-item/nodes-by-ids': {} }
    antworte = (a) => ({ json: a.pfad.endsWith('api-docs') ? { paths } : { content: [], totalPages: 0 } })
    await speichere('flex', 'token', 'KEY', felder)
    expect(await rufe('erp:test', 'flex', felder)).toMatchObject({
      ok: false,
      fehlendePfade: ['/api/eqlist-line-item/node-list/{id}'],
    })
    paths['/api/eqlist-line-item/node-list/{parentLineItemId}'] = {}
    expect(await rufe('erp:test', 'flex', felder)).toMatchObject({ ok: true })
  })

  it('verlangt einen Suchbegriff', async () => {
    await speichere('flex', 'token', 'KEY', felder)
    await expect(rufe('erp:projects', 'flex', felder, ' ')).rejects.toThrow('Suchbegriff')
  })
})

describe('keine geratenen Zahlen', () => {
  const felder = { subdomain: 'firma' }
  it.each([[undefined], ['1,000'], ['viele'], [null]])('Menge %j bricht ab statt 1 anzunehmen', async (quantity) => {
    await speichere('currentrms', 'token', 'KEY', felder)
    antworte = () => ({
      json: { opportunity: { opportunity_items: [{ name: 'Kamera', opportunity_item_type: 1, item_id: 1, quantity }] } },
    })
    await expect(rufe('erp:lines', 'currentrms', felder, '5')).rejects.toThrow('ohne lesbare Menge')
  })

  it('eine Anmeldeseite mit Status 200 ist keine leere Reservierung', async () => {
    await speichere('currentrms', 'token', 'KEY', felder)
    antworte = () => ({ html: '<html>Login</html>' })
    await expect(rufe('erp:lines', 'currentrms', felder, '5')).rejects.toThrow('kein JSON')
  })
})

describe('das Geheimnis geht nur an seine Adresse', () => {
  it('eine andere Adresse aus dem Renderer löst keine Anfrage aus', async () => {
    await speichere('easyjob', 'password', 'GEHEIM', { host: 'https://easyjob.firma.example', user: 'api' })
    const fremd = { host: basis, user: 'api' }
    expect(await rufe('erp:test', 'easyjob', fremd)).toMatchObject({
      ok: false,
      meldung: expect.stringContaining('hat sich geändert'),
    })
    await expect(rufe('erp:projects', 'easyjob', fremd, '')).rejects.toThrow('hat sich geändert')
    await expect(rufe('erp:lines', 'easyjob', fremd, '1')).rejects.toThrow('hat sich geändert')
    expect(anfragen).toEqual([])
  })

  it('eine Umleitung wird nicht verfolgt', async () => {
    await speichere('flex', 'token', 'KEY', { subdomain: 'firma' })
    antworte = (a) => (a.pfad === '/fremd' ? { json: { content: [] } } : { status: 302, location: `${basis}/fremd` })
    await expect(rufe('erp:projects', 'flex', { subdomain: 'firma' }, 'x')).rejects.toThrow('leitet')
    expect(anfragen.map((a) => a.pfad)).not.toContain('/fremd')
  })

  it('kein Kanal gibt ein Geheimnis zurück, auch nicht im Fehlertext', async () => {
    const GEHEIM = 'KANARIENVOGEL-4711'
    const adressen: Record<string, Record<string, string>> = {
      easyjob: { host: basis, user: 'api' },
      hirehop: { host: 'hirehop.net' },
      currentrms: { subdomain: 'firma' },
      flex: { subdomain: 'firma' },
    }
    for (const status of [200, 401, 500]) {
      antworte = () => ({ status, json: { access_token: 'T', data: [], opportunities: [], content: [], rows: [] } })
      for (const a of Object.values(ERP_ADAPTER)) {
        const f = adressen[a.vendor]
        for (const feld of a.felder.filter((x) => x.geheim)) await speichere(a.vendor, feld.key, GEHEIM, f)
        for (const [name, args] of [
          ['erp:vendors', []],
          ['erp:has-secrets', [a.vendor]],
          ['erp:test', [a.vendor, f]],
          ['erp:projects', [a.vendor, f, 'x']],
          ['erp:lines', [a.vendor, f, '1']],
        ] as const) {
          const aus = await rufe(name, ...args).then(
            (r) => JSON.stringify(r),
            (e: Error) => `${e.message}\n${JSON.stringify(e)}`,
          )
          expect(aus, `${name} (${a.vendor}, ${status})`).not.toContain(GEHEIM)
        }
      }
    }
  }, 60_000)

  it('Löschen nimmt Geheimnis und Adressbindung mit', async () => {
    await speichere('flex', 'token', 'KEY', { subdomain: 'firma' })
    await rufe('erp:delete-secrets', 'flex')
    expect(bund.size).toBe(0)
  })

  it('säubert Kopierreste, aber keine Schlüssel', async () => {
    const nach = async (wert: string) => {
      await speichere('hirehop', 'token', wert, { host: 'hirehop.net' })
      return bund.get('erp-hirehop-token')
    }
    expect(await nach('\uFEFFBearer abc\u200B ')).toBe('abc')
    expect(await nach('tokenabc')).toBe('tokenabc')
  })

  it('ein erfundener Anbieter oder ein offenes Feld wird nicht gespeichert', async () => {
    await expect(speichere('constructor', 'x', 'y', {})).rejects.toThrow('Unbekannte Mietsoftware')
    await expect(speichere('easyjob', 'host', 'y', { host: basis })).rejects.toThrow('kein Geheimnis')
  })
})

describe('Main und Renderer meinen dasselbe', () => {
  it('dieselben Anbieter', () => {
    expect([...ERP_VENDOR_IDS].sort()).toEqual(Object.keys(ERP_ADAPTER).sort())
  })

  it('dieselbe Zeilenform', () => {
    const felder = interfaceKeys(adapterSrc, 'ErpApiLine')
    expect(felder.length).toBeGreaterThan(4)
    expect([...felder].sort()).toEqual([...interfaceKeys(reconcileSrc, 'ErpLine')].sort())
  })

  it('jedes Feld hat eine Beschriftung', () => {
    for (const a of Object.values(ERP_ADAPTER)) {
      for (const f of a.felder) {
        expect(erpFeldText((_k, text) => text, a.vendor, f.key).label, `${a.vendor}.${f.key}`).not.toBe(f.key)
      }
    }
  })
})
