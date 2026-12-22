import axios, { AxiosError } from 'axios'

/**
 * Rentman Open API — Client fuer **Version 1.23.0** (Stand 2026-12-22).
 *
 * ─── WARUM DIESE DATEI EINMAL KOMPLETT UMGEBAUT WURDE ──────────────────────
 *
 * Die Versionskommentare v7.9.110–v7.9.122 in der Vorgaengerfassung erzaehlen
 * eine Fehlersuche ueber zwoelf Patch-Versionen: 403, dann 404, dann 422, dann
 * Token-Sanitization, dann numerische statt String-IDs, dann ein
 * „Plan-Tier"-Verdacht. Keine dieser Erklaerungen stimmte.
 *
 * Der Grund war einfacher: **der gesamte Schreibweg zeigte auf Endpunkte, die
 * es in der Rentman-API nicht gibt.** Gegen die OpenAPI 1.23.0 geprueft
 * (`https://api.rentman.net/` → `oas.json`, 264 Pfade):
 *
 *   `POST /equipmentgroups`   existiert nicht   → `POST /projects/{id}/projectequipmentgroup`
 *   `GET  /equipmentgroups`   existiert nicht   → `GET  /subprojects/{id}/projectequipmentgroup`
 *   `POST /projectequipment`  nur GET           → `POST /projectequipmentgroup/{id}/:addEquipment`
 *   `GET  /equipmentfolders`  existiert nicht   → `GET  /folders?itemtype=equipment`
 *   `POST /files`             nur GET           → es gibt gar keinen Upload
 *
 Der letzte Punkt ist kein Pfadfehler, sondern eine Luecke der API: weder
 * `multipart/form-data` noch `application/octet-stream` kommt in der ganzen
 * Spezifikation vor. „Plan als PDF an Rentman haengen" konnte deshalb nie
 * funktionieren; die Aktion legt das PDF jetzt lokal ab und sagt, wo man es
 * in Rentman einhaengt (`App.tsx`, `handleUploadPdfToRentman`).
 *
 * Ein 403 auf einen Pfad, den es nicht gibt, ist kein Rechteproblem. Die
 * „fallback auf gruppenlosen Add"-Zweige der Vorgaengerfassung haben deshalb
 * nie etwas gerettet — sie haben nur den naechsten nicht existierenden Pfad
 * aufgerufen. Sie sind hier ersatzlos weg.
 *
 * ─── WAS DIE API VERLANGT (aus der Spezifikation, nicht geraten) ───────────
 *
 * - **Header**: `Authorization: Bearer <JWT>` und `Content-Type: application/json`.
 * - **Antwortform**: jede erfolgreiche Antwort ist ein Objekt mit `data`
 *   (Array bei Sammlungen, Objekt bei Einzelabruf) plus `itemCount`, `limit`,
 *   `offset`. Kein nacktes Array.
 * - **Verweise sind Pfad-Strings**, keine Zahlen: ein Feld, das auf ein
 *   anderes Objekt zeigt, enthaelt `"/subprojects/42"`. Genau hier lag der
 *   zweite Fehler der Vorgaengerfassung — sie schickte `subproject: 42`,
 *   weil ein Kommentar vermutete, „Rentman's OpenAPI-Schema erwartet bei den
 *   ID-Feldern integer". Das Gegenteil steht in `ProjectEquipmentGroupRequest`:
 *   `"subproject": { "type": "string", "example": "/subprojects/0" }`.
 *   Die Mengen- und Equipment-Felder in `:addEquipment` sind dagegen echte
 *   `integer`. Beides nebeneinander, beides belegt.
 * - **Seitengroesse**: ohne `limit` 300, maximal 1500, Antwort hoechstens
 *   5 MB.
 * - **Rate-Limit**: 10 Anfragen je Sekunde, 50.000 je Tag;
 *   `:reserveEquipment` ausdruecklich strenger.
 * - **Hinzufuegen reserviert nicht.** Die Spezifikation sagt es woertlich:
 *   „Adding or changing equipment through the API does not reserve." Ohne
 *   `POST /projects/{id}/:reserveEquipment` steht das Material zwar im
 *   Projekt, aber nicht im Lager.
 * - **Reservieren ist trotzdem ein eigener Schritt** und haengt nicht am
 *   Export. Der Aufruf gilt dem GANZEN Projekt, nicht den gesendeten
 *   Positionen: „wrong planned quantities are corrected, reservations that no
 *   longer apply are removed". Wer fuenf Kabel sendet, hat dem nicht
 *   zugestimmt. v9.20.0 rief es nach jedem Export von selbst auf; seither
 *   fragt die Oberflaeche.
 */

