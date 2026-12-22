// ───────────────────────────────────────────────────────────────────────────
// HireHop.
//
// ─── BELEG ─────────────────────────────────────────────────────────────────
//
// Oeffentliche Referenz des Herstellers (hirehop.com/api_documentation, API
// 1.3, gelesen 2026-12-22). Beide Pfade und alle Felder stehen dort.
//
// ─── WELCHE ZAHL DIE RICHTIGE IST ──────────────────────────────────────────
//
// `get_prep_list.php`, die Ruestliste: `ordered` ist „Total of how many
// required in the supplying list", also die gebuchte Menge. `scanned` und
// `remain` beschreiben den Packstand und taugen dafuer nicht. `job_data.php`
// liefert nur den Auftragskopf.
//
// ─── DAS LIMIT IST SCHARF ──────────────────────────────────────────────────
//
// „a maximum of 60 requests within a minute and/or 3 each second" -- und wer
// es drei Tage lang reisst, dessen Token macht HireHop ungueltig. 60 je Minute
// sind eine je Sekunde; auf 1,1 s gedrosselt kann eine lange Auftragsliste
// das Konto nicht kosten.
// ───────────────────────────────────────────────────────────────────────────
import {
  auftragsZeitraum,
  idText,
  menge,
  passtZurSuche,
  text,
  zahl,
  type ErpAdapter,
  type ErpApiLine,
  type ErpApiProjekt,
  type ErpApiProjektListe,
  type ErpApiTest,
  type ErpConfig,
} from './erpAdapter.js'
import { erzeugeClient, erzeugeDrossel, holen, hostAus } from './erpHttp.js'

const ANBIETER = 'HireHop'

/** „HireHop is running simultaneously on three domains." Andere Hosts bekommen
 *  das Token nicht. */
export const HIREHOP_HOSTS: readonly string[] = ['hirehop.net', 'myhirehop.com', 'myhirehop.co.uk']

const MINDESTABSTAND_MS = 1100

/** `rows` ist auf 10..100 begrenzt. */
const SEITE = 100
const MAX_SEITEN = 10

export const HIREHOP_PFADE = {
  auftraege: '/php_functions/search_list.php',
  ruestliste: '/modules/scanning/get_prep_list.php',
} as const

/** `kind` in der Suche: „1 job, 6 project". Material haengt am Job. */
const ART_JOB = 1

/** `TYPE` einer Ruestzeile: „0=heading, 1=sales, 2=rental, 3=custom, 4=labour,
 *  5=comment, 6=calculated". Material sind Verkauf, Miete und freie Artikel. */
const TYP_FREI = 3
const TYP_MATERIAL: readonly number[] = [1, 2, TYP_FREI]

const adresse = (cfg: ErpConfig): string => {
  const host = hostAus(cfg.host ?? '').replace(/^www\./, '')
  if (!host) throw new Error('Keine HireHop-Adresse eingetragen — Einstellungen → Integrationen.')
  if (!HIREHOP_HOSTS.includes(host)) {
    throw new Error(`"${host}" ist keine HireHop-Adresse. Möglich sind ${HIREHOP_HOSTS.join(', ')}.`)
  }
  return `https://${host}`
}

/** Eine Drossel fuer alle Aufrufe: das Limit gilt je Konto, nicht je Abruf. */
const drossel = erzeugeDrossel(MINDESTABSTAND_MS)

const erzeuge = (cfg: ErpConfig) => {
  const basis = adresse(cfg)
  if (!cfg.token) throw new Error('Kein HireHop-Token hinterlegt — Einstellungen → Integrationen.')
  // Im Kopf, nicht in der URL: eine URL landet in jedem Proxy-Protokoll.
  return erzeugeClient(basis, { 'X-TOKEN': cfg.token })
}

/** HireHop meldet Fehler mit Status 200 und einem `error`-Feld. */
const ohneFehler = <T extends { error?: unknown }>(daten: T, pfad: string): T => {
  if (daten.error) throw new Error(`HireHop (${pfad}) meldet Fehler ${String(daten.error)}.`)
  return daten
}

interface SuchZeile {
  ID?: unknown
  kind?: unknown
  NUMBER?: unknown
  JOB_NAME?: unknown
  JOB_DATE?: unknown
  OUT_DATE?: unknown
}

