// ───────────────────────────────────────────────────────────────────────────
// Stabwerkskoeloeser (Epic #1404, Welle 3 = #1408). REIN, eigener Code
// (direkte Steifigkeitsmethode, 6 Freiheitsgrade je Knoten), keine Fremdbibliothek.
//
// Koordinaten: x, y waagerecht, z nach oben (Meter); Kraefte in N, Momente in
// Nm, Verschiebungen in m. Theorie 1. Ordnung, linear-elastisch.
//
// Staebe: raeumlicher Balken (Euler-Bernoulli). Zugstaebe (`nurZug`) tragen
// nur Zug (Ketten): ein Stab mit Druck faellt aus der Rechnung und der Lauf
// wird wiederholt („Hoist slack"); `vorspannM` ist ein Laengenfehler (positiv:
// zu kurz), der den Stab erst nach dieser Verschiebung zum Tragen bringt.
//
// ERGEBNISSE SIND RICHTWERTE, KEINE FREIGABE.
// ───────────────────────────────────────────────────────────────────────────

export interface SKnoten {
  id: string
  x: number
  y: number
  z: number
  /** Gesperrte Freiheitsgrade [ux, uy, uz, rx, ry, rz]. */
  fest?: [boolean, boolean, boolean, boolean, boolean, boolean]
}

export interface SStab {
  id: string
  von: string
  nach: string
  /** Elastizitaetsmodul in N/m2. */
  e: number
  /** Schubmodul in N/m2 (Torsion). */
  g?: number
  /** Querschnittsflaeche in m2. */
  a: number
  /** Flaechentraegheitsmoment um die lokale y-/z-Achse in m4. */
  iy: number
  iz: number
  /** Torsionstraegheit in m4. */
  j?: number
  /** Nur Zug (Kette). Dann zaehlen nur a und e; Biegung wird nicht angesetzt. */
  nurZug?: boolean
  /** Fehler der Stablaenge in m: positiv = zu kurz (Kette hebt erst nach diesem Weg an). */
  vorspannM?: number
}

export interface SLast {
  knoten: string
  /** Kraft in N und Moment in Nm je Achse; Schwerkraft ist fz < 0. */
  fx?: number
  fy?: number
  fz?: number
  mx?: number
  my?: number
  mz?: number
}

export interface SModell {
  knoten: SKnoten[]
  staebe: SStab[]
  lasten: SLast[]
}

export interface SErgebnis {
  /** Verschiebungen je Knoten [ux, uy, uz, rx, ry, rz]. */
  verschiebung: Map<string, number[]>
  /** Auflagerreaktionen (nur an gesperrten Freiheitsgraden), Kraefte N / Momente Nm. */
  reaktion: Map<string, number[]>
  /** Normalkraft je Zugstab in N (positiv = Zug); 0 fuer ausgefallene Staebe. */
  zugkraft: Map<string, number>
  /** Zugstaebe, die in der Rechnung ausfielen (Druck/Schlaffheit). */
  ausgefallen: string[]
  iterationen: number
  /** Gleichgewichtsrest (Summe der Reaktionen + Lasten), N: Rechenkontrolle. */
  gleichgewichtsRest: number
}

export const G_ERDE = 9.80665

type Mat = number[][]

function loese(a: Mat, b: number[]): number[] {
  const n = b.length
  const m = a.map((r, i) => [...r, b[i]!])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r
    if (Math.abs(m[p]![c]!) < 1e-12) throw new Error('Stabwerk ist verschieblich (singuläre Steifigkeit)')
    ;[m[c], m[p]] = [m[p]!, m[c]!]
    for (let r = c + 1; r < n; r++) {
      const fk = m[r]![c]! / m[c]![c]!
      if (fk === 0) continue
      for (let k = c; k <= n; k++) m[r]![k]! -= fk * m[c]![k]!
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r]![n]!
    for (let k = r + 1; k < n; k++) s -= m[r]![k]! * x[k]!
    x[r] = s / m[r]![r]!
  }
  return x
}

