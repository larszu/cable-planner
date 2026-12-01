/**
 * #1202 — welche Kabel als ein Strang gezeichnet werden, und wie.
 *
 * Reine Darstellung: nichts hiervon wird gespeichert. Ein Strang entsteht aus
 * mindestens `STRANG_MIN` Kabeln mit demselben Quell- und Zielgeraet, die
 * ihre Buchsen auf derselben Geraeteseite haben. Die Trasse ist der Weg des
 * mittleren Kabels (nach Lage der Quellbuchsen) — so liegt der Strang in der
 * Mitte des Faechers und keine Ader muss weit hinueber.
 *
 * Fast jedes Kabel traegt Wegpunkte, weil die automatische Fuehrung nach dem
 * ersten Zeichnen gespeichert wird (#206). „Eigener Weg" heisst deshalb nicht
 * „hat Wegpunkte", sondern: ein Wegpunkt liegt weiter von der Trasse weg, als
 * der Abstand der Buchsen erklaert. So ein Kabel ist von Hand anders gelegt
 * und behaelt seinen Weg.
 */

import type { CablePlannerProject } from '../types/project'
import type { Cable } from '../types/cable'
import { computeEquipmentLayout, type EquipmentLayout } from './equipmentLayout'
import { legeAnfahrt, type Anschlussseite } from './cableApproach'
import { strangWege, type BuendelKabel, type Punkt } from './kabelBuendel'
import type { Raster } from './raster'

export const STRANG_MIN = 3

export interface StrangPlatz {
  /** Alle Adern des Strangs, Leitkabel zuerst. */
  ids: string[]
  leitId: string
  /** Stuetzpunkte dieses Kabels im Strang. */
  weg: Punkt[]
  quelle: Punkt
  ziel: Punkt
  richtungQuelle: Punkt
  richtungZiel: Punkt
  faecherQuelle: number
  faecherZiel: number
}

type Projekt = Pick<CablePlannerProject, 'cables' | 'equipment' | 'intercom'>

const abstandZurStrecke = (p: Punkt, a: Punkt, b: Punkt): number => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  const s = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2))
  return Math.hypot(p.x - (a.x + s * dx), p.y - (a.y + s * dy))
}

const abstandZumWeg = (p: Punkt, weg: Punkt[]): number => {
  let min = Infinity
  for (let i = 0; i < weg.length - 1; i += 1) min = Math.min(min, abstandZurStrecke(p, weg[i], weg[i + 1]))
  return min
}

const seite = (s: 'left' | 'right'): Anschlussseite => (s === 'left' ? 'links' : 'rechts')

interface Ader {
  cable: Cable
  quelle: Punkt
  ziel: Punkt
  quelleSeite: Anschlussseite
  zielSeite: Anschlussseite
}

