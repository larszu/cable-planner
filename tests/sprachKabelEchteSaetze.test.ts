import { describe, expect, it } from 'vitest'
import { brauchtWandler, fuehreSprachAuftraegeAus, versteheSprache, type SprachKabel } from '../src/renderer/lib/sprachKabel'
import { useProjectStore } from '../src/renderer/store/projectStore'
import { EINGEBAUTER_KATALOG } from '../src/renderer/lib/eingebauterKatalog'
import { PROJECTOR_CATALOG } from '../src/renderer/lib/projectorCatalog'
import type { CablePlannerProject } from '../src/renderer/types/project'
import type { EquipmentItem, EquipmentTemplate } from '../src/renderer/types/equipment'
import daten from './fixtures/sprachKabel/echteSaetze.json'

// #1056 — Spracheingabe mit echten Saetzen. Die Saetze sind so formuliert, wie
// sie am Pult fallen (Versprecher, „auf'n", „raus", Ortsangaben); daneben
// stehen, was Whisper lokal aus der gesprochenen Fassung gemacht hat
// (scripts/sprache/transkribieren.mjs). Der Plan nimmt die ECHTEN
// Katalogvorlagen mit ihren Portnamen („Multiview Out 1 (3G-SDI)",
// „12G-SDI In (Return)") und Kameras, die nur im Untertitel „Kamera 2" heissen
// — so, wie ein Plan aussieht, nicht so, wie ein Parser ihn gern haette.

const vorlage = (name: string): EquipmentTemplate => {
  const t = EINGEBAUTER_KATALOG.find((x) => x.name === name) ?? PROJECTOR_CATALOG.find((x) => x.template.name === name)?.template
  if (!t) throw new Error(`Vorlage fehlt im Katalog: ${name}`)
  return t
}

const stelle = (id: string, name: string, x: number, y: number, subtitle?: string): EquipmentItem => {
  const t = vorlage(name)
  const mitId = (ps: EquipmentTemplate['inputs'], seite: string) => ps.map((p, i) => ({ ...p, id: `${id}:${seite}${i}` }))
  return { ...t, id, x, y, width: 200, height: 200, ...(subtitle ? { subtitle } : {}), inputs: mitId(t.inputs, 'i'), outputs: mitId(t.outputs, 'o') } as EquipmentItem
}

const plan = (): CablePlannerProject => {
  const equipment = [
    stelle('atem', 'Blackmagic ATEM 1 M/E Constellation HD', 100, 100),
    stelle('hyperdeck', 'Blackmagic Hyperdeck Studio HD Plus', 500, 100),
    stelle('videohub', 'Blackmagic Smart Videohub 20x20', 900, 100),
    stelle('va', 'Blackmagic Video Assist 7" 12G HDR', 500, 600),
    stelle('switch', 'NETGEAR M4250-9G1F-PoE+ (GSM4210PD)', 900, 600),
    stelle('cam1', 'Sony PXW-FX9', 2100, 100, 'Kamera 1'),
    stelle('cam2', 'Sony PXW-Z280', 2500, 100, 'Kamera 2'),
    stelle('cam3', 'Blackmagic URSA Broadcast G2', 2900, 100, 'Kamera 3'),
    stelle('beamer', 'Panasonic PT-REQ12', 2500, 600),
    stelle('necBuehne', 'NEC MultiSync P461', 2500, 1400),
    stelle('necFoyer', 'NEC MultiSync P402', 4300, 300),
  ]
  const port = (g: string, name: string) => {
    const e = equipment.find((x) => x.id === g) as EquipmentItem
    return [...e.outputs, ...e.inputs].find((p) => p.name === name)?.id as string
  }
  return {
    metadata: { name: 'Gemeindehaus' },
    equipment,
    cables: [{ id: 'k1', fromEquipmentId: 'cam1', fromPortId: port('cam1', 'SDI Out'), toEquipmentId: 'atem', toPortId: port('atem', 'SDI In 1') }],
    locations: [
      { id: 'regie', name: 'Regie', x: 0, y: 0, width: 1500, height: 1000, color: '#000' },
      { id: 'saal', name: 'Saal', x: 2000, y: 0, width: 1500, height: 1000, color: '#000' },
      { id: 'buehne', name: 'Bühne', x: 2000, y: 1200, width: 1500, height: 800, color: '#000' },
      { id: 'foyer', name: 'Foyer', x: 4000, y: 0, width: 1000, height: 1000, color: '#000' },
    ],
  } as unknown as CablePlannerProject
}

interface Satz {
  id: string
  gesprochen: string
  erwartet: { von: [string, string]; nach: [string, string]; wandler?: boolean }
  transkripte?: Record<string, string>
}

