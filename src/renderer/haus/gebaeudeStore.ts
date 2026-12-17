// ───────────────────────────────────────────────────────────────────────────
// Die Schreibstelle des Gebaeudes — dieselben Aktionen wie der Speicher des
// lz-facility-planners, aber ueber dem Projekt (#1374).
//
// Dort war es ein eigener zustand-Store ueber `localStorage`. Hier liegt das
// Gebaeude in `project.gebaeude`: es reist in der Projektdatei, haengt an
// Rueckgaengig und Autosave und braucht keine zweite Ablage. Die Sichten
// rufen `useGebaeudeStore` wie bisher.
//
// LESEN UND SCHREIBEN SEHEN ZWEI FASSUNGEN. Gelesen wird das Gebaeude MIT den
// Zuordnungen der Plan-Kabel (`gebaeudeMitPlan`) — sonst zeigte die Belegung
// einer Ader nur fremde Plaene. Geschrieben wird die Fassung OHNE sie: die
// Zuordnung steht am Kabel, und eine Abschrift in der Liste waere die zweite
// Wahrheit.
// ───────────────────────────────────────────────────────────────────────────
import { v4 as uuidv4 } from 'uuid'
import { useProjectStore } from '../store/projectStore'
import type { CablePlannerProject } from '../types/project'
import {
  heileGebaeude,
  leeresGebaeude,
  type Anschlusspunkt,
  type Etage,
  type Gebaeude,
  type HausStrecke,
  type Mangel,
  type Raum,
  type Schaltstelle,
  type Steuerklinke,
  type StreckenAder,
  type Stromkreis,
  type Trasse,
  type Verteilung,
} from './modell'
import { mangelMelden } from './vertrag'
import {
  aderAnlegen,
  aderUmbenennen,
  etageEntfernen,
  etageVerschieben,
  type PflegeErgebnis,
} from './pflege'
import type { Uebersetzen } from './quelle'
import { gebaeudeMitPlan, leseFacilityDatei } from './uebernahme'

/** Solange das Projekt kein Gebaeude traegt. EIN Objekt, damit Selektoren stabil bleiben. */
const LEER: Gebaeude = leeresGebaeude('haus-1', 'Building')

const gespeichert = (): Gebaeude => useProjectStore.getState().project.gebaeude ?? LEER

/** Die Lese-Fassung; je Projektstand einmal gerechnet. */
let merk: { gebaeude: Gebaeude | undefined; cables: CablePlannerProject['cables']; ergebnis: Gebaeude } | undefined
const gelesen = (project: Pick<CablePlannerProject, 'gebaeude' | 'cables'>): Gebaeude => {
  if (merk && merk.gebaeude === project.gebaeude && merk.cables === project.cables) return merk.ergebnis
  const ergebnis = gebaeudeMitPlan(project.gebaeude ?? LEER, project.cables)
  merk = { gebaeude: project.gebaeude, cables: project.cables, ergebnis }
  return ergebnis
}

const set = (fn: (s: GebaeudeState) => Partial<GebaeudeState>): void => {
  const teil = fn({ gebaeude: gespeichert(), ...AKTIONEN })
  if (teil.gebaeude) useProjectStore.getState().setGebaeude(teil.gebaeude)
}
const get = (): Pick<GebaeudeState, 'gebaeude'> => ({ gebaeude: gespeichert() })

