// ───────────────────────────────────────────────────────────────────────────
// Geraetebibliothek (devices.zumpelars.de) — Client, identisch in jedem Planner
//
// Quelle: larszu/av-device-library, `clients/deviceLibraryClient.ts`. In
// cable-, light-, multicam-, inventory-planner und Broadcast-intercom liegt
// dieselbe Datei; Abweichungen gehoeren zuerst in die Quelle.
//
// Die Bibliothek ist nur mit Konto lesbar. Ein Planner meldet sich mit
// E-Mail oder Benutzername und Passwort an und bekommt ein Token (Better
// Auth `bearer`, Header `set-auth-token`). Zwei-Faktor: die Zwischenstufe
// kommt als `x-auth-challenge` und geht mit dem Code zurueck — ein Cookie
// koennte ein Planner von einem fremden Ursprung weder lesen noch senden.
//
// Rein: nur `fetch`, keine Speicherung. Wo das Token liegt (Schluesselbund,
// localStorage im Web-Build), entscheidet der Planner.
// ───────────────────────────────────────────────────────────────────────────

/** Der Server, den jeder Release-Build ab Werk anspricht. */
export const DEFAULT_DEVICE_LIBRARY_URL = 'https://devices.zumpelars.de'

export type LibraryPlanner = 'cable' | 'light' | 'multicam' | 'inventory' | 'intercom'

export interface LibraryUser {
  id: string
  email: string
  username: string
  emailVerified: boolean
}

export type SignInResult =
  | { kind: 'ok'; token: string; user: LibraryUser }
  | { kind: 'second-factor'; challenge: string }
  | { kind: 'error'; code: LibraryErrorCode; message?: string }

/** Die Faelle, die eine Oberflaeche unterscheiden muss. */
export type LibraryErrorCode =
  | 'wrong-credentials'
  | 'email-not-verified'
  /** Die Community-Richtlinien haben sich geaendert: auf der Website neu annehmen. */
  | 'guidelines-outdated'
  /** Hersteller und Modell gibt es schon in der Bibliothek. */
  | 'exists'
  /** Den eigenen Eintrag bestaetigt man nicht selbst. */
  | 'own-version'
  /** Diese Beanstandung steht schon offen. */
  | 'already-disputed'
  /** Die Version ist nicht mehr die aktuelle: erst neu abgleichen. */
  | 'not-current-version'
  /** Es liegt schon ein eigener, ungeprueften Vorschlag an diesem Geraet. */
  | 'pending-exists'
  /** Aenderung an fremden Daten ohne Begruendung: mindestens drei Zeichen. */
  | 'comment-required'
  /** Nichts geaendert: der Vorschlag waere gleich der aktuellen Version. */
  | 'unchanged'
  /** Der Vorschlag ist unvollstaendig; `findings` sagt, was fehlt. */
  | 'blocked'
  | 'wrong-code'
  /**
   * Der Benutzername hat nicht die erlaubte Form — nur Buchstaben, Ziffern,
   * `_` und `.`, und eine Hoechstlaenge. Das ist KEIN falsches Passwort:
   * Better Auth antwortet darauf mit 422 und nicht mit 401, und ohne eigenen
   * Code landete es in der Oberflaeche als „Serverfehler". Gemessen am
   * laufenden Server: ein Bindestrich im Namen genuegt. Aufgefallen ist es
   * ausserdem mit einem 61 Zeichen langen Platzhalter aus einem
   * Zugangsdaten-Tresor (USERNAME_TOO_LONG) — da sucht man den Fehler sonst
   * lange auf dem Server.
   */
  | 'invalid-username'
  | 'rate-limited'
  | 'not-signed-in'
  | 'offline'
  | 'server'

export interface SyncDevice {
  slug: string
  version: number
  /** Die Id GENAU DIESER Version — die Adresse fuer Bestaetigen und
   *  Beanstanden (`/api/versions/<id>/…`). Eine Bestaetigung gilt fuer eine
   *  Version, nicht fuer das Geraet; mit der Versionsnummer allein koennte
   *  ein Planner sie nicht abschicken. Server ohne dieses Feld (vor 11/2026)
   *  liefern 0: dann zeigt der Planner den Stand, aber keinen Knopf. */
  versionId: number
  seq: number
  /** Verborgen oder ohne Ansicht fuer diesen Planner: lokal entfernen. */
  removed: boolean
  status: 'verified' | 'confirmed' | 'unconfirmed' | 'disputed'
  confirmations: number
  core: {
    manufacturer: string
    model: string
    category: string
    description?: string
    sourceUrl?: string
    powerWatts?: number
    rackUnits?: number
    weightKg?: number
  }
  /** Das Objekt im Bibliotheksformat DIESES Planners; null bei `removed`. */
  facet: Record<string, unknown> | null
}

