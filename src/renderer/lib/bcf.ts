// ───────────────────────────────────────────────────────────────────────────
// #1356 — Notizen als BCF 3.0 (BIM Collaboration Format, buildingSMART).
//
// Datei rein, Datei raus: Architekt und Bauleitung oeffnen die Punkte in
// BIMcollab, Dalux, Solibri, haengen Kommentare an, setzen „Closed" und
// schicken die Datei zurueck. Ein Server-Abgleich (BCF-API, OAuth) ist
// bewusst nicht dabei — erst, wenn der Dateiweg genutzt wird.
//
// Aufbau des Archivs (Schemas: github.com/buildingSMART/BCF-XML, release_3_0):
//   bcf.version              <Version VersionId="3.0"/>
//   extensions.xml           erlaubte Typen, Status, Nutzer
//   <topic-guid>/markup.bcf  Topic: Titel, Status, Zustaendig, Faellig, Kommentare
//   <topic-guid>/viewpoint.bcfv   Kamera + Auswahl (IfcSpace des Raums)
//   <topic-guid>/snapshot.jpg     das erste Foto der Notiz
//
// ─── KOORDINATEN ───────────────────────────────────────────────────────────
//
// BCF rechnet in Metern im Koordinatensystem des IFC-Modells (Z oben). Der
// Canvas kennt das Modell nicht — ausser fuer Raeume aus dem IFC-Import:
// deren Rahmen tragen die Modell-Grundflaeche (`ifcBox`). Eine Stelle im
// Rahmen wird relativ zu seinen Kanten in diese Flaeche gerechnet; so stimmt
// sie auch, wenn der Rahmen auf dem Canvas verschoben wurde. Zusaetzlich
// steht der IfcSpace in der Auswahl des Viewpoints: auch ein Programm, das
// der Kamera nicht folgt, markiert den richtigen Raum.
//
// Ohne IFC-Raum gibt es kein Modell, in das die Stelle muesste; sie wird mit
// dem Massstab der Laengenschaetzung vom Canvas-Ursprung aus gerechnet. Der
// Punkt reist dann mit, landet in einem fremden Modell aber irgendwo.
//
// ─── RUECKWEG ──────────────────────────────────────────────────────────────
//
// Die Topic-Guid IST die Id der Notiz. Kommt ein Punkt zurueck, ersetzt er
// den vorhandenen statt daneben zu stehen; sein Ort bleibt der hiesige (der
// ist genauer als eine Kamera). Ein neuer Punkt von der Gegenseite bekommt
// seinen Raum ueber die Auswahl (IfcSpace) oder, wo die fehlt, ueber den
// Blickstrahl der Kamera bis auf den Boden einer Etage.
// ───────────────────────────────────────────────────────────────────────────
import { strToU8, zipSync } from 'fflate'
import { v4 as uuidv4 } from 'uuid'
import type { Notiz, NotizKommentar } from '../types/notiz'
import type { Foto } from '../types/foto'
import type { Floor, LocationFrame } from '../types/location'
import type { RaumObjekt } from '../types/raum'
import { raumSzene } from './raumSzene'
import { notizOrt, notizRaum } from './notizen'
import { etageVon } from './etagen'
import { fotosZurNotiz } from './fotoMasse'
import { alsText, attr, datei, entpacke, kind, kinder, kindText, parseXml, text, zahl, type XmlKnoten } from './gdtf/xml'

export interface BcfProjekt {
  equipment: readonly { id: string; x: number; y: number; width?: number; height?: number }[]
  cables: readonly { id: string; fromEquipmentId: string; toEquipmentId: string }[]
  locations?: readonly LocationFrame[]
  floors?: readonly Floor[]
  notizen?: readonly Notiz[]
  fotos?: readonly Foto[]
  /** #1410: Raumobjekte; ein Mangel an einem Objekt traegt dessen Lage und Id im Viewpoint. */
  raumObjekte?: readonly RaumObjekt[]
}

export interface Punkt3 {
  x: number
  y: number
  z: number
}

