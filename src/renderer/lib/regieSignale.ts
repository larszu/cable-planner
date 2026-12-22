// ───────────────────────────────────────────────────────────────────────────
// Was eine automatische Bildregie aus der Verkabelung braucht.
//
// Vier Fragen, und jede steht im Plan, nur nicht auf einem Blatt:
//
//   Auf welchem Mischereingang liegt welche Kamera?
//   In welcher Kachel des Multiviewers ist sie zu sehen?
//   Welcher Tonkanal traegt welches Mikrofon oder Instrument?
//   Auf welchem Intercom-Kanal hoert ihr Operator?
//
// Die Antwort geht als Datei `avplan-regie` v1 hinaus (Abschnitt `signals`).
//
// ─── NICHTS RATEN ──────────────────────────────────────────────────────────
//
// Die Datei steuert spaeter Schnitte. Ein falscher Eingang schneidet auf die
// falsche Kamera, ein fehlender auf gar keine: das zweite faellt auf, das
// erste erst auf Sendung. Deshalb steht in der Datei nur, was eindeutig ist;
// alles andere fehlt dort und steht hier als Hinweis, mit dem Grund.
//
// ─── KEINE ZWEITE VERFOLGUNG ───────────────────────────────────────────────
//
// Der Weg kommt aus `signalChains`, derselben Rechnung wie die Signalwege in
// der Analyse und das MCP-Werkzeug `trace_signal`. Dieses Modul fragt sie je
// Quelle und liest ab, wo der Weg ankommt.
//
// REIN: keine Uhr, kein Store, kein IO.
// ───────────────────────────────────────────────────────────────────────────
import type { Cable } from '../types/cable'
import type { EquipmentItem, Port } from '../types/equipment'
import type { IntercomPlan } from '../types/intercomPlan'
import type { SourceIdentity } from '../types/sourceIdentity'
import { atemPortSources } from './atemPortSources'
import { migrateMvToQuadrants } from './atemMvLayout'
import { isCameraDevice } from './cameraBridgeSite'
import { detectDeviceKind, detectNetworkDevice } from './deviceKind'
import { istBildEingang, isReferencePort } from './labelDerivation'
import { multiViewersOf, mvWindows } from './mvSheet'
import { portDisplayLabel } from './portLabel'
import { befundAls, satz, type Satz } from './satz'
import { chainOneLine, signalChains, type SignalChain } from './signalChain'
import { innenansichtRolle } from './switching/entry'

// ─── Das Dateiformat ───────────────────────────────────────────────────────

export const REGIE_KIND = 'avplan-regie' as const
export const REGIE_VERSION = 1 as const

export type RegieAudioRole = 'mix' | 'click' | 'voice' | 'instrument' | 'ambience' | 'ignore'

export interface RegieInput {
  /** Id der Kamera im Kameraplan (`camera-list`); fehlt, wenn sie nicht von dort kommt. */
  cameraId?: string
  label: string
  /** Wie der Mischer zaehlt, 1-basiert. */
  input: number
}

export interface RegieTile {
  label: string
  input?: number
  /** Anteile des Multiviewer-Bilds, 0 bis 1. */
  rect: { x: number; y: number; w: number; h: number }
}

export interface RegieAudioChannel {
  /** 1-basiert, wie das Aufnahmegeraet die Kanaele liefert. */
  channel: number
  label: string
  role?: RegieAudioRole
}

export interface RegieIntercomEntry {
  cameraId?: string
  label: string
  channel: string
}

export interface RegieSignals {
  inputs?: RegieInput[]
  multiview?: RegieTile[]
  audio?: RegieAudioChannel[]
  intercom?: RegieIntercomEntry[]
}

export interface RegieFile {
  kind: typeof REGIE_KIND
  formatVersion: typeof REGIE_VERSION
  app: string
  appVersion: string
  exportedAt: string
  /** Projekt des Kameraplans, aus dem die Kamera-Ids stammen. */
  projectId?: string
  signals: RegieSignals
}

// ─── Ergebnis ──────────────────────────────────────────────────────────────

export type RegieBereich = 'inputs' | 'multiview' | 'audio' | 'intercom'

/** Etwas, das nicht in der Datei steht, und warum. */
export interface RegieHinweis {
  bereich: RegieBereich
  satz: Satz
  /** Kanonischer Text (Blatt, Tests). */
  message: string
}

export interface RegieWahl {
  id: string
  name: string
  /** Wie viele Kameras, Fenster oder Kanaele dahinterstehen. */
  count: number
}

