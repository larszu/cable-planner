// ───────────────────────────────────────────────────────────────────────────
// #916 — das Gebaeude als 3D-Szene: Raeume auf ihrer Etage, Geraete darin,
// Kabel und Raumverbindungen dazwischen.
//
// REIN und ohne three.js: die Szene ist Daten (Meter, Farben, Ids), gezeichnet
// wird sie in `components/Rack/Gebaeude3DDialog.tsx` hinter der Lazy-Grenze.
// So ist die Rechnung ohne WebGL testbar, und das Modell kann in die Suite
// wandern (av-planner-suite#258), ohne den Renderer mitzunehmen.
//
// WAS HIER NICHT GERATEN WIRD. Die Hoehe einer Etage kommt aus der
// Etagenliste. Fehlt sie, wird mit einer einstellbaren Geschosshoehe
// gestapelt — und die Etage traegt `hoeheAngenommen`, damit die Ansicht es
// sagt. Ein Stockwerk, das auf 8 m gezeichnet ist, weil jemand 4 m pro
// Geschoss angenommen hat, darf nicht aussehen wie gemessen.
//
// Die Grundflaeche ist die des Canvas, mit dem Massstab der Laengen-
// Schaetzung (`metersPer100px`). Ein Rahmen ist ein Raum im Schaltbild, kein
// vermessener Grundriss — die Ansicht zeigt Zusammenhaenge, keine Bauplaene.
// ───────────────────────────────────────────────────────────────────────────
import type { Cable, Kabelweg } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import type { Floor, LocationFrame } from '../types/location'
import type { Grundriss } from '../types/grundriss'
import { locationForEquipment } from './equipmentLocation'
import { etagenIndex, etagenSchluessel, etageVon } from './etagen'
import { styleForLayer } from './cableLayers'
import { istBodentank } from '../types/frontplatte'
import { effectiveShortName } from './shortName'
import { wirksameFuehrung } from './kabelweg'
import { punktAusFuehrung, streckenLaengeM } from './kabelFuehrung'
import type { Notiz } from '../types/notiz'
import { istOffen } from '../types/notiz'
import { notizOrt, notizRaum } from './notizen'

export interface Punkt3D {
  x: number
  y: number
  z: number
}

export interface SzeneEtage {
  name: string
  /** Fussbodenhoehe in m. */
  y: number
  /** true, wenn die Hoehe aus der Geschosshoehe gerechnet und nicht angegeben ist. */
  hoeheAngenommen: boolean
}

export interface SzeneRaum {
  id: string
  name: string
  etage?: string
  farbe: string
  /** Ecke links vorne am Boden, Masse in m. */
  x: number
  y: number
  z: number
  breite: number
  tiefe: number
  hoehe: number
  /** #1359 — Waende mit Fenstern (Plan-Seiten). */
  fenster?: import('../types/location').FensterSeite[]
}

export interface SzeneGeraet {
  id: string
  name: string
  /** #1185 — Kennung fuers Schild: Kuerzel des Geraets (`effectiveShortName`). */
  kennung: string
  raumId?: string
  pos: Punkt3D
  /** Hoehe der Kabeltrasse ueber dem Geraet: knapp unter der Decke seines Raums. */
  trasseY: number
  /** #963 — Fussbodenhoehe des Raums, auf dem das Geraet steht (fuer das Ziehen in 3D). */
  bodenY: number
  /** #963 — ein Bodentank: liegt im Boden statt auf Tischhoehe. */
  bodentank: boolean
}

export interface SzeneKabel {
  id: string
  name: string
  farbe: string
  von: Punkt3D
  nach: Punkt3D
  tieLine: boolean
  /** Laeuft zwischen zwei verschiedenen Raeumen. */
  raumuebergreifend: boolean
  /**
   * Der gezeichnete Weg. Zwei Punkte (Luftlinie), solange nichts ueber den
   * Kabelweg bekannt ist; ueber einen Steigschacht sechs: hoch zur Trasse,
   * waagrecht zum Schacht, senkrecht auf die andere Etage, waagrecht zum
   * Ziel, hinunter.
   */
  punkte: Punkt3D[]
  /** Id des Schachts, durch den der Weg laeuft. */
  schachtId?: string
  /** Die Enden liegen auf verschiedenen Etagen. */
  etagenwechsel: boolean
  /** #1190 — Farbe der Signalart (Ebene), fuer den Schlauch. */
  signalFarbe: string
  /** #1190 — der Weg kommt aus gesetzten Stuetzpunkten (`Cable.fuehrung3d`). */
  gefuehrt: boolean
  /** #1190 — Laenge des gezeichneten Wegs in m, ohne Zuschlag. */
  laengeM: number
  /** #1190 — Luftlinie zwischen den Enden in m, zum Vergleich. */
  luftlinieM: number
}

