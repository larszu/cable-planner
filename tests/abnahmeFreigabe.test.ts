import { describe, expect, it } from 'vitest'
import {
  abnahmeAusRevision,
  abnahmeHinweis,
  abnahmePdf,
  crewBestaetigt,
  kundeGibtFrei,
  mitOffenenPunkten,
  sauberesBild,
} from '../src/renderer/lib/abnahmeFreigabe'
import type { CablePlannerProject, ProjectRevision } from '../src/renderer/types/project'

const proj = (names: string[]): CablePlannerProject =>
  ({
    metadata: { name: 'Demo' },
    equipment: names.map((n, i) => ({ id: `e${i}`, name: n, x: i * 10, y: 0, width: 5, height: 5 })),
    cables: [],
    locations: [],
  }) as unknown as CablePlannerProject

const mitRev = (p: CablePlannerProject): { p: CablePlannerProject; rev: ProjectRevision } => {
  const rev = {
    id: 'r1',
    label: 'A',
    note: '',
    createdAt: '2026-01-01T00:00:00Z',
    asBuilt: false,
    snapshot: p,
  } as unknown as ProjectRevision
  return { p: { ...p, revisions: [rev] }, rev }
}

const now = new Date('2026-02-03T10:00:00Z')

describe('Abnahme #1464', () => {
  it('Crew und Kunde getrennt mit Datum; Kunde ist endgültig', () => {
    const { rev } = mitRev(proj(['Kamera']))
    let a = abnahmeAusRevision(rev, 'a1', now, [{ punkt: 'Kabel kürzen', zustaendig: 'Max' }])
    a = crewBestaetigt(a, ' Anna ', now)
    expect(a.crew).toEqual({ name: 'Anna', datum: now.toISOString() })
    expect(a.kunde).toBeUndefined()
    a = kundeGibtFrei(a, 'Kunde K', now)
    const eingefroren = a
    expect(mitOffenenPunkten(a, [])).toBe(eingefroren)
    expect(crewBestaetigt(a, 'Andere', now)).toBe(eingefroren)
    expect(kundeGibtFrei(a, 'Andere', now)).toBe(eingefroren)
  })

  it('Planänderung ist nur ein Hinweis, das Dokument bleibt gleich', () => {
    const { p, rev } = mitRev(proj(['Kamera']))
    const a = abnahmeAusRevision(rev, 'a1', now)
    expect(abnahmeHinweis(a, p)).toBeUndefined()
    const spaeter = { ...p, equipment: [...p.equipment, ...proj(['x', 'Mixer']).equipment.slice(1)] }
    expect(abnahmeHinweis(a, spaeter)).toBe('plan-geaendert')
    expect(abnahmeHinweis(a, { ...p, revisions: [] })).toBe('revision-fehlt')
    expect(a.anzahlGeraete).toBe(1)
  })

  it('PDF entsteht aus dem Datensatz', async () => {
    const { rev } = mitRev(proj(['Kamera']))
    const blob = abnahmePdf(abnahmeAusRevision(rev, 'a1', now))
    expect(blob.size).toBeGreaterThan(500)
  })
})

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

describe('gezeichnete Unterschrift (#1464)', () => {
  it('behaelt ein PNG, verwirft alles andere; Name und Datum gelten auch ohne', () => {
    const { rev } = mitRev(proj(['Kamera']))
    const a0 = abnahmeAusRevision(rev, 'a1', now, [])
    const a = crewBestaetigt(a0, 'Anna', now, PNG)
    expect(a.crew?.bild).toBe(PNG)
    expect(crewBestaetigt(a0, 'Anna', now, 'javascript:alert(1)').crew).toEqual({ name: 'Anna', datum: now.toISOString() })
    expect(sauberesBild('data:image/png;base64,' + 'A'.repeat(90_000))).toBeUndefined()
    expect(kundeGibtFrei(a0, 'Kunde', now).kunde?.bild).toBeUndefined()
  })

  it('PDF traegt das Bild und bleibt ein PDF', async () => {
    const { rev } = mitRev(proj(['Kamera']))
    const ohne = kundeGibtFrei(abnahmeAusRevision(rev, 'a1', now, []), 'Kunde', now)
    const mit = kundeGibtFrei(abnahmeAusRevision(rev, 'a1', now, []), 'Kunde', now, PNG)
    const [b0, b1] = [abnahmePdf(ohne), abnahmePdf(mit)]
    expect(b1.size).toBeGreaterThan(b0.size)
    expect(new TextDecoder().decode((await b1.arrayBuffer()).slice(0, 5))).toBe('%PDF-')
  })
})