const BASE_URL = 'https://api.rentman.net'

/** Die Fassung, gegen die dieser Client geschrieben ist. Steht im
 *  Verbindungstest, damit eine spaetere Abweichung sichtbar wird statt sich
 *  wieder als „403" zu tarnen. */
export const RENTMAN_API_VERSION = '1.23.0'

/**
 * Seitengroesse. Die API erlaubt 1500, die Antwort darf aber 5 MB nicht
 * ueberschreiten — und ein `/equipment` mit allen Feldern liegt bei grossen
 * Baeckern schon bei wenigen hundert Zeilen im zweistelligen MB-Bereich.
 * 300 ist der Vorgabewert der API und die Groesse, bei der wir das Limit
 * sicher nicht reissen.
 */
const PAGE_SIZE = 300

/** Obergrenze gegen eine Endlosschleife, falls `itemCount` einmal luegt. */
const MAX_PAGES = 200

/**
 * 10 Anfragen je Sekunde sind das Limit. Wir fahren mit 110 ms Mindestabstand
 * (gut 9/s) — nicht weil Rentman bei 10 schon sperrt, sondern weil mehrere
 * Fenster derselben App sich dasselbe Konto teilen.
 *
 * Die Drossel sitzt im Client und nicht an den Aufrufstellen: eine Regel, die
 * jede Aufrufstelle selbst einhalten muss, wird von der naechsten vergessen.
 */
const MIN_REQUEST_GAP_MS = 110

const schlafen = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * `data` aus der Antwort holen.
 *
 * Die Vorgaengerfassung probierte `data`, `results`, `items` und
 * `response.data` der Reihe nach durch — eine Liste von Vermutungen darueber,
 * wie die API antworten koennte. Sie antwortet nur auf eine Weise, und die
 * steht in der Spezifikation. Wer hier raet, merkt eine Formatumstellung erst,
 * wenn die Liste leer bleibt; wer die eine Form verlangt, merkt sie sofort.
 */
const nutzlast = (raw: unknown, kontext: string): unknown => {
  if (raw && typeof raw === 'object' && 'data' in (raw as Record<string, unknown>)) {
    return (raw as Record<string, unknown>).data
  }
  throw new Error(
    `Rentman-Antwort ohne 'data'-Feld (${kontext}). Erwartet wird die Hüllform der Open API ${RENTMAN_API_VERSION}.`,
  )
}

const nutzlastListe = (raw: unknown, kontext: string): unknown[] => {
  const d = nutzlast(raw, kontext)
  if (!Array.isArray(d)) {
    throw new Error(`Rentman-Antwort: 'data' ist keine Liste (${kontext}).`)
  }
  return d
}

/**
 * Axios-/Rentman-Fehler in einen lesbaren Fehler uebersetzen.
 *
 * Der 403-Hinweis der Vorgaengerfassung („entweder Token-Rechte ODER Endpoint
 * falsch fuer deinen Account") war ehrlich gemeint und hat trotzdem zwoelf
 * Patch-Versionen gekostet: er liess beide Deutungen offen, und die falsche
 * war die bequemere. Jetzt nennt er den Pfad und sagt, dass ein 403 auf einen
 * Pfad dieses Clients ein Fehler dieses Clients ist — denn alle Pfade hier
 * sind gegen die Spezifikation geprueft.
 */
