// ───────────────────────────────────────────────────────────────────────────
// Was im Register steht, steht auch in der Bibliothek.
//
// 304 Geraete (Projektoren, Barco, PIXERA, Verleihbestand, #1139/#1199) waren
// monatelang im Register und in der Beleg-Zaehlung, aber nicht im
// `EINGEBAUTER_KATALOG`: keine Installation bot sie an, und `library:publish`
// lud sie nie hoch. Alle Zahlen waren gruen, weil jede Zaehlung eine eigene
// Liste liest. Dieser Test vergleicht die Listen miteinander.
// ───────────────────────────────────────────────────────────────────────────
import { describe, expect, it } from 'vitest'
import { EINGEBAUTER_KATALOG } from '../src/renderer/lib/eingebauterKatalog'
import { CATALOGUES } from '../src/renderer/lib/catalogueEvidence'
import { ANSCHLUESSE_RECHERCHIERT } from '../src/renderer/lib/anschluesseRecherchiert'
import { ALL_CONNECTOR_TYPES } from '../src/renderer/types/equipment'

const nachId = new Map(EINGEBAUTER_KATALOG.map((t) => [t.deviceTypeId, t]))

describe('eingebauter Katalog', () => {
  it('enthaelt jeden Eintrag der Kataloge, die im Register stehen', () => {
    const fehlt = CATALOGUES.flatMap((k) =>
      k.entries.filter((e) => !nachId.has(e.deviceTypeId)).map((e) => `${k.name}: ${e.template.name}`),
    )
    expect(fehlt).toEqual([])
  })

  it('fuehrt keinen Namen und keine GUID doppelt', () => {
    const namen = EINGEBAUTER_KATALOG.map((t) => t.name)
    expect(namen.filter((n, i) => namen.indexOf(n) !== i)).toEqual([])
    const ids = EINGEBAUTER_KATALOG.map((t) => t.deviceTypeId).filter(Boolean)
    expect(ids.filter((n, i) => ids.indexOf(n) !== i)).toEqual([])
  })
})

describe('nachgesehene Anschluesse', () => {
  const befunde = Object.entries(ANSCHLUESSE_RECHERCHIERT)

  it('gehoeren zu einem Geraet im Katalog und kommen dort an', () => {
    for (const [id, b] of befunde) {
      const t = nachId.get(id)
      expect(t, `${b.geraet} (${id})`).toBeDefined()
      expect(t!.name).toBe(b.geraet)
      expect(t!.portsUnknown, b.geraet).toBeFalsy()
      expect(t!.inputs.map((p) => p.name)).toEqual(b.inputs.map((p) => p.name))
      expect(t!.outputs.map((p) => p.name)).toEqual(b.outputs.map((p) => p.name))
    }
  })

  it('nennen Quelle und Pruefdatum und mindestens einen gueltigen Anschluss', () => {
    for (const [, b] of befunde) {
      expect(b.quelle, b.geraet).toMatch(/^https?:\/\//)
      expect(b.geprueft, b.geraet).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      const ports = [...b.inputs, ...b.outputs]
      expect(ports.length, b.geraet).toBeGreaterThan(0)
      for (const p of ports) {
        expect(p.name.trim(), b.geraet).not.toBe('')
        expect(ALL_CONNECTOR_TYPES as readonly string[], `${b.geraet}: ${p.name}`).toContain(p.connectorType)
      }
    }
  })
})
