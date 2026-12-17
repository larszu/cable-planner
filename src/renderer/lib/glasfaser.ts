// ───────────────────────────────────────────────────────────────────────────
// #1466 — Glasfaserstrecken: vom Endpunkt bis zur einzelnen Faser.
//
// Baut auf den Hausstrecken auf (`HausAuskunft.strecken` mit Adern) und fuegt
// nichts Neues zum Speichern hinzu ausser optionalen Feldern: `typ`, `laengeM`
// und `verlauf` an der Strecke, `hausKette` am Kabel (weitere Teilstrecken nach
// der ersten). Eine Verbindung ueber mehrere Verteiler ist dann eine Kette von
// (Strecke, Faser)-Paaren — Trunk, Steigweg, Trunk.
//
// Alles hier ist abgeleitet; Tabelle, Mengen und Diagramm folgen aus denselben
// Daten. Doppelbelegung und Luecken sind HINWEISE, keine Sperren.
// Laengen werden nie geschaetzt: ohne `laengeM` und ohne `verlauf` bleibt die
// Zelle leer und die Summe sagt, wie viele Strecken fehlen.
//
// REIN: kein Store.
// ───────────────────────────────────────────────────────────────────────────
import type { Cable } from '../types/cable'
import type { HausAuskunft, HausStrecke } from '../types/hausAuskunft'
import type { CablePlannerProject } from '../types/project'
import type { CsvCell, CsvTable } from './csv'
import { esc } from './druckblatt'
import { hausStrecke, streckenWeg } from './hausStrecken'

export interface FaserSchritt {
  streckeId: string
  ader?: string
}

/** Alle Teilstrecken eines Kabels in Reihenfolge: erste Strecke, dann die Kette. */
export function kabelSchritte(c: Pick<Cable, 'hausStreckeId' | 'hausAder' | 'hausKette'>): FaserSchritt[] {
  const aus: FaserSchritt[] = []
  if (c.hausStreckeId) aus.push({ streckeId: c.hausStreckeId, ...(c.hausAder?.trim() ? { ader: c.hausAder.trim() } : {}) })
  for (const k of c.hausKette ?? []) {
    if (k.streckeId) aus.push({ streckeId: k.streckeId, ...(k.ader?.trim() ? { ader: k.ader.trim() } : {}) })
  }
  return aus
}

const R_ERDE_M = 6371008.8
const rad = (g: number) => (g * Math.PI) / 180

/** Laenge einer WGS84-Polylinie in m (Haversine, Summe der Teilstuecke). */
export function verlaufLaengeM(v: ReadonlyArray<{ lat: number; lon: number }>): number {
  let m = 0
  for (let i = 1; i < v.length; i++) {
    const a = v[i - 1]
    const b = v[i]
    const h =
      Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
    m += 2 * R_ERDE_M * Math.asin(Math.min(1, Math.sqrt(h)))
  }
  return m
}

/** Laenge der Strecke in m: Angabe des Hauses, sonst aus dem Verlauf, sonst unbekannt. */
export function streckenLaengeM(s: Pick<HausStrecke, 'laengeM' | 'verlauf'>): number | undefined {
  if (typeof s.laengeM === 'number') return s.laengeM
  if (s.verlauf && s.verlauf.length >= 2) return Math.round(verlaufLaengeM(s.verlauf) * 10) / 10
  return undefined
}

export interface FaserBelegungKey {
  streckeId: string
  ader: string
}

/** Belegung je (Strecke, Faser) ueber ALLE Teilstrecken aller Kabel. */
export function faserBelegung(cables: readonly Cable[]): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const c of cables) {
    for (const s of kabelSchritte(c)) {
      if (!s.ader) continue
      const k = `${s.streckeId}\u0000${s.ader}`
      m.set(k, [...(m.get(k) ?? []), c.id])
    }
  }
  return m
}

const kabelName = (cables: readonly Cable[], id: string) => {
  const c = cables.find((x) => x.id === id)
  return c ? c.cableNumber || c.name || id : id
}