export interface RegieOptionen {
  switcherId?: string
  /** Index des Multiviewers am gewaehlten Mischer. */
  multiViewer?: number
  /** Rechner, der den Ton aufnimmt. */
  captureId?: string
  /** Kanal fuer die Ansagen, wo ein Operator auf mehreren hoert. */
  cueChannelId?: string
  /** Aussage des Nutzers: Eingang n an Pult/Stagebox ist Kanal n am Rechner. */
  einsZuEins?: boolean
}

export interface RegieErgebnis {
  signals: RegieSignals
  hinweise: RegieHinweis[]
  projectId?: string
  /** Kameras im Plan, gefundene wie fehlende. */
  cameras: number
  /** Der Weg je Eingang bzw. Tonkanal, zum Nachlesen. Schluessel = Nummer. */
  inputPaths: Map<number, string>
  audioPaths: Map<number, string>
  /** Was zur Wahl steht. Eine Liste mit einem Eintrag ist keine Wahl. */
  switchers: RegieWahl[]
  switcherId?: string
  multiViewers: RegieWahl[]
  multiViewer?: number
  captures: RegieWahl[]
  captureId?: string
  /** Kanaele, zwischen denen die Zugehoerigkeit eines Operators offenlaesst. */
  cueChannels: RegieWahl[]
  /** true: die 1:1-Angabe wuerde Tonkanaele ergeben. */
  einsZuEinsMoeglich: boolean
}

export interface RegiePlan {
  equipment: readonly EquipmentItem[]
  cables: readonly Cable[]
  sourceIdentities?: readonly SourceIdentity[]
  intercom?: IntercomPlan
}

// ─── Anschlussnummern ──────────────────────────────────────────────────────

const MEHRKANAL = /\d+\s*[-–/]\s*\d+/
const NUMMER_HINTEN =
  /\b(?:sdi|hdmi|bnc|displayport|dp|dvi|vga|composite|video|ndi|ip|in|input|eingang|xlr|mic|line|combo|local|omni|aux|ch|channel|kanal)[\s#.:-]*0*(\d{1,3})\b/gi
const NUMMER_VORN = /^\s*0*(\d{1,3})\s+(?:sdi|hdmi|bnc|in|input|eingang|xlr|mic|line|ch|channel|kanal)\b/i

/**
 * Die Nummer, die ein Anschlussname nennt.
 *
 * Nur hinter einem Wort fuer einen Anschluss: „SDI In 3" ist Eingang 3,
 * „Kamera 3" ist ein Inhalt und sagt ueber die Nummer nichts. `null` heisst,
 * der Name nennt mehrere (eine Sammelbuchse „Aux In 1-8").
 */
const nummerImName = (name: string | undefined): number | null | undefined => {
  if (!name) return undefined
  const text = name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(?:\.\d+)?G\b-?/gi, ' ')
    .replace(/\b\d+\.\d+\b/g, ' ')
  if (MEHRKANAL.test(text)) return null
  const vorn = NUMMER_VORN.exec(text)
  if (vorn) return Number(vorn[1])
  const hinten = [...text.matchAll(NUMMER_HINTEN)]
  return hinten.length > 0 ? Number(hinten[hinten.length - 1][1]) : undefined
}

interface Zaehlung {
  /** Welche Eingaenge das Geraet mitzaehlt. */
  zaehlt: (p: Port) => boolean
  /** Gesetzte ATEM-Quellen-Ids gelten. */
  atem?: boolean
  /** Ein Anschluss ohne Nummer neben nummerierten bleibt offen (Pult: „AES In L"). */
  streng?: boolean
}

/**
 * Die Nummer eines Eingangs, wie das Geraet zaehlt, oder null.
 *
 * Die Position in der Anschlussliste ist nur dann die Nummer, wenn nichts
 * widerspricht: beginnt die Zaehlung je Buchsenart neu („SDI In 1…10, HDMI In
 * 1…6"), oder fehlt nach dem Loeschen eines Eingangs eine Stelle, dann weiss
 * der Plan nicht, wie das Geraet zaehlt.
 */
export const eingangsNummer = (device: EquipmentItem, portId: string, z: Zaehlung): number | null => {
  const gezaehlt = device.inputs.filter(z.zaehlt)
  const genannt = (p: Port) => [nummerImName(p.name), nummerImName(p.originalName)]
  const nummeriert = gezaehlt.some((p) => genannt(p).some((n) => n !== undefined))
  const von = (p: Port): number | null => {
    if (z.atem && typeof p.atemSourceId === 'number') return p.atemSourceId
    const pos = gezaehlt.indexOf(p) + 1
    const belege = [...genannt(p), p.portNumber].filter((n) => n !== undefined)
    if (belege.length > 0) return belege.every((n) => n === pos) ? pos : null
    if (z.streng && nummeriert) return null
    return device.inputs.indexOf(p) + 1 === pos ? pos : null
  }
  const port = gezaehlt.find((p) => p.id === portId)
  const nummer = port ? von(port) : null
  if (nummer === null) return null
  return gezaehlt.some((p) => p.id !== portId && von(p) === nummer) ? null : nummer
}

