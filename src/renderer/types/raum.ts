// ───────────────────────────────────────────────────────────────────────────
// Das Raummodell (Epic #1404, Welle 1 = #1406): Objekte eines Raums mit Lage in
// Metern und HOECHSTENS EINER Beziehung `traegerId` + Versatz.
//
// Die Rolle (Traeger, Verbindung, Last) steht NICHT im Objekt, sondern folgt
// aus der Beziehung: woran etwas haengt, ist Traeger; was irgendwo haengt, ist
// Last; Kettenzug, Dead Hang, Bridle sind Verbindungen (`typ`). Position,
// Unit Number, Z-Hoehe und Kettenlaenge werden abgeleitet (`lib/raumSzene.ts`)
// und nie eingegeben. Hoehen sind relativ zum Traeger.
//
// Ein unbekanntes Gewicht ist nie 0 kg: `gewicht.kg` fehlt dann, und jede
// Summe sagt „mindestens x kg".
//
// Alles am Projekt ist OPTIONAL (`Project.raumObjekte`); kein Format-Sprung.
// Entscheidungen: docs/konzepte/raummodell-entscheidungen.md
// ───────────────────────────────────────────────────────────────────────────
import type { Provenance } from './provenance'

export type RaumObjektTyp =
  | 'traverse'
  | 'kettenzug'
  | 'deadhang'
  | 'bridle'
  | 'anschlusspunkt'
  | 'podest'
  | 'tisch'
  | 'sitzblock'
  | 'rack'
  | 'videowand'
  | 'geraet'
  | 'sonstiges'

export const RAUM_OBJEKT_TYPEN: readonly RaumObjektTyp[] = [
  'traverse', 'kettenzug', 'deadhang', 'bridle', 'anschlusspunkt', 'podest',
  'tisch', 'sitzblock', 'rack', 'videowand', 'geraet', 'sonstiges',
]

/** Typen, die als Verbindung tragen: sie reichen das Gewicht nach oben weiter. */
export const VERBINDUNGS_TYPEN: readonly RaumObjektTyp[] = ['kettenzug', 'deadhang', 'bridle']

export type Rolle = 'traeger' | 'verbindung' | 'last' | 'frei'

export type Gurt = 'unten' | 'oben' | 'seitlich'

/** Lage in Metern im Raum: x nach rechts, y in die Tiefe, z nach oben. */
export interface RaumLage3 {
  xM: number
  yM: number
  /** Hoehe der Unterkante ueber dem Raumboden; fehlt sie, ist sie nicht angegeben. */
  zM?: number
}

export interface RaumMasse {
  breiteM: number
  tiefeM: number
  hoeheM: number
}

/** Gewicht mit Herkunft. `kg` fehlt = unbekannt (nie 0). */
export interface RaumGewicht {
  kg?: number
  herkunft: Provenance
  /** Link aufs Datenblatt o. ae. */
  quelle?: string
}

/**
 * Wo ein Objekt an seinem Traeger sitzt. Welche Felder gelten, bestimmt der
 * Typ des TRAEGERS: Traverse -> `entlangM` + `gurt`; Rack -> `he`;
 * Podest/Tisch -> `xM`/`yM` auf der Flaeche (Ecke links vorne).
 */
export interface RaumVersatz {
  entlangM?: number
  gurt?: Gurt
  he?: number
  xM?: number
  yM?: number
  /** Hoehe relativ zum Bezugspunkt am Traeger (nach oben positiv; Kette: negativ). */
  hoeheRelM?: number
}

/** Woher das Objekt stammt, fuer verlustfreie Rueckwege (ADR-013). */
export interface RaumQuelle {
  art: 'venue-exchange' | 'light-planner' | 'manuell'
  id?: string
  /** Das Original, so wie es kam; der Rueckweg schreibt es unveraendert zurueck. */
  fremd?: unknown
}

export interface RaumObjekt {
  /** UUID (MVR-tauglich). */
  id: string
  typ: RaumObjektTyp
  name: string
  lage: RaumLage3
  /** Drehung um die Hochachse in Grad, im Uhrzeigersinn des Plans. */
  drehungDeg?: number
  masse?: RaumMasse
  /** Laenge entlang der Achse (Traverse), in Metern. */
  laengeM?: number
  /** Kettenlaenge (Kettenzug), in Metern; abgeleitet, wenn nicht gesetzt. */
  kettenlaengeM?: number
  gewicht?: RaumGewicht
  traegerId?: string
  versatz?: RaumVersatz
  /** Raum, in dem das Objekt steht (`LocationFrame.id` oder `Raum.id`). */
  raumId?: string
  quelle?: RaumQuelle
  /** Artikel im Inventar, falls verknuepft. */
  artikelId?: string
  /**
   * Oberes Ende einer Verbindung (Kettenzug, Dead Hang, Bridle): der
   * Anschlagpunkt (`typ: 'anschlusspunkt'`), an dem sie haengt. Die EINE
   * Beziehung `traegerId` bleibt die nach unten (was die Verbindung traegt).
   */
  anschlagId?: string
  /** Zweiter Anschlagpunkt einer Bridle (`typ: 'anschlusspunkt'`); mit `anschlagId` die beiden Straenge. */
  anschlag2Id?: string
  /** Laenge des Motorkabels eines Kettenzugs in m (nur fuer die Zaehlung). */
  motorkabelM?: number
  /** Zulaessige Last (WLL) in kg, aus dem Datenblatt: Kettenzug, Anschlagpunkt. */
  wllKg?: number
  /** Querschnittstyp der Traverse (`Querschnitt.id`); fehlt er, ist er nicht angegeben. */
  profilId?: string
  /** LED-Wand (#881) dieses Objekts: Gewicht kommt aus Panel-Typ x Kacheln, nur wenn der Typ eines nennt. */
  ledWandId?: string
  /** Traverse mit Ecke oder Bogen: braucht mindestens drei Auflager. */
  ecke?: boolean
  /** Streckenlast: Laenge der Last entlang der Achse ab `versatz.entlangM`, in m. */
  lastLaengeM?: number
  /** Geraet im Signal-Canvas (`EquipmentItem.id`), das dieses Objekt im Raum darstellt (#1409). */
  equipmentId?: string
  /** Regieplatz (#1409): ein Tisch mit Rolle und Namensschild; alles optional. */
  platz?: RaumPlatz
  /** Stromquelle (`EquipmentItem.id` eines Verteilers/einer Einspeisung), an der das Objekt haengt. */
  stromQuelleId?: string
  /** Woher der Artikel kommt: Lager, Vermieter, Venue (frei benannt). */
  inventarQuelle?: string
  /** Zubehoer: das Objekt, an dessen Artikel dieses Teil gehoert. */
  zubehoerVon?: string
}

/** Regieplatz: Tisch plus Rolle und Namensschild. */
export interface RaumPlatz {
  rolle?: string
  namensschild?: string
}

/** Die Rolle ergibt sich aus den anderen Objekten, nie aus einem Feld. */
export const rolleVon = (o: RaumObjekt, alle: readonly RaumObjekt[]): Rolle => {
  const traegt = alle.some((x) => x.traegerId === o.id)
  const haengt = !!o.traegerId
  if (VERBINDUNGS_TYPEN.includes(o.typ)) return 'verbindung'
  if (traegt) return 'traeger'
  if (haengt) return 'last'
  return 'frei'
}