/** Augenhoehe ueber dem Boden, auf die die Kamera zielt (m). */
const ZIELHOEHE_M = 1.2
/** Von wo die Kamera schaut: 3 m suedlich, 6 m ueber dem Ziel — schraeg von oben in den Raum. */
const KAMERA_VERSATZ: Punkt3 = { x: 0, y: -3, z: 6 }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const boden = (raum: LocationFrame | undefined, floors: readonly Floor[]): number =>
  etageVon(raum, floors)?.elevationM ?? 0

/** Canvas-Stelle → Modellkoordinaten (m, Z oben). */
export function inModell(
  ort: { x: number; y: number },
  raum: LocationFrame | undefined,
  floors: readonly Floor[],
  metersPer100px: number,
): Punkt3 {
  const z = boden(raum, floors) + ZIELHOEHE_M
  const b = raum?.ifcBox
  if (raum && b && raum.width > 0 && raum.height > 0) {
    return {
      x: b.minX + ((ort.x - raum.x) / raum.width) * (b.maxX - b.minX),
      y: b.maxY - ((ort.y - raum.y) / raum.height) * (b.maxY - b.minY),
      z,
    }
  }
  const m = metersPer100px / 100
  return { x: ort.x * m, y: -ort.y * m, z }
}

/** Modellkoordinaten → Canvas-Stelle in einem IFC-Raum (Umkehrung von `inModell`). */
export function ausModell(p: { x: number; y: number }, raum: LocationFrame & { ifcBox: NonNullable<LocationFrame['ifcBox']> }) {
  const b = raum.ifcBox
  return {
    x: Math.round(raum.x + ((p.x - b.minX) / (b.maxX - b.minX)) * raum.width),
    y: Math.round(raum.y + ((b.maxY - p.y) / (b.maxY - b.minY)) * raum.height),
  }
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const el = (name: string, wert: string | undefined): string =>
  wert !== undefined && wert.trim() !== '' ? `<${name}>${esc(wert)}</${name}>` : ''

const zahlXml = (n: number): string => String(Math.round(n * 1e6) / 1e6)

const punktXml = (name: string, p: Punkt3): string =>
  `<${name}><X>${zahlXml(p.x)}</X><Y>${zahlXml(p.y)}</Y><Z>${zahlXml(p.z)}</Z></${name}>`

const norm = (p: Punkt3): Punkt3 => {
  const l = Math.hypot(p.x, p.y, p.z) || 1
  return { x: p.x / l, y: p.y / l, z: p.z / l }
}

const XML_KOPF = '<?xml version="1.0" encoding="UTF-8"?>\n'

/** BCF-Status → hier. Alles, was nach „fertig" klingt, ist erledigt; der Rest offen. */
const ERLEDIGT = /closed|resolved|done|fixed|complete|erledigt|geschlossen|behoben/i

/** Faellig: ein Tag, zur Mittagszeit UTC — so bleibt es in jeder Zeitzone von -11 bis +11 h derselbe Tag. */
const faelligXml = (tag: string) => `${tag}T12:00:00Z`

const tagAus = (iso: string): string | undefined => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : undefined
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
}

const zeitpunkt = (iso: string | undefined, ersatz: string): string =>
  iso && !Number.isNaN(new Date(iso).getTime()) ? new Date(iso).toISOString() : ersatz

/** Data-URI → Bytes und Endung; nur PNG und JPEG sind in BCF erlaubt. */
function bildAusDataUri(uri: string): { bytes: Uint8Array; endung: 'png' | 'jpg' } | undefined {
  const m = /^data:image\/(png|jpe?g);base64,(.*)$/s.exec(uri)
  if (!m) return undefined
  const roh = atob(m[2])
  const bytes = new Uint8Array(roh.length)
  for (let i = 0; i < roh.length; i++) bytes[i] = roh.charCodeAt(i)
  return { bytes, endung: m[1] === 'png' ? 'png' : 'jpg' }
}

export interface BcfExportOptionen {
  metersPer100px: number
  /** Fuer CreationAuthor, wo die Notiz keinen nennt. */
  autor?: string
  /** Nur diese Notizen; fehlt = alle. */
  ids?: ReadonlySet<string>
}

