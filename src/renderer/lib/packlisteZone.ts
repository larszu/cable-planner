// ───────────────────────────────────────────────────────────────────────────
// Packliste je Zone und Aufbautermin (#1463).
//
// Beim Beladen braucht die Crew den Bedarf je Aufbauabschnitt. Eine Zone ist
// ein Raumrahmen (`project.locations`); Aufbau- und Veranstaltungstag und eine
// Job-ID stehen optional an ihm. Alles hier wird aus dem Plan abgeleitet —
// Bezugsquelle und Übergaben stehen je Stück in den Projektmetadaten. Den Packhaken
// gibt es bereits (`EquipmentItem.packed`). Ein erneutes Ableiten ändert ihn nicht;
// das ist der „Packstatus bleibt beim Aktualisieren erhalten".
//
// Geräte zählen nach Modell je Zone. Kabel zählen nach Typ und Länge in der
// Zone ihres Anfangs-Geräts (ein Kabel wird nie doppelt gezählt). Die
// Mehrfachverwendung sagt nur, WO sonst noch derselbe Typ gebraucht wird —
// ob es dasselbe Gerät ist, das umzieht, weiss nur die Crew.
// ───────────────────────────────────────────────────────────────────────────
import { kanonisch } from './kanonisch'
import { bomTyp } from './kabelEnden'
import { locationForEquipment } from './equipmentLocation'
import type { CsvCell, CsvTable } from './csv'
import type { CablePlannerProject, PackTransfer } from '../types/project'

export interface PacklisteFilter {
  /** Teilstring der Job-ID (Zone, sonst Projektnummer). */
  jobId?: string
  /** Teilstring von Asset-Tag, interner Nr., Name oder Id eines Geräts. */
  geraeteId?: string
  /** Genau dieser Aufbautag (ISO-Datum). */
  aufbautag?: string
  /** Genau dieser Veranstaltungstag (ISO-Datum). */
  veranstaltungstag?: string
}

const quellen = {
  stock: kanonisch('transfer.stock', 'Own stock'),
  rental: kanonisch('transfer.rental', 'Rental'),
  venue: kanonisch('transfer.venue', 'Venue'),
}
const spaltenUebergabe = [
  kanonisch('transfer.source', 'Supply source'),
  kanonisch('handover.leg.out', 'Issued'),
  kanonisch('handover.leg.in', 'Returned'),
]
function quelle(status?: PackTransfer) {
  const q = status?.source
  return q === 'stock' || q === 'rental' || q === 'venue' ? quellen[q] : ''
}

interface Uebergabe {
  bezug: string
  ausgabe: number
  rueckgabe: number
}
const neu = (status?: PackTransfer): Uebergabe => ({ bezug: quelle(status), ausgabe: 0, rueckgabe: 0 })
function zaehle(g: Uebergabe, status?: PackTransfer) {
  if (status?.issued === true) g.ausgabe++
  if (status?.returned === true) g.rueckgabe++
}

export interface PacklisteZeile extends Uebergabe {
  zone: string
  jobId: string
  aufbautag: string
  veranstaltungstag: string
  art: 'Gerät' | 'Kabel'
  bezeichnung: string
  menge: number
  /** Nur Geräte; Kabel haben keinen Packhaken. */
  gepackt: number | null
  fehlmenge: number | null
  /** Andere Zonen, in denen derselbe Typ gebraucht wird. */
  auchIn: string
}

const KEINE_ZONE = '(ohne Zone)'
const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase()

