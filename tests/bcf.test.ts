// #1356 — Notizen als BCF 3.0: Export, Rueckweg, fremde Punkte.
import { describe, expect, it } from 'vitest'
import { strToU8, unzipSync, zipSync, strFromU8 } from 'fflate'
import { bcfExport, bcfImport, bildMasse, inModell, BcfLeseFehler, type BcfProjekt } from '../src/renderer/lib/bcf'
import { heileNotizen } from '../src/renderer/lib/notizen'
import type { LocationFrame } from '../src/renderer/types/location'
import type { Notiz } from '../src/renderer/types/notiz'

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'
const ID2 = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'

// Ein Raum aus dem IFC-Import: Rahmen 400 x 200 px auf dem Canvas, im Modell
// 10 m x 5 m mit georeferenzierten Koordinaten.
const saal: LocationFrame = {
  id: 'saal',
  name: 'Saal',
  x: 100,
  y: 100,
  width: 400,
  height: 200,
  color: '#38bdf8',
  floor: '01 OG',
  ifcGuid: '2O2Fr$t4X7Zf8NOew3FLOH',
  ifcBox: { minX: 1000, maxX: 1010, minY: 2000, maxY: 2005 },
}
const flur: LocationFrame = { id: 'flur', name: 'Flur', x: 600, y: 100, width: 100, height: 100, color: '#fff' }

const projekt = (notizen: Notiz[], extra: Partial<BcfProjekt> = {}): BcfProjekt => ({
  equipment: [{ id: 'e1', x: 640, y: 140, width: 20, height: 20 }],
  cables: [],
  locations: [saal, flur],
  floors: [{ name: '00 EG', elevationM: 0 }, { name: '01 OG', elevationM: 3.5 }],
  notizen,
  fotos: [],
  ...extra,
})

const dateien = (zip: Uint8Array) => {
  const z = unzipSync(zip)
  return Object.fromEntries(Object.entries(z).map(([k, v]) => [k, k.endsWith('.jpg') || k.endsWith('.png') ? v : strFromU8(v)]))
}

const zahlIn = (xml: string, aussen: string, achse: string) =>
  Number(new RegExp(`<${aussen}>.*?<${achse}>([^<]+)</${achse}>`).exec(xml)![1])

// 1 x 1 PNG, rot.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

describe('inModell', () => {
  it('rechnet eine Stelle im IFC-Raum relativ zu seinen Kanten — Norden ist oben', () => {
    const p = inModell({ x: 100, y: 100 }, saal, projekt([]).floors!, 1)
    expect(p).toEqual({ x: 1000, y: 2005, z: 3.5 + 1.2 })
    const q = inModell({ x: 500, y: 300 }, saal, projekt([]).floors!, 1)
    expect(q.x).toBeCloseTo(1010)
    expect(q.y).toBeCloseTo(2000)
  })

  it('ohne IFC-Raum: Massstab der Laengenschaetzung vom Ursprung, Y gespiegelt', () => {
    expect(inModell({ x: 200, y: 100 }, flur, [], 2)).toEqual({ x: 4, y: -2, z: 1.2 })
  })
})

