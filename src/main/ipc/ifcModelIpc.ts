/**
 * `ifcModel:*` — das verknuepfte IFC-Modell fuer die Huelle im Gebaeude 3D
 * (#1357). Der Renderer schickt nur Zeichenketten; jede Pfadentscheidung
 * faellt in `services/ifcModelStore.ts`.
 */
import { ipcMain } from 'electron'
import { linkModel, packModel, readModel } from '../services/ifcModelStore.js'

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined)

export const registerIfcModelIpc = () => {
  ipcMain.handle('ifcModel:link', async (_event, projectPath: unknown, absPath: unknown) => {
    const abs = str(absPath)
    return abs ? linkModel(str(projectPath), abs) : { ok: false, reason: 'missing' }
  })
  ipcMain.handle('ifcModel:read', async (_event, projectPath: unknown, pfad: unknown) => {
    const p = str(pfad)
    return p ? readModel(str(projectPath), p) : { ok: false, reason: 'missing' }
  })
  ipcMain.handle('ifcModel:pack', async (_event, projectPath: unknown, pfad: unknown) => {
    const p = str(pfad)
    return p ? packModel(str(projectPath), p, new Date().toISOString()) : { ok: false, reason: 'missing' }
  })
}
