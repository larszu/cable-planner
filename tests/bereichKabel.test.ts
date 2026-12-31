import { expect, it } from 'vitest'
import { bereichKabel } from '../src/renderer/lib/bereichKabel'
import { estimateAllCableLengths } from '../src/renderer/lib/cableLengthEstimate'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import type { Cable, Kabelweg } from '../src/renderer/types/cable'
import { verkabelungsBlaetter, verkabelungsPdf } from '../src/renderer/lib/verkabelungsblatt'

const a: EquipmentItem = {
  id:'a', name:'Kamera', category:'Video', x:0, y:0, width:100, height:100, inputs:[],
  outputs:[{id:'p', name:'SDI', type:'port', connectorType:'BNC'}],
}
const b: EquipmentItem = {...a, id:'b', name:'Regie', x:1000, inputs:a.outputs, outputs:[]}
const weg: Kabelweg = {id:'w', name:'Saal', punkte:[{x:500,y:0,hoeheM:3}], zuschlagProzent:10}
const rahmen = { id:'r', name:'Saal', color:'#123456', x:0, y:0, width:300, height:300,
  kabelVorgabe:{specId:'sdi-3g',kabelwegId:'w',reserveProzent:25} }
const c: Cable = {id:'k', type:'BNC',name:'PGM',fromEquipmentId:'a',fromPortId:'p',
  toEquipmentId:'b', toPortId:'p', color:'#123456', notes:'',reserveProzent:25}
const plan = {equipment:[a,b],cables:[c],locations:[rahmen], metadata:useProjectStore.getState().project.metadata}

it('nimmt nur den Bereich der Quelle und verweist nicht auf gelöschte Wege', () => {
  expect(bereichKabel(a,[rahmen],[weg])).toMatchObject({weg,specId:'sdi-3g',reserveProzent:25})
  expect(bereichKabel(b,[rahmen],[weg])).toBeUndefined()
  expect(bereichKabel(a,[rahmen])?.weg).toBeUndefined()
})

it('rechnet mit Bereichsreserve, einschließlich null, und priorisiert einen Wegzuschlag', () => {
  const scheme = {roundUp:false,metersPer100px:1,slackPercent:50}
  const rechne = (k: Cable) => estimateAllCableLengths([k],[a,b],scheme,{kabelwege:[weg],fuehrungM:()=>10})
  expect(rechne(c).updates.get('k')).toBe(12.5)
  expect(rechne({...c,reserveProzent:0}).updates.get('k')).toBe(10)
  expect(rechne({...c,kabelwegId:'w'}).updates.get('k')).toBe(11)
  expect(rechne({...c,reserveProzent:undefined}).updates.get('k')).toBe(15)
})

it('verknüpft die genauen Gegenblätter nach dem Seitenumbruch', () => {
  const {blaetter} = verkabelungsBlaetter({...plan,cables:Array.from({length:11},(_,i)=>({...c,id:String(i)}))})
  expect(blaetter.map(s=>s.zeilen.length)).toEqual([10,1,10,1])
  expect(blaetter.map(s=>s.zeilen[0].gegenblatt)).toEqual([3,4,1,2])
  expect(blaetter[0].punkt.ort).toBe('Saal')
  expect(verkabelungsBlaetter({...plan,equipment:[a]}).fehlt).toEqual([c])
})

it('schreibt in beide Richtungen interne PDF-Verweise', () => {
  const titel = {von:'Von',nach:'Nach',kabel:'Kabel',seite:'Seite',blatt:'Verkabelungsblatt'}
  const doc = verkabelungsPdf(plan,titel)!
  expect(doc.getNumberOfPages()).toBe(2)
  expect(doc.output().match(/\/Subtype\s*\/Link\b/g)).toHaveLength(2)
  expect(verkabelungsPdf({...plan,equipment:[b]},titel)).toBeUndefined()
})
