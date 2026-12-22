// ───────────────────────────────────────────────────────────────────────────
// easyjob (protonic software) -- WebApi-Dienst auf dem Server des Kunden.
//
// ─── BELEG ─────────────────────────────────────────────────────────────────
//
// Die Postman-Dokumentation des Herstellers („easyjob WebApi",
// documenter.getpostman.com/view/17814395/UVR8onMz, gelesen 2026-12-22). Alle
// Pfade und Feldnamen hier stehen dort mit Beispielantwort.
//
//   POST /token                               urlencoded, grant_type=password
//   GET  /api.json/Common/GetGlobalWebSettings  ohne Anmeldung, nennt die Fassung
//   GET  /api.json/Jobs/List/                 Auftraege in einem Zeitraum
//   GET  /api.json/Items/BillOfItems/?id=     Materialliste EINES Jobs
//
// Vorgabe des Herstellers: „Always use the Header ej-webapi-client:
// ThirdParty to get access to all possible functions".
//
// ─── JOB, NICHT PROJEKT ────────────────────────────────────────────────────
//
// In easyjob haengt das Material am Job; ein Projekt hat mehrere („20-0020.02",
// „20-0020.07"), oft fuer verschiedene Tage und mit demselben Material. Ueber
// ein Projekt zu summieren zaehlte dieses Material doppelt. Ausgewaehlt wird
// deshalb ein Job.
//
// ─── WAS DIE DOKU OFFEN LAESST ─────────────────────────────────────────────
//
// `BillOfItems` fuehrt `IdST2JT` (Zeilenart, im Beispiel immer 1), erklaert
// die Werte aber nicht. Ob Set-Inhalte als eigene Zeilen kommen, steht dort
// auch nicht. Es wird deshalb nichts weggelassen: eine Zeile zu viel sieht
// man im Abgleich, eine fehlende nicht.
// ───────────────────────────────────────────────────────────────────────────
import type { AxiosInstance } from 'axios'
import {
  auftragsZeitraum,
  idText,
  menge,
  tag,
  text,
  type ErpAdapter,
  type ErpApiLine,
  type ErpApiProjekt,
  type ErpApiProjektListe,
  type ErpApiTest,
  type ErpConfig,
} from './erpAdapter.js'
import { ErpHttpFehler, erzeugeClient, erzeugeDrossel, fehlerText, holen, pruefeBasisUrl } from './erpHttp.js'

const ANBIETER = 'easyjob'

/** Kein veroeffentlichtes Limit. Der Server steht beim Kunden und bedient
 *  nebenbei dessen Tagesgeschaeft. */
const MINDESTABSTAND_MS = 150

const KOPF = { 'ej-webapi-client': 'ThirdParty' }

export const EASYJOB_PFADE = {
  anmeldung: '/token',
  fassung: '/api.json/Common/GetGlobalWebSettings',
  jobs: '/api.json/Jobs/List/',
  material: '/api.json/Items/BillOfItems/',
} as const

interface Sitzung {
  token: string
  gueltigBis: number
}
/** Bearer-Token je Server und Benutzer, nur im Speicher. */
const sitzungen = new Map<string, Sitzung>()

/** Nach einem geaenderten oder geloeschten Passwort. */
export const easyjobSitzungVergessen = (): void => sitzungen.clear()

const drosseln = erzeugeDrossel(MINDESTABSTAND_MS)

const anmelden = async (basis: string, benutzer: string, passwort: string): Promise<Sitzung> => {
  const client = erzeugeClient(basis, KOPF)
  try {
    const antwort = await drosseln(() =>
      client.post<{ access_token?: unknown; expires_in?: unknown }>(
        EASYJOB_PFADE.anmeldung,
        new URLSearchParams({ grant_type: 'password', username: benutzer, password: passwort }).toString(),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' } },
      ),
    )
    const token = text(antwort.data?.access_token)
    if (!token) throw new Error('Die Anmeldung lieferte kein access_token.')
    const sekunden = typeof antwort.data.expires_in === 'number' ? antwort.data.expires_in : 0
    // Eine Minute Abstand, damit das Token nicht mitten im Abruf ablaeuft.
    return { token, gueltigBis: Date.now() + Math.max(0, sekunden - 60) * 1000 }
  } catch (fehler) {
    const leib = (fehler as { response?: { data?: { error?: unknown } } })?.response?.data
    // Der Hersteller antwortet auf ein falsches Passwort mit 400, nicht 401.
    if (leib?.error === 'invalid_grant') throw new ErpHttpFehler('easyjob: Benutzername oder Passwort ist falsch.')
    throw new ErpHttpFehler(fehlerText(fehler, ANBIETER, EASYJOB_PFADE.anmeldung))
  }
}

