// Free/Pro (#1485): die Saetze zu gesperrten Pro-Funktionen und der leise
// Hinweis unten am Fenster. Die Bauteile dazu stehen in
// components/shared/ProSchloss.tsx.
import { translate } from './i18n'
import { zeigeToast } from './toast'
import { useUiStore } from '../store/uiStore'
import type { ProFunktion } from './lizenz'

type T = (key: string, fallback: string) => string

/** Ein Satz je abgefragter Pro-Funktion: was Pro bringt und was ohne bleibt. */
export const proSatz = (f: ProFunktion, t: T): string => {
  switch (f) {
    case 'projekte-unbegrenzt':
      return t(
        'lizenz.satz.projekte',
        'Creating another new project is part of Pro. Your existing projects stay open, editable and exportable.',
      )
    case 'device-library':
      return t(
        'lizenz.satz.deviceLibrary',
        'The shared device library (devices.zumpelars.de) is part of Pro. The built-in catalogue and your own templates stay available.',
      )
    case 'eigene-racks':
      return t(
        'lizenz.satz.racks',
        'Building your own racks is part of Pro. Racks you already have stay editable.',
      )
    case 'rentman':
      return t('lizenz.satz.rentman', 'The Rentman link is part of Pro. Rentman data in your projects is kept.')
    default:
      return t('lizenz.satz.allgemein', 'This function is part of Pro.')
  }
}

export const oeffneLizenz = (): void => useUiStore.getState().openSettings('lizenz')

/** Kurzer Hinweis unten, wenn jemand eine gesperrte Aktion auslöst (Menü, Tastenkürzel). */
export const zeigeProHinweis = (f: ProFunktion): void => {
  const lang = useUiStore.getState().language
  const t: T = (k, fb) => translate(lang, k, fb)
  zeigeToast(proSatz(f, t), { label: t('lizenz.oeffnen', 'Licence…'), onClick: oeffneLizenz })
}

