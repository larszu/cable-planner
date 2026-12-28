import { markFreePdf } from './freePdfWatermark'
import { mitAllenElementen } from './alleElementeRendern'
import { toJpeg, toPng } from 'html-to-image'
import jsPDF from 'jspdf'
import type { ProjectMetadata } from '../types/project'
import type { DocumentStamp } from './documentStamp'
import { composeExportBackground, type ExportBgVariant } from './exportBackground'
import { pdfText } from './pdfHelpers'
import { hexToRgb, drawVectorBackground } from './pdfBackground'
import { buildExportFilename, buildExportFilenameWithSuffix } from './exportFilename'
import { format, tr, translate } from './i18n'
import { useUiStore } from '../store/uiStore'
import { resolveTitleBlockScale, zoneGrid, zonesVisible, type SheetInfo } from './titleBlockScale'
import { titleBlockQr, titleBlockRows } from './titleBlockContent'

// Helper: aus composed-Background-Optionen den Grid-Hex extrahieren.
// composeExportBackground hat keinen public `gridColor` Output (nur
// CSS-zusammengebaut), daher rekonstruieren wir hier den Wert via
// derselben Default-Logik wie in exportBackground.ts.
const extractGridColor = (
  _composed: unknown,
  options?: { backgroundTheme?: 'dark' | 'light'; customPalette?: { gridColor: string } | null },
): string => {
  if (options?.customPalette?.gridColor) return options.customPalette.gridColor
  return (options?.backgroundTheme ?? 'dark') === 'light' ? '#94a3b8' : '#64748b'
}

export interface ExportPdfOptions {
  backgroundTheme?: 'dark' | 'light'
  /** v7.7.1 — Canvas grid variant from the UI store. Defaults to 'dots'. */
  bgVariant?: ExportBgVariant
  /** Grid step in CSS pixels (UI default = 10). */
  gridSize?: number
  /** Pattern opacity 0..1 (UI default = 0.5). */
  bgOpacity?: number
  /** Custom palette overrides from Settings → Canvas-Hintergrund. */
  customPalette?: { canvasBg: string; gridColor: string } | null
  /** v7.9.61 — Optional Progress-Callback. Wird mit ('start'|'capture'|
   *  'tile'|'render'|'done', detail?) gerufen damit das UI Fortschritts-
   *  Indikatoren zeigen kann. */
  onProgress?: (phase: string, detail?: string) => void
  /**
   * Initiative 4 — Dokument-Stempel fuer den Titelblock. Ohne ihn zeigt der
   * Block nur `metadata.revision`, und das ist eine Behauptung: der Stempel
   * wird beim Festschreiben gesetzt und bleibt stehen, waehrend der Plan
   * weiterlaeuft. Mit Stempel steht dort, ob der Ausdruck noch dieser Stand
   * ist.
   */
  stamp?: DocumentStamp
  /**
   * #1189 — Beschriftung eines Ebenen-Blatts: Titel neben dem Projektnamen
   * und eine Legendenzeile darunter (Farbe, Ebene, Zahl der Wege).
   */
  blatt?: PdfBlatt
  /** #1189 — statt eines neuen Dokuments eine Seite an dieses anhaengen. */
  anhaengenAn?: jsPDF
  /** #1469 — nur diesen Ausschnitt (Flow-Koordinaten, z. B. eine Zone) ausgeben. */
  bereich?: { x: number; y: number; width: number; height: number }
  /** #1469 — Patchliste des Ausschnitts als eigene Seite hinter dem Plan. */
  patchZeilen?: string[][]
}

export interface PdfBlattLegende {
  label: string
  color: string
  count: number
}

export interface PdfBlatt {
  titel: string
  legende: PdfBlattLegende[]
}

const PT_TO_MM = 25.4 / 72

