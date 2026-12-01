import { beforeEach, describe, expect, it } from 'vitest'
import { leeresGebaeude, type Gebaeude } from '../../src/renderer/haus/modell'
import { mangelObjektName, notizAusMangel, offeneUebernahmen } from '../../src/renderer/haus/maengelNotizen'
import { useProjectStore } from '../../src/renderer/store/projectStore'

const haus = (): Gebaeude => ({
  ...leeresGebaeude('h', 'Haus'),
  raeume: [{ id: 'r1', name: 'Saal', hausbezeichner: 'EG.01' }],
  punkte: [
    {
      id: 'p1',
      bezeichnung: 'Bodentank 3',
      art: 'dose',
      raumId: 'r1',
      anschlussart: 'schuko',
      netzform: 'TN-S',
      absicherungA: 16,
      charakteristik: 'B',
      rcdTyp: 'A',
    },
  ],
  maengel: [
    { id: 'm1', hausObjektId: 'p1', befund: 'Deckel klemmt', gemeldetAm: '2026-11-02T10:00:00.000Z', gemeldetVon: 'LZ' },
    { id: 'm2', hausObjektId: 'weg', befund: 'ohne Objekt', gemeldetAm: '2026-11-03T10:00:00.000Z' },
  ],
})

describe('Maengel des Gebaeudes als Notizen', () => {
  beforeEach(() => {
    const s = useProjectStore.getState()
    for (const n of s.project.notizen ?? []) s.removeNotiz(n.id)
  })

  it('nennt das Objekt beim Namen und faellt auf die Id zurueck', () => {
    expect(mangelObjektName(haus(), 'p1')).toBe('Bodentank 3')
    expect(mangelObjektName(haus(), 'weg')).toBe('weg')
  })

  it('traegt Befund, Melder und Zeitpunkt unveraendert', () => {
    expect(notizAusMangel(haus(), haus().maengel[0]!)).toEqual({
      id: 'm1',
      titel: 'Bodentank 3',
      text: 'Deckel klemmt',
      status: 'offen',
      angelegtAm: '2026-11-02T10:00:00.000Z',
      von: 'LZ',
    })
  })

  it('zweimal uebernehmen ergibt keine zweite Notiz', () => {
    const g = haus()
    const { notizenUebernehmen } = useProjectStore.getState()
    notizenUebernehmen(g.maengel.map((m) => notizAusMangel(g, m)), [])
    expect(offeneUebernahmen(g, useProjectStore.getState().project.notizen ?? [])).toEqual([])
    notizenUebernehmen(g.maengel.map((m) => notizAusMangel(g, m)), [])
    expect(useProjectStore.getState().project.notizen).toHaveLength(2)
  })
})
