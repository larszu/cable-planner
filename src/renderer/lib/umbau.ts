// ---------------------------------------------------------------------------
// #1382 — Ist/Soll und Umbauliste. Konzept: docs/konzept-ist-soll-umbau.md.
//
// KEINE ZWEITE VERSIONIERUNG. Ist und Soll sind zwei Revisionen mit `stage`,
// `project.umbau` zeigt nur darauf. Der offene Plan ist immer der angezeigte
// Stand; die Revision dieses Stands ist so lange veraltet, bis umgeschaltet
// wird. Wer beide Stände braucht, nimmt `umbauStaende` — nie die rohen
// Snapshots.
//
// DIE UMBAULISTE IST EINE LESART VON `planDiff`, KEIN ZWEITER VERGLEICH. Sie
// nimmt dessen Zu-/Abgänge und Feldänderungen und ordnet sie Arbeitsschritten
// zu. Was keinem der vier Handgriffe entspricht, aber inhaltlich ist, steht als
// „Ändern“ da — eine Liste, die eine geänderte Kabellänge verschwiege, sähe
// aus wie „nichts zu tun“ (dieselbe Falle, gegen die planDiff geschrieben ist).
// Reine Darstellung (Position, Farbe) und Herkunftsfelder sind keine Arbeit.
// ---------------------------------------------------------------------------

import type {
  CablePlannerProject,
  ProjectRevision,
  RevisionSnapshot,
  UmbauStand,
} from '../types/project'
import type { Cable } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import type { LocationFrame } from '../types/location'
import { planDiff, type FieldChange } from './planDiff'
import { locationForEquipment, standortText } from './equipmentLocation'
import { findPortInEquipment } from './equipmentSelectors'
import { portDisplayLabel } from './portLabel'
import { csvFromTable, planFingerprint } from './documentStamp'
import type { CsvCell, CsvTable } from './csv'
import { kanonisch, spalten } from './kanonisch'

/** Der Plan ohne Revisionen und ohne Umbau-Zeiger — das, was ein Stand ist. */
export const standOhneVerwaltung = (project: CablePlannerProject): RevisionSnapshot => {
  const { revisions: _r, umbau: _u, abnahmen: _a, ...rest } = project
  void _r
  void _u
  void _a
  return rest
}

const alsProjekt = (snapshot: RevisionSnapshot): CablePlannerProject => {
  const { umbau: _u, ...rest } = snapshot
  void _u
  return { ...rest, revisions: [] }
}

const revisionById = (project: CablePlannerProject, id: string): ProjectRevision | undefined =>
  (project.revisions ?? []).find((r) => r.id === id)

/**
 * Ist und Soll eines laufenden Umbaus, beide als vollständiger Plan. Der
 * offene Stand kommt aus dem Plan selbst, der andere aus seiner Revision.
 * `null`, wenn kein Umbau läuft oder eine der Revisionen fehlt.
 */
export const umbauStaende = (
  project: CablePlannerProject,
): { ist: CablePlannerProject; soll: CablePlannerProject } | null => {
  const z = project.umbau
  if (!z) return null
  const offen = alsProjekt(standOhneVerwaltung(project))
  const andereId = z.offen === 'ist' ? z.sollRevisionId : z.istRevisionId
  const andere = revisionById(project, andereId)
  if (!andere) return null
  const anderer = alsProjekt(andere.snapshot)
  return z.offen === 'ist' ? { ist: offen, soll: anderer } : { ist: anderer, soll: offen }
}

const datum = (iso: string): string => iso.slice(0, 10)

/**
 * Soll-Stand anlegen: der jetzige Plan wird als Ist festgeschrieben, der
 * offene Plan ist ab jetzt das Soll. Läuft schon ein Umbau, ändert sich nichts.
 */
export const umbauStarten = (
  project: CablePlannerProject,
  opts: { locationId?: string; now: string; neueId: () => string },
): CablePlannerProject => {
  if (project.umbau) return project
  const raum = opts.locationId
    ? (project.locations ?? []).find((l) => l.id === opts.locationId)?.name
    : undefined
  const zusatz = raum ? ` – ${raum}` : ''
  const stand = standOhneVerwaltung(project)
  const rev = (stage: UmbauStand): ProjectRevision => ({
    id: opts.neueId(),
    label: `${kanonisch(`umbau.stage.${stage}`, stage === 'ist' ? 'As-is' : 'Target')}${zusatz}`,
    note: '',
    createdAt: opts.now,
    asBuilt: false,
    stage,
    snapshot: stand,
  })
  const ist = rev('ist')
  const soll = rev('soll')
  return {
    ...project,
    revisions: [...(project.revisions ?? []), ist, soll],
    umbau: {
      istRevisionId: ist.id,
      sollRevisionId: soll.id,
      offen: 'soll',
      ...(opts.locationId && raum ? { locationId: opts.locationId } : {}),
      startedAt: opts.now,
    },
  }
}

