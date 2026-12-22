/**
 * v7.9.86 / #197 — Multi-Provider AI Port-Suggestions.
 *
 * Vorher: nur Gemini. Jetzt drei Provider auswählbar:
 *   - gemini  (Google Generative Language API)
 *   - claude  (Anthropic Messages API, mit Websuche)
 *   - openai  (OpenAI Chat Completions)
 *   - lokal   (Ollama auf diesem Rechner oder im Netz; OpenAI-kompatibel)
 *
 * WELCHES Modell jeder davon benutzt, steht nicht mehr hier, sondern im
 * KI-Modus (`aiModus.ts`): sparsam, ausgewogen oder genau. Dieselbe Datei
 * legt Denktiefe, Anzahl der Websuchen und den Token-Deckel fest — die vier
 * Werte, die ueber den Preis einer Abfrage entscheiden. Der Grund dafuer
 * (gemessen: $0,25 je Geraet im alten Profil) steht im Kopf von `aiModus.ts`.
 *
 * Jeder Provider hat seinen eigenen API-Key (localStorage-Slot). Der
 * `selectedAiProvider` wird ebenfalls in localStorage gespeichert.
 *
 * Bestehende `getGeminiApiKey()` / `setGeminiApiKey()` bleiben als
 * Compat-Aliases erhalten — alter Code in der Codebase (LibraryPanel,
 * Settings-Dialog, NewRentmanDeviceWizard) funktioniert weiter ohne
 * Anpassung.
 *
 * suggestFromAI() dispatcht intern auf den ausgewählten Provider, der
 * Caller-Code bleibt unverändert.
 */
import type { PortGroupHint } from './portSuggestions'
import { normalizeHints, parseJsonResponse, PORT_ANLEITUNG, PORT_FRAGE } from './aiPortFrage'
import { STORAGE_KEYS } from './storageKeys'
import { format, tr } from './i18n'
import { aiModell, aiProfil, type AiProvider } from './aiModus'
import { verbuchen } from './aiKosten'
import { istGesperrt } from './lizenz'
import { proSatz } from './proHinweis'
import { antwortAusCache, antwortInCache, cacheSchluessel } from './aiAntwortCache'

export type { AiProvider }

const STORAGE_PROVIDER_SELECTED = 'cable-planner:ai-provider'
const STORAGE_KEY_GEMINI = STORAGE_KEYS.geminiApiKey
const STORAGE_KEY_CLAUDE = 'cable-planner:claude-api-key'
const STORAGE_KEY_OPENAI = 'cable-planner:openai-api-key'
/**
 * Beim lokalen Anbieter steht im Schluessel-Platz die SERVER-ADRESSE. Damit
 * gilt jede vorhandene Abfrage „ist ein Schluessel da?" unveraendert auch fuer
 * ihn: eingetragene Adresse = bereit. Ein zweites Feld haette an sieben
 * Aufrufstellen eine zweite Bedingung gebraucht.
 */
const STORAGE_KEY_LOKAL = 'cable-planner:lokal-url'
const STORAGE_KEY_CLAUDE_WORKSPACE = 'cable-planner:claude-workspace-id'


// ─── Provider-Konfiguration ────────────────────────────────────────────

interface ProviderConfig {
  label: string
  storageKey: string
  /** URL für API-Key-Verwaltung damit der User direkt zum richtigen
   *  Dashboard navigieren kann. */
  consoleUrl: string
  /** Per-Provider override via window — für E2E-Tests. */
  overrideKey: string
  /**
   * Wie ein Schluessel dieses Anbieters ANFAENGT — als Platzhalter im
   * Eingabefeld.
   *
   * Dazugekommen 2026-09-28, weil im Anlegen-Dialog `AIza…` fest im Markup
   * stand: ein Platzhalter, der die Form eines Gemini-Schluessels zeigt,
   * waehrend Claude gewaehlt ist, ist eine falsche Auskunft an genau der
   * Stelle, an der jemand pruefen will, ob er das Richtige eingefuegt hat.
   */
  keyHint: string
}