/**
 * Ein Steigschacht: ein Rahmen, der als senkrechte Trasse durch alle Etagen
 * gezeichnet wird. Kabel zwischen Etagen laufen durch den naechstgelegenen.
 */
export interface SzeneSchacht {
  id: string
  name: string
  farbe: string
  x: number
  z: number
  breite: number
  tiefe: number
  yUnten: number
  yOben: number
}

export interface SzeneVerbindung {
  vonRaumId: string
  nachRaumId: string
  kabelIds: string[]
  von: Punkt3D
  nach: Punkt3D
  /** Wie `SzeneKabel.punkte`: zwei Punkte oder der Weg ueber den Schacht. */
  punkte: Punkt3D[]
}

/**
 * #1352 — ein Hallenplan (PDF oder Bild, #984) als Boden seiner Etage. Er
 * liegt genau dort, wo er auf dem Canvas liegt: dieselbe Rechnung wie fuer
 * die Raeume. Ist der Plan kalibriert, stimmt der Massstab sogar, denn die
 * Kalibrierung setzt `metersPer100px`.
 */
export interface SzenePlan {
  /** Etagenschluessel; `null` fuer den allgemeinen Plan. */
  etage: string | null
  /** #1381 — Id des Rahmens, wenn es der Plan eines Raums ist. Er liegt dann
   *  auf der Etage des Rahmens, knapp ueber dem Etagenplan. */
  rahmen?: string
  src: string
  /** Linke obere Ecke (Canvas) = x/z hier, in m. */
  x: number
  z: number
  /** Hoehe in m: Fussboden der Etage. */
  y: number
  breite: number
  tiefe: number
  deckkraft: number
}

/** #1356 — eine Notiz als Nadel ueber ihrer Stelle. */
export interface SzeneNotiz {
  id: string
  titel?: string
  offen: boolean
  /** Spitze der Nadel, in m. */
  pos: Punkt3D
}

export interface GebaeudeSzene {
  etagen: SzeneEtage[]
  plaene: SzenePlan[]
  raeume: SzeneRaum[]
  geraete: SzeneGeraet[]
  kabel: SzeneKabel[]
  verbindungen: SzeneVerbindung[]
  schaechte: SzeneSchacht[]
  notizen: SzeneNotiz[]
  /** Mittelpunkt und Ausdehnung — fuer die Kamera. */
  mitte: Punkt3D
  groesse: number
}

export interface SzenenOptionen {
  /** Meter je 100 px Canvas (Laengen-Schaetzung). */
  metersPer100px: number
  /** Geschosshoehe fuer Etagen ohne Hoehenangabe, in m. */
  geschosshoeheM: number
  /** Ids verborgener Rahmen/Geraete (lib/ansicht.ts) — sie fehlen in der Szene. */
  verborgeneRahmen?: ReadonlySet<string>
  verborgeneGeraete?: ReadonlySet<string>
  /** Schluessel ausgeblendeter Etagen — ihr Plan fehlt wie auf dem Canvas. */
  verborgeneEtagen?: ReadonlySet<string>
  /** Kabel, deren Ebene ausgeblendet ist, fehlen ebenfalls. */
  kabelSichtbar?: (c: Cable) => boolean
}

/** Geschosshoehe fuer Etagen ohne Hoehenangabe, solange niemand eine andere waehlt (m). */
export const STANDARD_GESCHOSSHOEHE_M = 4

/** Sichtbare Raumhoehe: etwas unter der Geschosshoehe, damit die Etagen getrennt bleiben. */
export const raumHoehe = (geschoss: number) => Math.max(1, geschoss * 0.75)

/**
 * Hoehe jeder Etage. Eine angegebene gilt. Eine fehlende wird von der
 * naechsten angegebenen aus um je eine Geschosshoehe gestapelt: UNTER der
 * ersten angegebenen nach unten (ein Keller liegt unter dem Erdgeschoss, nicht
 * auf seiner Hoehe), darueber nach oben. Ohne jede Angabe vom Boden aus.
 */