const suchen = async (cfg: ErpConfig, seite: number, rows: number) => {
  const { von, bis } = auftragsZeitraum()
  const daten = ohneFehler(
    await holen<{ data?: SuchZeile[]; total?: unknown; error?: unknown }>(
      erzeuge(cfg),
      drossel,
      HIREHOP_PFADE.auftraege,
      ANBIETER,
      { params: { jobs: 1, from_date: von, to_date: bis, page: seite, rows } },
    ),
    HIREHOP_PFADE.auftraege,
  )
  if (!Array.isArray(daten.data)) throw new Error(`HireHop (${HIREHOP_PFADE.auftraege}): die Auftragsliste fehlt.`)
  return { zeilen: daten.data, seiten: zahl(daten.total) ?? 1 }
}

/** „The local time of the client device" -- also ohne Umrechnung nach UTC. */
const ortszeit = (): string => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
}

export const hirehopAdapter: ErpAdapter = {
  vendor: 'hirehop',
  name: ANBIETER,
  sucheNoetig: false,
  felder: [
    { key: 'host', geheim: false },
    { key: 'token', geheim: true },
  ],

  ziel: adresse,

  async test(cfg): Promise<ErpApiTest> {
    try {
      await suchen(cfg, 1, 10)
      return { ok: true, meldung: 'Verbindung steht, Aufträge sind lesbar.' }
    } catch (fehler) {
      return { ok: false, meldung: fehler instanceof Error ? fehler.message : String(fehler) }
    }
  },

  async projekte(cfg, suche): Promise<ErpApiProjektListe> {
    const projekte: ErpApiProjekt[] = []
    const fertig = (abgeschnitten: boolean): ErpApiProjektListe => ({
      projekte: projekte.filter((p) => passtZurSuche(p, suche)),
      abgeschnitten,
      zeitraum: auftragsZeitraum(),
    })
    for (let seite = 1; seite <= MAX_SEITEN; seite++) {
      const { zeilen, seiten } = await suchen(cfg, seite, SEITE)
      for (const z of zeilen) {
        // Projekte mit auszuwaehlen waere gefaehrlich: `p12` und `j12` sind
        // zwei Dinge, und die Ruestliste kennt nur Jobs.
        if (zahl(z.kind) !== ART_JOB) continue
        const id = idText(z.ID).replace(/^j/i, '')
        if (!/^\d+$/.test(id)) continue
        projekte.push({
          id,
          name: text(z.JOB_NAME) || `Job ${id}`,
          nummer: idText(z.NUMBER) || undefined,
          start: text(z.OUT_DATE) || text(z.JOB_DATE) || undefined,
        })
      }
      if (zeilen.length === 0 || seite >= seiten) return fertig(false)
    }
    return fertig(true)
  },

  async zeilen(cfg, jobId): Promise<readonly ErpApiLine[]> {
    if (!/^\d+$/.test(jobId)) throw new Error('HireHop: keine gültige Auftragsnummer übergeben.')
    const daten = ohneFehler(
      await holen<{
        rows?: { TYPE?: unknown; LIST_ID?: unknown; TITLE?: unknown; ordered?: unknown }[]
        error?: unknown
      }>(erzeuge(cfg), drossel, HIREHOP_PFADE.ruestliste, ANBIETER, {
        // `kind`: „the scanning kind (should be 2)".
        params: {
          main_id: jobId,
          kind: 2,
          local: ortszeit(),
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        },
      }),
      HIREHOP_PFADE.ruestliste,
    )
    if (!Array.isArray(daten.rows)) throw new Error(`HireHop (${HIREHOP_PFADE.ruestliste}): die Rüstliste fehlt.`)

    return daten.rows.flatMap((r): ErpApiLine[] => {
      const name = text(r.TITLE)
      if (!name) return []
      const typ = zahl(r.TYPE)
      const artikel = idText(r.LIST_ID)
      if (typ === null || !TYP_MATERIAL.includes(typ)) {
        // Ueberschrift, Kommentar, Personal, Rechenzeile: kein Material, aber
        // der Abgleich zaehlt sie als „nicht gezaehlt" mit auf.
        return [{ equipmentId: '', name, qty: 0, kind: 'comment', isSetChild: false }]
      }
      return [
        {
          // Miete, Verkauf und freie Artikel zaehlen getrennt; ohne die Art
          // davor waeren Mietartikel 12 und Verkaufsartikel 12 dasselbe.
          equipmentId: typ === TYP_FREI || !artikel ? '' : `${typ}:${artikel}`,
          name,
          qty: menge(r.ordered, ANBIETER, name),
          kind: 'device',
          isSetChild: false,
        },
      ]
    })
  },
}