const PROVIDERS: Record<AiProvider, ProviderConfig> = {
  gemini: {
    label: 'Google Gemini',
    storageKey: STORAGE_KEY_GEMINI,
    consoleUrl: 'https://aistudio.google.com/app/apikey',
    overrideKey: '__CABLE_PLANNER_GEMINI__',
    keyHint: 'AIza…',
  },
  claude: {
    label: 'Anthropic Claude',
    storageKey: STORAGE_KEY_CLAUDE,
    consoleUrl: 'https://console.anthropic.com/settings/keys',
    overrideKey: '__CABLE_PLANNER_CLAUDE__',
    keyHint: 'sk-ant-…',
  },
  openai: {
    label: 'OpenAI',
    storageKey: STORAGE_KEY_OPENAI,
    consoleUrl: 'https://platform.openai.com/api-keys',
    overrideKey: '__CABLE_PLANNER_OPENAI__',
    keyHint: 'sk-…',
  },
  lokal: {
    label: 'Local (Ollama)',
    storageKey: STORAGE_KEY_LOKAL,
    consoleUrl: 'https://ollama.com/download',
    overrideKey: '__CABLE_PLANNER_LOKAL__',
    keyHint: 'http://localhost:11434',
  },
}

export const listAiProviders = (): Array<{ id: AiProvider; config: ProviderConfig }> =>
  (Object.keys(PROVIDERS) as AiProvider[]).map((id) => ({ id, config: PROVIDERS[id] }))

export const getAiProviderConfig = (provider: AiProvider): ProviderConfig => PROVIDERS[provider]

// ─── Provider-Auswahl-State ────────────────────────────────────────────

export const getSelectedAiProvider = (): AiProvider => {
  try {
    const v = localStorage.getItem(STORAGE_PROVIDER_SELECTED)
    if (v === 'gemini' || v === 'claude' || v === 'openai' || v === 'lokal') return v
  } catch {
    /* ignore */
  }
  return 'gemini'
}

export const setSelectedAiProvider = (provider: AiProvider): void => {
  try {
    localStorage.setItem(STORAGE_PROVIDER_SELECTED, provider)
  } catch {
    /* ignore */
  }
}

// ─── Per-Provider API-Key-Verwaltung ───────────────────────────────────

export const getApiKey = (provider: AiProvider): string => {
  try {
    return localStorage.getItem(PROVIDERS[provider].storageKey) ?? ''
  } catch {
    return ''
  }
}

export const setApiKey = (provider: AiProvider, key: string): void => {
  try {
    if (key) localStorage.setItem(PROVIDERS[provider].storageKey, key)
    else localStorage.removeItem(PROVIDERS[provider].storageKey)
  } catch {
    /* ignore */
  }
}

/**
 * Workspace-ID fuer Claude-Schluessel, die keinem Workspace zugeordnet sind.
 *
 * Gemeldet 2026-10-09: „Claude API 400: This API key is not scoped to a
 * workspace, so this request must include the anthropic-workspace-id
 * header". Solche Schluessel gelten fuer die ganze Organisation; die API
 * verlangt dann bei jeder Anfrage, welcher Workspace gemeint ist. Leer
 * heisst: kein Header — der Normalfall fuer Workspace-Schluessel.
 */
export const getClaudeWorkspaceId = (): string => {
  try {
    return localStorage.getItem(STORAGE_KEY_CLAUDE_WORKSPACE) ?? ''
  } catch {
    return ''
  }
}

export const setClaudeWorkspaceId = (id: string): void => {
  try {
    if (id) localStorage.setItem(STORAGE_KEY_CLAUDE_WORKSPACE, id)
    else localStorage.removeItem(STORAGE_KEY_CLAUDE_WORKSPACE)
  } catch {
    /* ignore */
  }
}