describe('bcfExport', () => {
  const notiz: Notiz = {
    id: ID,
    titel: 'Bodentank fehlt',
    text: 'Unter Platz 3 ist kein Tank.',
    zustaendig: 'Elektro Meier',
    faellig: '2026-12-15',
    von: 'Lars',
    angelegtAm: '2026-12-01T09:00:00.000Z',
    zeigtAuf: { punkt: { x: 300, y: 200 } },
    kommentare: [{ id: ID2, am: '2026-12-01T10:00:00.000Z', von: 'Bauleitung', text: 'Klaeren' }],
  }

  it('schreibt Version, Erweiterungen und ein Topic mit allen Feldern', () => {
    const d = dateien(bcfExport(projekt([notiz], { fotos: [{ id: 'f', dataUri: `data:image/png;base64,${PNG}`, breite: 1, hoehe: 1, bytes: 10, zeigtAuf: { notizId: ID }, quelle: 'planer', hinzugefuegtAm: '' }] }), { metersPer100px: 1 }))
    expect(d['bcf.version']).toContain('<Version VersionId="3.0"/>')
    expect(d['extensions.xml']).toContain('<TopicStatus>Open</TopicStatus>')
    expect(d['extensions.xml']).toContain('<User>Elektro Meier</User>')
    const m = d[`${ID}/markup.bcf`] as string
    expect(m).toContain(`<Topic Guid="${ID}" TopicType="Issue" TopicStatus="Open">`)
    expect(m).toContain('<Title>Bodentank fehlt</Title>')
    expect(m).toContain('<DueDate>2026-12-15T12:00:00Z</DueDate>')
    expect(m).toContain('<AssignedTo>Elektro Meier</AssignedTo>')
    expect(m).toContain(`<Comment Guid="${ID2}">`)
    // Reihenfolge laut markup.xsd: Title vor CreationDate vor DueDate vor AssignedTo vor Description.
    const pos = ['<Title>', '<CreationDate>', '<DueDate>', '<AssignedTo>', '<Description>', '<Comments>', '<Viewpoints>'].map((t) => m.indexOf(t))
    expect(pos).toEqual([...pos].sort((a, b) => a - b))
    expect(m).toContain('<Snapshot>snapshot.png</Snapshot>')
    expect(d[`${ID}/snapshot.png`]).toBeInstanceOf(Uint8Array)
  })

  it('Viewpoint: Raum ausgewaehlt, Kamera zielt auf die Stelle im Modell', () => {
    const d = dateien(bcfExport(projekt([notiz]), { metersPer100px: 1 }))
    const v = d[`${ID}/viewpoint.bcfv`] as string
    expect(v).toContain('<Component IfcGuid="2O2Fr$t4X7Zf8NOew3FLOH"/>')
    const auge = { x: zahlIn(v, 'CameraViewPoint', 'X'), y: zahlIn(v, 'CameraViewPoint', 'Y'), z: zahlIn(v, 'CameraViewPoint', 'Z') }
    const blick = { x: zahlIn(v, 'CameraDirection', 'X'), y: zahlIn(v, 'CameraDirection', 'Y'), z: zahlIn(v, 'CameraDirection', 'Z') }
    const oben = { x: zahlIn(v, 'CameraUpVector', 'X'), y: zahlIn(v, 'CameraUpVector', 'Y'), z: zahlIn(v, 'CameraUpVector', 'Z') }
    // Der Strahl trifft die Zielhoehe in der Raummitte (300/200 px = 1005/2002.5 m).
    const t = (4.7 - auge.z) / blick.z
    expect(auge.x + blick.x * t).toBeCloseTo(1005, 3)
    expect(auge.y + blick.y * t).toBeCloseTo(2002.5, 3)
    expect(blick.x * oben.x + blick.y * oben.y + blick.z * oben.z).toBeCloseTo(0, 6)
    expect(oben.z).toBeGreaterThan(0)
  })

  it('Notiz ohne Ort: Topic ohne Viewpoint statt einer Kamera ins Leere', () => {
    const d = dateien(bcfExport(projekt([{ id: ID, angelegtAm: '2026-12-01T09:00:00Z' }]), { metersPer100px: 1 }))
    expect(d[`${ID}/viewpoint.bcfv`]).toBeUndefined()
    expect(d[`${ID}/markup.bcf`]).not.toContain('<Viewpoints>')
    // Title ist Pflicht in BCF — auch eine Stecknadel ohne Titel bekommt einen.
    expect(d[`${ID}/markup.bcf`]).toContain('<Title>Note</Title>')
  })

  it('Sonderzeichen werden maskiert', () => {
    const d = dateien(bcfExport(projekt([{ id: ID, angelegtAm: '', titel: 'A < B & "C"' }]), { metersPer100px: 1 }))
    expect(d[`${ID}/markup.bcf`]).toContain('<Title>A &lt; B &amp; &quot;C&quot;</Title>')
  })
})