/** Die Notizen als `.bcf`-Archiv (BCF 3.0). */
export function bcfExport(projekt: BcfProjekt, opt: BcfExportOptionen): Uint8Array {
  const floors = projekt.floors ?? []
  const locations = projekt.locations ?? []
  const notizen = (projekt.notizen ?? []).filter((n) => !opt.ids || opt.ids.has(n.id))
  const dateien: Record<string, Uint8Array> = {}
  const jetzt = new Date().toISOString()
  const typen = new Set(['Issue'])
  const status = new Set(['Open', 'Closed'])
  const nutzer = new Set<string>()
  const raumLagen = projekt.raumObjekte?.length ? new Map(raumSzene([...projekt.raumObjekte]).objekte.map((o) => [o.id, o.pos])) : undefined

  for (const n of notizen) {
    const ort = notizOrt(n, projekt)
    const raum = notizRaum(n, ort, locations)
    const vpGuid = uuidv4()
    let snapshot: string | undefined
    const foto = fotosZurNotiz(projekt.fotos, n.id).map((f) => bildAusDataUri(f.dataUri)).find(Boolean)
    if (foto) {
      snapshot = `snapshot.${foto.endung}`
      dateien[`${n.id}/${snapshot}`] = foto.bytes
    }

    // #1410: haengt der Mangel an einem Raumobjekt, steht seine Lage (Meter im Raum) im Viewpoint.
    const objektId = n.zeigtAuf?.raumObjektId
    const objektLage = objektId ? raumLagen?.get(objektId) : undefined
    if (ort || objektLage) {
      const ziel = ort ? inModell(ort, raum, floors, opt.metersPer100px) : { ...objektLage! }
      const auge = { x: ziel.x + KAMERA_VERSATZ.x, y: ziel.y + KAMERA_VERSATZ.y, z: ziel.z + KAMERA_VERSATZ.z }
      const blick = norm({ x: ziel.x - auge.x, y: ziel.y - auge.y, z: ziel.z - auge.z })
      // Senkrecht zum Blick und nach oben geneigt (Blick in der y/z-Ebene).
      const oben = norm({ x: 0, y: -blick.z, z: blick.y })
      // Auswahl: der IfcSpace des Raums und, was hier das Ziel ist, mit der eigenen Id (AuthoringToolId).
      const komponenten = [
        ...(raum?.ifcGuid ? [`<Component IfcGuid="${esc(raum.ifcGuid)}"/>`] : []),
        ...(objektId && objektLage ? [`<Component><OriginatingSystem>cable-planner</OriginatingSystem><AuthoringToolId>${esc(objektId)}</AuthoringToolId></Component>`] : []),
        ...(n.zeigtAuf?.equipmentId ? [`<Component><OriginatingSystem>cable-planner</OriginatingSystem><AuthoringToolId>${esc(n.zeigtAuf.equipmentId)}</AuthoringToolId></Component>`] : []),
      ]
      const auswahl = komponenten.length ? `<Selection>${komponenten.join('')}</Selection>` : ''
      dateien[`${n.id}/viewpoint.bcfv`] = strToU8(
        XML_KOPF +
          `<VisualizationInfo Guid="${vpGuid}">` +
          `<Components>${auswahl}<Visibility DefaultVisibility="true">${raum?.ifcGuid ? '<ViewSetupHints SpacesVisible="true"/>' : ''}</Visibility></Components>` +
          `<PerspectiveCamera>${punktXml('CameraViewPoint', auge)}${punktXml('CameraDirection', blick)}${punktXml('CameraUpVector', oben)}` +
          `<FieldOfView>60</FieldOfView><AspectRatio>1.5</AspectRatio></PerspectiveCamera>` +
          `</VisualizationInfo>`,
      )
    }
    const mitViewpoint = !!ort || !!objektLage || !!snapshot

    const typ = n.bcf?.typ ?? 'Issue'
    const st = n.bcf?.status ?? (n.status === 'erledigt' ? 'Closed' : 'Open')
    typen.add(typ)
    status.add(st)
    if (n.zustaendig) nutzer.add(n.zustaendig)
    const angelegt = zeitpunkt(n.angelegtAm, jetzt)
    const titel = n.titel?.trim() || n.text?.trim().split('\n')[0] || 'Note'
    const kommentare = (n.kommentare ?? [])
      .map(
        (k) =>
          `<Comment Guid="${UUID.test(k.id) ? k.id : uuidv4()}"><Date>${zeitpunkt(k.am, jetzt)}</Date>` +
          `<Author>${esc(k.von.trim() || 'unknown')}</Author>${el('Comment', k.text)}</Comment>`,
      )
      .join('')
    dateien[`${n.id}/markup.bcf`] = strToU8(
      XML_KOPF +
        `<Markup><Topic Guid="${n.id}" TopicType="${esc(typ)}" TopicStatus="${esc(st)}">` +
        el('Title', titel) +
        `<CreationDate>${angelegt}</CreationDate>` +
        el('CreationAuthor', n.von || opt.autor || 'LZ Cable Planner') +
        (n.geaendertAm ? `<ModifiedDate>${zeitpunkt(n.geaendertAm, angelegt)}</ModifiedDate>` : '') +
        (n.faellig ? `<DueDate>${faelligXml(n.faellig)}</DueDate>` : '') +
        el('AssignedTo', n.zustaendig) +
        el('Description', n.text) +
        (kommentare ? `<Comments>${kommentare}</Comments>` : '') +
        (mitViewpoint
          ? `<Viewpoints><ViewPoint Guid="${vpGuid}">${ort || objektLage ? '<Viewpoint>viewpoint.bcfv</Viewpoint>' : ''}${
              snapshot ? `<Snapshot>${snapshot}</Snapshot>` : ''
            }</ViewPoint></Viewpoints>`
          : '') +
        `</Topic></Markup>`,
    )
  }

  const liste = (aussen: string, innen: string, werte: Iterable<string>) => {
    const s = [...werte].map((w) => el(innen, w)).join('')
    return s ? `<${aussen}>${s}</${aussen}>` : ''
  }
  dateien['bcf.version'] = strToU8(`${XML_KOPF}<Version VersionId="3.0"/>`)
  dateien['extensions.xml'] = strToU8(
    `${XML_KOPF}<Extensions>${liste('TopicTypes', 'TopicType', typen)}${liste('TopicStatuses', 'TopicStatus', status)}${liste('Users', 'User', nutzer)}</Extensions>`,
  )
  return zipSync(dateien)
}

