// ─── GROESSE ZIEHEN: EIN BAUSTEIN FUER RAHMEN UND GERAETE ────────────────
//
// #1423 (Lars, 2026-12-01): „Das Groesser-/Kleinermachen von Geraeten muss
// genauso funktionieren wie bei einem Rahmen." Vorher waren es zwei Wege:
// der Rahmen hatte `NodeResizer` (acht Griffe, jede Mausbewegung ein
// Store-Schreiben, kein Einrasten, kein Shift), das Geraet einen einzelnen
// Eckgriff, der einen Faktor zog. Gemessen vor dem Umbau:
//
//   * Griffgroesse in Flow-Pixeln, also mit dem Zoom schrumpfend: der
//     Geraetegriff (14) war bei 50 % 7 Bildschirm-Pixel, die Rahmengriffe
//     (10) 5 Pixel, die Rahmenkanten 1 Pixel.
//   * Geraet: nur unten rechts, Breite und Hoehe nicht einzeln, kein
//     Einrasten ausser 5-%-Stufen. Rahmen: Zwischenstaende landeten im Store,
//     jede Pause ueber 200 ms war ein eigener Undo-Schritt.
//
// Dieser Baustein zieht ein RECHTECK. Die Griffe messen auf dem Bildschirm
// immer gleich viel (Flow-Mass = Bildschirm-Mass / Zoom). Waehrend des Ziehens
// meldet er nur eine Vorschau; geschrieben wird beim Loslassen, einmal.
// Was das Rechteck bedeutet, entscheidet der Knoten (`onFestlegen`).
//
// Schichtung (#1226): die ECKEN liegen obenauf, dort sitzt keine Buchse. Die
// KANTEN liegen bewusst ohne z-index VOR dem Inhalt im DOM — Port-Reihen und
// Buchsen-Griffe, die spaeter gemalt werden, gewinnen. An einer Geraetekante
// ist Kabelziehen die haeufigere Absicht; greifbar bleibt die Kante dort, wo
// keine Buchse sitzt (Kopf, unterer Rand, oben und unten ganz).

import { useEffect, useRef, useState } from 'react'
import { useStore } from 'reactflow'
import { GRIFFE, istEcke, ziehe, type Griff, type Rechteck, type ZiehGrenzen } from '../../lib/groessenZiehen'
import { useTranslation } from '../../lib/i18n'

/** Sichtbares Eck-Quadrat und Trefferflaechen, in BILDSCHIRM-Pixeln. */
const ECKE_SICHTBAR_PX = 9
const ECKE_TREFFER_PX = 18
const KANTE_TREFFER_PX = 10

export interface ZugInfo {
  griff: Griff
  proportional: boolean
  /** Das Rechteck beim Anfassen — waehrend des Ziehens rendert der Knoten
   *  schon die Vorschau, seine Props taugen dann nicht mehr als Ausgang. */
  start: Rechteck
  /** Beim Loslassen: das zuletzt GEZEICHNETE Rechteck, also die Vorschau des
   *  letzten Zugs. Ein Knoten, der selbst rundet (Geraet: Raster, Inhalt),
   *  liest daraus sein echtes Mass, statt es nachzurechnen. */
  gezeichnet?: Rechteck
}

interface Props {
  /** Das Rechteck, wie es gerade gezeichnet ist (Flow-Koordinaten). */
  rechteck: Rechteck
  sichtbar: boolean
  farbe: string
  /** Grenzen je nach Modus — beim Geraet ist proportional ein anderer Weg
   *  (Faktor) mit anderen Grenzen als frei (Kasten). */
  grenzen: (proportional: boolean, start: Rechteck) => ZiehGrenzen
  /** Einrast-Schritt in Flow-Pixeln, 0 = frei. */
  raster: number
  /** Obergrenze der Eck-Trefferflaeche in Flow-Pixeln. Am Geraet die
   *  Port-Reihe: weiter hinein laege die Ecke ueber der naechsten Buchse. */
  maxTreffer?: number
  onVorschau: (r: Rechteck | null, zug: ZugInfo) => void
  onFestlegen: (r: Rechteck, zug: ZugInfo) => void
  onZuruecksetzen: () => void
}

