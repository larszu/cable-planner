// #984 — ein Hallenplan je Etage; #1381 — und einer je Rahmen.
//
// `project.grundriss` bleibt der allgemeine Plan (ohne Etage); er traegt den
// Massstab fuer die Kabellaengen. Etagenplaene liegen daneben unter dem
// Etagenschluessel, damit ein Umbenennen in Gross-/Kleinschreibung den Plan
// nicht verwaist. Alle liegen auf demselben Canvas; eine ausgeblendete Etage
// blendet ihren Plan mit aus.
//
// Ein Rahmenplan (Detailplan eines Raums) liegt unter der Rahmen-Id und ist
// RELATIV zur linken oberen Ecke des Rahmens gespeichert — Lage wie
// Kalibrierpunkte. So zieht jeder Weg, der einen Rahmen verschiebt (Ziehen,
// Eigenschaften, MCP, Kollaboration, IFC-Neuimport), den Plan mit, ohne dass
// einer davon davon wissen muss. Nach aussen (`grundrissVon`,
// `alleGrundrisse`) gibt es nur Canvas-Koordinaten wie bei jedem Plan.

import type { CablePlannerProject } from '../../types/project'
import type { Grundriss, PlanKalibrierung, PlanPunkt } from '../../types/grundriss'
import { etagenSchluessel } from '../etagen'

type MitPlaenen = Partial<Pick<CablePlannerProject, 'grundriss' | 'etagenGrundrisse' | 'rahmenGrundrisse' | 'locations'>>

/** Wofuer ein Plan gilt: `null` = allgemein, Text = Etage, `{ rahmen }` = ein Rahmen (#1381). */
export type PlanOrt = string | null | { rahmen: string }

export const istRahmenOrt = (o: PlanOrt): o is { rahmen: string } => typeof o === 'object' && o !== null

export const GRUNDRISS_KNOTEN = 'grundriss'
const PRAEFIX = 'grundriss:'
const RAHMEN_PRAEFIX = 'grundriss@'

/** Knoten-ID auf dem Canvas: `grundriss` fuer den allgemeinen Plan. */
export const grundrissKnotenId = (ort: PlanOrt): string =>
  ort == null ? GRUNDRISS_KNOTEN : istRahmenOrt(ort) ? RAHMEN_PRAEFIX + ort.rahmen : PRAEFIX + etagenSchluessel(ort)

/** Umkehrung von `grundrissKnotenId`; `undefined`, wenn kein Plan-Knoten. */
export const etageAusKnotenId = (id: string): PlanOrt | undefined =>
  id === GRUNDRISS_KNOTEN
    ? null
    : id.startsWith(PRAEFIX)
      ? id.slice(PRAEFIX.length)
      : id.startsWith(RAHMEN_PRAEFIX)
        ? { rahmen: id.slice(RAHMEN_PRAEFIX.length) }
        : undefined

const verschiebe = (g: Grundriss, dx: number, dy: number): Grundriss => {
  const p = (q: PlanPunkt): PlanPunkt => ({ x: q.x + dx, y: q.y + dy })
  const k: PlanKalibrierung | undefined = !g.kalibrierung
    ? undefined
    : g.kalibrierung.art === 'zweiPunkt'
      ? { ...g.kalibrierung, a: p(g.kalibrierung.a), b: p(g.kalibrierung.b) }
      : { ...g.kalibrierung, ecken: g.kalibrierung.ecken.map(p) as [PlanPunkt, PlanPunkt, PlanPunkt, PlanPunkt] }
  return { ...g, x: g.x + dx, y: g.y + dy, ...(k ? { kalibrierung: k } : {}) }
}

const rahmen = (p: MitPlaenen, id: string) => p.locations?.find((l) => l.id === id)

export const grundrissVon = (p: MitPlaenen, ort: PlanOrt): Grundriss | undefined => {
  if (ort == null) return p.grundriss
  if (!istRahmenOrt(ort)) return p.etagenGrundrisse?.[etagenSchluessel(ort)]
  const r = rahmen(p, ort.rahmen)
  const g = p.rahmenGrundrisse?.[ort.rahmen]
  return r && g ? verschiebe(g, r.x, r.y) : undefined
}

/** Projekt mit gesetztem oder (bei `null`) entferntem Plan. */
export function mitGrundriss<P extends MitPlaenen>(p: P, ort: PlanOrt, g: Grundriss | null): P {
  const neu = { ...p }
  if (ort == null) {
    if (g) neu.grundriss = g
    else delete neu.grundriss
    return neu
  }
  const feld = istRahmenOrt(ort) ? 'rahmenGrundrisse' : 'etagenGrundrisse'
  const schluessel = istRahmenOrt(ort) ? ort.rahmen : etagenSchluessel(ort)
  const plaene = { ...(p[feld] ?? {}) }
  if (g && istRahmenOrt(ort)) {
    const r = rahmen(p, ort.rahmen)
    if (!r) return p
    plaene[schluessel] = verschiebe(g, -r.x, -r.y)
  } else if (g) plaene[schluessel] = g
  else delete plaene[schluessel]
  if (Object.keys(plaene).length > 0) neu[feld] = plaene
  else delete neu[feld]
  return neu
}

export interface PlanEintrag {
  ort: PlanOrt
  /** Etagenschluessel, auf dem der Plan liegt; beim Rahmenplan die Etage des Rahmens. */
  etage: string | null
  /** Id des Rahmens bei einem Rahmenplan. */
  rahmen?: string
  g: Grundriss
}

/** Alle Plaene, allgemeiner zuerst, Rahmenplaene zuletzt (sie liegen oben).
 *  Ein Rahmenplan ohne Rahmen faellt weg. */
export const alleGrundrisse = (p: MitPlaenen): PlanEintrag[] => [
  ...(p.grundriss ? [{ ort: null, etage: null, g: p.grundriss }] : []),
  ...Object.entries(p.etagenGrundrisse ?? {}).map(([etage, g]) => ({ ort: etage, etage, g })),
  ...Object.keys(p.rahmenGrundrisse ?? {}).flatMap((id) => {
    const r = rahmen(p, id)
    const g = grundrissVon(p, { rahmen: id })
    return r && g ? [{ ort: { rahmen: id }, etage: r.floor?.trim() ? etagenSchluessel(r.floor) : null, rahmen: id, g }] : []
  }),
]

/** Ohne die Plaene geloeschter Rahmen — die Bilder sind sonst toter Ballast in der Datei. */
export function ohneVerwaisteRahmenplaene<P extends MitPlaenen>(p: P): P {
  const plaene = p.rahmenGrundrisse
  if (!plaene) return p
  const ids = new Set((p.locations ?? []).map((l) => l.id))
  const bleiben = Object.entries(plaene).filter(([id]) => ids.has(id))
  if (bleiben.length === Object.keys(plaene).length) return p
  const neu = { ...p }
  if (bleiben.length > 0) neu.rahmenGrundrisse = Object.fromEntries(bleiben)
  else delete neu.rahmenGrundrisse
  return neu
}

/** Der innerste Rahmen unter einem Canvas-Punkt — dorthin gehoert ein abgelegter Plan. */
export const rahmenAm = (p: MitPlaenen, punkt: PlanPunkt): string | undefined =>
  (p.locations ?? [])
    .filter((l) => !l.steigschacht && punkt.x >= l.x && punkt.x <= l.x + l.width && punkt.y >= l.y && punkt.y <= l.y + l.height)
    .sort((a, b) => a.width * a.height - b.width * b.height)[0]?.id
