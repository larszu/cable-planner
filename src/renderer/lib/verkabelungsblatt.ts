import { jsPDF } from 'jspdf'
import type { CablePlannerProject } from '../types/project'
import type { Cable } from '../types/cable'
import type { EquipmentItem } from '../types/equipment'
import { portLabelPair } from './portLabel'
import { standortText } from './equipmentLocation'
import { sanitizeForPdf } from './sanitizeForPdf'
import { markFreePdf } from './freePdfWatermark'

type Plan = Pick<CablePlannerProject, 'metadata' | 'equipment' | 'cables' | 'locations'>
interface Ende {
  geraet: EquipmentItem
  port: string
  ort: string
}
interface Lauf {
  kabel: Cable
  von: Ende
  nach: Ende
  ausgehend: boolean
  gegenblatt?: number
}
interface Blatt { punkt: Ende; zeilen: Lauf[] }

function ende(geraet: EquipmentItem, id: string, plan: Plan): Ende {
  const p = [...geraet.inputs, ...geraet.outputs].find(port => port.id === id)
  const label = p ? portLabelPair(p) : { main: id, subline: undefined }
  return {
    geraet,
    ort: standortText(geraet, plan.locations ?? []),
    port: label.subline ? label.main + ' (' + label.subline + ')' : label.main,
  }
}

/** Erst umbrechen, dann das Blatt des konkreten Gegenanschlusses verlinken.
 * So trifft auch Kabel 11 am großen Verteiler seine Fortsetzungsseite. */
export function verkabelungsBlaetter(plan: Plan) {
  const geraete = new Map(plan.equipment.map(e => [e.id, e]))
  const gruppen = new Map<string, Lauf[]>()
  const paare: [Lauf, Lauf][] = []
  const fehlt: Cable[] = []
  for (const kabel of plan.cables) {
    const a = geraete.get(kabel.fromEquipmentId)
    const b = geraete.get(kabel.toEquipmentId)
    if (!a || !b) {
      fehlt.push(kabel)
      continue
    }
    const von = ende(a, kabel.fromPortId, plan)
    const nach = ende(b, kabel.toPortId, plan)
    const hin = { kabel, von, nach, ausgehend: true }
    const rueck = { kabel, von, nach, ausgehend: false }
    paare.push([hin, rueck])
    for (const [id, lauf] of [[a.id, hin], [b.id, rueck]] as const) {
      const liste = gruppen.get(id) ?? []
      liste.push(lauf)
      gruppen.set(id, liste)
    }
  }
  const blaetter: Blatt[] = []
  const seite = new Map<Lauf, number>()
  for (const liste of gruppen.values()) {
    for (let i = 0; i < liste.length; i += 10) {
      const zeilen = liste.slice(i, i + 10)
      const erster = zeilen[0]
      blaetter.push({ punkt: erster.ausgehend ? erster.von : erster.nach, zeilen })
      for (const z of zeilen) seite.set(z, blaetter.length)
    }
  }
  for (const [a, b] of paare) {
    a.gegenblatt = seite.get(b)
    b.gegenblatt = seite.get(a)
  }
  return { blaetter, fehlt }
}

export function verkabelungsPdf(plan: Plan, titel: { von: string; nach: string; kabel: string; seite: string; blatt: string }) {
  const { blaetter, fehlt } = verkabelungsBlaetter(plan)
  if (fehlt.length || !blaetter.length) return undefined
  const doc = new jsPDF({orientation:'landscape', unit:'mm', format:'a4'})
  const schrift = (wert: string, x: number, y: number, breite: number, groesse = 10, fett = false) => {
    doc.setFont('helvetica', fett ? 'bold' : 'normal').setFontSize(groesse)
    const text = sanitizeForPdf(wert).replace(/\s+/g,' ')
    const w = doc.getTextWidth(text)
    if (w <= breite) return doc.text(text, x, y)
    // Volle Beschriftung über der Zeile als PDF-Anmerkung zugänglich lassen.
    const zeilen = doc.splitTextToSize(text, breite) as string[]
    doc.text(zeilen[0] + '...', x, y)
    doc.createAnnotation({ type:'text', title:titel.blatt, contents:text, bounds:{ x:x+breite+1, y:y-3, w:3, h:3 }, open:false })
  }
  for (const [i, blatt] of blaetter.entries()) {
    if (i) doc.addPage()
    doc.setTextColor('#425165')
    schrift(plan.metadata.name, 14, 14, 176, 10)
    schrift(titel.blatt + '   ' + (i + 1) + ' / ' + blaetter.length, 200, 14, 80, 10, true)
    doc.setTextColor('#14253D')
    schrift(blatt.punkt.geraet.name, 14, 26, 155, 20, true)
    schrift(blatt.punkt.ort, 182, 26, 97, 12)
    doc.setFillColor('#14253D').rect(12, 32, 273, 10, 'F').setTextColor('#ffffff')
    for (const [x, text] of [[16,titel.von],[106,titel.kabel],[176,titel.nach],[254,titel.seite]] as const) {
      schrift(text, x, 38.5, 28, 9, true)
    }
    blatt.zeilen.forEach((z, j) => {
      const y = 42 + j * 15
      if (j % 2 === 0) doc.setFillColor('#EEF3F8').rect(12, y, 273, 15, 'F')
      const c = z.kabel
      doc.setTextColor('#14253D')
      schrift(z.von.geraet.name, 16, y + 6, 74, 10, z.ausgehend)
      schrift(z.nach.geraet.name, 176, y + 6, 68, 10, !z.ausgehend)
      schrift([c.cableNumber,c.name].filter(Boolean).join(' · ') || c.type, 106, y + 6, 58, 10, true)
      doc.setTextColor('#425165')
      schrift(z.von.port, 16, y + 11, 74, 9)
      schrift(z.nach.port, 176, y + 11, 68, 9)
      schrift([c.type,c.standard,c.length ? c.length + ' m' : ''].filter(Boolean).join(' · '), 106, y + 11, 58, 9)
      doc.setDrawColor('#135C9B').setLineWidth(0.55).setTextColor('#135C9B')
      const x = z.ausgehend ? 267 : 264
      const d = z.ausgehend ? 1 : -1
      doc.line(x, y + 7.5, x + d * 9, y + 7.5)
      doc.line(x + d * 6, y + 5, x + d * 9, y + 7.5)
      doc.line(x + d * 6, y + 10, x + d * 9, y + 7.5)
      schrift(String(z.gegenblatt), z.ausgehend ? 253 : 270, y + 9, 10, 11, true)
      doc.link(248, y, 37, 15, {pageNumber:z.gegenblatt!})
    })
  }
  return markFreePdf(doc)
}
