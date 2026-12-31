import type { CablePlannerProject } from '../types/project'

// Nur die automatisch beim ersten Zeichnen berechneten Wege gehören zur
// auslösenden Änderung. Der Marker bleibt außerhalb der Projektdatei und
// gilt nur für diesen Zustand, auch bei mehreren Canvas-Stores.
export const autoRouteUpdates = new WeakSet<CablePlannerProject>()

// Auch die gemessene Knotengröße ist ein Ergebnis des Zeichnens.
// Manuelle Größenänderungen per updateEquipment bleiben eigene Schritte.
export const measuredSizes = new WeakSet<CablePlannerProject>()
