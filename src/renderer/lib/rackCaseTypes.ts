// ───────────────────────────────────────────────────────────────────────────
// #1351 — Case types for rack sets: shock rack, flypack workstation, compact
// production workstation.
//
// A case is not a new object. It is a rack set with a housing: every rack of
// the set is one case of the chosen type, side by side. The housing sets the
// height (RU) and the rail-to-rail depth of each rack, adds what the case
// carries around the 19″ section (lids, monitor lid, work surface, drawers,
// casters) and is drawn as a shell in 3D.
//
// DIMENSIONS ARE FROM PUBLISHED PRODUCT PAGES, not invented. Each type names
// the one product it is built like and quotes the figures that page states,
// converted from inches (1″ = 25.4 mm). What the page does not state stays
// undefined — the builder then keeps the user's value instead of guessing.
// The products are references for the FORM; no drawings, images or other
// assets of the makers are used.
// ───────────────────────────────────────────────────────────────────────────

const IN = 25.4

export type RackCaseTypeId = 'shockRack' | 'flypackWorkstation' | 'compactWorkstation' | 'armorWorkstation'

export interface RackCaseType {
  id: RackCaseTypeId
  /** Rack units of the 19″ section (per rack bay). */
  rackUnits: number
  /** Rack bays that share one case; default 1. The outer size is of the whole case. */
  baysPerCase?: number
  /** Rail-to-rail (mounting) depth in mm; undefined when the source is silent. */
  railDepthMm?: number
  /** Maximum outer dimensions in mm, including corners and casters. */
  outer: { widthMm: number; depthMm: number; heightMm?: number }
  lids?: { frontMm: number; rearMm: number }
  /** Monitor mounted in the lid: usable space for the screen in mm. */
  monitorLid?: { widthMm: number; heightMm: number; depthMm: number }
  /** Fixed work surface above the rack section. */
  workSurface?: boolean
  /** Caster wheel diameter in mm. */
  casterMm?: number
  source: { maker: string; product: string; sku: string; url: string }
}

export const RACK_CASE_TYPES: readonly RackCaseType[] = [
  {
    id: 'shockRack',
    // "12 Space 24" x 30" Truck Pack Shock Mount Rack"
    rackUnits: 12,
    // "21.5" Deep Rack Shell w/20.5" Rail To Rail Depth"
    railDepthMm: 20.5 * IN,
    // "Max OD Dimensions: 24" wide x 30" deep x 33.875" Tall"
    outer: { widthMm: 24 * IN, depthMm: 30 * IN, heightMm: 33.875 * IN },
    // "3.5" deep front and rear lids"
    lids: { frontMm: 3.5 * IN, rearMm: 3.5 * IN },
    // "4" Colson Casters (2 Locking)"
    casterMm: 4 * IN,
    source: {
      maker: 'LM Cases',
      product: '12 Space 24" x 30" Truck Pack Shock Mount Rack',
      sku: '17-0914',
      url: 'https://www.lmcasesonline.com/12-space-24-x-30-truck-pack-shock-mount-rack/',
    },
  },
  {
    id: 'flypackWorkstation',
    // "4U Rack Section w/Rear Trap Door" (+ "2U Patch Section ... In Work Surface")
    rackUnits: 4,
    // "The rack features 20" rail – rail depth"
    railDepthMm: 20 * IN,
    // "Max OD: 24" Wide x 30" Deep x 49" Tall"
    outer: { widthMm: 24 * IN, depthMm: 30 * IN, heightMm: 49 * IN },
    // Also stated: "2U Patch Section w/Brush Panel In Work Surface", "Slide
    // Out Keyboard Drawer", "3 HD Drawers" (shown in RackCaseSection).
    // The source states a 27" monitor on an articulating mount in a lid
    // "supported by gas springs", but no usable lid dimensions.
    workSurface: true,
    casterMm: 4 * IN,
    source: {
      maker: 'LM Cases',
      product: 'Broadcast ENG Flypack Workstation',
      sku: '24-0244',
      url: 'https://www.lmcasesonline.com/broadcast-eng-flypack-workstation/',
    },
  },
  {
    id: 'compactWorkstation',
    // "9RU Rack Section"
    rackUnits: 9,
    // "17.25” Rail To Rail" (listed under the rack section, read as depth;
    // the page was read in the browser on 01.12.2026).
    railDepthMm: 17.25 * IN,
    // "Max OD Dims Including Corners & Casters: 22.625" wide x 21.5" deep x
    // 42.25" — the page drops the unit after 42.25; read as inches like the
    // other two figures.
    outer: { widthMm: 22.625 * IN, depthMm: 21.5 * IN, heightMm: 42.25 * IN },
    // "Usable Lid Dimensions For Monitor: 21.25" wide x 18.25" tall x 3.5" deep"
    monitorLid: { widthMm: 21.25 * IN, heightMm: 18.25 * IN, depthMm: 3.5 * IN },
    // Also stated: "3RU 15" Deep Locking Rack Drawer Included", "Dual Slide
    // Out Shelves" (shown in RackCaseSection).
    casterMm: 4 * IN,
    source: {
      maker: 'LM Cases',
      product: 'Compact Fly Pack Production Work Station',
      sku: '18-0972',
      url: 'https://www.lmcasesonline.com/compact-fly-pack-production-work-station/',
    },
  },
  {
    id: 'armorWorkstation',
    // Technical specification PDF: "4X 10RU RACK STRIPS LOCATED AT FRONT AND
    // BACK ON THE TWO RACK BAYS" = two bays of 10 RU in one case.
    rackUnits: 10,
    baysPerCase: 2,
    // "FRONT AND REAR RACK STRIPS DISTANCE 619.6"
    railDepthMm: 619.6,
    // Drawing: 1200 wide, 1060.2 high (with casters), 800 deep (side view);
    // package dimensions 120 x 106 x 80 cm agree.
    outer: { widthMm: 1200, depthMm: 800, heightMm: 1060.2 },
    // "4inch castor wheels"
    casterMm: 4 * IN,
    // Also stated: dual VESA mounts for two 24" monitors in the top lid (no
    // usable lid dimensions), slide-out keyboard tray, front lid as table
    // (work table height 760 mm), punched patch panel for D-series connectors.
    source: {
      maker: 'Armor Cases',
      product: 'Workstation Case FP2-S, VESA mount for 2 monitors, 2 standard rack bays',
      sku: 'WS-FP2-S',
      url: 'https://www.armorcases.com.au/product/workstation-ws-fp2-s/',
    },
  },
]

