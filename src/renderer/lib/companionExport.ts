/**
 * Aus dem Kabelplan eine Companion-Konfiguration: Verbindungen und Tasten nur
 * für Geräte, die im Plan stehen, mit dem passenden Companion-Modul.
 *
 * ─── DAS DATEIFORMAT ──────────────────────────────────────────────────────
 *
 * Eine `.companionconfig` ist JSON mit `version` und `type`. Nachgelesen in
 * bitfocus/companion v4.0.0/v4.1.0/v4.3.0 (`Data/Upgrade.ts`,
 * `ImportExport/Controller.ts`, `Model/ExportModel.ts`): Companion lehnt eine
 * NEUERE Version ab und hebt jede ältere selbst an. Geschrieben wird deshalb
 * Dateiversion 7 (FILE_VERSION in Companion 4.0.0). Die Datenbank-Version 8
 * wird beim Import intern angehoben; als Dateiversion 8 würde 4.0.0 sie ablehnen.
 *
 * ─── ZÄHLT DAS MODUL AB 0 ODER AB 1? ──────────────────────────────────────
 *
 * Beides, je nach Stand: bmd-videohub zählte bis 2.x ab 0 und zählt seit 3.0
 * ab 1, bmd-atem ebenso M/E und Aux seit 4.0. Eine Taste mit der falschen
 * Zählweise schaltet den NACHBAR-Eingang, und das sieht aus wie ein gelungener
 * Befehl. Die Module bringen dafür Umrechnungsskripte mit, und
 * `lastUpgradeIndex` sagt Companion, welche davon schon gelaufen sind.
 * Geschrieben wird hier immer der ALTE Stand (ab 0) mit dem Index VOR der
 * Umrechnung: ein altes Modul liest ihn direkt, ein neues rechnet selbst um.
 * Wer hier auf die neue Zählweise umstellt, muss den Index mitziehen.
 *
 * REIN: keine Uhr, kein Store, kein IO.
 */
import type { CablePlannerProject } from '../types/project'
import type { EquipmentItem, Port } from '../types/equipment'
import { inputSourceId } from './atemPortSources'
import { detectDeviceKind } from './deviceKind'
import { buildGraphContext, istBildEingang, resolveSignalSource, type GraphContext } from './labelDerivation'
import { satz, type Satz } from './satz'

export type CompanionModul = 'bmd-atem' | 'bmd-videohub' | 'bmd-hyperdeck'

/**
 * Index des letzten Umrechnungsskripts, das auf unsere Optionen schon
 * angewandt gilt (siehe Kopf). Quellen: `src/upgrades*` der Module, Tags
 * bmd-atem v3.8.0/v3.20.0/4.5.0, bmd-videohub v2.1.1/v3.0.0/3.3.0,
 * bmd-hyperdeck v2.1.0/v3.0.0/3.2.0.
 */
const STAND: Readonly<Record<CompanionModul, number>> = {
  'bmd-atem': 4,
  'bmd-videohub': 0,
  'bmd-hyperdeck': 4,
}

/**
 * Welches Companion-Modul steuert dieses Gerät? `null` heißt: keins, das hier
 * geprüft ist. Der Videohub verlangt den Namen oder das erklärte Protokoll —
 * `detectDeviceKind` hält auch eine fremde 16x16-Kreuzschiene für einen
 * Videohub, und die versteht dessen Protokoll nicht.
 */
export const companionModulFuer = (device: EquipmentItem): CompanionModul | null => {
  if (/hyper\s?deck/i.test(device.name)) return 'bmd-hyperdeck'
  const art = detectDeviceKind(device)
  if (art === 'atem') return 'bmd-atem'
  if (device.controlProtocol === 'videohub') return 'bmd-videohub'
  if (art === 'videohub' && /videohub/i.test(device.name)) return 'bmd-videohub'
  return null
}

export interface CompanionZeile {
  equipmentId: string
  name: string
  modul: CompanionModul
  /** Name der Verbindung in Companion. */
  label: string
  host: string
  tasten: number
  seiten: number
  hinweise: Satz[]
}