/** Lokale 12x12-Steifigkeit eines raeumlichen Balkens. */
export function balkenSteifigkeit(L: number, e: number, g: number, a: number, iy: number, iz: number, j: number): Mat {
  const k: Mat = Array.from({ length: 12 }, () => new Array<number>(12).fill(0))
  const set = (i: number, jj: number, v: number) => { k[i]![jj] = v; k[jj]![i] = v }
  const EA = (e * a) / L
  set(0, 0, EA); set(6, 6, EA); set(0, 6, -EA)
  const GJ = (g * j) / L
  set(3, 3, GJ); set(9, 9, GJ); set(3, 9, -GJ)
  // Biegung in der lokalen x-z-Ebene (um y, mit iy): Durchbiegung w (uz), Drehung ry
  const a1 = (12 * e * iy) / L ** 3, a2 = (6 * e * iy) / L ** 2, a3 = (4 * e * iy) / L, a4 = (2 * e * iy) / L
  set(2, 2, a1); set(8, 8, a1); set(2, 8, -a1)
  set(2, 4, -a2); set(2, 10, -a2); set(8, 4, a2); set(8, 10, a2)
  set(4, 4, a3); set(10, 10, a3); set(4, 10, a4)
  // Biegung in der lokalen x-y-Ebene (um z, mit iz): v (uy), Drehung rz
  const b1 = (12 * e * iz) / L ** 3, b2 = (6 * e * iz) / L ** 2, b3 = (4 * e * iz) / L, b4 = (2 * e * iz) / L
  set(1, 1, b1); set(7, 7, b1); set(1, 7, -b1)
  set(1, 5, b2); set(1, 11, b2); set(7, 5, -b2); set(7, 11, -b2)
  set(5, 5, b3); set(11, 11, b3); set(5, 11, b4)
  return k
}