// ─── Import ────────────────────────────────────────────────────────────────

export class BcfLeseFehler extends Error {}

export interface BcfImportErgebnis {
  /** Neue und aktualisierte Notizen (gleiche Id = derselbe Punkt). */
  notizen: Notiz[]
  /** Schnappschuesse als Fotos der Notizen. */
  fotos: Foto[]
  neu: number
  aktualisiert: number
  /** Neue Punkte, fuer die kein Raum zu finden war — sie stehen in der Liste, nicht im Plan. */
  ohneOrt: number
}

const punktAus = (k: XmlKnoten | undefined): Punkt3 | undefined => {
  const x = zahl(kindText(k, 'X'))
  const y = zahl(kindText(k, 'Y'))
  const z = zahl(kindText(k, 'Z'))
  return x !== undefined && y !== undefined && z !== undefined ? { x, y, z } : undefined
}

/** Breite und Hoehe aus dem Kopf eines PNG oder JPEG; ohne Bibliothek und ohne Canvas. */
export function bildMasse(b: Uint8Array): { breite: number; hoehe: number } | undefined {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
    return { breite: v.getUint32(16), hoehe: v.getUint32(20) }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return undefined
      const marker = b[i + 1]
      const laenge = (b[i + 2] << 8) | b[i + 3]
      // SOF0..SOF15 ohne DHT (C4), JPG (C8) und DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { hoehe: (b[i + 5] << 8) | b[i + 6], breite: (b[i + 7] << 8) | b[i + 8] }
      }
      i += 2 + laenge
    }
  }
  return undefined
}

