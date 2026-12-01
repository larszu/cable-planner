// ───────────────────────────────────────────────────────────────────────────
// #1351 — Rack set: several racks side by side, planned and placed as one unit.
//
// A set is NOT a second rack model. It is the existing rack draft with a list
// of bays; every placement names its bay by index (missing = 0). A single rack
// has no `bays` at all, so every preset saved before sets existed still reads
// as exactly what it was, and every reader that does not know about sets sees
// one rack whose `totalUnits`/`depthMm` (kept at the largest bay) fit all
// devices.
//
// Framework-free on purpose: the dialog, the 3D view, the preset conversion and
// the spawn path all ask the same questions ("which racks are there", "where
// does bay 2 start in mm"), and the answers have to agree.
// ───────────────────────────────────────────────────────────────────────────
import { rackCaseType } from './rackCaseTypes'
import type {
  InternalCableDraft,
  RackBayDraft,
  RackPlacementDraft,
} from '../components/Rack/rackBuilderTypes'

export const DEFAULT_RACK_DEPTH_MM = 800
/** 19″ outer width; matches RACK_OUTER_WIDTH_MM of the builder and 3D view. */
export const RACK_SET_OUTER_WIDTH_MM = 482.6
/** Side panels of two cabinets bolted together. Wider than zero so the 3D view
 *  shows the seam; not a datasheet value, only a drawing gap. */
export const RACK_SET_GAP_MM = 40
/** Canvas column per bay when a set is placed as single devices. */
export const RACK_SET_CANVAS_COLUMN_PX = 300

export interface RackSetShape {
  rackName: string
  totalUnits: number
  depthMm?: number
  bays?: RackBayDraft[]
  enclosure?: string
  placements: RackPlacementDraft[]
  internalCables: InternalCableDraft[]
}

export const placementBay = (p: { bay?: number }): number =>
  typeof p.bay === 'number' && p.bay > 0 ? Math.floor(p.bay) : 0

/** Placement with its bay set; bay 0 is stored as "missing" so single racks
 *  and the first rack of a set serialise identically. */
export const withBay = <P extends { bay?: number }>(p: P, bay: number): P => {
  if (bay > 0) return p.bay === bay ? p : { ...p, bay }
  if (p.bay == null) return p
  const copy = { ...p }
  delete copy.bay
  return copy
}

export const isRackSet = (draft: Pick<RackSetShape, 'bays'>): boolean =>
  (draft.bays?.length ?? 0) >= 2

/** The racks of a draft. A single rack answers with one bay built from the
 *  draft itself, so callers never need a second code path. */
export const rackBays = (draft: Pick<RackSetShape, 'rackName' | 'totalUnits' | 'depthMm' | 'bays'>): RackBayDraft[] =>
  isRackSet(draft)
    ? draft.bays!
    : [{ name: draft.rackName, totalUnits: draft.totalUnits, ...(draft.depthMm ? { depthMm: draft.depthMm } : {}) }]

export const defaultBayName = (index: number): string => `Rack ${index + 1}`

/** Keeps the legacy summary fields at the largest bay (see header). */
const withSummary = <T extends RackSetShape>(draft: T, bays: RackBayDraft[]): T => {
  if (bays.length < 2) {
    const only = bays[0]
    const rest = { ...draft }
    delete rest.bays
    return {
      ...rest,
      totalUnits: only?.totalUnits ?? draft.totalUnits,
      depthMm: only?.depthMm ?? draft.depthMm,
      placements: draft.placements.map((p) => withBay(p, 0)),
    }
  }
  const depths = bays.map((b) => b.depthMm ?? DEFAULT_RACK_DEPTH_MM)
  const anyDepth = bays.some((b) => b.depthMm != null)
  return {
    ...draft,
    bays,
    totalUnits: Math.max(...bays.map((b) => b.totalUnits)),
    depthMm: anyDepth ? Math.max(...depths) : undefined,
  }
}

/** Adds a rack to the right. It copies height and depth of `likeBay` — racks in
 *  one set are nearly always the same model. */
export const addBay = <T extends RackSetShape>(draft: T, likeBay = 0): T => {
  const bays = rackBays(draft).slice()
  const like = bays[Math.min(Math.max(0, likeBay), bays.length - 1)]
  if (!isRackSet(draft)) bays[0] = { ...bays[0], name: defaultBayName(0) }
  bays.push({ name: defaultBayName(bays.length), totalUnits: like.totalUnits, ...(like.depthMm ? { depthMm: like.depthMm } : {}) })
  return withSummary(draft, bays)
}

