// #1460 — Suche in der Geraeteliste der Strom-Seite. Ohne Katalog-Import: die
// Seite laedt die Bibliothek erst, wenn jemand sucht.
export interface StromGeraet {
  id: string
  name: string
  category?: string
  watts: number
}

/** Treffer fuer eine Sucheingabe (Teilwort, ohne Gross/klein), hoechstens `max`. */
export const sucheStromGeraete = (alle: readonly StromGeraet[], eingabe: string, max = 8): StromGeraet[] => {
  const k = eingabe.trim().toLowerCase()
  if (k.length < 2) return []
  return alle.filter((g) => g.name.toLowerCase().includes(k)).slice(0, max)
}
