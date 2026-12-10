import { create } from 'zustand'
import type { SteckFehler } from '../lib/kartenrahmen'

/**
 * #1393 — der letzte Steckversuch, der nicht ging. Kommt auch vom Canvas
 * (Karte auf den Rahmen-Knoten gezogen), deshalb nicht lokaler State der
 * Slot-Ansicht. Nicht im uiStore: der wird gespeichert, eine Meldung von eben
 * gehoert nicht dazu.
 */
export interface KartenHinweis {
  rahmenId: string
  fehler: SteckFehler
  karte: string
}

export const useKartenHinweis = create<{
  hinweis: KartenHinweis | null
  setze: (h: KartenHinweis | null) => void
}>((set) => ({ hinweis: null, setze: (hinweis) => set({ hinweis }) }))