interface GebaeudeState {
  gebaeude: Gebaeude
  etageAnlegen: (e: Omit<Etage, 'id'>) => string
  etageAendern: (id: string, patch: Partial<Omit<Etage, 'id'>>) => void
  etageVerschieben: (id: string, richtung: -1 | 1) => void
  /** Gibt den Grund zurueck, wenn noch Raeume auf der Etage stehen. */
  etageEntfernen: (id: string, t?: Uebersetzen) => string | undefined
  raumAnlegen: (r: Omit<Raum, 'id'>) => string
  raumAendern: (id: string, patch: Partial<Omit<Raum, 'id'>>) => void
  streckeAnlegen: (s: Omit<HausStrecke, 'id'>) => string
  streckeAendern: (id: string, patch: Partial<Omit<HausStrecke, 'id' | 'adern'>>) => void
  /** Gibt den Grund zurueck, wenn die Bezeichnung leer oder schon vergeben ist. */
  aderAnlegen: (streckeId: string, ader: StreckenAder, t?: Uebersetzen) => string | undefined
  /**
   * Wie `aderAnlegen`; Zuordnungen auf die Ader ziehen mit (`pflege.ts`).
   * Adern werden ueber ihre STELLE angesprochen — ein eingelesener Name kann
   * doppelt vorkommen.
   */
  aderUmbenennen: (streckeId: string, stelle: number, neu: string, t?: Uebersetzen) => string | undefined
  aderAendern: (streckeId: string, stelle: number, patch: Partial<Omit<StreckenAder, 'nr'>>) => void
  aderEntfernen: (streckeId: string, stelle: number) => void
  punktAnlegen: (p: Omit<Anschlusspunkt, 'id'>) => string
  punktAendern: (id: string, patch: Partial<Omit<Anschlusspunkt, 'id'>>) => void
  kreisAnlegen: (k: Omit<Stromkreis, 'id'>) => string
  kreisAendern: (id: string, patch: Partial<Omit<Stromkreis, 'id'>>) => void
  verteilungAnlegen: (v: Omit<Verteilung, 'id'>) => string
  verteilungAendern: (id: string, patch: Partial<Omit<Verteilung, 'id'>>) => void
  klinkeAnlegen: (k: Omit<Steuerklinke, 'id'>) => string
  trasseAnlegen: (t: Omit<Trasse, 'id'>) => string
  schaltstelleAnlegen: (s: Omit<Schaltstelle, 'id'>) => string
  schaltstelleAendern: (id: string, patch: Partial<Omit<Schaltstelle, 'id'>>) => void
  /** Der eine Rueckweg. Gibt den Grund zurueck, wenn die Meldung abgelehnt wird. */
  mangelEintragen: (m: Omit<Mangel, 'id'>, t?: Uebersetzen) => string | undefined
  entfernen: (id: string) => void
  /**
   * Ein eingelesenes Gebaeude uebernehmen (Issue #2).
   *
   * ERSETZT, und zwar ganz. Ein Zusammenfuehren zweier Gebaeude waere die
   * naheliegende Bequemlichkeit und die falsche: zwei Haeuser haben
   * unabhaengig vergebene Ids, und ein `p1` von hier ist nicht das `p1` von
   * dort. Wer sie mischt, bekommt eine Dose mit der Absicherung einer
   * anderen — an dieser Zahl plant jemand eine Last.
   */
  gebaeudeSetzen: (g: Gebaeude) => void
}

const mit = (
  set: (fn: (s: GebaeudeState) => Partial<GebaeudeState>) => void,
  aendern: (g: Gebaeude) => Gebaeude,
) =>
  set((s) => {
    const neu = aendern(s.gebaeude)
    return { gebaeude: neu }
  })

/** Ein Pflege-Schritt, der abgelehnt werden kann: uebernehmen oder den Grund zurueckgeben. */
const pflegen = (
  set: (fn: (s: GebaeudeState) => Partial<GebaeudeState>) => void,
  ergebnis: PflegeErgebnis,
): string | undefined => {
  if (!ergebnis.ok) return ergebnis.grund
  mit(set, () => ergebnis.gebaeude)
  return undefined
}

/** Eine Aenderung an EINER Strecke. */
const anStrecke = (g: Gebaeude, id: string, aendern: (s: HausStrecke) => HausStrecke): Gebaeude => ({
  ...g,
  strecken: g.strecken.map((s) => (s.id === id ? aendern(s) : s)),
})

