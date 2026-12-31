import { markFreePdf } from '../../lib/freePdfWatermark'
/**
 * Roadmap #76 follow-up — "Patchliste als eigene Ansicht".
 *
 * The Cable-BOM dialog already aggregates cables by (type, length). The
 * Patchliste differs: one row per physical cable showing the full
 * routing, sorted alphabetically by source device. Use case: hand the
 * field tech a printable list of every individual patch to make.
 */

import { useMemo, useState } from 'react'
import jsPDF from 'jspdf'
import QRCode from 'qrcode'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { downloadBlob } from '../../lib/downloadBlob'
import { buildExportFilenameWithSuffix } from '../../lib/exportFilename'
import { verkabelungsPdf } from '../../lib/verkabelungsblatt'
import { infoDialog } from '../../lib/infoDialog'
import { sanitizeForPdf } from '../../lib/sanitizeForPdf'
import { portLabelPair, genderSymbol } from '../../lib/portLabel'
import { Cable as CableIcon, Tag, Download, SlidersHorizontal, ChevronUp} from 'lucide-react'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { useTranslation } from '../../lib/i18n'
import { csvFromTable } from '../../lib/documentStamp'
import {
  bandView,
  buildChannelList,
  consoleView,
  monitorPaths,
  monitorView,
  stageView,
  venueView,
  type ChannelViewId,
} from '../../lib/channelList'
import {
  CHANNEL_IDENTITY_LABEL,
  channelIdentityFindings,
  channelOwnerTable,
} from '../../lib/channelIdentity'
import {
  diffScenes,
  matchToPlan,
  matchTable,
  parseSceneFile,
  sceneDiffTable,
  sceneTable,
  SCENE_DIFF_LABEL,
  type MatchMode,
} from '../../lib/sceneImport'
import { SCENE_FORMAT_LABEL, type SceneImport } from '../../types/sceneImport'
import type { Cable } from '../../types/cable'
import type { EquipmentItem, Port } from '../../types/equipment'
import { PanelHint } from '../shared/PanelHint'
import { buildLabelCsv, type LabelCsvFormat, type LabelRow } from '../../lib/labelPrinterCsv'
import { satzText } from '../../lib/satz'
import { acceptFuerGeraet } from '../../lib/pickFile'

type SortKey = 'number' | 'fromDevice' | 'toDevice' | 'type' | 'length' | 'color'

interface PatchRow {
  cableId: string
  /** Auto-Kabelnummer (leer wenn keine vergeben). */
  cableNumber: string
  fromDevice: string
  fromPort: string
  /** #286 — Zweite Zeile unter dem Hauptport-Label. Gesetzt wenn ein
   *  contentLabel (z.B. "PGM") vom port.name (z.B. "1 SDI 3G PGM") ab-
   *  weicht, sodass beide Infos sichtbar bleiben. */
  fromPortSub?: string
  toDevice: string
  toPort: string
  toPortSub?: string
  /** #410 — Steckverbinder-Geschlecht je Ende ('♂'/'♀'/''). */
  fromGender: string
  toGender: string
  type: string
  length: number
  color: string
  cableName: string
  notes: string
  layer: string
  /** #363 — Multicore-/Snake-Bündel-Name (leer = Einzelkabel). */
  multicore: string
  /**
   * #885 — welche Faser der Buchse dieses Kabel belegt, je Ende.
   *
   * Leer, wo keine Buchse aufgeteilt ist — also fast immer. Die Spalte
   * erscheint deshalb nur, wenn im Plan ueberhaupt ein Breakout steckt: eine
   * dauerhaft leere Spalte auf jeder Patchliste ist Rauschen, und sie kostet
   * genau dort Platz, wo am Aufbau jemand mit dem Finger die Zeile sucht.
   */
  faser: string
}

/**
 * Die Faser-Zuordnung einer Zeile: „2 TX → 2 RX" (#885).
 *
 * Die Rolle steht MIT, wo sie angegeben ist — die Faser-Nummer allein sagt
 * nicht, in welche Richtung sie laeuft, und genau danach sucht jemand, der
 * am Breakout steht. Wo sie nicht angegeben ist, steht sie nicht da; ein
 * angenommenes TX waere eine Auskunft, die niemand gegeben hat.
 */
const faserText = (
  von: Port | undefined,
  faserVon: number | undefined,
  nach: Port | undefined,
  faserNach: number | undefined,
): string => {
  if (faserVon === undefined && faserNach === undefined) return ''
  const seite = (p: Port | undefined, pos: number | undefined): string => {
    if (pos === undefined) return '?'
    const rolle = p?.fasern?.find((f) => f.position === pos)?.rolle
    return rolle && rolle !== 'unbestimmt' ? `${pos} ${rolle.toUpperCase()}` : String(pos)
  }
  return `${seite(von, faserVon)} \u2192 ${seite(nach, faserNach)}`
}

