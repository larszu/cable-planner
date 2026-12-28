import { markFreePdf } from '../../lib/freePdfWatermark'
import { useMemo, useState } from 'react'
import { bomSchluessel } from '../../lib/kabelEnden'
import { Package, AlertTriangle, ArrowRight, Check } from 'lucide-react'
import { Icon } from '../shared/Icon'
import { ModalShell } from '../shared/ModalShell'
import jsPDF from 'jspdf'
import { sanitizeForPdf } from '../../lib/sanitizeForPdf'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import type { Cable } from '../../types/cable'
import { rowSplit, shortfallLabel, splitLabel } from '../../lib/cableSplit'
import type { SplitResult, StockShortfall } from '../../lib/cableSplit'
import { downloadBlob } from '../../lib/downloadBlob'
import { buildExportFilenameWithSuffix } from '../../lib/exportFilename'
import {
  formatDeviceAtLocation,
  locationNameForEquipment,
} from '../../lib/equipmentLocation'
import { format, useTranslation } from '../../lib/i18n'
import { steckerStueckliste, type SteckerStuecklistenZeile } from '../../lib/steckerKatalog'
import { ausstattungsStueckliste } from '../../lib/kabelAusstattung'
import { ausstattungsArtText } from '../../lib/kabelAusstattungText'

export interface CableBomDialogProps {
  open: boolean
  onClose: () => void
}

interface BomRow {
  key: string
  type: string
  length: number
  built: number
  planned: number
  diff: number
  sample?: Cable
  /** v7.9.117 — Verknuepfter Rentman-Equipment-Name (falls verknuepft).
   *  Macht den Abgleich gegen Rentman sauber, weil Rentman Kabel oft
   *  unter ganz anderem Namen fuehrt als der Cable-Planner-Type. */
  rentmanName?: string
  rentmanId?: string
  /** #292 — Sample-Pfade dieses Buckets ("Cam1@Bühne → Mischer@FOH").
   *  Bis zu 3 sichtbar in der Spalte, der Rest als Tooltip. */
  paths: string[]
  /** #875 — die Stueckelung EINES Laufs in die hinterlegten Lagerlaengen.
   *  Fehlt sie, gibt es fuer diesen Typ keine Lagerlaengen — und dann wird
   *  auch keine erfunden. */
  split?: SplitResult
  /** #875 — was der Bestand fuer ALLE Laeufe dieser Zeile nicht hergibt. */
  shortfall?: StockShortfall[]
}

// #1222 — Typ samt Steckern je Ende (lib/kabelEnden).
const keyOf = bomSchluessel

const parseKey = (key: string): { type: string; length: number } => {
  const [type, lenStr] = key.split('|')
  return { type, length: Number(lenStr) || 0 }
}

const fmtSignFixed = (n: number): string => (n > 0 ? `+${n}` : String(n))

/**
 * Dialog listing all built cables grouped by (type, length) alongside the
 * quantity planned in Rentman. The planned column is editable so users can
 * keep the list in sync manually even without a live Rentman link.
 */