const etageVonRaum = (a: HausAuskunft | undefined, raumId: string | undefined) =>
  (raumId ? a?.raeume.find((r) => r.id === raumId)?.etage : undefined) ?? ''

/**
 * Faserliste: je Strecke und Faser eine Zeile (Verteiler/Weg, Stammkabel =
 * Strecke, Faser, Signalweg = die ganze Kette der belegenden Kabel).
 * Kanonisches Deutsch in den Kopfzeilen — das Blatt wird gestempelt.
 */
export function glasfaserTable(project: Pick<CablePlannerProject, 'hausAuskunft' | 'cables'>): CsvTable {
  const headers = ['Strecke', 'Typ', 'Etage von', 'Etage nach', 'Weg', 'Faser', 'Stecker', 'Signal', 'Belegt durch', 'Signalweg', 'Länge m', 'Befund']
  const rows: CsvCell[][] = []
  const a = project.hausAuskunft
  const belegung = faserBelegung(project.cables as Cable[])
  const weg = (c: Cable) =>
    kabelSchritte(c)
      .map((s) => `${hausStrecke(a, s.streckeId)?.bezeichnung ?? s.streckeId}${s.ader ? ` #${s.ader}` : ''}`)
      .join(' > ')
  for (const s of a?.strecken ?? []) {
    const l = streckenLaengeM(s)
    const kopf = [
      s.bezeichnung,
      s.typ ?? '',
      etageVonRaum(a, s.vonRaumId),
      etageVonRaum(a, s.nachRaumId),
      streckenWeg(a, s),
    ]
    const bekannt = new Set((s.adern ?? []).map((x) => x.nr))
    for (const ader of s.adern ?? []) {
      const ids = belegung.get(`${s.id}\u0000${ader.nr}`) ?? []
      rows.push([
        ...kopf,
        ader.nr,
        ader.stecker ?? '',
        ader.signal ?? '',
        ids.map((i) => kabelName(project.cables as Cable[], i)).join(', '),
        ids.map((i) => weg(project.cables.find((c) => c.id === i) as Cable)).join(' | '),
        l ?? '',
        ids.length === 0 ? 'frei' : ids.length > 1 ? 'doppelt belegt' : '',
      ])
    }
    if ((s.adern ?? []).length === 0) rows.push([...kopf, '', '', '', '', '', l ?? '', 'keine Fasern angegeben'])
    for (const [k, ids] of belegung) {
      const [sid, nr] = k.split('\u0000')
      if (sid === s.id && !bekannt.has(nr)) {
        rows.push([...kopf, nr, '', '', ids.map((i) => kabelName(project.cables as Cable[], i)).join(', '), '', l ?? '', 'Faser laut Haus unbekannt'])
      }
    }
  }
  const strecken = new Set((a?.strecken ?? []).map((s) => s.id))
  for (const c of project.cables) {
    const fehl = kabelSchritte(c).filter((s) => !strecken.has(s.streckeId))
    for (const s of fehl) {
      rows.push([s.streckeId, '', '', '', '', s.ader ?? '', '', '', c.cableNumber || c.name, '', '', 'Strecke nicht in der Auskunft'])
    }
  }
  // Mengenermittlung: je Leitungstyp eine Summenzeile (Außenstrecken aus dem Verlauf eingeschlossen).
  const gruppen = new Map<string, { n: number; m: number; ohne: number }>()
  for (const s of a?.strecken ?? []) {
    const t = s.typ?.trim() || 'ohne Typ'
    const g = gruppen.get(t) ?? { n: 0, m: 0, ohne: 0 }
    const l = streckenLaengeM(s)
    g.n++
    if (l === undefined) g.ohne++
    else g.m += l
    gruppen.set(t, g)
  }
  for (const [t, g] of [...gruppen].sort(([x], [y]) => x.localeCompare(y, 'de'))) {
    rows.push([`Summe ${t}`, t, '', '', `${g.n} Strecken`, '', '', '', '', '', Math.round(g.m * 10) / 10, g.ohne > 0 ? `${g.ohne} ohne Längenangabe` : ''])
  }
  return { headers, rows }
}

/**
 * Blockbild, Etagenuebersicht und Steigdiagramm in einem: Raeume als Kaesten
 * je Etage (oben die hoechste), Strecken als Linien dazwischen, beschriftet mit
 * belegten/gesamten Fasern. Doppelbelegte Fasern faerben die Linie. Aus
 * denselben Daten wie die Faserliste, nichts wird zusaetzlich erfasst.
 */
export function glasfaserDiagrammSvg(project: Pick<CablePlannerProject, 'hausAuskunft' | 'cables'>): string {
  const a = project.hausAuskunft
  if (!a || a.strecken.length === 0) return ''
  const belegung = faserBelegung(project.cables as Cable[])
  const genutzt = new Set<string>()
  for (const s of a.strecken) {
    if (s.vonRaumId) genutzt.add(s.vonRaumId)
    if (s.nachRaumId) genutzt.add(s.nachRaumId)
  }
  const raeume = a.raeume.filter((r) => genutzt.has(r.id))
  const hoehe = (name: string) => a.etagen?.find((e) => e.name === name)?.hoeheM ?? 0
  const etagen = [...new Set(raeume.map((r) => r.etage ?? ''))].sort((x, y) => hoehe(y) - hoehe(x) || x.localeCompare(y, 'de'))
  const BW = 150
  const BH = 34
  const ZH = 90
  const pos = new Map<string, { x: number; y: number }>()
  let breite = 160
  etagen.forEach((e, row) => {
    raeume.filter((r) => (r.etage ?? '') === e).forEach((r, col) => {
      pos.set(r.id, { x: 130 + col * (BW + 50), y: 20 + row * ZH })
      breite = Math.max(breite, 130 + (col + 1) * (BW + 50))
    })
  })
  const h = 20 + etagen.length * ZH
  const teile: string[] = []
  etagen.forEach((e, row) => {
    teile.push(`<text x="6" y="${20 + row * ZH + 22}" font-size="12" fill="#555">${esc(e || '?')}</text>`)
  })
  for (const s of a.strecken) {
    const p = s.vonRaumId ? pos.get(s.vonRaumId) : undefined
    const q = s.nachRaumId ? pos.get(s.nachRaumId) : undefined
    if (!p || !q) continue
    const adern = s.adern ?? []
    const used = adern.filter((x) => (belegung.get(`${s.id}\u0000${x.nr}`) ?? []).length > 0).length
    const doppelt = adern.some((x) => (belegung.get(`${s.id}\u0000${x.nr}`) ?? []).length > 1)
    const l = streckenLaengeM(s)
    const x1 = p.x + BW / 2
    const y1 = p.y + BH / 2
    const x2 = q.x + BW / 2
    const y2 = q.y + BH / 2
    const text = `${s.bezeichnung}${adern.length ? ` (${used}/${adern.length})` : ''}${l !== undefined ? ` ${l} m` : ''}`
    teile.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${doppelt ? '#c0392b' : '#2a6fb0'}" stroke-width="2"/>`,
      `<text x="${(x1 + x2) / 2 + 4}" y="${(y1 + y2) / 2 - 3}" font-size="10" fill="${doppelt ? '#c0392b' : '#333'}">${esc(text)}</text>`,
    )
  }
  for (const r of raeume) {
    const p = pos.get(r.id)!
    teile.push(
      `<rect x="${p.x}" y="${p.y}" width="${BW}" height="${BH}" rx="6" fill="#fff" stroke="#888"/>`,
      `<text x="${p.x + BW / 2}" y="${p.y + 21}" font-size="12" text-anchor="middle">${esc(r.name)}</text>`,
    )
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${breite} ${h}" width="${breite}" height="${h}" font-family="sans-serif">${teile.join('')}</svg>`
}

export const glasfaserHtml = (project: Pick<CablePlannerProject, 'hausAuskunft' | 'cables'>, titel: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${esc(titel)}</title></head><body><h1>${esc(titel)}</h1>${glasfaserDiagrammSvg(project)}</body></html>`
