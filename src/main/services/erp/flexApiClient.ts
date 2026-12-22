// ───────────────────────────────────────────────────────────────────────────
// Flex Rental Solutions (Flex5).
//
// ─── BELEG ─────────────────────────────────────────────────────────────────
//
// Die Referenz im Help-Center braucht eine Anmeldung, die Schnittstelle selbst
// ist aber mehrfach oeffentlich belegt (alles gelesen 2026-12-22):
//
//   github.com/normschaeffer/Flex-API-Docs    Pfade mit Beispielantworten
//   github.com/AuztinC/Davis-Productions      dieselben Pfade im Einsatz
//   github.com/isaxaudio/FF-Tank              Belegsuche mit Seitenzaehlung
//   github.com/chaserbot/quoter-motor         `X-Auth-Token`, `/f5/v3/api-docs`
//
// Vier Quellen, die nichts voneinander wissen, und dieselbe Form. Dazu liefert
// jede Installation ihre eigene Spezifikation unter `/f5/v3/api-docs` aus. Der
// Verbindungstest haelt die Pfade dieses Adapters dagegen und nennt, was dort
// fehlt -- so faellt eine Abweichung beim Einrichten auf und nicht erst als
// leere Reservierung.
//
// ─── DIE MATERIALLISTE IST EIN BAUM ────────────────────────────────────────
//
// `nodes-by-ids` liefert die oberste Ebene (Gruppen und lose Artikel),
// `node-list/{id}` den Inhalt einer Gruppe. Abgestiegen wird nur in Gruppen
// (`group: true`). Ein Artikel mit Inhalt (Case, Kit) zaehlt selbst; seinen
// Inhalt zusaetzlich zu zaehlen verdoppelte ihn.
// ───────────────────────────────────────────────────────────────────────────
import {
  idText,
  menge,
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

const ANBIETER = 'Flex'
const DOMAIN = 'flexrentalsolutions.com'

/** Kein veroeffentlichtes Limit; FF-Tank berichtet von 429 bei Dauerlast. */
const MINDESTABSTAND_MS = 250
const SEITE = 100
const MAX_SEITEN = 5
/** Riegel gegen einen Baum, der sich selbst enthaelt. */
const MAX_ABRUFE = 400

export const FLEX_PFADE = {
  spezifikation: '/v3/api-docs',
  suche: '/api/element/search',
  ebene: '/api/eqlist-line-item/nodes-by-ids',
  inhalt: '/api/eqlist-line-item/node-list/{id}',
} as const

const adresse = (cfg: ErpConfig): string => `https://${kundenteil(cfg.subdomain ?? '', DOMAIN, ANBIETER)}.${DOMAIN}/f5`

const drossel = erzeugeDrossel(MINDESTABSTAND_MS)

const erzeuge = (cfg: ErpConfig) => {
  const basis = adresse(cfg)
  if (!cfg.token) throw new Error('Kein Flex-Schlüssel hinterlegt — Einstellungen → Integrationen.')
  return erzeugeClient(basis, { 'X-Auth-Token': cfg.token })
}

interface Beleg {
  id?: unknown
  documentNumber?: unknown
  definitionName?: unknown
  displayName?: unknown
  name?: unknown
}

interface Knoten {
  id?: unknown
  displayName?: unknown
  resourceId?: unknown
  group?: unknown
  lineQtyInfo?: { requiredQty?: unknown } | null
}

interface Seite<T> {
  content?: T[]
  totalPages?: unknown
}

const inhaltVon = <T>(daten: Seite<T>, pfad: string): T[] => {
  if (!Array.isArray(daten.content)) throw new Error(`Flex (${pfad}): die Liste fehlt in der Antwort.`)
  return daten.content
}

/** Welche Pfade dieses Adapters die Installation nicht fuehrt. Verglichen wird
 *  das Ende: `paths` steht je nach Fassung mit oder ohne `/api` davor. */
const fehlendePfade = (spez: { paths?: Record<string, unknown> }): string[] => {
  if (!spez.paths || typeof spez.paths !== 'object') return []
  const gibtEs = Object.keys(spez.paths).map((p) => p.replace(/\{[^}]*\}/g, '{id}'))
  return [FLEX_PFADE.suche, FLEX_PFADE.ebene, FLEX_PFADE.inhalt].filter(
    (p) => !gibtEs.some((g) => g.endsWith(p.replace(/^\/api/, ''))),
  )
}

