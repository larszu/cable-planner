import { memo } from 'react'
import type { NodeProps } from 'reactflow'
import { Check, NotebookPen } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'

export type NotizMarkeData = { notizId: string; titel?: string; offen: boolean }

/**
 * #1356 — die Stelle einer Notiz im Plan. Offen orange, erledigt gruen; ein
 * Klick oeffnet sie, Ziehen verschiebt sie. Dieselbe Form wie die Fotomarke,
 * aber eckig im Kopf: man soll die beiden auf einen Blick unterscheiden.
 */
export const NotizMarkeNode = memo(({ data, selected }: NodeProps<NotizMarkeData>) => {
  const isLight = useUiStore((s) => s.canvasTheme) === 'light'
  const Zeichen = data.offen ? NotebookPen : Check
  return (
    <div
      data-testid="notiz-marke"
      title={data.titel}
      style={{
        width: 28,
        height: 28,
        borderRadius: 'var(--cp-r-s) var(--cp-r-s) var(--cp-r-s) 0',
        transform: 'rotate(-45deg)',
        background: data.offen ? '#f97316' : '#22c55e',
        border: `2px solid ${selected ? (isLight ? '#0f172a' : '#ffffff') : isLight ? '#ffffff' : '#0f172a'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      <Zeichen size={14} color="#0f172a" style={{ transform: 'rotate(45deg)' }} />
    </div>
  )
})
NotizMarkeNode.displayName = 'NotizMarkeNode'
