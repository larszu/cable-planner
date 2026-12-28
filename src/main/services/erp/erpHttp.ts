// ───────────────────────────────────────────────────────────────────────────
// Gemeinsames Fahrgestell der ERP-Adapter: Adresse, Drossel, Fehlertexte.
//
// ─── WOHIN EIN GEHEIMNIS DARF ──────────────────────────────────────────────
//
// Die Adresse kommt aus dem Renderer, und der verarbeitet fremde
// Projektdateien, Geraete-Antworten und KI-Ausgaben. Sie zu pruefen reicht
// deshalb nicht: eine gueltige Adresse kann trotzdem die falsche sein. Drei
// Riegel, alle in main:
//
//   1. HireHop, OnRent Events und Flex laufen auf festen Domains. Andere
//      Hosts werden abgelehnt (`hostAusListe`, die Adapter).
//   2. easyjob laeuft auf einem eigenen Server, oft unter einer IP. Dort gilt
//      die Bindung in `erpIpc.ts`: das Geheimnis geht nur an die Adresse,
//      fuer die es gespeichert wurde.
//   3. Weiterleitungen werden nicht verfolgt (`maxRedirects: 0`). axios nimmt
//      beim Hostwechsel nur `Authorization` und `Cookie` aus den Koepfen,
//      nicht `X-TOKEN` oder `X-Auth-Token`.
//
// ─── WARUM GEDROSSELT WIRD ─────────────────────────────────────────────────
//
// Jeder dieser Anbieter nennt ein Limit und straft Verstoesse. HireHop
// schickt Warnmails und macht ein Token nach drei Tagen Missbrauch
// ungueltig -- ein Abgleich ueber 200 Positionen darf das Konto nicht
// kosten. Die Drossel ist eine Versprechenskette: nie zwei Anfragen
// naeher beieinander als `mindestabstandMs`.
// ───────────────────────────────────────────────────────────────────────────
import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios'

/**
 * Prueft eine frei eingetragene Basis-URL (easyjob).
 *
 * Das Protokoll muss dastehen. Es zu ergaenzen hiesse entweder, ein Passwort
 * ungefragt unverschluesselt zu schicken (`http`), oder den dokumentierten
 * Normalfall `http://server:8008` nicht zu erreichen (`https`).
 */
export const pruefeBasisUrl = (roh: string, anbieter: string): string => {
  const trimmed = (roh ?? '').trim()
  if (!trimmed) throw new Error(`Keine ${anbieter}-Adresse eingetragen — Einstellungen → Integrationen.`)
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error(`Die ${anbieter}-Adresse braucht http:// oder https:// davor, zum Beispiel http://server:8008.`)
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`Ungültige ${anbieter}-Adresse: "${trimmed}".`)
  }
  if (parsed.username || parsed.password) {
    throw new Error(`Die ${anbieter}-Adresse darf keine Zugangsdaten enthalten.`)
  }
  parsed.search = ''
  parsed.hash = ''
  return parsed.toString().replace(/\/+$/, '')
}

/** Der Hostname aus einer Eingabe, mit oder ohne `https://` und Pfad. */
export const hostAus = (roh: string): string =>
  (roh ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')

/** Der Kundenteil einer festen Domain: `firma` aus `firma.domain.tld`, auch
 *  wenn nur `firma` dasteht. Alles andere wird abgelehnt. */
export const kundenteil = (roh: string, domain: string, anbieter: string): string => {
  const host = hostAus(roh)
  if (!host) throw new Error(`Keine ${anbieter}-Subdomain eingetragen — Einstellungen → Integrationen.`)
  const teil = host.endsWith(`.${domain}`) ? host.slice(0, -domain.length - 1) : host
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(teil)) {
    throw new Error(`"${roh.trim()}" ist keine ${anbieter}-Subdomain. Gemeint ist der Teil vor .${domain}.`)
  }
  return teil
}

/**
 * Eine Drossel je Client: nie zwei Anfragen naeher als `mindestabstandMs`.
 *
 * Dieselbe Versprechenskette wie in `rentmanApiClient.ts`. Sie steht hier
 * noch einmal statt importiert zu werden, weil der Rentman-Client sie um
 * seine eigene Zaehlung herum baut; eine geteilte Fassung muesste beide
 * Faelle koennen und kann dann keinen richtig.
 */