const lage = (g: Griff, treffer: number, kante: number): React.CSSProperties => {
  const links = g.includes('left')
  const rechts = g.includes('right')
  const oben = g.includes('top')
  const unten = g.includes('bottom')
  if (istEcke(g)) {
    return {
      left: links ? -treffer / 2 : undefined,
      right: rechts ? -treffer / 2 : undefined,
      top: oben ? -treffer / 2 : undefined,
      bottom: unten ? -treffer / 2 : undefined,
      width: treffer,
      height: treffer,
      zIndex: 20,
    }
  }
  // Die Kanten liegen zum groessten Teil AUSSEN: innen malt der Knoten
  // spaeter seine Farbkante und den Kopf darueber (im Bedienlauf bei 200 %
  // traf der Zeiger auf der Kante genau diese statt des Griffs).
  const aussen = -kante * 0.8
  return oben || unten
    ? { left: 0, right: 0, height: kante, top: oben ? aussen : undefined, bottom: unten ? aussen : undefined }
    : { top: 0, bottom: 0, width: kante, left: links ? aussen : undefined, right: rechts ? aussen : undefined }
}

const ZEIGER: Record<Griff, string> = {
  top: 'ns-resize',
  bottom: 'ns-resize',
  left: 'ew-resize',
  right: 'ew-resize',
  'top-left': 'nwse-resize',
  'bottom-right': 'nwse-resize',
  'top-right': 'nesw-resize',
  'bottom-left': 'nesw-resize',
}

