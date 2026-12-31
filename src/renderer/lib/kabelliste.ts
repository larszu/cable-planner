import { parseCsv } from './csvParse'
import { genderSymbol, portLabelPair } from './portLabel'
import type { Cable, CableType } from '../types/cable'
import type { EquipmentItem, Port } from '../types/equipment'

interface Zeile {
  fromDevice: string; fromPort: string; toDevice: string; toPort: string
  fromPortSub?: string; toPortSub?: string; fromGender?: string; toGender?: string
  type: string; length?: number
}
export type Entwurf = Pick<Cable, 'fromEquipmentId' | 'fromPortId' | 'toEquipmentId' | 'toPortId' | 'name' | 'color' | 'type' | 'length' | 'notes' | 'standard'>
const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ')
const key = (v: string[]) => JSON.stringify(v.map(norm))
const portText = (haupt: string, sub?: string, gender?: string) =>
  haupt + (sub ? ' (' + sub + ')' : '') + (gender ? ' ' + gender : '')
const pfad = (z: Zeile) => [z.fromDevice, portText(z.fromPort, z.fromPortSub, z.fromGender), z.toDevice, portText(z.toPort, z.toPortSub, z.toGender)]
const beschriftung = (p: string[]) => p[0] + ' / ' + p[1] + ' → ' + p[2] + ' / ' + p[3]

interface Vergleich {
  status: 'equal' | 'different' | 'add' | 'blocked' | 'onlyPlan'
  text: string
  entwurf?: Entwurf
}

export function kabelliste(text: string, plan: Zeile[], geraete: EquipmentItem[], kabel: Cable[]): Vergleich[] | undefined {
  const [kopf, ...daten] = parseCsv(text)
  if (!kopf || !daten.length || daten.length > 5000) return
  const spalten = [
    ['from device', 'von gerät', 'quelle', 'source device'], ['from port', 'von port', 'quellport', 'source port'],
    ['to device', 'nach gerät', 'ziel', 'target device'], ['to port', 'nach port', 'zielport', 'target port'],
    ['type', 'typ'], ['length (m)', 'länge (m)', 'length', 'länge'], ['cable name', 'kabelname'],
    ['colour', 'color', 'farbe'], ['notes', 'notizen'],
  ].map(aliase => kopf.findIndex(k => aliase.includes(norm(k))))
  if (spalten.slice(0, 4).includes(-1)) return

  const vorhanden = new Map<string, Zeile[]>()
  for (const z of plan) {
    const k = key(pfad(z))
    const liste = vorhanden.get(k) ?? []
    liste.push(z)
    vorhanden.set(k, liste)
  }
  const geraeteNamen = new Map<string, EquipmentItem[]>()
  for (const g of geraete) {
    const k = norm(g.name)
    const liste = geraeteNamen.get(k) ?? []
    liste.push(g)
    geraeteNamen.set(k, liste)
  }
  function finde(name: string, port: string, seite: 'inputs' | 'outputs') {
    const gs = geraeteNamen.get(norm(name))
    if (gs?.length !== 1 || !port) return
    const g = gs[0]
    const ps = g[seite].filter(p => {
      const { main, subline } = portLabelPair(p)
      return [p.name, main, portText(main, subline), portText(main, subline, genderSymbol(p.gender))].some(v => norm(v) === norm(port))
    })
    if (ps.length === 1) return { g, p: ps[0] }
  }
  const belegt = new Set(kabel.flatMap(c => [JSON.stringify([c.fromEquipmentId, c.fromPortId]), JSON.stringify([c.toEquipmentId, c.toPortId])]))
  const kanonisch = (p: Port) => {
    const { main, subline } = portLabelPair(p)
    return portText(main, subline, genderSymbol(p.gender))
  }
  const result: Vergleich[] = []
  for (const [i, row] of daten.entries()) {
    const [von, aus, nach, ein, typ, meter, name, farbe, notiz] = spalten.map(j => (row[j] ?? '').trim())
    const a = finde(von, aus, 'outputs')
    const b = finde(nach, ein, 'inputs')
    const felder = [von, aus, nach, ein]
    const label = (i + 2) + ' · ' + beschriftung(felder)
    const laenge = meter ? Number(meter.replace(',', '.')) : undefined
    const ungueltig = meter && (!/^\d+([.,]\d+)?$/.test(meter) || !Number.isFinite(laenge))
    const liste = vorhanden.get(key([von, a ? kanonisch(a.p) : aus, nach, b ? kanonisch(b.p) : ein]))
    const alt = liste?.shift()
    if (alt) {
      const diff = (typ && norm(alt.type) !== norm(typ)) || ungueltig || (meter && (alt.length ?? 0) !== laenge)
      const details = diff ? ' · ' + typ + ' ' + meter + ' m ↔ ' + alt.type + ' ' + (alt.length ?? 0) + ' m' : ''
      result.push({status: diff ? 'different' : 'equal', text: label + details})
      continue
    }
    const blockiert = () => result.push({status:'blocked', text:label})
    if (!a || !b || a.g === b.g || ungueltig || a.p.connectorType !== b.p.connectorType ||
      (a.p.standard && b.p.standard && a.p.standard !== b.p.standard)) {
      blockiert()
      continue
    }
    const ausId = JSON.stringify([a.g.id, a.p.id])
    const einId = JSON.stringify([b.g.id, b.p.id])
    const type: CableType = ['DIN', 'DisplayPort', 'USB'].includes(a.p.connectorType) ? 'Custom' : a.p.connectorType as CableType
    if (belegt.has(ausId) || belegt.has(einId) || (typ && norm(typ) !== norm(type))) {
      blockiert()
      continue
    }
    belegt.add(ausId)
    belegt.add(einId)
    result.push({ status:'add', text:label + ' · ' + type + (meter ? ' ' + meter + ' m' : ''), entwurf: {
      fromEquipmentId:a.g.id, fromPortId:a.p.id, toEquipmentId:b.g.id, toPortId:b.p.id,
      type, name:name || aus + ' → ' + ein, notes:notiz, length:laenge,
      standard:a.p.standard ?? b.p.standard, color:/^#[0-9a-f]{6}$/i.test(farbe) ? farbe : '#94a3b8',
    } })
  }
  for (const liste of vorhanden.values()) for (const z of liste) result.push({status:'onlyPlan', text:beschriftung(pfad(z))})
  return result
}