const portName = (p: CablePlannerProject, g?: string, id?: string) => {
  const e = p.equipment.find((x) => x.id === g)
  return [...(e?.outputs ?? []), ...(e?.inputs ?? [])].find((x) => x.id === id)
}

/** Was am Kabel falsch ist, oder null. */
const abweichung = (p: CablePlannerProject, text: string, soll: Satz['erwartet']): string | null => {
  const r = versteheSprache(p, text)
  if (r.kabel.length !== 1) return `${r.kabel.length} Kabel, unverstanden: ${JSON.stringify(r.unverstanden)}`
  const k: SprachKabel = r.kabel[0]
  const q = portName(p, k.von.geraetId, k.von.portId)
  const z = portName(p, k.nach.geraetId, k.nach.portId)
  const ist = `${k.von.geraetId ?? `?[${k.von.kandidaten.map((x) => x.id)}]`}·${q?.name ?? '?'} -> ${k.nach.geraetId ?? `?[${k.nach.kandidaten.map((x) => x.id)}]`}·${z?.name ?? '?'}`
  const erwartet = `${soll.von[0]}·${soll.von[1]} -> ${soll.nach[0]}·${soll.nach[1]}`
  if (ist !== erwartet) return `${ist} statt ${erwartet}`
  const wandler = !!q && !!z && brauchtWandler(q.connectorType, z.connectorType)
  if (wandler !== !!soll.wandler) return `Wandler ${wandler} statt ${!!soll.wandler}`
  return null
}

const saetze = (daten as { saetze: Satz[] }).saetze
const faelle = saetze.flatMap((s) => [
  { s, quelle: 'getippt', text: s.gesprochen },
  ...Object.entries(s.transkripte ?? {}).map(([quelle, text]) => ({ s, quelle, text })),
])

/**
 * Der letzte Schritt wie im Dialog („N Kabel verbinden"): Auftrag mit
 * vorbelegtem Wandler, ausgefuehrt ueber den echten Store (`mcpSchreiben`,
 * also `connect_many`/`add_device`). Gibt zurueck, was im Plan fehlt.
 */
const verkabelt = (text: string, soll: Satz['erwartet']): string | null => {
  const st = useProjectStore.getState()
  st.loadProject(plan())
  const k = versteheSprache(useProjectStore.getState().project, text).kabel[0]
  const p = () => useProjectStore.getState().project
  const q = portName(p(), k.von.geraetId, k.von.portId)
  const z = portName(p(), k.nach.geraetId, k.nach.portId)
  const r = fuehreSprachAuftraegeAus(
    [{ von: { ...k.von }, nach: { ...k.nach }, wandler: !!q && !!z && brauchtWandler(q.connectorType, z.connectorType), ersetzen: false }],
    (w, a) => useProjectStore.getState().mcpSchreiben(w, a),
    p,
    useProjectStore.getState().customLibrary,
  )
  if (!r.ok) return r.texte.join(' ')
  const kabel = p().cables.filter((c) => c.id !== 'k1')
  const portId = (g: string, name: string) => {
    const e = p().equipment.find((x) => x.id === g)
    return [...(e?.outputs ?? []), ...(e?.inputs ?? [])].find((x) => x.name === name)?.id
  }
  const vonId = portId(soll.von[0], soll.von[1])
  const nachId = portId(soll.nach[0], soll.nach[1])
  const ab = kabel.find((c) => c.fromEquipmentId === soll.von[0] && c.fromPortId === vonId)
  const hin = kabel.find((c) => c.toEquipmentId === soll.nach[0] && c.toPortId === nachId)
  if (!ab || !hin) return `kein Kabel ${ab ? '' : 'ab Quelle '}${hin ? '' : 'am Ziel'}: ${r.texte.join(' ')}`
  if (!!soll.wandler !== (ab !== hin)) return `Wandler erwartet ${!!soll.wandler}`
  if (soll.wandler && ab.toEquipmentId !== hin.fromEquipmentId) return 'Wandler nicht zwischen den Enden'
  return null
}

describe('#1056 — echte Saetze durch Whisper und Parser', () => {
  it('genug Saetze und jede Stimme transkribiert', () => {
    expect(saetze.length).toBeGreaterThanOrEqual(15)
    for (const s of saetze) expect(Object.keys(s.transkripte ?? {}).sort()).toEqual(['anna', 'lars'])
  })

  it.each(faelle.map((f) => [`${f.s.id} ${f.quelle}: ${f.text}`, f] as const))('%s', (_, f) => {
    expect(abweichung(plan(), f.text, f.s.erwartet)).toBeNull()
    expect(verkabelt(f.text, f.s.erwartet)).toBeNull()
  })
})