describe('bcfImport', () => {
  it('Rueckweg: derselbe Punkt bleibt derselbe, Ort bleibt hiesig, Status und Kommentare kommen an', () => {
    const notiz: Notiz = { id: ID, titel: 'Dose fehlt', angelegtAm: '2026-12-01T09:00:00.000Z', zeigtAuf: { equipmentId: 'e1' } }
    const zip = unzipSync(bcfExport(projekt([notiz]), { metersPer100px: 1 }))
    // Die Gegenseite (BIMcollab) setzt „Resolved" und kommentiert.
    const m = strFromU8(zip[`${ID}/markup.bcf`])
      .replace('TopicStatus="Open"', 'TopicStatus="Resolved"')
      .replace('<Viewpoints>', '<Comments><Comment Guid="11111111-2222-4333-8444-555555555555"><Date>2026-12-02T08:00:00Z</Date><Author>bau@example.org</Author><Comment>Erledigt</Comment></Comment></Comments><Viewpoints>')
    zip[`${ID}/markup.bcf`] = strToU8(m)
    const e = bcfImport(zipSync(zip), projekt([notiz]))
    expect(e.neu).toBe(0)
    expect(e.aktualisiert).toBe(1)
    const n = e.notizen[0]
    expect(n.id).toBe(ID)
    expect(n.status).toBe('erledigt')
    expect(n.bcf).toEqual({ status: 'Resolved' })
    expect(n.zeigtAuf).toEqual({ equipmentId: 'e1' })
    expect(n.kommentare?.map((k) => k.text)).toEqual(['Erledigt'])
    // Und zurueck: der Wortlaut der Gegenseite bleibt.
    const wieder = dateien(bcfExport(projekt([n]), { metersPer100px: 1 }))
    expect(wieder[`${ID}/markup.bcf`]).toContain('TopicStatus="Resolved"')
  })

  it('fremder Punkt: Raum ueber die Auswahl, Stelle ueber den Blickstrahl, Schnappschuss wird Foto', () => {
    const markup = `<?xml version="1.0" encoding="UTF-8"?><Markup><Topic Guid="${ID2.toUpperCase()}" TopicType="Clash" TopicStatus="Active">
      <Title>Kabeltrasse kollidiert</Title><CreationDate>2026-11-30T10:00:00+01:00</CreationDate><CreationAuthor>arch@example.org</CreationAuthor>
      <DueDate>2026-12-20T12:00:00Z</DueDate><AssignedTo>AV</AssignedTo><Description>Trasse
und Lueftung</Description>
      <Viewpoints><ViewPoint Guid="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"><Viewpoint>v1.bcfv</Viewpoint><Snapshot>s.png</Snapshot></ViewPoint></Viewpoints></Topic></Markup>`
    // Kamera 10 m ueber dem Punkt (1002.5 / 2004) im 1. OG, Blick senkrecht nach unten.
    const vp = `<?xml version="1.0"?><VisualizationInfo Guid="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"><Components><Selection><Component IfcGuid="2O2Fr$t4X7Zf8NOew3FLOH"/></Selection></Components>
      <PerspectiveCamera><CameraViewPoint><X>1002.5</X><Y>2004</Y><Z>13.5</Z></CameraViewPoint><CameraDirection><X>0</X><Y>0</Y><Z>-1</Z></CameraDirection>
      <CameraUpVector><X>0</X><Y>1</Y><Z>0</Z></CameraUpVector><FieldOfView>60</FieldOfView><AspectRatio>1.5</AspectRatio></PerspectiveCamera></VisualizationInfo>`
    const png = Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))
    const zip = zipSync({
      'bcf.version': strToU8('<Version VersionId="3.0"/>'),
      [`${ID2}/markup.bcf`]: strToU8(markup),
      [`${ID2}/v1.bcfv`]: strToU8(vp),
      [`${ID2}/s.png`]: png,
    })
    const e = bcfImport(zip, projekt([]))
    expect(e.neu).toBe(1)
    const n = e.notizen[0]
    expect(n.id).toBe(ID2)
    expect(n.titel).toBe('Kabeltrasse kollidiert')
    expect(n.text).toBe('Trasse\nund Lueftung')
    expect(n.status).toBeUndefined()
    expect(n.bcf).toEqual({ typ: 'Clash', status: 'Active' })
    expect(n.faellig).toBe('2026-12-20')
    expect(n.zustaendig).toBe('AV')
    expect(n.zeigtAuf).toEqual({ locationId: 'saal', punkt: { x: 200, y: 140 } })
    expect(e.fotos).toHaveLength(1)
    expect(e.fotos[0]).toMatchObject({ breite: 1, hoehe: 1, quelle: 'bcf', zeigtAuf: { notizId: ID2 } })
  })

  it('kein Zip, kein Topic: lesbarer Fehler statt leerer Uebernahme', () => {
    expect(() => bcfImport(strToU8('nix'), projekt([]))).toThrow(BcfLeseFehler)
    expect(() => bcfImport(zipSync({ 'bcf.version': strToU8('<Version VersionId="3.0"/>') }), projekt([]))).toThrow(BcfLeseFehler)
  })
})