const wrapRentmanError = (err: unknown, context: string): Error => {
  if (axios.isAxiosError(err)) {
    const ax = err as AxiosError<unknown>
    const status = ax.response?.status
    const data = ax.response?.data as Record<string, unknown> | undefined
    const reqMethod = ax.config?.method?.toUpperCase() ?? '?'
    const reqUrl = ax.config?.url ?? '?'
    const serverMsg =
      (typeof data?.error === 'string' && data.error) ||
      (typeof data?.message === 'string' && data.message) ||
      (Array.isArray(data?.details) && data.details.length > 0
        ? JSON.stringify(data.details[0])
        : '') ||
      ax.message

    // Methode, Pfad und Status in die Konsole des Main-Prozesses. Der
    // Antwort-Body wird NICHT geloggt — er traegt Projekt- und Kundendaten.
    console.error('[rentman]', reqMethod, reqUrl, '->', status, serverMsg)

    const hint =
      status === 401
        ? 'Token ungültig oder abgelaufen — Einstellungen → Integrationen → Rentman prüfen.'
        : status === 403
          ? `403 auf ${reqMethod} ${reqUrl}: dem Token fehlen die Rechte für diesen Endpunkt. In Rentman unter Konfiguration → API-Tokens die Berechtigung prüfen. (Der Pfad selbst ist gegen die Open API ${RENTMAN_API_VERSION} geprüft — ein 403 ist hier ein Rechte-, kein Pfadproblem.)`
          : status === 404
            ? `404 auf ${reqMethod} ${reqUrl}: Projekt-, Subprojekt- oder Geräte-Id gibt es nicht (mehr).`
            : status === 422
              ? `422 auf ${reqMethod} ${reqUrl}: ${serverMsg}`
              : status === 429
                ? 'Rentman-Rate-Limit erreicht (10 Anfragen/Sekunde, 50.000/Tag) — später erneut versuchen.'
                : status && status >= 500
                  ? 'Rentman-Server-Fehler — später erneut versuchen.'
                  : `${reqMethod} ${reqUrl}: ${serverMsg}`
    return new Error(`Rentman ${status ?? '??'} (${context}): ${hint}`)
  }
  if (err instanceof Error) return new Error(`${context}: ${err.message}`)
  return new Error(`${context}: ${String(err)}`)
}

/**
 * Fester Gruppenname fuer alles, was der Cable Planner in ein Rentman-Projekt
 * schreibt. Wird angelegt, wenn es sie nicht gibt, und sonst wiederverwendet —
 * damit die Positionen in einer benannten Gruppe stehen und nicht verstreut.
 */
const CABLE_PLANNER_GROUP_NAME = 'CablePlanner'

export interface CablePlannerExportResult {
  /** Positionen, die in der Gruppe angekommen sind. */
  added: number
  /** Positionen, die gescheitert sind, mit Grund. */
  failed: Array<{ equipmentId: string; quantity: number; error: string }>
  /** Die Rentman-`projectequipmentgroup`, die die Positionen bekommen hat. */
  groupId: string | null
  /** Wurde die Gruppe in diesem Lauf angelegt (`false`: vorhandene genutzt). */
  groupCreated: boolean
  /** Subprojekt, in dem die Gruppe liegt. */
  subprojectId: string | null
}

/** Ein Verweis, wie die API ihn erwartet: `/subprojects/42`. */
const verweis = (sammlung: string, id: string): string => `/${sammlung}/${id}`

/**
 * Eine Id als `integer`, wie `:addEquipment` sie verlangt.
 *
 * Wirft statt stillschweigend einen String zu schicken: die Vorgaengerfassung
 * fiel bei nicht-numerischen Ids „als Fallback" auf den String zurueck und
 * bekam dafuer ein 422, das wie ein Rechteproblem aussah.
 */