/** Removes a rack with its devices and every internal cable touching them;
 *  racks to the right move one place left. */
export const removeBay = <T extends RackSetShape>(draft: T, index: number): T => {
  const bays = rackBays(draft)
  if (bays.length < 2 || index < 0 || index >= bays.length) return draft
  const removedIds = new Set(draft.placements.filter((p) => placementBay(p) === index).map((p) => p.id))
  const placements = draft.placements
    .filter((p) => !removedIds.has(p.id))
    .map((p) => (placementBay(p) > index ? withBay(p, placementBay(p) - 1) : p))
  const internalCables = draft.internalCables.filter(
    (c) => !removedIds.has(c.fromPlacementId) && !removedIds.has(c.toPlacementId),
  )
  return withSummary({ ...draft, placements, internalCables }, bays.filter((_, i) => i !== index))
}

export const updateBay = <T extends RackSetShape>(draft: T, index: number, patch: Partial<RackBayDraft>): T => {
  if (!isRackSet(draft)) {
    return {
      ...draft,
      ...(patch.totalUnits != null ? { totalUnits: patch.totalUnits } : {}),
      ...('depthMm' in patch ? { depthMm: patch.depthMm } : {}),
    }
  }
  const bays = rackBays(draft).map((b, i) => (i === index ? { ...b, ...patch } : b))
  return withSummary(draft, bays)
}

/** Moves a device into another rack. Keeps its height position. */
export const moveToBay = <T extends RackSetShape>(draft: T, placementId: string, bay: number): T => ({
  ...draft,
  placements: draft.placements.map((p) => (p.id === placementId ? withBay(p, bay) : p)),
})

/** Repairs what a hand-edited file or an old autosave may bring: bays out of
 *  range, a "set" of one, missing names. */
export const normalizeRackSet = <T extends RackSetShape>(draft: T, clampUnits: (u: number) => number): T => {
  if (!draft.bays || draft.bays.length < 2) {
    return withSummary(draft, [{ name: draft.rackName, totalUnits: draft.totalUnits, depthMm: draft.depthMm }])
  }
  const bays = draft.bays.map((b, i) => ({
    name: (b.name ?? '').trim() || defaultBayName(i),
    totalUnits: clampUnits(b.totalUnits),
    ...(b.depthMm ? { depthMm: b.depthMm } : {}),
  }))
  const last = bays.length - 1
  const placements = draft.placements.map((p) => withBay(p, Math.min(placementBay(p), last)))
  return withSummary({ ...draft, placements }, bays)
}

/** Left edge of each bay in mm, left to right as seen from the front. */
export const bayOffsetsMm = (bayCount: number): number[] =>
  Array.from({ length: Math.max(1, bayCount) }, (_, i) => i * (RACK_SET_OUTER_WIDTH_MM + RACK_SET_GAP_MM))

export const rackSetWidthMm = (bayCount: number): number =>
  Math.max(1, bayCount) * RACK_SET_OUTER_WIDTH_MM + (Math.max(1, bayCount) - 1) * RACK_SET_GAP_MM

/** Short description for library and export badges: "42 U" or "3 × 42 U". */
export const rackSetSummary = (rack: { totalUnits: number; bays?: Array<{ totalUnits: number }> }): string => {
  const bays = rack.bays && rack.bays.length >= 2 ? rack.bays : null
  if (!bays) return `${rack.totalUnits} U`
  const heights = bays.map((b) => b.totalUnits)
  return heights.every((h) => h === heights[0]) ? `${bays.length} × ${heights[0]} U` : heights.map((h) => `${h} U`).join(' + ')
}

/** #1351 — Puts every rack of the set into a case of the given type: height
 *  and rail-to-rail depth follow the case. A depth the source does not state
 *  keeps the rack's own value. `undefined` takes the racks out of their cases
 *  and leaves the sizes as they are. */
export const applyCaseType = <T extends RackSetShape>(draft: T, caseTypeId: string | undefined): T => {
  const c = rackCaseType(caseTypeId)
  if (!c) {
    const rest = { ...draft }
    delete rest.enclosure
    return rest
  }
  let next: T = { ...draft, enclosure: c.id }
  // A case with several bays takes whole cases: fill up to a multiple.
  const per = c.baysPerCase ?? 1
  while (rackBays(next).length % per !== 0 || rackBays(next).length < per) next = addBay(next)
  rackBays(next).forEach((_, i) => {
    next = updateBay(next, i, { totalUnits: c.rackUnits, ...(c.railDepthMm ? { depthMm: Math.round(c.railDepthMm) } : {}) })
  })
  return next
}