export const packlisteZeilen = (
  project: CablePlannerProject,
  filter: PacklisteFilter = {},
): PacklisteZeile[] => {
  const locations = project.locations ?? []
  const byZone = new Map<string, { loc?: (typeof locations)[number]; name: string }>()
  const zoneOf = (e: Parameters<typeof locationForEquipment>[0]) => {
    const loc = locationForEquipment(e, locations)
    const key = loc?.id ?? ''
    if (!byZone.has(key)) byZone.set(key, { loc, name: loc?.name ?? KEINE_ZONE })
    return key
  }
  const meta = (key: string) => {
    const z = byZone.get(key)
    return {
      zone: z?.name ?? KEINE_ZONE,
      jobId: z?.loc?.jobId || project.metadata.projectNumber || '',
      aufbautag: z?.loc?.aufbautag ?? '',
      veranstaltungstag: z?.loc?.veranstaltungstag ?? '',
    }
  }

  const geraetKey = new Map<string, string>()
  const treffer = (e: (typeof project.equipment)[number]): boolean => {
    const f = norm(filter.geraeteId)
    if (!f) return true
    return [e.id, e.name, e.assetTag, e.internalNumber].some((v) => norm(v).includes(f))
  }

  // Geräte: je Zone und Modellname.
  const geraete = new Map<string, Uebergabe & { key: string; name: string; menge: number; gepackt: number }>()
  for (const e of project.equipment) {
    const zk = zoneOf(e)
    geraetKey.set(e.id, zk)
    if (!treffer(e)) continue
    const status = project.metadata.packTransfers?.['device:' + e.id]
    const k = `${zk}\u0000${e.name}\u0000${quelle(status)}`
    const g = geraete.get(k) ?? { key: zk, name: e.name, menge: 0, gepackt: 0, ...neu(status) }
    zaehle(g, status)
    g.menge += 1
    if (e.packed) g.gepackt += 1
    geraete.set(k, g)
  }

  // Kabel: Zone des Anfangs-Geräts. Bei aktivem Geräte-Filter nur Kabel,
  // die ein passendes Gerät berühren.
  const passend = new Set(project.equipment.filter(treffer).map((e) => e.id))
  const kabel = new Map<string, Uebergabe & { key: string; name: string; menge: number }>()
  for (const c of project.cables) {
    if (norm(filter.geraeteId) && !passend.has(c.fromEquipmentId) && !passend.has(c.toEquipmentId)) continue
    const zk = geraetKey.get(c.fromEquipmentId) ?? ''
    if (!byZone.has(zk)) byZone.set(zk, { name: KEINE_ZONE })
    const laenge = Math.round((c.length ?? 0) * 10) / 10
    const name = `${c.type ? bomTyp(c) : '—'}${laenge ? `, ${laenge} m` : ''}`
    const status = project.metadata.packTransfers?.['cable:' + c.id]
    const k = `${zk}\u0000${name}\u0000${quelle(status)}`
    const g = kabel.get(k) ?? { key: zk, name, menge: 0, ...neu(status) }
    zaehle(g, status)
    g.menge += 1
    kabel.set(k, g)
  }

  // Wo wird ein Typ sonst gebraucht (über alle Zonen, vor dem Termin-Filter).
  const zonenJe = (art: string, quelle: Iterable<{ key: string; name: string }>) => {
    const m = new Map<string, Set<string>>()
    for (const g of quelle) {
      const s = m.get(`${art}\u0000${g.name}`) ?? new Set<string>()
      s.add(g.key)
      m.set(`${art}\u0000${g.name}`, s)
    }
    return m
  }
  const gZonen = zonenJe('G', geraete.values())
  const kZonen = zonenJe('K', kabel.values())
  const auchIn = (art: 'G' | 'K', name: string, eigene: string) =>
    [...((art === 'G' ? gZonen : kZonen).get(`${art}\u0000${name}`) ?? [])]
      .filter((z) => z !== eigene)
      .map((z) => meta(z).zone)
      .sort((a, b) => a.localeCompare(b))
      .join(', ')

  const rows: PacklisteZeile[] = []
  for (const g of geraete.values()) {
    rows.push({
      ...meta(g.key), art: 'Gerät', bezeichnung: g.name, menge: g.menge,
      bezug: g.bezug, ausgabe: g.ausgabe, rueckgabe: g.rueckgabe,
      gepackt: g.gepackt, fehlmenge: g.menge - g.gepackt, auchIn: auchIn('G', g.name, g.key),
    })
  }
  for (const g of kabel.values()) {
    rows.push({
      ...meta(g.key), art: 'Kabel', bezeichnung: g.name, menge: g.menge,
      bezug: g.bezug, ausgabe: g.ausgabe, rueckgabe: g.rueckgabe,
      gepackt: null, fehlmenge: null, auchIn: auchIn('K', g.name, g.key),
    })
  }

  const fj = norm(filter.jobId)
  return rows
    .filter((r) => (!fj || norm(r.jobId).includes(fj)) &&
      (!filter.aufbautag || r.aufbautag === filter.aufbautag) &&
      (!filter.veranstaltungstag || r.veranstaltungstag === filter.veranstaltungstag))
    .sort((a, b) =>
      (a.aufbautag || '9999').localeCompare(b.aufbautag || '9999') ||
      a.zone.localeCompare(b.zone) || a.art.localeCompare(b.art) ||
      a.bezeichnung.localeCompare(b.bezeichnung) || a.bezug.localeCompare(b.bezug))
}