const BILD = (p: Port): boolean => istBildEingang(p)

const TON_STECKER =
  /^(xlr( 3.*)?|mini-xlr|combo xlr\/jack|klinke|jack .*|tt\/bantam|cinch\/rca|phoenix\/euroblock|terminal block|toslink)$/i
const TON = (p: Port): boolean => TON_STECKER.test(p.connectorType) && !isReferencePort(p)

// ─── Kameras ───────────────────────────────────────────────────────────────

interface Kamera {
  device: EquipmentItem
  label: string
  /** Woran die Datei die Kamera erkennt; null: gar nicht. */
  ref: { cameraId?: string; label: string } | null
}

const gleich = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

const istKamera = (d: EquipmentItem): boolean => isCameraDevice(d) || !!d.optik

const kamerasDesPlans = (
  equipment: readonly EquipmentItem[],
  melde: (bereich: RegieBereich, s: Satz) => void,
): { kameras: Kamera[]; projectId?: string } => {
  const geraete = equipment.filter(istKamera)
  const mitId = (d: EquipmentItem) => (d.multicamId && !d.multicamRemoved ? d.multicamId : undefined)
  const projekte = new Set(geraete.filter(mitId).map((d) => d.multicamProjectId ?? ''))

  const kameras = geraete.map((device): Kamera => {
    const label = device.name.trim()
    const id = mitId(device)
    // Zwei Kameraplaene duerfen dieselbe Id vergeben haben. Dann zeigt sie
    // auf zwei Kameras und ist keine.
    const doppelteId = id !== undefined && geraete.some((d) => d !== device && mitId(d) === id)
    if (id !== undefined && !doppelteId) return { device, label, ref: { cameraId: id, label } }
    if (doppelteId) {
      melde('inputs', satz('regie.camera.idTwice', '{name}: another camera carries the same camera plan id. Exported by name only.', { name: label }))
    } else if (device.multicamRemoved) {
      melde('inputs', satz('regie.camera.removed', '{name} is no longer in the camera plan. Exported by name only.', { name: label }))
    }
    const eindeutig = label !== '' && !geraete.some((d) => d !== device && gleich(d.name, label))
    if (!eindeutig) {
      melde('inputs', satz('regie.camera.nameTwice', 'Several cameras are called “{name}” and at least one has no camera plan id. Rename one, otherwise nobody can tell them apart.', { name: label || '?' }))
      return { device, label, ref: null }
    }
    return { device, label, ref: { label } }
  })
  const [projekt] = projekte
  return { kameras, ...(projekte.size === 1 && projekt ? { projectId: projekt } : {}) }
}

// ─── Mischereingaenge ──────────────────────────────────────────────────────

interface Ankunft {
  kamera: Kamera
  zielId: string
  portId: string
  weg: string
}

/** Der Weg bis einschliesslich Schritt `i`, als eine Zeile. */
const wegBis = (k: SignalChain, i: number): string => chainOneLine({ ...k, steps: k.steps.slice(0, i + 1) })

/** Alle Bildziele einer Kamera: je Weg das ERSTE schaltende Geraet der gesuchten Art. */
const ankuenfte = (
  kamera: Kamera,
  ketten: readonly SignalChain[],
  geraete: ReadonlyMap<string, EquipmentItem>,
  istZiel: (d: EquipmentItem) => boolean,
): Ankunft[] => {
  const out = new Map<string, Ankunft>()
  for (const k of ketten) {
    // Hinter dem ersten Mischer ist das Signal dessen Programm und nicht mehr
    // die Kamera, auch wenn der Plan den Weg weiterfuehrt.
    const i = k.steps.findIndex((s) => {
      const d = geraete.get(s.toEquipmentId)
      return d !== undefined && istZiel(d)
    })
    if (i < 0) continue
    const s = k.steps[i]
    const port = geraete.get(s.toEquipmentId)?.inputs.find((p) => p.id === s.toPortId)
    if (!port || !BILD(port)) continue
    out.set(port.id, { kamera, zielId: s.toEquipmentId, portId: port.id, weg: wegBis(k, i) })
  }
  return [...out.values()]
}