const zugang = (cfg: ErpConfig) => {
  const basis = pruefeBasisUrl(cfg.host ?? '', ANBIETER)
  const benutzer = (cfg.user ?? '').trim()
  if (!benutzer) throw new Error('Kein easyjob-Benutzer eingetragen — Einstellungen → Integrationen.')
  if (!cfg.password) throw new Error('Kein easyjob-Passwort hinterlegt — Einstellungen → Integrationen.')
  return { basis, benutzer, passwort: cfg.password }
}

/** Ein angemeldeter GET. Ein 401 heisst meist „Token abgelaufen": einmal neu
 *  anmelden, dann gilt die Antwort. */
const lesen = async <T>(cfg: ErpConfig, pfad: string, params?: Record<string, string | number>): Promise<T> => {
  const { basis, benutzer, passwort } = zugang(cfg)
  const schluessel = `${basis}|${benutzer}`
  const einmal = async (): Promise<T> => {
    let s = sitzungen.get(schluessel)
    if (!s || s.gueltigBis <= Date.now()) {
      s = await anmelden(basis, benutzer, passwort)
      sitzungen.set(schluessel, s)
    }
    const client: AxiosInstance = erzeugeClient(basis, { ...KOPF, Authorization: `Bearer ${s.token}` })
    return holen<T>(client, drosseln, pfad, ANBIETER, params ? { params } : undefined)
  }
  try {
    return await einmal()
  } catch (fehler) {
    if (!(fehler instanceof ErpHttpFehler) || fehler.status !== 401) throw fehler
    sitzungen.delete(schluessel)
    return einmal()
  }
}

interface Job {
  Id?: unknown
  Number?: unknown
  Caption?: unknown
  DayTimeOut?: unknown
  JobState?: unknown
}

interface Position {
  IdST?: unknown
  Caption?: unknown
  Qty?: unknown
}

const liste = <T>(daten: unknown, pfad: string): T[] => {
  if (!Array.isArray(daten)) throw new Error(`easyjob (${pfad}): erwartet war eine Liste.`)
  return daten as T[]
}

export const easyjobAdapter: ErpAdapter = {
  vendor: 'easyjob',
  name: ANBIETER,
  sucheNoetig: false,
  felder: [
    { key: 'host', geheim: false },
    { key: 'user', geheim: false },
    { key: 'password', geheim: true },
  ],

  ziel: (cfg) => pruefeBasisUrl(cfg.host ?? '', ANBIETER),

  async test(cfg): Promise<ErpApiTest> {
    try {
      const { basis } = zugang(cfg)
      // Erst ohne Anmeldung: so unterscheidet der Test „falsche Adresse" von
      // „falsches Passwort".
      const fassung = await holen<{ WebApiVersion?: unknown }>(
        erzeugeClient(basis, KOPF),
        drosseln,
        EASYJOB_PFADE.fassung,
        ANBIETER,
      )
      const version = text(fassung.WebApiVersion)
      if (!version) throw new Error('Unter dieser Adresse antwortet kein easyjob-WebApi-Dienst.')
      liste<Job>(
        await lesen(cfg, EASYJOB_PFADE.jobs, { style: 'List', startdate: tag(0), enddate: tag(1), searchtext: '' }),
        EASYJOB_PFADE.jobs,
      )
      return { ok: true, meldung: `Verbindung steht (WebApi ${version}), Aufträge sind lesbar.` }
    } catch (fehler) {
      return { ok: false, meldung: fehler instanceof Error ? fehler.message : String(fehler) }
    }
  },

  async projekte(cfg, suche): Promise<ErpApiProjektListe> {
    const zeitraum = auftragsZeitraum()
    const jobs = liste<Job>(
      await lesen(cfg, EASYJOB_PFADE.jobs, { style: 'List', startdate: zeitraum.von, enddate: zeitraum.bis, searchtext: suche.trim() }),
      EASYJOB_PFADE.jobs,
    )
    const projekte: ErpApiProjekt[] = []
    for (const j of jobs) {
      const id = idText(j.Id)
      if (!id) continue
      projekte.push({
        id,
        name: text(j.Caption) || `Job ${id}`,
        nummer: idText(j.Number) || undefined,
        start: text(j.DayTimeOut) || undefined,
        status: text(j.JobState) || undefined,
      })
    }
    return { projekte, abgeschnitten: false, zeitraum }
  },

  async zeilen(cfg, jobId): Promise<readonly ErpApiLine[]> {
    if (!/^\d+$/.test(jobId)) throw new Error('easyjob: keine gültige Job-Id übergeben.')
    const positionen = liste<Position>(
      await lesen(cfg, EASYJOB_PFADE.material, { id: jobId }),
      EASYJOB_PFADE.material,
    )
    return positionen.flatMap((p): ErpApiLine[] => {
      const name = text(p.Caption)
      if (!name) return []
      const artikel = idText(p.IdST)
      return [
        {
          // `IdST` ist der Artikel (StockType), `IdST2J` nur die Zeile.
          equipmentId: artikel === '0' ? '' : artikel,
          name,
          qty: menge(p.Qty, ANBIETER, name),
          kind: 'device',
          isSetChild: false,
        },
      ]
    })
  },
}
