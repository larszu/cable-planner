// ───────────────────────────────────────────────────────────────────────────
// Tie-Lines zwischen Kreuzschienen (#1240).
//
// Eine Tie-Line ist ein Kabel vom Ausgang einer Kreuzschiene zum Eingang
// einer anderen. Wer eine Quelle an Kreuzschiene A auf ein Ziel an
// Kreuzschiene C bringen will, braucht einen Weg ueber freie Tie-Lines:
// an jeder Stufe einen Kreuzpunkt, und jede benutzte Tie-Line ist fuer die
// Dauer der Verbindung reserviert, damit niemand sie umschaltet.
//
// Frei ist eine Tie-Line, wenn sie nicht reserviert ist — oder schon
// dieselbe Quelle fuehrt und derselbe Besitzer sie haelt (eine Quelle auf
// zwei Ziele teilt sich die Leitung). Gesperrte Ausgaenge zaehlen nicht.
// Gesucht wird der kuerzeste Weg (wenigste Stufen), gleich lange Wege in
// der Reihenfolge der Ausgaenge.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { Cable } from '../../types/cable'
import type { EquipmentItem } from '../../types/equipment'
import { lockBlocks, routerMatrixOf, routerPatch, setCrosspoint, VIDEO_LEVEL } from './matrix'
import { switchingProfileFor } from './state'
import { PLAN_OWNER, type TieLineReservation } from './types'

export interface PortRef {
  eq: string
  port: string
}

/** Eine Stufe des Weges: an Kreuzschiene `eq` Eingang `source` auf Ausgang `dest`. */
export interface TieHop {
  eq: string
  source: string
  dest: string
}

export interface TiePath {
  hops: TieHop[]
  /** Benutzte Tie-Lines (Ausgaenge), in Reihenfolge. */
  ties: PortRef[]
}

export interface TieSearchOptions {
  by?: string
  level?: string
  /** Welche Geraete Kreuzschienen sind. Vorgabe: Profil mit Rolle `router`. */
  isRouter?: (d: EquipmentItem) => boolean
}

const defaultIsRouter = (d: EquipmentItem) => switchingProfileFor(d)?.role === 'router'
const key = (p: PortRef) => `${p.eq}:${p.port}`

/** Alle Tie-Lines im Plan: Ausgang einer Kreuzschiene -> Eingang einer anderen. */
export const tieLinesOf = (
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  isRouter: (d: EquipmentItem) => boolean = defaultIsRouter,
): { from: PortRef; to: PortRef }[] => {
  const routers = new Set(equipment.filter(isRouter).map((e) => e.id))
  return cables
    .filter((c) => routers.has(c.fromEquipmentId) && routers.has(c.toEquipmentId) && c.fromEquipmentId !== c.toEquipmentId)
    .map((c) => ({ from: { eq: c.fromEquipmentId, port: c.fromPortId }, to: { eq: c.toEquipmentId, port: c.toPortId } }))
}

/** Reservierung einer Tie-Line, falls es eine gibt. */
export const tieReservation = (equipment: readonly EquipmentItem[], tie: PortRef): TieLineReservation | undefined =>
  equipment.find((e) => e.id === tie.eq)?.switching?.tieLines?.[tie.port]

/**
 * Den kuerzesten Weg von einem Eingang an einer Kreuzschiene zu einem
 * Ausgang an einer (anderen) Kreuzschiene suchen. `null`: kein freier Weg.
 */