const AKTIONEN: Omit<GebaeudeState, 'gebaeude'> = {
  gebaeudeSetzen: (g) => set(() => ({ gebaeude: heileGebaeude(g) })),

  etageAnlegen: (e) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, etagen: [...g.etagen, { ...e, id }] }))
    return id
  },
  etageAendern: (id, patch) =>
    mit(set, (g) => ({
      ...g,
      etagen: g.etagen.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    })),
  etageVerschieben: (id, richtung) => mit(set, (g) => etageVerschieben(g, id, richtung)),
  etageEntfernen: (id, t) => pflegen(set, etageEntfernen(get().gebaeude, id, t)),

  raumAnlegen: (r) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, raeume: [...g.raeume, { ...r, id }] }))
    return id
  },
  raumAendern: (id, patch) =>
    mit(set, (g) => ({
      ...g,
      raeume: g.raeume.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    })),
  punktAnlegen: (p) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, punkte: [...g.punkte, { ...p, id }] }))
    return id
  },
  punktAendern: (id, patch) =>
    mit(set, (g) => ({
      ...g,
      punkte: g.punkte.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    })),
  streckeAnlegen: (st) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, strecken: [...g.strecken, { ...st, id }] }))
    return id
  },
  streckeAendern: (id, patch) => mit(set, (g) => anStrecke(g, id, (s) => ({ ...s, ...patch }))),
  aderAnlegen: (streckeId, ader, t) => pflegen(set, aderAnlegen(get().gebaeude, streckeId, ader, t)),
  aderUmbenennen: (streckeId, stelle, neu, t) => {
    const adern = get().gebaeude.strecken.find((s) => s.id === streckeId)?.adern ?? []
    // Dieselbe Bedingung wie in `pflege.aderUmbenennen`: tragen zwei Adern
    // den alten Namen, ist nicht entscheidbar, welche gemeint war.
    const alt = adern.filter((a) => a.nr === adern[stelle]?.nr).length === 1 ? adern[stelle]?.nr : undefined
    const grund = pflegen(set, aderUmbenennen(get().gebaeude, streckeId, stelle, neu, t))
    // Die Kabel des Plans nennen die Ader beim Namen — sie ziehen mit, sonst
    // zeigten sie nach dem Umbenennen auf eine Ader, die es nicht mehr gibt.
    const neuNr = get().gebaeude.strecken.find((s) => s.id === streckeId)?.adern?.[stelle]?.nr
    if (grund === undefined && alt !== undefined && neuNr !== undefined && neuNr !== alt) {
      const { project, updateCable } = useProjectStore.getState()
      for (const c of project.cables) {
        if (c.hausStreckeId === streckeId && c.hausAder?.trim() === alt) updateCable(c.id, { hausAder: neuNr })
      }
    }
    return grund
  },
  aderAendern: (streckeId, stelle, patch) =>
    mit(set, (g) =>
      anStrecke(g, streckeId, (s) => ({
        ...s,
        adern: (s.adern ?? []).map((a, i) => (i === stelle ? { ...a, ...patch } : a)),
      })),
    ),
  // Die letzte Ader entfernt heisst: die Strecke ist nicht mehr beschrieben.
  // Eine leere Liste stuende sonst fuer „fuehrt nichts", und das sagt niemand,
  // der eine fest verlegte Leitung eintraegt. Zuordnungen auf die entfernte
  // Ader bleiben stehen und erscheinen als unbekannte Ader — sie sind eine
  // Erklaerung des Plans und nicht dieses Werkzeugs, das sie loeschen duerfte.
  aderEntfernen: (streckeId, stelle) =>
    mit(set, (g) =>
      anStrecke(g, streckeId, (s) => {
        const { adern, ...ohne } = s
        const rest = (adern ?? []).filter((_, i) => i !== stelle)
        return rest.length > 0 ? { ...ohne, adern: rest } : ohne
      }),
    ),
  kreisAnlegen: (k) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, stromkreise: [...g.stromkreise, { ...k, id }] }))
    return id
  },
  // Ein leeres Feld faellt weg (wie bei `verteilungAendern`).
  kreisAendern: (id, patch) =>
    mit(set, (g) => ({
      ...g,
      stromkreise: g.stromkreise.map((k) => {
        if (k.id !== id) return k
        const neu: Record<string, unknown> = { ...k, ...patch }
        for (const [key, w] of Object.entries(neu)) if (w === undefined || w === '') delete neu[key]
        return neu as unknown as Stromkreis
      }),
    })),
  verteilungAnlegen: (v) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, verteilungen: [...g.verteilungen, { ...v, id }] }))
    return id
  },
  // Ein leeres Feld heisst „nicht angegeben" und faellt deshalb WEG, statt als
  // `undefined` oder leere Zeichenkette in der Datei zu stehen.
  verteilungAendern: (id, patch) =>
    mit(set, (g) => ({
      ...g,
      verteilungen: g.verteilungen.map((v) => {
        if (v.id !== id) return v
        const neu: Record<string, unknown> = { ...v, ...patch }
        for (const [k, w] of Object.entries(neu)) if (w === undefined || w === '') delete neu[k]
        return neu as unknown as Verteilung
      }),
    })),
  klinkeAnlegen: (k) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, klinken: [...g.klinken, { ...k, id }] }))
    return id
  },
  trasseAnlegen: (t) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, trassen: [...(g.trassen ?? []), { ...t, id }] }))
    return id
  },
  schaltstelleAnlegen: (st) => {
    const id = uuidv4()
    mit(set, (g) => ({ ...g, schaltstellen: [...(g.schaltstellen ?? []), { ...st, id }] }))
    return id
  },
  schaltstelleAendern: (id, patch) =>
    mit(set, (g) => ({
      ...g,
      schaltstellen: (g.schaltstellen ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)),
    })),

  mangelEintragen: (m, t) => {
    // Der Uebersetzer geht DURCH den Store an den Vertrag. Ohne ihn liefert
    // `mangelMelden` die englische Quelle — das ist die Rueckfallebene und
    // kein Platzhalter.
    const ergebnis = mangelMelden(get().gebaeude, { ...m, id: uuidv4() }, t)
    if (!ergebnis.ok) return ergebnis.grund
    mit(set, () => ergebnis.gebaeude)
    return undefined
  },

  entfernen: (id) =>
    mit(set, (g) => ({
      ...g,
      raeume: g.raeume.filter((x) => x.id !== id),
      punkte: g.punkte.filter((x) => x.id !== id),
      stromkreise: g.stromkreise.filter((x) => x.id !== id),
      verteilungen: g.verteilungen.filter((x) => x.id !== id),
      klinken: g.klinken.filter((x) => x.id !== id),
      strecken: g.strecken.filter((x) => x.id !== id),
      trassen: (g.trassen ?? []).filter((x) => x.id !== id),
      schaltstellen: (g.schaltstellen ?? []).filter((x) => x.id !== id),
      maengel: g.maengel.filter((x) => x.id !== id),
    })),
}