export const rackCaseType = (id: string | undefined): RackCaseType | undefined =>
  id ? RACK_CASE_TYPES.find((c) => c.id === id) : undefined

/** Largest 16:9 screen diagonal (inches) whose panel fits the usable lid
 *  space. Panel only — a bezel needs its own margin, so this is an upper
 *  bound to compare a monitor's datasheet width/height against. */
export const maxDiagonal169Inch = (lid: { widthMm: number; heightMm: number }): number => {
  const k = Math.hypot(16, 9)
  const byWidth = (lid.widthMm / IN) * (k / 16)
  const byHeight = (lid.heightMm / IN) * (k / 9)
  return Math.floor(Math.min(byWidth, byHeight) * 10) / 10
}

export interface AccessoryCounts { drawers: number; keyboardDrawers: number; workSurfaces: number; shelves: number }

/** #1351 — Accessories counted from the populated rack (not from fixed case data). */
export const accessoryCounts = (
  placements: readonly { rackAccessory?: 'drawer' | 'keyboardDrawer' | 'workSurface'; isRackShelf?: boolean }[],
): AccessoryCounts => ({
  drawers: placements.filter((p) => p.rackAccessory === 'drawer').length,
  keyboardDrawers: placements.filter((p) => p.rackAccessory === 'keyboardDrawer').length,
  workSurfaces: placements.filter((p) => p.rackAccessory === 'workSurface').length,
  shelves: placements.filter((p) => p.isRackShelf).length,
})

/** Cases needed for `bayCount` rack bays. */
export const caseCount = (c: RackCaseType, bayCount: number): number =>
  Math.max(1, Math.ceil(Math.max(1, bayCount) / (c.baysPerCase ?? 1)))

/** Outer dimensions of a whole set of `bayCount` rack bays standing side by side. */
export const caseSetOuterMm = (c: RackCaseType, bayCount: number) => ({
  widthMm: c.outer.widthMm * caseCount(c, bayCount),
  depthMm: c.outer.depthMm,
  heightMm: c.outer.heightMm,
})
