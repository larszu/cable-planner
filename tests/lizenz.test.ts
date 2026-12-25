// Free/Pro nach lz-lizenz (#1485): echte Ed25519-Lizenzen mit einem
// Wegwerf-Schlüssel aus diesem Test — der öffentliche Testschlüssel aus
// lz-lizenz/testvektoren steht nur im Build-/Test-Guard und nie im Renderer.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import * as L from '../src/renderer/lib/lizenz'
import { setzeLizenzpflicht } from '../src/renderer/vendor/lz-lizenz/index.js'
import katalog from '../src/renderer/vendor/lz-lizenz/produkte.json'
import { STORAGE_KEYS } from '../src/renderer/lib/storageKeys'
import { modulAktiv } from '../src/renderer/store/settingsStore'
import { DEFAULT_ENABLED } from '../src/renderer/lib/modules'
// @ts-expect-error — .mjs ohne Typen
import { pruefeSchluessel, leseTabelle, TESTSCHLUESSEL } from '../scripts/lizenz-schluessel.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const roh = publicKey.export({ format: 'jwk' }).x as string
const SCHLUESSEL = { 'wegwerf-1': roh }

function lizenz(inhalt: Record<string, unknown>, schluessel: KeyObject = privateKey): string {
  const daten = Buffer.from(
    JSON.stringify({
      v: 1,
      id: 'L-TEST',
      edition: 'pro',
      kaeufer: 'k_' + '0'.repeat(24),
      ausgestellt: '2026-12-01',
      ...inhalt,
    }),
  ).toString('base64url')
  const signatur = sign(null, Buffer.from('lz-lizenz/1.' + daten), schluessel).toString('base64url')
  return JSON.stringify({ format: 'lz-lizenz/1', schluessel: 'wegwerf-1', daten, signatur })
}

function speicher() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    m,
  }
}

const produkt = (katalog as { produkte: Record<string, { free: string[]; pro: string[]; lizenzpflicht: boolean }> })
  .produkte[L.PRODUKT]

let s: ReturnType<typeof speicher>
beforeEach(() => {
  s = speicher()
  L.entfernen({ speicher: s })
})
afterEach(() => setzeLizenzpflicht(L.PRODUKT, undefined))

describe('Katalog-Standard (Lizenzpflicht aus bis zum Shop-Start)', () => {
  it('sperrt nichts: jede Pro-Funktion ist frei, Neu anlegen unbegrenzt, Rentman-Modul schaltbar', () => {
    expect(produkt.lizenzpflicht).toBe(false)
    expect(L.lizenzpflichtAn()).toBe(false)
    for (const f of produkt.pro) expect(L.darfFunktion(f as L.ProFunktion), f).toBe(true)
    for (const f of L.ABGEFRAGT) expect(L.istGesperrt(f)).toBe(false)
    for (let i = 0; i < 5; i++) L.merkeNeuAngelegt(`p${i}`, s)
    expect(L.darfNeuAnlegen(s)).toBe(true)
    expect(modulAktiv({ ...DEFAULT_ENABLED, rentman: true }, 'rentman')).toBe(true)
  })
})

