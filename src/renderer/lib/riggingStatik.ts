// ───────────────────────────────────────────────────────────────────────────
// Rigging, Stufe 3 (Welle 3 = #1408): statisch unbestimmte Traversen mit
// drei oder mehr Kettenzuegen als Stabwerk rechnen (`stabwerk.ts`),
// Sensitivitaet, Rechenprotokoll, PyNite-Export.
//
// ALLES HIER IST RICHTWERT, KEINE FREIGABE. Statisch unbestimmte Systeme sind
// von einer qualifizierten Person zu bewerten. Die Gegenprobe gegen PyNite
// laeuft als Golden-Test (tests/stabwerkGolden.test.ts) und steht im Protokoll.
//
// Modell: ebene Traverse in der vertikalen Ebene (Ersatzbalken, E·I aus der
// Herstellerdurchbiegung unter der CPL-Last), Ketten als Zug-Stäbe nach oben.
// Nicht im Umfang: Wind, Lastkombinationen, Theorie 2. Ordnung, Ecken/Bogen.
// ───────────────────────────────────────────────────────────────────────────
import type { CheckFinding } from '../types/checkFinding'
import type { RaumObjekt } from '../types/raum'
import { einsetzen } from './platzhalter'
import { STANDARD_ANSCHLAG_TOLERANZ_M, STANDARD_DYNAMIKFAKTOR, STANDARD_GELB_SCHWELLE, type RiggingOptionen } from './rigging'
import type { Querschnitt } from '../avplan/rigging'
import { raumSzene, type RaumSzene } from './raumSzene'
import { G_ERDE, loeseStabwerk, type SErgebnis, type SModell } from './stabwerk'

export const RICHTWERT_SATZ = 'Richtwert, keine Freigabe; statisch unbestimmte Systeme sind von einer qualifizierten Person zu bewerten.'
export const NORMBEZUG = ['DIN EN 17115', 'DGUV Information 215-313']
export const GEGENPROBE_TEXT = 'Automatische Gegenprobe des Rechenkerns gegen PyNite (Golden-Tests in tests/stabwerkGolden.test.ts, Referenzwerte aus scripts/pynite-golden/erzeuge.py).'

/** Annahme: Kettenquerschnitt, wenn nichts bekannt ist (EA in N): ca. 30 mm2 Stahl. */
export const KETTE_EA_N = 6.3e6
export const KETTE_LAENGE_VORGABE_M = 2

const E_ERSATZ = 70e9
const A_ERSATZ = 1e-3

export interface ZugStatik {
  id: string
  name: string
  /** Last in kg (ohne Dynamik). */
  kg: number
  /** Mit Dynamikfaktor gegen WLL. */
  auslastung?: number
  ausgefallen: boolean
  /** Hoechste Last bei Sensitivitaet (ein Zug nach dem anderen um die Toleranz zu kurz), in kg. */
  maxKgSensitivitaet: number
}

export interface TraegerStatik {
  traegerId: string
  name: string
  eiNm2: number
  eiQuelle: string
  zuege: ZugStatik[]
  maxDurchbiegungMm: number
  gleichgewichtsRestN: number
  mindestens: boolean
  annahmen: string[]
}

export interface StatikErgebnis {
  befunde: CheckFinding[]
  traeger: TraegerStatik[]
  modelle: Array<{ traegerId: string; modell: SModell }>
  annahmen: { gelbSchwelle: number; dynamikfaktor: number; anschlagToleranzM: number }
}

const f = (
  id: string, severity: CheckFinding['severity'], schluessel: string, message: string,
  werte: Record<string, string | number>, equipmentId?: string,
): CheckFinding => ({ id, severity, category: 'Rigging', schluessel, werte, message: einsetzen(message, werte), ...(equipmentId ? { equipmentId } : {}) })

/** E·I in Nm2 aus der Herstellerdurchbiegung: delta = P L^3 / (48 E I), nahe der Spannweite. */
export function eiAusTabelle(q: Querschnitt, spanM: number): number | undefined {
  if (!q.cpl || !q.cplDurchbiegungMm?.length) return undefined
  const naechste = [...q.cplDurchbiegungMm].sort((a, b) => Math.abs(a.spanM - spanM) - Math.abs(b.spanM - spanM))[0]!
  const p = q.cpl.find((s) => s.spanM === naechste.spanM)
  if (!p || naechste.mm <= 0) return undefined
  return (p.kg * G_ERDE * naechste.spanM ** 3) / (48 * (naechste.mm / 1000))
}