// ─── Bausteine ─────────────────────────────────────────────────────────────

interface Entity {
  id: string
  type: 'action' | 'feedback'
  definitionId: string
  connectionId: string
  options: Record<string, unknown>
  upgradeIndex: number
  isInverted?: boolean
  style?: { color: number; bgcolor: number }
}

type Taste = Record<string, unknown>
type Raster = Record<number, Record<number, Taste>>

const WEISS = 0xffffff
const SCHWARZ = 0x000000
const ROT = 0xcc0000
const GRUEN = 0x00aa00
const GELB = 0xffcc00
const GRAU = 0x222222

/** Spalte 0 trägt wie in Companion üblich das Blättern; bleiben sieben. */
const SPALTEN = 7
const RASTER = { minColumn: 0, maxColumn: 7, minRow: 0, maxRow: 3 }

const seitenRaster = (): Raster => ({
  0: { 0: { type: 'pageup' } },
  1: { 0: { type: 'pagenum' } },
  2: { 0: { type: 'pagedown' } },
  3: {},
})

interface Bauplan {
  aufschrift: string
  aktion: { id: string; options: Record<string, unknown> }
  rueck?: { id: string; options: Record<string, unknown>; farbe: number; schrift?: number }
}

const taste = (p: Bauplan, verbindung: string, modul: CompanionModul, ort: string): Taste => {
  const basis = (art: 'action' | 'feedback', def: string, options: Record<string, unknown>): Entity => ({
    id: `${verbindung}-${ort}-${art}`,
    type: art,
    definitionId: def,
    connectionId: verbindung,
    options,
    upgradeIndex: STAND[modul],
  })
  return {
    type: 'button',
    style: {
      text: p.aufschrift,
      textExpression: false,
      size: 'auto',
      png64: null,
      alignment: 'center:center',
      pngalignment: 'center:center',
      color: WEISS,
      bgcolor: GRAU,
      show_topbar: 'default',
    },
    options: { rotaryActions: false, stepAutoProgress: true },
    feedbacks: p.rueck
      ? [
          {
            ...basis('feedback', p.rueck.id, p.rueck.options),
            isInverted: false,
            style: { color: p.rueck.schrift ?? WEISS, bgcolor: p.rueck.farbe },
          },
        ]
      : [],
    steps: {
      0: {
        action_sets: { down: [basis('action', p.aktion.id, p.aktion.options)], up: [] },
        options: { runWhileHeld: [] },
      },
    },
  }
}

const inSeiten = <T,>(liste: readonly T[], groesse: number): T[][] => {
  const seiten: T[][] = []
  for (let i = 0; i < liste.length; i += groesse) seiten.push(liste.slice(i, i + groesse))
  return seiten
}

/** Der Name, der auf der Taste steht: das Gerät am Kabel, sonst der Anschluss. */
const gegenName = (port: Port, ctx: GraphContext, rueckwaerts: boolean): string => {
  const id = rueckwaerts
    ? resolveSignalSource(port.id, ctx)?.equipmentId
    : ctx.links.get(port.id)?.[0]?.equipmentId
  return (id && ctx.eqById.get(id)?.name) || port.name
}

const verkabelt = (port: Port, ctx: GraphContext): boolean => (ctx.links.get(port.id)?.length ?? 0) > 0

// ─── Je Modul die Seiten ───────────────────────────────────────────────────

type Setzer = (raster: Raster, zeile: number, spalte: number, p: Bauplan) => void