describe('mit eingeschalteter Lizenzpflicht, ohne Lizenz (Free)', () => {
  beforeEach(() => setzeLizenzpflicht(L.PRODUKT, true))

  it('Device Library, eigene Racks und Rentman sind gesperrt', () => {
    expect(L.istGesperrt('device-library')).toBe(true)
    expect(L.istGesperrt('eigene-racks')).toBe(true)
    expect(L.istGesperrt('rentman')).toBe(true)
    expect(modulAktiv({ ...DEFAULT_ENABLED, rentman: true }, 'rentman')).toBe(false)
    // Andere Module bleiben, was eingestellt ist.
    expect(modulAktiv({ ...DEFAULT_ENABLED, netbox: true }, 'netbox')).toBe(true)
  })

  it('genau ein „Neu anlegen“; dasselbe Projekt zählt einmal', () => {
    expect(L.angelegteProjekte(s)).toBe(0)
    expect(L.darfNeuAnlegen(s)).toBe(true)
    L.merkeNeuAngelegt('a', s)
    L.merkeNeuAngelegt('a', s)
    expect(L.angelegteProjekte(s)).toBe(1)
    expect(L.darfNeuAnlegen(s)).toBe(false)
  })

  it('kaputter Zähler sperrt nicht aus', () => {
    s.setItem(STORAGE_KEYS.lizenzNeuAngelegt, '{kein json')
    expect(L.darfNeuAnlegen(s)).toBe(true)
  })

  it('gültige Lizenz schaltet alles frei, Neustart bleibt Pro, Entfernen läuft Free', async () => {
    L.merkeNeuAngelegt('a', s)
    const text = lizenz({ produkt: L.PRODUKT, updatesBis: '2099-12-31' })
    const e = await L.einspielen(text, { speicher: s, schluessel: SCHLUESSEL })
    expect(e.gueltig).toBe(true)
    expect(L.laeuftAlsPro()).toBe(true)
    for (const f of L.ABGEFRAGT) expect(L.istGesperrt(f), f).toBe(false)
    expect(L.darfNeuAnlegen(s)).toBe(true)
    expect(s.getItem(STORAGE_KEYS.lizenz)).toBe(text)

    // Neustart: aus dem Speicher wieder Pro
    L.entfernen({ speicher: speicher() })
    expect(L.laeuftAlsPro()).toBe(false)
    await L.ladeGespeicherte({ speicher: s, schluessel: SCHLUESSEL })
    expect(L.laeuftAlsPro()).toBe(true)

    // Entfernen: Free, der Projektzähler bleibt (nichts geht verloren)
    L.entfernen({ speicher: s })
    expect(s.getItem(STORAGE_KEYS.lizenz)).toBeNull()
    expect(L.laeuftAlsPro()).toBe(false)
    expect(L.angelegteProjekte(s)).toBe(1)
  })

  it('Updates vor diesem Release abgelaufen: läuft Free, Datei bleibt für die Verlängerung', async () => {
    const text = lizenz({ produkt: L.PRODUKT, ausgestellt: '2025-01-01', updatesBis: '2025-12-31' })
    const e = await L.einspielen(text, { speicher: s, schluessel: SCHLUESSEL })
    expect(e.gueltig).toBe(false)
    expect(e.grund).toBe('updates-abgelaufen')
    expect(L.laeuftAlsPro()).toBe(false)
    expect(L.istGesperrt('rentman')).toBe(true)
    expect(s.getItem(STORAGE_KEYS.lizenz)).toBe(text)
  })

  it('eine ältere Lizenzdatei ersetzt keine neuere: Pro bleibt, auch nach dem Neustart', async () => {
    const opt = { speicher: s, schluessel: SCHLUESSEL }
    const neu = lizenz({ produkt: L.PRODUKT, updatesBis: '2098-12-01' })
    await L.einspielen(neu, opt)
    // Abgelaufen; noch gültig, aber kürzer.
    for (const updatesBis of ['2026-01-01', '2097-12-01']) {
      const e = await L.einspielen(lizenz({ produkt: L.PRODUKT, ausgestellt: '2025-01-01', updatesBis }), opt)
      expect(e.lizenz?.updatesBis, updatesBis).toBe('2098-12-01')
      expect(e.behalten).toBe(true)
      expect(L.laeuftAlsPro()).toBe(true)
      expect(s.getItem(STORAGE_KEYS.lizenz)).toBe(neu)
    }
    await L.ladeGespeicherte(opt)
    expect(L.laeuftAlsPro()).toBe(true)

    // Die Verlängerung ersetzt die alte weiterhin, und eine unlesbare gespeicherte steht nicht im Weg.
    const laenger = lizenz({ produkt: L.PRODUKT, updatesBis: '2099-12-01' })
    expect((await L.einspielen(laenger, opt)).behalten).toBeUndefined()
    expect(s.getItem(STORAGE_KEYS.lizenz)).toBe(laenger)
    s.setItem(STORAGE_KEYS.lizenz, 'kaputt')
    expect((await L.einspielen(neu, opt)).gueltig).toBe(true)
    expect(s.getItem(STORAGE_KEYS.lizenz)).toBe(neu)
  })

  it('anderes Produkt, manipuliert oder unbekannter Schlüssel: Free, nichts gespeichert', async () => {
    const fremd = await L.einspielen(lizenz({ produkt: 'lz-scopes', updatesBis: '2099-12-31' }), {
      speicher: s,
      schluessel: SCHLUESSEL,
    })
    expect(fremd.grund).toBe('produkt')
    const echt = JSON.parse(lizenz({ produkt: L.PRODUKT, updatesBis: '2099-12-31' })) as Record<string, string>
    const falsch = { ...echt, daten: echt.daten.slice(0, -2) + 'AA' }
    const manip = await L.einspielen(JSON.stringify(falsch), { speicher: s, schluessel: SCHLUESSEL })
    expect(manip.gueltig).toBe(false)
    // Mit den eingebauten Produktivschlüsseln ist eine Wegwerf-Signatur nichts wert.
    const prod = await L.einspielen(lizenz({ produkt: L.PRODUKT, updatesBis: '2099-12-31' }), { speicher: s })
    expect(prod.grund).toBe('schluessel-unbekannt')
    expect(s.getItem(STORAGE_KEYS.lizenz)).toBeNull()
    expect(L.laeuftAlsPro()).toBe(false)
  })
})

