// v7.9.4 — Shared port-position geometry. Single source of truth so
// EquipmentNode (renders the device), CanvasArea#layoutOf (A* routing
// + cable-edge endpoint computation) AND PendingCableOverlay (yellow
// dashed line) compute IDENTICAL port positions. Before, each
// duplicated a simplified version and got the wide-device case wrong:
// the auto-expand-to-fit-port-labels logic was only in EquipmentNode,
// so the overlay's stub-width left the pending line starting at the
// "middle" of wide devices instead of at the actual handle.

import { optikKurz } from './kameraOptik'
import type { EquipmentItem, Port } from '../types/equipment'
import type { IntercomPlan } from '../types/intercomPlan'
import { findIntercomStationForEquipment } from './greengoSync'
import { aktuellesRaster } from './aktuellesRaster'
import { rasterSkaliert, type Raster } from './raster'
import { hatPortBaender, platzierePortBaender } from './portBaender'

// v7.9.23 — Layout-Konstanten zentralisiert in lib/layoutConstants.ts.
// Vorher waren diese Werte zwischen EquipmentNode.tsx + equipmentLayout.ts
// dupliziert — Bug-Garantie wenn einer der beiden geändert wurde.
//
// 2026-09-12 — und seither sind es keine Konstanten mehr, sondern das Ergebnis
// der eingestellten Rastergroesse. Sie kommen als Parameter herein, damit diese
// Datei nicht an einer Stelle rechnet, an der der Renderer eine andere Zahl
// benutzt.

export type PortSide = 'left' | 'right'

export interface PortPosition {
  side: PortSide
  /** Flow-coordinates of the port handle center. */
  x: number
  y: number
}

export interface EquipmentLayout {
  width: number
  height: number
  /** Liefert die exakte Position des Handle-Mittelpunkts in Flow-Koords. */
  portPos: (portId: string, type: 'source' | 'target') => PortPosition | null
}

const resolveSide = (
  port: Port | undefined,
  defaultSide: PortSide,
  mirrored: boolean,
): PortSide => {
  if (port?.side === 'left' || port?.side === 'right') return port.side
  if (!mirrored) return defaultSide
  return defaultSide === 'left' ? 'right' : 'left'
}

/** Berechnet das Layout eines Equipment-Items genau so wie EquipmentNode
 *  es rendert: Header inkl. IP/Subtitle/Beltpack, Port-Side-Bucketing,
 *  Auto-Expand auf intrinsic width für lange Port-Labels. */
/** #946 — die Adresszeile im Kopf (IP, Maske, VLAN) steht, sobald eines
 *  davon da ist. Knoten und Layout fragen beide HIER, sonst laegen die
 *  Kabelenden eine Zeile neben den Anschluessen, sobald nur ein VLAN
 *  eingetragen ist. */
export const hatAdressZeile = (eq: { ipAddress?: string; managementVlanId?: number }): boolean =>
  !!eq.ipAddress || eq.managementVlanId != null

/**
 * Mass einer Geraetekante aus Inhalt und gezogenem Kasten (#1423): nie
 * kleiner als der Inhalt (`innen`, schon eingerastet), sonst der Kasten,
 * aufs Raster gerundet — die Buchsen der rechten Seite sitzen an der
 * Aussenkante und muessen auf einem Gitterpunkt bleiben.
 */
export const kastenMass = (innen: number, kasten: number | undefined, raster: number): number => {
  if (kasten == null || !Number.isFinite(kasten) || kasten <= innen) return innen
  return raster > 0 ? Math.ceil(kasten / raster) * raster : Math.ceil(kasten)
}

