// ───────────────────────────────────────────────────────────────────────────
// AR vor Ort (#1358, #1411): Einpassen ueber zwei bekannte Punkte. Der Nutzer
// tippt im Raum zwei Stellen an (z. B. zwei Raumecken), die im Modell bekannt
// sind; daraus folgen Drehung um die Hochachse, Massstab und Verschiebung,
// mit denen die Modellszene ueber das Kamerabild gelegt wird.
//
// REIN, ohne WebXR: die Rechnung ist ohne Geraet pruefbar. Die Hoehe bleibt
// bei den Fundamenten (Bodenhoehe) aus Punkt A; gekippt wird nicht.
// Koordinaten: x nach rechts, y oben, z in die Tiefe (wie `zoomSicht`/glTF).
// ───────────────────────────────────────────────────────────────────────────
export type P3 = [number, number, number]

export interface Einpassung {
  /** Drehung um die Hochachse (Modell -> Welt), im Bogenmass. */
  drehungRad: number
  /** Welt-Meter je Modell-Meter; 1 heisst: kein Unterschied. */
  massstab: number
  /** Verschiebung nach Drehung und Massstab. */
  verschiebung: P3
  /** Abweichung des Massstabs von 1 in Prozent; gross = falsche Punkte angetippt. */
  massstabAbweichungProzent: number
}

export class EinpassFehler extends Error {}

/** Aus zwei Punktpaaren (Modell und Welt) die Einpassung; Punkte zu nah beieinander werfen. */
export function zweiPunkte(modell: [P3, P3], welt: [P3, P3]): Einpassung {
  const mx = modell[1][0] - modell[0][0]
  const mz = modell[1][2] - modell[0][2]
  const wx = welt[1][0] - welt[0][0]
  const wz = welt[1][2] - welt[0][2]
  const ml = Math.hypot(mx, mz)
  const wl = Math.hypot(wx, wz)
  if (ml < 0.1 || wl < 0.1) throw new EinpassFehler('Die beiden Punkte liegen zu nah beieinander.')
  const drehungRad = Math.atan2(mz, mx) - Math.atan2(wz, wx)
  const massstab = wl / ml
  const c = Math.cos(drehungRad) * massstab
  const s = Math.sin(drehungRad) * massstab
  // Drehung um y: x' = c*x + s*z ; z' = -s*x + c*z (rechtshaendig, y oben).
  const a = modell[0]
  const verschiebung: P3 = [welt[0][0] - (c * a[0] + s * a[2]), welt[0][1] - a[1] * massstab, welt[0][2] - (-s * a[0] + c * a[2])]
  return { drehungRad, massstab, verschiebung, massstabAbweichungProzent: Math.abs(massstab - 1) * 100 }
}

/** Einen Modellpunkt in die Welt legen. */
export function inWelt(e: Einpassung, p: P3): P3 {
  const c = Math.cos(e.drehungRad) * e.massstab
  const s = Math.sin(e.drehungRad) * e.massstab
  return [c * p[0] + s * p[2] + e.verschiebung[0], p[1] * e.massstab + e.verschiebung[1], -s * p[0] + c * p[2] + e.verschiebung[2]]
}
