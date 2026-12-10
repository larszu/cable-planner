// ───────────────────────────────────────────────────────────────────────────
// Das Gebaeude im Projekt (#1374) — Uebernahme aus dem lz-facility-planner.
//
// EIN MODELL, EINE QUELLE. Das volle Gebaeude liegt als `project.gebaeude` im
// Projekt. `project.hausAuskunft` — die Form, gegen die Plan-Check,
// Hausanschluss und Strecken-Zuordnung arbeiten — wird daraus ABGELEITET, und
// zwar durch denselben Leser, der auch eine `.avfacility`-Datei liest. Eine
// zweite Abbildung Gebaeude → Auskunft liefe beim naechsten Feld weg.
//
// DIE ZUORDNUNG STEHT AM KABEL. Im facility-planner erklaerte eine Liste
// `zuordnungen`, welches Plan-Kabel welche Hausstrecke benutzt; hier traegt
// das Kabel selbst `hausStreckeId`/`hausAder`. Beim Einlesen wandern
// Zuordnungen auf Kabel DIESES Projekts dorthin; Zuordnungen fremder Plaene
// bleiben in der Liste stehen — die Ader ist belegt, auch wenn das Kabel in
// einem anderen Plan liegt.
// ───────────────────────────────────────────────────────────────────────────
import type { Cable } from '../types/cable'
import type { HausAuskunft } from '../types/hausAuskunft'
import { leseHausDatei } from '../lib/hausDatei'
import { leseGebaeude, serialisiereGebaeude } from './gebaeudeDatei'
import type { Gebaeude, Zuordnung } from './modell'

export interface AuskunftMeta {
  quelle: string
  gelesenAm: string
}

/** Die Auskunft, die der Plan fuehrt — abgeleitet, nie daneben gepflegt. */
export const auskunftAusGebaeude = (gebaeude: Gebaeude, meta: AuskunftMeta): HausAuskunft => {
  const auskunft = leseHausDatei(serialisiereGebaeude(gebaeude), meta)
  // Der Leser weist nur fremde Marker und neuere Fassungen ab; beides
  // schreibt `serialisiereGebaeude` nicht.
  if (!auskunft) throw new Error('haus: Auskunft nicht ableitbar')
  return auskunft
}

type KabelZuordnung = Pick<Cable, 'id' | 'hausStreckeId' | 'hausAder'>

/** Was die Kabel dieses Plans ueber Hausstrecken erklaeren. */
export const zuordnungenAusKabeln = (cables: readonly KabelZuordnung[]): Zuordnung[] =>
  cables.flatMap((c) => {
    if (!c.hausStreckeId) return []
    const ader = c.hausAder?.trim()
    return [{ planKabelId: c.id, hausStreckeId: c.hausStreckeId, ...(ader ? { ader } : {}) }]
  })

/**
 * Das Gebaeude, wie die Sichten und der Export es sehen: die Zuordnungen
 * fremder Plaene aus der Datei, dazu die der Kabel dieses Plans. Ein Kabel
 * des Plans gewinnt gegen einen Listeneintrag mit seiner Id — die Liste ist
 * dann der Stand von gestern.
 */
export const gebaeudeMitPlan = (gebaeude: Gebaeude, cables: readonly KabelZuordnung[]): Gebaeude => {
  const eigene = new Set(cables.map((c) => c.id))
  return {
    ...gebaeude,
    zuordnungen: [
      ...gebaeude.zuordnungen.filter((z) => !eigene.has(z.planKabelId)),
      ...zuordnungenAusKabeln(cables),
    ],
  }
}

export interface FacilityUebernahme {
  gebaeude: Gebaeude
  /** Zuordnungen aus der Datei, die auf Kabel dieses Plans zeigen. */
  kabelZuordnungen: Array<{ kabelId: string; hausStreckeId: string; hausAder?: string }>
}

/**
 * Eine `.avfacility`-Datei (v1 oder v2) vollstaendig uebernehmen.
 *
 * Nichts faellt weg: Verteilungen, Stromkreise, Trassen, Schaltstellen,
 * Maengel, Grundriss-Verweise, Lagen und `hausForeign` bleiben, wie die Datei
 * sie traegt. `null`, wenn es keine solche Datei ist oder sie neuer ist als
 * dieser Leser — dieselbe Regel wie in `leseGebaeude`.
 *
 * Ein Kabel, das schon eine Hausstrecke nennt, behaelt sie: die Angabe im
 * Plan ist die juengere.
 */
export const leseFacilityDatei = (
  json: string,
  cables: readonly KabelZuordnung[],
): FacilityUebernahme | null => {
  const gebaeude = leseGebaeude(json)
  if (!gebaeude) return null
  const kabel = new Map(cables.map((c) => [c.id, c]))
  const kabelZuordnungen: FacilityUebernahme['kabelZuordnungen'] = []
  const fremde: Zuordnung[] = []
  for (const z of gebaeude.zuordnungen) {
    const c = kabel.get(z.planKabelId)
    if (!c) {
      fremde.push(z)
      continue
    }
    if (!c.hausStreckeId) {
      kabelZuordnungen.push({
        kabelId: c.id,
        hausStreckeId: z.hausStreckeId,
        ...(z.ader ? { hausAder: z.ader } : {}),
      })
    }
  }
  return { gebaeude: { ...gebaeude, zuordnungen: fremde }, kabelZuordnungen }
}

/** Das Gebaeude des Projekts als `.avfacility` — samt der Zuordnungen des Plans. */
export const schreibeFacilityDatei = (
  gebaeude: Gebaeude,
  cables: readonly KabelZuordnung[],
  meta?: { exportiertAm?: string; app?: string },
): string => serialisiereGebaeude(gebaeudeMitPlan(gebaeude, cables), meta)
