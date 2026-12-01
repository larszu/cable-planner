// ───────────────────────────────────────────────────────────────────────────
// Kreuzschiene mit Ebenen (#1240, Stufe 1).
//
// Bisher kannte der Plan nur `Ziel -> Quelle` auf EINER Ebene. Eine echte
// Kreuzschiene fuehrt Video, Audio, Daten getrennt; ein Kreuzpunkt auf allen
// Ebenen ist der Normalfall, einer auf nur einer Ebene ein Breakaway.
// Dazu Salvo (benannte Menge, ein Ausloeser), Take-Modus (vormerken, dann
// gemeinsam schalten) und Sperren mit Besitzer, je Ziel und wahlweise je
// Ebene: Lock = niemand schaltet, Protect = nur der Besitzer schaltet.
// Kandidatenlisten begrenzen, welche Quellen ein Ziel bekommen darf;
// virtuelle Quellen und Ziele buendeln Anschluesse ueber die Ebenen.
// Monitor-Ausgaenge (`mon:n`) sind eigene Ziele neben den Hauptausgaengen.
//
// Die Ebene `video` liegt am Geraet in `plannedCrosspoints`/`videohubRouting`
// (dort liest sie der Signalweg); die uebrigen Ebenen in `switching.levels`.
// Diese Datei rechnet nur mit `MatrixState` und weiss davon nichts — die
// Abbildung macht `routerMatrixOf` / `routerPatch`.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { EquipmentItem } from '../../types/equipment'
import { deviceCrosspoints } from '../deviceCrosspoints'
import { followMakesCycle, resolveFollows } from './follow'
import {
  PLAN_OWNER,
  type DestLock,
  type LockKind,
  type ControlPanel,
  type MatrixLevelDef,
  type MatrixLevelFormat,
  type SwitchingProfile,
  type SwitchingSalvo,
  type SwitchingState,
  type VirtualPort,
} from './types'

export const VIDEO_LEVEL = 'video'
/** Praefix der Monitor-Ausgaenge: `mon:1`, `mon:2` … */
export const MONITOR_PREFIX = 'mon:'
export const isMonitorDest = (dest: string): boolean => dest.startsWith(MONITOR_PREFIX)

export interface MatrixState {
  /** `level -> ziel -> quelle` */
  levels: Record<string, Record<string, string>>
  pending: Record<string, Record<string, string>>
  locks: Record<string, DestLock>
  /** Monitor-Ausgaenge `mon:n -> quelle`. Sie fuehren nur Video. */
  monitor?: Record<string, string>
  /** Zulaessige Quellen je Ziel; fehlt ein Ziel: alle. */
  candidates?: Record<string, string[]>
  /** Bedienpulte; wer als Pult schaltet (`by`), unterliegt auch dessen Listen. */
  panels?: ControlPanel[]
  /** Ziel folgt Ziel, `folgendes -> fuehrendes`. */
  follows?: Record<string, string>
  virtualSources?: VirtualPort[]
  virtualDests?: VirtualPort[]
}

export interface CrosspointRequest {
  dest: string
  /** Leer = Kreuzpunkt trennen. */
  source?: string
  /** Eine Ebene (Breakaway) oder alle Ebenen des Profils. */
  level: string | 'all'
  /** Im Take-Modus nur vormerken. */
  preset?: boolean
  /** Wer schaltet. Vorgabe: der Plan. */
  by?: string
}

export type CrosspointRefusal = 'locked' | 'protected' | 'no-disconnect' | 'not-candidate' | 'follows'

export interface CrosspointResult {
  state: MatrixState
  refused?: CrosspointRefusal
}

export const levelIds = (profile: SwitchingProfile | null | undefined): string[] =>
  profile?.levels?.length ? profile.levels.map((l) => l.id) : [VIDEO_LEVEL]

const levelDef = (profile: SwitchingProfile | null | undefined, id: string): MatrixLevelDef | undefined =>
  profile?.levels?.find((l) => l.id === id)

/** Groesse einer Ebene: eigene Angabe, sonst die der Kreuzschiene. Fehlt beides: `undefined`. */
export const levelSize = (
  profile: SwitchingProfile | null | undefined,
  id: string,
): { inputs?: number; outputs?: number } => {
  const l = levelDef(profile, id)
  return { inputs: l?.inputs ?? profile?.blocks.inputs, outputs: l?.outputs ?? profile?.outputs }
}