export const findTiePath = (
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  from: PortRef,
  to: PortRef,
  opts: TieSearchOptions = {},
): TiePath | null => {
  const by = opts.by ?? PLAN_OWNER
  const level = opts.level ?? VIDEO_LEVEL
  const isRouter = opts.isRouter ?? defaultIsRouter
  const byId = new Map(equipment.map((e) => [e.id, e]))
  const ties = tieLinesOf(equipment, cables, isRouter)
  const outOf = new Map<string, { from: PortRef; to: PortRef }[]>()
  for (const t of ties) outOf.set(t.from.eq, [...(outOf.get(t.from.eq) ?? []), t])
  const usable = (dev: EquipmentItem, out: string, source: string) => {
    const m = routerMatrixOf(dev)
    if (lockBlocks(m.locks[out], level, by)) return false
    const r = dev.switching?.tieLines?.[out]
    if (!r) return true
    // Geteilte Leitung: dieselbe Quelle, derselbe Besitzer.
    return r.owner === by && m.levels[level]?.[out] === source
  }
  type Node = { at: PortRef; path: TiePath }
  const queue: Node[] = [{ at: from, path: { hops: [], ties: [] } }]
  const seen = new Set<string>([from.eq])
  while (queue.length) {
    const { at, path } = queue.shift()!
    const dev = byId.get(at.eq)
    if (!dev) continue
    if (at.eq === to.eq) {
      if (lockBlocks(routerMatrixOf(dev).locks[to.port], level, by)) continue
      return { hops: [...path.hops, { eq: at.eq, source: at.port, dest: to.port }], ties: path.ties }
    }
    for (const t of outOf.get(at.eq) ?? []) {
      if (seen.has(t.to.eq) || !usable(dev, t.from.port, at.port)) continue
      seen.add(t.to.eq)
      queue.push({
        at: t.to,
        path: { hops: [...path.hops, { eq: at.eq, source: at.port, dest: t.from.port }], ties: [...path.ties, t.from] },
      })
    }
  }
  return null
}

/**
 * Einen Weg schalten und seine Tie-Lines reservieren. Liefert die Patches je
 * Kreuzschiene; verweigert eine Stufe, wird gar nichts geschaltet.
 */
export const applyTiePath = (
  equipment: readonly EquipmentItem[],
  path: TiePath,
  target: PortRef,
  opts: { by?: string; level?: string } = {},
): { patches: Record<string, Partial<EquipmentItem>>; refused?: string } => {
  const by = opts.by ?? PLAN_OWNER
  const level = opts.level ?? VIDEO_LEVEL
  const cur = new Map(equipment.map((e) => [e.id, e]))
  const tieSet = new Set(path.ties.map(key))
  for (const h of path.hops) {
    const dev = cur.get(h.eq)
    if (!dev) return { patches: {}, refused: h.eq }
    const r = setCrosspoint(routerMatrixOf(dev), switchingProfileFor(dev), { dest: h.dest, source: h.source, level, by })
    if (r.refused) return { patches: {}, refused: `${h.eq}:${h.dest}` }
    let next: EquipmentItem = { ...dev, ...routerPatch(dev, r.state) }
    if (tieSet.has(key({ eq: h.eq, port: h.dest }))) {
      const sw = next.switching ?? {}
      next = { ...next, switching: { ...sw, tieLines: { ...(sw.tieLines ?? {}), [h.dest]: { owner: by, for: key(target) } } } }
    }
    cur.set(h.eq, next)
  }
  const patches: Record<string, Partial<EquipmentItem>> = {}
  for (const id of new Set(path.hops.map((h) => h.eq))) {
    const d = cur.get(id)!
    patches[id] = { switching: d.switching, plannedCrosspoints: d.plannedCrosspoints, videohubRouting: d.videohubRouting }
  }
  return { patches }
}

/** Alle Reservierungen fuer ein Endziel freigeben (nur die eigenen, ausser mit `force`). */
export const releaseTiePath = (
  equipment: readonly EquipmentItem[],
  target: PortRef,
  opts: { by?: string; force?: boolean } = {},
): Record<string, Partial<EquipmentItem>> => {
  const by = opts.by ?? PLAN_OWNER
  const patches: Record<string, Partial<EquipmentItem>> = {}
  for (const d of equipment) {
    const tl = d.switching?.tieLines
    if (!tl) continue
    const keep = Object.fromEntries(
      Object.entries(tl).filter(([, r]) => r.for !== key(target) || (r.owner !== by && !opts.force)),
    )
    if (Object.keys(keep).length === Object.keys(tl).length) continue
    const sw = { ...(d.switching ?? {}) }
    if (Object.keys(keep).length) sw.tieLines = keep
    else delete sw.tieLines
    patches[d.id] = { switching: sw }
  }
  return patches
}
