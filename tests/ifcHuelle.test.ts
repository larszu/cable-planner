// #1357 — IFC-Huelle: Netze je Etage und Art, Lage unter den Rahmen, Fenster fuer den Sonnenstand.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import * as W from 'web-ifc'
import type { IfcApiTeil } from '../src/renderer/lib/ifc/ifcGebaeude'
import { leseIfcGebaeude } from '../src/renderer/lib/ifc/ifcGebaeude'
import { leseIfcHuelle, orientierterKasten, type IfcHuelle } from '../src/renderer/lib/ifc/ifcHuelle'
import { ifcInsProjekt } from '../src/renderer/lib/ifc/ifcInsProjekt'
import { fensterImPlan, huellenLage } from '../src/renderer/lib/ifc/huellenLage'
import { sonneTrifft, sonnenZiele, type Sonne } from '../src/renderer/lib/sonnenBlendung'
import type { LocationFrame } from '../src/renderer/types/location'

const fixture = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/ifc/${name}`))
let api: IfcApiTeil

beforeAll(async () => {
  const a = new W.IfcAPI()
  await a.Init(undefined, true)
  api = a as unknown as IfcApiTeil
})

const welt = (h: IfcHuelle, y: number) => h.ursprung.y + y

describe('orientierterKasten', () => {
  it('eine schraeg stehende Wand bleibt schraeg: Laenge entlang der Wand, Dicke quer', () => {
    // 4 m lang, 0,2 m dick, 45 Grad gedreht, 3 m hoch.
    const c = Math.SQRT1_2
    const ecken: number[] = []
    for (const [u, v] of [[-2, -0.1], [2, -0.1], [2, 0.1], [-2, 0.1]]) {
      for (const y of [0, 3]) ecken.push(10 + u * c - v * c, y, 5 + u * c + v * c)
    }
    const k = orientierterKasten(ecken)
    expect(k.halbU).toBeCloseTo(2, 6)
    expect(k.halbV).toBeCloseTo(0.1, 6)
    expect(Math.abs(k.ux * c + k.uz * c)).toBeCloseTo(1, 6)
    expect([k.x, k.z, k.yMin, k.yMax]).toEqual([expect.closeTo(10, 6), expect.closeTo(5, 6), 0, 3])
  })
})

describe('leseIfcHuelle', () => {
  it('echtes Beispiel (buildingSMART): Waende und Bodenplatte auf der Etage, das Dach als Decke', async () => {
    const h = await leseIfcHuelle(api, W, fixture('building-architecture-ifc4.ifc'))
    const arten = h.teile.map((t) => `${t.art}@${t.etage}`).sort()
    expect(arten).toContain('wand@00 groundfloor')
    expect(arten).toContain('boden@00 groundfloor')
    // Die Dachplatten haengen am Dach, das Dach am Grundstueck — nicht an der
    // Etage. Sie landen ueber die Hoehe auf dem Geschoss darunter.
    expect(arten).toContain('decke@00 groundfloor')
    expect(h.dreiecke).toBeGreaterThan(50)
    expect(h.vereinfacht).toBe(0)
    for (const t of h.teile) {
      expect(t.indizes.length % 3).toBe(0)
      expect(Math.max(...t.indizes)).toBeLessThan(t.positionen.length / 3)
    }
  })

  it('georeferenziert auf 52 m NN: Geschoss aus der Platzierung, Fenster mit Bruestung und Sturz', async () => {
    const h = await leseIfcHuelle(api, W, fixture('huelle-fenster-mm.ifc'))
    expect(h.etagen.map((e) => [e.name, e.elevationM])).toEqual([['EG', 0]])
    // `Elevation` sagt 0, die Geometrie liegt auf 52 m: die Etage muss 52 m sein.
    expect(welt(h, h.etagen[0].y)).toBeCloseTo(52, 6)
    // Klein gerechnet: Float32 traegt Millimeter nur nahe am Ursprung.
    expect(Math.max(Math.abs(h.min.x), Math.abs(h.max.x), Math.abs(h.min.z), Math.abs(h.max.z))).toBeLessThan(20)

    expect(h.teile.map((t) => t.art).sort()).toEqual(['boden', 'decke', 'fenster', 'wand'])
    expect(h.fenster).toHaveLength(1)
    const f = h.fenster[0]
    expect(f).toMatchObject({ etage: 'EG', name: 'F1' })
    // Millimeter genau: web-ifc rechnet die Ecken selbst in Float32.
    expect(f.halbeBreite).toBeCloseTo(0.6, 3)
    // Die Breite laeuft in IFC-Y, also in web-ifc z.
    expect(Math.abs(f.uz)).toBeCloseTo(1, 4)
    expect(f.yUnten - h.etagen[0].y).toBeCloseTo(0.9, 3)
    expect(f.yOben - h.etagen[0].y).toBeCloseTo(2.4, 3)
  })
})

describe('Lage und Fenster im Plan', () => {
  const projekt = async (metersPer100px: number) => {
    const g = await leseIfcGebaeude(api, W, fixture('huelle-fenster-mm.ifc'))
    const e = ifcInsProjekt(g, {}, metersPer100px)
    const locations: LocationFrame[] = e.neueRahmen.map((r, i) => ({ ...r, id: `r${i}` }))
    const h = await leseIfcHuelle(api, W, fixture('huelle-fenster-mm.ifc'))
    return { h, locations }
  }

  it('die Huelle liegt unter dem importierten Raum, auch nach anderem Massstab und Verschieben', async () => {
    const { h, locations } = await projekt(1)
    const raum = { ...locations[0], x: locations[0].x + 250, y: locations[0].y - 40 }
    for (const mpp of [1, 2.5]) {
      const lage = huellenLage(h, [raum], [{ name: 'EG', y: 0 }], mpp)
      expect(lage.ausgerichtet).toBe(true)
      // Der Raum geht in IFC von x = 0 bis 6 m: lokal ist das 0 - ursprung.x.
      const links = (0 + 1000 - h.ursprung.x) * lage.s + lage.tx
      expect(links).toBeCloseTo(raum.x * (mpp / 100), 6)
      expect(lage.s).toBeCloseTo(mpp, 6)
      // Senkrecht: der Boden der Etage auf der Hoehe der Szene, nicht auf 52 m.
      expect(h.etagen[0].y + lage.dy('EG')).toBeCloseTo(0, 6)
    }
  })

  it('ohne Raum aus dem Modell: Huelle am Anfang, als nicht ausgerichtet gemeldet', async () => {
    const { h } = await projekt(1)
    const lage = huellenLage(h, [], [], 1)
    expect(lage.ausgerichtet).toBe(false)
    expect(h.min.x * lage.s + lage.tx).toBeCloseTo(0, 6)
  })

  it('das Fenster sitzt in der Ostwand des Raums; die Sonne durch es trifft, das Fensterband gilt nicht mehr', async () => {
    const { h, locations } = await projekt(1)
    const raum: LocationFrame = { ...locations[0], fenster: ['links'] }
    const lage = huellenLage(h, [raum], [{ name: 'EG', y: 0 }], 1)
    const fenster = fensterImPlan(h, lage, 1)
    expect(fenster).toHaveLength(1)
    const f = fenster[0]
    // 6,1 m vom linken Raumrand (Wandmitte), 1,4..2,6 m von oben (IFC-Y 2,6..1,4).
    expect((f.ax + f.bx) / 2).toBeCloseTo(raum.x + 610, 1)
    expect(Math.min(f.ay, f.by)).toBeCloseTo(raum.y + 140, 1)
    expect(Math.max(f.ay, f.by)).toBeCloseTo(raum.y + 260, 1)
    expect([f.untenM, f.obenM]).toEqual([expect.closeTo(0.9, 3), expect.closeTo(2.4, 3)])

    const monitor = { id: 'm', name: 'Monitor', category: 'Monitors', x: raum.x + 290, y: raum.y + 190, width: 20, height: 20 }
    const [ziel] = sonnenZiele({ equipment: [monitor], locations: [raum] }, fenster, 1)
    expect(ziel.ifcFenster).toHaveLength(1)
    // Sonne genau aus Osten, so hoch, dass der Strahl auf 1,5 m Hoehe in
    // Fensterhoehe bleibt: 3 m bis zur Wand, Anstieg unter 0,9 m.
    const ost = (grad: number): Sonne => ({ azimutDeg: 90, elevationDeg: grad, plan: { x: 1, y: 0 } })
    expect(sonneTrifft(ziel, ost(10), 1)).toEqual({ fenster: 'ifc', fensterName: 'F1' })
    // Hoeher: ueber den Sturz — das Modell weiss es, das angenommene Band nicht.
    expect(sonneTrifft(ziel, ost(25), 1)).toBeNull()
    // Aus Westen: dort hat der Raum nur das angenommene Band ('links'), und
    // das gilt nicht mehr, wenn das Modell Fenster fuer den Raum kennt.
    expect(sonneTrifft(ziel, { azimutDeg: 270, elevationDeg: 10, plan: { x: -1, y: 0 } }, 1)).toBeNull()
  })
})
