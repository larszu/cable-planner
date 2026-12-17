/**
 * Multiviewer-Fenster: Safe-Title und Audiometer schalten (#1457).
 *
 * Reine Logik ohne ATEM-Verbindung, damit sie ohne Hardware testbar ist.
 * Der Schreibweg ist derselbe wie bei der Fensterquelle
 * (setMultiViewerWindowSource): atem-connection, je Fenster.
 */

export type MvWindowFlag = 'safeTitle' | 'audioMeter'

/** Minimaler Ausschnitt von atem-connection's MultiViewerWindowState. */
export interface MvWindowLike {
  supportsSafeArea?: boolean
  supportsVuMeter?: boolean
}

/** Kann dieses Fenster den Schalter anbieten? Fehlendes Fenster: nein. */
export const mvWindowSupports = (
  window: MvWindowLike | undefined | null,
  flag: MvWindowFlag,
): boolean => {
  if (!window) return false
  return flag === 'safeTitle' ? window.supportsSafeArea === true : window.supportsVuMeter === true
}

/** Die zwei atem-connection-Aufrufe, die wir brauchen. */
export interface MvFlagWriter {
  setMultiViewerWindowSafeAreaEnabled(enabled: boolean, mv: number, window: number): Promise<void>
  setMultiViewerWindowVuEnabled(enabled: boolean, mv: number, window: number): Promise<void>
}

/**
 * Schreibt den Schalter. Wirft mit lesbarer Meldung, wenn das Fenster ihn
 * nicht kennt (z. B. ATEM Mini ohne frei belegbaren Multiviewer).
 */
export const writeMvWindowFlag = async (
  atem: MvFlagWriter,
  window: MvWindowLike | undefined | null,
  mvIndex: number,
  windowIndex: number,
  flag: MvWindowFlag,
  enabled: boolean,
): Promise<void> => {
  if (!mvWindowSupports(window, flag)) {
    throw new Error(
      flag === 'safeTitle'
        ? 'Dieses Multiviewer-Fenster kennt keinen Safe-Title-Schalter.'
        : 'Dieses Multiviewer-Fenster kennt keinen Audiometer-Schalter.',
    )
  }
  if (flag === 'safeTitle') {
    await atem.setMultiViewerWindowSafeAreaEnabled(enabled, mvIndex, windowIndex)
  } else {
    await atem.setMultiViewerWindowVuEnabled(enabled, mvIndex, windowIndex)
  }
}