/**
 * Den anderen Stand öffnen. Der offene Plan wandert in seine Revision, der
 * andere Snapshot wird der Plan. Revisionen und Zeiger bleiben am Projekt.
 */
export const umbauUmschalten = (
  project: CablePlannerProject,
  ziel: UmbauStand,
): CablePlannerProject => {
  const z = project.umbau
  if (!z || z.offen === ziel) return project
  const offenId = z.offen === 'ist' ? z.istRevisionId : z.sollRevisionId
  const zielId = ziel === 'ist' ? z.istRevisionId : z.sollRevisionId
  const zielRev = revisionById(project, zielId)
  if (!zielRev) return project
  const stand = standOhneVerwaltung(project)
  const revisions = (project.revisions ?? []).map((r) =>
    r.id === offenId ? { ...r, snapshot: stand } : r,
  )
  return {
    ...alsProjekt(zielRev.snapshot),
    revisions,
    umbau: { ...z, offen: ziel },
  }
}

/**
 * Nach dem Umbau: das Soll ist gebaut. Es bleibt der Plan und wird als
 * As-Built festgeschrieben; das alte Ist bleibt als gewöhnliche Revision in
 * der Historie, die Soll-Arbeitsrevision entfällt (sie ist jetzt der Plan).
 */
export const umbauUebernehmen = (
  project: CablePlannerProject,
  opts: { now: string; neueId: () => string },
): CablePlannerProject => {
  const z = project.umbau
  if (!z) return project
  const p = z.offen === 'soll' ? project : umbauUmschalten(project, 'soll')
  const stand = standOhneVerwaltung(p)
  const label = `${kanonisch('umbau.revision.built', 'Conversion')} ${datum(opts.now)}`
  const revisions = (p.revisions ?? [])
    .filter((r) => r.id !== z.sollRevisionId)
    .map((r) => {
      if (r.id !== z.istRevisionId) return r
      const { stage: _s, ...rest } = r
      void _s
      return { ...rest, label: `${r.label} (${kanonisch('umbau.revision.before', 'before conversion')})` }
    })
  revisions.push({
    id: opts.neueId(),
    label,
    note: '',
    createdAt: opts.now,
    asBuilt: true,
    snapshot: stand,
  })
  const { umbau: _u, ...rest } = p
  void _u
  return {
    ...rest,
    revisions,
    metadata: { ...p.metadata, revision: `${label} (As-Built)` },
  }
}

/** Umbau abbrechen: das Ist wird wieder der Plan, beide Arbeitsrevisionen entfallen. */
export const umbauVerwerfen = (project: CablePlannerProject): CablePlannerProject => {
  const z = project.umbau
  if (!z) return project
  const p = z.offen === 'ist' ? project : umbauUmschalten(project, 'ist')
  const { umbau: _u, ...rest } = p
  void _u
  return {
    ...rest,
    revisions: (p.revisions ?? []).filter(
      (r) => r.id !== z.istRevisionId && r.id !== z.sollRevisionId,
    ),
  }
}

// ---------------------------------------------------------------------------
// Die Umbauliste
// ---------------------------------------------------------------------------

export type UmbauAktion = 'abbau' | 'neu' | 'umstecken' | 'umziehen' | 'aendern'

/** Reihenfolge auf der Baustelle: erst weg, dann umstecken/umziehen, dann neu. */
export const UMBAU_AKTIONEN: readonly UmbauAktion[] = ['abbau', 'umstecken', 'umziehen', 'neu', 'aendern']

export const UMBAU_AKTION_EN: Readonly<Record<UmbauAktion, string>> = {
  abbau: 'Remove',
  neu: 'New',
  umstecken: 'Re-patch',
  umziehen: 'Relocate',
  aendern: 'Change',
}

export interface UmbauSchritt {
  aktion: UmbauAktion
  art: 'equipment' | 'cable'
  id: string
  /** Gerätename bzw. Kabel-Label-ID. */
  label: string
  /** Raum des Objekts (Soll, sonst Ist) als „Raum (Etage)“, leer außerhalb. */
  raum: string
  vorher: string
  nachher: string
}