export const GroessenGriffe = (props: Props) => {
  const { rechteck, sichtbar, farbe, raster, maxTreffer } = props
  const t = useTranslation()
  const zoom = useStore((s) => s.transform[2]) || 1
  const [ziehend, setZiehend] = useState(false)
  // Die Fenster-Lauscher leben laenger als ein Rendern; sie lesen die
  // jeweils letzten Props, nicht die vom Moment des Anfassens.
  const aktuell = useRef(props)
  useEffect(() => {
    aktuell.current = props
  })
  const abbau = useRef<(() => void) | null>(null)
  useEffect(() => () => abbau.current?.(), [])

  const ecke = Math.min(ECKE_TREFFER_PX / zoom, maxTreffer ?? Number.POSITIVE_INFINITY)
  const eckeSichtbar = Math.min(ECKE_SICHTBAR_PX / zoom, ecke)
  const kante = KANTE_TREFFER_PX / zoom
  const aktiv = sichtbar || ziehend

  const beiStart = (griff: Griff) => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    // Ohne beides zieht ReactFlow die Kachel statt den Griff.
    e.stopPropagation()
    e.preventDefault()
    const start = { ...rechteck }
    const sx = e.clientX
    const sy = e.clientY
    const z = zoom
    let letzter: { r: Rechteck; zug: ZugInfo } | null = null
    const bewegung = (ev: PointerEvent) => {
      const zug = { griff, proportional: ev.shiftKey, start }
      const r = ziehe(start, griff, (ev.clientX - sx) / z, (ev.clientY - sy) / z, {
        grenzen: aktuell.current.grenzen(zug.proportional, start),
        raster: aktuell.current.raster,
        proportional: zug.proportional,
      })
      letzter = { r, zug }
      aktuell.current.onVorschau(r, zug)
    }
    const ende = (uebernehmen: boolean) => {
      abbau.current?.()
      setZiehend(false)
      aktuell.current.onVorschau(null, { griff, proportional: false, start })
      const l = letzter as { r: Rechteck; zug: ZugInfo } | null
      if (!uebernehmen || !l) return
      // Der Klick, den der Browser nach dem Loslassen noch schickt, gehoert
      // zum Zug. Mit Shift gedrueckt laese ReactFlow ihn als Mehrfachauswahl
      // und nahme das gerade gezogene Geraet aus der Auswahl (gesehen im
      // Bedienlauf, scripts/groessen-griffe-check.mjs).
      const schluckeKlick = (ev: MouseEvent) => {
        ev.stopPropagation()
        ev.preventDefault()
      }
      window.addEventListener('click', schluckeKlick, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', schluckeKlick, { capture: true }), 0)
      const { r } = l
      if (r.x === start.x && r.y === start.y && r.breite === start.breite && r.hoehe === start.hoehe) return
      aktuell.current.onFestlegen(r, { ...l.zug, gezeichnet: aktuell.current.rechteck })
    }
    const los = () => ende(true)
    const taste = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') ende(false)
    }
    window.addEventListener('pointermove', bewegung)
    window.addEventListener('pointerup', los)
    window.addEventListener('pointercancel', los)
    window.addEventListener('keydown', taste)
    abbau.current = () => {
      window.removeEventListener('pointermove', bewegung)
      window.removeEventListener('pointerup', los)
      window.removeEventListener('pointercancel', los)
      window.removeEventListener('keydown', taste)
      abbau.current = null
    }
    setZiehend(true)
  }

  // Tastaturweg (WCAG 2.1.1) an der Ecke unten rechts: Pfeile ziehen um einen
  // Rasterschritt, mit Shift proportional, Pos1 setzt zurueck.
  const tasten = (e: React.KeyboardEvent) => {
    const schritt = raster > 0 ? raster : 10
    const d: Record<string, [number, number]> = {
      ArrowRight: [schritt, 0],
      ArrowLeft: [-schritt, 0],
      ArrowDown: [0, schritt],
      ArrowUp: [0, -schritt],
    }
    if (e.key === 'Home') {
      props.onZuruecksetzen()
    } else if (d[e.key]) {
      const zug: ZugInfo = { griff: 'bottom-right', proportional: e.shiftKey, start: rechteck }
      const [dx, dy] = d[e.key]
      const r = ziehe(rechteck, 'bottom-right', dx, dy, {
        grenzen: props.grenzen(e.shiftKey, rechteck),
        raster,
        proportional: e.shiftKey,
      })
      if (r.breite !== rechteck.breite || r.hoehe !== rechteck.hoehe) props.onFestlegen(r, zug)
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  if (!aktiv) return null
  return (
    <>
      {GRIFFE.map((griff) => {
        const istE = istEcke(griff)
        const tastatur = griff === 'bottom-right'
        return (
          <div
            key={griff}
            data-griff={griff}
            className="nodrag nopan"
            role={tastatur ? 'button' : undefined}
            tabIndex={tastatur ? 0 : undefined}
            aria-label={tastatur ? t('canvas.resize.grip', 'Resize') : undefined}
            title={
              istE
                ? t(
                    'canvas.resize.gripTitle',
                    'Drag to resize. Shift keeps the proportions, double-click resets, Esc cancels.',
                  )
                : undefined
            }
            onPointerDown={beiStart(griff)}
            onDoubleClick={(e) => {
              e.stopPropagation()
              props.onZuruecksetzen()
            }}
            onKeyDown={tastatur ? tasten : undefined}
            style={{
              position: 'absolute',
              ...lage(griff, ecke, kante),
              // Die globale 32-px-Regel fuer `[role='button']` (index.css)
              // gilt in FLOW-Pixeln und wuerde den Griff mit dem Zoom wieder
              // wachsen lassen (gemessen: 32 statt 18 px bei 100 %).
              minWidth: 0,
              minHeight: 0,
              cursor: ZEIGER[griff],
              touchAction: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'auto',
            }}
          >
            {istE && (
              <span
                aria-hidden="true"
                style={{
                  display: 'block',
                  flex: 'none',
                  width: eckeSichtbar,
                  height: eckeSichtbar,
                  background: farbe,
                  border: `${1 / zoom}px solid var(--cp-bg)`,
                  borderRadius: 'var(--cp-r-s)',
                  boxSizing: 'border-box',
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>
        )
      })}
    </>
  )
}