/** Returns true if at least one provider has a key configured. Used by
 *  caller-Code um den AI-Button aktiv/inaktiv zu machen. */
export const hasAnyAiKey = (): boolean =>
  (Object.keys(PROVIDERS) as AiProvider[]).some((p) => getApiKey(p).length > 0)

// ── Legacy-Compat ──────────────────────────────────────────────────────
// Existing code uses getGeminiApiKey/setGeminiApiKey. Wir liefern die
// Funktionen unverändert weiter aber lenken sie auf den neuen per-
// Provider-Pfad um, damit Migration sanft läuft.

// ─── WARUM DIESE ZWEI NICHT MEHR BENUTZT WERDEN ─────────────────────────
//
// Sie waren als sanfte Migration gedacht und wurden zur Falle. Am 2026-09-28
// gemeldet: „in den KI Ausfuellen der Geraeteinfos ist immer Gemini
// hinterlegt, unabhaengig von dem was im Menue ausgewaehlt ist." Beide
// Anlegen-Dialoge (`LibraryPanel`, `NewRentmanDeviceWizard`) riefen sie —
// sie sehen wie „der KI-Schluessel" aus, sind aber `getApiKey('gemini')`.
// Folge: mit Claude oder OpenAI gewaehlt meldete der Knopf „kein API-Key",
// und der im Fenster nachgetragene Schluessel landete unter Gemini, wo ihn
// niemand mehr las.
//
// Sie bleiben als Schnittstelle stehen (Fremdcode kann sie rufen), aber im
// eigenen Quelltext ruft sie nichts mehr; `tests/kiAnbieter.test.ts` haelt das
// fest. Wer einen Schluessel braucht, fragt `getApiKey(getSelectedAiProvider())`
// — dann steht die Auswahl in der Antwort.
export const getGeminiApiKey = (): string => getApiKey('gemini')
export const setGeminiApiKey = (key: string): void => setApiKey('gemini', key)

// ─── Provider-Implementierungen ────────────────────────────────────────

const overrideFor = <T = unknown>(key: string): T | undefined =>
  (globalThis as Record<string, unknown>)[key] as T | undefined

/**
 * Bilder als Data-URI (`data:image/jpeg;base64,…`) in Mime-Typ und Nutzlast
 * zerlegen. Alle drei Anbieter wollen die Nutzlast ohne Praefix — nur OpenAI
 * nimmt die ganze Data-URI.
 */
export const zerlegeDataUri = (dataUri: string): { mime: string; data: string } => {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUri)
  if (!m) throw new Error('Image is not a base64 data URI')
  return { mime: m[1], data: m[2] }
}

const callGemini = async (
  apiKey: string,
  prompt: string,
  images: string[] = [],
  opts: AiCallOptions = {},
): Promise<string> => {
  const override = overrideFor<{ base?: string; model?: string }>('__CABLE_PLANNER_GEMINI__')
  const base = override?.base ?? 'https://generativelanguage.googleapis.com/v1beta'
  const profil = aiProfil()
  const model = override?.model ?? aiModell('gemini')
  const suchen = opts.webSearch ? profil.webSuchen : 0
  const url = `${base}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
  const body = {
    ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
    contents: [
      {
        role: 'user',
        parts: [
          ...images.map((uri) => {
            const { mime, data } = zerlegeDataUri(uri)
            return { inline_data: { mime_type: mime, data } }
          }),
          { text: prompt },
        ],
      },
    ],
    // Google-Suche und JSON-Modus schliessen sich bei Gemini aus; das JSON
    // holt dann parseJsonResponse aus dem Text.
    ...(suchen > 0 ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: {
      ...(suchen > 0 ? {} : { responseMimeType: 'application/json' }),
      maxOutputTokens: opts.maxTokens ?? profil.maxTokens,
      // Denken kostet Ausgabe-Token. 0 schaltet es ab; `gemini-2.5-pro` nimmt
      // das nicht an, dort steht im Profil -1 und der Schluessel entfaellt.
      ...(profil.geminiDenkbudget >= 0
        ? { thinkingConfig: { thinkingBudget: profil.geminiDenkbudget } }
        : {}),
      temperature: 0.2,
    },
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Gemini API ${res.status}: ${text.slice(0, 200)}`)
  }
  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> }
      groundingMetadata?: unknown
    }>
    usageMetadata?: {
      promptTokenCount?: number
      candidatesTokenCount?: number
      thoughtsTokenCount?: number
      cachedContentTokenCount?: number
    }
  }
  const u = json.usageMetadata ?? {}
  verbuchen({
    provider: 'gemini',
    modell: model,
    ein: u.promptTokenCount ?? 0,
    aus: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    cache: u.cachedContentTokenCount ?? 0,
    cacheNeu: 0,
    // Google nennt die Zahl der Suchen nicht; die Antwort sagt nur, ob
    // geerdet wurde. Eine geerdete Antwort zaehlt daher als eine Abfrage.
    suchen: json.candidates?.[0]?.groundingMetadata ? 1 : 0,
  })
  return json.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
}