const base64 = (b: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

/**
 * Raum und Stelle eines fremden Punkts aus seinem Viewpoint: zuerst die
 * Auswahl (ein IfcSpace, den es hier als Rahmen gibt), sonst der Blickstrahl
 * der Kamera bis auf den Boden einer Etage, wo er in einem IFC-Raum landet.
 */
function ortAusViewpoint(
  vp: XmlKnoten | undefined,
  locations: readonly LocationFrame[],
  floors: readonly Floor[],
  ids: { raumObjekte: ReadonlySet<string>; equipment: ReadonlySet<string> } = { raumObjekte: new Set(), equipment: new Set() },
): Notiz['zeigtAuf'] {
  if (!vp) return undefined
  // #1410: die eigene Id in der Auswahl (AuthoringToolId) zeigt auf Raumobjekt oder Geraet.
  const eigene = kinder(kind(kind(vp, 'Components'), 'Selection'), 'Component')
    .map((c) => kindText(c, 'AuthoringToolId'))
    .filter((g): g is string => !!g)
  const objekt = eigene.find((g) => ids.raumObjekte.has(g))
  const geraet = eigene.find((g) => ids.equipment.has(g))
  if (objekt || geraet) return { ...(objekt ? { raumObjektId: objekt } : {}), ...(geraet ? { equipmentId: geraet } : {}) }
  const guids = kinder(kind(kind(vp, 'Components'), 'Selection'), 'Component')
    .map((c) => attr(c, 'IfcGuid'))
    .filter((g): g is string => !!g)
  const kamera = kind(vp, 'PerspectiveCamera') ?? kind(vp, 'OrthogonalCamera')
  const auge = punktAus(kind(kamera, 'CameraViewPoint'))
  const blick = punktAus(kind(kamera, 'CameraDirection'))
  const ifcRaeume = locations.filter(
    (l): l is LocationFrame & { ifcBox: NonNullable<LocationFrame['ifcBox']> } => !!l.ifcBox && !l.steigschacht,
  )
  const drin = (l: (typeof ifcRaeume)[number], p: { x: number; y: number }) =>
    p.x >= l.ifcBox.minX && p.x <= l.ifcBox.maxX && p.y >= l.ifcBox.minY && p.y <= l.ifcBox.maxY

  // Wo der Blick auf den Boden eines Raums trifft — der naechste Treffer gilt.
  let treffer: { raum: (typeof ifcRaeume)[number]; p: Punkt3; t: number } | undefined
  if (auge && blick && blick.z < -1e-6) {
    for (const l of ifcRaeume) {
      const t = (boden(l, floors) - auge.z) / blick.z
      if (t <= 0) continue
      const p = { x: auge.x + blick.x * t, y: auge.y + blick.y * t, z: auge.z + blick.z * t }
      if (drin(l, p) && (!treffer || t < treffer.t)) treffer = { raum: l, p, t }
    }
  }

  const gewaehlt = guids.map((g) => locations.find((l) => l.ifcGuid === g)).find(Boolean)
  if (gewaehlt) {
    const p = treffer && treffer.raum.id === gewaehlt.id ? ausModell(treffer.p, treffer.raum) : undefined
    return { locationId: gewaehlt.id, ...(p ? { punkt: p } : {}) }
  }
  if (treffer) return { locationId: treffer.raum.id, punkt: ausModell(treffer.p, treffer.raum) }
  return undefined
}

/**
 * Ein `.bcf`/`.bcfzip`-Archiv lesen. Wirft `BcfLeseFehler`, wenn es kein
 * Zip ist oder kein einziges Topic enthaelt. BCF 2.1 wird mitgelesen: die
 * Topic-Felder sind dieselben, nur stehen Kommentare dort neben dem Topic.
 */
export function bcfImport(daten: Uint8Array, projekt: BcfProjekt): BcfImportErgebnis {
  let zip: Map<string, Uint8Array>
  try {
    zip = entpacke(daten)
  } catch {
    throw new BcfLeseFehler('zip')
  }
  const locations = projekt.locations ?? []
  const floors = projekt.floors ?? []
  const vorhanden = new Map((projekt.notizen ?? []).map((n) => [n.id, n]))
  const jetzt = new Date().toISOString()
  const notizen: Notiz[] = []
  const fotos: Foto[] = []
  let neu = 0
  let aktualisiert = 0
  let ohneOrt = 0

  for (const pfad of zip.keys()) {
    const m = /^([^/]+)\/markup\.bcf$/i.exec(pfad)
    if (!m) continue
    const ordner = m[1]
    let markup: XmlKnoten
    try {
      markup = kind(parseXml(alsText(zip.get(pfad)!)), 'Markup') ?? {}
    } catch {
      continue
    }
    const topic = kind(markup, 'Topic')
    const id = (attr(topic, 'Guid') ?? ordner).toLowerCase()
    if (!topic || !UUID.test(id)) continue

    const alt = vorhanden.get(id)
    const kommentarKnoten = [...kinder(kind(topic, 'Comments'), 'Comment'), ...kinder(markup, 'Comment')]
    const kommentare: NotizKommentar[] = kommentarKnoten.flatMap((k) => {
      const t = kindText(k, 'Comment')
      if (!t) return []
      return [{ id: (attr(k, 'Guid') ?? uuidv4()).toLowerCase(), am: zeitpunkt(kindText(k, 'Date'), jetzt), von: kindText(k, 'Author') ?? '', text: t }]
    })
    const typ = attr(topic, 'TopicType')
    const st = attr(topic, 'TopicStatus')
    // Nur ein Wortlaut, den die eigenen Felder nicht schon tragen, wird gemerkt.
    const eigenerTyp = !!typ && typ.toLowerCase() !== 'issue'
    const eigenerStatus = !!st && !/^(open|closed)$/i.test(st)
    const faellig = kindText(topic, 'DueDate')
    const faelligTag = faellig ? tagAus(faellig) : undefined

    const viewpoints = [...kinder(kind(topic, 'Viewpoints'), 'ViewPoint'), ...kinder(markup, 'Viewpoints')]
    const erster = viewpoints[0]
    const vpDatei = erster ? kindText(erster, 'Viewpoint') : undefined
    let vp: XmlKnoten | undefined
    if (vpDatei) {
      const b = datei(zip, `${ordner}/${vpDatei}`)
      try {
        vp = b ? kind(parseXml(alsText(b)), 'VisualizationInfo') : undefined
      } catch {
        vp = undefined
      }
    }
    const zeigtAuf = alt ? alt.zeigtAuf : ortAusViewpoint(vp, locations, floors, {
      raumObjekte: new Set((projekt.raumObjekte ?? []).map((o) => o.id)),
      equipment: new Set(projekt.equipment.map((e) => e.id)),
    })
    if (!alt && !zeigtAuf) ohneOrt++

    const titel = kindText(topic, 'Title')
    const beschreibung = text(kind(topic, 'Description'))
    const zustaendig = kindText(topic, 'AssignedTo')
    const von = kindText(topic, 'CreationAuthor')
    const geaendert = kindText(topic, 'ModifiedDate')
    notizen.push({
      id,
      angelegtAm: zeitpunkt(kindText(topic, 'CreationDate'), alt?.angelegtAm ?? jetzt),
      ...(titel ? { titel } : {}),
      ...(beschreibung ? { text: beschreibung } : {}),
      ...(st && ERLEDIGT.test(st) ? { status: 'erledigt' as const } : {}),
      ...(zustaendig ? { zustaendig } : {}),
      ...(faelligTag ? { faellig: faelligTag } : {}),
      ...(zeigtAuf ? { zeigtAuf } : {}),
      ...(von ? { von } : alt?.von ? { von: alt.von } : {}),
      ...(geaendert ? { geaendertAm: zeitpunkt(geaendert, jetzt) } : {}),
      ...(kommentare.length ? { kommentare } : {}),
      ...(eigenerTyp || eigenerStatus
        ? { bcf: { ...(eigenerTyp ? { typ } : {}), ...(eigenerStatus ? { status: st } : {}) } }
        : {}),
    })
    if (alt) aktualisiert++
    else neu++

    for (const v of viewpoints) {
      const name = kindText(v, 'Snapshot')
      const b = name ? datei(zip, `${ordner}/${name}`) : undefined
      const masse = b && bildMasse(b)
      if (!b || !masse) continue
      const mime = b[0] === 0x89 ? 'image/png' : 'image/jpeg'
      const dataUri = `data:${mime};base64,${base64(b)}`
      fotos.push({
        id: uuidv4(),
        dataUri,
        breite: masse.breite,
        hoehe: masse.hoehe,
        bytes: dataUri.length,
        zeigtAuf: { notizId: id },
        quelle: 'bcf',
        hinzugefuegtAm: jetzt,
      })
    }
  }
  if (notizen.length === 0) throw new BcfLeseFehler('leer')
  return { notizen, fotos, neu, aktualisiert, ohneOrt }
}