describe('bildMasse', () => {
  it('liest PNG und JPEG aus dem Kopf', () => {
    expect(bildMasse(Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0)))).toEqual({ breite: 1, hoehe: 1 })
    // Minimaler JPEG-Kopf: SOI, APP0 (Laenge 4), SOF0 mit 480 x 640.
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x01, 0xe0, 0x02, 0x80, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(bildMasse(jpg)).toEqual({ breite: 640, hoehe: 480 })
  })
})

describe('heileNotizen', () => {
  it('ohne UUID faellt sie, Grossbuchstaben werden klein, Doppel fallen, Unsinn wird leer', () => {
    const h = heileNotizen([
      { id: 'kaputt', angelegtAm: 'x' },
      { id: ID.toUpperCase(), angelegtAm: 'x', status: 'vielleicht', faellig: 'morgen', zeigtAuf: { punkt: { x: NaN, y: 1 } } },
      { id: ID, angelegtAm: 'y' },
    ])
    expect(h).toEqual([{ id: ID, angelegtAm: 'x' }])
  })
})

describe('Mangel an Raumobjekt oder Geraet (#1410)', () => {
  const objekte = [{ id: 'tr', typ: 'traverse' as const, name: 'Traverse 1', lage: { xM: 2, yM: 3, zM: 6 } }]
  const notiz: Notiz = { id: ID, titel: 'Traverse verbogen', angelegtAm: '2026-12-01T10:00:00Z', zeigtAuf: { raumObjektId: 'tr', equipmentId: 'e1' } }

  it('Export: Viewpoint zielt auf die Lage des Objekts, Auswahl traegt die eigene Id', () => {
    const f = dateien(bcfExport(projekt([notiz], { raumObjekte: objekte }), { metersPer100px: 1 }))
    const vp = f[`${ID}/viewpoint.bcfv`]!
    expect(vp).toContain('<AuthoringToolId>tr</AuthoringToolId>')
    expect(vp).toContain('<AuthoringToolId>e1</AuthoringToolId>')
    expect(f[`${ID}/markup.bcf`]).toContain('viewpoint.bcfv')
  })
  it('ohne Raumobjekt in der Liste: kein erfundener Viewpoint', () => {
    const f = dateien(bcfExport(projekt([{ ...notiz, zeigtAuf: { raumObjektId: 'tr' } }]), { metersPer100px: 1 }))
    expect(f[`${ID}/viewpoint.bcfv`]).toBeUndefined()
  })
  it('Rueckweg in ein Projekt ohne die Notiz: Ziel kommt ueber die eigene Id zurueck', () => {
    const daten = bcfExport(projekt([notiz], { raumObjekte: objekte }), { metersPer100px: 1 })
    const e = bcfImport(daten, projekt([], { raumObjekte: objekte }))
    expect(e.notizen[0]!.zeigtAuf).toEqual({ raumObjektId: 'tr', equipmentId: 'e1' })
  })
})