interface AiCallOptions {
  /**
   * Vor der Antwort im Web nachschlagen. Gemeldet 2026-10-09: fuer
   * „Crestron DM-NVX-D30" kamen HDMI-Eingang, IEC 230V und USB-A — alles, was
   * ein Netzwerkgeraet „typischerweise" hat, nichts davon am Decoder. Aus dem
   * Namen allein raet jedes Modell die Produktfamilie, nicht das Geraet.
   */
  webSearch?: boolean
  /**
   * Obergrenze der Antwort. Ohne Angabe gilt die des KI-Modus; ein ganzer
   * Plan aus mehreren Dokumenten braucht mehr und nennt sie deshalb selbst.
   * Claude streamt ueber 16000, weil eine so lange Antwort ohne Stream in den
   * HTTP-Timeout laeuft.
   */
  maxTokens?: number
  /**
   * Der unveraenderliche Teil der Anweisung — Schema, Vokabeln, Regeln.
   *
   * Getrennt vom Prompt, weil er bei jeder Abfrage derselbe ist: Claude darf
   * ihn dann zwischenspeichern (`cache_control`) und liest ihn beim naechsten
   * Geraet zu einem Zehntel des Preises. Gemini bekommt ihn als
   * `systemInstruction`, OpenAI als `system`-Nachricht. Wer ihn weglaesst,
   * schickt wie bisher alles in einer Nutzer-Nachricht.
   */
  system?: string
}

/** Anhang als Data-URI: Bild (`image/*`) oder PDF (`application/pdf`). */
const istPdf = (mime: string): boolean => mime === 'application/pdf'

/** Die Zahlen, die jede Antwort der Messages-API mitbringt. */
interface ClaudeUsage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  server_tool_use?: { web_search_requests?: number }
}

const verbucheClaude = (modell: string, usage?: ClaudeUsage): void => {
  if (!usage) return
  verbuchen({
    provider: 'claude',
    modell,
    ein: usage.input_tokens ?? 0,
    aus: usage.output_tokens ?? 0,
    cache: usage.cache_read_input_tokens ?? 0,
    cacheNeu: usage.cache_creation_input_tokens ?? 0,
    suchen: usage.server_tool_use?.web_search_requests ?? 0,
  })
}

