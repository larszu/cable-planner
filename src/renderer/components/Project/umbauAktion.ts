import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'

/**
 * #1382 — „Soll-Stand anlegen“ für den Plan oder einen Raum. Läuft schon ein
 * Umbau, öffnet derselbe Eintrag dessen Umbauliste statt still nichts zu tun.
 */
export const sollStandAnlegen = (locationId?: string): void => {
  const store = useProjectStore.getState()
  if (store.project.umbau) {
    useUiStore.getState().openUmbauListe()
    return
  }
  store.startUmbau(locationId)
}
