import { handleNativePro } from './nativeEntitlementIpc.js'
import { credentialsService } from '../services/credentialsService.js'
import { createRentmanApiClient } from '../services/rentmanApiClient.js'

const getClient = async () => {
  const token = await credentialsService.getToken()

  if (!token) {
    throw new Error('No Rentman token configured. Open Settings and add one.')
  }

  return createRentmanApiClient(token)
}

export const registerRentmanIpc = () => {
  handleNativePro('rentman:get-projects', async () => {
    const client = await getClient()
    return client.getProjects()
  })

  handleNativePro('rentman:get-project-equipment', async (_event, projectId: string) => {
    const client = await getClient()
    return client.getProjectEquipment(projectId)
  })

  handleNativePro('rentman:get-equipment', async () => {
    const client = await getClient()
    return client.getEquipment()
  })

  handleNativePro('rentman:get-equipment-folders', async () => {
    const client = await getClient()
    return client.getEquipmentFolders()
  })

  handleNativePro(
    'rentman:add-project-equipment',
    async (_event, projectId: string, equipmentId: string, quantity?: number) => {
      const client = await getClient()
      return client.addProjectEquipment(projectId, equipmentId, quantity ?? 1)
    },
  )

  // v7.9.110 — High-level Export: legt im Rentman-Projekt eine
  // EquipmentGroup namens 'CablePlanner' an (falls noch nicht vorhanden)
  // und fuegt alle items dort ein. Idempotent: mehrfaches Ausfuehren
  // fuegt in dieselbe Gruppe. Failure pro item bricht den Batch NICHT
  // ab — der Renderer sieht im Ergebnis was geklappt hat + was nicht.
  handleNativePro(
    'rentman:export-to-cableplanner-group',
    async (
      _event,
      projectId: string,
      items: Array<{ equipmentId: string; quantity: number }>,
    ) => {
      const client = await getClient()
      return client.exportEquipmentToCablePlannerGroup(projectId, items)
    },
  )

  // Eigener Kanal und nicht Teil des Exports: der Aufruf gleicht das Material
  // des GANZEN Projekts im Lager ab. Die Oberflaeche fragt vorher.
  handleNativePro('rentman:reserve-project', async (_event, projectId: string) => {
    const client = await getClient()
    await client.reserveProjectEquipment(projectId)
    return true
  })

  // 'rentman:add-project-file' ist weg: die Rentman Open API 1.23.0 bietet
  // keinen Datei-Upload (`/files` nur lesend, kein multipart in der ganzen
  // Spezifikation). Der Kanal schickte ein `POST /files` ins Leere.
}