export const computeEquipmentLayout = (
  eq: EquipmentItem,
  intercom?: IntercomPlan,
  raster: Raster = aktuellesRaster(),
): EquipmentLayout => {
  // Die vom Nutzer gezogene Groesse DIESES Geraets. Sie wird hier und nicht
  // beim Aufrufer eingerechnet: alle Wege, die Geometrie brauchen — Wegfinder,
  // Hindernisse, Pending-Linie, Exporte, Ausrichten — laufen durch diese
  // Funktion, und ein Aufrufer, der die Umrechnung vergisst, zeichnet seine
  // Kabelenden neben die Buchsen.
  const {
    HEADER_HEIGHT,
    HEADER_HEIGHT_WITH_IP,
    PORT_ROW,
    PADDING,
    GRID_SIZE,
    DEFAULT_WIDTH,
    EXTRA_LINE,
    SKALA,
  } = rasterSkaliert(raster, eq.sizeScale)
  const inputs = eq.inputs ?? []
  const outputs = eq.outputs ?? []
  const portsFlipped = !!eq.portsFlipped

  // Header height: identical formula as EquipmentNode.tsx.
  // v7.9.26 — Optionale Header-Zeilen sind gridSize-aligned (11 px)
  // statt 14, damit Port-Y-Positionen auf Dot-Reihen landen.
  const greengoUser = findIntercomStationForEquipment(eq.id, intercom)
  const EXTRA_HEADER_LINE = EXTRA_LINE
  const beltpackLine = greengoUser ? EXTRA_HEADER_LINE : 0
  // #910 — die Optik-Zeile einer MultiCam-Kamera, wie im Knoten. Fehlte sie
  // hier, lagen Kabel-Routing und Hindernisse eine Rasterzeile neben den
  // echten Anschluessen.
  const optikLine = optikKurz(eq.optik) ? EXTRA_HEADER_LINE : 0
  const headerHeight =
    (hatAdressZeile(eq)
      ? eq.subtitle
        ? HEADER_HEIGHT_WITH_IP + EXTRA_HEADER_LINE
        : HEADER_HEIGHT_WITH_IP
      : eq.subtitle
        ? HEADER_HEIGHT + EXTRA_HEADER_LINE
        : HEADER_HEIGHT) + beltpackLine + optikLine

  // Side bucketing — identical to EquipmentNode (Baender: lib/portBaender).
  let inputPlacement = new Map<string, { side: PortSide; slot: number }>()
  let outputPlacement = new Map<string, { side: PortSide; slot: number }>()
  let sideCounts: Record<PortSide, number> = { left: 0, right: 0 }
  if (hatPortBaender(eq)) {
    const platz = platzierePortBaender(eq, (p, standard) => resolveSide(p, standard, portsFlipped))
    inputPlacement = platz.inputPlacement
    outputPlacement = platz.outputPlacement
    sideCounts = platz.sideCounts
  } else {
    for (const port of inputs) {
      const side = resolveSide(port, 'left', portsFlipped)
      const slot = sideCounts[side]
      sideCounts[side] += 1
      inputPlacement.set(port.id, { side, slot })
    }
    for (const port of outputs) {
      const side = resolveSide(port, 'right', portsFlipped)
      const slot = sideCounts[side]
      sideCounts[side] += 1
      outputPlacement.set(port.id, { side, slot })
    }
  }

  // Width: same auto-expand logic as EquipmentNode (longest port label
  // can push the box wider than the stored eq.width).
  const longestPortText = [...inputs, ...outputs].reduce(
    (max, p) =>
      Math.max(max, (p.name?.length ?? 0) + (p.connectorType?.length ?? 0) + 3),
    0,
  )
  const labelWidth = longestPortText * 7 * SKALA + 32 * SKALA
  // #588 — Geräte-Name muss ebenfalls auf eine Zeile passen (siehe
  // EquipmentNode); identische Formel für konsistente Breite.
  const nameWidth = (eq.name?.length ?? 0) * 7 * SKALA + 44 * SKALA
  // #501 — Breite/Höhe müssen BYTE-genau wie im Renderer (EquipmentNode,
  // v7.9.26 snapUp) aufs Grid einrasten. Sonst startet die Pending-Kabel-
  // Linie an einer UN-gesnappten Außenkante, während der echte Port-Handle
  // an der gesnappten Kante sitzt → rechtsseitiger Versatz von bis zu 10px
  // (sichtbar v.a. am breiten Videohub mit vielen Output-Ports).
  const snapUp = (n: number): number => Math.ceil(n / GRID_SIZE) * GRID_SIZE

  // ─── `eq.width`/`eq.height` SIND EIN ABBILD, KEINE UNTERGRENZE ───────────
  //
  // NUTZER-MELDUNG 2026-09-11: „Wenn im Cable planner ein Gerät einen Port mit
  // einem sehr langen Namen bekommt wird das Gerät sehr breit. Kürzt man dann
  // den Namen, bleibt das Gerät breit. Es soll aber kürzer werden."
  //
  // GEMESSEN: Port-Name „IN" -> 220 px. Auf einen 37 Zeichen langen Namen
  // -> 671 px. Name wieder auf „IN" -> immer noch 671 px.
  //
  // Hier stand `Math.max(snapUp(eq.width ?? intrinsicWidth), intrinsicWidth)`,
  // und das war richtig gedacht: „der Nutzer hat das Gerät breiter gezogen,
  // also lass es breiter". Nur gab es das Ziehen damals nicht; `NodeResizer`
  // hing ausschliesslich am `LocationFrameNode`. (Die Millimeter-Felder in der
  // Eigenschaften-Leiste sind `widthMm`/`heightMm` — die physische Bauform,
  // ein anderes Feld.)
  //
  // Was tatsaechlich in `eq.width` stand, war die zuletzt GEMESSENE Breite:
  // `CanvasArea` schreibt sie bei jedem `dimensions`-Change zurueck, damit der
  // Ueberlappungs-Test und die Exporte eine stabile Zahl haben (#206). Und die
  // gemessene Breite ist per Konstruktion `max(gespeichert, intrinsisch)` —
  // sie kann also nie kleiner werden. Einmal breit, immer breit.
  //
  // Ein Feld, zwei Bedeutungen: „so gross will es der Nutzer" und „so gross
  // war es zuletzt". Die Defektform heisst in dieser Suite
  // `zwei-rechnungen`; hier war es dieselbe Zahl mit zwei Aufgaben, und die
  // zweite hat die erste aufgefressen.
  //
  // Die Groesse kommt deshalb ab jetzt AUSSCHLIESSLICH aus den Daten. Das
  // gespeicherte Feld bleibt erhalten und wird weiter nachgefuehrt — Exporte
  // (`exportDxf`, `exportStagePlot`), die Kabellaengen-Schaetzung und die
  // Raum-Zuordnung lesen es —, aber es entscheidet nichts mehr.
  //
  // 2026-10-27 — DAS ZIEHEN GIBT ES JETZT, und es hat das eigene Feld
  // bekommen, das dieser Absatz verlangte: `eq.sizeScale`. Es steht nicht in
  // dieser Formel, weil es keine Breite ist, sondern ein Faktor auf die
  // Mindestmasse (`rasterSkaliert` oben) — die Zahl unten bleibt damit
  // „so breit, wie der Inhalt es braucht", nur in der gewaehlten Groesse. Ein
  // gekuerzter Port-Name macht das Geraet also auch bei Faktor 2 wieder
  // schmaler. Die Bedeutungen bleiben getrennt: `sizeScale` entscheidet,
  // `width`/`height` berichten.

  //
  // 2026-12-01 (#1423) — dazu der KASTEN, `eq.boxWidth`/`eq.boxHeight`: an
  // den Griffen frei gezogen wie ein Rahmen. Er ist eine Absicht und keine
  // Untergrenze fuer den Inhalt, sondern umgekehrt: der Inhalt ist seine
  // Untergrenze (`kastenMass`). Ein spaeter verlaengerter Port-Name waechst
  // also ueber den Kasten hinaus, ein gekuerzter faellt auf ihn zurueck.
  const width = kastenMass(snapUp(Math.max(DEFAULT_WIDTH, labelWidth * 2, nameWidth)), eq.boxWidth, GRID_SIZE)

  const portRows = Math.max(sideCounts.left, sideCounts.right, 1)
  // Dieselbe Begruendung fuer die Hoehe: sie folgt der Zahl der Port-Reihen.
  // Ports zu loeschen liess das Geraet vorher genauso hoch stehen.
  const height = kastenMass(snapUp(headerHeight + portRows * PORT_ROW + PADDING), eq.boxHeight, GRID_SIZE)

  const rowCenter = (slot: number): number => headerHeight + slot * PORT_ROW + PORT_ROW / 2

  const portPos = (portId: string, type: 'source' | 'target'): PortPosition | null => {
    const isOutput = type === 'source'
    let placement = (isOutput ? outputPlacement : inputPlacement).get(portId)
    if (!placement) {
      // Bi-directional fallback: port might live in the OTHER list.
      placement = (isOutput ? inputPlacement : outputPlacement).get(portId)
    }
    if (!placement) return null
    const x = placement.side === 'left' ? eq.x : eq.x + width
    const y = eq.y + rowCenter(placement.slot)
    return { side: placement.side, x, y }
  }

  return { width, height, portPos }
}