/** Warum eine Kamera keinen Mischer erreicht. */
const verfehlt = (
  kamera: Kamera,
  ketten: readonly SignalChain[],
  geraete: ReadonlyMap<string, EquipmentItem>,
  cables: readonly Cable[],
): Satz => {
  const name = kamera.label
  const bild = ketten.filter((k) => {
    const p = kamera.device.outputs.find((o) => o.id === k.steps[0].fromPortId)
    return p !== undefined && (BILD(p) || p.connectorType === 'Wireless/RF') && !isReferencePort(p)
  })
  if (bild.length === 0) return satz('regie.inputs.notCabled', '{name}: no picture output is cabled.', { name })
  const kette = bild.find((k) => k.end !== 'ziel') ?? bild[0]
  const letztes = kette.steps[kette.steps.length - 1]
  if (kette.end !== 'ziel') {
    return satz('regie.inputs.broken', '{name}: the path breaks off at {device}. {reason}', {
      name,
      device: letztes.toEquipmentName,
      reason: kette.endSatz ?? kette.endNote,
    })
  }
  const weiter = cables.some((c) => c.fromEquipmentId === letztes.toEquipmentId)
  return weiter && geraete.has(letztes.toEquipmentId)
    ? satz('regie.inputs.endsThrough', '{name}: the path ends at {device}. If it passes the signal on, mark it as a converter in its properties.', { name, device: letztes.toEquipmentName })
    : satz('regie.inputs.ends', '{name}: the path ends at {device}, not at a switcher.', { name, device: letztes.toEquipmentName })
}

// ─── Ton ───────────────────────────────────────────────────────────────────

const istRechner = (d: EquipmentItem): boolean => /^pc$|computer|laptop|rechner/i.test(d.category ?? '')

const MEHRKANAL_STECKER = /^(usb.*|thunderbolt|firewire.*|ethernet\/rj45|ethercon|fiber.*|sfp.*)$/i

/** Pult, Interface oder digitale Stagebox: mehrere Toneingaenge, eine Leitung hinaus. */
const istTongeraet = (d: EquipmentItem): boolean =>
  !istRechner(d) &&
  !istKamera(d) &&
  detectNetworkDevice(d) === null &&
  detectDeviceKind(d) === null &&
  innenansichtRolle(d) === null &&
  d.inputs.filter(TON).length > (/audio|sound|ton|mischpult/i.test(d.category ?? '') ? 0 : 3)

/**
 * Die Tongeraete, die ueber eine Mehrkanal-Leitung (USB, Dante, AES50) an
 * `start` haengen, auch ueber Netzwerk-Switches hinweg.
 */
const digitaleNachbarn = (
  start: string,
  cables: readonly Cable[],
  geraete: ReadonlyMap<string, EquipmentItem>,
): string[] => {
  const mehrkanalig = (deviceId: string, portId: string) => {
    const d = geraete.get(deviceId)
    const p = d && [...d.inputs, ...d.outputs].find((x) => x.id === portId)
    return !!p && MEHRKANAL_STECKER.test(p.connectorType)
  }
  const gesehen = new Set([start])
  const gefunden: string[] = []
  const offen = [start]
  while (offen.length > 0) {
    const id = offen.shift() as string
    for (const c of cables) {
      const anderes = c.fromEquipmentId === id ? c.toEquipmentId : c.toEquipmentId === id ? c.fromEquipmentId : null
      if (anderes === null || gesehen.has(anderes)) continue
      if (!mehrkanalig(c.fromEquipmentId, c.fromPortId) || !mehrkanalig(c.toEquipmentId, c.toPortId)) continue
      const d = geraete.get(anderes)
      if (!d) continue
      gesehen.add(anderes)
      if (detectNetworkDevice(d) === 'switch') offen.push(anderes)
      else if (istTongeraet(d)) gefunden.push(anderes)
    }
  }
  return gefunden
}

/** Woerter, die eine Quelle benennen. Trifft mehr als eine Gruppe, bleibt die Rolle offen. */
const ROLLEN: ReadonlyArray<[RegieAudioRole, RegExp]> = [
  ['click', /\b(click|klick|metronom\w*)\b/i],
  ['ambience', /\b(ambi\w*|atmo\w*|audience|publikum\w*|crowd|raummikro\w*|room mic\w*)\b/i],
  ['voice', /\b(vocals?|vox|voc|gesang\w*|sprecher\w*|speaker|redner\w*|moderat\w*|presenter|host|lectern|headset\w*|lavalier\w*|ansteck\w*)\b/i],
  ['instrument', /\b(kick|bass ?drum|snare|toms?|hi-?hat|overheads?|drums?|schlagzeug|bass|gitarren?|guitars?|gtr|keys|keyboards?|piano|klavier|orgel|organ|synth\w*|violin\w*|viola|cello|geigen?|sax\w*|trumpet|trompeten?|trombone|posaunen?|perc\w*|cajon|flute)\b/i],
]

const rolleAus = (text: string): RegieAudioRole | undefined => {
  const treffer = ROLLEN.filter(([, muster]) => muster.test(text)).map(([rolle]) => rolle)
  return treffer.length === 1 ? treffer[0] : undefined
}