export const CableBomDialog = ({ open, onClose }: CableBomDialogProps) => {
  const t = useTranslation()
  const project = useProjectStore((s) => s.project)
  const customLibrary = useProjectStore((s) => s.customLibrary)
  const updateMeta = useProjectStore((s) => s.updateProjectMetadata)
  // #252 — Rentman-Cable-Export aus dem BOM heraus oeffnen.
  const openRentmanCableExport = useUiStore((s) => s.openRentmanCableExport)
  const [draftPlan, setDraftPlan] = useState<Record<string, number> | null>(null)

  const rows: BomRow[] = useMemo(() => {
    if (!open) return []
    // #292 — Pro Bucket sammeln wir alle Kabel statt nur eines Samples
    // damit wir die Wege-Spalte ("Cam1@Bühne → Mischer@FOH") fuellen
    // koennen. Equipment + Location bleiben in Maps fuer O(1)-Lookups.
    const eqById = new Map(project.equipment.map((e) => [e.id, e]))
    const locations = project.locations ?? []
    const formatEndpoint = (eqId: string): string => {
      const eq = eqById.get(eqId)
      const locName = eq ? locationNameForEquipment(eq, locations) : undefined
      return formatDeviceAtLocation(eq?.name, locName)
    }
    const built = new Map<string, { count: number; sample: Cable; cables: Cable[] }>()
    // #363 — Multicore / Snake: alle Adern mit gleichem `multicoreName` sind
    // EIN physisches Kabel und zaehlen in der BOM als 1 (nicht als N Einzel-
    // kabel). Adern ohne multicoreName laufen unveraendert in die Typ|Laenge-
    // Gruppierung.
    const bundles = new Map<string, Cable[]>()
    for (const c of project.cables) {
      if (c.multicoreName) {
        const arr = bundles.get(c.multicoreName) ?? []
        arr.push(c)
        bundles.set(c.multicoreName, arr)
        continue
      }
      const k = c.isTieLine ? `${c.type} (Tie-Line)|${c.length}` : keyOf(c)
      const entry = built.get(k)
      if (entry) {
        entry.count += 1
        entry.cables.push(c)
      } else {
        built.set(k, { count: 1, sample: c, cables: [c] })
      }
    }
    for (const [name, strands] of bundles) {
      // Laenge = laengste Ader = physische Strecke des Strangs.
      const length = Math.max(0, ...strands.map((c) => c.length ?? 0))
      const safeName = name.replace(/\|/g, '/')
      const k = `Multicore: ${safeName} (${strands.length} Adern)|${length}`
      built.set(k, { count: 1, sample: strands[0], cables: strands })
    }
    const planned = draftPlan ?? project.metadata.rentmanCablePlan ?? {}
    const cableMap = project.metadata.rentmanCableMap ?? {}
    // v7.9.117 — Rentman-Equipment per ID nachschlagen via customLibrary.
    // Library haelt rentmanId + name pro Template, das ist die direkte
    // Quelle ohne weitere API-Anfrage.
    const rentmanNameById = new Map<string, string>()
    for (const tpl of customLibrary) {
      if (tpl.rentmanId) rentmanNameById.set(String(tpl.rentmanId), tpl.name)
    }
    const bestand = project.cableStock ?? []
    const keys = new Set<string>([...built.keys(), ...Object.keys(planned)])
    const list: BomRow[] = []
    for (const k of keys) {
      const bucket = built.get(k)
      const b = bucket?.count ?? 0
      const p = planned[k] ?? 0
      const parsed = parseKey(k)
      const mapping = cableMap[k]
      const rentmanId = mapping?.rentmanEquipmentId
      // #292 — Stabile, deduplizierte Pfad-Liste fuer diesen Bucket.
      const paths: string[] = bucket
        ? Array.from(
            new Set(
              bucket.cables.map(
                (c) => `${formatEndpoint(c.fromEquipmentId)} → ${formatEndpoint(c.toEquipmentId)}`,
              ),
            ),
          )
        : []
      // #875 — die Stueckelung. Sie haengt am ECHTEN Kabeltyp des Musters
      // und nicht am Schluessel dieser Zeile: der traegt bei Tie-Lines und
      // Multicores einen geschmueckten Namen („Multicore: Snake A (8 Adern)"),
      // und gegen den findet sich keine Lagerlaenge.
      const { split, shortfall } = rowSplit(bestand, bucket?.sample?.type, parsed.length, b)

      list.push({
        key: k,
        type: parsed.type,
        length: parsed.length,
        built: b,
        planned: p,
        diff: b - p,
        sample: bucket?.sample,
        rentmanId,
        rentmanName: rentmanId ? rentmanNameById.get(String(rentmanId)) : undefined,
        paths,
        split,
        ...(shortfall ? { shortfall } : {}),
      })
    }
    list.sort((a, b) =>
      a.type === b.type ? a.length - b.length : a.type.localeCompare(b.type),
    )
    return list
  }, [
    open,
    project.cables,
    project.equipment,
    project.locations,
    project.metadata.rentmanCablePlan,
    project.metadata.rentmanCableMap,
    project.cableStock,
    customLibrary,
    draftPlan,
  ])

  // #1181 — Kleinteile der gewaehlten Stecker. Leer, solange kein Kabelende
  // einen Stecker aus dem Katalog traegt; dann erscheint der Abschnitt nicht.
  const steckerTeile = useMemo(() => (open ? steckerStueckliste(project.cables) : []), [open, project.cables])
  const artLabel = (art: SteckerStuecklistenZeile['art']): string =>
    ({
      connector: t('stecker.art.connector', 'Connector'),
      contact: t('stecker.art.contact', 'Contact'),
      lock: t('stecker.art.lock', 'Lock'),
      seal: t('stecker.art.seal', 'Seal'),
      backshell: t('stecker.art.backshell', 'Backshell'),
      other: t('stecker.art.other', 'Other'),
    })[art]
  // #1180 — Ausstattung (Geflecht, Wellrohr, …) mit Laengen.
  const ausstattung = useMemo(() => (open ? ausstattungsStueckliste(project.cables) : []), [open, project.cables])
  const steckerSumme = steckerTeile.every((z) => z.summe !== undefined)
    ? steckerTeile.reduce((s, z) => s + (z.summe ?? 0), 0)
    : undefined

  // #875 — fuehrt dieses Projekt ueberhaupt Lagerlaengen? Danach richtet
  // sich, ob die Spalte ueberhaupt erscheint.
  const mitStueckelung = rows.some((r) => r.split)

  if (!open) return null

  const currentPlan = draftPlan ?? project.metadata.rentmanCablePlan ?? {}

  const setPlanned = (key: string, value: number) => {
    const next = { ...currentPlan, [key]: Math.max(0, value) }
    if (value <= 0) delete next[key]
    setDraftPlan(next)
  }

  const savePlan = () => {
    if (draftPlan) {
      updateMeta({ rentmanCablePlan: draftPlan })
      setDraftPlan(null)
    }
  }

  const discardPlan = () => setDraftPlan(null)

  const exportCsv = () => {
    // v7.9.117 — Rentman-Name als eigene Spalte fuer den Abgleich.
    // #292 — Wege als zusaetzliche Spalte. "|" als interner Separator,
    // damit das ";"-Feld-Trennzeichen nicht greift.
    const lines = [
      [
        t('export.bom.csv.type', 'Type'),
        t('export.bom.csv.rentmanName', 'Rentman name'),
        t('export.bom.csv.lengthM', 'Length (m)'),
        t('export.bom.csv.built', 'Installed'),
        t('export.bom.csv.totalM', 'Total (m)'),
        t('export.bom.csv.rentmanPlanned', 'Rentman planned'),
        t('export.bom.csv.diff', 'Difference'),
        // #875 — drei Spalten, die nur etwas sagen, wenn das Projekt
        // Lagerlaengen fuehrt. Sie stehen trotzdem immer da: eine CSV mit
        // wechselnder Spaltenzahl ist fuer jedes Blatt, das sie einliest,
        // eine zweite Datei. Am Bildschirm ist das anders — dort kostet
        // eine leere Spalte Platz, hier kostet sie nichts.
        t('export.bom.csv.split', 'Pieces'),
        t('export.bom.csv.couplers', 'Couplers'),
        t('export.bom.csv.short', 'Stock short'),
        t('export.bom.csv.paths', 'Paths'),
      ].join(';'),
    ]
    for (const r of rows) {
      lines.push(
        [
          r.type,
          r.rentmanName ?? '',
          String(r.length),
          String(r.built),
          String(Number((r.built * r.length).toFixed(1))),
          String(r.planned),
          fmtSignFixed(r.diff),
          r.split ? splitLabel(r.split) : '',
          r.split ? String(r.split.couplers * r.built) : '',
          r.shortfall ? shortfallLabel(r.shortfall) : '',
          `"${r.paths.join(' | ').replace(/"/g, '""')}"`,
        ].join(';'),
      )
    }
    // Schlusszeile: Gesamtlänge über alle Typen (Bestellmenge).
    lines.push(
      [
        t('bom.cable.total', 'Total'),
        '',
        '',
        String(rows.reduce((s, r) => s + r.built, 0)),
        String(Number(rows.reduce((s, r) => s + r.built * r.length, 0).toFixed(1))),
        '',
        '',
        '',
      ].join(';'),
    )
    // #1181 — die Kleinteile als eigener Block unter einer Leerzeile.
    if (steckerTeile.length > 0) {
      lines.push('')
      lines.push(
        [
          t('stecker.col.kind', 'Kind'),
          t('stecker.col.partNumber', 'Part number'),
          t('stecker.col.manufacturer', 'Manufacturer'),
          t('stecker.col.description', 'Description'),
          t('stecker.col.qty', 'Qty'),
          t('stecker.col.price', 'Unit price'),
          t('stecker.col.sum', 'Sum'),
        ].join(';'),
      )
      for (const z of steckerTeile) {
        lines.push(
          [
            artLabel(z.art),
            z.teilenummer,
            z.hersteller ?? '',
            `"${(z.beschreibung ?? '').replace(/"/g, '""')}"`,
            String(z.anzahl),
            z.preis !== undefined ? z.preis.toFixed(2) : '',
            z.summe !== undefined ? z.summe.toFixed(2) : '',
          ].join(';'),
        )
      }
    }
    // #1180 — Ausstattung als eigener Block.
    if (ausstattung.length > 0) {
      lines.push('')
      lines.push(
        [
          t('ausstattung.col.kind', 'Covering'),
          t('ausstattung.col.material', 'Material'),
          t('ausstattung.col.pieces', 'Pieces'),
          t('ausstattung.col.lengthM', 'Length (m)'),
          t('ausstattung.col.withoutLength', 'Without length'),
        ].join(';'),
      )
      for (const z of ausstattung) {
        lines.push(
          [ausstattungsArtText(z.art, t), `"${z.material.replace(/"/g, '""')}"`, String(z.stueck), String(z.laengeM), String(z.ohneLaenge)].join(';'),
        )
      }
    }
    downloadBlob(
      // v7.9.116 — Einheitlicher Stempel: YYYYMMDD_<name>_NNN_kabel-bom.csv
      buildExportFilenameWithSuffix(project.metadata.name || 'cable-planner', 'kabel-bom', 'csv'),
      '\ufeff' + lines.join('\r\n'),
      'text/csv;charset=utf-8',
    )
  }

  const exportPdf = () => {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
    const pageWidth = pdf.internal.pageSize.getWidth()
    const margin = 32
    pdf.setFontSize(14)
    pdf.setTextColor(15)
    pdf.text(sanitizeForPdf(t('export.bom.pdfHeading', 'Cable BOM')), margin, margin + 4)
    pdf.setFontSize(10)
    pdf.setTextColor(60)
    pdf.text(sanitizeForPdf(project.metadata.name || '-'), margin, margin + 22)
    pdf.setFontSize(8)
    pdf.text(sanitizeForPdf(new Date().toLocaleString()), pageWidth - margin, margin + 4, { align: 'right' })

    const colX = [margin, margin + 160, margin + 260, margin + 340, margin + 440]
    const headerY = margin + 46
    pdf.setFillColor(230, 230, 230)
    pdf.rect(margin, headerY - 10, pageWidth - margin * 2, 14, 'F')
    pdf.setTextColor(15)
    pdf.setFontSize(9)
    ;[
      t('export.bom.csv.type', 'Type'),
      t('export.bom.csv.lengthM', 'Length (m)'),
      t('export.bom.csv.built', 'Installed'),
      t('export.bom.col.rentman', 'Rentman'),
      t('export.bom.csv.diff', 'Difference'),
    ].forEach((h, i) => {
      pdf.text(sanitizeForPdf(h), colX[i] + 2, headerY)
    })

    let y = headerY + 14
    pdf.setFontSize(9)
    for (const r of rows) {
      if (y > pdf.internal.pageSize.getHeight() - margin) {
        pdf.addPage()
        y = margin
      }
      pdf.setTextColor(15)
      pdf.text(sanitizeForPdf(r.type), colX[0] + 2, y)
      pdf.text(sanitizeForPdf(String(r.length)), colX[1] + 2, y)
      pdf.text(sanitizeForPdf(String(r.built)), colX[2] + 2, y)
      pdf.text(sanitizeForPdf(String(r.planned)), colX[3] + 2, y)
      if (r.diff === 0) pdf.setTextColor(20, 120, 20)
      else if (r.diff > 0) pdf.setTextColor(180, 80, 20)
      else pdf.setTextColor(180, 20, 20)
      pdf.text(sanitizeForPdf(fmtSignFixed(r.diff)), colX[4] + 2, y)
      // v7.9.117 — Rentman-Name unter dem Typ damit die PDF den
      // Abgleich erlaubt. Zwei-Zeilen-Eintraege brauchen mehr Y-Vorschub.
      let nextY = y + 14
      if (r.rentmanName) {
        pdf.setFontSize(7)
        pdf.setTextColor(180, 90, 20)
        pdf.text(
          sanitizeForPdf(`R: ${r.rentmanName}`),
          colX[0] + 8,
          y + 9,
        )
        pdf.setFontSize(9)
        nextY = y + 22
      }
      // #875 — die Stueckelung als ZEILE unter dem Typ und nicht als sechste
      // Spalte: A4 hoch ist bei colX[4] = margin + 440 zu Ende, und eine
      // Spalte, die in den Rand laeuft, ist keine. Dieselbe Form wie der
      // Rentman-Name darueber.
      if (r.split) {
        const kupplungen = r.split.couplers * Math.max(1, r.built)
        const zeile = `S: ${splitLabel(r.split)}${kupplungen > 0 ? ` · ${kupplungen}×` : ''}${
          r.shortfall ? ` · ${shortfallLabel(r.shortfall)}` : ''
        }`
        pdf.setFontSize(7)
        pdf.setTextColor(r.shortfall ? 180 : 80, r.shortfall ? 120 : 80, 20)
        pdf.text(sanitizeForPdf(zeile), colX[0] + 8, nextY - 4)
        pdf.setFontSize(9)
        nextY += 10
      }
      pdf.setDrawColor(220)
      pdf.line(margin, nextY - 6, pageWidth - margin, nextY - 6)
      y = nextY
    }

    // v7.9.116 — Einheitlicher Stempel: YYYYMMDD_<name>_NNN_kabel-bom.pdf
    markFreePdf(pdf).save(buildExportFilenameWithSuffix(project.metadata.name || 'cable-planner', 'kabel-bom', 'pdf'))
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={t('bom.cable.title', 'Cable bill of materials')}
      maxWidth="4xl"
      draggableKey="cable-planner:modal-pos:cable-bom"
      scrollBody={false}
      footer={
        <div className="flex items-center justify-between text-cp-xs">
          <span className="text-cp-text-muted">
            {draftPlan
              ? t('bom.cable.draftPending', 'Unsaved changes to the Rentman plan.')
              : t('bom.cable.draftSaved', 'Rentman plan is saved in the project.')}
          </span>
          <div className="flex gap-2">
            {draftPlan && (
              <button
                type="button"
                onClick={discardPlan}
                className="bg-cp-surface-4 px-3 py-1 text-cp-xs hover:bg-cp-surface-5"
              >
                {t('bom.cable.discard', 'Discard')}
              </button>
            )}
            <button
              type="button"
              onClick={savePlan}
              disabled={!draftPlan}
              className="bg-cp-ok text-white px-3 py-1 text-cp-xs enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('bom.cable.savePlan', 'Save Rentman plan')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (draftPlan) {
                  updateMeta({ rentmanCablePlan: draftPlan })
                  setDraftPlan(null)
                }
                onClose()
                openRentmanCableExport()
              }}
              title={t('bom.cable.syncRentmanTitle', 'Closes this dialog and opens the Rentman cable export prefilled with the current buckets.')}
              className="inline-flex items-center gap-1.5 bg-orange-700 px-3 py-1 text-cp-xs font-semibold hover:bg-orange-600"
            >
              <Icon icon={Package} size="xs" />
              {t('bom.cable.syncRentman', 'Sync with Rentman')}
              <Icon icon={ArrowRight} size="xs" />
            </button>
          </div>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col -mx-4 -my-3">
        <div className="flex items-center gap-2 border-b border-cp-border-muted px-4 py-2 text-cp-xs text-cp-text-muted">
          <span>{t('bom.cable.groupedNote', 'Grouped by type & length.')}</span>
          <span>
            {t('bom.cable.builtCables', 'Built cables:')} <b className="text-cp-text-bright">{project.cables.length}</b>
          </span>
          {rows.some((r) => r.diff < 0) && (
            <span className="ml-2 inline-flex items-center gap-1 bg-red-900/50 px-2 py-0.5 font-semibold text-red-300">
              <Icon icon={AlertTriangle} size="xs" />
              {format(t('bom.cable.missingTypes', '{count} cable type(s) missing'), { count: rows.filter((r) => r.diff < 0).length })}
            </span>
          )}
          {rows.length > 0 && rows.every((r) => r.diff >= 0) && rows.some((r) => r.planned > 0) && (
            <span className="ml-2 inline-flex items-center gap-1 bg-emerald-900/50 px-2 py-0.5 font-semibold text-emerald-300">
              <Icon icon={Check} size="xs" />
              {t('bom.cable.allCovered', 'All planned quantities covered')}
            </span>
          )}
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="bg-cp-surface-4 px-2 py-1 text-cp-xs hover:bg-cp-surface-5"
            >
              {t('bom.cable.csv', 'CSV')}
            </button>
            <button
              type="button"
              onClick={exportPdf}
              className="bg-amber-700 px-2 py-1 text-cp-xs hover:bg-amber-600"
            >
              {t('bom.cable.pdf', 'PDF')}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4">
          <table className="w-full text-cp-xs">
            <thead className="sticky top-0 bg-cp-surface-3 text-cp-text-secondary">
              <tr>
                <th className="px-3 py-2 text-left">{t('bom.cable.col.type', 'Type')}</th>
                <th className="px-3 py-2 text-right">{t('bom.cable.col.length', 'Length (m)')}</th>
                <th className="px-3 py-2 text-right">{t('bom.cable.col.built', 'Built')}</th>
                <th className="px-3 py-2 text-right">{t('bom.cable.col.totalM', 'Total (m)')}</th>
                <th className="px-3 py-2 text-right">{t('bom.cable.col.planned', 'Rentman planned')}</th>
                <th className="px-3 py-2 text-right">{t('bom.cable.col.diff', 'Difference')}</th>
                {/* #875 — die Stueckelung in Lagerlaengen. Die Spalte steht
                    nur, wenn das Projekt Lagerlaengen fuehrt: eine leere
                    Spalte waere eine Frage, auf die das Werkzeug die Antwort
                    hat — niemand hat gesagt, welche Trommeln es gibt. */}
                {mitStueckelung && (
                  <th className="px-3 py-2 text-left">{t('bom.cable.col.split', 'Pieces')}</th>
                )}
                {/* #292 — Pfade dieses Buckets (Cam1@Bühne → Mischer@FOH). */}
                <th className="px-3 py-2 text-left">{t('bom.cable.col.paths', 'Paths')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td className="px-3 py-4 text-center text-cp-text-faint" colSpan={mitStueckelung ? 8 : 7}>
                    {t('bom.cable.noCables', 'No cables in the project.')}
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={r.key} className={`border-t border-cp-border-muted ${r.diff < 0 ? 'bg-red-950/30' : ''}`}>
                  <td className="px-3 py-1 align-top">
                    <div className="font-medium text-cp-text">
                      {r.type}
                      {r.sample && (
                        <span className="ml-1 text-cp-xs text-cp-text-muted">
                          ({r.sample.name})
                        </span>
                      )}
                    </div>
                    {/* v7.9.117 — Rentman-Name unter dem Typ. Macht den
                        Abgleich klar wenn Rentman das gleiche Kabel
                        unter anderem Namen fuehrt. */}
                    {r.rentmanName && (
                      <div className="mt-0.5 text-cp-xs text-orange-300/80">
                        <span
                          className="bg-orange-700/30 px-1 py-0 font-mono text-cp-xs text-orange-200"
                          title={t('bom.cable.rentmanLinkedTitle', 'Linked Rentman equipment name')}
                        >
                          R
                        </span>{' '}
                        {r.rentmanName}
                      </div>
                    )}
                    {!r.rentmanName && r.rentmanId && (
                      <div
                        className="mt-0.5 text-cp-xs text-cp-text-muted"
                        title={t('bom.cable.rentmanMissingTitle', 'Linked, but Rentman template not found locally')}
                      >
                        R #{r.rentmanId}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-1 text-right align-top font-mono">{r.length}</td>
                  <td className="px-3 py-1 text-right align-top font-mono">{r.built}</td>
                  {/* Gesamtlänge dieses Bucket = Stückzahl × Einzellänge — fürs
                      Bestellen nach Meter. */}
                  <td className="px-3 py-1 text-right align-top font-mono text-cp-text-secondary">
                    {Number((r.built * r.length).toFixed(1))}
                  </td>
                  <td className="px-3 py-1 text-right align-top">
                    <input
                      type="number"
                      min={0}
                      value={r.planned}
                      onChange={(e) => setPlanned(r.key, Number(e.target.value))}
                      className="w-16 border border-cp-border bg-cp-surface-3 px-1 py-0.5 text-right font-mono"
                    />
                  </td>
                  <td
                    className={`px-3 py-1 text-right align-top font-mono ${
                      r.diff === 0
                        ? 'text-emerald-400'
                        : r.diff > 0
                          ? 'text-amber-400'
                          : 'text-red-400'
                    }`}
                    title={
                      r.diff === 0
                        ? t('bom.cable.diff.zeroTitle', 'Built = planned')
                        : r.diff > 0
                          ? t('bom.cable.diff.posTitle', 'More built than planned')
                          : t('bom.cable.diff.negTitle', 'Fewer built than planned')
                    }
                  >
                    {fmtSignFixed(r.diff)}
                  </td>
                  {/* #875 — Stueckelung, Kupplungen, Fehlbestand. Der
                      Fehlbestand steht als ZAHL da („100 m: 5/3") und nicht
                      als Ampel: „rot" laesst offen, ob zwei Trommeln fehlen
                      oder zwanzig. */}
                  {mitStueckelung && (
                    <td className="px-3 py-1 align-top text-cp-xs">
                      {r.split ? (
                        <>
                          <div className="text-cp-text-secondary">{splitLabel(r.split)}</div>
                          {r.split.couplers > 0 && (
                            <div className="text-cp-text-muted">
                              {format(
                                t('bom.cable.couplers', 'Couplers per run: {n} · excess {m} m'),
                                { n: r.split.couplers, m: r.split.excessM },
                              )}
                            </div>
                          )}
                          {r.shortfall && (
                            <div className="text-amber-300">
                              {format(t('bom.cable.short', 'Stock short — {what}'), {
                                what: shortfallLabel(r.shortfall),
                              })}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-cp-text-dim">—</span>
                      )}
                    </td>
                  )}
                  {/* #292 — Wege-Spalte: max 3 Pfade sichtbar, alle weiteren
                      als Tooltip ("+N weitere"). */}
                  <td className="px-3 py-1 align-top text-cp-xs text-cp-text-secondary">
                    {r.paths.length === 0 ? (
                      <span className="text-cp-text-dim">—</span>
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        {r.paths.slice(0, 3).map((p, i) => (
                          <div key={i} className="font-mono text-cp-xs">
                            {p}
                          </div>
                        ))}
                        {r.paths.length > 3 && (
                          <div
                            className="cursor-help text-cp-xs text-cp-text-muted"
                            title={r.paths.slice(3).join('\n')}
                          >
                            {format(t('bom.cable.morePaths', '+{count} more'), { count: r.paths.length - 3 })}
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="sticky bottom-0 bg-cp-surface-3">
                <tr className="border-t-2 border-cp-border font-semibold text-cp-text-bright">
                  <td className="px-3 py-2 text-left" colSpan={2}>
                    {t('bom.cable.total', 'Total')}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {rows.reduce((s, r) => s + r.built, 0)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-emerald-300">
                    {Number(rows.reduce((s, r) => s + r.built * r.length, 0).toFixed(1))} m
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
          {ausstattung.length > 0 && (
            <div className="mt-4 mb-2">
              <div className="mb-1 font-semibold text-cp-text-secondary">
                {t('ausstattung.bomTitle', 'Coverings')}
              </div>
              <table className="w-full text-cp-xs">
                <thead className="bg-cp-surface-3 text-cp-text-secondary">
                  <tr>
                    <th className="px-3 py-1 text-left">{t('ausstattung.col.kind', 'Covering')}</th>
                    <th className="px-3 py-1 text-left">{t('ausstattung.col.material', 'Material')}</th>
                    <th className="px-3 py-1 text-right">{t('ausstattung.col.pieces', 'Pieces')}</th>
                    <th className="px-3 py-1 text-right">{t('ausstattung.col.lengthM', 'Length (m)')}</th>
                  </tr>
                </thead>
                <tbody>
                  {ausstattung.map((z) => (
                    <tr key={`${z.art}|${z.material}`} className="border-t border-cp-border-muted">
                      <td className="px-3 py-1">{ausstattungsArtText(z.art, t)}</td>
                      <td className="px-3 py-1 text-cp-text-muted">{z.material || '–'}</td>
                      <td className="px-3 py-1 text-right font-mono">{z.stueck}</td>
                      <td className="px-3 py-1 text-right font-mono">
                        {z.laengeM}
                        {z.ohneLaenge > 0 && (
                          <span className="ml-1 text-cp-warn" title={t('ausstattung.withoutLengthTitle', 'Pieces whose length cannot be determined: the cable has no length.')}>
                            {format(t('ausstattung.withoutLength', '+{count} without length'), { count: z.ohneLaenge })}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {steckerTeile.length > 0 && (
            <div className="mt-4 mb-2">
              <div className="mb-1 font-semibold text-cp-text-secondary">
                {t('stecker.bomTitle', 'Connector parts')}
              </div>
              <table className="w-full text-cp-xs">
                <thead className="bg-cp-surface-3 text-cp-text-secondary">
                  <tr>
                    <th className="px-3 py-1 text-left">{t('stecker.col.kind', 'Kind')}</th>
                    <th className="px-3 py-1 text-left">{t('stecker.col.partNumber', 'Part number')}</th>
                    <th className="px-3 py-1 text-left">{t('stecker.col.manufacturer', 'Manufacturer')}</th>
                    <th className="px-3 py-1 text-left">{t('stecker.col.description', 'Description')}</th>
                    <th className="px-3 py-1 text-right">{t('stecker.col.qty', 'Qty')}</th>
                    <th className="px-3 py-1 text-right">{t('stecker.col.sum', 'Sum')}</th>
                  </tr>
                </thead>
                <tbody>
                  {steckerTeile.map((z) => (
                    <tr key={`${z.hersteller}|${z.teilenummer}`} className="border-t border-cp-border-muted">
                      <td className="px-3 py-1">{artLabel(z.art)}</td>
                      <td className="px-3 py-1 font-mono">{z.teilenummer}</td>
                      <td className="px-3 py-1">{z.hersteller}</td>
                      <td className="px-3 py-1 text-cp-text-muted">{z.beschreibung}</td>
                      <td className="px-3 py-1 text-right font-mono">{z.anzahl}</td>
                      <td className="px-3 py-1 text-right font-mono">{z.summe !== undefined ? z.summe.toFixed(2) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-1 text-cp-text-muted">
                {steckerSumme !== undefined
                  ? format(t('stecker.bomTotal', 'Total for connector parts: {sum}'), { sum: steckerSumme.toFixed(2) })
                  : t('stecker.bomNoPrice', 'No total: not every part has a price.')}
              </div>
            </div>
          )}
        </div>

      </div>
    </ModalShell>
  )
}