export function etagenHoehen(floors: readonly Floor[], geschosshoeheM: number): SzeneEtage[] {
  const bekannt = floors.map((f, i) => (f.elevationM !== undefined ? i : -1)).filter((i) => i >= 0)
  return floors.map((f, i) => {
    if (f.elevationM !== undefined) return { name: f.name, y: f.elevationM, hoeheAngenommen: false }
    const darunter = [...bekannt].reverse().find((k) => k < i)
    if (darunter !== undefined) {
      return { name: f.name, y: floors[darunter].elevationM! + (i - darunter) * geschosshoeheM, hoeheAngenommen: true }
    }
    const darueber = bekannt.find((k) => k > i)
    if (darueber !== undefined) {
      return { name: f.name, y: floors[darueber].elevationM! - (darueber - i) * geschosshoeheM, hoeheAngenommen: true }
    }
    return { name: f.name, y: i * geschosshoeheM, hoeheAngenommen: true }
  })
}

export function gebaeudeSzene(
  daten: {
    equipment: readonly EquipmentItem[]
    cables: readonly Cable[]
    locations: readonly LocationFrame[]
    floors: readonly Floor[]
    /** #1352 — Hallenplaene je Etage (`alleGrundrisse`). */
    plaene?: ReadonlyArray<{ etage: string | null; rahmen?: string; g: Grundriss }>
    /** #1356 — Notizen am Ort. */
    notizen?: readonly Notiz[]
    /** #1458 — Kabelwege, denen Kabel ueber `kabelwegId` folgen. */
    kabelwege?: readonly Kabelweg[]
  },
  opt: SzenenOptionen,
): GebaeudeSzene {
  const m = opt.metersPer100px / 100
  const etagen = etagenHoehen(daten.floors, opt.geschosshoeheM)
  const hoeheVonRahmen = (loc: LocationFrame): number => {
    const i = etagenIndex(etageVon(loc, daten.floors)?.name, daten.floors)
    return i >= 0 ? etagen[i].y : 0
  }

  const sichtbar = daten.locations.filter((l) => !opt.verborgeneRahmen?.has(l.id))
  // Schaechte stehen nicht als Raum auf einer Etage, sondern gehen durch alle:
  // vom tiefsten Boden bis unter die hoechste Decke.
  const tiefste = etagen.length > 0 ? Math.min(...etagen.map((e) => e.y)) : 0
  const hoechste = etagen.length > 0 ? Math.max(...etagen.map((e) => e.y)) : 0
  const schaechte: SzeneSchacht[] = sichtbar
    .filter((l) => l.steigschacht)
    .map((l) => ({
      id: l.id,
      name: l.name,
      farbe: l.color,
      x: (l.x + l.width / 2) * m,
      z: (l.y + l.height / 2) * m,
      breite: Math.max(0.3, l.width * m),
      tiefe: Math.max(0.3, l.height * m),
      yUnten: tiefste,
      yOben: hoechste + raumHoehe(opt.geschosshoeheM),
    }))

  const raeume: SzeneRaum[] = sichtbar
    .filter((l) => !l.steigschacht)
    .map((l) => ({
      id: l.id,
      name: l.name,
      ...(etageVon(l, daten.floors) ? { etage: etageVon(l, daten.floors)!.name } : {}),
      farbe: l.color,
      x: l.x * m,
      y: hoeheVonRahmen(l),
      z: l.y * m,
      breite: l.width * m,
      tiefe: l.height * m,
      hoehe: raumHoehe(opt.geschosshoeheM),
      ...(l.fenster?.length ? { fenster: l.fenster } : {}),
    }))

  // Ein Plan auf einer Etage, die es nicht (mehr) in der Liste gibt, und der
  // allgemeine Plan liegen auf 0 m — wie ein Raum ohne Etage. Verschwinden
  // duerfen sie nicht: der Plan ist im Projekt, also ist er zu sehen.
  const plaene: SzenePlan[] = (daten.plaene ?? [])
    .filter(({ etage }) => etage == null || !opt.verborgeneEtagen?.has(etagenSchluessel(etage)))
    .filter(({ rahmen }) => !rahmen || !opt.verborgeneRahmen?.has(rahmen))
    .map(({ etage, rahmen, g }) => {
      const i = etage == null ? -1 : etagenIndex(etage, daten.floors)
      return {
        etage,
        ...(rahmen ? { rahmen } : {}),
        src: g.src,
        x: g.x * m,
        z: g.y * m,
        y: i >= 0 ? etagen[i].y : 0,
        breite: g.width * m,
        tiefe: g.height * m,
        deckkraft: g.deckkraft,
      }
    })

  const geraetById = new Map<string, SzeneGeraet>()
  for (const e of daten.equipment) {
    if (opt.verborgeneGeraete?.has(e.id)) continue
    const loc = locationForEquipment(e, daten.locations)
    if (loc && opt.verborgeneRahmen?.has(loc.id)) continue
    const boden = loc ? hoeheVonRahmen(loc) : 0
    // Eine Kamera mit bekannter Hoehe (MultiCam, #910) steht auf ihr; alles
    // andere auf Tischhoehe — sichtbar ueber dem Boden, ohne etwas zu behaupten.
    // Ein Bodentank (#963) liegt buendig im Boden.
    const bt = istBodentank(e)
    const ueberBoden = bt ? 0.03 : (e.optik?.hoeheM ?? 0.8)
    geraetById.set(e.id, {
      id: e.id,
      name: e.name,
      kennung: effectiveShortName(e) || e.name,
      ...(loc ? { raumId: loc.id } : {}),
      pos: {
        x: (e.x + (e.width ?? 0) / 2) * m,
        y: boden + ueberBoden,
        z: (e.y + (e.height ?? 0) / 2) * m,
      },
      trasseY: boden + raumHoehe(opt.geschosshoeheM) * 0.95,
      bodenY: boden,
      bodentank: bt,
    })
  }

  const kabel: SzeneKabel[] = []
  const verbindungByKey = new Map<string, SzeneVerbindung>()
  const raumMitte = new Map(raeume.map((r) => [r.id, { x: r.x + r.breite / 2, y: r.y + r.hoehe, z: r.z + r.tiefe / 2 }]))
  for (const c of daten.cables) {
    if (opt.kabelSichtbar && !opt.kabelSichtbar(c)) continue
    const von = geraetById.get(c.fromEquipmentId)
    const nach = geraetById.get(c.toEquipmentId)
    if (!von || !nach) continue
    const raumuebergreifend = !!von.raumId && !!nach.raumId && von.raumId !== nach.raumId
    const fuehrung = wirksameFuehrung(c, daten.kabelwege)
    const gefuehrt = (fuehrung?.length ?? 0) > 0
    // #1190 — gesetzte Stuetzpunkte gehen vor: dann ist der Weg bekannt und
    // nicht mehr aus Trasse und Schacht abgeleitet.
    const weg = gefuehrt
      ? { punkte: [von.pos, ...fuehrung!.map((p) => punktAusFuehrung(p, opt.metersPer100px)), nach.pos] }
      : wegUeberSchacht(von.pos, von.trasseY, nach.pos, nach.trasseY, schaechte)
    kabel.push({
      id: c.id,
      name: c.cableNumber || c.name,
      farbe: c.color || styleForLayer(c.layer).color,
      signalFarbe: styleForLayer(c.layer).color,
      gefuehrt,
      laengeM: streckenLaengeM(weg.punkte),
      luftlinieM: streckenLaengeM([von.pos, nach.pos]),
      von: von.pos,
      nach: nach.pos,
      tieLine: !!c.isTieLine,
      raumuebergreifend,
      punkte: weg.punkte,
      ...('schachtId' in weg && weg.schachtId ? { schachtId: weg.schachtId } : {}),
      etagenwechsel: Math.abs(von.trasseY - nach.trasseY) >= 0.01,
    })
    if (raumuebergreifend) {
      // Richtungsunabhaengig: A→B und B→A sind dieselbe Verbindung zweier Raeume.
      const [a, b] = [von.raumId!, nach.raumId!].sort()
      const key = `${a}\u0000${b}`
      const v = verbindungByKey.get(key)
      if (v) v.kabelIds.push(c.id)
      else if (raumMitte.has(a) && raumMitte.has(b)) {
        const va = raumMitte.get(a)!
        const vb = raumMitte.get(b)!
        verbindungByKey.set(key, {
          vonRaumId: a,
          nachRaumId: b,
          kabelIds: [c.id],
          von: va,
          nach: vb,
          punkte: wegUeberSchacht(va, va.y, vb, vb.y, schaechte).punkte,
        })
      }
    }
  }

  // #1356 — eine Notiz steht auf dem Boden ihres Raums, die Spitze auf
  // Augenhoehe. Ohne Raum auf 0 m wie ein Geraet ohne Raum. Ein verborgener
  // Raum verbirgt auch seine Notizen.
  const notizen: SzeneNotiz[] = []
  for (const n of daten.notizen ?? []) {
    const ort = notizOrt(n, daten)
    if (!ort) continue
    const raum = notizRaum(n, ort, daten.locations)
    if (raum && opt.verborgeneRahmen?.has(raum.id)) continue
    notizen.push({
      id: n.id,
      ...(n.titel ? { titel: n.titel } : {}),
      offen: istOffen(n),
      pos: { x: ort.x * m, y: (raum ? hoeheVonRahmen(raum) : 0) + 1.6, z: ort.y * m },
    })
  }

  const punkte = [
    ...raeume.flatMap((r) => [
      { x: r.x, y: r.y, z: r.z },
      { x: r.x + r.breite, y: r.y + r.hoehe, z: r.z + r.tiefe },
    ]),
    ...[...geraetById.values()].map((g) => g.pos),
    ...plaene.flatMap((p) => [
      { x: p.x, y: p.y, z: p.z },
      { x: p.x + p.breite, y: p.y, z: p.z + p.tiefe },
    ]),
    ...schaechte.flatMap((sch) => [
      { x: sch.x, y: sch.yUnten, z: sch.z },
      { x: sch.x, y: sch.yOben, z: sch.z },
    ]),
  ]
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (const p of punkte) {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z)
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z)
  }
  const leer = punkte.length === 0
  const mitte = leer ? { x: 0, y: 0, z: 0 } : { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 }
  const groesse = leer ? 10 : Math.max(5, max.x - min.x, max.y - min.y, max.z - min.z)

  return { etagen, plaene, raeume, geraete: [...geraetById.values()], kabel, verbindungen: [...verbindungByKey.values()], schaechte, notizen, mitte, groesse }
}

