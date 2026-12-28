// Datenmodell der Traversentabellen. Jeder Wert traegt seinen Beleg; was der
// Hersteller nicht nennt, fehlt (nie 0, nie geschaetzt).

/** Eine Stuetzstelle der Herstellertabelle: Spannweite -> zulaessige Last in kg. */
export interface Stuetzstelle {
  spanM: number
  kg: number
}

/** Querschnittsdaten einer Traverse. Jeder Wert braucht einen Beleg (`quelle`). */
export interface Querschnitt {
  id: string
  name: string
  /** Link zur Herstellertabelle. */
  quelle: string
  /** Zulaessige Gesamtlast bei gleichmaessiger Last (UDL). */
  udl?: Stuetzstelle[]
  /** Zulaessige Einzellast in Feldmitte (CPL). */
  cpl?: Stuetzstelle[]
  /** Durchbiegung in Feldmitte unter der CPL-Last der Tabelle (Spannweite -> mm); daraus folgt E·I. */
  cplDurchbiegungMm?: Array<{ spanM: number; mm: number }>
}

export interface Rohr {
  durchmesserMm: number
  wandMm: number
}

/** Bauform einer Traverse: Aussenmasse, Rohre, Eigengewicht. `id` ist dieselbe wie in `Querschnitt`. */
export interface TraversenProfil {
  id: string
  name: string
  form: 'dreieck' | 'viereck'
  /** Aussenmass quer, ueber die Gurtrohre. */
  breiteMm: number
  /** Aussenmass in der Hoehe, ueber die Gurtrohre. */
  hoeheMm: number
  gurtrohr: Rohr
  strebe: Rohr
  /** Link zum Beleg fuer Masse und Rohre. */
  masseQuelle: string
  /** Gewicht je Meter, nur wenn der Hersteller ihn so nennt oder damit rechnet. */
  kgProM?: number
  /** Gewicht der lieferbaren Teile. Kurze Teile sind je Meter schwerer: die Endstuecke zaehlen mit. */
  teile?: ReadonlyArray<{ laengeM: number; kg: number }>
  /** Link zum Beleg fuer das Gewicht. */
  gewichtQuelle: string
}