interface Tonquelle {
  device: EquipmentItem
  port?: Port
  weg: string
}

/** Was an welchem Toneingang der Geraete `ziele` ankommt: der Weg zurueck zur Quelle. */
const tonquellen = (
  ziele: readonly string[],
  plan: RegiePlan,
  geraete: ReadonlyMap<string, EquipmentItem>,
): Map<string, Tonquelle[]> => {
  // Nur Geraete fragen, die die Ziele ueberhaupt erreichen koennen: die
  // Verfolgung laeuft vorwaerts, und ein grosser Plan hat hunderte.
  const oberhalb = new Set<string>()
  const offen = [...ziele]
  while (offen.length > 0) {
    const id = offen.pop() as string
    for (const c of plan.cables) {
      if (c.toEquipmentId !== id || oberhalb.has(c.fromEquipmentId)) continue
      oberhalb.add(c.fromEquipmentId)
      offen.push(c.fromEquipmentId)
    }
  }
  const jePort = new Map<string, { kabel: string; quelle: Tonquelle }[]>()
  for (const id of oberhalb) {
    const device = geraete.get(id)
    if (!device) continue
    for (const k of signalChains(plan.equipment, plan.cables, { vonEquipmentId: id, auchDirekte: true })) {
      const i = k.steps.findIndex((s) => ziele.includes(s.toEquipmentId))
      if (i < 0) continue
      const erster = k.steps[0]
      const eintrag = {
        kabel: k.steps.slice(0, i + 1).map((s) => s.cableId).join('>'),
        quelle: { device, port: device.outputs.find((p) => p.id === erster.fromPortId), weg: wegBis(k, i) },
      }
      const portId = k.steps[i].toPortId
      const liste = jePort.get(portId) ?? []
      if (!liste.some((e) => e.kabel === eintrag.kabel)) jePort.set(portId, [...liste, eintrag])
    }
  }
  // Ein Weg, der nur das Endstueck eines laengeren ist, beginnt an einer
  // Zwischenstation. Die Quelle ist der Anfang des laengeren.
  const out = new Map<string, Tonquelle[]>()
  for (const [portId, liste] of jePort) {
    out.set(portId, liste.filter((e) => !liste.some((l) => l !== e && l.kabel.endsWith(`>${e.kabel}`))).map((e) => e.quelle))
  }
  return out
}

// ─── Zusammensetzen ────────────────────────────────────────────────────────

const nachNummer = <T extends { input: number }>(a: T, b: T): number => a.input - b.input

/** Der gewuenschte Eintrag, sonst der mit den meisten Treffern (Reihenfolge des Plans bei Gleichstand). */
const waehle = (liste: readonly RegieWahl[], wunsch: string | undefined): RegieWahl | undefined =>
  liste.find((w) => w.id === wunsch) ?? liste.reduce<RegieWahl | undefined>((b, w) => (!b || w.count > b.count ? w : b), undefined)