/** Matrix- und Ebenennummer: Profil, sonst Planer-Eintrag. Fehlt beides: `undefined`. */
export const levelAddress = (
  profile: SwitchingProfile | null | undefined,
  state: Pick<SwitchingState, 'levelAddress'> | undefined,
  id: string,
): { matrix?: number; level?: number } => {
  const l = levelDef(profile, id)
  const s = state?.levelAddress?.[id]
  const out: { matrix?: number; level?: number } = {}
  const matrix = l?.matrix ?? s?.matrix
  const level = l?.level ?? s?.level
  if (matrix !== undefined) out.matrix = matrix
  if (level !== undefined) out.level = level
  return out
}

/** Welche Signalart eine Ebene fuehrt. `video` ist immer Video. */
export const levelFormat = (profile: SwitchingProfile | null | undefined, id: string): MatrixLevelFormat | undefined =>
  levelDef(profile, id)?.format ?? (id === VIDEO_LEVEL ? 'video' : undefined)

/** Kann das Geraet trennen? Nur ein ausdrueckliches `false` verbietet es. */
export const canDisconnect = (profile: SwitchingProfile | null | undefined): boolean =>
  profile?.features?.disconnect !== false

/** Haelt diese Sperre `by` auf dieser Ebene ab? */
export const lockBlocks = (lock: DestLock | undefined, level: string, by: string = PLAN_OWNER): LockKind | null => {
  if (!lock) return null
  if (lock.levels?.length && !lock.levels.includes(level)) return null
  if (lock.kind === 'lock') return 'lock'
  return lock.owner === by ? null : 'protect'
}

const refusalOf = (k: LockKind): CrosspointRefusal => (k === 'lock' ? 'locked' : 'protected')

const inList = (list: string[] | undefined, source: string, alias?: string): boolean =>
  !list || list.includes(source) || (alias !== undefined && list.includes(alias))

/**
 * Darf `source` auf `dest`? Kandidatenlisten nennen Port- oder virtuelle IDs.
 * Schaltet ein Bedienpult (`by` = Pult-ID), muss die Quelle auch in seiner
 * Liste fuer dieses Ziel stehen: beide Listen schraenken ein, keine erweitert.
 */
export const isCandidate = (
  state: Pick<MatrixState, 'candidates' | 'panels'>,
  dest: string,
  source: string,
  alias?: string,
  by?: string,
): boolean => {
  if (!inList(state.candidates?.[dest], source, alias)) return false
  const panel = by === undefined ? undefined : state.panels?.find((p) => p.id === by)
  return inList(panel?.candidates?.[dest], source, alias)
}

const withEntry = (table: Record<string, string> | undefined, dest: string, source: string | undefined) => {
  const t = { ...(table ?? {}) }
  if (source) t[dest] = source
  else delete t[dest]
  return t
}

export const setCrosspoint = (
  state: MatrixState,
  profile: SwitchingProfile | null | undefined,
  req: CrosspointRequest,
  /** Virtuelle Quelle, fuer die dieser Kreuzpunkt steht (Kandidatenpruefung). */
  alias?: string,
): CrosspointResult => {
  const by = req.by ?? PLAN_OWNER
  if (!req.source && !canDisconnect(profile)) return { state, refused: 'no-disconnect' }
  if (state.follows?.[req.dest] !== undefined) return { state, refused: 'follows' }
  if (req.source && !isCandidate(state, req.dest, req.source, alias, by)) return { state, refused: 'not-candidate' }
  if (isMonitorDest(req.dest)) {
    const k = lockBlocks(state.locks[req.dest], VIDEO_LEVEL, by)
    if (k) return { state, refused: refusalOf(k) }
    if (req.preset) {
      return { state: { ...state, pending: { ...state.pending, [VIDEO_LEVEL]: withEntry(state.pending[VIDEO_LEVEL], req.dest, req.source) } } }
    }
    return { state: { ...state, monitor: withEntry(state.monitor, req.dest, req.source) } }
  }
  const levels = req.level === 'all' ? levelIds(profile) : [req.level]
  for (const l of levels) {
    const k = lockBlocks(state.locks[req.dest], l, by)
    if (k) return { state, refused: refusalOf(k) }
  }
  const key = req.preset ? 'pending' : 'levels'
  const next = { ...state[key] }
  for (const l of levels) next[l] = withEntry(next[l], req.dest, req.source)
  return { state: { ...state, [key]: next } }
}

/** Einen Kreuzpunkt auf einer Ebene direkt schreiben (Take, Salvo); Monitor-Ziele gehen in ihre Tabelle. */
const write = (state: MatrixState, levels: Record<string, Record<string, string>>, level: string, dest: string, src: string) => {
  if (isMonitorDest(dest)) state.monitor = withEntry(state.monitor, dest, src)
  else levels[level] = withEntry(levels[level], dest, src)
}