/**
 * Der Weg zwischen zwei Punkten auf VERSCHIEDENEN Etagen, wenn es einen
 * Steigschacht gibt: hoch zur Trasse, waagrecht zum Schacht, senkrecht
 * hinauf oder hinab, waagrecht zum Ziel, hinunter.
 *
 * Gewaehlt wird der Schacht mit dem kuerzesten waagrechten Umweg. Auf
 * derselben Etage oder ohne Schacht bleibt es die Luftlinie — was der Plan
 * nicht weiss, zeichnet die Ansicht nicht als Trasse.
 */
export function wegUeberSchacht(
  von: Punkt3D,
  vonTrasseY: number,
  nach: Punkt3D,
  nachTrasseY: number,
  schaechte: readonly SzeneSchacht[],
): { punkte: Punkt3D[]; schachtId?: string } {
  const luftlinie = { punkte: [von, nach] }
  if (schaechte.length === 0 || Math.abs(vonTrasseY - nachTrasseY) < 0.01) return luftlinie
  const flach = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
  const schacht = [...schaechte].sort(
    (a, b) => flach(von, a) + flach(a, nach) - (flach(von, b) + flach(b, nach)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )[0]
  return {
    schachtId: schacht.id,
    punkte: [
      von,
      { x: von.x, y: vonTrasseY, z: von.z },
      { x: schacht.x, y: vonTrasseY, z: schacht.z },
      { x: schacht.x, y: nachTrasseY, z: schacht.z },
      { x: nach.x, y: nachTrasseY, z: nach.z },
      nach,
    ].filter((p, i, alle) => i === 0 || flach(p, alle[i - 1]) > 1e-6 || Math.abs(p.y - alle[i - 1].y) > 1e-6),
  }
}

/**
 * #963 — die Umkehrung der Geraeteposition: ein in 3D gezogener Punkt
 * (x/z in Metern) zurueck auf die Canvas-Koordinate des Geraets (linke obere
 * Ecke in px). Die 3D-Ansicht hat keine eigene Position; wer dort zieht,
 * verschiebt das Geraet auf dem Canvas — sonst gaebe es zwei Wahrheiten.
 */
export function canvasPositionAus3D(
  geraet: { width?: number; height?: number },
  xM: number,
  zM: number,
  metersPer100px: number,
): { x: number; y: number } {
  const m = metersPer100px / 100
  return {
    x: Math.round(xM / m - (geraet.width ?? 0) / 2),
    y: Math.round(zM / m - (geraet.height ?? 0) / 2),
  }
}
