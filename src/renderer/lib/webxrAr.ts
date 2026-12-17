// ───────────────────────────────────────────────────────────────────────────
// WebXR-AR vor Ort (#1358, #1411): Erkennung und Start einer `immersive-ar`-
// Sitzung. WebXR-AR laeuft auf Android/Chrome, nicht in Safari auf dem iPad;
// der Nutzer bekommt in beiden Faellen einen Satz, kein Fehlerfenster.
//
// Nimmt das `navigator`-Objekt als Parameter, damit alles ohne Geraet mit
// Attrappen pruefbar ist (tests/webxrAr.test.ts). Es kommen keine Typen aus
// dem WebXR-Paket; nur die Teile, die gebraucht werden.
// ───────────────────────────────────────────────────────────────────────────
export interface XrSitzungLike {
  end(): Promise<void>
  addEventListener?(typ: 'end', f: () => void): void
}

export interface XrSystemLike {
  isSessionSupported(modus: string): Promise<boolean>
  requestSession(modus: string, init?: { requiredFeatures?: string[]; optionalFeatures?: string[] }): Promise<XrSitzungLike>
}

export type ArStatus = 'bereit' | 'kein-webxr' | 'ohne-ar'

/** Kann dieses Geraet AR im Browser? Wirft nie. */
export async function arStatus(nav: { xr?: XrSystemLike | undefined }): Promise<ArStatus> {
  if (!nav.xr) return 'kein-webxr'
  try {
    return (await nav.xr.isSessionSupported('immersive-ar')) ? 'bereit' : 'ohne-ar'
  } catch {
    return 'ohne-ar'
  }
}

export interface ArStartErgebnis {
  sitzung?: XrSitzungLike
  status: ArStatus | 'abgelehnt'
}

/** Sitzung starten (muss aus einer Nutzergeste kommen). Ohne Support oder bei Ablehnung steht der Grund im Status. */
export async function arStarten(nav: { xr?: XrSystemLike | undefined }, beiEnde?: () => void): Promise<ArStartErgebnis> {
  const status = await arStatus(nav)
  if (status !== 'bereit' || !nav.xr) return { status }
  try {
    const sitzung = await nav.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['local-floor', 'dom-overlay'],
    })
    if (beiEnde) sitzung.addEventListener?.('end', beiEnde)
    return { sitzung, status: 'bereit' }
  } catch {
    return { status: 'abgelehnt' }
  }
}
