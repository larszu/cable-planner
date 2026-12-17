import { describe, expect, it } from 'vitest'
import { runDrawingChecks } from '../src/renderer/lib/drawingChecks'
import { haengepunktCsv } from '../src/renderer/lib/rigging'
import { useProjectStore } from '../src/renderer/store/projectStore'
import type { RaumObjekt } from '../src/renderer/types/raum'

const o = (id: string, typ: RaumObjekt['typ'], over: Partial<RaumObjekt> = {}): RaumObjekt => ({ id, typ, name: id, lage: { xM: 0, yM: 0, zM: 6 }, ...over })
const aufbau = (lastKg: number): RaumObjekt[] => [
  o('T', 'traverse', { laengeM: 8, profilId: 'H30V', gewicht: { kg: 50, herkunft: 'planned' } }),
  ...[0, 4, 8].map((s, i) => o(`Z${i}`, 'kettenzug', { traegerId: 'T', versatz: { entlangM: s }, kettenlaengeM: 3, wllKg: 500, gewicht: { kg: 20, herkunft: 'planned' } })),
  o('L', 'geraet', { traegerId: 'T', versatz: { entlangM: 4, gurt: 'unten' }, gewicht: { kg: lastKg, herkunft: 'planned' } }),
]
const hoistLast = (grenzen?: { gelbSchwelle?: number; dynamikfaktor?: number }) =>
  runDrawingChecks({ equipment: [], cables: [], raumObjekte: aufbau(400), riggingGrenzen: grenzen })
    .findings.filter((f) => f.schluessel === 'rigging.statics.hoistLoad').length

describe('Rigging-Grenzwerte je Projekt (#1407)', () => {
  it('Dynamikfaktor und Schwelle des Projekts wirken auf die Befunde', () => {
    expect(hoistLast()).toBeGreaterThan(0)
    expect(hoistLast({ gelbSchwelle: 0.99, dynamikfaktor: 1 })).toBeLessThan(hoistLast())
  })
  it('Setter speichert nur Abweichungen; leer loescht', () => {
    const s = useProjectStore.getState()
    s.setRiggingGrenzen({ gelbSchwelle: 0.7 })
    expect(useProjectStore.getState().project.riggingGrenzen).toEqual({ gelbSchwelle: 0.7 })
    s.setRiggingGrenzen({})
    expect(useProjectStore.getState().project.riggingGrenzen).toBeUndefined()
  })
  it('Haengepunkt-CSV hat Kopf und je Zug eine Zeile', () => {
    expect(haengepunktCsv(aufbau(100)).split('\n')).toHaveLength(4)
  })
})