/** Randraster: Zahlen oben und unten, Buchstaben links und rechts, im Blattrand. */
const drawZoneGrid = (pdf: jsPDF, pageWidth: number, pageHeight: number, margin: number): void => {
  const { columns, rows } = zoneGrid(pageWidth * PT_TO_MM, pageHeight * PT_TO_MM)
  const tick = margin * 0.35
  pdf.setDrawColor(120)
  pdf.setLineWidth(0.4)
  pdf.setFontSize(Math.max(6, margin * 0.35))
  pdf.setTextColor(90)
  const w = pageWidth / columns.length
  columns.forEach((name, i) => {
    if (i > 0) {
      pdf.line(i * w, 0, i * w, tick)
      pdf.line(i * w, pageHeight - tick, i * w, pageHeight)
    }
    pdfText(pdf, name, (i + 0.5) * w, margin * 0.45, { align: 'center' })
    pdfText(pdf, name, (i + 0.5) * w, pageHeight - margin * 0.2, { align: 'center' })
  })
  const h = pageHeight / rows.length
  rows.forEach((name, i) => {
    if (i > 0) {
      pdf.line(0, i * h, tick, i * h)
      pdf.line(pageWidth - tick, i * h, pageWidth, i * h)
    }
    pdfText(pdf, name, margin * 0.3, (i + 0.5) * h, { align: 'center' })
    pdfText(pdf, name, pageWidth - margin * 0.3, (i + 0.5) * h, { align: 'center' })
  })
}

/**
 * Draw a DIN-like plan title block in the bottom-right corner. Returns the
 * total height used by the block so we can keep the drawing above it.
 */
const drawTitleBlock = (
  pdf: jsPDF,
  meta: ProjectMetadata,
  pageWidth: number,
  pageHeight: number,
  margin: number,
  stamp?: DocumentStamp,
  standQr?: string,
  k = 1,
  sheet?: SheetInfo,
): number => {
  const boxW = 300 * k
  const rowH = 14 * k
  const tb = meta.titleBlock
  const visibleRows = titleBlockRows(meta, stamp, sheet)
  const logoH = 36 * k
  const hasLogos = tb?.logos !== false && !!(meta.companyLogo || meta.clientLogo)
  // ADR-004 — der Stand-Code sitzt im Titelblock, weil er zum Blatt gehoert
  // und nicht zur Zeichnung. Quadratisch, so hoch wie die Zeilen daneben.
  const qrSize = standQr ? 54 * k : 0
  const boxH =
    Math.max(visibleRows.length * rowH, qrSize) + 8 * k + (hasLogos ? logoH + 6 * k : 0)
  const x = pageWidth - margin - boxW
  const y = pageHeight - margin - boxH

  pdf.setDrawColor(40)
  pdf.setLineWidth(0.6 * k)
  pdf.rect(x, y, boxW, boxH)

  if (standQr) {
    try {
      pdf.addImage(standQr, 'PNG', x + boxW - qrSize - 4 * k, y + boxH - qrSize - 4 * k, qrSize, qrSize)
    } catch {
      // Ein fehlgeschlagener QR darf den Plan-Export nicht kosten; die
      // Stand-Zeile im Block traegt dieselbe Information als Text.
    }
  }

  // Logos row at the top of the box.
  let rowY = y + 4 * k
  if (hasLogos) {
    const halfW = boxW / 2 - 4 * k
    try {
      if (meta.companyLogo) {
        pdf.addImage(meta.companyLogo, 'PNG', x + 4 * k, rowY, halfW, logoH, undefined, 'FAST')
      }
    } catch {
      // ignore logo decode errors
    }
    try {
      if (meta.clientLogo) {
        pdf.addImage(
          meta.clientLogo,
          'PNG',
          x + halfW + 8 * k,
          rowY,
          halfW,
          logoH,
          undefined,
          'FAST',
        )
      }
    } catch {
      // ignore
    }
    // horizontal separator under logos
    pdf.line(x, rowY + logoH + 2 * k, x + boxW, rowY + logoH + 2 * k)
    rowY += logoH + 6 * k
  }

  pdf.setFontSize(8 * k)
  for (const [label, value] of visibleRows) {
    pdf.setTextColor(100)
    pdfText(pdf, label, x + 4 * k, rowY + 10 * k)
    pdf.setTextColor(15)
    pdfText(pdf, value ?? '-', x + 85 * k, rowY + 10 * k, { maxWidth: boxW - 90 * k - qrSize })
    pdf.line(x, rowY + rowH, x + boxW, rowY + rowH)
    rowY += rowH
  }

  return boxH
}

