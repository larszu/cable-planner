// ───────────────────────────────────────────────────────────────────────────
// Grundriss je Raum und Lageplan mit Verteilern (#1374, #1364, facility#25).
//
// REIN: aus dem Gebaeude werden die Marken eines Raums mit ihrer Lage in
// Metern und, falls der Raum einen Massstab hat, als Anteil der Bildbreite
// (`massstab.ts`). Die Sicht zeichnet nur noch. Der Lageplan ist derselbe
// Grundriss: ein Raum, dessen Bild das Gelaende zeigt, mit den Verteilern
// darauf — eine Rechnung, keine zweite.
//
// Ohne Massstab keine Anteile (`null`), nie ein erfundener Wert.
// ───────────────────────────────────────────────────────────────────────────
import { anteilAusMeter, meterAusAnteil } from './massstab'
import type { Gebaeude, Lage, VerteilerStatus } from './modell'

export type MarkenArt = 'punkt' | 'verteilung' | 'schaltstelle'

export interface Marke {
  art: MarkenArt
  id: string
  /** Text am Zeichen: Bezeichnung des Punkts, der Verteilung oder der Stelle. */
  bezeichnung: string
  /** Lage in Metern; `undefined`: noch nicht eingezeichnet. */
  lage: Lage | undefined
  /** Anteil der Bildbreite (beide Achsen); `null` ohne Lage oder ohne Massstab. */
  anteilX: number | null
  anteilY: number | null
  /** Nur Verteiler: Stand im Aufbau, fuer die Farbe und das Wort daneben. */
  status?: VerteilerStatus
  nennstromA?: number
}

export interface GrundrissAnsicht {
  raumId: string
  quelle: string | undefined
  meterProBild: number | undefined
  /** Der Raum hat ein Bild, aber keinen Massstab: nichts laesst sich setzen. */
  massstabFehlt: boolean
  /** Eingezeichnete Marken. */
  marken: Marke[]
  /** Objekte des Raums ohne Lage: die Sicht bietet sie zum Platzieren an. */
  offen: Marke[]
}

export function grundrissAnsicht(g: Gebaeude, raumId: string, arten: readonly MarkenArt[] = ['punkt', 'verteilung', 'schaltstelle']): GrundrissAnsicht | null {
  const raum = g.raeume.find((r) => r.id === raumId)
  if (!raum) return null
  const mpb = raum.grundriss?.meterProBild
  const marke = (m: Omit<Marke, 'anteilX' | 'anteilY'>): Marke => ({
    ...m,
    anteilX: m.lage ? anteilAusMeter(m.lage.xM, mpb) : null,
    anteilY: m.lage ? anteilAusMeter(m.lage.yM, mpb) : null,
  })
  const alle: Marke[] = []
  if (arten.includes('punkt'))
    for (const p of g.punkte) if (p.raumId === raumId) alle.push(marke({ art: 'punkt', id: p.id, bezeichnung: p.bezeichnung, lage: p.lage }))
  if (arten.includes('verteilung'))
    for (const v of g.verteilungen)
      if (v.raumId === raumId)
        alle.push(marke({ art: 'verteilung', id: v.id, bezeichnung: v.bezeichnung, lage: v.lage, status: v.status, nennstromA: v.nennstromA }))
  if (arten.includes('schaltstelle'))
    for (const s of g.schaltstellen) if (s.raumId === raumId) alle.push(marke({ art: 'schaltstelle', id: s.id, bezeichnung: s.bezeichnung, lage: s.lage }))
  return {
    raumId,
    quelle: raum.grundriss?.quelle,
    meterProBild: mpb,
    massstabFehlt: !!raum.grundriss && !(mpb && mpb > 0),
    marken: alle.filter((m) => m.lage),
    offen: alle.filter((m) => !m.lage),
  }
}

/**
 * Ein Objekt auf eine Stelle im Bild setzen: aus dem Anteil der Bildbreite
 * werden Meter. Ohne Massstab (oder ohne Raum) bleibt das Gebaeude, wie es ist.
 */
export function markeSetzen(g: Gebaeude, raumId: string, art: MarkenArt, id: string, anteilX: number, anteilY: number): Gebaeude {
  const mpb = g.raeume.find((r) => r.id === raumId)?.grundriss?.meterProBild
  const xM = meterAusAnteil(anteilX, mpb)
  const yM = meterAusAnteil(anteilY, mpb)
  if (xM === null || yM === null) return g
  const lage: Lage = { xM, yM }
  switch (art) {
    case 'punkt':
      return { ...g, punkte: g.punkte.map((p) => (p.id === id && p.raumId === raumId ? { ...p, lage } : p)) }
    case 'verteilung':
      return { ...g, verteilungen: g.verteilungen.map((v) => (v.id === id && v.raumId === raumId ? { ...v, lage } : v)) }
    case 'schaltstelle':
      return { ...g, schaltstellen: g.schaltstellen.map((s) => (s.id === id && s.raumId === raumId ? { ...s, lage } : s)) }
  }
}

/** Die Lage eines Objekts wieder entfernen (es gilt dann als nicht eingezeichnet). */
export function markeEntfernen(g: Gebaeude, art: MarkenArt, id: string): Gebaeude {
  const ohne = <T extends { id: string; lage?: Lage }>(l: T[]): T[] =>
    l.map((x) => {
      if (x.id !== id || !x.lage) return x
      const { lage: _weg, ...rest } = x
      return rest as T
    })
  switch (art) {
    case 'punkt':
      return { ...g, punkte: ohne(g.punkte) }
    case 'verteilung':
      return { ...g, verteilungen: ohne(g.verteilungen) }
    case 'schaltstelle':
      return { ...g, schaltstellen: ohne(g.schaltstellen) }
  }
}

/** Zaehlung der Verteiler eines Lageplans nach Stand; ohne Angabe unter `offen`. */
export function lageplanStand(g: Gebaeude, raumId: string): Record<VerteilerStatus | 'offen', number> {
  const z: Record<VerteilerStatus | 'offen', number> = { geplant: 0, aufgebaut: 0, keinAufbau: 0, eigenmessung: 0, offen: 0 }
  for (const v of g.verteilungen) if (v.raumId === raumId) z[v.status ?? 'offen'] += 1
  return z
}
