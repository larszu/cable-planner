import type { Edge } from 'reactflow'

/**
 * #1317 — In ReactFlow liegen Kanten in einer Ebene UNTER den Knoten. Am
 * Kabelende sitzt deshalb der Port-Griff des Geraets ueber dem Umsteck-Griff
 * des Kabels, und ein Druck dort beginnt ein neues Kabel, statt das Ende
 * umzustecken. Das ausgewaehlte Kabel wird darum ueber die Geraete (z 0)
 * gehoben — unter die Fotomarken (z 1000), die nichts verdecken soll.
 */
export const AUSGEWAEHLTES_KABEL_Z = 999

/** Nur das eine Kanten-Objekt wird ersetzt; alle anderen behalten ihre
 *  Identitaet und rendern nicht neu. */
export const hebeAusgewaehltesKabel = (kanten: Edge[], kabelId: string | undefined): Edge[] =>
  kabelId ? kanten.map((e) => (e.id === kabelId ? { ...e, zIndex: AUSGEWAEHLTES_KABEL_Z } : e)) : kanten