/** Tabelle für CSV und Stempel. Ungefiltert reproduzierbar (siehe Registry). */
const mitUebergabe = (rows: PacklisteZeile[]) => rows.some(r => r.bezug || r.ausgabe || r.rueckgabe)

export const packlisteZoneTable = (
  project: CablePlannerProject,
  filter: PacklisteFilter = {},
): CsvTable => {
  const rows = packlisteZeilen(project, filter)
  const extra = mitUebergabe(rows)
  return {
    headers: ['Zone', 'Job-ID', 'Aufbautag', 'Veranstaltungstag', 'Art', 'Position',
      'Menge', 'Gepackt', 'Fehlmenge', 'Weitere Zonen', ...(extra ? spaltenUebergabe : [])],
    rows: rows.map((r): CsvCell[] => [
      r.zone, r.jobId, r.aufbautag, r.veranstaltungstag, r.art, r.bezeichnung,
      r.menge, r.gepackt, r.fehlmenge, r.auchIn, ...(extra ? [r.bezug, r.ausgabe, r.rueckgabe] : []),
    ]),
  }
}

const esc = (s: string | number | null): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Druckbare Liste: je Zone ein Block, Fehlmengen hervorgehoben. */
export const packlisteZoneHtml = (
  project: CablePlannerProject,
  opts: { titel: string; stempel?: string; filter?: PacklisteFilter },
): string => {
  const rows = packlisteZeilen(project, opts.filter)
  const extra = mitUebergabe(rows)
  const zonen = [...new Set(rows.map((r) => r.zone))]
  const block = (zone: string) => {
    const z = rows.filter((r) => r.zone === zone)
    const kopf = [z[0].aufbautag && `Aufbau ${z[0].aufbautag}`,
      z[0].veranstaltungstag && `Veranstaltung ${z[0].veranstaltungstag}`,
      z[0].jobId && `Job ${z[0].jobId}`].filter(Boolean).join(' · ')
    const tr = z.map((r) => `<tr class="${r.fehlmenge ? 'fehl' : ''}"><td>${esc(r.art)}</td><td>${esc(r.bezeichnung)}</td>` +
      `<td class="n">${r.menge}</td><td class="n">${r.gepackt ?? ''}</td><td class="n">${r.fehlmenge ?? ''}</td>` +
      `<td>${esc(r.auchIn ? r.auchIn : '')}</td>` +
      (extra ? `<td>${esc(r.bezug)}</td><td>${r.ausgabe}</td><td>${r.rueckgabe}</td>` : '') + '</tr>').join('')
    return `<h2>${esc(zone)}</h2><p class="sub">${esc(kopf)}</p><table><thead><tr><th>Art</th><th>Bezeichnung</th>` +
      `<th>Menge</th><th>Gepackt</th><th>Fehlt</th><th>Hinweis</th>${extra ? spaltenUebergabe.map(s => '<th>' + esc(s) + '</th>').join('') : ''}</tr></thead><tbody>${tr}</tbody></table>`
  }
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(opts.titel)}</title><style>
@page{size:A4;margin:14mm}body{font:11pt system-ui,sans-serif;color:#111}h1{font-size:16pt}h2{font-size:13pt;margin:16px 0 0}
.sub{margin:2px 0 6px;color:#555}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccc;padding:3px 6px;text-align:left}
td.n{text-align:right}tr.fehl td{font-weight:600}h2{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}.fuss{margin-top:16px;color:#666;font-size:9pt}
</style></head><body><h1>${esc(opts.titel)}</h1>${zonen.length ? zonen.map(block).join('') : '<p>Keine Positionen.</p>'}` +
    `${opts.stempel ? `<p class="fuss">${esc(opts.stempel)}</p>` : ''}</body></html>`
}