export interface SyncResponse {
  format: 'avplan-device-sync'
  version: 1
  planner: LibraryPlanner
  latestSeq: number
  devices: SyncDevice[]
}

export interface ProposalCore {
  manufacturer: string
  model: string
  category: string
  description?: string
  /** Pflicht, wenn keine PDF hochgeladen wird: Link aufs Herstellerdatenblatt. */
  sourceUrl: string
  powerWatts?: number
  rackUnits?: number
  weightKg?: number
}

export class LibraryError extends Error {
  code: LibraryErrorCode
  status: number
  constructor(code: LibraryErrorCode, status = 0, message?: string) {
    super(message ?? code)
    this.code = code
    this.status = status
  }
}

const basis = (server: string) => server.replace(/\/+$/, '')

/**
 * Hoechstens so lange wartet eine Anfrage, dann gilt der Server als offline.
 *
 * Ohne Frist haengt ein Abgleich an einem Server, der die Verbindung annimmt
 * und dann schweigt (Proxy vor einem gestoppten Container, halbtote Leitung
 * im Hallen-WLAN), unbegrenzt — und weil jeder Planner waehrenddessen
 * „laeuft gerade" gesetzt hat, versucht er es bis zum Neustart nie wieder.
 * Das Hochladen bekommt mehr Zeit: 100 Eintraege mit Facet sind kein
 * Sekundenpaket.
 */
export const REQUEST_TIMEOUT_MS = 15_000
export const UPLOAD_TIMEOUT_MS = 120_000