interface Eingabe {
  modell: SModell
  zugIds: string[]
  namen: Map<string, string>
  wll: Map<string, number | undefined>
  mindestens: boolean
  annahmen: string[]
  eiNm2: number
  eiQuelle: string
}

/** Baut das ebene Stabwerk einer Traverse; `undefined`, wenn Daten fehlen (Grund in `fehlt`). */
function baue(
  t: RaumObjekt, objekte: readonly RaumObjekt[], szene: RaumSzene, q: Querschnitt | undefined, kabel: Readonly<Record<string, number>>,
): Eingabe | { fehlt: string } {
  const L = t.laengeM
  if (L === undefined) return { fehlt: 'length' }
  if (t.ecke) return { fehlt: 'corner' }
  const pos = new Map(szene.objekte.map((s) => [s.id, s]))
  const kinder = objekte.filter((o) => o.traegerId === t.id)
  const zuege = kinder.filter((k) => k.typ === 'kettenzug').sort((a, b) => (a.versatz?.entlangM ?? 0) - (b.versatz?.entlangM ?? 0))
  const spans = zuege.slice(1).map((z, i) => (z.versatz?.entlangM ?? 0) - (zuege[i]!.versatz?.entlangM ?? 0))
  const maxSpan = Math.max(...spans)
  const ei = q ? eiAusTabelle(q, maxSpan) : undefined
  if (!q || ei === undefined) return { fehlt: 'section' }
  const annahmen: string[] = [
    `E·I der Traverse ${t.name} aus der Herstellerdurchbiegung (${q.name}), Quelle: ${q.quelle}`,
    'Ersatzbalken in der vertikalen Ebene, Theorie 1. Ordnung, linear-elastisch',
    `Ketten als Zug-Stäbe, EA = ${KETTE_EA_N.toExponential(1)} N (Annahme ca. 30 mm2 Stahl)`,
  ]
  const xs = new Set<number>([0, L])
  for (const k of kinder) xs.add(Math.min(L, Math.max(0, (k.versatz?.entlangM ?? 0) + (k.typ !== 'kettenzug' && k.lastLaengeM ? k.lastLaengeM / 2 : 0))))
  const sorted = [...xs].sort((a, b) => a - b)
  const knoten: SModell['knoten'] = []
  const staebe: SModell['staebe'] = []
  const lasten: SModell['lasten'] = []
  sorted.forEach((x, i) => knoten.push({ id: `n${i}`, x, y: 0, z: 0, fest: [i === 0, true, false, true, false, true] }))
  const knotenBei = (x: number) => `n${sorted.findIndex((v) => Math.abs(v - x) < 1e-9)}`
  for (let i = 0; i + 1 < sorted.length; i++) {
    staebe.push({ id: `s${i}`, von: `n${i}`, nach: `n${i + 1}`, e: E_ERSATZ, a: A_ERSATZ, iy: ei / E_ERSATZ, iz: ei / E_ERSATZ })
  }
  let mindestens = false
  const addLast = (nid: string, kg: number | undefined, extraKg = 0) => {
    if (kg === undefined) mindestens = true
    const m = (kg ?? 0) + extraKg
    if (m > 0) lasten.push({ knoten: nid, fz: -m * G_ERDE })
  }
  // Eigengewicht gleichmaessig auf die Knoten (Einzugslaenge)
  const eigen = pos.get(t.id)?.eigenKg
  if (eigen === undefined) mindestens = true
  sorted.forEach((x, i) => {
    const einzug = ((sorted[i + 1] ?? x) - (sorted[i - 1] ?? x)) / 2
    if (eigen !== undefined && L > 0) addLast(`n${i}`, (eigen * einzug) / L)
  })
  const namen = new Map<string, string>()
  const wll = new Map<string, number | undefined>()
  const zugIds: string[] = []
  for (const k of kinder) {
    if (k.typ === 'kettenzug') {
      const x = Math.min(L, Math.max(0, k.versatz?.entlangM ?? 0))
      const nid = knotenBei(x)
      const anschlag = k.anschlagId ? pos.get(k.anschlagId) : undefined
      const zp = pos.get(k.id)
      let h = anschlag && zp ? anschlag.pos.z - zp.pos.z : k.kettenlaengeM
      if (h === undefined || h <= 0) { h = KETTE_LAENGE_VORGABE_M; annahmen.push(`chain length of ${k.name} unknown, ${KETTE_LAENGE_VORGABE_M} m assumed`) }
      const dn = `d_${k.id}`
      knoten.push({ id: dn, x, y: 0, z: h, fest: [true, true, true, true, true, true] })
      staebe.push({ id: k.id, von: nid, nach: dn, e: KETTE_EA_N, a: 1, iy: 1e-12, iz: 1e-12, nurZug: true })
      addLast(nid, pos.get(k.id)?.eigenKg)
      namen.set(k.id, k.name)
      wll.set(k.id, k.wllKg)
      zugIds.push(k.id)
    } else {
      const x = Math.min(L, Math.max(0, (k.versatz?.entlangM ?? 0) + (k.lastLaengeM ? k.lastLaengeM / 2 : 0)))
      addLast(knotenBei(x), pos.get(k.id)?.eigenKg, kabel[k.id] ?? 0)
    }
  }
  return { modell: { knoten, staebe, lasten }, zugIds, namen, wll, mindestens, annahmen, eiNm2: ei, eiQuelle: q.quelle }
}

