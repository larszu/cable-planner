// #1356 — Notizen am Ort: Heilung beim Laden und der Ort einer Notiz.
//
// Rein und sprachfrei: die Mobil-Ansicht liest dieselben Funktionen, und
// `lib/i18n.ts` darf in ihren Importgraphen nicht hinein.
import type { Notiz, NotizKommentar } from '../types/notiz'
import type { LocationFrame } from '../types/location'
import { heileFotoZiel } from './fotoMasse'
import { locationForEquipment } from './equipmentLocation'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined)

const heileKommentar = (k: unknown): NotizKommentar | undefined => {
  if (!k || typeof k !== 'object') return undefined
  const r = k as Record<string, unknown>
  const id = text(r.id)
  const am = text(r.am)
  if (!id || !am || typeof r.text !== 'string') return undefined
  return { id, am, von: typeof r.von === 'string' ? r.von : '', text: r.text }
}

/**
 * Schema-Heilung. Eine Notiz ohne gueltige Id faellt (sie waere beim
 * BCF-Austausch keine Topic-Guid). Eine Id in Grossbuchstaben wird klein —
 * BCF verlangt das, und zwei Schreibweisen derselben Guid waeren zwei Punkte.
 * Unbekannte Werte fallen still: ein Status „vielleicht" ist offen.
 */
export const heileNotizen = (liste: unknown): Notiz[] => {
  if (!Array.isArray(liste)) return []
  const gesehen = new Set<string>()
  const out: Notiz[] = []
  for (const roh of liste) {
    if (!roh || typeof roh !== 'object') continue
    const r = roh as Record<string, unknown>
    const id = typeof r.id === 'string' ? r.id.toLowerCase() : ''
    if (!UUID.test(id) || gesehen.has(id)) continue
    gesehen.add(id)
    const ziel = heileFotoZiel(r.zeigtAuf)
    const { notizId: _n, deviceTypeId: _d, ...zeigtAuf } = ziel ?? {}
    const kommentare = Array.isArray(r.kommentare)
      ? r.kommentare.map(heileKommentar).filter((k): k is NotizKommentar => !!k)
      : []
    const bcf = r.bcf && typeof r.bcf === 'object' ? (r.bcf as Record<string, unknown>) : undefined
    const faellig = text(r.faellig)
    out.push({
      id,
      angelegtAm: text(r.angelegtAm) ?? '',
      ...(text(r.titel) ? { titel: r.titel as string } : {}),
      ...(text(r.text) ? { text: r.text as string } : {}),
      ...(r.status === 'erledigt' ? { status: 'erledigt' as const } : {}),
      ...(text(r.zustaendig) ? { zustaendig: r.zustaendig as string } : {}),
      ...(faellig && /^\d{4}-\d{2}-\d{2}$/.test(faellig) ? { faellig } : {}),
      ...(Object.keys(zeigtAuf).length ? { zeigtAuf } : {}),
      ...(text(r.von) ? { von: r.von as string } : {}),
      ...(text(r.geaendertAm) ? { geaendertAm: r.geaendertAm as string } : {}),
      ...(kommentare.length ? { kommentare } : {}),
      ...(bcf && (text(bcf.typ) || text(bcf.status))
        ? { bcf: { ...(text(bcf.typ) ? { typ: bcf.typ as string } : {}), ...(text(bcf.status) ? { status: bcf.status as string } : {}) } }
        : {}),
    })
  }
  return out
}

interface Kasten {
  id: string
  x: number
  y: number
  width?: number
  height?: number
}

const mitte = (k: Kasten) => ({ x: k.x + (k.width ?? 0) / 2, y: k.y + (k.height ?? 0) / 2 })

/**
 * Wo eine Notiz auf dem Canvas steht: ihre eigene Marke, sonst die Mitte
 * dessen, worauf sie zeigt. Ein Kabel hat keine Lage, nur zwei Enden — die
 * Mitte zwischen ihnen ist die Stelle, an der man es suchen wuerde.
 * `undefined`, wenn sie auf nichts (mehr) zeigt.
 */
export function notizOrt(
  n: Pick<Notiz, 'zeigtAuf'>,
  projekt: {
    equipment: readonly Kasten[]
    cables: readonly { id: string; fromEquipmentId: string; toEquipmentId: string }[]
    locations?: readonly LocationFrame[]
  },
): { x: number; y: number } | undefined {
  const z = n.zeigtAuf
  if (!z) return undefined
  if (z.punkt) return z.punkt
  if (z.equipmentId) {
    const e = projekt.equipment.find((x) => x.id === z.equipmentId)
    if (e) return mitte(e)
  }
  if (z.cableId) {
    const c = projekt.cables.find((x) => x.id === z.cableId)
    const a = c && projekt.equipment.find((x) => x.id === c.fromEquipmentId)
    const b = c && projekt.equipment.find((x) => x.id === c.toEquipmentId)
    if (a && b) {
      const pa = mitte(a)
      const pb = mitte(b)
      return { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }
    }
  }
  if (z.locationId) {
    const l = projekt.locations?.find((x) => x.id === z.locationId)
    if (l) return mitte(l)
  }
  return undefined
}

/** Der Raum einer Notiz: der genannte, sonst der, in dem ihr Ort liegt. */
export function notizRaum(
  n: Pick<Notiz, 'zeigtAuf'>,
  ort: { x: number; y: number } | undefined,
  locations: readonly LocationFrame[],
): LocationFrame | undefined {
  const genannt = n.zeigtAuf?.locationId && locations.find((l) => l.id === n.zeigtAuf!.locationId)
  if (genannt) return genannt
  if (!ort) return undefined
  return locationForEquipment({ x: ort.x, y: ort.y, width: 0, height: 0 }, locations.filter((l) => !l.steigschacht))
}

/** Knoten-Id der Marke im Plan — eigener Raum wie bei den Fotomarken. */
const NOTIZ_MARKE_PREFIX = 'notiz-marke:'
export const notizMarkeId = (id: string): string => `${NOTIZ_MARKE_PREFIX}${id}`
export const notizAusMarkeId = (id: string): string | undefined =>
  id.startsWith(NOTIZ_MARKE_PREFIX) ? id.slice(NOTIZ_MARKE_PREFIX.length) : undefined