const ganzzahl = (id: string, feld: string): number => {
  if (!/^[0-9]+$/.test(id)) {
    throw new Error(`Rentman erwartet für '${feld}' eine numerische Id, bekam '${id}'.`)
  }
  return Number(id)
}

export const createRentmanApiClient = (token: string) => {
  // Tokens kommen fast immer aus Copy-Paste (Mail, PDF, Browser) und schleppen
  // unsichtbare Zeichen mit: BOM, NBSP, Zero-Width-Spaces, Bidi-Marken,
  // Control-Chars, manchmal ein mitkopiertes 'Bearer '. Rentman antwortet
  // darauf mit 403 und 'Invalid key=value pair … in Authorization header' —
  // was lange als Rechteproblem missdeutet wurde. Rentman-Tokens sind JWTs
  // und liegen vollstaendig in druckbarem ASCII.
  const rawToken = token ?? ''
  const cleanToken = rawToken.replace(/[^!-~]/g, '').replace(/^Bearer\s*/i, '')
  // Nur melden, DASS bereinigt wurde. Keine Laenge, kein Prefix, kein Suffix —
  // jede dieser Angaben verengt ein Brute-Force-Fenster.
  if (rawToken !== cleanToken) {
    console.warn('[rentman:auth] Token wurde vor dem Senden bereinigt (unsichtbare Zeichen entfernt).')
  }

  const client = axios.create({
    baseURL: BASE_URL,
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      // Von der Spezifikation verlangt, auch bei GET.
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    timeout: 30000,
  })

  // Drossel: serialisiert alle Anfragen dieses Clients auf >= MIN_REQUEST_GAP_MS.
  let letzterStart = 0
  let kette: Promise<unknown> = Promise.resolve()
  const gedrosselt = <T>(fn: () => Promise<T>): Promise<T> => {
    const lauf = kette.then(async () => {
      const wartezeit = MIN_REQUEST_GAP_MS - (Date.now() - letzterStart)
      if (wartezeit > 0) await schlafen(wartezeit)
      letzterStart = Date.now()
      return fn()
    })
    // Die Kette darf nicht an einem Fehler zerbrechen, sonst steht der Client.
    kette = lauf.catch(() => undefined)
    return lauf
  }

  /**
   * Alle Seiten einer Sammlung holen.
   *
   * Abbruch nicht mehr an `page.length < PAGE_SIZE`, sondern an `itemCount`
   * aus der Huelle — und zusaetzlich an einer Seitenobergrenze. Das alte
   * Kriterium brach bei einer Sammlung, deren Groesse genau ein Vielfaches
   * der Seitengroesse ist, erst nach einer Leeranfrage ab und lief bei einer
   * fehlerhaften Antwort endlos.
   */
  const fetchAll = async (path: string): Promise<unknown[]> => {
    const all: unknown[] = []
    let offset = 0
    for (let seite = 0; seite < MAX_PAGES; seite++) {
      const sep = path.includes('?') ? '&' : '?'
      const response = await gedrosselt(() =>
        client.get(`${path}${sep}limit=${PAGE_SIZE}&offset=${offset}`),
      )
      const page = nutzlastListe(response.data, `GET ${path}`)
      all.push(...page)
      // `itemCount` ist laut Spezifikation die Zahl der Positionen IN DIESER
      // Antwort und nicht die Gesamtzahl -- es taugt also nicht als
      // Gesamtzaehler. Abgebrochen wird an der Seitengroesse: eine Seite, die
      // kleiner ist als die angeforderte Grenze, war die letzte.
      if (page.length < PAGE_SIZE) break
      offset += PAGE_SIZE
    }
    return all
  }

  /** Id aus einer Antwort. Verweise der API sind Pfade (`/subprojects/42`). */
  const pickId = (raw: unknown): string | null => {
    if (raw == null) return null
    if (typeof raw === 'number') return String(raw)
    if (typeof raw === 'string') {
      const m = raw.match(/(\d+)\/?$/)
      return m ? m[1] : raw || null
    }
    if (typeof raw !== 'object') return null
    const obj = raw as Record<string, unknown>
    const data = (obj.data ?? obj) as Record<string, unknown>
    const id = data.id
    if (id == null) return null
    return String(id)
  }

  /**
   * Subprojekte eines Projekts. Jedes Rentman-Projekt hat mindestens eines
   * (Vorgabe: „Initial"); Material und Gruppen haengen immer an einem
   * Subprojekt, nie direkt am Projekt.
   */
  const getProjectSubprojects = async (projectId: string): Promise<unknown[]> => {
    try {
      return await fetchAll(`/projects/${encodeURIComponent(projectId)}/subprojects`)
    } catch (err) {
      throw wrapRentmanError(err, `GET subprojects für Projekt ${projectId}`)
    }
  }

  /**
   * Materialgruppen eines Subprojekts.
   *
   * `GET /subprojects/{id}/projectequipmentgroup` — nicht das frei erfundene
   * `/equipmentgroups?subproject=`. Wirft bei 403/404 statt `null`
   * zurueckzugeben: ohne Gruppe laesst sich nichts hinzufuegen, weil
   * `:addEquipment` an der Gruppe haengt. Ein stiller Null-Pfad wuerde nur
   * den naechsten Fehler verschleppen.
   */
  const getProjectEquipmentGroups = async (subprojectId: string): Promise<unknown[]> => {
    try {
      return await fetchAll(
        `/subprojects/${encodeURIComponent(subprojectId)}/projectequipmentgroup`,
      )
    } catch (err) {
      throw wrapRentmanError(
        err,
        `GET projectequipmentgroup für Subprojekt ${subprojectId}`,
      )
    }
  }

  /**
   * Materialgruppe anlegen.
   *
   * `POST /projects/{id}/projectequipmentgroup`, und `subproject` als
   * **Verweis-String** (`/subprojects/42`), so wie `ProjectEquipmentGroupRequest`
   * es verlangt.
   */
  const createEquipmentGroup = async (params: {
    name: string
    projectId: string
    subprojectId: string
  }): Promise<{ id: string }> => {
    try {
      const response = await gedrosselt(() =>
        client.post(`/projects/${encodeURIComponent(params.projectId)}/projectequipmentgroup`, {
          name: params.name,
          subproject: verweis('subprojects', params.subprojectId),
          in_price_calculation: true,
        }),
      )
      const id = pickId(nutzlast(response.data, 'POST projectequipmentgroup'))
      if (!id) {
        throw new Error('Rentman lieferte beim Anlegen der Materialgruppe keine id zurück.')
      }
      return { id }
    } catch (err) {
      throw wrapRentmanError(err, `POST projectequipmentgroup (${params.name})`)
    }
  }

  /**
   * Material zu einer Gruppe hinzufuegen.
   *
   * `POST /projectequipmentgroup/{id}/:addEquipment` mit `{ equipment,
   * quantity }` als echte Ganzzahlen. Name, Preis, Faktor, Rabatt, Steuerklasse
   * und Bemerkungen zieht Rentman selbst vom Geraet — wir schicken sie nicht
   * mit, damit der Kunde nicht ploetzlich unsere Preise im Angebot hat.
   */
  const addEquipmentToGroup = async (params: {
    equipmentGroupId: string
    equipmentId: string
    quantity: number
  }): Promise<unknown> => {
    try {
      const menge = Math.max(1, Math.round(params.quantity))
      const response = await gedrosselt(() =>
        client.post(
          `/projectequipmentgroup/${encodeURIComponent(params.equipmentGroupId)}/:addEquipment`,
          {
            equipment: ganzzahl(params.equipmentId, 'equipment'),
            quantity: menge,
          },
        ),
      )
      return nutzlast(response.data, 'POST :addEquipment')
    } catch (err) {
      throw wrapRentmanError(
        err,
        `POST projectequipmentgroup/${params.equipmentGroupId}/:addEquipment (equipment=${params.equipmentId}, qty=${params.quantity})`,
      )
    }
  }

  /**
   * Das geplante Material eines Projekts im Lager reservieren.
   *
   * Wirkt auf das ganze Projekt, nicht nur auf das, was von hier kam (siehe
   * Kopf). Deshalb nur auf ausdruecklichen Wunsch, nie als Teil des Exports.
   * `include_options: false`: Subprojekte im Status Option bleiben frei.
   *
   * Hat ein eigenes, strengeres Rate-Limit: einmal je Sitzung am Projekt, nicht
   * je Position.
   */
  const reserveProjectEquipment = async (projectId: string): Promise<void> => {
    try {
      await gedrosselt(() =>
        client.post(`/projects/${encodeURIComponent(projectId)}/:reserveEquipment`, {
          include_options: false,
        }),
      )
    } catch (err) {
      throw wrapRentmanError(err, `POST projects/${projectId}/:reserveEquipment`)
    }
  }

  /**
   * Der Export.
   *
   * Stellt sicher, dass im ersten Subprojekt eine Gruppe `CablePlanner`
   * existiert, und fuegt die Positionen dort ein. Reserviert nicht (siehe
   * `reserveProjectEquipment`).
   *
   * Mehrfach ausgefuehrt landen alle Positionen in derselben Gruppe. Rentman
   * dedupliziert nicht: identische Geraet-/Mengen-Paare kommen zusaetzlich
   * dazu.
   *
   * Eine gescheiterte Position bricht den Lauf NICHT ab — die Fehler werden
   * gesammelt und am Ende gemeldet, damit sichtbar ist, was angekommen ist.
   */
  const exportEquipmentToCablePlannerGroup = async (
    projectId: string,
    items: Array<{ equipmentId: string; quantity: number }>,
  ): Promise<CablePlannerExportResult> => {
    if (items.length === 0) {
      return {
        added: 0,
        failed: [],
        groupId: null,
        groupCreated: false,
        subprojectId: null,
      }
    }

    // 1. Subprojekt bestimmen.
    const subprojectsRaw = await getProjectSubprojects(projectId)
    if (subprojectsRaw.length === 0) {
      throw new Error(`Rentman-Projekt #${projectId} hat keine Subprojekte.`)
    }
    const subprojects = (subprojectsRaw as Array<Record<string, unknown>>).slice().sort((a, b) => {
      const oa = Number(a.order ?? 0)
      const ob = Number(b.order ?? 0)
      if (Number.isFinite(oa) && Number.isFinite(ob) && oa !== ob) return oa - ob
      const ia = pickId(a) ?? ''
      const ib = pickId(b) ?? ''
      return ia.localeCompare(ib, 'en', { numeric: true })
    })
    const subprojectId = pickId(subprojects[0])
    if (!subprojectId) {
      throw new Error(`Rentman-Projekt #${projectId}: Subprojekt ohne id.`)
    }

    // 2. Gruppe finden oder anlegen.
    const existingGroups = (await getProjectEquipmentGroups(subprojectId)) as Array<
      Record<string, unknown>
    >
    const existingGroup = existingGroups.find(
      (g) => typeof g.name === 'string' && g.name === CABLE_PLANNER_GROUP_NAME,
    )
    let groupId = existingGroup ? pickId(existingGroup) : null
    let groupCreated = false
    if (!groupId) {
      const created = await createEquipmentGroup({
        name: CABLE_PLANNER_GROUP_NAME,
        projectId,
        subprojectId,
      })
      groupId = created.id
      groupCreated = true
    }

    // 3. Positionen einzeln hinzufuegen (die Drossel haelt das Rate-Limit ein).
    const result: CablePlannerExportResult = {
      added: 0,
      failed: [],
      groupId,
      groupCreated,
      subprojectId,
    }
    for (const item of items) {
      try {
        await addEquipmentToGroup({
          equipmentGroupId: groupId,
          equipmentId: item.equipmentId,
          quantity: item.quantity,
        })
        result.added++
      } catch (err) {
        result.failed.push({
          equipmentId: item.equipmentId,
          quantity: item.quantity,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    return result
  }

  return {
    /**
     * Verbindungstest: darf das Token lesen, darf es schreiben?
     *
     * Gelesen wird EIN Projekt, nicht alle. Geschrieben wird gegen Gruppe 0
     * mit Geraet 0; beides gibt es nicht, es kann also nichts entstehen.
     * 401/403 heisst: keine Schreibrechte. 400/404/422 heisst: Rentman hat
     * den Aufruf angenommen und nur das Ziel nicht gefunden. Alles andere
     * (429, 5xx) sagt ueber die Rechte nichts, und dann steht das auch da.
     */
    async testAccess(): Promise<{ schreiben: 'ja' | 'nein' | 'unklar'; status: number }> {
      try {
        await gedrosselt(() => client.get('/projects?limit=1'))
      } catch (err) {
        throw wrapRentmanError(err, 'GET projects')
      }
      const probe = await gedrosselt(() =>
        client.post(
          '/projectequipmentgroup/0/:addEquipment',
          { equipment: 0, quantity: 1 },
          { validateStatus: () => true, timeout: 10000 },
        ),
      )
      const schreiben =
        probe.status === 401 || probe.status === 403
          ? 'nein'
          : [400, 404, 422].includes(probe.status)
            ? 'ja'
            : 'unklar'
      return { schreiben, status: probe.status }
    },
    async getProjects() {
      try {
        return await fetchAll('/projects')
      } catch (err) {
        throw wrapRentmanError(err, 'GET projects')
      }
    },
    async getProjectEquipment(projectId: string) {
      try {
        return await fetchAll(`/projects/${encodeURIComponent(projectId)}/projectequipment`)
      } catch (err) {
        throw wrapRentmanError(err, `GET projectequipment für Projekt ${projectId}`)
      }
    },
    async getEquipment() {
      try {
        return await fetchAll('/equipment')
      } catch (err) {
        throw wrapRentmanError(err, 'GET equipment')
      }
    },
    /**
     * Geraeteordner.
     *
     * `GET /folders?itemtype=equipment` — der Ordnerbaum der API ist EINER
     * fuer alles (Geraete, Kontakte, Fahrzeuge, …) und wird ueber `itemtype`
     * gefiltert. `/equipmentfolders` gab es nie; der 403-Degradierungszweig
     * der Vorgaengerfassung lieferte deshalb immer `[]`, und die Kategorien
     * im Import hiessen still „Uncategorized".
     */
    async getEquipmentFolders() {
      try {
        return await fetchAll('/folders?itemtype=equipment')
      } catch (error) {
        // Ein Token darf Geraete lesen duerfen, ohne den Ordnerbaum zu sehen.
        // Dann fehlt nur die Kategorie, nicht das Geraet — der Import laeuft
        // mit „Uncategorized" weiter.
        if (axios.isAxiosError(error) && error.response?.status === 403) {
          console.warn('[rentman] /folders nicht erlaubt (403) — Import ohne Kategorien.')
          return [] as unknown[]
        }
        throw wrapRentmanError(error, 'GET folders?itemtype=equipment')
      }
    },
    getProjectSubprojects,
    getProjectEquipmentGroups,
    createEquipmentGroup,
    addEquipmentToGroup,
    reserveProjectEquipment,
    exportEquipmentToCablePlannerGroup,
    /**
     * Eine einzelne Position hinzufuegen. Laeuft ueber denselben Weg wie der
     * Export, damit es nur eine Stelle gibt, die weiss, wie Rentman schreibt.
     */
    async addProjectEquipment(projectId: string, equipmentId: string, quantity = 1) {
      const result = await exportEquipmentToCablePlannerGroup(projectId, [
        { equipmentId, quantity },
      ])
      if (result.failed.length > 0) {
        throw new Error(result.failed[0].error)
      }
      return {
        added: result.added,
        groupId: result.groupId,
        groupCreated: result.groupCreated,
      }
    },
  }
}