/** Alle Straenge des Projekts, je Kabel-ID der Platz im Strang. */
export const strangPlaetze = (projekt: Projekt, raster: Raster): Map<string, StrangPlatz> => {
  const geraete = new Map(projekt.equipment.map((e) => [e.id, e]))
  const layouts = new Map<string, EquipmentLayout>()
  const layout = (id: string): EquipmentLayout | null => {
    const e = geraete.get(id)
    if (!e) return null
    let l = layouts.get(id)
    if (!l) {
      l = computeEquipmentLayout(e, projekt.intercom, raster)
      layouts.set(id, l)
    }
    return l
  }

  const paare = new Map<string, Cable[]>()
  for (const c of projekt.cables) {
    if (c.offPage || c.wireless || (c.routing ?? 'orthogonal') !== 'orthogonal') continue
    if (!c.fromEquipmentId || !c.toEquipmentId || c.fromEquipmentId === c.toEquipmentId) continue
    const k = `${c.fromEquipmentId}|${c.toEquipmentId}`
    const liste = paare.get(k)
    if (liste) liste.push(c)
    else paare.set(k, [c])
  }

  const plaetze = new Map<string, StrangPlatz>()
  for (const kabel of paare.values()) {
    if (kabel.length < STRANG_MIN) continue
    const nachSeite = new Map<string, Ader[]>()
    for (const c of kabel) {
      const q = layout(c.fromEquipmentId)?.portPos(c.fromPortId, 'source')
      const z = layout(c.toEquipmentId)?.portPos(c.toPortId, 'target')
      if (!q || !z) continue
      const k = `${q.side}|${z.side}`
      const ader: Ader = {
        cable: c,
        quelle: { x: q.x, y: q.y },
        ziel: { x: z.x, y: z.y },
        quelleSeite: seite(q.side),
        zielSeite: seite(z.side),
      }
      const liste = nachSeite.get(k)
      if (liste) liste.push(ader)
      else nachSeite.set(k, [ader])
    }
    for (const adern of nachSeite.values()) {
      if (adern.length < STRANG_MIN) continue
      adern.sort((x, y) => x.quelle.y - y.quelle.y || x.quelle.x - y.quelle.x)
      const leit = adern[Math.floor(adern.length / 2)]
      // Ohne gespeicherten Weg gibt es noch keine Trasse; der Weg wird beim
      // ersten Zeichnen gespeichert (#206), danach greift der Strang.
      if (!leit.cable.waypoints?.length) continue
      const trasse = legeAnfahrt({
        quelle: leit.quelle,
        quelleSeite: leit.quelleSeite,
        ziel: leit.ziel,
        zielSeite: leit.zielSeite,
        zwischen: leit.cable.waypoints,
      })
      const imStrang = adern.filter((a) => {
        if (a === leit || !a.cable.waypoints?.length) return true
        const spielraum =
          Math.max(
            Math.hypot(a.quelle.x - leit.quelle.x, a.quelle.y - leit.quelle.y),
            Math.hypot(a.ziel.x - leit.ziel.x, a.ziel.y - leit.ziel.y),
          ) +
          2 * raster.GRID_SIZE
        return a.cable.waypoints.every((w) => abstandZumWeg(w, trasse) <= spielraum)
      })
      if (imStrang.length < STRANG_MIN) continue
      const buendel: BuendelKabel[] = imStrang.map((a) => ({ id: a.cable.id, quelle: a.quelle, ziel: a.ziel }))
      const s = strangWege(leit.cable.id, trasse, buendel)
      if (!s) continue
      const ids = [leit.cable.id, ...imStrang.filter((a) => a !== leit).map((a) => a.cable.id)]
      for (const a of imStrang) {
        const weg = s.wege.get(a.cable.id)
        if (!weg) continue
        plaetze.set(a.cable.id, {
          ids,
          leitId: leit.cable.id,
          weg,
          quelle: a.quelle,
          ziel: a.ziel,
          richtungQuelle: s.richtungQuelle,
          richtungZiel: s.richtungZiel,
          faecherQuelle: s.faecherQuelle.get(a.cable.id) ?? 0,
          faecherZiel: s.faecherZiel.get(a.cable.id) ?? 0,
        })
      }
    }
  }
  return plaetze
}

/**
 * Liegt ein Klick im Faecher einer Ader (dort, wo sie einzeln zu ihrer Buchse
 * laeuft)? Dann meint er die Ader, nicht den Strang.
 */
export const imFaecher = (platz: StrangPlatz, p: Punkt, rand = 6): boolean => {
  const entlang = (von: Punkt, r: Punkt) => (p.x - von.x) * r.x + (p.y - von.y) * r.y
  return (
    entlang(platz.quelle, platz.richtungQuelle) <= platz.faecherQuelle + rand ||
    -entlang(platz.ziel, platz.richtungZiel) <= platz.faecherZiel + rand
  )
}

// ── Zwischenspeicher ───────────────────────────────────────────────────────
// Jede Kante fragt nach ihrem Platz. Gerechnet wird einmal je Stand von
// Kabeln, Geraeten und Raster — nicht je Kante. Unveraenderte Plaetze behalten
// ihr Objekt, damit eine Kante nur neu zeichnet, wenn sich IHR Strang aendert.
let letzter: {
  cables: Projekt['cables']
  equipment: Projekt['equipment']
  intercom: Projekt['intercom']
  raster: Raster
  plaetze: Map<string, StrangPlatz>
} | null = null

const gleich = (a: StrangPlatz, b: StrangPlatz): boolean => JSON.stringify(a) === JSON.stringify(b)

export const strangPlatzVon = (projekt: Projekt, raster: Raster, cableId: string): StrangPlatz | undefined => {
  if (
    !letzter ||
    letzter.cables !== projekt.cables ||
    letzter.equipment !== projekt.equipment ||
    letzter.intercom !== projekt.intercom ||
    letzter.raster !== raster
  ) {
    const neu = strangPlaetze(projekt, raster)
    if (letzter) {
      for (const [id, platz] of neu) {
        const alt = letzter.plaetze.get(id)
        if (alt && gleich(alt, platz)) neu.set(id, alt)
      }
    }
    letzter = { cables: projekt.cables, equipment: projekt.equipment, intercom: projekt.intercom, raster, plaetze: neu }
  }
  return letzter.plaetze.get(cableId)
}