function mitVorspann(m: SModell, id: string, v: number): SModell {
  return { ...m, staebe: m.staebe.map((s) => (s.id === id ? { ...s, vorspannM: v } : s)) }
}

const kg = (n: number) => n / G_ERDE

/**
 * Rechnet jede Traverse mit drei oder mehr Kettenzuegen als Stabwerk, jeden Zug
 * einzeln um die Toleranz zu kurz (Sensitivitaet) und liefert Befunde.
 */
export function riggingStatik(objekte: readonly RaumObjekt[], opt: RiggingOptionen = {}, vorhandeneSzene?: RaumSzene): StatikErgebnis {
  const gelb = opt.gelbSchwelle ?? STANDARD_GELB_SCHWELLE
  const dyn = opt.dynamikfaktor ?? STANDARD_DYNAMIKFAKTOR
  const tol = opt.anschlagToleranzM ?? STANDARD_ANSCHLAG_TOLERANZ_M
  const szene = vorhandeneSzene ?? raumSzene(objekte)
  const befunde: CheckFinding[] = []
  const traeger: TraegerStatik[] = []
  const modelle: StatikErgebnis['modelle'] = []
  for (const t of objekte.filter((o) => o.typ === 'traverse')) {
    const nZug = objekte.filter((o) => o.traegerId === t.id && o.typ === 'kettenzug').length
    if (nZug < 3) continue
    const q = t.profilId ? opt.querschnitte?.find((x) => x.id === t.profilId) : undefined
    const e = baue(t, objekte, szene, q, opt.kabelKg ?? {})
    if ('fehlt' in e) {
      const text: Record<string, string> = {
        length: 'Truss "{name}" has no length; the statics were not calculated.',
        corner: 'Truss "{name}" has a corner or arc; the planar model does not cover it.',
        section: 'Truss "{name}": no cross section with deflection data; the statics were not calculated.',
      }
      befunde.push(f(`statik-ohne-daten:${t.id}`, 'info', 'rigging.statics.noData', text[e.fehlt]!, { name: t.name }, t.id))
      continue
    }
    let erg: SErgebnis
    try { erg = loeseStabwerk(e.modell) } catch {
      befunde.push(f(`statik-instabil:${t.id}`, 'error', 'rigging.statics.unstable', 'Truss "{name}": the supports leave the system unstable (hoists slack); no result.', { name: t.name }, t.id))
      continue
    }
    const zuege: ZugStatik[] = e.zugIds.map((id) => {
      const last = kg(erg.zugkraft.get(id) ?? 0)
      const w = e.wll.get(id)
      return { id, name: e.namen.get(id)!, kg: Number(last.toFixed(1)), ...(w && w > 0 ? { auslastung: (last * dyn) / w } : {}), ausgefallen: erg.ausgefallen.includes(id), maxKgSensitivitaet: last }
    })
    // Sensitivitaet: jeder Zug einzeln um `tol` zu kurz
    for (const id of e.zugIds) {
      try {
        const s = loeseStabwerk(mitVorspann(e.modell, id, tol))
        for (const z of zuege) z.maxKgSensitivitaet = Math.max(z.maxKgSensitivitaet, kg(s.zugkraft.get(z.id) ?? 0))
      } catch { /* instabil bei dieser Abweichung: kein Wert */ }
    }
    const maxDurch = Math.max(...[...erg.verschiebung.values()].map((v) => Math.abs(v[2]!))) * 1000
    traeger.push({ traegerId: t.id, name: t.name, eiNm2: e.eiNm2, eiQuelle: e.eiQuelle, zuege, maxDurchbiegungMm: Number(maxDurch.toFixed(1)), gleichgewichtsRestN: erg.gleichgewichtsRest, mindestens: e.mindestens, annahmen: e.annahmen })
    modelle.push({ traegerId: t.id, modell: e.modell })
    for (const z of zuege) {
      const min = e.mindestens ? ' (at least)' : ''
      if (z.ausgefallen) {
        befunde.push(f(`statik-slack:${z.id}`, 'warning', 'rigging.statics.slack', 'Hoist "{name}" carries no load in the calculation (slack): the other hoists take its share.', { name: z.name }, z.id))
      }
      const wll = e.wll.get(z.id)
      if (z.auslastung !== undefined && wll) {
        const a = z.auslastung
        if (a >= gelb) {
          befunde.push(f(`statik-zug:${z.id}`, a >= 1 ? 'error' : 'warning', 'rigging.statics.hoistLoad', 'Hoist "{name}": {kg} kg{min} x {dyn} against {wll} kg = {pct} % (guide value, not a release; calculated as a frame).', { name: z.name, kg: Math.round(z.kg), min, dyn, wll, pct: Math.round(a * 100) }, z.id))
        }
        const aSens = (z.maxKgSensitivitaet * dyn) / wll
        if (aSens >= gelb && aSens > a + 1e-9 && z.kg > 0 && z.maxKgSensitivitaet > z.kg * 1.2) {
          befunde.push(f(`statik-verlagerung:${z.id}`, aSens >= 1 ? 'error' : 'warning', 'rigging.statics.loadShift', 'Hoist "{name}": a neighbouring hoist {cm} cm too short shifts the load up to {kg} kg ({pct} %); measure the hanging points and check the chain lengths on site.', { name: z.name, cm: Math.round(tol * 100), kg: Math.round(z.maxKgSensitivitaet), pct: Math.round(aSens * 100) }, z.id))
        }
      }
    }
  }
  return { befunde, traeger, modelle, annahmen: { gelbSchwelle: gelb, dynamikfaktor: dyn, anschlagToleranzM: tol } }
}

