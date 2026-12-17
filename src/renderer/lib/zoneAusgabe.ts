// #1469 — Eine Zone als PNG, JPG oder PDF ausgeben. Der Ausschnitt ist der
// Rahmen; das PDF bekommt die Patchliste der Zone als Folgeseite, PNG/JPG als CSV daneben. Einstellungen
// (Hintergrund, Raster, Thema) kommen aus denselben Stores wie beim Gesamtplan.

import type { LocationFrame } from '../types/location'
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { exportCanvasToImage } from './exportImage'
import { stampForPlan } from './documentStamp'
import { recordEmission } from './documentLog'
import { exportCanvasToPdf } from './exportPdf'
import { zonenInhalt, zonenPatchZeilen } from './zoneAusrichtung'
import { downloadBlob } from './downloadBlob'
import { toCsv } from './csv'
import { buildExportFilenameWithSuffix } from './exportFilename'

export type ZonenFormat = 'png' | 'jpeg' | 'pdf'

const recordPlanEmission = (): void => {
  void recordEmission(useProjectStore.getState().project, 'plan', useProjectStore.getState().filePath)
}

export const exportZone = async (zone: LocationFrame, format: ZonenFormat): Promise<void> => {
  const { project } = useProjectStore.getState()
  const ui = useUiStore.getState()
  const bereich = { x: zone.x, y: zone.y, width: zone.width, height: zone.height }
  const name = `${project.metadata.name} ${zone.name}`
  const hintergrund = {
    backgroundTheme: ui.canvasTheme,
    bgVariant: ui.bgVariant,
    gridSize: ui.gridSize,
    bgOpacity: ui.bgOpacity,
    customPalette: ui.customPalette,
  }
  if (format === 'pdf') {
    const inhalt = zonenInhalt(zone, project.equipment)
    await exportCanvasToPdf(name, project.metadata, 0.85, {
      ...hintergrund,
      bereich,
      stamp: stampForPlan(project, new Date()),
      patchZeilen: zonenPatchZeilen(inhalt, project.cables, project.equipment),
    })
    recordPlanEmission()
    return
  }
  await exportCanvasToImage(name, format, { ...hintergrund, metadata: project.metadata, bereich })
  // Ein Bild traegt keine Tabelle: die Patchliste der Zone kommt als CSV daneben.
  const [kopf, ...zeilen] = zonenPatchZeilen(zonenInhalt(zone, project.equipment), project.cables, project.equipment)
  if (zeilen.length > 0) {
    downloadBlob(buildExportFilenameWithSuffix(name, 'patchliste', 'csv'), toCsv(kopf, zeilen), 'text/csv')
  }
}
