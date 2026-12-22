// ───────────────────────────────────────────────────────────────────────────
// ISSUE #664, zweite Haelfte — „mehrere Ebenen der Verkabelung anzeigbar
// machen fuer Festinstallationen. Zum Beispiel Kabel geht von a ueber b von b
// ueber c nach d. Bei d ist ein Patchbay und da geht es dann von d nach e und
// von e zum Endgeraet oder einem Wandanschluss."
//
// Der Plan kannte diese Kette bisher nur in Einzelteilen. Die Patchliste zeigt
// KABEL: eine Zeile je Steckverbindung, „von A Port 1 nach B Port 3". In einer
// Festinstallation liegen zwischen Kamera und Mischer aber drei bis fuenf
// solcher Zeilen — Wandanschluss, Steigleitung, zwei Blenden, Wandler — und
// keine davon sagt, was am anderen Ende haengt. Wer wissen will, wo Kamera 1
// tatsaechlich ankommt, liest sechs Zeilen und haelt die Portnummern im Kopf.
//
// Diese Datei setzt sie zusammen: eine Kette ist der Weg von der Quelle bis
// zum Endgeraet, mit allen Zwischenebenen darin.
//
// ─── WAS ALS DURCHLEITUNG GILT — UND WARUM NUR DAS ─────────────────────────
//
// Fuenf Bauformen, jede mit einem NACHPRUEFBAREN Weiterweg:
//
//   Patchblende  Position n hinten auf Position n vorn (`patchPanel.ts`).
//                Bauart, kein Betriebszustand.
//   Wandler      genau ein abgehendes Kabel — dieselbe Regel wie in der
//                Patchliste seit #285. Zwei Ausgangskabel: mehrdeutig, Ende.
//   Verteiler    ein Eingang auf mehrere Ausgaenge; die Kette VERZWEIGT sich
//                und laeuft in jedem Ast weiter.
//   Kreuzschiene NUR mit gesetztem Kreuzpunkt (`videohubRouting.planned`).
//                Ohne ihn gibt es 20 gleich plausible Antworten, und die
//                falsche zeigt auf die falsche Kamera. Dann: Ende, benannt.
//   Funkstrecke  Sender: genau ein belegter Eingang, und der Plan fuehrt die
//                Strecke zum Empfaenger. Empfaenger: genau ein Sender. Hoeren
//                zwei Sender auf denselben Empfaenger, ist es mehrdeutig.
//
// Ein Mischer leitet nicht durch — er ist das Ziel. Ein Geraet ohne Markierung
// ebenfalls: geraten wird hier nichts, die Kette endet lieber frueh und sagt,
// warum.
//
// ─── WARUM DAS ENDE IMMER EINEN NAMEN HAT ──────────────────────────────────
//
// „Die Kette endet hier" ist als Anzeige wertlos, wenn offenbleibt, ob das
// Geraet das Ziel IST oder ob die Ableitung aufgegeben hat. Beides sieht auf
// dem Blatt gleich aus und bedeutet das Gegenteil. `ChainEnd` trennt die
// Faelle, und `endNote` traegt den Satz, den die Anzeige zeigt.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { Cable } from '../types/cable'
import type { EquipmentItem, Port } from '../types/equipment'
import { detectDeviceKind, detectNetworkDevice } from './deviceKind'
import { deviceCrosspoints } from './deviceCrosspoints'
import { isPatchPanelDevice, patchPanelCounterpart } from './patchPanel'
import { resolvePortLabel } from './portLabel'
import { befundAls, satz, satzKanonisch, type Satz } from './satz'

/** Welche Bauform den Weiterweg hergegeben hat. */
export type PassThroughKind =
  | 'patch-panel'
  | 'converter'
  | 'distribution-amp'
  | 'router'
  /**
   * Ein MISCHER mit geplanter Schaltung (2026-09-08).
   *
   * Eigener Wert und nicht `router`, obwohl die Ableitung dieselbe ist: auf
   * dem Blatt steht sonst „Kreuzschiene" an einer Stelle, an der ein Mischer
   * sitzt, und wer den Weg abgeht, sucht ein Gerät, das dort nicht steht.
   */
  | 'mixer'
  /**
   * Ein ADAPTER (B-46).
   *
   * Eigener Wert und nicht `converter`, obwohl die Ableitung dieselbe ist:
   * auf dem Blatt stuende sonst „Wandler" an einer Stelle, an der ein
   * Steckadapter sitzt. Wer den Weg abgeht, sucht dann ein Geraet mit
   * Netzteil und findet ein Teil in der Groesse eines Daumens — oder haelt
   * umgekehrt einen echten Wandler fuer einen Adapter und packt keinen
   * Strom ein.
   */
  | 'adapter'
  /** Sender oder Empfaenger einer Funkstrecke (Bild oder Ton). */
  | 'radio'

