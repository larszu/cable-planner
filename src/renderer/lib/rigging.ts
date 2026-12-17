// ───────────────────────────────────────────────────────────────────────────
// Rigging, Stufe 1 (Struktur-Check) und Stufe 2 (Lastsummen) — Epic #1404,
// Welle 2 (#1407). REIN, ohne three.js, auf `raumSzene`.
//
// ALLES HIER IST RICHTWERT, KEINE FREIGABE. Statisch unbestimmte Systeme
// (drei oder mehr Auflager) rechnet Stufe 2 nur als Naeherung („halbes
// Nachbarfeld") und sagt das im Befund; sie sind von einer qualifizierten
// Person zu bewerten. Die Worte „geprueft" und „nachgewiesen" kommen in den
// Texten nicht vor.
//
// Stufe 1 braucht keine Herstellerdaten. Stufe 2 braucht fuer die Feldpruefung
// Querschnittsdaten (`Querschnitt`); die erfassten Hersteller-Typen stehen in
// `riggingQuerschnitte.ts`, je Tabelle mit Quellenlink, nichts geschaetzt.
// ───────────────────────────────────────────────────────────────────────────
import type { CheckFinding } from '../types/checkFinding'
import type { RaumObjekt } from '../types/raum'
import { raumSzene, type Gewichtssumme, type RaumSzene } from './raumSzene'
import { einsetzen } from './platzhalter'
import { wandSumme } from './ledWall'
import type { LedPanelType, LedWall } from '../types/ledWall'

export const STANDARD_GELB_SCHWELLE = 0.8
export const STANDARD_DYNAMIKFAKTOR = 1.2
export const STANDARD_ANSCHLAG_TOLERANZ_M = 0.05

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

export interface RiggingOptionen {
  gelbSchwelle?: number
  dynamikfaktor?: number
  anschlagToleranzM?: number
  querschnitte?: readonly Querschnitt[]
  /** Kabelgewicht je Objekt-Id in kg (kg/m x Laenge, aus den Kabeldaten). */
  kabelKg?: Readonly<Record<string, number>>
}

export interface ZugErgebnis {
  id: string
  name: string
  traegerId: string
  /** Last auf diesem Zug in kg (ohne Dynamik); bei >= 3 Auflagern eine Naeherung. */
  kg: number
  mindestens: boolean
  naeherung: boolean
  /** Mit Dynamikfaktor gegen WLL; `undefined`, wenn die WLL fehlt. */
  auslastung?: number
}

export interface FeldErgebnis {
  traegerId: string
  von: string
  nach: string
  spanM: number
  kg: number
  zulaessigKg?: number
  auslastung?: number
}

export interface RiggingErgebnis {
  befunde: CheckFinding[]
  /** Gewichtsbilanz je Objekt inkl. Kabel. */
  summen: Map<string, Gewichtssumme>
  zuege: ZugErgebnis[]
  felder: FeldErgebnis[]
  /** Eingaben und Grenzwerte, wie sie gerechnet wurden (fuer das Protokoll in Welle 3). */
  annahmen: { gelbSchwelle: number; dynamikfaktor: number; anschlagToleranzM: number }
}

const f = (
  id: string, severity: CheckFinding['severity'], category: string, schluessel: string, message: string,
  werte: Record<string, string | number>, equipmentId?: string,
): CheckFinding => ({ id, severity, category, schluessel, werte, message: einsetzen(message, werte), ...(equipmentId ? { equipmentId } : {}) })

/** Linear zwischen den Stuetzstellen; ausserhalb: nicht angegeben (nie extrapoliert). */
export function interpoliere(tabelle: readonly Stuetzstelle[] | undefined, spanM: number): number | undefined {
  if (!tabelle || tabelle.length === 0) return undefined
  const t = [...tabelle].sort((a, b) => a.spanM - b.spanM)
  if (spanM < t[0]!.spanM || spanM > t[t.length - 1]!.spanM) return undefined
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1]!
    const b = t[i]!
    if (spanM <= b.spanM) return b.spanM === a.spanM ? b.kg : a.kg + ((b.kg - a.kg) * (spanM - a.spanM)) / (b.spanM - a.spanM)
  }
  return undefined
}

const enden = (t: RaumObjekt): [{ x: number; y: number }, { x: number; y: number }] | undefined => {
  if (t.laengeM === undefined) return undefined
  const a = ((t.drehungDeg ?? 0) * Math.PI) / 180
  return [
    { x: t.lage.xM, y: t.lage.yM },
    { x: t.lage.xM + Math.cos(a) * t.laengeM, y: t.lage.yM + Math.sin(a) * t.laengeM },
  ]
}