/** 3x3-Drehung global -> lokal (x entlang des Stabes; z nach oben, ausser bei senkrechten Staeben). */
function drehung(dx: number, dy: number, dz: number): number[][] {
  const L = Math.hypot(dx, dy, dz)
  const ex = [dx / L, dy / L, dz / L]
  const hilf = Math.abs(ex[2]!) > 0.999 ? [1, 0, 0] : [0, 0, 1]
  const kreuz = (u: number[], v: number[]) => [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
  const ey0 = kreuz(hilf, ex)
  const ln = Math.hypot(ey0[0]!, ey0[1]!, ey0[2]!)
  const ey = ey0.map((v) => v / ln)
  const ez = kreuz(ex, ey)
  return [ex, ey, ez]
}

const FG = (i: number, id: string, idx: Map<string, number>) => idx.get(id)! * 6 + i

export function loeseStabwerk(modell: SModell, maxIter = 50): SErgebnis {
  const idx = new Map(modell.knoten.map((k, i) => [k.id, i]))
  const n = modell.knoten.length * 6
  const knoten = new Map(modell.knoten.map((k) => [k.id, k]))
  const ausfall = new Set<string>()
  const lastV = new Array<number>(n).fill(0)
  for (const l of modell.lasten) {
    const b = FG(0, l.knoten, idx)
    ;[l.fx, l.fy, l.fz, l.mx, l.my, l.mz].forEach((v, i) => { lastV[b + i]! += v ?? 0 })
  }
  const fest = new Array<boolean>(n).fill(false)
  for (const k of modell.knoten) k.fest?.forEach((v, i) => { if (v) fest[FG(i, k.id, idx)] = true })

  let u = new Array<number>(n).fill(0)
  let iter = 0
  for (; iter < maxIter; iter++) {
    const K: Mat = Array.from({ length: n }, () => new Array<number>(n).fill(0))
    const f = [...lastV]
    for (const s of modell.staebe) {
      const p = knoten.get(s.von)!
      const q = knoten.get(s.nach)!
      const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z
      const L = Math.hypot(dx, dy, dz)
      if (L < 1e-9) throw new Error(`Stab ${s.id} hat die Länge 0`)
      const R = drehung(dx, dy, dz)
      const dofs = [...Array.from({ length: 6 }, (_, i) => FG(i, s.von, idx)), ...Array.from({ length: 6 }, (_, i) => FG(i, s.nach, idx))]
      if (s.nurZug) {
        if (ausfall.has(s.id)) continue
        const kk = (s.e * s.a) / L
        const ex = R[0]!
        // Zugkraft N = k * (Dehnung + Fehler); der Fehler wirkt als Ersatzlast.
        for (let i = 0; i < 3; i++) for (let j2 = 0; j2 < 3; j2++) {
          const v = kk * ex[i]! * ex[j2]!
          K[dofs[i]!]![dofs[j2]!]! += v; K[dofs[i + 6]!]![dofs[j2 + 6]!]! += v
          K[dofs[i]!]![dofs[j2 + 6]!]! -= v; K[dofs[i + 6]!]![dofs[j2]!]! -= v
        }
        // Vorspann (zu kurz): Ersatzkraft N0 = -k*vorspann (Zug-Vorspannung in der Kette)
        const v0 = s.vorspannM ?? 0
        if (v0 !== 0) for (let i = 0; i < 3; i++) { f[dofs[i]!]! += kk * v0 * ex[i]!; f[dofs[i + 6]!]! -= kk * v0 * ex[i]! }
        continue
      }
      const kl = balkenSteifigkeit(L, s.e, s.g ?? s.e / 2.6, s.a, s.iy, s.iz, s.j ?? s.iy + s.iz)
      // T (12x12): Blockdiagonal aus R
      const T: Mat = Array.from({ length: 12 }, () => new Array<number>(12).fill(0))
      for (let b = 0; b < 4; b++) for (let i = 0; i < 3; i++) for (let j2 = 0; j2 < 3; j2++) T[b * 3 + i]![b * 3 + j2] = R[i]![j2]!
      // Kg = T^T kl T
      const tmp: Mat = Array.from({ length: 12 }, () => new Array<number>(12).fill(0))
      for (let i = 0; i < 12; i++) for (let j2 = 0; j2 < 12; j2++) { let sum = 0; for (let m = 0; m < 12; m++) sum += kl[i]![m]! * T[m]![j2]!; tmp[i]![j2] = sum }
      for (let i = 0; i < 12; i++) for (let j2 = 0; j2 < 12; j2++) { let sum = 0; for (let m = 0; m < 12; m++) sum += T[m]![i]! * tmp[m]![j2]!; K[dofs[i]!]![dofs[j2]!]! += sum }
    }
    const frei = [...Array(n).keys()].filter((i) => !fest[i])
    const Kff = frei.map((i) => frei.map((j) => K[i]![j]!))
    const uf = loese(Kff, frei.map((i) => f[i]!))
    u = new Array<number>(n).fill(0)
    frei.forEach((i, k) => { u[i] = uf[k]! })
    // Zugstaebe pruefen: Druck -> ausfallen lassen; vorher ausgefallene mit Zug -> wieder rein
    let geaendert = false
    for (const s of modell.staebe) {
      if (!s.nurZug) continue
      const N = zugkraftVon(s, knoten, idx, u)
      if (!ausfall.has(s.id) && N < -1e-9) { ausfall.add(s.id); geaendert = true }
      else if (ausfall.has(s.id) && N > 1e-9) { ausfall.delete(s.id); geaendert = true }
    }
    if (!geaendert) { iter++; break }
  }

  // Reaktionen: R = K u - f an gesperrten Freiheitsgraden (K der letzten Iteration neu aufbauen)
  const reaktion = new Map<string, number[]>()
  const zugkraft = new Map<string, number>()
  for (const s of modell.staebe) if (s.nurZug) zugkraft.set(s.id, ausfall.has(s.id) ? 0 : zugkraftVon(s, knoten, idx, u))
  const res = new Array<number>(n).fill(0)
  // Reaktion = -(Summe der inneren Knotenkraefte) - Lasten; ueber Neuaufbau der Elementkraefte
  for (const s of modell.staebe) {
    const p = knoten.get(s.von)!, q = knoten.get(s.nach)!
    const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z
    const L = Math.hypot(dx, dy, dz)
    const R = drehung(dx, dy, dz)
    const dofs = [...Array.from({ length: 6 }, (_, i) => FG(i, s.von, idx)), ...Array.from({ length: 6 }, (_, i) => FG(i, s.nach, idx))]
    if (s.nurZug) {
      const N = zugkraft.get(s.id) ?? 0
      const ex = R[0]!
      for (let i = 0; i < 3; i++) { res[dofs[i]!]! -= N * ex[i]!; res[dofs[i + 6]!]! += N * ex[i]! }
      continue
    }
    const kl = balkenSteifigkeit(L, s.e, s.g ?? s.e / 2.6, s.a, s.iy, s.iz, s.j ?? s.iy + s.iz)
    const ug = dofs.map((d) => u[d]!)
    const ul = new Array<number>(12).fill(0)
    for (let b = 0; b < 4; b++) for (let i = 0; i < 3; i++) for (let j2 = 0; j2 < 3; j2++) ul[b * 3 + i]! += R[i]![j2]! * ug[b * 3 + j2]!
    const fl = kl.map((r) => r.reduce((acc, v, m) => acc + v * ul[m]!, 0))
    for (let b = 0; b < 4; b++) for (let i = 0; i < 3; i++) { let sum = 0; for (let j2 = 0; j2 < 3; j2++) sum += R[j2]![i]! * fl[b * 3 + j2]!; res[dofs[b * 3 + i]!]! += sum }
  }
  const summe = [0, 0, 0]
  for (const k of modell.knoten) {
    const b = FG(0, k.id, idx)
    const v = res.slice(b, b + 6)
    if (k.fest?.some(Boolean)) {
      // R_i = (innere Kraft) - Last
      const r = v.map((x, i) => x - lastV[b + i]!)
      reaktion.set(k.id, r.map((x, i) => (k.fest![i] ? x : 0)))
    }
  }
  for (const [, r] of reaktion) for (let i = 0; i < 3; i++) summe[i]! += r[i]!
  const lastSumme = [0, 0, 0]
  for (const l of modell.lasten) { lastSumme[0]! += l.fx ?? 0; lastSumme[1]! += l.fy ?? 0; lastSumme[2]! += l.fz ?? 0 }
  const rest = Math.hypot(summe[0]! + lastSumme[0]!, summe[1]! + lastSumme[1]!, summe[2]! + lastSumme[2]!)
  const verschiebung = new Map(modell.knoten.map((k) => [k.id, u.slice(FG(0, k.id, idx), FG(0, k.id, idx) + 6)]))
  return { verschiebung, reaktion, zugkraft, ausgefallen: [...ausfall], iterationen: iter, gleichgewichtsRest: rest }
}

function zugkraftVon(s: SStab, knoten: Map<string, SKnoten>, idx: Map<string, number>, u: number[]): number {
  const p = knoten.get(s.von)!, q = knoten.get(s.nach)!
  const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z
  const L = Math.hypot(dx, dy, dz)
  const ex = [dx / L, dy / L, dz / L]
  let dl = 0
  for (let i = 0; i < 3; i++) dl += ex[i]! * (u[FG(i, s.nach, idx)]! - u[FG(i, s.von, idx)]!)
  return ((s.e * s.a) / L) * (dl + (s.vorspannM ?? 0))
}
