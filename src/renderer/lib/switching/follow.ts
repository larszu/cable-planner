// ───────────────────────────────────────────────────────────────────────────
// Ziel folgt Ziel (#1347).
//
// Ein Ausgang uebernimmt automatisch die Quelle eines anderen, etwa ein
// Monitor neben dem Programm. Aufgeloest wird beim LESEN, nicht beim
// Schalten: `deviceCrosspoints` und `routerMatrixOf` rufen das hier auf.
// So sieht jeder Weg, der den fuehrenden Ausgang aendert (Matrix, Salvo,
// Take, Tie-Line, Videohub-Emulator, Routing-Dialog), den folgenden mit, und
// Signalweg und NMOS-Export lesen nie einen veralteten Stand.
//
// Eine Sperre auf dem folgenden Ziel friert es ein: Lock immer, Protect,
// wenn ein anderer als der Plan es haelt — das Folgen schaltet im Namen des
// Plans. Hat das fuehrende Ziel auf einer Ebene keine Quelle, bleibt das
// folgende, wie es ist (nicht jedes Geraet kann trennen).
//
// Liegt hier und nicht in `matrix.ts`, weil `deviceCrosspoints` es braucht
// und `matrix.ts` wiederum `deviceCrosspoints` importiert.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import { PLAN_OWNER, type DestLock } from './types'

const MON = 'mon:'
const VIDEO = 'video'

const frozen = (lock: DestLock | undefined, level: string): boolean =>
  !!lock && (!lock.levels?.length || lock.levels.includes(level)) && (lock.kind === 'lock' || lock.owner !== PLAN_OWNER)

/** Das Ziel am Anfang der Kette; `undefined` bei einem Kreis. */
export const followRoot = (follows: Readonly<Record<string, string>> | undefined, dest: string): string | undefined => {
  const seen = new Set<string>()
  let d = dest
  while (follows?.[d] !== undefined) {
    if (seen.has(d)) return undefined
    seen.add(d)
    d = follows[d]
  }
  return d
}

/** Wuerde `dest -> leader` einen Kreis schliessen? */
export const followMakesCycle = (follows: Readonly<Record<string, string>> | undefined, dest: string, leader: string): boolean =>
  dest === leader || followRoot({ ...(follows ?? {}), [dest]: leader }, dest) === undefined

/** Die Kreuzpunkte mit aufgeloesten Folgezielen. Monitor-Ziele (`mon:n`) fuehren nur Video und stehen in `monitor`. */
export const resolveFollows = (
  levels: Readonly<Record<string, Readonly<Record<string, string>>>>,
  monitor: Readonly<Record<string, string>> | undefined,
  follows: Readonly<Record<string, string>> | undefined,
  locks: Readonly<Record<string, DestLock>> | undefined,
): { levels: Record<string, Record<string, string>>; monitor: Record<string, string> | undefined } => {
  const outLevels = Object.fromEntries(Object.entries(levels).map(([l, t]) => [l, { ...t }]))
  let outMon = monitor ? { ...monitor } : undefined
  if (!follows || !Object.keys(follows).length) return { levels: outLevels, monitor: outMon }
  const read = (level: string, dest: string): string | undefined =>
    dest.startsWith(MON) ? (level === VIDEO ? monitor?.[dest] : undefined) : levels[level]?.[dest]
  for (const dest of Object.keys(follows)) {
    const root = followRoot(follows, dest)
    if (root === undefined) continue
    const isMon = dest.startsWith(MON)
    for (const level of isMon || root.startsWith(MON) ? [VIDEO] : Object.keys(levels)) {
      const src = read(level, root)
      if (src === undefined || frozen(locks?.[dest], level)) continue
      if (isMon) (outMon ??= {})[dest] = src
      else (outLevels[level] ??= {})[dest] = src
    }
  }
  return { levels: outLevels, monitor: outMon }
}