export const exportCanvasToPdf = async (
  projectName: string,
  metadata?: ProjectMetadata,
  quality = 0.85,
  options?: ExportPdfOptions,
) => {
  const pdf = await buildCanvasPdf(metadata, quality, options)
  // v7.9.116 — Einheitlicher Filename-Stempel: YYYYMMDD_<name>_NNN.pdf
  markFreePdf(pdf).save(buildExportFilename(projectName, 'pdf'))
}

/**
 * Same as `exportCanvasToPdf` but returns the generated PDF as a `Uint8Array`
 * instead of triggering a download. Used to upload the PDF to external systems
 * (e.g. attach it to a Rentman project).
 */
export const exportCanvasToPdfBytes = async (
  metadata?: ProjectMetadata,
  quality = 0.85,
  options?: ExportPdfOptions,
): Promise<Uint8Array> => {
  const pdf = await buildCanvasPdf(metadata, quality, options)
  // jsPDF returns an ArrayBuffer when format is 'arraybuffer'.
  const buffer = markFreePdf(pdf).output('arraybuffer') as ArrayBuffer
  return new Uint8Array(buffer)
}

// Ausgaben lesen den Plan aus dem DOM: vorher alles zeichnen lassen.
const buildCanvasPdf: typeof buildCanvasPdfAusschnitt = (...args) =>
  mitAllenElementen(() => buildCanvasPdfAusschnitt(...args))