// ── Rechenprotokoll ────────────────────────────────────────────────────────

export interface Rechenprotokoll {
  satz: string
  programm: { name: string; version: string; commit?: string }
  normbezug: string[]
  gegenprobe: string
  grenzwerte: { gelbSchwelle: number; dynamikfaktor: number; anschlagToleranzM: number; abweichungVonVorgabe: string[] }
  annahmen: string[]
  eingaben: Array<{ id: string; name: string; typ: string; kg?: number; herkunft?: string; quelle?: string; wllKg?: number; entlangM?: number }>
  ergebnisse: Array<{ traegerId: string; name: string; maxDurchbiegungMm: number; zuege: ZugStatik[]; gleichgewichtsRestN: number }>
  befunde: Array<{ id: string; severity: string; message: string }>
}

export function rechenprotokoll(
  objekte: readonly RaumObjekt[], statik: StatikErgebnis, programm: { version: string; commit?: string },
): Rechenprotokoll {
  const a = statik.annahmen
  const abw: string[] = []
  if (a.gelbSchwelle !== STANDARD_GELB_SCHWELLE) abw.push(`Gelb-Schwelle ${Math.round(a.gelbSchwelle * 100)} % statt ${Math.round(STANDARD_GELB_SCHWELLE * 100)} %`)
  if (a.dynamikfaktor !== STANDARD_DYNAMIKFAKTOR) abw.push(`Dynamikfaktor ${a.dynamikfaktor} statt ${STANDARD_DYNAMIKFAKTOR}`)
  const relevant = new Set(statik.traeger.map((t) => t.traegerId))
  return {
    satz: RICHTWERT_SATZ,
    programm: { name: 'LZ Cable Planner', ...programm },
    normbezug: NORMBEZUG,
    gegenprobe: GEGENPROBE_TEXT,
    grenzwerte: { ...a, abweichungVonVorgabe: abw },
    annahmen: [...new Set(statik.traeger.flatMap((t) => t.annahmen))],
    eingaben: objekte.filter((o) => relevant.has(o.id) || relevant.has(o.traegerId ?? '')).map((o) => ({
      id: o.id, name: o.name, typ: o.typ,
      ...(o.gewicht?.kg !== undefined ? { kg: o.gewicht.kg } : {}),
      ...(o.gewicht ? { herkunft: o.gewicht.herkunft } : {}),
      ...(o.gewicht?.quelle ? { quelle: o.gewicht.quelle } : {}),
      ...(o.wllKg !== undefined ? { wllKg: o.wllKg } : {}),
      ...(o.versatz?.entlangM !== undefined ? { entlangM: o.versatz.entlangM } : {}),
    })),
    ergebnisse: statik.traeger.map((t) => ({ traegerId: t.traegerId, name: t.name, maxDurchbiegungMm: t.maxDurchbiegungMm, zuege: t.zuege, gleichgewichtsRestN: t.gleichgewichtsRestN })),
    befunde: statik.befunde.map((b) => ({ id: b.id, severity: b.severity, message: b.message })),
  }
}

