import { useShallow } from 'zustand/react/shallow'
import { drawingCheckInput } from '../lib/drawingChecks'
import { useProjectStore } from './projectStore'

/** Die Eingabe des Plan-Checks; neue Referenz nur, wenn sich ein gelesenes Feld aendert. */
export const usePlanCheckInput = () => useProjectStore(useShallow((s) => drawingCheckInput(s.project)))
