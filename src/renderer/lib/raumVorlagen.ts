// Vorlagen fuer den Leerzustand der Raumansicht (#1409): ein Klick legt ein
// kleines, stimmiges Raumobjekt-Set an. Alle Masse sind Voreinstellungen
// (spaeter tippbar), nichts ist Pflicht, Gewichte bleiben unbekannt.
import type { RaumObjekt } from '../types/raum'

export type RaumVorlageArt = 'traverse' | 'buehne' | 'rackPodest'

export const RAUM_VORLAGEN: readonly RaumVorlageArt[] = ['traverse', 'buehne', 'rackPodest']

const neueId = (): string => globalThis.crypto.randomUUID()

/** Frisches Objekt-Set der Vorlage; `ids` fuer Tests, `raumId` ordnet sie einem Raum zu. */
export function raumVorlage(art: RaumVorlageArt, opt: { raumId?: string; ids?: () => string } = {}): RaumObjekt[] {
  const id = opt.ids ?? neueId
  const raum = opt.raumId ? { raumId: opt.raumId } : {}
  switch (art) {
    case 'traverse': {
      const t: RaumObjekt = { id: id(), typ: 'traverse', name: 'Traverse 1', lage: { xM: 0, yM: 0, zM: 5 }, laengeM: 6, masse: { breiteM: 6, tiefeM: 0.3, hoeheM: 0.3 }, ...raum }
      const zuege = [0, 3, 6].map((s, i): RaumObjekt => ({
        id: id(), typ: 'kettenzug', name: `Kettenzug ${i + 1}`, lage: { xM: s, yM: 0, zM: 5 },
        traegerId: t.id, versatz: { entlangM: s, gurt: 'oben' }, kettenlaengeM: 1, ...raum,
      }))
      return [t, ...zuege]
    }
    case 'buehne': {
      const p: RaumObjekt = { id: id(), typ: 'podest', name: 'Bühne', lage: { xM: 0, yM: 0, zM: 0 }, masse: { breiteM: 6, tiefeM: 4, hoeheM: 0.6 }, ...raum }
      return [p]
    }
    case 'rackPodest': {
      const p: RaumObjekt = { id: id(), typ: 'podest', name: 'Podest', lage: { xM: 0, yM: 0, zM: 0 }, masse: { breiteM: 2, tiefeM: 2, hoeheM: 0.4 }, ...raum }
      const r: RaumObjekt = {
        id: id(), typ: 'rack', name: 'Rack 1', lage: { xM: 0, yM: 0, zM: 0 }, traegerId: p.id,
        versatz: { xM: 0.5, yM: 0.5 }, ...raum,
      }
      return [p, r]
    }
  }
}