export const buildRegieSignals = (plan: RegiePlan, opts: RegieOptionen = {}): RegieErgebnis => {
  const { equipment, cables } = plan
  const geraete = new Map(equipment.map((e) => [e.id, e]))
  const hinweise: RegieHinweis[] = []
  const melde = (bereich: RegieBereich, s: Satz) => {
    const h = { bereich, ...befundAls('message', s) }
    if (!hinweise.some((x) => x.bereich === bereich && x.message === h.message)) hinweise.push(h)
  }
  const signals: RegieSignals = {}

  // ── Kameras auf Mischereingaengen ────────────────────────────────────────
  const { kameras, projectId } = kamerasDesPlans(equipment, melde)
  const hatMischer = equipment.some((d) => innenansichtRolle(d) === 'mixer' && d.inputs.some(BILD))
  const istZiel = (d: EquipmentItem) => innenansichtRolle(d) === (hatMischer ? 'mixer' : 'router')
  const ketten = new Map(
    kameras.map((k) => [
      k.device.id,
      signalChains(equipment, cables, { vonEquipmentId: k.device.id, auchDirekte: true }),
    ]),
  )
  const alle = kameras.flatMap((k) => ankuenfte(k, ketten.get(k.device.id) ?? [], geraete, istZiel))

  const switchers: RegieWahl[] = equipment
    .filter((d) => istZiel(d) && d.inputs.some(BILD))
    .map((d) => ({
      id: d.id,
      name: d.name,
      count: new Set(alle.filter((a) => a.zielId === d.id).map((a) => a.kamera.device.id)).size,
    }))
  const switcher = waehle(switchers, opts.switcherId)
  const mischer = switcher ? geraete.get(switcher.id) : undefined
  const zaehlung: Zaehlung = { zaehlt: BILD, atem: mischer !== undefined && detectDeviceKind(mischer) === 'atem' }

  const inputs: RegieInput[] = []
  const inputPaths = new Map<number, string>()
  /** Kamera je Eingangsnummer, fuer die Beschriftung der Kacheln. */
  const kameraAnEingang = new Map<number, string>()

  if (kameras.length === 0) {
    melde('inputs', satz('regie.inputs.noCamera', 'The plan has no cameras.'))
  } else if (!mischer) {
    melde('inputs', satz('regie.inputs.noSwitcher', 'The plan has no switcher and no router with picture inputs.'))
  } else {
    if (!hatMischer) {
      melde('inputs', satz('regie.inputs.routerOnly', 'There is no switcher in the plan. The numbers are inputs of the router {device}.', { device: mischer.name }))
    }
    for (const kamera of kameras) {
      const hier = alle.filter((a) => a.kamera === kamera && a.zielId === mischer.id)
      if (hier.length === 0) {
        const dort = alle.find((a) => a.kamera === kamera)
        melde(
          'inputs',
          dort
            ? satz('regie.inputs.otherSwitcher', '{name} arrives at {other}, not at {device}.', { name: kamera.label, other: geraete.get(dort.zielId)?.name ?? '?', device: mischer.name })
            : verfehlt(kamera, ketten.get(kamera.device.id) ?? [], geraete, cables),
        )
        continue
      }
      for (const a of hier) {
        const portName = portDisplayLabel(mischer.inputs.find((p) => p.id === a.portId) as Port)
        const andere = alle.filter((x) => x.portId === a.portId && x.kamera !== kamera).map((x) => x.kamera.label)
        if (andere.length > 0) {
          melde('inputs', satz('regie.inputs.twoCameras', 'Several cameras arrive on {device} · {port}: {names}. Which one is on air there is not in the plan.', { device: mischer.name, port: portName, names: [kamera.label, ...andere].sort().join(', ') }))
          continue
        }
        const input = eingangsNummer(mischer, a.portId, zaehlung)
        if (input === null) {
          melde('inputs', satz('regie.inputs.noNumber', '{name} arrives on {device} · {port}. The switcher number of that input is not clear from the plan.', { name: kamera.label, device: mischer.name, port: portName }))
          continue
        }
        kameraAnEingang.set(input, kamera.label)
        inputPaths.set(input, a.weg)
        if (kamera.ref) inputs.push({ ...kamera.ref, input })
      }
    }
  }
  if (inputs.length > 0) signals.inputs = inputs.sort(nachNummer)

  // ── Multiviewer-Kacheln ──────────────────────────────────────────────────
  const belegt = (mischer ? multiViewersOf(mischer) : [])
    .map(migrateMvToQuadrants)
    .map((mv) => ({ mv, fenster: mvWindows(mv).filter((w) => w.sourceId !== undefined && w.sourceId > 0) }))
    .filter((m) => m.fenster.length > 0)
  const multiViewers: RegieWahl[] = belegt.map(({ mv, fenster }) => ({
    id: String(mv.index),
    name: `Multiviewer ${mv.index + 1}`,
    count: fenster.length,
  }))
  const bild = belegt.find(({ mv }) => mv.index === opts.multiViewer) ?? belegt[0]
  if (mischer && bild) {
    const eingaenge = new Map<number, Port>()
    for (const p of mischer.inputs.filter(BILD)) {
      const n = eingangsNummer(mischer, p.id, zaehlung)
      if (n !== null) eingaenge.set(n, p)
    }
    const interne = new Map(atemPortSources(mischer).filter((s) => s.isOutput).map((s) => [s.id, s.name]))
    signals.multiview = bild.fenster.map((w): RegieTile => {
      const id = w.sourceId as number
      const port = eingaenge.get(id)
      // Quadrant (gross) bzw. Quadrant und Zelle darin, siehe `mvWindowIndex`.
      const q = w.big ? w.windowIndex : Math.floor(w.windowIndex / 10) - 1
      const c = w.big ? 0 : w.windowIndex % 10
      const kante = w.big ? 0.5 : 0.25
      const rect = {
        x: (q % 2) * 0.5 + (c % 2) * 0.25,
        y: Math.floor(q / 2) * 0.5 + Math.floor(c / 2) * 0.25,
        w: kante,
        h: kante,
      }
      if (port) return { label: kameraAnEingang.get(id) ?? portDisplayLabel(port), input: id, rect }
      const fest = id === 10010 ? 'PGM' : id === 10011 ? 'PVW' : undefined
      return { label: fest ?? interne.get(id) ?? `Source ${id}`, rect }
    })
  } else if (mischer) {
    melde('multiview', satz('regie.multiview.none', 'The plan has no multiviewer layout for {device}.', { device: mischer.name }))
  }
  for (const d of equipment) {
    if (detectDeviceKind(d) !== 'multiviewer' || !cables.some((c) => c.toEquipmentId === d.id)) continue
    melde('multiview', satz('regie.multiview.standalone', '{device}: the plan does not know which tile shows which input.', { device: d.name }))
  }

  // ── Tonkanaele ───────────────────────────────────────────────────────────
  const rollen = new Map((plan.sourceIdentities ?? []).map((s) => [s.id, s.name]))
  const rechner = equipment.filter(istRechner).map((d) => ({
    device: d,
    direkt: d.inputs.filter((p) => TON(p) && cables.some((c) => c.toPortId === p.id)),
    digital: digitaleNachbarn(d.id, cables, geraete),
  }))
  const captures: RegieWahl[] = rechner
    .filter((r) => r.direkt.length > 0 || r.digital.length > 0)
    .map((r) => ({ id: r.device.id, name: r.device.name, count: r.direkt.length + r.digital.length }))
  const capture = waehle(captures, opts.captureId)
  const aufnahme = rechner.find((r) => r.device.id === capture?.id)
  const audioPaths = new Map<number, string>()
  let einsZuEinsMoeglich = false

  if (!aufnahme) {
    melde('audio', satz('regie.audio.noCapture', 'No computer in the plan has an audio input or a desk connected.'))
  } else {
    // Hinter der Mehrkanal-Leitung: das Pult, und was an ihm digital haengt.
    const [pult] = aufnahme.digital
    const kette =
      aufnahme.digital.length === 1
        ? [pult, ...digitaleNachbarn(pult, cables, geraete).filter((id) => id !== aufnahme.device.id)]
        : []
    const ziele = [aufnahme.device.id, ...kette]
    const quellen = tonquellen(ziele, plan, geraete)
    if (aufnahme.digital.length > 1) {
      melde('audio', satz('regie.audio.severalDesks', '{names} share the network with {computer}. The plan does not say whose channels it records.', { names: aufnahme.digital.map((id) => geraete.get(id)?.name ?? '?').join(', '), computer: aufnahme.device.name }))
    }

    const mitQuelle = (id: string) => (geraete.get(id)?.inputs ?? []).filter((p) => TON(p) && (quellen.get(p.id)?.length ?? 0) > 0)
    einsZuEinsMoeglich = kette.some((id) => mitQuelle(id).length > 0)
    if (einsZuEinsMoeglich && !opts.einsZuEins) {
      melde('audio', satz('regie.audio.viaDesk', '{desk} sends many channels to {computer} over one cable. Which input ends up on which channel is set on the desk, not in the plan.', { desk: geraete.get(pult)?.name ?? '?', computer: aufnahme.device.name }))
    }

    const quellenIds = ziele.flatMap(mitQuelle).flatMap((p) => quellen.get(p.id) ?? []).map((q) => q.device.id)
    const jeKanal = new Map<number, { eintrag: RegieAudioChannel; weg: string }[]>()
    for (const id of opts.einsZuEins ? ziele : [aufnahme.device.id]) {
      const d = geraete.get(id) as EquipmentItem
      for (const port of mitQuelle(id)) {
        const am = quellen.get(port.id) as Tonquelle[]
        const stelle = { device: d.name, port: portDisplayLabel(port) }
        if (am.length > 1) {
          melde('audio', satz('regie.audio.twoSources', 'Several sources arrive on {device} · {port}: {names}.', { ...stelle, names: am.map((q) => q.device.name).join(', ') }))
          continue
        }
        const [q] = am
        const nummer = eingangsNummer(d, port.id, { zaehlt: TON, streng: true })
        if (nummer === null) {
          melde('audio', satz('regie.audio.noNumber', '{name} arrives on {device} · {port}. The channel number of that input is not clear from the plan.', { name: q.device.name, ...stelle }))
          continue
        }
        const inhalt = q.port?.contentLabel?.trim()
        const rolle = q.device.sourceIdentityId ? rollen.get(q.device.sourceIdentityId)?.trim() : undefined
        const gespeist = q.device.inputs.filter((p) => TON(p) && cables.some((c) => c.toPortId === p.id)).length
        const istPult = istTongeraet(q.device) && (gespeist > 1 || q.device.inputs.filter(TON).length > 3)
        // Pult und Doppelempfaenger liefern mehrere Signale; der Name allein sagt nicht, welches.
        const ausgang = (istPult || quellenIds.filter((x) => x === q.device.id).length > 1) && q.port
        const label = inhalt || rolle || (ausgang ? `${q.device.name} · ${portDisplayLabel(ausgang)}` : q.device.name)
        const role = istPult
          ? /\bdirect\b/i.test(q.port?.name ?? '')
            ? undefined
            : ('mix' as const)
          : rolleAus(`${label} ${q.device.name}`)
        if (gespeist === 1 && !istPult) {
          melde('audio', satz('regie.audio.startsAt', '{name}: the path begins here, although something is plugged into it. If it passes the signal on, mark it as a converter in its properties.', { name: q.device.name }))
        }
        jeKanal.set(nummer, [...(jeKanal.get(nummer) ?? []), { eintrag: { channel: nummer, label, ...(role ? { role } : {}) }, weg: q.weg }])
      }
    }
    const audio: RegieAudioChannel[] = []
    for (const [channel, liste] of [...jeKanal].sort(([a], [b]) => a - b)) {
      if (liste.length > 1) {
        melde('audio', satz('regie.audio.channelTwice', 'Channel {n} would carry several sources: {names}.', { n: channel, names: liste.map((l) => l.eintrag.label).join(', ') }))
        continue
      }
      audio.push(liste[0].eintrag)
      audioPaths.set(channel, liste[0].weg)
    }
    if (audio.length > 0) signals.audio = audio
  }

  // ── Intercom der Operatoren ──────────────────────────────────────────────
  const slot = plan.intercom
  const cueChannels = new Map<string, RegieWahl>()
  if (!slot || slot.stations.length === 0) {
    if (kameras.length > 0) melde('intercom', satz('regie.intercom.none', 'The plan has no intercom stations.'))
  } else {
    const kanaele = new Map(slot.channels.map((c) => [c.id, c.name.trim()]))
    const intercom: RegieIntercomEntry[] = []
    const ohne: string[] = []
    for (const kamera of kameras) {
      const einzig = kameras.filter((k) => gleich(k.label, kamera.label)).length === 1
      const stellen = slot.stations.filter((s) =>
        s.equipmentId !== undefined && geraete.has(s.equipmentId) && istKamera(geraete.get(s.equipmentId) as EquipmentItem)
          ? s.equipmentId === kamera.device.id
          : einzig && gleich(s.name, kamera.label),
      )
      if (stellen.length === 0) {
        ohne.push(kamera.label)
        continue
      }
      // Ansagen muss der Operator HOEREN; ein reiner Sprechweg zaehlt nicht.
      const ids = [...new Set(stellen.flatMap((s) => s.memberships.filter((m) => m.listen).map((m) => m.channelId)))].filter((id) => kanaele.get(id))
      if (ids.length === 0) {
        melde('intercom', satz('regie.intercom.noChannel', '{name}: the station listens to no channel.', { name: kamera.label }))
        continue
      }
      if (ids.length > 1) {
        for (const id of ids) {
          const w = cueChannels.get(id) ?? { id, name: kanaele.get(id) as string, count: 0 }
          cueChannels.set(id, { ...w, count: w.count + 1 })
        }
      }
      const id = ids.length === 1 ? ids[0] : ids.find((x) => x === opts.cueChannelId)
      if (id === undefined) {
        melde('intercom', satz('regie.intercom.several', '{name} listens to several channels: {names}. Choose the one for camera cues.', { name: kamera.label, names: ids.map((x) => kanaele.get(x)).join(', ') }))
        continue
      }
      if (kamera.ref) intercom.push({ ...kamera.ref, channel: kanaele.get(id) as string })
    }
    if (ohne.length > 0) melde('intercom', satz('regie.intercom.noStation', 'No intercom station for {names}.', { names: ohne.join(', ') }))
    if (intercom.length > 0) signals.intercom = intercom
  }

  return {
    signals,
    hinweise,
    ...(projectId ? { projectId } : {}),
    cameras: kameras.length,
    inputPaths,
    audioPaths,
    switchers,
    ...(switcher ? { switcherId: switcher.id } : {}),
    multiViewers,
    ...(bild ? { multiViewer: bild.mv.index } : {}),
    captures,
    ...(capture ? { captureId: capture.id } : {}),
    cueChannels: [...cueChannels.values()],
    einsZuEinsMoeglich,
  }
}

/** Die Datei. Uhr und Version kommen vom Aufrufer. */
export const buildRegieFile = (
  ergebnis: Pick<RegieErgebnis, 'signals' | 'projectId'>,
  meta: { appVersion: string; exportedAt: string },
): RegieFile => ({
  kind: REGIE_KIND,
  formatVersion: REGIE_VERSION,
  app: 'cable-planner',
  appVersion: meta.appVersion,
  exportedAt: meta.exportedAt,
  ...(ergebnis.projectId ? { projectId: ergebnis.projectId } : {}),
  signals: ergebnis.signals,
})
