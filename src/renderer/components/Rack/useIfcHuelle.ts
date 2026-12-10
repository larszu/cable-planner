/**
 * #1357 — das verknuepfte IFC-Modell lesen (Datei ueber `ifcModel:read`,
 * Huelle im Worker). Eigene Datei, damit `IfcHuelle3D.tsx` nur Komponenten
 * exportiert (Fast Refresh).
 */
import { useEffect, useState } from 'react'
import { cablePlannerApi } from '../../lib/bridge'
import type { IfcHuelle } from '../../lib/ifc/ifcHuelle'
import type { IfcModellAblehnung, IfcModellVerweis } from '../../types/ifcModell'

export type HuellenZustand =
  | { art: 'aus' }
  | { art: 'laedt' }
  | { art: 'fehlt'; reason: IfcModellAblehnung }
  | { art: 'fehler' }
  | { art: 'da'; huelle: IfcHuelle }

/**
 * Eine Huelle je Sitzung im Speicher: das Gebaeude 3D zu schliessen und
 * wieder zu oeffnen liest das Modell nicht neu. Schluessel ist die Datei
 * (Name und Groesse), nicht der Pfad — der wird beim ersten Lesen von
 * absolut auf relativ gestellt, und das ist dasselbe Modell.
 */
let zwischenspeicher: { key: string; laden: Promise<HuellenZustand> } | null = null

export function useIfcHuelle(
  verweis: IfcModellVerweis | undefined,
  projectPath: string | undefined,
  aktiv: boolean,
  onPfadNeu: (v: IfcModellVerweis) => void,
): HuellenZustand {
  const [ergebnis, setErgebnis] = useState<{ key: string; z: HuellenZustand } | null>(null)
  const key = verweis ? `${verweis.datei}\u0000${verweis.bytes}` : ''
  useEffect(() => {
    if (!aktiv || !verweis) return
    let lebt = true
    if (zwischenspeicher?.key !== key) {
      const pfad = verweis.pfad
      const laden = (async (): Promise<HuellenZustand> => {
        const r = await cablePlannerApi.ifcModel.read(projectPath, pfad).catch(() => null)
        if (!r) return { art: 'fehler' }
        if (!r.ok) return { art: 'fehlt', reason: r.reason }
        if (r.verweis.pfad !== pfad) onPfadNeu(r.verweis)
        const { huelleImWorker } = await import('../../lib/ifc/huelleLaden')
        return huelleImWorker(r.daten).then(
          (huelle) => ({ art: 'da', huelle }) as const,
          () => ({ art: 'fehler' }) as const,
        )
      })()
      zwischenspeicher = { key, laden }
      // Fehlt die Datei, wird beim naechsten Oeffnen wieder gesucht.
      void laden.then((z) => {
        if (z.art !== 'da' && zwischenspeicher?.laden === laden) zwischenspeicher = null
      })
    }
    void zwischenspeicher!.laden.then((z) => lebt && setErgebnis({ key, z }))
    return () => {
      lebt = false
    }
    // Neu laden nur bei anderem Modell oder Ein/Aus — nicht, wenn sich der Pfad normalisiert.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, aktiv, projectPath])
  if (!aktiv || !verweis) return { art: 'aus' }
  return ergebnis?.key === key ? ergebnis.z : { art: 'laedt' }
}
