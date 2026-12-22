// ───────────────────────────────────────────────────────────────────────────
// Current RMS -- heisst seit 2026 OnRent Events (Klipboard).
//
// ─── BELEG ─────────────────────────────────────────────────────────────────
//
// Aus dem Help-Center des Herstellers (gelesen 2026-12-22): Basis
// `https://api.current-rms.com/api/v1`, Koepfe `X-SUBDOMAIN` und
// `X-AUTH-TOKEN` (ab Februar 2027 der einzige Weg), 1.800 Anfragen je
// 10 Minuten, Schluessel laufen nach 90 bzw. 180 Tagen ab.
//
// Die Endpunkt-Referenz liegt hinter der Anmeldung. Pfade und Feldbedeutungen
// stammen deshalb aus einer oeffentlichen, an der echten API erprobten
// Aufzeichnung: github.com/anthonydavis94/current-rms-claude-connector,
// `docs/FINDINGS.md`. Daraus, jeweils woertlich:
//
//   „`filtermode=all` is needed to see every opportunity"
//   „Opportunity paging caps at 25 per page"
//   „A single job with include[]=… embeds its lines; a bare GET doesn't."
//   „Unknown filters are silently ignored" -- deshalb wird hier im Client
//    gesucht und nicht mit einem Filter, der vielleicht keiner ist.
//   „401 is overloaded": auch ein abgelaufener Schluessel antwortet so.
// ───────────────────────────────────────────────────────────────────────────
import {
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
import { ErpHttpFehler, erzeugeClient, erzeugeDrossel, holen, kundenteil } from './erpHttp.js'

const ANBIETER = 'OnRent Events (Current RMS)'
const BASIS = 'https://api.current-rms.com/api/v1'

/** 1.800 je 10 Minuten sind 3/s. */
const MINDESTABSTAND_MS = 400
const SEITE = 25
const MAX_SEITEN = 20

export const CURRENTRMS_PFADE = {
  auftraege: '/opportunities',
  auftrag: '/opportunities/{id}',
} as const

/** `opportunity_item_type`: 0 Gruppe, 1 Hauptposition, 2 Zubehoer. */
const TYP_GRUPPE = 0
/** `accessory_mode`: 0 Zubehoer, 1 Sicherung, 2 Bestandteil. */
const ZUBEHOER_BESTANDTEIL = 2

interface Position {
  name?: unknown
  quantity?: unknown
  item_id?: unknown
  item_type?: unknown
  opportunity_item_type?: unknown
  accessory_mode?: unknown
}

interface Auftrag {
  id?: unknown
  subject?: unknown
  number?: unknown
  starts_at?: unknown
  status_name?: unknown
  opportunity_items?: unknown
}

const subdomain = (cfg: ErpConfig): string => kundenteil(cfg.subdomain ?? '', 'current-rms.com', ANBIETER)

const drossel = erzeugeDrossel(MINDESTABSTAND_MS)

const erzeuge = (cfg: ErpConfig) => {
  const kunde = subdomain(cfg)
  if (!cfg.token) throw new Error(`Kein ${ANBIETER}-Schlüssel hinterlegt — Einstellungen → Integrationen.`)
  return erzeugeClient(BASIS, { 'X-SUBDOMAIN': kunde, 'X-AUTH-TOKEN': cfg.token })
}

const seiteHolen = async (cfg: ErpConfig, page: number, per_page: number): Promise<Auftrag[]> => {
  const daten = await holen<{ opportunities?: Auftrag[] }>(
    erzeuge(cfg),
    drossel,
    CURRENTRMS_PFADE.auftraege,
    ANBIETER,
    { params: { filtermode: 'all', 'q[s][]': 'id desc', page, per_page } },
  )
  if (!Array.isArray(daten.opportunities)) throw new Error(`${ANBIETER}: die Auftragsliste fehlt in der Antwort.`)
  return daten.opportunities
}

export const currentRmsAdapter: ErpAdapter = {
  vendor: 'currentrms',
  name: ANBIETER,
  sucheNoetig: false,
  felder: [
    { key: 'subdomain', geheim: false },
    { key: 'token', geheim: true },
  ],

  ziel: (cfg) => `${BASIS}#${subdomain(cfg)}`,

  async test(cfg): Promise<ErpApiTest> {
    try {
      await seiteHolen(cfg, 1, 1)
      return { ok: true, meldung: 'Verbindung steht, Aufträge sind lesbar.' }
    } catch (fehler) {
      const meldung = fehler instanceof Error ? fehler.message : String(fehler)
      const abgelehnt = fehler instanceof ErpHttpFehler && (fehler.status === 401 || fehler.status === 403)
      return {
        ok: false,
        meldung: abgelehnt
          ? `${meldung} Schlüssel laufen hier nach 90 Tagen ab, nach dem ersten Wechsel nach 180. Außerdem muss ein Administrator die API-Bedingungen angenommen haben (System Setup → Integrations → API).`
          : meldung,
      }
    }
  },

  async projekte(cfg, suche): Promise<ErpApiProjektListe> {
    const projekte: ErpApiProjekt[] = []
    let abgeschnitten = true
    for (let seite = 1; seite <= MAX_SEITEN; seite++) {
      const auftraege = await seiteHolen(cfg, seite, SEITE)
      for (const a of auftraege) {
        const id = idText(a.id)
        if (!id) continue
        projekte.push({
          id,
          name: text(a.subject) || `Opportunity ${id}`,
          nummer: idText(a.number) || undefined,
          start: text(a.starts_at) || undefined,
          status: text(a.status_name) || undefined,
        })
      }
      if (auftraege.length < SEITE) {
        abgeschnitten = false
        break
      }
    }
    return { projekte: projekte.filter((p) => passtZurSuche(p, suche)), abgeschnitten }
  },

  async zeilen(cfg, auftragId): Promise<readonly ErpApiLine[]> {
    if (!/^\d+$/.test(auftragId)) throw new Error(`${ANBIETER}: keine gültige Auftrags-Id übergeben.`)
    const daten = await holen<{ opportunity?: Auftrag }>(
      erzeuge(cfg),
      drossel,
      CURRENTRMS_PFADE.auftrag.replace('{id}', auftragId),
      ANBIETER,
      { params: { 'include[]': 'opportunity_items' } },
    )
    const positionen = daten.opportunity?.opportunity_items
    // Fehlt das Feld, wurde `include[]` nicht beachtet. Das ist keine leere
    // Reservierung -- eine leere kommt als `[]`.
    if (!Array.isArray(positionen)) throw new Error(`${ANBIETER}: der Auftrag kam ohne Positionen zurück.`)

    return (positionen as Position[]).flatMap((p): ErpApiLine[] => {
      const name = text(p.name)
      if (!name) return []
      const typ = zahl(p.opportunity_item_type)
      if (typ === TYP_GRUPPE || p.item_type === 'TextItem' || p.item_type === 'Service') {
        return [{ equipmentId: '', name, qty: 0, kind: 'comment', isSetChild: false }]
      }
      return [
        {
          equipmentId: idText(p.item_id),
          name,
          qty: menge(p.quantity, ANBIETER, name),
          kind: 'device',
          // Zubehoer ist eigenes Material mit eigener Menge und zaehlt, auch
          // „optionales": es steht auf dem Auftrag, weil es jemand dazugelegt
          // hat. Nur ein Bestandteil steckt schon im Elternteil.
          isSetChild: zahl(p.accessory_mode) === ZUBEHOER_BESTANDTEIL,
        },
      ]
    })
  },
}