export function protokollText(p: Rechenprotokoll): string[] {
  const z: string[] = [
    'Rechenprotokoll Rigging', p.satz, '',
    `Programm: ${p.programm.name} ${p.programm.version}${p.programm.commit ? ` (${p.programm.commit})` : ''}`,
    `Normbezug: ${p.normbezug.join(', ')}`, p.gegenprobe, '',
    `Grenzwerte: Gelb ab ${Math.round(p.grenzwerte.gelbSchwelle * 100)} %, Dynamikfaktor ${p.grenzwerte.dynamikfaktor}, Anschlagtoleranz ${p.grenzwerte.anschlagToleranzM} m`,
    ...(p.grenzwerte.abweichungVonVorgabe.length ? [`Abweichung von der Vorgabe: ${p.grenzwerte.abweichungVonVorgabe.join('; ')}`] : ['Keine Abweichung von der Vorgabe (80 %, 1,2).']),
    '', 'Annahmen', ...p.annahmen.map((x) => `- ${x}`), '', 'Eingaben',
    ...p.eingaben.map((e) => `- ${e.name} (${e.typ})${e.kg !== undefined ? `, ${e.kg} kg` : ', Gewicht unbekannt'}${e.herkunft ? `, Herkunft ${e.herkunft}` : ''}${e.quelle ? `, Quelle ${e.quelle}` : ''}${e.wllKg !== undefined ? `, WLL ${e.wllKg} kg` : ''}`),
    '', 'Ergebnisse',
  ]
  for (const e of p.ergebnisse) {
    z.push(`${e.name}: largest deflection ${e.maxDurchbiegungMm} mm, equilibrium residual ${e.gleichgewichtsRestN.toExponential(1)} N`)
    for (const k of e.zuege) z.push(`- ${k.name}: ${k.kg} kg${k.ausgefallen ? ' (slack)' : ''}${k.auslastung !== undefined ? `, ${Math.round(k.auslastung * 100)} %` : ''}, sensitivity up to ${Math.round(k.maxKgSensitivitaet)} kg`)
  }
  z.push('', 'Befunde', ...(p.befunde.length ? p.befunde.map((b) => `- [${b.severity}] ${b.message}`) : ['keine']), '', p.satz)
  return z
}

// ── PyNite-Export ──────────────────────────────────────────────────────────

/** Python-Skript fuer PyNite (`pip install PyNiteFEA`), mit dem ein Statiker das Modell selbst nachrechnet. */
export function pyniteSkript(modell: SModell): string {
  const l: string[] = [
    '# Nachrechnen des Modells mit PyNite (pip install PyNiteFEA).',
    `# ${RICHTWERT_SATZ}`,
    '# Abbildung: x -> X, z -> Y (oben), ebenes Modell; Last Fz < 0 = Schwerkraft.',
    'from Pynite import FEModel3D', '', 'm = FEModel3D()',
  ]
  const mats = new Set<number>()
  for (const s of modell.staebe) if (!mats.has(s.e)) { mats.add(s.e); l.push(`m.add_material('E${s.e}', ${s.e}, ${s.e / 2.6}, 0.3, 7800)`) }
  for (const k of modell.knoten) l.push(`m.add_node('${k.id}', ${k.x}, ${k.z}, ${-k.y})`)
  for (const k of modell.knoten) if (k.fest) l.push(`m.def_support('${k.id}', ${py(k.fest[0])}, ${py(k.fest[2])}, True, True, True, ${py(k.fest[4])})`)
  for (const s of modell.staebe) {
    l.push(`m.add_section('${s.id}', ${s.a}, ${s.iy}, ${s.iy}, ${s.nurZug ? 1e-9 : s.iy * 2})`)
    l.push(`m.add_member('${s.id}', '${s.von}', '${s.nach}', 'E${s.e}', '${s.id}', tension_only=${py(!!s.nurZug)})`)
  }
  for (const a of modell.lasten) if (a.fz) l.push(`m.add_node_load('${a.knoten}', 'FY', ${a.fz})`)
  l.push('m.analyze(check_statics=False)', 'for n in m.nodes.values():', "    print(n.name, 'uz [m]', n.DY['Combo 1'], 'Rxn [N]', n.RxnFY['Combo 1'])")
  return l.join('\n') + '\n'
}
const py = (b: boolean) => (b ? 'True' : 'False')