const buildCanvasPdfAusschnitt = async (
  metadata?: ProjectMetadata,
  quality = 0.85,
  options?: ExportPdfOptions,
): Promise<jsPDF> => {
  const canvasEl = document.getElementById('cable-planner-canvas')
  if (!canvasEl) {
    throw new Error('Canvas not found')
  }

  const viewportEl = canvasEl.querySelector('.react-flow__viewport') as HTMLElement | null
  if (!viewportEl) {
    throw new Error('ReactFlow viewport not found')
  }

  // Compute the bounding box of ALL nodes in flow-coordinates (not the current
  // visible viewport). Each `.react-flow__node` is absolutely positioned via
  // `transform: translate(x, y)` relative to the viewport at scale 1; the
  // node's own `offsetWidth`/`offsetHeight` is unaffected by the viewport
  // zoom. We parse each node's translation directly so we don't depend on the
  // current zoom level.
  const nodeEls = Array.from(
    viewportEl.querySelectorAll<HTMLElement>('.react-flow__node'),
  )
  if (nodeEls.length === 0) {
    throw new Error(
      translate(
        useUiStore.getState().language,
        'export.pdf.errNoDevices',
        'No devices to export',
      ),
    )
  }

  const parseTranslate = (el: HTMLElement): { x: number; y: number } => {
    // Prefer the matrix from getComputedStyle so we cover translate / translate3d / matrix.
    const transform = getComputedStyle(el).transform
    if (transform && transform !== 'none') {
      const match = /matrix.*\((.+)\)/.exec(transform)
      if (match) {
        const parts = match[1].split(',').map((value) => parseFloat(value.trim()))
        if (parts.length === 6) return { x: parts[4], y: parts[5] }
        if (parts.length === 16) return { x: parts[12], y: parts[13] }
      }
    }
    return { x: 0, y: 0 }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of nodeEls) {
    const { x, y } = parseTranslate(node)
    const w = node.offsetWidth
    const h = node.offsetHeight
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x + w > maxX) maxX = x + w
    if (y + h > maxY) maxY = y + h
  }

  // Also include every edge path (cables) and edge label so cables that
  // travel outside the node bounding box — e.g. with manually placed
  // waypoints or wireless edges that loop around — are guaranteed to fit
  // inside the exported page.
  //
  // Edge SVG paths use flow coordinates (the parent viewport transform sets
  // the on-screen scale, so `getBBox()` returns untransformed flow-space
  // values regardless of the user's current zoom).
  const edgePathEls = viewportEl.querySelectorAll<SVGGraphicsElement>(
    '.react-flow__edge .react-flow__edge-path, .react-flow__edge path',
  )
  for (const path of edgePathEls) {
    try {
      const bb = path.getBBox()
      if (bb.width === 0 && bb.height === 0) continue
      if (bb.x < minX) minX = bb.x
      if (bb.y < minY) minY = bb.y
      if (bb.x + bb.width > maxX) maxX = bb.x + bb.width
      if (bb.y + bb.height > maxY) maxY = bb.y + bb.height
    } catch {
      // getBBox throws on detached/zero-size elements — ignore.
    }
  }

  // Edge labels are absolutely positioned via translate() in flow-space.
  const edgeLabelEls = Array.from(
    viewportEl.querySelectorAll<HTMLElement>('.react-flow__edge-textwrapper, .react-flow__edge-label'),
  )
  for (const label of edgeLabelEls) {
    const { x, y } = parseTranslate(label)
    const w = label.offsetWidth
    const h = label.offsetHeight
    // Labels are typically centered on (x, y) — extend by half each direction.
    const lx = x - w / 2
    const ly = y - h / 2
    if (lx < minX) minX = lx
    if (ly < minY) minY = ly
    if (lx + w > maxX) maxX = lx + w
    if (ly + h > maxY) maxY = ly + h
  }

  if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) {
    throw new Error(
      translate(
        useUiStore.getState().language,
        'export.errMeasureCanvas',
        'Could not measure the canvas content',
      ),
    )
  }

  // v7.7.1 — padding bumped to 200 px so the exported file shows
  // generous margin AROUND the content, making the grid pattern look
  // like an extension of the live canvas instead of a tight crop.
  if (options?.bereich) {
    minX = options.bereich.x
    minY = options.bereich.y
    maxX = options.bereich.x + options.bereich.width
    maxY = options.bereich.y + options.bereich.height
  }
  const padding = options?.bereich ? 24 : 200
  const contentX = minX - padding
  const contentY = minY - padding
  const contentW = Math.ceil(maxX - minX + padding * 2)
  const contentH = Math.ceil(maxY - minY + padding * 2)

  // Capture the viewport at scale 1, translated so the content's top-left
  // sits at (0, 0). html-to-image's `width`/`height` clip the output to the
  // requested rectangle and `style` overrides the captured element's style
  // during capture (does not mutate the live DOM).
  //
  // Background must match the live canvas — including the user's current
  // bgVariant / gridSize / opacity / palette settings. Compose via the
  // shared helper so PNG / JPEG / PDF all stay in sync.
  const composed = composeExportBackground({
    theme: options?.backgroundTheme ?? 'dark',
    variant: options?.bgVariant ?? 'dots',
    gridSize: options?.gridSize ?? 20,
    opacity: options?.bgOpacity ?? 0.5,
    customPalette: options?.customPalette ?? null,
  })

  // v7.9.62 — Drei orthogonale Hebel um die PDF schnell + scharf zu kriegen:
  //
  // 1. CAPTURE: Single-Shot bei dynamischem Ratio (Budget 25 MP). 91-MP-
  //    Plan → ratio ≈ 0.52 → 25 MP captured. v7.9.61 hatte 16 MP =
  //    verpixelt; v7.9.62-erstversuch hatte 50 MP = jsPDF hängte.
  //    25 MP ist der Süßpunkt: scharf genug, jsPDF überlebt's.
  //
  // 2. KOMPRESSION: JPEG @ 0.75 + jsPDF compress=true. Output bleibt
  //    klein (~5-10 MB für unseren Test-Plan) ohne sichtbaren Verlust.
  //
  // 3. YIELD: vor und nach jsPDF.addImage einen Microtask-Tick einlegen
  //    damit der Browser den Progress-Overlay updaten kann (UI wirkt
  //    nicht eingefroren). yieldToBrowser() unten.
  const onProgress = options?.onProgress ?? (() => {})
  const SINGLE_SHOT_BUDGET_MP = 25_000_000
  const naturalPixels = contentW * contentH
  const singleShotRatio = Math.min(
    1.5,
    Math.max(0.4, Math.sqrt(SINGLE_SHOT_BUDGET_MP / naturalPixels)),
  )
  // JPEG immer wenn capture > 4 MP — bei dem Datenvolumen wird jsPDF
  // sonst rasend langsam (PNG-embedding-Pfad). PNG nur für mini-Pläne.
  const useJpeg = naturalPixels * singleShotRatio * singleShotRatio > 4_000_000
  const capture = useJpeg ? toJpeg : toPng
  const jpegQuality = useJpeg ? Math.min(quality, 0.75) : quality
  // Microtask-yield damit der Browser zwischen den Heavy-Steps der UI
  // Zeit gibt das Progress-Overlay zu updaten. Ohne sieht der User
  // einen eingefrorenen Screen für 10+ Sekunden.
  const yieldToBrowser = () =>
    new Promise<void>((resolve) => setTimeout(resolve, 0))
  const baseFilter = (node: Node): boolean => {
    if (!(node instanceof HTMLElement) && !(node instanceof SVGElement)) return true
    const el = node as HTMLElement | SVGElement
    if (el.classList.contains('react-flow__minimap')) return false
    if (el.classList.contains('react-flow__controls')) return false
    // v7.9.24 — Background-Pattern wird separat via drawVectorBackground
    // im PDF gerendert, deshalb hier nicht mit erfassen.
    if (el.classList.contains('react-flow__background')) return false
    return true
  }

  // CapturedTile bleibt das Mehrfach-Bild-Format damit der Embed-Loop
  // unten unverändert bleibt — Single-Shot ist einfach ein 1-Element-Array.
  interface CapturedTile {
    dataUrl: string
    pxX: number
    pxY: number
    pxW: number
    pxH: number
  }
  const tiles: CapturedTile[] = []

  onProgress(
    'capture',
    format(tr('export.pdf.captureSize', 'Canvas {w}×{h}px at ratio={ratio} ({fmt})…'), { w: contentW, h: contentH, ratio: singleShotRatio.toFixed(2), fmt: useJpeg ? 'JPEG' : 'PNG' }),
  )
  try {
    const singleShotOpts = {
      backgroundColor: useJpeg ? composed.bgFallback : undefined,
      pixelRatio: singleShotRatio,
      cacheBust: true,
      quality: useJpeg ? jpegQuality : undefined,
      width: contentW,
      height: contentH,
      style: {
        width: `${contentW}px`,
        height: `${contentH}px`,
        background: useJpeg ? composed.bgFallback : 'transparent',
        backgroundColor: useJpeg ? composed.bgFallback : 'transparent',
        transform: `translate(${-contentX}px, ${-contentY}px)`,
        transformOrigin: '0 0',
      },
      filter: baseFilter,
    }
    const dataUrl = await capture(viewportEl, singleShotOpts)
    tiles.push({ dataUrl, pxX: 0, pxY: 0, pxW: contentW, pxH: contentH })
    onProgress('captured', `Single-Shot fertig (${Math.round(dataUrl.length / 1024)} KB)`)
  } catch (singleShotErr) {
    // Single-Shot crashed → echtes Memory-/Canvas-Limit überschritten.
    // Jetzt erst tilen. Tile-Budget bewusst großzügig: 12 MP/Tile,
    // damit es wenige große Tiles statt vieler kleiner werden — jede
    // Tile-Kapture kostet eine volle DOM-Serialisierung.
    onProgress('tile-fallback', `Single-Shot fehlgeschlagen, fallback zu Tiling…`)
    const TILE_BUDGET_MP = 12_000_000
    const TILE_MAX_EDGE_PX = 4000
    const tileRatio = singleShotRatio
    const tileMaxCanvasPx = Math.sqrt(TILE_BUDGET_MP) / tileRatio
    const tileMaxLogicalEdge = Math.min(TILE_MAX_EDGE_PX / tileRatio, tileMaxCanvasPx)
    const tileCols = Math.max(1, Math.ceil(contentW / tileMaxLogicalEdge))
    const tileRows = Math.max(1, Math.ceil(contentH / tileMaxLogicalEdge))
    const tileW = Math.ceil(contentW / tileCols)
    const tileH = Math.ceil(contentH / tileRows)
    const captureFb = toJpeg // im Fallback IMMER JPEG für Speicher
    for (let r = 0; r < tileRows; r++) {
      for (let c = 0; c < tileCols; c++) {
        const idx = r * tileCols + c + 1
        onProgress('tile', `Kachel ${idx}/${tileCols * tileRows}`)
        const tileOriginX = contentX + c * tileW
        const tileOriginY = contentY + r * tileH
        const actualW = Math.min(tileW, contentW - c * tileW)
        const actualH = Math.min(tileH, contentH - r * tileH)
        const opts = {
          backgroundColor: composed.bgFallback,
          pixelRatio: tileRatio,
          cacheBust: true,
          quality: 0.8,
          width: actualW,
          height: actualH,
          style: {
            width: `${actualW}px`,
            height: `${actualH}px`,
            background: composed.bgFallback,
            backgroundColor: composed.bgFallback,
            transform: `translate(${-tileOriginX}px, ${-tileOriginY}px)`,
            transformOrigin: '0 0',
          },
          filter: baseFilter,
        }
        try {
          const dataUrl = await captureFb(viewportEl, opts)
          tiles.push({
            dataUrl,
            pxX: c * tileW,
            pxY: r * tileH,
            pxW: actualW,
            pxH: actualH,
          })
        } catch (tileErr) {
          throw new Error(
            `PDF-Export fehlgeschlagen. Single-Shot: ${
              singleShotErr instanceof Error ? singleShotErr.message : 'unbekannt'
            }. Tiling-Fallback Kachel ${idx}/${tileCols * tileRows}: ${
              tileErr instanceof Error ? tileErr.message : 'unbekannt'
            }`,
            { cause: tileErr },
          )
        }
      }
    }
  }
  // useJpeg gilt jetzt für den Einzel-Shot-Pfad. Im Tiling-Fallback ist
  // immer JPEG verwendet worden — wir checken über die DataURL-Header
  // ob es PNG oder JPEG ist (für addImage-Format-Argument).
  const detectFormat = (dataUrl: string): 'JPEG' | 'PNG' =>
    dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG'

  // Build a PDF page sized to the captured image. Content was captured at
  // pixelRatio=2 so the natural pixel dimensions are doubled; we want the PDF
  // page to match the logical (CSS-pixel) size of the canvas content. 1 CSS
  // pixel ≈ 0.75 pt at 96 DPI.
  const PX_TO_PT = 0.75
  const margin = 24
  const blatt = options?.blatt
  // #1189 — die Legendenzeile braucht unter dem Titel eine eigene Zeile.
  const headerHeight = blatt && blatt.legende.length > 0 ? 46 : 28 // title + timestamp (+ legend)
  const drawingW = contentW * PX_TO_PT
  const drawingH = contentH * PX_TO_PT

  // Schriftfeld waechst mit dem Blatt, nicht mit dem Bildschirm-Canvas.
  const showTb = !!metadata && metadata.titleBlock?.show !== false
  const tbScale = resolveTitleBlockScale(
    metadata?.titleBlock,
    drawingW + margin * 2,
    drawingH + margin * 2,
    300,
  )
  // Platz nach der Zeilenzahl: Plan, Gedruckt und Format kommen vom Blatt dazu.
  const tbZeilen = metadata
    ? titleBlockRows(metadata, options?.stamp, { title: blatt?.titel, widthMm: 0, heightMm: 0, printedAt: new Date() }).length
    : 0
  const titleBlockHeight = showTb ? Math.max(160, tbZeilen * 14 + 56) * tbScale : 0
  const titleBlockGap = showTb ? 12 * tbScale : 0

  const pageWidth = drawingW + margin * 2
  const pageHeight = drawingH + margin * 2 + headerHeight + titleBlockHeight + titleBlockGap

  const orientation = pageWidth >= pageHeight ? 'landscape' : 'portrait'
  const pdf = options?.anhaengenAn
    ? options.anhaengenAn.addPage([pageWidth, pageHeight], orientation)
    : new jsPDF({
        orientation,
        unit: 'pt',
        format: [pageWidth, pageHeight],
        // v7.9.62 — Stream-Kompression einschalten. Für JPEG-Images bringt
        // das nur wenig (sind eh komprimiert), aber Vektor-Hintergrund +
        // Title-Block + Metadata shrinken sich messbar.
        compress: true,
      })

  pdf.setFontSize(14)
  pdf.setTextColor(15)
  const kopf = metadata?.name || 'LZ Cable Planner Project'
  pdfText(pdf, blatt ? `${kopf} — ${blatt.titel}` : kopf, margin, margin + 4)
  pdf.setFontSize(9)
  pdf.setTextColor(80)
  pdfText(pdf, new Date().toLocaleString(), pageWidth - margin, margin + 4, { align: 'right' })
  if (blatt && blatt.legende.length > 0) {
    // Legende: Farbfeld, Ebene, Zahl — eine Zeile, links beginnend.
    let lx = margin
    const ly = margin + 20
    pdf.setFontSize(9)
    for (const eintrag of blatt.legende) {
      const { r, g, b } = hexToRgb(eintrag.color)
      pdf.setFillColor(r, g, b)
      pdf.rect(lx, ly - 7, 8, 8, 'F')
      pdf.setTextColor(40)
      const text = `${eintrag.label} ${eintrag.count}`
      pdfText(pdf, text, lx + 12, ly)
      lx += 12 + pdf.getTextWidth(text) + 14
    }
  }

  const offsetX = margin
  const offsetY = margin + headerHeight
  // v7.9.24 — Vektor-Hintergrund VOR dem Content-Image rendern, damit
  // er als unterste Layer liegt. Pattern (Dots/Lines/Cross) skaliert
  // jetzt unendlich beim PDF-Zoom und deckt die volle Drawing-Fläche
  // ab — kein weißer Rand mehr, keine fehlenden Pattern-Bereiche.
  drawVectorBackground(pdf, {
    x: offsetX,
    y: offsetY,
    width: drawingW,
    height: drawingH,
    variant: options?.bgVariant ?? 'dots',
    bgFillHex: composed.bgFallback,
    patternHex: extractGridColor(composed, options),
    opacity: options?.bgOpacity ?? 0.5,
    gridSizePx: options?.gridSize ?? 20,
  })
  // v7.9.58 — Jede Kachel separat einbetten. Die Pixel-Koordinaten
  // werden ins PDF-pt-System umgerechnet, sodass die Kacheln nahtlos
  // an einander stoßen. Side-by-side im finalen PDF → optisch ein
  // zusammenhängendes Bild ohne sichtbare Grenzen.
  onProgress('render', `${tiles.length} Bild(er) in PDF einbetten…`)
  // Yield damit der Progress-Overlay das "render"-Phase-Label rendert
  // BEVOR jsPDF.addImage blockiert.
  await yieldToBrowser()
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i]
    onProgress('render', `Bild ${i + 1}/${tiles.length} in PDF…`)
    await yieldToBrowser()
    const tileXpt = offsetX + tile.pxX * PX_TO_PT
    const tileYpt = offsetY + tile.pxY * PX_TO_PT
    const tileWpt = tile.pxW * PX_TO_PT
    const tileHpt = tile.pxH * PX_TO_PT
    const format = detectFormat(tile.dataUrl)
    pdf.addImage(
      tile.dataUrl,
      format,
      tileXpt,
      tileYpt,
      tileWpt,
      tileHpt,
      undefined,
      // FAST-compression bei JPEG (sonst blockt jsPDF in der Embed-Phase
      // bei großen Bildern). PNG bekommt MEDIUM für bessere File-Size.
      format === 'JPEG' ? 'FAST' : 'MEDIUM',
    )
  }
  onProgress('serialize', `PDF-Stream serialisieren…`)
  await yieldToBrowser()

  const standQr = metadata ? await titleBlockQr(metadata, options?.stamp) : undefined

  if (metadata && showTb) {
    drawTitleBlock(pdf, metadata, pageWidth, pageHeight, margin, options?.stamp, standQr, tbScale, {
      title: blatt?.titel,
      widthMm: pageWidth * PT_TO_MM,
      heightMm: pageHeight * PT_TO_MM,
      printedAt: new Date(),
    })
    if (zonesVisible(metadata.titleBlock)) drawZoneGrid(pdf, pageWidth, pageHeight, margin)
  }

  // #1469 — Patchliste des Ausschnitts auf einer Folgeseite: dieselben Kabel,
  // die der Plan zeigt, damit Bild und Liste nie auseinanderlaufen.
  if (options?.patchZeilen && options.patchZeilen.length > 0) {
    pdf.addPage()
    pdf.setFontSize(9)
    pdf.setTextColor(40)
    let y = margin + 12
    const colX = [0, 0.3, 0.6, 0.8].map((f) => margin + f * (pageWidth - margin * 2))
    for (const zeile of options.patchZeilen) {
      if (y > pageHeight - margin) {
        pdf.addPage()
        y = margin + 12
      }
      zeile.slice(0, 4).forEach((zelle, i) => pdfText(pdf, zelle, colX[i], y))
      y += 13
    }
  }

  return pdf
}

