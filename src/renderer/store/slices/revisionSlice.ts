import type { StateCreator } from 'zustand'
import { v4 as uuid } from 'uuid'
import { scheduleProjectAutosave } from '../projectAutosave'
import type { ProjectState } from '../projectStore'
import type { CablePlannerProject, RevisionSnapshot } from '../../types/project'
import {
  standOhneVerwaltung,
  umbauStarten,
  umbauUebernehmen,
  umbauUmschalten,
  umbauVerwerfen,
} from '../../lib/umbau'

/**
 * #412 — Revisionen/Snapshots. Schreibt benannte Plan-Stände in
 * `project.revisions` und stellt einen früheren Stand wieder her.
 *
 * Pattern wie AnnotationSlice: `state.project` patchen + Autosave. Die
 * Snapshots enthalten selbst KEINE `revisions` (kein rekursives Wachstum),
 * und beim Restore bleibt die Revisions-Historie erhalten — man verliert
 * also nie seine festgeschriebenen Stände.
 */
export type RevisionSlice = Pick<
  ProjectState,
  | 'commitRevision'
  | 'restoreRevision'
  | 'deleteRevision'
  | 'saveAbnahme'
  | 'startUmbau'
  | 'switchUmbau'
  | 'acceptUmbau'
  | 'discardUmbau'
>

/** Project ohne `revisions` (und ohne Umbau-Zeiger, #1382) — der reine Plan-Stand. */
const stripRevisions = (project: CablePlannerProject): RevisionSnapshot =>
  standOhneVerwaltung(project)

/** #1382 — Ein Umbau-Wechsel ersetzt den Plan wie ein Restore. */
const ersetzePlan = (state: ProjectState, updated: CablePlannerProject) => {
  scheduleProjectAutosave(updated)
  return {
    project: updated,
    projectVersion: state.projectVersion + 1,
    selectedEquipmentId: undefined,
    selectedCableId: undefined,
    selectedLocationId: undefined,
  }
}

export const createRevisionSlice: StateCreator<ProjectState, [], [], RevisionSlice> = (
  set,
) => ({
  commitRevision: (label, note, asBuilt) =>
    set((state) => {
      const existing = state.project.revisions ?? []
      const revision = {
        id: uuid(),
        label: label.trim() || `Rev ${existing.length + 1}`,
        note: note.trim(),
        createdAt: new Date().toISOString(),
        asBuilt: !!asBuilt,
        snapshot: stripRevisions(state.project),
      }
      // #412 — Aktuelle Revision in die Metadaten stempeln, damit der
      // PDF-Titelblock sie zeigt. As-Built bekommt einen Zusatz.
      const stamp = revision.asBuilt ? `${revision.label} (As-Built)` : revision.label
      const updated = {
        ...state.project,
        revisions: [...existing, revision],
        metadata: { ...state.project.metadata, revision: stamp },
      }
      scheduleProjectAutosave(updated)
      return { project: updated }
    }),
  saveAbnahme: (abnahme) =>
    set((state) => {
      const liste = state.project.abnahmen ?? []
      const alt = liste.find((a) => a.id === abnahme.id)
      // Eine freigegebene Abnahme bleibt, wie sie ist.
      if (alt?.kunde) return {}
      const updated = {
        ...state.project,
        abnahmen: alt ? liste.map((a) => (a.id === abnahme.id ? abnahme : a)) : [...liste, abnahme],
      }
      scheduleProjectAutosave(updated)
      return { project: updated }
    }),
  restoreRevision: (id) =>
    set((state) => {
      const revision = (state.project.revisions ?? []).find((r) => r.id === id)
      if (!revision) return {}
      // Snapshot wird zum aktuellen Plan; die Revisions-Historie bleibt
      // erhalten (an den wiederhergestellten Stand drangehaengt).
      const stamp = revision.asBuilt ? `${revision.label} (As-Built)` : revision.label
      const updated: CablePlannerProject = {
        ...revision.snapshot,
        revisions: state.project.revisions ?? [],
        ...(state.project.abnahmen ? { abnahmen: state.project.abnahmen } : {}),
        metadata: { ...revision.snapshot.metadata, revision: stamp },
      }
      scheduleProjectAutosave(updated)
      return {
        project: updated,
        projectVersion: state.projectVersion + 1,
        selectedEquipmentId: undefined,
        selectedCableId: undefined,
        selectedLocationId: undefined,
      }
    }),
  deleteRevision: (id) =>
    set((state) => {
      // #1382 — Die Arbeitsrevisionen eines laufenden Umbaus gehen nur über
      // „Soll übernehmen“ oder „Verwerfen“; einzeln gelöscht bliebe ein
      // Umbau-Zeiger ohne Stand zurück.
      const z = state.project.umbau
      if (z && (id === z.istRevisionId || id === z.sollRevisionId)) return {}
      const existing = state.project.revisions ?? []
      const updated = { ...state.project, revisions: existing.filter((r) => r.id !== id) }
      scheduleProjectAutosave(updated)
      return { project: updated }
    }),
  startUmbau: (locationId) =>
    set((state) => {
      if (state.project.umbau) return {}
      const updated = umbauStarten(state.project, {
        locationId,
        now: new Date().toISOString(),
        neueId: uuid,
      })
      scheduleProjectAutosave(updated)
      return { project: updated }
    }),
  switchUmbau: (ziel) =>
    set((state) => {
      const updated = umbauUmschalten(state.project, ziel)
      return updated === state.project ? {} : ersetzePlan(state, updated)
    }),
  acceptUmbau: () =>
    set((state) => {
      if (!state.project.umbau) return {}
      return ersetzePlan(
        state,
        umbauUebernehmen(state.project, { now: new Date().toISOString(), neueId: uuid }),
      )
    }),
  discardUmbau: () =>
    set((state) => {
      if (!state.project.umbau) return {}
      return ersetzePlan(state, umbauVerwerfen(state.project))
    }),
})
