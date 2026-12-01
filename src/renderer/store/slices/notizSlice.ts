import type { StateCreator } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import { scheduleProjectAutosave } from '../projectAutosave'
import { touchProject } from '../projectStoreHelpers'
import type { ProjectState } from '../projectStore'
import type { Notiz } from '../../types/notiz'
import type { Foto } from '../../types/foto'
import { useSettingsStore } from '../settingsStore'

/**
 * #1356 — Maengel und Notizen am Ort.
 *
 * Bewusst KEIN Lock-Check (wie `pendingChangesSlice`): ein Mangel wird gerade
 * am fertigen, finalisierten Plan gefunden — am Tag der Abnahme. Ein Plan,
 * der dann keine Notiz mehr annimmt, schickt den Mangel auf einen Zettel.
 */
export type NotizSlice = Pick<ProjectState, 'addNotiz' | 'updateNotiz' | 'removeNotiz' | 'notizenUebernehmen'>

const autor = (): string | undefined => useSettingsStore.getState().editorName?.trim() || undefined

export const createNotizSlice: StateCreator<ProjectState, [], [], NotizSlice> = (set) => ({
  addNotiz: (anfang = {}) => {
    const von = anfang.von ?? autor()
    const notiz: Notiz = {
      ...anfang,
      id: uuidv4(),
      angelegtAm: anfang.angelegtAm ?? new Date().toISOString(),
      ...(von ? { von } : {}),
    }
    set((state) => {
      const updated = touchProject({ ...state.project, notizen: [...(state.project.notizen ?? []), notiz] })
      scheduleProjectAutosave(updated)
      return { project: updated }
    })
    return notiz.id
  },

  updateNotiz: (id, patch) =>
    set((state) => {
      const liste = state.project.notizen ?? []
      if (!liste.some((n) => n.id === id)) return state
      const notizen = liste.map((n) => {
        if (n.id !== id) return n
        const neu: Notiz = { ...n, ...patch, geaendertAm: new Date().toISOString() }
        // Wer den Status hier aendert, hat den Wortlaut der Gegenseite
        // ueberholt — sonst ginge „Resolved" zurueck, obwohl hier „offen" steht.
        if ('status' in patch && neu.bcf?.status) {
          const { status: _s, ...bcf } = neu.bcf
          if (Object.keys(bcf).length) neu.bcf = bcf
          else delete neu.bcf
        }
        for (const k of Object.keys(patch) as (keyof Notiz)[]) if (neu[k] === undefined || neu[k] === '') delete neu[k]
        return neu
      })
      const updated = touchProject({ ...state.project, notizen })
      scheduleProjectAutosave(updated)
      return { project: updated }
    }),

  /**
   * Die Notiz faellt, ihre Fotos bleiben — sie gehoeren danach dem Projekt
   * (dieselbe Teilung wie beim Loeschen eines Geraets, `fotoSlice`). Das Bild
   * vom Schaden ist auch dann noch richtig, wenn der Punkt erledigt und weg ist.
   */
  removeNotiz: (id) =>
    set((state) => {
      const fotos = (state.project.fotos ?? []).map((f) => {
        if (f.zeigtAuf?.notizId !== id) return f
        const { notizId: _weg, ...rest } = f.zeigtAuf
        return Object.keys(rest).length ? { ...f, zeigtAuf: rest } : (({ zeigtAuf: _z, ...ohne }) => ohne)(f)
      })
      const updated = touchProject({
        ...state.project,
        notizen: (state.project.notizen ?? []).filter((n) => n.id !== id),
        fotos,
      })
      scheduleProjectAutosave(updated)
      return { project: updated }
    }),

  /**
   * BCF-Import: gleiche Id ersetzt (derselbe Punkt kam von der Gegenseite
   * zurueck), neue kommen dazu. Fotos ersetzen die bisherigen BCF-
   * Schnappschuesse der Notiz, eigene Fotos bleiben.
   */
  notizenUebernehmen: (neu: Notiz[], fotos: Foto[]) =>
    set((state) => {
      const ids = new Set(neu.map((n) => n.id))
      const byId = new Map(neu.map((n) => [n.id, n]))
      const alt = state.project.notizen ?? []
      const notizen = [...alt.map((n) => byId.get(n.id) ?? n), ...neu.filter((n) => !alt.some((a) => a.id === n.id))]
      const behalten = (state.project.fotos ?? []).filter(
        (f) => !(f.quelle === 'bcf' && f.zeigtAuf?.notizId && ids.has(f.zeigtAuf.notizId)),
      )
      const updated = touchProject({ ...state.project, notizen, fotos: [...behalten, ...fotos] })
      scheduleProjectAutosave(updated)
      return { project: updated, projectVersion: state.projectVersion + 1 }
    }),
})