const atemSeiten = (device: EquipmentItem, ctx: GraphContext, setze: Setzer): Raster[] => {
  const quellen = device.inputs.flatMap((port, i) =>
    istBildEingang(port) && verkabelt(port, ctx)
      ? [{ id: inputSourceId(port, i), name: gegenName(port, ctx, true) }]
      : [],
  )
  // Auch ohne verkabelten Eingang gibt es eine Seite: Schnitt und Überblendung.
  const teile = quellen.length > 0 ? inSeiten(quellen, SPALTEN) : [[]]
  return teile.map((teil) => {
    const r = seitenRaster()
    teil.forEach((q, i) => {
      setze(r, 0, i + 1, {
        aufschrift: q.name,
        aktion: { id: 'program', options: { mixeffect: 0, input: q.id } },
        rueck: { id: 'program_bg', options: { mixeffect: 0, input: q.id }, farbe: ROT },
      })
      setze(r, 1, i + 1, {
        aufschrift: q.name,
        aktion: { id: 'preview', options: { mixeffect: 0, input: q.id } },
        rueck: { id: 'preview_bg', options: { mixeffect: 0, input: q.id }, farbe: GRUEN },
      })
    })
    setze(r, 2, 1, { aufschrift: 'CUT', aktion: { id: 'cut', options: { mixeffect: 0 } } })
    setze(r, 2, 2, { aufschrift: 'AUTO', aktion: { id: 'auto', options: { mixeffect: 0 } } })
    return r
  })
}

/**
 * Ziel wählen, dann Quelle drücken. Eine Taste je Kreuzpunkt wären bei 40x40
 * sechzehnhundert. Die Nummer ist die POSITION in der Anschlussliste — so legt
 * es das Videohub-Protokoll fest (siehe `controlActions.ts`).
 */
const videohubSeiten = (device: EquipmentItem, ctx: GraphContext, setze: Setzer): Raster[] => {
  const ziele = device.outputs.flatMap((port, i) =>
    verkabelt(port, ctx) ? [{ nr: i, name: gegenName(port, ctx, false) }] : [],
  )
  const quellen = device.inputs.flatMap((port, i) =>
    verkabelt(port, ctx) ? [{ nr: i, name: gegenName(port, ctx, true) }] : [],
  )
  if (ziele.length === 0 || quellen.length === 0) return []
  const zielSeiten = inSeiten(ziele, SPALTEN * 2)
  const quellSeiten = inSeiten(quellen, SPALTEN * 2)
  return Array.from({ length: Math.max(zielSeiten.length, quellSeiten.length) }, (_, s) => {
    const r = seitenRaster()
    ;(zielSeiten[s] ?? []).forEach((z, i) =>
      setze(r, Math.floor(i / SPALTEN), (i % SPALTEN) + 1, {
        aufschrift: z.name,
        aktion: { id: 'select_destination', options: { destination: z.nr } },
        rueck: { id: 'selected_destination', options: { output: z.nr }, farbe: GELB, schrift: SCHWARZ },
      }),
    )
    ;(quellSeiten[s] ?? []).forEach((q, i) =>
      setze(r, 2 + Math.floor(i / SPALTEN), (i % SPALTEN) + 1, {
        aufschrift: q.name,
        aktion: { id: 'route_source', options: { source: q.nr } },
        rueck: { id: 'selected_source', options: { input: q.nr }, farbe: WEISS, schrift: SCHWARZ },
      }),
    )
    return r
  })
}

const hyperdeckSeiten = (_device: EquipmentItem, _ctx: GraphContext, setze: Setzer): Raster[] => {
  const r = seitenRaster()
  setze(r, 0, 1, {
    aufschrift: 'PLAY',
    aktion: { id: 'play', options: { speed: 100, loop: false, single: false, useVariable: false } },
    rueck: { id: 'transport_status', options: { status: 'play' }, farbe: GRUEN },
  })
  setze(r, 0, 2, {
    aufschrift: 'STOP',
    aktion: { id: 'stop', options: {} },
    rueck: { id: 'transport_status', options: { status: 'stopped' }, farbe: GELB, schrift: SCHWARZ },
  })
  setze(r, 0, 3, {
    aufschrift: 'REC',
    aktion: { id: 'rec', options: {} },
    rueck: { id: 'transport_status', options: { status: 'record' }, farbe: ROT },
  })
  return [r]
}

const SEITEN = {
  'bmd-atem': atemSeiten,
  'bmd-videohub': videohubSeiten,
  'bmd-hyperdeck': hyperdeckSeiten,
} as const