/**
 * Der Zugriff der Sichten — dieselbe Form wie ein zustand-Hook, damit die
 * portierten Sichten unveraendert bleiben. Ein Selektor waehlt ein Feld
 * (`s.gebaeude`, `s.punktAnlegen`); beides ist je Projektstand stabil.
 */
export const useGebaeudeStore = Object.assign(
  <T>(waehle: (s: GebaeudeState) => T): T =>
    useProjectStore((p) => waehle({ gebaeude: gelesen(p.project), ...AKTIONEN })),
  {
    getState: (): GebaeudeState => ({
      gebaeude: gelesen(useProjectStore.getState().project),
      ...AKTIONEN,
    }),
  },
)

/**
 * Eine `.avfacility`-Datei ins Projekt uebernehmen — das ganze Gebaeude, und
 * die Zuordnungen auf Kabel dieses Plans an die Kabel. `false`, wenn es keine
 * solche Datei ist oder sie neuer ist als dieser Leser; dann aendert sich
 * nichts.
 */
export const gebaeudeEinlesen = (json: string, quelle: string): boolean => {
  const { project, setGebaeude, updateCable } = useProjectStore.getState()
  const uebernahme = leseFacilityDatei(json, project.cables)
  if (!uebernahme) return false
  setGebaeude(uebernahme.gebaeude, quelle)
  for (const z of uebernahme.kabelZuordnungen) {
    updateCable(z.kabelId, { hausStreckeId: z.hausStreckeId, ...(z.hausAder ? { hausAder: z.hausAder } : {}) })
  }
  return true
}
