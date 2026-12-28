/**
 * #1545 — Verleiher und Mietangaben, nur auf diesem Rechner. Eigener Speicher
 * und nicht das Projekt: Preise und Kontakte sind privat, und die Projektdatei
 * geht an andere. Je Projekt (`metadata.projectId`) eine Zuordnung.
 */
import { create } from 'zustand'
import { STORAGE_KEYS } from '../lib/storageKeys'
import type { MietEingabe, Verleiher } from '../lib/mietanfrage'

export interface MietProjekt {
  tage: number
  zeitraum: string
  eingaben: Record<string, MietEingabe>
}

interface Daten {
  verleiher: Verleiher[]
  projekte: Record<string, MietProjekt>
}

export const LEERES_MIETPROJEKT: MietProjekt = { tage: 1, zeitraum: '', eingaben: {} }

const istObjekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const zahl = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined

/** Gespeichertes lesen; Unlesbares fällt weg, statt den Dialog zu sprengen. */
export const heileMietdaten = (roh: unknown): Daten => {
  const o = istObjekt(roh) ? roh : {}
  const verleiher = (Array.isArray(o.verleiher) ? o.verleiher : [])
    .filter(istObjekt)
    .filter((v) => text(v.id) && text(v.name))
    .map((v) => ({ id: text(v.id), name: text(v.name), ort: text(v.ort), email: text(v.email) }))
  const projekte: Record<string, MietProjekt> = {}
  for (const [id, p] of Object.entries(istObjekt(o.projekte) ? o.projekte : {})) {
    if (!istObjekt(p)) continue
    const eingaben: Record<string, MietEingabe> = {}
    for (const [k, e] of Object.entries(istObjekt(p.eingaben) ? p.eingaben : {})) {
      if (!istObjekt(e)) continue
      const menge = zahl(e.menge)
      const satz = zahl(e.tagessatzCent)
      eingaben[k] = {
        ...(text(e.verleiherId) ? { verleiherId: text(e.verleiherId) } : {}),
        ...(menge !== undefined ? { menge } : {}),
        ...(satz !== undefined ? { tagessatzCent: satz } : {}),
      }
    }
    projekte[id] = { tage: Math.max(1, zahl(p.tage) ?? 1), zeitraum: text(p.zeitraum), eingaben }
  }
  return { verleiher, projekte }
}

const lade = (): Daten => {
  try {
    return heileMietdaten(JSON.parse(localStorage.getItem(STORAGE_KEYS.mietanfrage) ?? 'null'))
  } catch {
    return { verleiher: [], projekte: {} }
  }
}

interface MietStore extends Daten {
  setzeVerleiher: (v: Verleiher) => void
  loescheVerleiher: (id: string) => void
  setzeProjekt: (projektId: string, patch: Partial<MietProjekt>) => void
  setzeEingabe: (projektId: string, key: string, patch: MietEingabe) => void
}

export const useMietanfrageStore = create<MietStore>((set, get) => {
  const speichere = (daten: Partial<Daten>) => {
    set(daten)
    const { verleiher, projekte } = get()
    try {
      localStorage.setItem(STORAGE_KEYS.mietanfrage, JSON.stringify({ verleiher, projekte }))
    } catch {
      /* Speicher voll oder gesperrt: die Eingaben gelten dann bis zum Schließen. */
    }
  }
  const projekt = (id: string) => get().projekte[id] ?? LEERES_MIETPROJEKT
  return {
    ...lade(),
    setzeVerleiher: (v) => {
      const da = get().verleiher.some((x) => x.id === v.id)
      speichere({ verleiher: da ? get().verleiher.map((x) => (x.id === v.id ? v : x)) : [...get().verleiher, v] })
    },
    // Die Zuordnungen bleiben stehen; ohne Verleiher zählen sie als offen.
    loescheVerleiher: (id) => speichere({ verleiher: get().verleiher.filter((v) => v.id !== id) }),
    setzeProjekt: (id, patch) => speichere({ projekte: { ...get().projekte, [id]: { ...projekt(id), ...patch } } }),
    setzeEingabe: (id, key, patch) => {
      const p = projekt(id)
      speichere({
        projekte: { ...get().projekte, [id]: { ...p, eingaben: { ...p.eingaben, [key]: { ...p.eingaben[key], ...patch } } } },
      })
    },
  }
})