export const flexAdapter: ErpAdapter = {
  vendor: 'flex',
  name: 'Flex Rental Solutions',
  sucheNoetig: true,
  felder: [
    { key: 'subdomain', geheim: false },
    { key: 'token', geheim: true },
  ],

  ziel: adresse,

  async test(cfg): Promise<ErpApiTest> {
    try {
      const client = erzeuge(cfg)
      // Eine Suche beantwortet, ob Adresse und Schluessel gelten.
      inhaltVon(
        await holen<Seite<Beleg>>(client, drossel, FLEX_PFADE.suche, ANBIETER, {
          params: { searchText: '1', page: 0, size: 1 },
        }),
        FLEX_PFADE.suche,
      )
      let fehlt: string[] = []
      try {
        fehlt = fehlendePfade(await holen(client, drossel, FLEX_PFADE.spezifikation, ANBIETER))
      } catch (fehler) {
        // Ohne Spezifikation bleibt der Vergleich aus; die Verbindung steht.
        if (!(fehler instanceof ErpHttpFehler)) throw fehler
      }
      return fehlt.length > 0
        ? { ok: false, meldung: 'Verbindung steht, aber diese Installation führt nicht alle Pfade.', fehlendePfade: fehlt }
        : { ok: true, meldung: 'Verbindung steht, Belege sind lesbar.' }
    } catch (fehler) {
      return { ok: false, meldung: fehler instanceof Error ? fehler.message : String(fehler) }
    }
  },

  async projekte(cfg, suche): Promise<ErpApiProjektListe> {
    const searchText = suche.trim()
    if (!searchText) throw new Error('Flex braucht einen Suchbegriff: Name oder Belegnummer der Pull Sheet.')
    const client = erzeuge(cfg)
    const projekte: ErpApiProjekt[] = []
    for (let page = 0; page < MAX_SEITEN; page++) {
      const daten = await holen<Seite<Beleg>>(client, drossel, FLEX_PFADE.suche, ANBIETER, {
        params: { searchText, page, size: SEITE },
      })
      for (const b of inhaltVon(daten, FLEX_PFADE.suche)) {
        const id = idText(b.id)
        if (!id) continue
        const nummer = idText(b.documentNumber)
        projekte.push({
          id,
          name: text(b.displayName) || text(b.name) || nummer || id,
          nummer: nummer || undefined,
          // Die Belegart („Pull Sheet", „Quote", …). Die Namen vergibt jede
          // Firma selbst, deshalb wird nicht danach gefiltert.
          status: text(b.definitionName) || undefined,
        })
      }
      if (page + 1 >= (zahl(daten.totalPages) ?? 1)) return { projekte, abgeschnitten: false }
    }
    return { projekte, abgeschnitten: true }
  },

  async zeilen(cfg, listeId): Promise<readonly ErpApiLine[]> {
    if (!/^[A-Za-z0-9-]+$/.test(listeId)) throw new Error('Flex: keine gültige Beleg-Id übergeben.')
    const client = erzeuge(cfg)
    const zeilen: ErpApiLine[] = []
    let abrufe = 0
    const hole = <T>(pfad: string, params: Record<string, string | number>): Promise<T> => {
      if (++abrufe > MAX_ABRUFE) throw new Error('Flex: die Materialliste ist zu verschachtelt, abgebrochen.')
      return holen<T>(client, drossel, pfad, ANBIETER, { params })
    }

    const einordnen = async (knoten: readonly Knoten[]): Promise<void> => {
      for (const k of knoten) {
        const name = text(k.displayName)
        if (k.group === true) {
          if (name) zeilen.push({ equipmentId: '', name, qty: 0, kind: 'comment', isSetChild: false })
          await gruppe(idText(k.id))
          continue
        }
        if (!name) continue
        zeilen.push({
          equipmentId: idText(k.resourceId),
          name,
          qty: menge(k.lineQtyInfo?.requiredQty, ANBIETER, name),
          kind: 'device',
          isSetChild: false,
        })
      }
    }

    const gruppe = async (id: string): Promise<void> => {
      if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error('Flex: eine Gruppe kam ohne Id.')
      const pfad = FLEX_PFADE.inhalt.replace('{id}', id)
      for (let page = 0; ; page++) {
        const daten = await hole<Seite<Knoten>>(pfad, { equipmentListId: listeId, page, size: SEITE })
        await einordnen(inhaltVon(daten, pfad))
        if (page + 1 >= (zahl(daten.totalPages) ?? 1)) return
      }
    }

    const oben = await hole<unknown>(FLEX_PFADE.ebene, { equipmentListId: listeId })
    if (!Array.isArray(oben)) {
      throw new Error('Flex: dieser Beleg hat keine Materialliste. Eine Pull Sheet auswählen.')
    }
    await einordnen(oben as Knoten[])
    return zeilen
  },
}