/** Englische Quelle zu `PASS_THROUGH_LABEL` — fuer den Satz auf dem Bildschirm. */
const PASS_THROUGH_EN: Readonly<Record<PassThroughKind, string>> = {
  'patch-panel': 'Patch panel',
  converter: 'Converter',
  'distribution-amp': 'Distribution amplifier',
  router: 'Router',
  mixer: 'Mixer',
  adapter: 'Adapter',
  radio: 'Radio link',
}

export const PASS_THROUGH_LABEL: Readonly<Record<PassThroughKind, string>> = {
  'patch-panel': 'Patchfeld',
  converter: 'Wandler',
  'distribution-amp': 'Distribution amplifier',
  router: 'Kreuzschiene',
  mixer: 'Mischer',
  adapter: 'Adapter',
  radio: 'Funkstrecke',
}

/** Warum die Kette aufhoert. Nie „einfach so". */
export type ChainEnd =
  /** Das letzte Geraet leitet nicht durch — es IST das Ziel. Der Wert heisst
   *  `ziel` und nicht `endgeraet`, weil der ASCII-Drift-Waechter jede
   *  ae/oe/ue-Ersatzform in einem String-Literal meldet — zu Recht: was in
   *  einem Literal steht, kann auf dem Blatt landen. */
  | 'ziel'
  /** Der Weiterweg am Geraet ist bestimmt, aber es haengt kein Kabel dran. */
  | 'nicht-verkabelt'
  /** Der Weiterweg ist nicht ableitbar (Blende ungleich bestueckt, Wandler mit
   *  mehreren Ausgangskabeln, Kreuzschiene ohne gesetzten Kreuzpunkt). */
  | 'mehrdeutig'
  /** Laenger als `MAX_LEVELS` Zwischenstationen — abgeschnitten, nicht zu Ende. */
  | 'zu-lang'
  /** Der Weg lief in sich zurueck. */
  | 'schleife'

export interface ChainStep {
  cableId: string
  /** Kabelnummer, sonst Name, sonst Typ — das, woran man es findet. */
  cableLabel: string
  fromEquipmentId: string
  fromEquipmentName: string
  fromPortId: string
  fromPortName: string
  toEquipmentId: string
  toEquipmentName: string
  toPortId: string
  toPortName: string
  /** Wie es an diesem ZIEL weitergeht; null heisst: hier ist Schluss. */
  through: PassThroughKind | null
}

export interface SignalChain {
  /** Stabil aus den Kabel-Ids — taugt als React-Key und ueber Neuladen hinweg. */
  id: string
  steps: ChainStep[]
  end: ChainEnd
  /** Klartext fuer die Anzeige; leer bei 'ziel'. */
  endNote: string
  /** `endNote` als Satz — fuer den Bildschirm in der App-Sprache. */
  endSatz?: Satz
  /** Zwischenebenen (Blenden, Wandler, …). Ohne die ist es kein Mehr-Ebenen-Weg. */
  levels: number
}

/** Mehr Zwischenstationen hat auch eine grosse Festinstallation nicht. */
const MAX_LEVELS = 12

/** Schutz vor einer kombinatorischen Explosion bei stark verzweigten Verteilern. */
const MAX_CHAINS = 400

const portText = (port: Port | undefined, fallback: string): string =>
  port ? resolvePortLabel(port).text || port.name || fallback : fallback

const cableText = (c: Cable): string => c.cableNumber?.trim() || c.name?.trim() || c.type || c.id

interface Forward {
  kind: PassThroughKind
  /** Die Kabel, auf denen es weitergeht. Leer heisst: Weiterweg unverkabelt. */
  cables: Cable[]
  /** Gesetzt, wenn der Weiterweg NICHT ableitbar war. */
  ambiguous?: string
  /** `ambiguous` als Satz — `befundAls` legt ihn unter diesem Namen ab. */
  satz?: Satz
}

