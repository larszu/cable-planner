import { expect, it } from 'vitest'
import { kabelliste } from '../src/renderer/lib/kabelliste'
import { signalLegende } from '../src/renderer/lib/signalLegende'
import type { EquipmentItem } from '../src/renderer/types/equipment'
import type { Edge } from 'reactflow'

const header = 'Von Gerät;Von Port;Nach Gerät;Nach Port;Typ;Länge (m)\n'
const zeile = '"CAM; 1";Out;Mix;IN;BNC;3,5'
const port = {id:'p', connectorType:'BNC', standard:'SDI-3G'}
const geraete = [
  { id:'a', name:'CAM; 1', outputs:[{...port,name:'Out'}], inputs:[] },
  { id:'b', name:'Mix', inputs:[{...port,name:'IN'}], outputs:[] },
] as EquipmentItem[]
const plan = [{fromDevice:'CAM; 1', fromPort:'Out', toDevice:'Mix', toPort:'IN', type:'BNC', length:3.5}]

it('gleicht CSV mit Anführungszeichen und Dezimalkomma ab, markiert Differenzen', () => {
  expect(kabelliste(header + zeile,plan,geraete,[])?.[0].status).toBe('equal')
  expect(kabelliste(header + zeile + '1',plan,geraete,[])?.[0].status).toBe('different')
  expect(kabelliste(header + zeile.replace('Out','?'),plan,geraete,[])?.map(z=>z.status)).toEqual(['blocked','onlyPlan'])
  expect(kabelliste('type,notes\nX,Y',plan,geraete,[])).toBeUndefined()
})

it('erzeugt nur eindeutige Entwürfe mit freien und passenden Anschlüssen', () => {
  const treffer = kabelliste(header + zeile + '\n' + zeile,[],geraete,[])
  expect(treffer?.map(z=>z.status)).toEqual(['add','blocked'])
  expect(treffer?.[0].entwurf).toMatchObject({length:3.5,type:'BNC',fromEquipmentId:'a',toEquipmentId:'b',standard:'SDI-3G'})
  expect(kabelliste(header + zeile,[],[...geraete,geraete[0]],[])?.[0].status).toBe('blocked')
  expect(kabelliste(header + zeile.replace('BNC','HDMI'),[],geraete,[])?.[0].status).toBe('blocked')
})

it('fasst nur sichtbare Kanten mit gleichem Signal, gleicher Farbe und gleichem Muster zusammen', () => {
  const e = {data:{cable:{type:'BNC',standard:'SDI-3G'}},style:{stroke:'blue'}} as Edge
  const liste = signalLegende([e,e,{...e,hidden:true},{...e,style:{stroke:'red'}},{...e,style:{stroke:'blue',strokeDasharray:'6 4'}}])
  expect(liste).toHaveLength(3)
  expect(liste[0]).toMatchObject({label:'SDI-3G · BNC',farbe:'blue',zahl:2})
})