/** Alle vorgemerkten Kreuzpunkte gemeinsam schalten. Was eine Sperre gegen `by` haelt, bleibt stehen. */
export const take = (state: MatrixState, by: string = PLAN_OWNER): { state: MatrixState; refused: string[] } => {
  const out: MatrixState = { ...state, pending: {} }
  const levels = { ...state.levels }
  const refused: string[] = []
  for (const [level, table] of Object.entries(state.pending)) {
    for (const [dest, src] of Object.entries(table)) {
      if (lockBlocks(state.locks[dest], level, by)) {
        refused.push(dest)
        continue
      }
      write(out, levels, level, dest, src)
    }
  }
  return { state: { ...out, levels }, refused }
}

/** Einen Salvo ausloesen: sofort oder (Take-Modus) vorgemerkt. Sperren wie bei `take`. */
export const applySalvo = (state: MatrixState, salvo: SwitchingSalvo, preset = false, by: string = PLAN_OWNER) => {
  const out: MatrixState = { ...state }
  const key = preset ? 'pending' : 'levels'
  const next = { ...state[key] }
  const refused: string[] = []
  for (const [level, table] of Object.entries(salvo.crosspoints)) {
    for (const [dest, src] of Object.entries(table)) {
      if (lockBlocks(state.locks[dest], level, by)) {
        refused.push(dest)
        continue
      }
      if (preset) next[level] = withEntry(next[level], dest, src)
      else write(out, next, level, dest, src)
    }
  }
  return { state: { ...out, [key]: next }, refused }
}

/** Den aktuellen Stand als Salvo festhalten. */
export const salvoFromState = (state: MatrixState, id: string, name: string): SwitchingSalvo => ({
  id,
  name,
  crosspoints: Object.fromEntries(Object.entries(state.levels).map(([l, t]) => [l, { ...t }])),
})

/** Liegen auf diesem Ziel je Ebene verschiedene Quellen? */
export const isBreakaway = (state: MatrixState, dest: string): boolean => {
  const srcs = new Set(Object.values(state.levels).map((t) => t[dest] ?? ''))
  return srcs.size > 1
}

// ─── Sperren ───────────────────────────────────────────────────────────

export type LockRefusal = 'owned-by-other'

/**
 * Ein Ziel sperren oder schuetzen. Eine bestehende Sperre eines anderen
 * Besitzers bleibt, ausser mit `force` (Freigabe erzwingen).
 */
export const setLock = (
  state: MatrixState,
  dest: string,
  lock: { kind: LockKind; levels?: string[] } | null,
  opts: { by?: string; force?: boolean } = {},
): { state: MatrixState; refused?: LockRefusal } => {
  const by = opts.by ?? PLAN_OWNER
  const cur = state.locks[dest]
  if (cur && cur.owner !== by && !opts.force) return { state, refused: 'owned-by-other' }
  const locks = { ...state.locks }
  if (lock) locks[dest] = { kind: lock.kind, owner: by, ...(lock.levels?.length ? { levels: [...lock.levels] } : {}) }
  else delete locks[dest]
  return { state: { ...state, locks } }
}

// ─── Virtuelle Quellen und Ziele ───────────────────────────────────────

/** Mitglied einer Quelle bzw. eines Ziels auf einer Ebene. Ein echter Anschluss gilt auf jeder Ebene. */
const memberOn = (list: VirtualPort[] | undefined, id: string, level: string): string | undefined => {
  const v = list?.find((x) => x.id === id)
  return v ? v.members[level] : id
}

/**
 * Eine Quelle auf ein Ziel schalten, wobei beide virtuell (Buendel ueber die
 * Ebenen) oder echte Anschluesse sein duerfen. Geschaltet wird jede Ebene,
 * auf der beide ein Mitglied haben. Eine Sperre auf einem Mitglied verweigert
 * das ganze Buendel — halb geschaltet ist schlimmer als gar nicht.
 */
export const routeBundle = (
  state: MatrixState,
  profile: SwitchingProfile | null | undefined,
  req: { source: string; dest: string; preset?: boolean; by?: string },
): CrosspointResult & { levels: string[] } => {
  const done: string[] = []
  let s = state
  const isVirtualSource = !!state.virtualSources?.some((v) => v.id === req.source)
  for (const level of levelIds(profile)) {
    const src = memberOn(state.virtualSources, req.source, level)
    const dest = memberOn(state.virtualDests, req.dest, level)
    if (!src || !dest) continue
    const r = setCrosspoint(s, profile, { dest, source: src, level, preset: req.preset, by: req.by }, isVirtualSource ? req.source : undefined)
    if (r.refused) return { state, refused: r.refused, levels: [] }
    s = r.state
    done.push(level)
  }
  return { state: s, levels: done }
}