const istFunkPort = (p: Port | undefined): boolean => p?.connectorType === 'Wireless/RF'

/** Anschluesse, ueber die weder Bild noch Ton laeuft: Netz, Strom, Steuerung. */
const KEIN_SIGNAL =
  /^(ethernet\/rj45|gg45|ethercon|rj11|db9|dmx .*|usb.*|iec .*|power.*|schuko .*|c7 .*|cee\d+|socapex|harting|kleeblatt|dc barrel|v-mount|d-tap|nema .*|cam-lok)$/i

/** Name oder Kategorie nennen das Geraet selbst eine Funkstrecke. */
const FUNKGERAET = /\b(funk\w*|wireless|receiver|empf(ä|ae)nger|transmitter|sender|rx|tx|radio)\b/i

/** Kameras, Rechner und Netzgeraete haben Funk, reichen aber kein Signal durch. */
const FUNKT_ABER_LEITET_NICHT = /kamera|camera|^pc$|computer|netzwerk|network/i

/**
 * Sender und Empfaenger einer Funkstrecke.
 *
 * null heisst: keine erkennbare Funkstrecke, das Geraet bleibt das Ziel.
 *
 * Verlangt wird ein BELEG an der Strecke selbst (Funk-Anschluss oder ein als
 * Funk gefuehrtes Kabel), nicht nur ein Name: ein „Receiver" mit HDMI-Eingaengen
 * ist ein AV-Verstaerker.
 */
const funkWeiterweg = (
  device: EquipmentItem,
  arrival: Cable,
  outs: readonly Cable[],
  arrivals: readonly Cable[],
): Forward | null => {
  if (detectDeviceKind(device) !== null || detectNetworkDevice(device) !== null) return null
  if (FUNKT_ABER_LEITET_NICHT.test(device.category ?? '')) return null

  const port = (id: string) => [...device.inputs, ...device.outputs].find((p) => p.id === id)
  const signal = (id: string) => !KEIN_SIGNAL.test(port(id)?.connectorType ?? '')
  const perFunk = (c: Cable, portId: string) => c.wireless === true || istFunkPort(port(portId))

  const weiter = outs.filter((c) => c.fromPortId !== arrival.toPortId && signal(c.fromPortId))
  const herein = arrivals.filter((c) => signal(c.toPortId))

  if (perFunk(arrival, arrival.toPortId)) {
    // Empfaenger. Ein Funk-Kabel auf einer gewoehnlichen Buchse zaehlt nur,
    // wenn das Geraet sich selbst als Funkgeraet ausweist.
    if (!istFunkPort(port(arrival.toPortId)) && !FUNKGERAET.test(`${device.name} ${device.category ?? ''}`)) return null
    if (weiter.length === 0) return null
    if (herein.length > 1) {
      return {
        kind: 'radio',
        cables: [],
        ...befundAls(
          'ambiguous',
          satz('rest.chain.radioMany', 'Receiver with {n} incoming signals — the plan does not say which output carries which', {
            n: herein.length,
          }),
        ),
      }
    }
    return { kind: 'radio', cables: weiter }
  }

  // Sender: das Signal kommt per Kabel und geht (auch) ueber Funk weiter.
  if (!signal(arrival.toPortId) || herein.length !== 1) return null
  if (!weiter.some((c) => perFunk(c, c.fromPortId))) return null
  return { kind: 'radio', cables: weiter }
}

interface KabelIndex {
  cablesFromEquipment: Map<string, Cable[]>
  cablesFromPort: Map<string, Cable[]>
  cablesToEquipment: Map<string, Cable[]>
}

/**
 * Wie es an `device` weitergeht, wenn das Signal an `arrivalPortId` ankam.
 *
 * null heisst: dieses Geraet leitet nicht durch — es ist das Ziel. Das ist
 * eine ANDERE Aussage als `ambiguous`, und die Anzeige haengt daran.
 */