const geraeteMap = (p: CablePlannerProject) => new Map(p.equipment.map((e) => [e.id, e]))

const endeText = (eq: EquipmentItem | undefined, portId: string): string => {
  if (!eq) return '?'
  const port = findPortInEquipment(eq, portId)
  const name = (port ? portDisplayLabel(port) : '') || portId || '?'
  return `${eq.name?.trim() || '?'} · ${name}`
}

const kabelWeg = (c: Cable, geraete: Map<string, EquipmentItem>): string =>
  `${endeText(geraete.get(c.fromEquipmentId), c.fromPortId)} → ${endeText(geraete.get(c.toEquipmentId), c.toPortId)}`

/**
 * Wie `planDiff` „nichts“ rendert. Ein Feld, das von „fehlt“ auf `false` oder
 * leer springt, ist keine Arbeit — gemessen am echten Umstecken im Canvas:
 * `reconnectCable` setzt `bidirectional: false`, wo vorher nichts stand, und
 * die Liste zeigte „bidirectional: - → false“ als eigenen Schritt.
 */
const LEER = new Set(['-', 'false', '(leer)', 'leer', 'Liste (0)'])
const nurLeer = (f: FieldChange): boolean =>
  f.before !== undefined && f.after !== undefined && LEER.has(f.before) && LEER.has(f.after)

const ENDE_FELDER = new Set(['fromEquipmentId', 'fromPortId', 'toEquipmentId', 'toPortId'])

const feldText = (f: FieldChange, seite: 'before' | 'after'): string => {
  const wert = seite === 'before' ? f.before : f.after
  return wert === undefined ? f.field : `${f.field}: ${wert}`
}

/** Liegt das Objekt (in einem der beiden Stände) im Raum? */
const geraetImRaum = (
  eq: EquipmentItem | undefined,
  locations: readonly LocationFrame[],
  locationId: string,
): boolean => !!eq && locationForEquipment(eq, locations)?.id === locationId

/**
 * Was zu tun ist, um vom Ist zum Soll zu kommen. Mit `locationId` nur, was
 * diesen Raum betrifft: Geräte, die im Ist oder Soll dort stehen, und Kabel
 * mit einem Ende an einem solchen Gerät.
 */
