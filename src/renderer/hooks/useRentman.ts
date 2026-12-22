import { useCallback } from 'react'
import { cablePlannerApi } from '../lib/bridge'

export const useRentman = () => {
  const loadProjects = useCallback(() => cablePlannerApi.rentman.getProjects(), [])
  const loadProjectEquipment = useCallback(
    (projectId: string) => cablePlannerApi.rentman.getProjectEquipment(projectId),
    [],
  )
  const loadFolders = useCallback(() => cablePlannerApi.rentman.getEquipmentFolders(), [])
  const loadEquipment = useCallback(() => cablePlannerApi.rentman.getEquipment(), [])
  const addProjectEquipment = useCallback(
    (projectId: string, equipmentId: string, quantity: number = 1) =>
      cablePlannerApi.rentman.addProjectEquipment(projectId, equipmentId, quantity),
    [],
  )
  /**
   * Der Export: Material in die Gruppe `CablePlanner` des Rentman-Projekts,
   * angelegt falls noch nicht vorhanden, und anschliessend im Lager
   * reserviert (`:reserveEquipment` -- Hinzufuegen allein reserviert laut
   * Rentman-Spezifikation nicht). Der Weg fuer alles, was der Cable Planner
   * nach Rentman schiebt; `addProjectEquipment` laeuft intern darueber.
   *
   * `addProjectFile` gibt es hier nicht mehr: die Rentman-API bietet keinen
   * Datei-Upload an (Open API 1.23.0, `/files` nur lesend).
   */
  const exportToCablePlannerGroup = useCallback(
    (
      projectId: string,
      items: Array<{ equipmentId: string; quantity: number }>,
    ) => cablePlannerApi.rentman.exportToCablePlannerGroup(projectId, items),
    [],
  )
  return {
    loadProjects,
    loadProjectEquipment,
    loadFolders,
    loadEquipment,
    addProjectEquipment,
    exportToCablePlannerGroup,
  }
}
