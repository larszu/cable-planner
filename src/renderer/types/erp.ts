// ───────────────────────────────────────────────────────────────────────────
// Was der Renderer von der uebrigen Mietsoftware zu sehen bekommt.
//
// Spiegel der Formen aus `main/services/erp/erpAdapter.ts`. Getrennt, weil
// `tsconfig.main.json` `src/renderer` nicht sieht und das so bleiben soll --
// `tests/erpApi.test.ts` haelt beide Seiten zusammen.
//
// Eine Zeile kommt als `ErpLine` aus `lager/lib/erpReconcile` herueber: der
// Abgleich kennt nur diese eine Form, egal welches System sie geliefert hat.
// ───────────────────────────────────────────────────────────────────────────

/** Ein Anbieter mit API-Anschluss. */
export type ErpVendorId = 'hirehop' | 'currentrms' | 'easyjob' | 'flex'

export const ERP_VENDOR_IDS: readonly ErpVendorId[] = ['easyjob', 'hirehop', 'currentrms', 'flex']

export interface ErpVendorInfo {
  vendor: ErpVendorId
  name: string
  /** Ohne Suchbegriff liefert dieser Anbieter keine Liste. */
  sucheNoetig: boolean
  /** Beschriftungen stehen in `lib/erpTexte.ts`. */
  felder: { key: string; geheim: boolean }[]
}

export interface ErpTestResult {
  ok: boolean
  meldung: string
  fehlendePfade?: string[]
}

export interface ErpProject {
  id: string
  name: string
  nummer?: string
  start?: string
  status?: string
}

export interface ErpProjectList {
  projekte: ErpProject[]
  /** Es gibt mehr, als geholt wurde. */
  abgeschnitten: boolean
  zeitraum?: { von: string; bis: string }
}

/** Die offenen Felder je Anbieter, wie sie in den Einstellungen liegen.
 *  Geheimnisse stehen hier NICHT drin -- die kennt nur der Main-Prozess. */
export type ErpVendorSettings = Partial<Record<ErpVendorId, Record<string, string>>>