async function anfrage(
  server: string,
  pfad: string,
  init: { method?: 'GET' | 'POST' | 'DELETE'; token?: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<Response> {
  try {
    return await fetch(`${basis(server)}${pfad}`, {
      signal: AbortSignal.timeout(init.timeoutMs ?? REQUEST_TIMEOUT_MS),
      method: init.method ?? 'GET',
      // Nie Cookies: der Planner ist ein fremder Ursprung, das Token ist
      // die einzige Sitzung.
      credentials: 'omit',
      headers: {
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(init.method && init.method !== 'GET' ? { 'x-requested-with': 'device-library' } : {}),
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
        ...init.headers,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new LibraryError('offline')
  }
}

async function jsonOderNull(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

const fehlerAus = (res: Response, body: Record<string, unknown> | null): LibraryErrorCode => {
  const code = String(body?.code ?? body?.error ?? '')
  if (res.status === 429) return 'rate-limited'
  // Better Auth antwortet in GROSSBUCHSTABEN, die Bibliotheks-Routen klein.
  if (code === 'EMAIL_NOT_VERIFIED' || code === 'email-not-verified') return 'email-not-verified'
  if (code === 'guidelines-outdated') return 'guidelines-outdated'
  // Diese fuenf muessen VOR der 409-Pauschale stehen: sie kommen mit 403
  // oder 409 und bedeuten etwas voellig anderes als „gibt es schon".
  if (code === 'own-version' || code === 'own-proposal') return 'own-version'
  if (code === 'already-disputed') return 'already-disputed'
  if (code === 'not-current-version') return 'not-current-version'
  if (code === 'pending-exists') return 'pending-exists'
  if (code === 'comment-required') return 'comment-required'
  if (code === 'unchanged') return 'unchanged'
  if (code === 'blocked') return 'blocked'
  if (res.status === 409 || code === 'exists') return 'exists'
  if (code === 'INVALID_CODE' || code === 'INVALID_TWO_FACTOR_CODE' || code === 'OTP_HAS_EXPIRED') return 'wrong-code'
  if (code === 'INVALID_USERNAME' || code === 'USERNAME_TOO_LONG' || code === 'USERNAME_TOO_SHORT') return 'invalid-username'
  if (res.status === 401 && code === 'not-signed-in') return 'not-signed-in'
  if (res.status === 401 || res.status === 403) return 'wrong-credentials'
  return 'server'
}

const nutzerAus = (u: Record<string, unknown>): LibraryUser => ({
  id: String(u.id),
  email: String(u.email),
  username: String(u.displayUsername ?? u.username ?? u.name ?? ''),
  emailVerified: !!u.emailVerified,
})

/** `kennung` mit @ gilt als E-Mail, sonst als Benutzername. */
export async function signIn(server: string, kennung: string, passwort: string): Promise<SignInResult> {
  const perMail = kennung.includes('@')
  let res: Response
  try {
    res = await anfrage(server, perMail ? '/api/auth/sign-in/email' : '/api/auth/sign-in/username', {
      method: 'POST',
      body: perMail ? { email: kennung.trim(), password: passwort } : { username: kennung.trim(), password: passwort },
    })
  } catch (e) {
    return { kind: 'error', code: e instanceof LibraryError ? e.code : 'offline' }
  }
  const body = await jsonOderNull(res)
  if (!res.ok) return { kind: 'error', code: fehlerAus(res, body), message: String(body?.message ?? '') }
  if (body?.twoFactorRedirect) {
    const challenge = res.headers.get('x-auth-challenge')
    return challenge ? { kind: 'second-factor', challenge } : { kind: 'error', code: 'server' }
  }
  const token = res.headers.get('set-auth-token')
  if (!token || !body?.user) return { kind: 'error', code: 'server' }
  return { kind: 'ok', token, user: nutzerAus(body.user as Record<string, unknown>) }
}

/** Zweiter Schritt bei aktivierter Zwei-Faktor-Anmeldung (Code aus der App). */
export async function verifySecondFactor(server: string, challenge: string, code: string): Promise<SignInResult> {
  let res: Response
  try {
    res = await anfrage(server, '/api/auth/two-factor/verify-totp', {
      method: 'POST',
      body: { code: code.replace(/\s/g, '') },
      headers: { 'x-auth-challenge': challenge },
    })
  } catch (e) {
    return { kind: 'error', code: e instanceof LibraryError ? e.code : 'offline' }
  }
  const body = await jsonOderNull(res)
  if (!res.ok) return { kind: 'error', code: fehlerAus(res, body) }
  const token = res.headers.get('set-auth-token')
  if (!token || !body?.user) return { kind: 'error', code: 'server' }
  return { kind: 'ok', token, user: nutzerAus(body.user as Record<string, unknown>) }
}

/** `null` = Token abgelaufen oder widerrufen: neu anmelden. */
export async function currentUser(server: string, token: string): Promise<LibraryUser | null> {
  const res = await anfrage(server, '/api/auth/get-session', { token })
  if (!res.ok) return null
  const body = await jsonOderNull(res)
  return body?.user ? nutzerAus(body.user as Record<string, unknown>) : null
}

export async function signOut(server: string, token: string): Promise<void> {
  try {
    await anfrage(server, '/api/auth/sign-out', { method: 'POST', token, body: {} })
  } catch {
    // Abmelden geht auch offline: der Planner vergisst das Token trotzdem.
  }
}

/** Alles nach `after` (0 = alles). Den `latestSeq` der Antwort merkt sich der Planner. */
export async function sync(server: string, token: string, planner: LibraryPlanner, after: number): Promise<SyncResponse> {
  const res = await anfrage(server, `/api/sync?planner=${planner}&after=${Math.max(0, Math.floor(after))}`, { token })
  const body = await jsonOderNull(res)
  if (!res.ok) throw new LibraryError(fehlerAus(res, body), res.status)
  if (body?.format !== 'avplan-device-sync') throw new LibraryError('server', res.status, 'unexpected format')
  return body as unknown as SyncResponse
}

export interface SyncResult {
  /** `true`: `response` ist der GANZE Stand und ersetzt den Cache.
   *  `false`: `response` sind nur die Aenderungen nach `after`. */
  reset: boolean
  response: SyncResponse
}

/**
 * Der Abgleich, wie ihn JEDER Planner faehrt — die Regel steht hier und nicht
 * fuenfmal in fuenf Repos.
 *
 * DER VERTRAG. Die Bibliothek muss weiterarbeiten, wenn der Server weg ist.
 * Daraus folgt fuer jeden Planner:
 *
 *  1. Der Cache wird nur durch eine ERFOLGREICHE Antwort geaendert. Offline,
 *     Zeitueberschreitung, Serverfehler, abgelaufene Anmeldung: der Stand
 *     bleibt, wie er ist. Abmelden leert ihn nicht.
 *  2. Der Cache gehoert zu einer Server-Adresse, aber eine andere Adresse
 *     LOESCHT ihn nicht: jeder Server hat seinen eigenen Platz, und wer
 *     zurueckwechselt, hat seinen alten Stand wieder.
 *  3. Meldet der Server einen kleineren `latestSeq` als gemerkt, ist er nicht
 *     mehr derselbe (neu aufgesetzt, Sicherung eingespielt): dann den ganzen
 *     Stand holen (`reset: true`). Kommt dabei NICHTS zurueck, ist das kein
 *     neuer Stand, sondern ein leerer Server — Fehler `server`, der Cache
 *     bleibt. Sonst loeschte ein frisch aufgesetzter Ersatzserver mit einem
 *     einzigen Abgleich jede Bibliothek, die sich mit ihm verbindet.
 */
export async function syncFrom(server: string, token: string, planner: LibraryPlanner, after: number): Promise<SyncResult> {
  const delta = await sync(server, token, planner, after)
  if (delta.latestSeq >= after) return { reset: false, response: delta }
  const ganz = await sync(server, token, planner, 0)
  if (!ganz.devices.some((d) => !d.removed)) {
    throw new LibraryError('server', 200, 'server-empty')
  }
  return { reset: true, response: ganz }
}

/**
 * Ein Geraet vorschlagen. Es geht in die Moderation und ist fuer andere erst
 * nach der Freigabe sichtbar. `facet` ist das Objekt im Bibliotheksformat des
 * einreichenden Planners.
 *
 * MIT `slug` WIRD DARAUS EINE AENDERUNG an einem Geraet, das es schon gibt —
 * derselbe Weg, dieselbe Moderation. Ohne `slug` ein neues Geraet. Der
 * `comment` sagt der Moderation, WAS sich aendert und woher es belegt ist;
 * bei einer Aenderung an fremden Daten ist das der halbe Vorgang, deshalb
 * geht er mit.
 */
export async function propose(
  server: string,
  token: string,
  planner: LibraryPlanner,
  core: ProposalCore,
  facet: Record<string, unknown>,
  opts: { slug?: string; comment?: string } = {},
): Promise<{ slug: string; state: string; proposal?: number; findings?: unknown[] }> {
  const res = await anfrage(server, '/api/proposals', {
    method: 'POST',
    token,
    body: {
      ...(opts.slug ? { slug: opts.slug } : {}),
      comment: opts.comment ?? '',
      data: { ...core, planners: { [planner]: facet } },
    },
  })
  const body = await jsonOderNull(res)
  if (!res.ok) throw new LibraryError(fehlerAus(res, body), res.status, String(body?.error ?? ''))
  return body as { slug: string; state: string; proposal?: number; findings?: unknown[] }
}

export interface UploadItem {
  /** Die eigene Id des Eintrags im Planner; kommt im Ergebnis zurueck. */
  localId: string
  core: ProposalCore
  facet: Record<string, unknown>
}

export type UploadState = 'created' | 'edit-proposed' | 'pending-updated' | 'approved' | 'in-sync' | 'blocked' | 'error'

export interface UploadResult {
  localId: string
  state: UploadState
  slug?: string
  /** Stand in der Moderation — auch bei `in-sync`: wartet noch oder ist live. */
  moderation?: 'pending' | 'approved'
  findings?: unknown
  error?: string
}

/** Hoechstens so viele Eintraege je Anfrage; `upload` teilt groessere Mengen selbst. */
export const UPLOAD_BATCH = 100

/** Und hoechstens so viele Zeichen je Anfrage (Ein- und Ausgaenge zaehlen ohne
 *  Obergrenze: ein 576x576-Router allein ist rund 76 KB). Ein einzelnes Geraet
 *  geht immer raus, auch wenn es groesser ist. */
export const UPLOAD_BATCH_ZEICHEN = 1024 * 1024

/** Eintraege in Anfragen aufteilen — nach Anzahl UND Groesse. */
export function pakete<T>(items: readonly T[]): T[][] {
  const out: T[][] = []
  let paket: T[] = []
  let zeichen = 0
  for (const item of items) {
    const n = JSON.stringify(item).length
    if (paket.length && (paket.length >= UPLOAD_BATCH || zeichen + n > UPLOAD_BATCH_ZEICHEN)) {
      out.push(paket)
      paket = []
      zeichen = 0
    }
    paket.push(item)
    zeichen += n
  }
  if (paket.length) out.push(paket)
  return out
}

/**
 * Lokale Eintraege hochladen. Gleiches Geraet (Hersteller + Modell) wird
 * nicht doppelt angelegt: die Ansicht dieses Planners kommt als naechste
 * Version dazu. Moderation bleibt — ausser das Konto ist Admin.
 * Ergebnis je Eintrag, auch wenn einzelne blockiert sind.
 */
export async function upload(
  server: string,
  token: string,
  planner: LibraryPlanner,
  items: UploadItem[],
): Promise<UploadResult[]> {
  const out: UploadResult[] = []
  for (const paket of pakete(items)) {
    const res = await anfrage(server, '/api/upload', {
      method: 'POST',
      token,
      body: { planner, items: paket },
      timeoutMs: UPLOAD_TIMEOUT_MS,
    })
    const body = await jsonOderNull(res)
    if (!res.ok) throw new LibraryError(fehlerAus(res, body), res.status, String(body?.error ?? ''))
    out.push(...((body?.results ?? []) as UploadResult[]))
  }
  return out
}

// ───────────────────────────────────────────────────────────────────────────
// Bestaetigen und beanstanden — die Bewertung aus dem Planner heraus.
//
// WARUM DAS IN DEN PLANNER GEHOERT UND NICHT NUR AUF DIE WEBSITE. Geprueft
// wird da, wo das Geraet steht: wer im Plan merkt, dass die Vorlage eine
// Buchse zu viel hat, soll das im selben Fenster sagen koennen. Jeder Umweg
// ueber den Browser kostet den Hinweis.
//
// EINE BESTAETIGUNG GILT FUER EINE VERSION, nicht fuer das Geraet (siehe
// `shared/status.ts`). Deshalb nimmt jede dieser Funktionen `versionId` aus
// dem Abgleich und nicht den Slug: nach einer Aenderung zaehlt neu, und eine
// Bestaetigung, die aus einem alten Stand kaeme, bekommt vom Server ein
// `not-current-version` statt stillschweigend die neue Version zu
// beglaubigen, die niemand angesehen hat.
// ───────────────────────────────────────────────────────────────────────────

/**
 * NAMEN MIT ENDUNG `Version`, und das ist kein Geschmack: eine exportierte
 * Funktion namens `confirm` ueberdeckt in jedem Modul, das sie einfuehrt, das
 * globale `window.confirm`. Ein spaeterer, harmloser Aufruf `confirm('…?')`
 * landete dann stumm in der Bibliothek statt im Browser-Dialog. Der
 * cable-planner hat dafuer einen Waechter (`tests/nativeDialogs.test.ts`),
 * und der hat recht.
 */

/** „am Geraet" wiegt mehr als „gegen Datenblatt" — verifiziert braucht beides. */
export type ConfirmMethod = 'hands-on' | 'datasheet'

export interface ConfirmInput {
  method: ConfirmMethod
  /** Firmware-Stand, unter dem geprueft wurde; leer erlaubt. */
  firmware?: string
  note?: string
}

export async function confirmVersion(server: string, token: string, versionId: number, input: ConfirmInput): Promise<void> {
  const res = await anfrage(server, `/api/versions/${versionId}/confirm`, {
    method: 'POST',
    token,
    body: { method: input.method, firmware: input.firmware ?? '', note: input.note ?? '' },
  })
  if (!res.ok) throw new LibraryError(fehlerAus(res, await jsonOderNull(res)), res.status)
}

/** Die eigene Bestaetigung zuruecknehmen. */
export async function unconfirmVersion(server: string, token: string, versionId: number): Promise<void> {
  const res = await anfrage(server, `/api/versions/${versionId}/confirm`, { method: 'DELETE', token })
  if (!res.ok) throw new LibraryError(fehlerAus(res, await jsonOderNull(res)), res.status)
}

/**
 * Beanstanden: die Daten sind falsch. Eine offene Beanstandung ueberstimmt
 * alle Bestaetigungen, bis sie geklaert ist — deshalb verlangt der Server
 * einen Grund von mindestens zehn Zeichen und nicht bloss einen Klick.
 */
export async function disputeVersion(server: string, token: string, versionId: number, reason: string): Promise<void> {
  const res = await anfrage(server, `/api/versions/${versionId}/disputes`, { method: 'POST', token, body: { reason } })
  if (!res.ok) throw new LibraryError(fehlerAus(res, await jsonOderNull(res)), res.status)
}

/** Wo man ein Konto anlegt — die Registrierung laeuft auf der Website
 *  (E-Mail bestaetigen, Richtlinien annehmen), nicht im Planner. */
export const registerUrl = (server: string) => `${basis(server)}/register`
export const forgotPasswordUrl = (server: string) => `${basis(server)}/forgot`
export const deviceUrl = (server: string, slug: string) => `${basis(server)}/d/${encodeURIComponent(slug)}`