export const umbauListe = (
  ist: CablePlannerProject,
  soll: CablePlannerProject,
  locationId?: string,
): UmbauSchritt[] => {
  const diff = planDiff(ist, soll)
  const lIst = ist.locations ?? []
  const lSoll = soll.locations ?? []
  const gIst = geraeteMap(ist)
  const gSoll = geraeteMap(soll)
  const kIst = new Map(ist.cables.map((c) => [c.id, c]))
  const kSoll = new Map(soll.cables.map((c) => [c.id, c]))

  const imRaum = (geraetId: string): boolean =>
    !locationId ||
    geraetImRaum(gIst.get(geraetId), lIst, locationId) ||
    geraetImRaum(gSoll.get(geraetId), lSoll, locationId)
  const kabelImRaum = (id: string): boolean => {
    if (!locationId) return true
    return [kIst.get(id), kSoll.get(id)].some(
      (c) => !!c && (imRaum(c.fromEquipmentId) || imRaum(c.toEquipmentId)),
    )
  }
  const raumVon = (geraetId: string): string => {
    const s = gSoll.get(geraetId)
    if (s) return standortText(s, lSoll)
    const i = gIst.get(geraetId)
    return i ? standortText(i, lIst) : ''
  }
  const kabelRaum = (c: Cable): string => raumVon(c.fromEquipmentId) || raumVon(c.toEquipmentId)

  const schritte: UmbauSchritt[] = []
  for (const e of diff.entities) {
    const inhaltlich = e.fields.filter(
      (f) => (f.klass === 'substantive' || f.klass === 'sensitive') && !nurLeer(f),
    )
    if (e.kind === 'equipment') {
      if (!imRaum(e.id)) continue
      const raum = raumVon(e.id)
      const basis = { art: 'equipment' as const, id: e.id, label: e.label, raum }
      if (e.change === 'removed') {
        schritte.push({ ...basis, aktion: 'abbau', vorher: raum, nachher: '' })
        continue
      }
      if (e.change === 'added') {
        schritte.push({ ...basis, aktion: 'neu', vorher: '', nachher: raum })
        continue
      }
      // Umziehen erkennt der Raum, nicht das Feld: x/y sind Darstellung und
      // ändern sich auch beim Zurechtrücken im selben Raum.
      const a = gIst.get(e.id)
      const b = gSoll.get(e.id)
      const raumA = a ? locationForEquipment(a, lIst) : undefined
      const raumB = b ? locationForEquipment(b, lSoll) : undefined
      if ((raumA?.id ?? '') !== (raumB?.id ?? '')) {
        schritte.push({
          ...basis,
          aktion: 'umziehen',
          vorher: a ? standortText(a, lIst) : '',
          nachher: raum,
        })
      }
      for (const f of inhaltlich) {
        schritte.push({ ...basis, aktion: 'aendern', vorher: feldText(f, 'before'), nachher: feldText(f, 'after') })
      }
      continue
    }

    if (!kabelImRaum(e.id)) continue
    const vorher = kIst.get(e.id)
    const nachher = kSoll.get(e.id)
    const c = nachher ?? vorher
    if (!c) continue
    const basis = { art: 'cable' as const, id: e.id, label: e.label, raum: kabelRaum(c) }
    if (e.change === 'removed' && vorher) {
      schritte.push({ ...basis, aktion: 'abbau', vorher: kabelWeg(vorher, gIst), nachher: '' })
      continue
    }
    if (e.change === 'added' && nachher) {
      schritte.push({ ...basis, aktion: 'neu', vorher: '', nachher: kabelWeg(nachher, gSoll) })
      continue
    }
    if (!vorher || !nachher) continue
    if (inhaltlich.some((f) => ENDE_FELDER.has(f.field))) {
      schritte.push({
        ...basis,
        aktion: 'umstecken',
        vorher: kabelWeg(vorher, gIst),
        nachher: kabelWeg(nachher, gSoll),
      })
    }
    for (const f of inhaltlich) {
      if (ENDE_FELDER.has(f.field)) continue
      schritte.push({ ...basis, aktion: 'aendern', vorher: feldText(f, 'before'), nachher: feldText(f, 'after') })
    }
  }

  const rang = (a: UmbauAktion) => UMBAU_AKTIONEN.indexOf(a)
  return schritte.sort(
    (x, y) =>
      rang(x.aktion) - rang(y.aktion) ||
      x.raum.localeCompare(y.raum) ||
      x.art.localeCompare(y.art) ||
      x.label.localeCompare(y.label),
  )
}

/** Kurzfassung je Aktion, z. B. für die Umbau-Leiste. */
export const umbauZaehlung = (schritte: readonly UmbauSchritt[]): Record<UmbauAktion, number> => {
  const n: Record<UmbauAktion, number> = { abbau: 0, neu: 0, umstecken: 0, umziehen: 0, aendern: 0 }
  for (const s of schritte) n[s.aktion] += 1
  return n
}

const ART_EN: Record<UmbauSchritt['art'], string> = { equipment: 'Device', cable: 'Cable' }

/**
 * Die Umbauliste als Blatt. Wie beim Plan-Vergleich stehen BEIDE Stände als
 * Fingerabdruck in den ersten Zeilen — wer den Zettel in der Hand hat, kann
 * nachrechnen, welcher Ist- und welcher Soll-Stand gemeint war.
 */
export const umbauTabelle = (
  ist: CablePlannerProject,
  soll: CablePlannerProject,
  locationId?: string,
): CsvTable => {
  const headers = spalten(['Step', 'Kind', 'Object', 'Room', 'Before', 'After'])
  const istLabel = kanonisch('umbau.stage.ist', 'As-is')
  const sollLabel = kanonisch('umbau.stage.soll', 'Target')
  const rows: CsvCell[][] = [
    [kanonisch('umbau.row.state', 'State'), istLabel, planFingerprint(ist), '', '', ''],
    [kanonisch('umbau.row.state', 'State'), sollLabel, planFingerprint(soll), '', '', ''],
  ]
  for (const s of umbauListe(ist, soll, locationId)) {
    rows.push([
      kanonisch(`umbau.action.${s.aktion}`, UMBAU_AKTION_EN[s.aktion]),
      kanonisch(`planDiff.kind.${s.art}`, ART_EN[s.art]),
      s.label,
      s.raum,
      s.vorher,
      s.nachher,
    ])
  }
  return { headers, rows }
}

export const umbauCsv = (
  ist: CablePlannerProject,
  soll: CablePlannerProject,
  locationId?: string,
): string => csvFromTable(umbauTabelle(ist, soll, locationId))
