import { useState } from 'react'
import { signalLegende } from '../../lib/signalLegende'
import { ControlButton, Controls, Panel, useReactFlow, useStore, useStoreApi, type Edge, type ReactFlowState } from 'reactflow'
import { List, Lock, Maximize, Minus, Plus, Unlock } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { useTranslation } from '../../lib/i18n'

/**
 * ReactFlow-Zoomleiste mit uebersetzten Tooltips.
 *
 * `<Controls />` aus ReactFlow 11 schreibt "zoom in", "fit view" usw. fest
 * ins title/aria-label und bietet keinen Prop dafuer. Deshalb die vier
 * Knoepfe hier nachgebaut, mit demselben Verhalten wie im Original.
 */
const selector = (s: ReactFlowState) => ({
  isInteractive: s.nodesDraggable || s.nodesConnectable || s.elementsSelectable,
  minZoomReached: s.transform[2] <= s.minZoom,
  maxZoomReached: s.transform[2] >= s.maxZoom,
})

export const TranslatedControls = ({ kanten }: { kanten?: Edge[] }) => {
  const [zeige, setZeige] = useState(false)
  const legende = zeige && kanten ? signalLegende(kanten) : []
  const t = useTranslation()
  const store = useStoreApi()
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const { isInteractive, minZoomReached, maxZoomReached } = useStore(selector, shallow)
  const zoomInLabel = t('canvas.controls.zoomIn', 'Zoom in')
  const zoomOutLabel = t('canvas.controls.zoomOut', 'Zoom out')
  const fitLabel = t('canvas.controls.fitView', 'Fit view')
  const lockLabel = t('canvas.controls.toggleInteractivity', 'Toggle interactivity')
  const titel = t('canvas.controls.legend', 'Signal legend')
  return (
    <>
      <Controls showZoom={false} showFitView={false} showInteractive={false}>
        <ControlButton onClick={() => zoomIn()} title={zoomInLabel} aria-label={zoomInLabel} disabled={maxZoomReached}>
          <Plus />
        </ControlButton>
        <ControlButton onClick={() => zoomOut()} title={zoomOutLabel} aria-label={zoomOutLabel} disabled={minZoomReached}>
          <Minus />
        </ControlButton>
        <ControlButton onClick={() => fitView()} title={fitLabel} aria-label={fitLabel}>
          <Maximize />
        </ControlButton>
        <ControlButton
          onClick={() =>
            store.setState({
              nodesDraggable: !isInteractive,
              nodesConnectable: !isInteractive,
              elementsSelectable: !isInteractive,
            })
          }
          title={lockLabel}
          aria-label={lockLabel}
        >
          {isInteractive ? <Unlock /> : <Lock />}
        </ControlButton>
        {kanten && <ControlButton onClick={() => setZeige(!zeige)} title={titel} aria-label={titel} aria-expanded={zeige}>
          <List />
        </ControlButton>}
      </Controls>
      {kanten && zeige && (
        <Panel position="bottom-left" className="react-flow__controls" style={{ marginLeft: 70 }}>
          <section aria-label={titel} className="nowheel nopan nodrag max-h-[45vh] w-56 max-w-[65vw] overflow-auto p-2 text-cp-xs text-cp-text">
            <strong>{titel}</strong>
            {legende.length === 0 && <p>{t('canvas.controls.noSignals', 'No visible cables')}</p>}
            {legende.map((z, i) => <div key={i} className="mt-1 flex items-center gap-2">
              <svg width="32" height="8" className="shrink-0" aria-hidden="true">
                <line x2="32" y1="4" y2="4" stroke={z.farbe} strokeWidth="3" strokeDasharray={z.muster} />
              </svg>
              <span className="flex-1 break-words">{z.label}</span>
              <span>{z.zahl}</span>
            </div>)}
          </section>
        </Panel>
      )}
    </>
  )
}