const forwardFrom = (
  device: EquipmentItem,
  arrival: Cable,
  { cablesFromEquipment, cablesFromPort, cablesToEquipment }: KabelIndex,
): Forward | null => {
  const arrivalPortId = arrival.toPortId
  if (isPatchPanelDevice(device)) {
    const other = patchPanelCounterpart(device, { id: arrivalPortId })
    if (!other) {
      return {
        kind: 'patch-panel',
        cables: [],
        ...befundAls(
          'ambiguous',
          device.inputs.length === device.outputs.length
            ? satz('rest.chain.notThrough', 'Port is not part of the patch panel pass-through')
            : satz(
                'rest.chain.uneven',
                'Patch panel unevenly fitted ({hinten} rear, {vorn} front) — the position says nothing here',
                { hinten: device.inputs.length, vorn: device.outputs.length },
              ),
        ),
      }
    }
    return { kind: 'patch-panel', cables: cablesFromPort.get(other.id) ?? [] }
  }

  if (device.isDistributionAmp) {
    const outs = (cablesFromEquipment.get(device.id) ?? []).filter((c) => c.fromPortId !== arrivalPortId)
    return { kind: 'distribution-amp', cables: outs }
  }

  // Der Adapter kommt VOR dem Wandler, weil ein Geraet beides tragen kann
  // (ein aktiver Adapter ist ein winziger Wandler) und die genauere Aussage
  // gewinnen muss: „Adapter" sagt mehr als „Wandler", nicht weniger.
  if (device.adapter) {
    const outs = (cablesFromEquipment.get(device.id) ?? []).filter((c) => c.fromPortId !== arrivalPortId)
    if (outs.length > 1) {
      return {
        kind: 'adapter',
        cables: [],
        ...befundAls(
          'ambiguous',
          satz('rest.chain.adapterMany', 'Adapter with {n} outgoing cables — no single onward path', { n: outs.length }),
        ),
      }
    }
    return { kind: 'adapter', cables: outs }
  }

  if (device.isConverter) {
    // #285 — dieselbe Regel wie in der Patchliste: genau ein Folgekabel.
    const outs = (cablesFromEquipment.get(device.id) ?? []).filter((c) => c.fromPortId !== arrivalPortId)
    if (outs.length > 1) {
      return {
        kind: 'converter',
        cables: [],
        ...befundAls(
          'ambiguous',
          satz('rest.chain.converterMany', 'Converter with {n} outgoing cables — no single onward path', { n: outs.length }),
        ),
      }
    }
    return { kind: 'converter', cables: outs }
  }

  // ─── SCHALTENDE GERAETE ────────────────────────────────────────────────
  //
  // Bis 2026-09-08 stand hier ausschliesslich der Videohub, und der
  // Weiterweg kam aus `videohubRouting.planned`. Das liess jeden Weg am
  // MISCHER enden — „Kamera 1 -> ATEM -> Aux 2 -> Monitor Regie" gab es im
  // Plan gar nicht, obwohl der Mischer genauso einen Kreuzpunkt schaltet.
  //
  // Jetzt entscheidet nicht mehr die Geraeteart, sondern die GEPLANTE
  // SCHALTUNG: wer eine hat, leitet durch. `deviceCrosspoints` fuehrt beide
  // Formen zusammen (Index-Tabelle des Videohubs und die herstellerneutrale
  // Anschluss-Tabelle) — an genau einer Stelle, damit die Anzeige und der
  // Signalweg nie zwei Antworten haben.
  //
  // Ein Mischer OHNE geplante Schaltung bleibt das Ziel, wie bisher. Das ist
  // kein Rest, sondern die Regel dieser Datei: geraten wird nichts. Wer
  // wissen will, was hinter dem Mischer liegt, traegt ein, was er schaltet.
  const kreuzpunkte = deviceCrosspoints(device)
  const istVideohub = detectDeviceKind(device) === 'videohub'
  if (kreuzpunkte.size > 0) {
    const kind: PassThroughKind = istVideohub ? 'router' : 'mixer'
    const outs: Cable[] = []
    for (const [outId, inId] of kreuzpunkte) {
      if (inId === arrivalPortId) outs.push(...(cablesFromPort.get(outId) ?? []))
    }
    if (outs.length === 0) {
      // ZWEI Faelle, die gleich aussehen und es nicht sind. Ohne die
      // Unterscheidung schickte der Satz „am geschalteten Ausgang haengt kein
      // Kabel" jemanden auf die Suche nach einem fehlenden Kabel, obwohl in
      // Wahrheit die Schaltung dieses Signal nirgendwohin legt.
      const liegtAn = [...kreuzpunkte.values()].includes(arrivalPortId)
      return {
        kind,
        cables: [],
        ...befundAls(
          'ambiguous',
          liegtAn
            ? satz('rest.chain.noCableOut', 'Crosspoint set, but no cable on the switched output')
            : satz('rest.chain.noOutput', 'The planned routing puts this signal on no output'),
        ),
      }
    }
    return { kind, cables: outs }
  }

  if (istVideohub) {
    return {
      kind: 'router',
      cables: [],
      ...befundAls(
        'ambiguous',
        satz('rest.chain.routerOpen', 'Router without a set crosspoint — the onward path is not planned'),
      ),
    }
  }

  return funkWeiterweg(
    device,
    arrival,
    cablesFromEquipment.get(device.id) ?? [],
    cablesToEquipment.get(device.id) ?? [],
  )
}