const ampel = (a: number, gelb: number): 'error' | 'warning' | null => (a >= 1 ? 'error' : a >= gelb ? 'warning' : null)

export function rigging(objekte: readonly RaumObjekt[], opt: RiggingOptionen = {}, vorhandeneSzene?: RaumSzene): RiggingErgebnis {
  const gelb = opt.gelbSchwelle ?? STANDARD_GELB_SCHWELLE
  const dyn = opt.dynamikfaktor ?? STANDARD_DYNAMIKFAKTOR
  const tol = opt.anschlagToleranzM ?? STANDARD_ANSCHLAG_TOLERANZ_M
  const szene = vorhandeneSzene ?? raumSzene(objekte)
  const pos = new Map(szene.objekte.map((s) => [s.id, s]))
  const kabel = opt.kabelKg ?? {}
  const befunde: CheckFinding[] = []
  const zuege: ZugErgebnis[] = []
  const felder: FeldErgebnis[] = []
  const traversen = objekte.filter((o) => o.typ === 'traverse')
  const kinderVon = (id: string) => objekte.filter((o) => o.traegerId === id)
  const kg = (o: RaumObjekt): number | undefined => pos.get(o.id)?.eigenKg

  // ── Stufe 1 ────────────────────────────────────────────────────────────
  const raeumeMitTraverse = new Set(traversen.map((t) => t.raumId ?? ''))
  for (const o of objekte) {
    if (o.typ === 'geraet' && !o.traegerId && raeumeMitTraverse.has(o.raumId ?? '')) {
      befunde.push(f(`rigging-no-carrier:${o.id}`, 'warning', 'Rigging', 'rigging.noCarrier', 'Load "{name}" hangs on nothing.', { name: o.name }, o.id))
    }
    if (o.traegerId && kg(o) === undefined && o.typ !== 'kettenzug') {
      befunde.push(f(`rigging-ohne-gewicht:${o.id}`, 'info', 'Rigging', 'rigging.noWeight', 'Load "{name}" has no known weight; sums read "at least".', { name: o.name }, o.id))
    }
  }
  for (const t of traversen) {
    const zuegeAn = kinderVon(t.id).filter((k) => k.typ === 'kettenzug')
    const noetig = t.ecke ? 3 : 2
    if (zuegeAn.length < noetig) {
      befunde.push(f(`rigging-auflager:${t.id}`, 'error', 'Rigging', 'rigging.supports', 'Truss "{name}" has {n} supports, at least {min} are needed.', { name: t.name, n: zuegeAn.length, min: noetig }, t.id))
    }
    for (const k of kinderVon(t.id)) {
      if (k.lastLaengeM !== undefined && t.laengeM !== undefined && (k.versatz?.entlangM ?? 0) + k.lastLaengeM > t.laengeM + 1e-9) {
        befunde.push(f(`rigging-streckenlast:${k.id}`, 'error', 'Rigging', 'rigging.udlTooLong', 'The distributed load "{name}" is longer than its truss.', { name: k.name }, k.id))
      }
      if (k.versatz?.gurt === 'oben' || k.versatz?.gurt === 'seitlich') {
        befunde.push(f(`rigging-einseitig:${k.id}`, 'warning', 'Rigging', 'rigging.oneSided', 'Load "{name}" hangs on the top or side chord: stability needs a look.', { name: k.name }, k.id))
      }
    }
  }
  for (let i = 0; i < traversen.length; i++) {
    for (let j = i + 1; j < traversen.length; j++) {
      const a = traversen[i]!
      const b = traversen[j]!
      const ea = enden(a)
      const eb = enden(b)
      if (!ea || !eb || !a.profilId || !b.profilId || a.profilId === b.profilId) continue
      const stoss = ea.some((p) => eb.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.02))
      if (stoss) befunde.push(f(`rigging-querschnitt:${a.id}:${b.id}`, 'error', 'Rigging', 'rigging.section', 'Trusses "{a}" and "{b}" meet with different cross sections.', { a: a.name, b: b.name }, a.id))
    }
  }
  for (const z of objekte.filter((o) => o.typ === 'kettenzug' && o.anschlagId)) {
    const anschlag = pos.get(z.anschlagId!)
    const zp = pos.get(z.id)
    if (!anschlag || !zp) continue
    const d = Math.hypot(zp.pos.x - anschlag.pos.x, zp.pos.y - anschlag.pos.y)
    if (d > tol) {
      befunde.push(f(`rigging-anschlag:${z.id}`, 'warning', 'Rigging', 'rigging.offLine', 'Hoist "{name}" is {cm} cm off its house rigging point.', { name: z.name, cm: Math.round(d * 100) }, z.id))
    }
  }

  // ── Stufe 2 ────────────────────────────────────────────────────────────
  const summen = new Map<string, Gewichtssumme>()
  for (const [id, s] of szene.summen) {
    const zusatz = Object.entries(kabel).filter(([k]) => k === id).reduce((a, [, v]) => a + v, 0)
    summen.set(id, { ...s, kg: Number((s.kg + zusatz).toFixed(3)) })
  }
  // Kabel haengen an ihrem Objekt: die Summe des Traegers nimmt sie mit.
  for (const t of traversen) {
    let extra = 0
    for (const k of kinderVon(t.id)) extra += kabel[k.id] ?? 0
    if (extra > 0) {
      const s = summen.get(t.id)!
      summen.set(t.id, { ...s, kg: Number((s.kg + extra).toFixed(3)) })
    }
  }

  for (const t of traversen) {
    const eigen = kg(t)
    const L = t.laengeM
    const zugListe = kinderVon(t.id)
      .filter((k) => k.typ === 'kettenzug')
      .sort((a, b) => (a.versatz?.entlangM ?? 0) - (b.versatz?.entlangM ?? 0))
    if (L === undefined || zugListe.length < 2) continue
    // Lasten als (Ort entlang der Achse, kg); die Traverse selbst gleichmaessig
    // als Mittelpunktlast (Schwerpunkt).
    const lasten: Array<{ s: number; kg: number; unbekannt: boolean }> = [{ s: L / 2, kg: eigen ?? 0, unbekannt: eigen === undefined }]
    for (const k of kinderVon(t.id)) {
      if (k.typ === 'kettenzug') continue
      const w = kg(k)
      const s0 = k.versatz?.entlangM ?? 0
      lasten.push({ s: k.lastLaengeM ? s0 + k.lastLaengeM / 2 : s0, kg: (w ?? 0) + (kabel[k.id] ?? 0), unbekannt: w === undefined })
    }
    const unbekannt = lasten.some((l) => l.unbekannt)
    const s = zugListe.map((z) => z.versatz?.entlangM ?? 0)
    const reaktion: number[] = new Array(zugListe.length).fill(0)
    if (zugListe.length === 2) {
      const [a, b] = s as [number, number]
      const span = b - a
      if (span > 0) {
        for (const l of lasten) {
          reaktion[1]! += (l.kg * (l.s - a)) / span
          reaktion[0]! += (l.kg * (b - l.s)) / span
        }
      }
    } else {
      // Naeherung: jedes Feld als Einfeldtraeger, die Last teilt sich auf die
      // beiden Zuege des Feldes; ausserhalb der Zuege traegt der naechste allein.
      for (const l of lasten) {
        if (l.s <= s[0]!) reaktion[0]! += l.kg
        else if (l.s >= s[s.length - 1]!) reaktion[s.length - 1]! += l.kg
        else {
          const i = s.findIndex((x) => x >= l.s)
          const w = (s[i]! - l.s) / (s[i]! - s[i - 1]!)
          reaktion[i - 1]! += l.kg * w
          reaktion[i]! += l.kg * (1 - w)
        }
      }
    }
    zugListe.forEach((z, i) => {
      const last = Number((reaktion[i]! + (kg(z) ?? 0)).toFixed(3))
      const wll = z.wllKg
      const auslastung = wll && wll > 0 ? (last * dyn) / wll : undefined
      zuege.push({ id: z.id, name: z.name, traegerId: t.id, kg: last, mindestens: unbekannt, naeherung: zugListe.length > 2, ...(auslastung !== undefined ? { auslastung } : {}) })
      if (auslastung === undefined) {
        befunde.push(f(`rigging-wll:${z.id}`, 'info', 'Rigging', 'rigging.noWll', 'Hoist "{name}" has no working load limit; no utilisation can be shown.', { name: z.name }, z.id))
      } else {
        const sev = ampel(auslastung, gelb)
        if (sev) {
          befunde.push(f(`rigging-zug:${z.id}`, sev, 'Rigging', 'rigging.hoistLoad', 'Hoist "{name}": {kg} kg{min} x {dyn} against {wll} kg = {pct} % (guide value, not a release{approx}).', {
            name: z.name, kg: last, min: unbekannt ? ' (at least)' : '', dyn, wll: wll!, pct: Math.round(auslastung * 100), approx: zugListe.length > 2 ? '; approximation for 3 or more supports' : '',
          }, z.id))
        }
      }
    })
    // Felder zwischen zwei Zuegen, als Einfeldtraeger gegen die Tabelle.
    const q = t.profilId ? opt.querschnitte?.find((x) => x.id === t.profilId) : undefined
    if (t.profilId && opt.querschnitte && !q) {
      befunde.push(f(`rigging-ohne-querschnitt:${t.id}`, 'info', 'Rigging', 'rigging.noSection', 'Truss "{name}": no table for cross section "{profil}"; the fields cannot be compared.', { name: t.name, profil: t.profilId }, t.id))
    }
    for (let i = 1; i < zugListe.length; i++) {
      const a = s[i - 1]!
      const b = s[i]!
      const span = b - a
      const inFeld = lasten.filter((l) => l.s >= a && l.s <= b)
      const last = Number(inFeld.reduce((acc, l) => acc + l.kg, 0).toFixed(3))
      const udl = interpoliere(q?.udl, span)
      const cpl = interpoliere(q?.cpl, span)
      // Gemischte Lasten: konservativ das unguenstigste Tabellenbild.
      const zul = [udl, cpl].filter((v): v is number => v !== undefined)
      const zulaessig = zul.length ? Math.min(...zul) : undefined
      const auslastung = zulaessig ? (last * dyn) / zulaessig : undefined
      felder.push({ traegerId: t.id, von: zugListe[i - 1]!.id, nach: zugListe[i]!.id, spanM: span, kg: last, ...(zulaessig ? { zulaessigKg: zulaessig, auslastung } : {}) })
      const sev = auslastung !== undefined ? ampel(auslastung, gelb) : null
      if (sev) {
        befunde.push(f(`rigging-feld:${t.id}:${i}`, sev, 'Rigging', 'rigging.fieldLoad', 'Truss "{name}", field {n}: {kg} kg x {dyn} against {zul} kg = {pct} % (guide value, not a release; conservative table match).', {
          name: t.name, n: i, kg: last, dyn, zul: Math.round(zulaessig!), pct: Math.round(auslastung! * 100),
        }, t.id))
      }
    }
  }
  return { befunde, summen, zuege, felder, annahmen: { gelbSchwelle: gelb, dynamikfaktor: dyn, anschlagToleranzM: tol } }
}