/**
 * #1189 — Druck je Ebene: ein Gesamtblatt mit allen Ebenen uebereinander,
 * danach ein Blatt je Ebene, die Wege traegt. Eine Datei, eine Seite je
 * Blatt. Dafuer wird die Ebenen-Sichtbarkeit fuer die Dauer der Ausgabe
 * umgeschaltet und danach genau so zurueckgestellt, wie sie war — auf dem
 * Schirm bleibt nichts haengen.
 *
 * Nur der Raster-Pfad: Der Vektor-Pfad druckt ueber Chromium eine Seite je
 * Aufruf und kann keine Seiten aneinanderhaengen.
 */
export const exportCanvasToPdfJeEbene = async (
  projectName: string,
  ebenen: (PdfBlattLegende & { key: string })[],
  metadata?: ProjectMetadata,
  quality = 0.85,
  options?: ExportPdfOptions,
): Promise<void> => {
  const ui = useUiStore.getState()
  const vorher = { ...ui.layerVisibility }
  const mitWegen = ebenen.filter((e) => e.count > 0)
  const legende = mitWegen.map(({ label, color, count }) => ({ label, color, count }))
  const lang = ui.language
  try {
    ui.resetLayerVisibility()
    const pdf = await buildCanvasPdf(metadata, quality, {
      ...options,
      blatt: { titel: translate(lang, 'export.layerSheets.allTitle', 'All layers'), legende },
    })
    for (const ebene of mitWegen) {
      const sichtbar: Record<string, boolean> = {}
      for (const e of ebenen) sichtbar[e.key] = e.key === ebene.key
      useUiStore.setState({ layerVisibility: { ...vorher, ...sichtbar } })
      await buildCanvasPdf(metadata, quality, {
        ...options,
        anhaengenAn: pdf,
        blatt: {
          titel: format(translate(lang, 'export.layerSheets.layerTitle', 'Layer: {layer}'), {
            layer: ebene.label,
          }),
          legende: [{ label: ebene.label, color: ebene.color, count: ebene.count }],
        },
      })
    }
    markFreePdf(pdf).save(
      buildExportFilenameWithSuffix(
        projectName,
        translate(lang, 'export.layerSheets.fileSuffix', 'layers'),
        'pdf',
      ),
    )
  } finally {
    useUiStore.setState({ layerVisibility: vorher })
  }
}