const verbindungsConfig = (device: EquipmentItem, modul: CompanionModul): Record<string, unknown> => {
  const host = device.ipAddress?.trim() ?? ''
  if (modul === 'bmd-atem') return { host, modelID: 0 }
  if (modul === 'bmd-videohub')
    return { host, inputCount: device.inputs.length, outputCount: device.outputs.length }
  return { host, modelID: 0, timecodeVariables: 'disabled', pollingInterval: 500 }
}

// Companion lässt in Verbindungsnamen nur \w und - zu und reserviert einige
// (`shared-lib/lib/Label.ts`).
const RESERVIERT = new Set(['internal', 'this', 'local', 'companion', 'image', 'custom', 'expression'])

const verbindungsName = (name: string, vergeben: Set<string>): string => {
  const roh = name.trim().replace(/[^\w-]/g, '_') || 'device'
  const basis = RESERVIERT.has(roh.toLowerCase()) ? `${roh}_1` : roh
  let label = basis
  for (let n = 2; vergeben.has(label.toLowerCase()); n += 1) label = `${basis}_${n}`
  vergeben.add(label.toLowerCase())
  return label
}

// ─── Export ────────────────────────────────────────────────────────────────

export interface CompanionExport {
  zeilen: CompanionZeile[]
  datei: Record<string, unknown>
}

/** Hat der Plan überhaupt ein Gerät mit geprüftem Modul? */
export const companionMoeglich = (equipment: readonly EquipmentItem[]): boolean =>
  equipment.some((e) => companionModulFuer(e) !== null)

/** Geräte mit IP-Adresse, für die hier noch kein Modul geprüft ist. */
export const ohneCompanionModul = (equipment: readonly EquipmentItem[]): EquipmentItem[] =>
  equipment.filter((e) => !!e.ipAddress?.trim() && companionModulFuer(e) === null)

/**
 * @param nur Ids der Geräte, die in die Datei sollen; ohne Angabe alle.
 */
export const baueCompanionExport = (
  project: Pick<CablePlannerProject, 'equipment' | 'cables'>,
  nur?: ReadonlySet<string>,
): CompanionExport => {
  const ctx = buildGraphContext(project.equipment, project.cables)
  const vergeben = new Set<string>()
  const zeilen: CompanionZeile[] = []
  const instances: Record<string, unknown> = {}
  const pages: Record<number, unknown> = {}
  let seite = 0

  for (const device of project.equipment) {
    const modul = companionModulFuer(device)
    if (!modul || (nur && !nur.has(device.id))) continue
    const label = verbindungsName(device.name, vergeben)
    const verbindung = `cp-${device.id}`
    let tasten = 0
    const setze: Setzer = (raster, zeile, spalte, p) => {
      raster[zeile][spalte] = taste(p, verbindung, modul, `${seite}-${tasten}`)
      tasten += 1
    }
    const raster = SEITEN[modul](device, ctx, setze)
    raster.forEach((controls, i) => {
      seite += 1
      pages[seite] = {
        name: raster.length > 1 ? `${device.name} ${i + 1}` : device.name,
        controls,
        gridSize: RASTER,
      }
    })
    const host = device.ipAddress?.trim() ?? ''
    instances[verbindung] = {
      instance_type: modul,
      label,
      config: verbindungsConfig(device, modul),
      isFirstInit: false,
      lastUpgradeIndex: STAND[modul],
      // Nicht automatisch verbinden: Adressen und Tasten müssen vor der Aktivierung geprüft werden.
      enabled: false,
      sortOrder: zeilen.length,
    }
    const hinweise: Satz[] = []
    if (!host)
      hinweise.push(satz('companionExport.noIp', 'No IP address in the plan. The connection is exported switched off.'))
    if (raster.length === 0)
      hinweise.push(satz('companionExport.noCables', 'Needs at least one connected input and output for buttons.'))
    else if (modul === 'bmd-atem' && tasten <= 2)
      hinweise.push(satz('companionExport.noInputs', 'No connected inputs, so only CUT and AUTO.'))
    zeilen.push({ equipmentId: device.id, name: device.name, modul, label, host, tasten, seiten: raster.length, hinweise })
  }

  return {
    zeilen,
    datei: { version: 7, type: 'full', companionBuild: 'cable-planner', pages, instances },
  }
}