/**
 * LED-Waende (#881) als Last: Gewicht = Panel-Typ x Kacheln, aber nur, wenn der
 * Typ ein Gewicht nennt und das Objekt keines hat. Fehlt es, bleibt es
 * unbekannt (Summen sagen „mindestens"), nie 0 kg.
 */
export function mitLedGewichten(
  objekte: readonly RaumObjekt[], waende: readonly LedWall[] = [], typen: readonly LedPanelType[] = [],
): RaumObjekt[] {
  return objekte.map((o) => {
    if (!o.ledWandId || o.gewicht?.kg !== undefined) return o
    const wand = waende.find((w) => w.id === o.ledWandId)
    const typ = wand ? typen.find((t) => t.id === wand.panelTypeId) : undefined
    const kg = wand && typ ? wandSumme(typ, wand.columns, wand.rows).weightKg : undefined
    if (kg === undefined) return o
    return { ...o, gewicht: { kg, herkunft: 'planned', ...(typ?.manufacturerUrl ? { quelle: typ.manufacturerUrl } : {}) } }
  })
}

/** Haengepunkt-Liste fuer den Einmesslaser (#1366): ein Zug je Zeile, x/y in m. */
export function haengepunktCsv(objekte: readonly RaumObjekt[], szene: RaumSzene = raumSzene(objekte)): string {
  const pos = new Map(szene.objekte.map((s) => [s.id, s]))
  const zeilen = ['Name;Traeger;x_m;y_m;Hoehe_m']
  for (const o of objekte.filter((x) => x.typ === 'kettenzug' || x.typ === 'anschlusspunkt')) {
    const p = pos.get(o.id)
    if (!p) continue
    zeilen.push([o.name, p.positionName ?? '', p.pos.x.toFixed(3), p.pos.y.toFixed(3), p.pos.z.toFixed(3)].join(';'))
  }
  return zeilen.join('\n')
}

/** Zaehlung: Motoren/Kettenzuege und Anschlagmittel (Dead Hang, Bridle) nach Typ. */
export function riggingZaehlung(objekte: readonly RaumObjekt[]): Record<'kettenzug' | 'deadhang' | 'bridle' | 'traverse', number> {
  const z = { kettenzug: 0, deadhang: 0, bridle: 0, traverse: 0 }
  for (const o of objekte) if (o.typ in z) z[o.typ as keyof typeof z] += 1
  return z
}