const callClaude = async (
  apiKey: string,
  prompt: string,
  images: string[] = [],
  opts: AiCallOptions = {},
): Promise<string> => {
  const override = overrideFor<{ base?: string; model?: string }>('__CABLE_PLANNER_CLAUDE__')
  const base = override?.base ?? 'https://api.anthropic.com/v1'
  const profil = aiProfil()
  const model = override?.model ?? aiModell('claude')
  const url = `${base}/messages`
  const workspaceId = getClaudeWorkspaceId().trim()
  const maxTokens = opts.maxTokens ?? profil.maxTokens
  const stream = maxTokens > 16000
  const suchen = opts.webSearch ? profil.webSuchen : 0
  // Den Ersatz bei Sicherheitsabsage nur bei Modellen, die ihn kennen —
  // Haiku 5.5 hat keinen, und ein `fallbacks` ohne Rueckhalt waere eine 400
  // auf jeder Abfrage im Modus „sparsam".
  const kennFallback = /^claude-(opus-5|sonnet-5-5|fable-5)/.test(model)
  const body: Record<string, unknown> = {
    model,
    max_tokens: maxTokens,
    ...(stream ? { stream: true } : {}),
    // Denktiefe ist der zweite Kostenhebel: Sonnet 5.5 steht ohne Angabe auf
    // `high`. Abschalten geht bei diesen Modellen nicht, `low` schon.
    output_config: { effort: profil.effort },
    // Verweigert ein Sicherheitsfilter, beantwortet ein anderes Modell.
    ...(kennFallback ? { fallbacks: 'default' } : {}),
    ...(suchen > 0
      ? { tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: suchen }] }
      : {}),
    // Der unveraenderliche Teil der Anweisung wird zwischengespeichert; beim
    // naechsten Geraet kostet er ein Zehntel. Ist er kuerzer als das
    // Mindestmass des Modells, speichert die API nichts und berechnet auch
    // nichts — es gibt also keinen Fall, in dem das teurer wird.
    ...(opts.system
      ? { system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }] }
      : {}),
    messages: [
      {
        role: 'user',
        content:
          images.length === 0
            ? prompt
            : [
                ...images.map((uri) => {
                  const { mime, data } = zerlegeDataUri(uri)
                  return {
                    type: istPdf(mime) ? 'document' : 'image',
                    source: { type: 'base64', media_type: mime, data },
                  }
                }),
                { type: 'text', text: prompt },
              ],
      },
    ],
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      // CORS-Safe-Header-Flag damit der Browser ohne Backend-Proxy direkt
      // ansprechen kann (Anthropic erlaubt das mit einem expliziten Opt-In).
      'anthropic-dangerous-direct-browser-access': 'true',
      ...(kennFallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
      ...(workspaceId ? { 'anthropic-workspace-id': workspaceId } : {}),
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    if (text.includes('anthropic-workspace-id')) {
      throw new Error(
        workspaceId
          ? `Claude API ${res.status}: the workspace ID you entered was not accepted. Check it in the Anthropic Console under Settings → Workspaces.`
          : `Claude API ${res.status}: this key is not scoped to a workspace. Enter the workspace ID under Settings → Integrations → Anthropic Claude (Anthropic Console → Settings → Workspaces, starts with wrkspc_), or create the key inside a workspace.`,
      )
    }
    throw new Error(`Claude API ${res.status}: ${text.slice(0, 200)}`)
  }
  if (stream) return leseClaudeStream(res, model)
  const json = (await res.json()) as {
    stop_reason?: string
    content?: Array<{ type?: string; text?: string }>
    usage?: ClaudeUsage
  }
  verbucheClaude(model, json.usage)
  if (json.stop_reason === 'refusal') throw new Error('Claude API: request declined')
  // Mit Websuche kommt die Antwort in mehreren Textbloecken (Zitate teilen
  // sie); die JSON-Antwort steht am Ende.
  return (json.content ?? [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('')
}

/**
 * Text aus einem Server-Sent-Events-Strom der Messages-API zusammensetzen.
 *
 * Mit `modell` wird am Ende auch der Verbrauch verbucht — die Token-Zahlen
 * kommen im Strom zweimal: die Eingabe in `message_start`, die Ausgabe im
 * `message_delta` am Schluss.
 */
export const leseClaudeStream = async (res: Response, modell?: string): Promise<string> => {
  if (!res.body) throw new Error('Claude API: empty stream')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let puffer = ''
  let text = ''
  let stopReason = ''
  const usage: ClaudeUsage = {}
  const zeile = (z: string) => {
    if (!z.startsWith('data:')) return
    const ev = JSON.parse(z.slice(5).trim()) as {
      type?: string
      message?: { usage?: ClaudeUsage }
      usage?: ClaudeUsage
      delta?: { type?: string; text?: string; stop_reason?: string }
      error?: { message?: string }
    }
    if (ev.type === 'message_start' && ev.message?.usage) Object.assign(usage, ev.message.usage)
    if (ev.type === 'message_delta' && ev.usage) Object.assign(usage, ev.usage)
    if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') text += ev.delta.text ?? ''
    if (ev.type === 'message_delta' && ev.delta?.stop_reason) stopReason = ev.delta.stop_reason
    if (ev.type === 'error') throw new Error(`Claude API: ${ev.error?.message ?? 'stream error'}`)
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (value) puffer += decoder.decode(value, { stream: true })
    let i
    while ((i = puffer.indexOf('\n')) !== -1) {
      zeile(puffer.slice(0, i).trimEnd())
      puffer = puffer.slice(i + 1)
    }
    if (done) break
  }
  if (puffer.trim()) zeile(puffer.trim())
  if (modell) verbucheClaude(modell, usage)
  if (stopReason === 'refusal') throw new Error('Claude API: request declined')
  if (stopReason === 'max_tokens') {
    throw new Error('Claude API: the answer was cut off at the token limit — split the documents into smaller batches.')
  }
  return text
}

/**
 * Chat Completions — OpenAI selbst und alles, was dieselbe Schnittstelle
 * spricht. Ollama tut das unter `/v1`; der lokale Anbieter ist deshalb kein
 * eigener Weg, sondern dieser mit anderer Adresse und ohne Schluessel.
 * `response_format: json_object` versteht Ollama ebenfalls.
 */
const callChatCompletions = async (
  provider: 'openai' | 'lokal',
  apiKey: string,
  prompt: string,
  images: string[] = [],
  opts: AiCallOptions = {},
): Promise<string> => {
  const override = overrideFor<{ base?: string; model?: string }>(PROVIDERS[provider].overrideKey)
  const base =
    override?.base ??
    (provider === 'lokal' ? `${apiKey.replace(/\/+$/, '')}/v1` : 'https://api.openai.com/v1')
  const profil = aiProfil()
  const model = override?.model ?? aiModell(provider)
  const url = `${base}/chat/completions`
  const body = {
    model,
    temperature: 0.2,
    max_completion_tokens: Math.min(opts.maxTokens ?? profil.maxTokens, 16384),
    // Ollama liest `max_completion_tokens` nicht, sondern `max_tokens`.
    ...(provider === 'lokal' ? { max_tokens: Math.min(opts.maxTokens ?? profil.maxTokens, 16384) } : {}),
    response_format: { type: 'json_object' },
    messages: [
      ...(opts.system ? [{ role: 'system', content: opts.system }] : []),
      {
        role: 'user',
        content:
          images.length === 0
            ? prompt
            : [
                { type: 'text', text: prompt },
                ...images.map((uri, i) =>
                  istPdf(zerlegeDataUri(uri).mime)
                    ? { type: 'file', file: { filename: `document-${i + 1}.pdf`, file_data: uri } }
                    : { type: 'image_url', image_url: { url: uri } },
                ),
              ],
      },
    ],
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(provider === 'openai' ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify(body),
  }).catch((e: unknown) => {
    if (provider !== 'lokal') throw e
    throw new Error(
      format(
        tr('err.ai.lokalUnreachable', 'Local AI server at {url} not reachable. Is Ollama running?'),
        { url: apiKey },
      ),
    )
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`${PROVIDERS[provider].label} API ${res.status}: ${text.slice(0, 200)}`)
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: {
      prompt_tokens?: number
      completion_tokens?: number
      prompt_tokens_details?: { cached_tokens?: number }
    }
  }
  const cache = json.usage?.prompt_tokens_details?.cached_tokens ?? 0
  verbuchen({
    provider,
    modell: model,
    ein: Math.max(0, (json.usage?.prompt_tokens ?? 0) - cache),
    aus: json.usage?.completion_tokens ?? 0,
    cache,
    cacheNeu: 0,
    suchen: 0,
  })
  return json.choices?.[0]?.message?.content ?? ''
}

// ─── Dispatch ──────────────────────────────────────────────────────────

export const suggestFromAI = async (
  deviceName: string,
  category: string,
): Promise<PortGroupHint[]> => {
  const text = await completeWithAI(PORT_FRAGE(deviceName, category), [], {
    webSearch: true,
    system: PORT_ANLEITUNG,
  })
  const raw = parseJsonResponse(text)
  return normalizeHints(raw)
}

/**
 * Ports aus einem hochgeladenen Datenblatt. Das Modell bekommt den Text des
 * Datenblatts und keine Websuche: die Quelle ist das Dokument, nicht das
 * Netz. Gekappt, weil ein 60-seitiges Handbuch sonst das Token-Budget frisst.
 */
export const suggestFromDatasheetAI = async (
  deviceName: string,
  category: string,
  datasheet: string,
): Promise<PortGroupHint[]> => {
  const prompt = `${PORT_FRAGE(deviceName || 'see datasheet', category)}

Use ONLY the datasheet text below as the source. If it covers several models, list the connectors of
the model named above (or, if no name is given, the main model of the datasheet).

--- DATASHEET ---
${datasheet.slice(0, 40000)}
--- END ---`
  const text = await completeWithAI(prompt, [], { system: PORT_ANLEITUNG })
  return normalizeHints(parseJsonResponse(text))
}

/**
 * #414 — Generische Text→Text-Completion (2026-09-28: optional mit Bildern —
 * alle drei Anbieter nehmen sie in derselben Nachricht; siehe
 * `lib/fotoPortErkennung.ts`) über den ausgewählten Provider.
 * Wird von der KI-Plan-Generierung (planGeneration.ts) genutzt. Wirft, wenn
 * kein API-Key hinterlegt ist. Liefert den rohen Modell-Text (Caller parst
 * JSON selbst via parseJsonResponse).
 */
export const completeWithAI = async (
  prompt: string,
  images: string[] = [],
  opts: AiCallOptions = {},
): Promise<string> => {
  // #1540 — jede KI-Anfrage der App laeuft hier durch, also steht die Pro-Grenze hier.
  if (istGesperrt('ki-assistent')) throw new Error(proSatz('ki-assistent', tr))
  const provider = getSelectedAiProvider()
  const key = getApiKey(provider)
  if (!key) {
    throw new Error(
      format(tr('err.ai.noKey', 'No API key for {provider}. Please add one under Settings → AI.'), { provider: PROVIDERS[provider].label }),
    )
  }
  // Dieselbe Frage an dasselbe Modell kostet nur das erste Mal. Der Modus
  // steckt ueber den Modellnamen im Schluessel: wer auf „genau" umstellt,
  // bekommt eine neue Antwort und nicht die aus dem sparsamen Lauf.
  const schluessel = cacheSchluessel(
    provider,
    aiModell(provider),
    prompt,
    images.length,
    opts.system ?? '',
  )
  const gecacht = antwortAusCache(schluessel)
  if (gecacht !== undefined) return gecacht
  const antwort = await (() => {
    switch (provider) {
      case 'gemini':
        return callGemini(key, prompt, images, opts)
      case 'claude':
        return callClaude(key, prompt, images, opts)
      case 'openai':
        return callChatCompletions('openai', key, prompt, images, opts)
      case 'lokal':
        // Ohne Websuche: ein lokales Modell hat keinen Netzzugang, und genau
        // das ist der Grund, es zu waehlen.
        return callChatCompletions('lokal', key, prompt, images, { ...opts, webSearch: false })
    }
  })()
  antwortInCache(schluessel, antwort)
  return antwort
}
