import { expect, it } from 'vitest'
import { geraetAusPlatte } from '../src/renderer/lib/geraetAusPlatte'
import type { EquipmentItem } from '../src/renderer/types/equipment'

const port = {id:'p', name:'BNC', type:'port', connectorType:'BNC' as const}
const geraet: EquipmentItem = {
  id:'g', name:'Vorlage', x:0, y:0, width:220, height:84, category:'Other', widthMm:450, heightMm:44,
  ipAddress:'192.0.2.1', serialNumber:'Beispiel',
  inputs:[port, {...port, id:'p2', panelPosX:0.3, panelPosY:0.75}],
  outputs:[{...port,id:'p3'}, {...port,id:'p4',name:'Out 2'}],
}

it('übernimmt gezeichnete Buchsen und bei einer Durchleitung ihre Rückseite mit eigenen IDs', () => {
  let n = 0
  const neu = geraetAusPlatte({...geraet,isPatchPanel:true}, 'P', () => String(++n))
  expect(neu?.inputs).toMatchObject([{id:'1', panelPosX:0.3, panelPosY:0.75}])
  expect(neu?.outputs).toMatchObject([{id:'2',name:'Out 2'}])
  expect(neu).not.toHaveProperty('ipAddress')
  expect(neu).not.toHaveProperty('serialNumber')
  expect(geraetAusPlatte(geraet,'G',()=> 'neu')?.outputs).toEqual([])
})

it('erzeugt kein Gerät aus einer leeren oder unbemaßten Platte', () => {
  expect(geraetAusPlatte({...geraet,inputs:[]}, 'G', ()=>'neu')).toBeUndefined()
  expect(geraetAusPlatte({...geraet,widthMm:undefined}, 'G', ()=>'neu')).toBeUndefined()
})
