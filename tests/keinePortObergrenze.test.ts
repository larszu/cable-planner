// ───────────────────────────────────────────────────────────────────────────
// Keine Obergrenze fuer Ein- und Ausgaenge (Eigentuemer, 2026-12-22).
//
// Kreuzschienen haben 576x576 und mehr. Feste Grenzen (64 bei Foto, KI und
// Webtext, 256 beim Assistenten und beim Mehrfachverbinden, 1024 beim
// Videohub-Export) haben solche Geraete STILL gekuerzt oder abgelehnt.
// ───────────────────────────────────────────────────────────────────────────
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { normalizeHints } from '../src/renderer/lib/aiPortFrage'
import { leseFotoAntwort } from '../src/renderer/lib/fotoPortErkennung'
import { scanConnectors } from '../src/renderer/lib/webPortSuggestions'
import { fuehreSchreibwerkzeugAus, type Aktionen } from '../src/renderer/lib/mcpSchreiben'
import { UPLOAD_BATCH, pakete } from '../src/renderer/lib/deviceLibraryClient'
import type { CablePlannerProject } from '../src/renderer/types/project'

const lies = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8')

describe('grosse Anzahlen kommen ungekuerzt an', () => {
  it('KI-Vorschlag und Foto', () => {
    expect(normalizeHints([{ direction: 'in', connector: 'BNC', count: 1152, label: 'SDI In' }])[0].count).toBe(1152)
    const foto = leseFotoAntwort(JSON.stringify({ ports: [{ direction: 'out', connector: 'BNC', count: 576, label: 'SDI Out', sure: true }] }))
    expect(foto.ports[0].count).toBe(576)
  })

  it('Webtext: grosse Anzahl ja, Bildformat und Netzwerktempo nein', () => {
    const anzahl = (text: string) => scanConnectors(text)[0]?.count
    expect(anzahl('576 SDI inputs')).toBe(576)
    expect(anzahl('4 SDI inputs')).toBe(4)
    expect(anzahl('1080 SDI input')).not.toBe(1080)
    expect(anzahl('10/100/1000 Ethernet')).not.toBe(1000)
  })

  it('Assistent legt ein Geraet mit 1152 Eingaengen an', () => {
    const equipment: { inputs: unknown[] }[] = []
    const a = {
      addKnownCategories: vi.fn(),
      addEquipment: (g: { inputs: unknown[] }) => void equipment.push(g),
      naechsterPlatz: () => ({ x: 0, y: 0 }),
      aktuell: () => ({ equipment }),
      letzteKabelwahl: () => ({}),
    } as unknown as Aktionen
    const plan = { metadata: { name: 'x' }, equipment: [], cables: [] } as unknown as CablePlannerProject
    fuehreSchreibwerkzeugAus(plan, a, 'create_device', {
      name: 'Router', portGroups: [{ direction: 'in', count: 1152, connector: 'BNC' }],
    })
    expect(equipment[0]?.inputs).toHaveLength(1152)
  })

  it('die Eingabefelder und das MCP-Schema nennen keine Obergrenze', () => {
    expect(lies('src/main/mcp/mcpServer.ts')).not.toMatch(/count: z\.number\(\)[^\n]*\.max\(/)
    expect(lies('src/renderer/components/Canvas/BulkConnectDialog.tsx')).not.toMatch(/max=\{\d+\}/)
    expect(lies('src/renderer/components/Export/VideohubExportDialog.tsx')).not.toMatch(/max=\{1024\}/)
  })
})

describe('Hochladen in Paketen', () => {
  it('teilt nach Anzahl und Groesse und verliert nichts', () => {
    const viele = Array.from({ length: 250 }, (_, i) => ({ i }))
    expect(pakete(viele).every((p) => p.length <= UPLOAD_BATCH)).toBe(true)
    expect(pakete(viele).flat()).toEqual(viele)
    expect(pakete(Array.from({ length: 5 }, () => 'x'.repeat(400_000))).map((p) => p.length)).toEqual([2, 2, 1])
    expect(pakete(['x'.repeat(3_000_000)])).toHaveLength(1)
  })
})