describe('Update innerhalb des Lizenz-Zeitraums (#1544)', () => {
  const pro = (updatesBis: string) =>
    ({ gueltig: true, grund: 'ok', edition: 'pro', verlaengerungFuerNeuere: false, lizenz: { v: 1, id: 'L', produkt: L.PRODUKT, edition: 'pro', kaeufer: 'k', ausgestellt: '2026-12-01', updatesBis } }) as const

  it('letzter berechtigter Tag ja, erster Tag danach nein', () => {
    setzeLizenzpflicht(L.PRODUKT, true)
    expect(L.updateDeckt('2027-12-31T22:00:00.000Z', pro('2027-12-31'))).toBe(true)
    expect(L.updateDeckt('2028-01-01T00:00:00.000Z', pro('2027-12-31'))).toBe(false)
  })

  it('ohne Lizenz oder Lizenzpflicht hält nichts auf, gültige Pro-Version bleibt bei unbekanntem Datum geschützt', () => {
    expect(L.updateDeckt('2028-01-01', pro('2027-12-31'))).toBe(true)
    setzeLizenzpflicht(L.PRODUKT, true)
    expect(L.updateDeckt('2028-01-01', undefined)).toBe(true)
    expect(L.updateDeckt(undefined, pro('2027-12-31'))).toBe(false)
    expect(L.updateDeckt('2027-02-31', pro('2027-12-31'))).toBe(false)
    expect(L.updateDeckt('unknown', pro('2027-12-31'))).toBe(false)
    expect(L.updateDeckt(undefined, undefined)).toBe(true)
  })
})

describe('Katalog und Code passen zusammen', () => {
  it('Tippfehler in Funktionsnamen werfen', () => {
    expect(() => L.darfFunktion('device-libary' as L.ProFunktion)).toThrow()
  })

  it('jede Pro-Kennung des Katalogs ist abgefragt oder bewusst als „noch nicht abgefragt“ gelistet', () => {
    const bekannt = [...L.ABGEFRAGT, ...L.NOCH_NICHT_ABGEFRAGT].sort()
    expect(bekannt).toEqual([...produkt.pro].sort())
    expect(produkt.free).toContain('ein-projekt')
  })

  it('jede abgefragte Kennung steht an einer Stelle der Oberfläche, nicht nur in lib/lizenz.ts', () => {
    const wurzel = join(__dirname, '../src/renderer')
    const dateien: string[] = []
    const lauf = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n)
        if (n === 'vendor') continue
        if (statSync(p).isDirectory()) lauf(p)
        else if (/\.tsx?$/.test(n) && !p.endsWith('lib/lizenz.ts') && !p.endsWith('ProSchloss.tsx') && !p.endsWith('proHinweis.ts')) dateien.push(p)
      }
    }
    lauf(wurzel)
    const text = dateien.map((p) => readFileSync(p, 'utf8')).join('\n')
    for (const f of L.ABGEFRAGT) {
      if (f === 'projekte-unbegrenzt') {
        expect(text).toMatch(/darfNeuAnlegen\(\)/)
        continue
      }
      expect(text, f).toMatch(new RegExp(`['"]${f}['"]`))
    }
  })
})

describe('Release-Sperre (scripts/lizenz-schluessel.mjs)', () => {
  it('der eingebaute Stand ist ok: Produktivschlüssel, kein Testschlüssel', () => {
    expect(pruefeSchluessel(readFileSync(join(__dirname, '../src/renderer/lib/lizenz.ts'), 'utf8'))).toEqual([])
    expect(Object.keys(L.SCHLUESSEL)).toEqual(['lz-2027-a'])
  })

  it('Testschlüssel oder leere Liste sperren den Release', () => {
    const mitTest = `export const SCHLUESSEL: X = Object.freeze({ 'test-1': '${TESTSCHLUESSEL['test-1']}' })\nexport const TESTSCHLUESSEL: X = Object.freeze({ 'test-1': '${TESTSCHLUESSEL['test-1']}' })`
    expect(pruefeSchluessel(mitTest).length).toBeGreaterThan(0)
    expect(pruefeSchluessel(`export const SCHLUESSEL = Object.freeze({ 'prod-alias': '${TESTSCHLUESSEL['test-1']}' })`).length).toBeGreaterThan(0)
    expect(pruefeSchluessel('export const SCHLUESSEL = Object.freeze({})').length).toBeGreaterThan(0)
    expect(leseTabelle(mitTest, 'SCHLUESSEL')).toEqual({ 'test-1': TESTSCHLUESSEL['test-1'] })
  })
})