/** Welche virtuelle Quelle liegt vollstaendig auf diesem virtuellen Ziel? */
export const bundleSourceOf = (state: MatrixState, destId: string): string | undefined => {
  const d = state.virtualDests?.find((x) => x.id === destId)
  if (!d) return undefined
  return state.virtualSources?.find((v) => {
    const shared = Object.keys(d.members).filter((l) => v.members[l] !== undefined)
    return shared.length > 0 && shared.every((l) => state.levels[l]?.[d.members[l]] === v.members[l])
  })?.id
}

// ─── Ziel folgt Ziel ─────────────────────────────────────────────────

export type FollowRefusal = 'cycle'

/** `dest` folgt ab jetzt `leader` (`null`: wieder eigenstaendig). Kreise werden abgelehnt. */
export const setFollow = (
  state: MatrixState,
  dest: string,
  leader: string | null,
): { state: MatrixState; refused?: FollowRefusal } => {
  if (leader !== null && followMakesCycle(state.follows, dest, leader)) return { state, refused: 'cycle' }
  const follows = { ...(state.follows ?? {}) }
  if (leader === null) delete follows[dest]
  else follows[dest] = leader
  return { state: withFollows({ ...state, follows: Object.keys(follows).length ? follows : undefined }) }
}

/** Folgeziele in `levels` und `monitor` eintragen. */
export const withFollows = (state: MatrixState): MatrixState => {
  if (!state.follows) return state
  const r = resolveFollows(state.levels, state.monitor, state.follows, state.locks)
  return { ...state, levels: r.levels, ...(r.monitor ? { monitor: r.monitor } : {}) }
}

// ─── Abbildung auf das Geraet ───────────────────────────────────────────

/** Matrix-Zustand einer Kreuzschiene, Port-IDs als Ziel und Quelle. */
export const routerMatrixOf = (device: EquipmentItem): MatrixState => {
  const s = device.switching ?? {}
  const video: Record<string, string> = {}
  for (const [out, inp] of deviceCrosspoints(device)) video[out] = inp
  return withFollows({
    levels: { ...(s.levels ?? {}), [VIDEO_LEVEL]: video },
    pending: s.pending ?? {},
    locks: s.locks ?? {},
    ...(s.monitor ? { monitor: s.monitor } : {}),
    ...(s.candidates ? { candidates: s.candidates } : {}),
    ...(s.panels ? { panels: s.panels } : {}),
    ...(s.follows ? { follows: s.follows } : {}),
    ...(s.virtualSources ? { virtualSources: s.virtualSources } : {}),
    ...(s.virtualDests ? { virtualDests: s.virtualDests } : {}),
  })
}

/**
 * Den Patch fuer einen neuen Matrix-Zustand. Video geht in die Index-Tabelle
 * `videohubRouting.planned` — die liest der Videohub-Export, die Salvo-Liste
 * und der Signalweg schon. Weil der ganze Video-Stand dort steht, faellt
 * `plannedCrosspoints` weg: es gewaenne sonst je Ausgang und braechte einen
 * geloesten Kreuzpunkt zurueck. Die anderen Ebenen gehen nach
 * `switching.levels`.
 */
export const routerPatch = (
  device: EquipmentItem,
  raw: MatrixState,
): Pick<EquipmentItem, 'switching' | 'plannedCrosspoints' | 'videohubRouting'> => {
  // Folgeziele mitschreiben, damit auch der Videohub-Export (Index-Tabelle) sie traegt.
  const state = withFollows(raw)
  const { [VIDEO_LEVEL]: video = {}, ...rest } = state.levels
  const outIdx = new Map(device.outputs.map((p, i) => [p.id, i]))
  const inIdx = new Map(device.inputs.map((p, i) => [p.id, i]))
  const planned: Record<number, number> = {}
  for (const [out, inp] of Object.entries(video)) {
    const o = outIdx.get(out)
    const i = inIdx.get(inp)
    if (o !== undefined && i !== undefined) planned[o] = i
  }
  const switching = { ...(device.switching ?? {}) }
  if (Object.keys(rest).length) switching.levels = rest
  else delete switching.levels
  if (Object.keys(state.pending).length) switching.pending = state.pending
  else delete switching.pending
  if (Object.keys(state.locks).length) switching.locks = state.locks
  else delete switching.locks
  if (state.monitor && Object.keys(state.monitor).length) switching.monitor = state.monitor
  else delete switching.monitor
  // Nur wer Folgeziele mitbringt (aus `routerMatrixOf` oder `setFollow`), aendert sie.
  if ('follows' in state) {
    if (state.follows && Object.keys(state.follows).length) switching.follows = state.follows
    else delete switching.follows
  }
  return {
    switching,
    plannedCrosspoints: undefined,
    videohubRouting: { planned, salvos: device.videohubRouting?.salvos ?? [] },
  }
}
