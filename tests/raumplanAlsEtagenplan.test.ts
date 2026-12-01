// #1381 Nachzug — ein auf einen Rahmen abgelegter Plan laesst sich mit
// einem Klick zum Etagenplan machen; ein Undo nimmt genau das zurueck.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { grundrissVon } from '../src/renderer/lib/grundriss/etagenPlaene'
import { useProjectStore } from '../src/renderer/store/projectStore'
import { projectHistory } from '../src/renderer/store/projectHistory'
import { TOAST_DAUER_MS, useToast, zeigeToast } from '../src/renderer/lib/toast'
import type { Grundriss } from '../src/renderer/types/grundriss'

const plan = (src: string, x = 0, y = 0): Grundriss => ({
  src,
  naturalWidth: 1000,
  naturalHeight: 500,
  x,
  y,
  width: 1000,
  height: 500,
  deckkraft: 0.6,
})

let leer: ReturnType<typeof useProjectStore.getState>['project']

beforeEach(() => {
  leer ??= useProjectStore.getState().project
  useProjectStore.getState().loadProject(
    {
      ...leer,
      floors: [{ name: 'EG', elevationM: 0 }],
      locations: [{ id: 'r1', name: 'Regie', x: 200, y: 100, width: 400, height: 300, color: '#38bdf8', floor: 'EG' }],
    },
    undefined,
  )
  projectHistory.reset()
})

describe('raumplanAlsEtagenplan', () => {
  it('der Rahmen bekommt seinen alten Plan zurueck, die Etage den neuen — ein Undo-Schritt', () => {
    const st = () => useProjectStore.getState()
    st().setGrundriss(plan('alt', 200, 100), { rahmen: 'r1' })
    const vorher = st().project.rahmenGrundrisse?.r1
    const raum = () => st().project.locations!.find((l) => l.id === 'r1')!
    // Lage des alten Plans zum Rahmen (der Rahmen rastet beim Laden ein).
    const versatz = { x: grundrissVon(st().project, { rahmen: 'r1' })!.x - raum().x, y: grundrissVon(st().project, { rahmen: 'r1' })!.y - raum().y }
    // Der Abwurf ersetzt den Raumplan.
    st().setGrundriss(plan('neu', 250, 150), { rahmen: 'r1' })
    // Inzwischen wurde der Rahmen verschoben: der alte Plan zieht mit.
    st().updateLocation('r1', { x: 300 })
    projectHistory.reset()
    const nachAbwurf = st().project

    st().raumplanAlsEtagenplan('r1', vorher, 'EG', plan('neu', 0, 0))
    const zurueck = grundrissVon(st().project, { rahmen: 'r1' })!
    expect(zurueck.src).toBe('alt')
    expect({ x: zurueck.x - raum().x, y: zurueck.y - raum().y }).toEqual(versatz)
    expect(grundrissVon(st().project, 'EG')).toMatchObject({ src: 'neu', x: 0, y: 0 })

    projectHistory.undo()
    expect(st().project.rahmenGrundrisse).toEqual(nachAbwurf.rahmenGrundrisse)
    expect(st().project.etagenGrundrisse).toBeUndefined()
  })

  it('hatte der Rahmen vorher keinen Plan, hat er danach auch keinen', () => {
    const st = () => useProjectStore.getState()
    st().setGrundriss(plan('neu', 200, 100), { rahmen: 'r1' })
    st().raumplanAlsEtagenplan('r1', undefined, 'EG', plan('neu'))
    expect(st().project.rahmenGrundrisse).toBeUndefined()
    expect(grundrissVon(st().project, 'EG')?.src).toBe('neu')
  })
})

describe('zeigeToast', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    useToast.setState({ eintrag: null })
  })

  it('immer nur einer: ein neuer ersetzt den alten, und der alte schliesst den neuen nicht', () => {
    zeigeToast('eins')
    vi.advanceTimersByTime(TOAST_DAUER_MS - 1000)
    const zwei = zeigeToast('zwei', { label: 'Anders', onClick: () => {} })
    vi.advanceTimersByTime(2000)
    expect(useToast.getState().eintrag).toMatchObject({ id: zwei, text: 'zwei', aktion: { label: 'Anders' } })
    vi.advanceTimersByTime(TOAST_DAUER_MS)
    expect(useToast.getState().eintrag).toBeNull()
  })
})