/**
 * Alle Signalwege des Projekts, die ueber mindestens eine Zwischenebene laufen.
 *
 * Direkte Verbindungen bleiben draussen: die stehen schon in der Patchliste,
 * und eine zweite Liste derselben Zeilen macht die interessanten unsichtbar.
 * Genau darum geht es im Issue — die MEHRSTUFIGEN Wege sind die, die man aus
 * den Einzelzeilen nicht mehr zusammenbekommt.
 */
/**
 * Zuschnitt der Suche.
 *
 * Beide Vorgaben halten das bisherige Verhalten, damit die vorhandenen
 * Aufrufer (Patchliste, Mehr-Ebenen-Ansicht) unveraendert bleiben.
 */
export interface ChainOptions {
  /**
   * Nur Wege, die an DIESEM Geraet beginnen.
   *
   * Wozu: „wo landet das Pruefbild von Kamera 1" ist dieselbe Traversierung,
   * nur mit einem Startpunkt. Sie ein zweites Mal zu schreiben waere die
   * Defektform `zwei-rechnungen` — zwei Wege durch dieselbe Kreuzschiene, die
   * beim naechsten Sonderfall auseinanderlaufen.
   */
  vonEquipmentId?: string
  /**
   * Auch direkte Verbindungen (ohne Zwischenebene) zurueckgeben.
   *
   * Fuer die Mehr-Ebenen-Ansicht bleiben sie draussen — sie stehen schon in
   * der Patchliste. Fuer die Frage „wo kommt es an" gehoeren sie dazu: ein
   * Monitor direkt am Mischer ist ein Ankunftsort wie jeder andere.
   */
  auchDirekte?: boolean
}