export const PatchListDialog = () => {
  const t = useTranslation()
  const open = useUiStore((s) => s.patchList.open)
  const close = useUiStore((s) => s.closePatchList)
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const projectName = useProjectStore((s) => s.project.metadata.name)
  const [filter, setFilter] = useState('')
  const [layerFilter, setLayerFilter] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('fromDevice')
  // #349 — Ziel-Format fuer den Label-Drucker-CSV-Export.
  const [labelCsvFormat, setLabelCsvFormat] = useState<LabelCsvFormat>('generic')
  const [channelView, setChannelView] = useState<ChannelViewId | 'owner'>('venue')

  const rows = useMemo<PatchRow[]>(() => {
    if (!open) return []
    const eqById = new Map(equipment.map((e) => [e.id, e]))
    // #285 — Output-Index: pro Quellgerät die abgehenden Kabel. Wird fuer
    // die Wandler-Verfolgung gebraucht ("einziges Folge-Kabel?").
    const cablesFromEq = new Map<string, Cable[]>()
    for (const c of cables) {
      const arr = cablesFromEq.get(c.fromEquipmentId) ?? []
      arr.push(c)
      cablesFromEq.set(c.fromEquipmentId, arr)
    }

    // #285 — Wandler-Verfolgung: wenn das Ziel-Gerät als Konverter
    // markiert ist UND genau ein Output-Kabel hat, folge dem rekursiv
    // bis ein nicht-Wandler-Gerät erreicht ist. Liefert das Endziel +
    // die Liste der Bridge-Gerätenamen ("via X → Y").
    const resolveThroughConverter = (
      startEqId: string,
      startPortId: string,
    ): {
      finalEq?: EquipmentItem
      finalPort?: Port
      bridgeNames: string[]
    } => {
      let currentEq = eqById.get(startEqId)
      let currentPortId = startPortId
      const bridges: string[] = []
      const visited = new Set<string>()
      // Maximal 10 Hops um pathologische Konfigurationen zu cappen.
      for (let depth = 0; depth < 10; depth++) {
        if (!currentEq || !currentEq.isConverter) break
        if (visited.has(currentEq.id)) break
        visited.add(currentEq.id)
        const outs = cablesFromEq.get(currentEq.id) ?? []
        if (outs.length !== 1) {
          // Mehrdeutig oder kein Folge-Kabel — keine Auto-Verfolgung,
          // Wandler wird selber als Ziel angezeigt.
          break
        }
        bridges.push(currentEq.name)
        const nextCable = outs[0]
        currentEq = eqById.get(nextCable.toEquipmentId)
        currentPortId = nextCable.toPortId
      }
      const finalPort = currentEq
        ? currentEq.inputs.find((p) => p.id === currentPortId) ??
          currentEq.outputs.find((p) => p.id === currentPortId)
        : undefined
      return { finalEq: currentEq, finalPort, bridgeNames: bridges }
    }

    // #285 — Output-Kabel die zu einer Wandler-Folge-Kette gehoeren in
    // der Patchliste skippen — sonst wuerde der gleiche End-Patch zweimal
    // erscheinen (einmal als Wandler-Eingang mit Pass-Through, einmal als
    // separates Output-Kabel des Wandlers).
    const consumedAsFollow = new Set<string>()
    for (const c of cables) {
      const target = eqById.get(c.toEquipmentId)
      if (!target?.isConverter) continue
      const outs = cablesFromEq.get(target.id) ?? []
      if (outs.length !== 1) continue
      let chain: Cable | undefined = outs[0]
      const visited = new Set<string>([target.id])
      while (chain) {
        consumedAsFollow.add(chain.id)
        const nextTarget = eqById.get(chain.toEquipmentId)
        if (!nextTarget?.isConverter || visited.has(nextTarget.id)) break
        const nextOuts = cablesFromEq.get(nextTarget.id) ?? []
        if (nextOuts.length !== 1) break
        visited.add(nextTarget.id)
        chain = nextOuts[0]
      }
    }

    const list = cables
      .filter((c) => !consumedAsFollow.has(c.id))
      .map<PatchRow>((c) => {
      const from = eqById.get(c.fromEquipmentId)
      const to = eqById.get(c.toEquipmentId)
      const fromPort =
        from?.outputs.find((p) => p.id === c.fromPortId) ??
        from?.inputs.find((p) => p.id === c.fromPortId)
      // #285 — Wenn Ziel ein Wandler ist, das End-Geraet verfolgen.
      let finalToEq: EquipmentItem | undefined = to
      let finalToPort: Port | undefined =
        to?.inputs.find((p) => p.id === c.toPortId) ??
        to?.outputs.find((p) => p.id === c.toPortId)
      let bridgeNames: string[] = []
      if (to?.isConverter) {
        const resolved = resolveThroughConverter(to.id, c.toPortId)
        // Nur uebernehmen wenn wir tatsaechlich an einem Nicht-Wandler-
        // Gerät angekommen sind (sonst hat resolveThroughConverter den
        // Wandler selber zurueckgegeben → kein Vorteil gegenueber default).
        if (
          resolved.finalEq &&
          resolved.finalEq.id !== to.id &&
          !resolved.finalEq.isConverter
        ) {
          finalToEq = resolved.finalEq
          finalToPort = resolved.finalPort
          bridgeNames = resolved.bridgeNames
        }
      }
      // #286 — contentLabel/port.name kombinieren: wenn beide gesetzt und
      // unterschiedlich, dann main=contentLabel + sub=port.name.
      const fromPair = fromPort ? portLabelPair(fromPort) : { main: c.fromPortId }
      const toPair = finalToPort ? portLabelPair(finalToPort) : { main: c.toPortId }
      const toDeviceLabel =
        bridgeNames.length > 0
          ? `${finalToEq?.name ?? '?'}  ⟵ via ${bridgeNames.join(' → ')}`
          : finalToEq?.name ?? '?'
      return {
        cableId: c.id,
        cableNumber: c.cableNumber ?? '',
        fromDevice: from?.name ?? '?',
        fromPort: fromPair.main,
        fromPortSub: fromPair.subline,
        toDevice: toDeviceLabel,
        toPort: toPair.main,
        toPortSub: toPair.subline,
        fromGender: genderSymbol(fromPort?.gender),
        toGender: genderSymbol(finalToPort?.gender),
        type: c.type,
        length: c.length ?? 0,
        color: c.color || '#64748b',
        cableName: c.name,
        notes: c.notes ?? '',
        layer: c.layer ?? '',
        multicore: c.multicoreName ?? '',
        faser: faserText(fromPort, c.faserVon, finalToPort, c.faserNach),
      }
    })
    const cmp = (a: PatchRow, b: PatchRow): number => {
      switch (sortKey) {
        case 'number':
          return a.cableNumber.localeCompare(b.cableNumber, undefined, { numeric: true })
        case 'fromDevice':
          return a.fromDevice.localeCompare(b.fromDevice) || a.fromPort.localeCompare(b.fromPort)
        case 'toDevice':
          return a.toDevice.localeCompare(b.toDevice) || a.toPort.localeCompare(b.toPort)
        case 'type':
          return a.type.localeCompare(b.type) || a.length - b.length
        case 'length':
          return a.length - b.length
        case 'color':
          return a.color.localeCompare(b.color)
      }
    }
    return list.sort(cmp)
  }, [cables, equipment, open, sortKey])

  // #353 — vorhandene Cable-Layer (z.B. audio/video/network) für den Filter.
  const layers = useMemo(() => [...new Set(rows.map((r) => r.layer).filter(Boolean))].sort(), [rows])

  // #885 — steckt im Plan ueberhaupt ein Breakout? Danach richtet sich, ob
  // die Faser-Spalte erscheint.
  const hatFasern = useMemo(() => rows.some((r) => r.faser !== ''), [rows])

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return rows.filter((r) => {
      if (layerFilter && r.layer !== layerFilter) return false
      if (!q) return true
      return [
        r.fromDevice,
        r.fromPort,
        r.fromPortSub ?? '',
        r.toDevice,
        r.toPort,
        r.toPortSub ?? '',
        r.type,
        r.cableName,
        r.notes,
      ].some((v) => v.toLowerCase().includes(q))
    })
  }, [rows, filter, layerFilter])


  // Bedarf 37 — die Kanalliste. VOR dem frueh zurueckkehrenden Zweig, weil
  // Hooks in jeder Runde in derselben Reihenfolge laufen muessen; unten neben
  // den Export-Funktionen stehend liefe sie nur, wenn der Dialog offen ist,
  // und React beschwert sich zu Recht.
  const channels = useMemo(() => buildChannelList(equipment, cables), [equipment, cables])
  const monitors = useMemo(() => monitorPaths(equipment, cables), [equipment, cables])

  // BEDARF 92 — zwei Stände: der erste Import und der letzte. Mehr braucht
  // der Vergleich nicht, und eine Historie aller Uploads wäre eine zweite
  // Revisionsliste neben der, die das Projekt schon hat.
  const [szeneA, setSzeneA] = useState<SceneImport | null>(null)
  const [szeneB, setSzeneB] = useState<SceneImport | null>(null)
  const [szeneMode, setSzeneMode] = useState<MatchMode>('by-name')

  const ladeSzene = async (f: File) => {
    const text = await f.text()
    const gelesen = parseSceneFile(text)
    // Der erste Import wird der Bezugsstand, jeder weitere der aktuelle. So
    // vergleicht der zweite Upload gegen den ersten, der dritte gegen den
    // ersten — der Bezugspunkt bleibt die Probe, nicht der letzte Klick.
    if (!szeneA) setSzeneA(gelesen)
    else setSzeneB(gelesen)
  }

  const szeneAktuell = szeneB ?? szeneA
  // BEDARF 110/111/113 — die Befunde zur Kanal-Identität, aus derselben Liste
  // wie die fünf Sichten. Keine eigene Ableitung: was hier gemeldet wird, ist
  // genau das, was auf den Blättern stünde.
  const identitaetsBefunde = useMemo(() => channelIdentityFindings(channels), [channels])
  const szeneDiff = useMemo(
    () => (szeneA && szeneB ? diffScenes(szeneA, szeneB) : []),
    [szeneA, szeneB],
  )
  const szeneMatches = useMemo(
    () =>
      szeneAktuell
        ? matchToPlan(
            szeneAktuell,
            channels.map((c) => ({ ch: c.ch, source: c.source })),
            szeneMode,
          )
        : [],
    [szeneAktuell, channels, szeneMode],
  )

  if (!open) return null

  const buildExportRows = () => {
    // #286 — Wenn ein Port einen contentLabel hat, kombinieren wir die
    // Anzeige als "PGM (1 SDI 3G PGM)" in der einzigen Spalte. Die Tabelle
    // hat dafuer eine zweite Zeile, der Export muss alles in einer Zelle
    // bundlen.
    // #410 — Geschlecht ans Port-Label haengen wenn gesetzt: "1 (PGM) ♂".
    const fmtPort = (main: string, sub?: string, gender?: string) => {
      const base = sub ? `${main} (${sub})` : main
      return gender ? `${base} ${gender}` : base
    }
    const header = [
      t('patchList.col.number', 'No.'),
      t('patchList.col.fromDevice', 'From device'),
      t('patchList.col.fromPort', 'From port'),
      t('patchList.col.toDevice', 'To device'),
      t('patchList.col.toPort', 'To port'),
      t('export.bom.csv.type', 'Type'),
      t('export.bom.csv.lengthM', 'Length (m)'),
      t('patchList.col.layer', 'Layer'),
      t('patchList.col.multicore', 'Multicore'),
      t('patchList.col.fibre', 'Fibre'),
      t('patchList.col.color', 'Colour'),
      t('patchList.col.cableName', 'Cable name'),
      t('patchList.col.notes', 'Notes'),
    ]
    const data = filtered.map((r) => [
      r.cableNumber,
      r.fromDevice,
      fmtPort(r.fromPort, r.fromPortSub, r.fromGender),
      r.toDevice,
      fmtPort(r.toPort, r.toPortSub, r.toGender),
      r.type,
      r.length,
      r.layer,
      r.multicore,
      r.faser,
      r.color,
      r.cableName,
      r.notes,
    ])
    return { header, data }
  }

  const exportXlsx = async () => {
    const { header, data } = buildExportRows()
    // Lazy-load XLSX — keep ~500 KB out of the main bundle.
    const XLSX = await import('xlsx-js-style')
    const sheet = XLSX.utils.aoa_to_sheet([header, ...data])
    // Bold header row.
    for (let c = 0; c < header.length; c++) {
      const addr = XLSX.utils.encode_cell({ r: 0, c })
      const cell = sheet[addr]
      if (cell) cell.s = { font: { bold: true } }
    }
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, sheet, t('patchList.sheetName', 'Patch list'))
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    downloadBlob(
      buildExportFilenameWithSuffix(projectName || 'cable-planner', 'patchliste', 'xlsx'),
      buf,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
  }

  // #349 — Kabel-Etiketten als druckbarer A4-Bogen (2 Spalten). Pro Kabel
  // zwei Labels (beide Enden), jeweils mit Ziel-/Quell-Richtung, Typ, Länge
  // und Farb-Swatch. Nutzt die aktuell gefilterten Zeilen.
  const exportLabels = async () => {
    const hexToRgb = (hex: string): [number, number, number] => {
      const h = (hex || '#888888').replace('#', '')
      const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '8')
      return [parseInt(n.slice(0, 2), 16) || 136, parseInt(n.slice(2, 4), 16) || 136, parseInt(n.slice(4, 6), 16) || 136]
    }
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    const pageW = 210, pageH = 297, cols = 2, rowsPerPage = 9, mL = 8, mT = 10, gap = 3
    const lw = (pageW - 2 * mL - (cols - 1) * gap) / cols
    const lh = (pageH - 2 * mT - (rowsPerPage - 1) * gap) / rowsPerPage
    // Pro Kabel zwei Etiketten (beide Enden) plus ein QR-Code, der die
    // Kabel-Identitaet (Nummer/Name) + Strecke kodiert — ein Scan vor Ort
    // identifiziert das Kabel eindeutig. Beide Enden teilen denselben QR.
    const labels = filtered.flatMap((r) => {
      const numPrefix = r.cableNumber ? `${r.cableNumber} · ` : ''
      const title = `${numPrefix}${r.type}${r.cableName && r.cableName !== r.type ? ' · ' + r.cableName : ''}`
      const meta = r.length ? `${r.length} m` : ''
      const qrText = `${r.cableNumber || r.cableName || r.type} | ${r.fromDevice} ${r.fromPort} > ${r.toDevice} ${r.toPort}`
      return [
        { title, dest: `${r.fromDevice} · ${r.fromPort}  →  ${r.toDevice} · ${r.toPort}`, meta, color: r.color, qrText },
        { title, dest: `${r.toDevice} · ${r.toPort}  →  ${r.fromDevice} · ${r.fromPort}`, meta, color: r.color, qrText },
      ]
    })
    // QR-Data-URLs vorab erzeugen (toDataURL ist async). Fehlerhafte QR
    // werden uebersprungen — der Export bricht nie deshalb ab.
    const qrCache = new Map<string, string>()
    await Promise.all(
      [...new Set(labels.map((l) => l.qrText))].map(async (text) => {
        try {
          qrCache.set(text, await QRCode.toDataURL(text, { margin: 0, width: 128 }))
        } catch {
          // ohne QR zeichnen
        }
      }),
    )
    const qrSize = Math.min(lh - 6, 16)
    const perPage = cols * rowsPerPage
    labels.forEach((lbl, i) => {
      const idx = i % perPage
      if (i > 0 && idx === 0) doc.addPage()
      const col = idx % cols
      const row = Math.floor(idx / cols)
      const x = mL + col * (lw + gap)
      const y = mT + row * (lh + gap)
      doc.setDrawColor(190)
      doc.roundedRect(x, y, lw, lh, 1.5, 1.5)
      const [cr, cg, cb] = hexToRgb(lbl.color)
      doc.setFillColor(cr, cg, cb)
      doc.rect(x + 1.5, y + 1.5, 3, lh - 3, 'F')
      const qr = qrCache.get(lbl.qrText)
      if (qr) doc.addImage(qr, 'PNG', x + lw - qrSize - 2.5, y + (lh - qrSize) / 2, qrSize, qrSize)
      doc.setTextColor(20)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9)
      doc.text(sanitizeForPdf(lbl.title).slice(0, qr ? 34 : 42), x + 7, y + 7)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.text(sanitizeForPdf(lbl.dest).slice(0, qr ? 48 : 64), x + 7, y + 14)
      doc.setTextColor(110)
      doc.setFontSize(7)
      doc.text(lbl.meta, x + 7, y + lh - 3)
    })
    downloadBlob(
      buildExportFilenameWithSuffix(projectName || 'cable-planner', 'etiketten', 'pdf'),
      markFreePdf(doc).output('blob'),
      'application/pdf',
    )
  }

  const planBlaetter = () => {
    const pdf = verkabelungsPdf(useProjectStore.getState().project, {
      von: t('patchSheets.source', 'Source'),
      nach: t('patchSheets.target', 'Destination'),
      kabel: t('patchSheets.cable', 'Cable'),
      seite: t('patchSheets.page', 'Page'),
      blatt: t('patchSheets.title', 'Wiring sheet'),
    })
    if (!pdf) {
      void infoDialog(t('patchSheets.missing', 'Check the plan for cables with missing devices before exporting.'))
      return
    }
    downloadBlob(buildExportFilenameWithSuffix(projectName, 'verkabelung', 'pdf'), pdf.output('blob'), 'application/pdf')
  }

  const exportCsv = () => {
    const { header, data } = buildExportRows()
    const escape = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`
    const lines = [
      header.join(';'),
      ...data.map((row) => row.map(escape).join(';')),
    ]
    downloadBlob(
      // v7.9.116 — Einheitlicher Stempel.
      buildExportFilenameWithSuffix(projectName || 'cable-planner', 'patchliste', 'csv'),
      '﻿' + lines.join('\r\n'),
      'text/csv;charset=utf-8',
    )
  }

  // #349 — Label-Drucker-CSV: serieller Import in Brother P-touch Editor,
  // Dymo Connect/Stamps oder generische Etiketten-Software. Pro Kabel ZWEI
  // Zeilen (beide Enden), damit jedes Kabelende ein eigenes Etikett bekommt.
  // ASCII-sicher via sanitizeForPdf, weil viele Drucker-Tools UTF-8 nur
  // halbherzig importieren. Trenner/Spalten je Ziel-Format.
  const exportLabelCsv = (format: LabelCsvFormat) => {
    // Ein "Etikett" = ein Kabelende. label1 = grosse Zeile (Nummer/Typ),
    // label2 = Strecke aus Sicht dieses Endes, meta = Laenge.
    // #410 — Geschlecht ASCII-tauglich (♂/♀ wuerde sanitizeForPdf strippen).
    const g = (sym: string) => (sym === '♂' ? ' (M)' : sym === '♀' ? ' (F)' : '')
    const labelRows: LabelRow[] = filtered.flatMap((r) => {
      const num = r.cableNumber || r.cableName || r.type
      const meta = r.length ? `${r.length} m` : ''
      const fromEnd = `${r.fromDevice} ${r.fromPort}${g(r.fromGender)}`
      const toEnd = `${r.toDevice} ${r.toPort}${g(r.toGender)}`
      return [
        { label1: num, label2: `${fromEnd} -> ${toEnd}`, meta, color: r.color },
        { label1: num, label2: `${toEnd} -> ${fromEnd}`, meta, color: r.color },
      ]
    })
    const file = buildLabelCsv(labelRows, format)
    downloadBlob(
      buildExportFilenameWithSuffix(projectName || 'cable-planner', `etiketten-${format}`, file.ext),
      file.body,
      file.mime,
    )
  }

  // Bedarf 37 — EINE Kanalliste, FUENF Sichten.
  //
  // Hier stand bis dahin genau EINE CSV: die Eingangsliste aus `#353`, im
  // Dialog gebaut und nur fuer einen Leser richtig. Die Bedarfs-Datenbank sagt
  // woertlich, was der naechste Schritt ist: „Next step is PROJECTIONS of one
  // dataset, NOT MORE FIELDS: band view, venue view (port), monitor-mix view,
  // stage view, console view." Die Ableitung liegt deshalb jetzt in
  // `lib/channelList.ts` und nicht mehr in diesem Dialog — sie hat fuenf Leser
  // und gehoert keinem davon.

  // BEDARF 110 — das Blatt, das beide Haelften benannt nebeneinander stellt.
  // Der Beleg sagt „a rider needs both": der Stagebox-Eingang gehoert dem
  // Haus und steht in der Pult-Datei, das Mikrofon gehoert der Band und steht
  // in keiner. Wer eine geerbte Tabelle hat, in der beides in einer Spalte
  // stand, sieht hier, welche Angabe von wem nachzutragen ist.
  const exportChannelView = (view: ChannelViewId | 'owner') => {
    const table =
      view === 'owner'
        ? channelOwnerTable(channels)
        : view === 'band'
        ? bandView(channels)
        : view === 'venue'
          ? venueView(channels)
          : view === 'stage'
            ? stageView(channels)
            : view === 'console'
              ? consoleView(channels)
              : monitorView(monitors)
    downloadBlob(
      buildExportFilenameWithSuffix(projectName || 'cable-planner', `kanalliste-${view}`, 'csv'),
      csvFromTable(table),
      'text/csv;charset=utf-8',
    )
  }

  return (
    <ModalShell
      open={open}
      onClose={close}
      title={t('patchList.title', 'Patch list')}
      titleIcon={<Icon icon={CableIcon} size="sm" />}
      maxWidth="5xl"
      draggableKey="cable-planner:modal-pos:patchlist"
      scrollBody={false}
      footer={
        // Der Hinweis wurde neben den vielen Knoepfen auf eine schmale Spalte
        // gequetscht. Jetzt bricht die Zeile um: Hinweis oben, Knoepfe darunter.
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelHint
            className="min-w-[16rem] flex-1 basis-full text-cp-xs text-cp-text-muted"
            text={t(
              'patchList.footerHint',
              'Each cable as its own row, sorted for patching order on set. CSV export for Excel/print contains the currently filtered rows.',
            )}
          />
          <div className="flex flex-wrap gap-1">
            <button type="button" disabled={!cables.length} onClick={planBlaetter}
              className="bg-cp-surface-3 px-2 py-1 text-cp-xs hover:bg-cp-surface-4 disabled:opacity-40">
              {t('patchSheets.export', 'All wiring sheets (PDF)')}
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 bg-cp-ok text-white px-3 py-1 text-cp-xs hover:brightness-110 disabled:opacity-50"
            >
              <Icon icon={Download} size="xs" />
              {t('patchList.exportCsv', 'Export CSV')}
            </button>
            <button
              type="button"
              onClick={() => void exportXlsx()}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 bg-cp-ok text-white px-3 py-1 text-cp-xs hover:brightness-110 disabled:opacity-50"
            >
              <Icon icon={Download} size="xs" />
              {t('patchList.exportXlsx', 'Export XLSX')}
            </button>
            <button
              type="button"
              onClick={() => void exportLabels()}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 bg-cp-accent text-cp-accent-text px-3 py-1 text-cp-xs hover:bg-cp-accent-hover disabled:opacity-50"
            >
              <Icon icon={Tag} size="xs" />
              {t('patchList.exportLabels', 'Labels + QR (PDF)')}
            </button>
            {/* #349 — Label-Drucker-CSV: Format waehlen, dann exportieren. */}
            <select
              value={labelCsvFormat}
              onChange={(e) => setLabelCsvFormat(e.target.value as LabelCsvFormat)}
              title={t('patchList.labelCsvFormat', 'Label-printer format')}
              className="border border-cp-border bg-cp-surface-3 px-1 py-1 text-cp-xs"
            >
              <option value="generic">{t('patchList.labelCsv.generic', 'Generic (CSV)')}</option>
              <option value="brother">{t('patchList.labelCsv.brother', 'Brother P-touch (TXT)')}</option>
              <option value="dymo">{t('patchList.labelCsv.dymo', 'Dymo (CSV)')}</option>
            </select>
            <button
              type="button"
              onClick={() => exportLabelCsv(labelCsvFormat)}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1 bg-cp-accent text-cp-accent-text px-3 py-1 text-cp-xs hover:bg-cp-accent-hover disabled:opacity-50"
            >
              <Icon icon={Tag} size="xs" />
              {t('patchList.exportLabelCsv', 'Label CSV')}
            </button>
            {/* Bedarf 37 — die fuenf Sichten auf dieselbe Kanalliste. Sichtbar,
                sobald es Audio-Kanaele gibt; die Monitor-Sicht zusaetzlich nur,
                wenn es Monitor-Wege gibt — ein leeres Blatt anzubieten waere
                ein Versprechen ohne Inhalt. */}
            {channels.length > 0 && (
              <>
                <select
                  value={channelView}
                  onChange={(e) => setChannelView(e.target.value as ChannelViewId | 'owner')}
                  title={t('channelList.view', 'View of the channel list')}
                  aria-label={t('channelList.view', 'View of the channel list')}
                  className="border border-cp-border bg-cp-surface-3 px-1 py-1 text-cp-xs"
                >
                  <option value="band">{t('channelList.view.band', 'Band (rider)')}</option>
                  <option value="venue">{t('channelList.view.venue', 'Venue (patch)')}</option>
                  <option value="stage">{t('channelList.view.stage', 'Stage (position)')}</option>
                  <option value="console">{t('channelList.view.console', 'Console (names)')}</option>
                  {monitors.length > 0 && (
                    <option value="monitor">{t('channelList.view.monitor', 'Monitor paths')}</option>
                  )}
                  {/* BEDARF 110 — wem welche Spalte gehört. */}
                  <option value="owner">{t('channelList.view.owner', 'Venue / band (who owns what)')}</option>
                </select>
                <button
                  type="button"
                  onClick={() => exportChannelView(channelView)}
                  title={t(
                    'channelList.exportHint',
                    'The same channel list, cut for this reader. The monitor view shows paths, not mix contents \u2014 the plan does not know those.',
                  )}
                  className="inline-flex items-center gap-1 bg-cp-accent text-cp-accent-text px-3 py-1 text-cp-xs hover:bg-cp-accent-hover"
                >
                  <Icon icon={SlidersHorizontal} size="xs" />
                  {t('channelList.export', 'Channel list')}
                </button>
                {/* BEDARF 92 — die Kanalliste aus der Datei lesen, die das
                    Pult ohnehin schreibt. Ein LESER, kein Schreiber: hier
                    geht nichts ans Pult zurück. Der zweite Import ist der
                    eigentliche Nutzen — er ist die Änderungsliste aus der
                    Probe, die heute nur im Kopf von jemandem existiert. */}
                <label
                  className="inline-flex cursor-pointer items-center gap-1 border border-cp-border px-3 py-1 text-cp-xs text-cp-text-secondary hover:text-cp-text"
                  title={t(
                    'scene.importHint',
                    'Read the console scene file (X32/M32/WING). This application writes nothing back to the console.',
                  )}
                >
                  <Icon icon={SlidersHorizontal} size="xs" />
                  {t('scene.import', 'Read scene file')}
                  <input
                    type="file"
                    accept={acceptFuerGeraet('.scn,.txt,.snap,.shw')}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      // Das Feld wird geleert, damit dieselbe Datei zweimal
                      // gewählt werden kann — genau das braucht der Vergleich,
                      // wenn jemand nach der Probe neu exportiert und die Datei
                      // gleich heisst.
                      e.target.value = ''
                      if (f) void ladeSzene(f)
                    }}
                  />
                </label>
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="flex h-full flex-col">
        {/* BEDARF 110/111/113 — was an den Kanal-Identitäten nicht stimmt.
            Steht ÜBER allem anderen, weil jeder der drei Befunde erst
            auffällt, wenn das Blatt schon gedruckt ist: der Kanal ohne
            Haus-Port, die Nummer, die als Name auftritt, und zwei Kanäle auf
            derselben Buchse. */}
        {identitaetsBefunde.length > 0 && (
          <ul className="mb-2 flex flex-col gap-1 text-cp-xs">
            {identitaetsBefunde.map((f, i) => (
              <li key={`${f.kind}-${i}`} className="text-amber-300/90">
                <strong>{t(`channelIdentity.finding.${f.kind}`, CHANNEL_IDENTITY_LABEL[f.kind])}</strong> — {satzText(f.satz, t)}
                {f.channels.length > 0 && (
                  <span className="text-cp-text-muted"> (Ch {f.channels.join(', ')})</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {/* BEDARF 92 — was aus der Szenendatei gelesen wurde, und was sich
            seit dem ersten Import geändert hat. Steht ÜBER der Kabelliste und
            nicht in einem eigenen Dialog: der Vergleich beantwortet die Frage
            „was hat sich in der Probe geändert", und die stellt sich genau
            hier, mit der Liste daneben. */}
        {szeneAktuell && (
          <div className="mb-2 border border-cp-border-muted bg-cp-surface-2 p-2 text-cp-xs">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="font-medium text-cp-text">
                {t('scene.title', 'Console scene file')}
              </span>
              <span className="text-cp-text-secondary">
                {t(`scene.format.${szeneAktuell.format}`, SCENE_FORMAT_LABEL[szeneAktuell.format])} ·{' '}
                {t('scene.channelCount', '{n} channels').replace(
                  '{n}',
                  String(szeneAktuell.channels.length),
                )}
              </span>
              {/* Eine Datei, aus der die Hälfte nicht gelesen wurde, sieht
                  sonst aus wie ein Pult mit wenigen Kanälen. */}
              {szeneAktuell.unreadable > 0 && (
                <span className="text-amber-300/90">
                  {t('scene.unreadable', '{n} lines not readable').replace(
                    '{n}',
                    String(szeneAktuell.unreadable),
                  )}
                </span>
              )}
              <select
                value={szeneMode}
                onChange={(e) => setSzeneMode(e.target.value as MatchMode)}
                aria-label={t('scene.matchMode', 'Match to the plan')}
                className="border border-cp-border bg-cp-surface-3 px-1 py-0.5"
              >
                <option value="by-name">{t('scene.byName', 'by name')}</option>
                <option value="by-number">
                  {t('scene.byNumber', 'by channel number (only if it holds)')}
                </option>
              </select>
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    buildExportFilenameWithSuffix(projectName, 'pult-kanaele', 'csv'),
                    csvFromTable(sceneTable(szeneAktuell)),
                    'text/csv',
                  )
                }
                className="border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text"
              >
                {t('scene.exportList', 'Channels')}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadBlob(
                    buildExportFilenameWithSuffix(projectName, 'pult-zuordnung', 'csv'),
                    csvFromTable(matchTable(szeneMatches)),
                    'text/csv',
                  )
                }
                className="border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text"
              >
                {t('scene.exportMatch', 'Match')}
              </button>
              {szeneDiff.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      buildExportFilenameWithSuffix(projectName, 'pult-aenderungen', 'csv'),
                      csvFromTable(sceneDiffTable(szeneDiff)),
                      'text/csv',
                    )
                  }
                  className="border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text"
                >
                  {t('scene.exportDiff', 'Changes')}
                </button>
              )}
            </div>
            {/* Zwei Stände liegen vor, aber nichts hat sich geändert: das ist
                eine Aussage und wird gesagt. Ein leerer Block läse sich als
                „noch nicht verglichen". */}
            {szeneB && szeneDiff.length === 0 && (
              <p className="text-cp-text-secondary">
                {t(
                  'scene.noChange',
                  'Nothing changed in the channel names between the two states.',
                )}
              </p>
            )}
            {szeneDiff.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {szeneDiff.map((d) => (
                  <li key={`${d.ch}-${d.kind}`}>
                    <span className="tabular-nums text-cp-text-faint">Ch {d.ch}</span>{' '}
                    <span className="text-amber-300/90">{t(`scene.diff.${d.kind}`, SCENE_DIFF_LABEL[d.kind])}</span>{' '}
                    {d.kind === 'recolored'
                      ? `${d.beforeColor ?? '—'} → ${d.afterColor ?? '—'}`
                      : `${d.before || '—'} → ${d.after || '—'}`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="flex items-center gap-2 border-b border-cp-border-muted py-2">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t('patchList.searchPlaceholder', 'Search (device, port, type, colour, note …)')}
            aria-label={t('patchList.searchPlaceholder', 'Search (device, port, type, colour, note …)')}
            className="flex-1 border border-cp-border bg-cp-surface-3 px-2 py-1 text-cp-xs"
          />
          {layers.length > 0 && (
            <select
              value={layerFilter}
              onChange={(e) => setLayerFilter(e.target.value)}
              title={t('patchList.layerFilter', 'Filter by layer/discipline')}
              className="border border-cp-border bg-cp-surface-3 px-2 py-1 text-cp-xs"
            >
              <option value="">{t('patchList.allLayers', 'All layers')}</option>
              {layers.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          )}
          <span className="text-cp-xs text-cp-text-muted">
            {filtered.length} / {rows.length}
          </span>
        </div>
        <div className="flex-1 overflow-auto">
          <table className="w-full text-cp-xs">
            <thead className="sticky top-0 bg-cp-surface-3 text-cp-text-muted">
              <tr>
                {[
                  { k: 'number' as const, label: t('patchList.col.number', 'No.') },
                  { k: 'fromDevice' as const, label: t('patchList.col.fromDevice', 'From device') },
                  { k: 'fromDevice' as const, label: t('patchList.col.port', 'Port') },
                  { k: 'toDevice' as const, label: t('patchList.col.toDevice', 'To device') },
                  { k: 'toDevice' as const, label: t('patchList.col.port', 'Port') },
                  { k: 'type' as const, label: t('export.bom.csv.type', 'Type') },
                  { k: 'length' as const, label: t('export.bom.csv.lengthM', 'Length (m)') },
                  { k: 'color' as const, label: t('patchList.col.color', 'Colour') },
                  ...(hatFasern
                    ? [{ k: 'number' as const, label: t('patchList.col.fibre', 'Fibre') }]
                    : []),
                ].map((col, i) => (
                  <th
                    key={`${col.k}-${i}`}
                    className="cursor-pointer px-2 py-1 text-left hover:text-cp-text-bright"
                    onClick={() => setSortKey(col.k)}
                  >
                    {col.label}
                    {sortKey === col.k && <Icon icon={ChevronUp} size={11} className="ml-1 inline" />}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.cableId} className="border-t border-cp-border-muted hover:bg-cp-surface-1">
                  <td className="px-2 py-1 font-mono text-cp-xs text-cp-accent">{r.cableNumber}</td>
                  <td className="px-2 py-1 font-medium text-cp-text">{r.fromDevice}</td>
                  <td className="px-2 py-1 text-cp-text-secondary">
                    {r.fromPort}
                    {r.fromPortSub && (
                      <div className="text-cp-xs text-cp-text-muted">{r.fromPortSub}</div>
                    )}
                  </td>
                  <td className="px-2 py-1 font-medium text-cp-text">{r.toDevice}</td>
                  <td className="px-2 py-1 text-cp-text-secondary">
                    {r.toPort}
                    {r.toPortSub && (
                      <div className="text-cp-xs text-cp-text-muted">{r.toPortSub}</div>
                    )}
                  </td>
                  <td className="px-2 py-1 text-cp-text-secondary">{r.type}</td>
                  <td className="px-2 py-1 text-right text-cp-text-secondary">{r.length}</td>
                  <td className="px-2 py-1">
                    <span
                      className="inline-block h-3 w-8"
                      style={{ background: r.color }}
                      title={r.color}
                    />
                  </td>
                  {hatFasern && (
                    <td className="px-2 py-1 font-mono text-cp-text-secondary">{r.faser}</td>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={hatFasern ? 9 : 8}
                    className="px-2 py-8 text-center text-cp-xs text-[var(--cp-text-faint)]"
                  >
                    {rows.length === 0
                      ? t(
                          'patchList.empty.noCables',
                          'This project has no cables yet. Connect devices on the canvas to build a patch list.',
                        )
                      : t('patchList.empty.noMatch', 'No cables match the filter.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ModalShell>
  )
}