export const erzeugeDrossel = (mindestabstandMs: number) => {
  let kette: Promise<unknown> = Promise.resolve()
  let zuletzt = 0
  return <T>(auftrag: () => Promise<T>): Promise<T> => {
    const naechster = kette.then(async () => {
      const wartezeit = zuletzt + mindestabstandMs - Date.now()
      if (wartezeit > 0) await new Promise((r) => setTimeout(r, wartezeit))
      zuletzt = Date.now()
      return auftrag()
    })
    // Ein Fehler darf die Kette nicht abreissen lassen, sonst steht jeder
    // weitere Aufruf dieses Clients fuer immer.
    kette = naechster.then(
      () => undefined,
      () => undefined,
    )
    return naechster
  }
}

/** Erzeugt den Axios-Client mit den Koepfen, die alle Adapter teilen. */
export const erzeugeClient = (basisUrl: string, kopf: Record<string, string>, timeoutMs = 30000): AxiosInstance =>
  axios.create({
    baseURL: basisUrl,
    headers: { Accept: 'application/json', ...kopf },
    timeout: timeoutMs,
    maxRedirects: 0,
    // Kein `validateStatus` ueberschreiben: ein 4xx soll werfen, damit
    // `fehlerText` einen Satz daraus machen kann.
  })

/**
 * Macht aus einem Axios-Fehler einen Satz, den ein Nutzer verstehen kann.
 *
 * WARUM MIT PFAD. Der Rentman-Fall hat gezeigt, wie teuer eine Meldung ohne
 * Pfad ist: „403 -- Schreibrechte fehlen" schickte zwoelf Versionen lang
 * Leute zu ihrem Administrator, waehrend der Pfad gar nicht existierte. Ein
 * 404 nennt deshalb immer den Pfad, der nicht da war.
 */
export const fehlerText = (fehler: unknown, anbieter: string, pfad: string): string => {
  if (axios.isAxiosError(fehler)) {
    const status = fehler.response?.status
    if (status === 401 || status === 403) {
      return `${anbieter} hat die Zugangsdaten abgelehnt (${status}) bei ${pfad}. Schlüssel prüfen und, wenn er abgelaufen ist, im ${anbieter}-Konto erneuern.`
    }
    if (status && status >= 300 && status < 400) {
      return `${anbieter} leitet ${pfad} um (${status}). Umleitungen werden nicht verfolgt, damit die Zugangsdaten nicht mitwandern — die endgültige Adresse eintragen.`
    }
    if (status === 404) {
      return `${anbieter} kennt den Pfad ${pfad} nicht (404). Adresse und Fassung der Installation prüfen — nicht die Rechte.`
    }
    if (status === 429) {
      return `${anbieter} drosselt (429) bei ${pfad}. Später noch einmal versuchen.`
    }
    if (status) {
      const leib = fehler.response?.data
      const kurz = typeof leib === 'string' ? leib.slice(0, 200) : ''
      return `${anbieter} antwortete mit ${status} bei ${pfad}${kurz ? `: ${kurz}` : ''}.`
    }
    return `${anbieter} nicht erreichbar (${pfad}): ${fehler.message}. Adresse, Netzwerk und Zertifikat prüfen.`
  }
  return `${anbieter} (${pfad}): ${fehler instanceof Error ? fehler.message : String(fehler)}`
}

/**
 * Ein lesbarer Fehler, der den Status noch kennt.
 *
 * Bewusst OHNE `cause`: der axios-Fehler traegt die Anfrage mit sich, also den
 * Kopf mit dem Token oder den Rumpf mit dem Passwort. Angehaengt stuende beides
 * in jedem Log, das den Fehler ausgibt.
 */
export class ErpHttpFehler extends Error {
  readonly status: number | undefined
  constructor(meldung: string, status?: number) {
    super(meldung)
    this.status = status
  }
}

/** Ein GET mit Drossel und ordentlichem Fehlertext. */
export const holen = async <T>(
  client: AxiosInstance,
  drossel: <R>(a: () => Promise<R>) => Promise<R>,
  pfad: string,
  anbieter: string,
  cfg?: AxiosRequestConfig,
): Promise<T> => {
  try {
    const antwort = await drossel(() => client.get<T>(pfad, cfg))
    // Eine Anmeldeseite kommt mit Status 200 und als HTML. Ohne diese Probe
    // saehe sie aus wie eine leere Reservierung.
    if (antwort.data === null || typeof antwort.data !== 'object') {
      throw new Error('Die Antwort ist kein JSON. Adresse prüfen.')
    }
    return antwort.data
  } catch (fehler) {
    throw new ErpHttpFehler(
      fehlerText(fehler, anbieter, pfad),
      axios.isAxiosError(fehler) ? fehler.response?.status : undefined,
    )
  }
}