export const signalChains = (
  equipment: readonly EquipmentItem[],
  cables: readonly Cable[],
  opts: ChainOptions = {},
): SignalChain[] => {
  const eqById = new Map(equipment.map((e) => [e.id, e]))
  const portById = new Map<string, Port>()
  for (const e of equipment) for (const p of [...e.inputs, ...e.outputs]) portById.set(p.id, p)

  const cablesFromEquipment = new Map<string, Cable[]>()
  const cablesFromPort = new Map<string, Cable[]>()
  const cablesToEquipment = new Map<string, Cable[]>()
  const index: KabelIndex = { cablesFromEquipment, cablesFromPort, cablesToEquipment }
  for (const c of cables) {
    const byEq = cablesFromEquipment.get(c.fromEquipmentId)
    if (byEq) byEq.push(c)
    else cablesFromEquipment.set(c.fromEquipmentId, [c])
    const byPort = cablesFromPort.get(c.fromPortId)
    if (byPort) byPort.push(c)
    else cablesFromPort.set(c.fromPortId, [c])
    const zu = cablesToEquipment.get(c.toEquipmentId)
    if (zu) zu.push(c)
    else cablesToEquipment.set(c.toEquipmentId, [c])
  }

  const stepOf = (c: Cable): ChainStep => {
    const from = eqById.get(c.fromEquipmentId)
    const to = eqById.get(c.toEquipmentId)
    return {
      cableId: c.id,
      cableLabel: cableText(c),
      fromEquipmentId: c.fromEquipmentId,
      fromEquipmentName: from?.name ?? '?',
      fromPortId: c.fromPortId,
      fromPortName: portText(portById.get(c.fromPortId), c.fromPortId),
      toEquipmentId: c.toEquipmentId,
      toEquipmentName: to?.name ?? '?',
      toPortId: c.toPortId,
      toPortName: portText(portById.get(c.toPortId), c.toPortId),
      through: null,
    }
  }

  // Ein Kabel, das selbst schon die FORTSETZUNG eines anderen ist, faengt
  // keine eigene Kette an — sonst stuende jeder Weg mehrfach da, einmal ab
  // jeder Zwischenebene. Mit gesetztem Startgeraet gilt die Sperre nicht
  // (siehe unten), also wird sie dann auch nicht gerechnet.
  const continuation = new Set<string>()
  for (const c of opts.vonEquipmentId === undefined ? cables : []) {
    const to = eqById.get(c.toEquipmentId)
    if (!to) continue
    const fw = forwardFrom(to, c, index)
    if (fw) for (const next of fw.cables) continuation.add(next.id)
  }

  const out: SignalChain[] = []

  const walk = (steps: ChainStep[], arrival: Cable, seenCables: Set<string>) => {
    if (out.length >= MAX_CHAINS) return
    const last = steps[steps.length - 1]
    const device = eqById.get(last.toEquipmentId)

    const finish = (end: ChainEnd, endNote: string, endSatz?: Satz) => {
      const levels = steps.filter((s) => s.through !== null).length
      if (levels === 0 && !opts.auchDirekte) return
      out.push({
        id: steps.map((s) => s.cableId).join('>'),
        steps,
        end,
        endNote,
        ...(endSatz ? { endSatz } : {}),
        levels,
      })
    }

    const fertig = (end: ChainEnd, s: Satz) => finish(end, satzKanonisch(s), s)

    if (!device) return fertig('mehrdeutig', satz('rest.chain.targetGone', 'Target device is no longer in the plan'))

    const fw = forwardFrom(device, arrival, index)
    if (!fw) return finish('ziel', '')
    if (fw.ambiguous) {
      last.through = null
      const art = satz(`chain.passThrough.${fw.kind}`, PASS_THROUGH_EN[fw.kind])
      return finish(
        'mehrdeutig',
        `${PASS_THROUGH_LABEL[fw.kind]}: ${fw.ambiguous}`,
        fw.satz ? satz('chain.end.ambiguous', '{art}: {grund}', { art, grund: fw.satz }) : undefined,
      )
    }
    if (fw.cables.length === 0) {
      last.through = null
      return fertig(
        'nicht-verkabelt',
        satz('rest.chain.onwardNotCabled', '{art}: the onward path is not cabled in the plan', {
          art: satz(`chain.passThrough.${fw.kind}`, PASS_THROUGH_EN[fw.kind]),
        }),
      )
    }
    if (steps.length > MAX_LEVELS) {
      last.through = fw.kind
      return fertig(
        'zu-lang',
        satz('rest.chain.tooLong', 'More than {n} intermediate stations — cut off here', { n: MAX_LEVELS }),
      )
    }

    last.through = fw.kind
    for (const next of fw.cables) {
      if (seenCables.has(next.id)) {
        fertig('schleife', satz('rest.trace.loop', 'The path loops back on itself'))
        continue
      }
      walk([...steps.slice(0, -1), { ...last }, stepOf(next)], next, new Set([...seenCables, next.id]))
    }
  }

  for (const c of cables) {
    if (opts.vonEquipmentId !== undefined) {
      // Mit gesetztem Startgeraet zaehlt NUR der Startpunkt, und die
      // Fortsetzungs-Sperre gilt nicht: ein Kabel aus diesem Geraet heraus
      // ist ein gueltiger Anfang, auch wenn es anderswo die Fortsetzung
      // eines laengeren Weges ist. Ohne diese Ausnahme faenden wir vom
      // Mischer aus keinen einzigen Weg, sobald etwas in ihn hineinfuehrt.
      if (c.fromEquipmentId !== opts.vonEquipmentId) continue
    } else if (continuation.has(c.id)) {
      continue
    }
    walk([stepOf(c)], c, new Set([c.id]))
  }

  return out
}

/** Eine Kette als eine Zeile — fuer Ausdruck, CSV und Tooltip. */
export const chainOneLine = (chain: SignalChain): string => {
  const first = chain.steps[0]
  const parts = [`${first.fromEquipmentName} · ${first.fromPortName}`]
  for (const s of chain.steps) {
    parts.push(`—[${s.cableLabel}]→ ${s.toEquipmentName} · ${s.toPortName}`)
  }
  return parts.join(' ')
}
