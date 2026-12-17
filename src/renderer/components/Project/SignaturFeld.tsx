// #1464 — Zeichenfeld fuer eine handschriftliche Unterschrift (optional).
// Liefert ein kleines PNG als Data-URL; leer = keine Zeichnung. Maus, Stift
// und Touch ueber Pointer-Events. Kein Zwang: Name und Datum gelten auch ohne.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../../lib/i18n'
import { Button } from '../shared/Button'

const BREITE = 320
const HOEHE = 100

export const SignaturFeld = ({ onChange }: { onChange: (bild: string | undefined) => void }) => {
  const t = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const zeichnet = useRef(false)
  const [leer, setLeer] = useState(true)

  useEffect(() => {
    const c = canvas.current?.getContext('2d')
    if (!c) return
    c.lineWidth = 2
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = '#111'
  }, [])

  const punkt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * BREITE, y: ((e.clientY - r.top) / r.height) * HOEHE }
  }
  const los = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current?.getContext('2d')
    if (!c) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const p = punkt(e)
    zeichnet.current = true
    c.beginPath()
    c.moveTo(p.x, p.y)
    c.lineTo(p.x + 0.1, p.y + 0.1)
    c.stroke()
  }
  const weiter = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!zeichnet.current) return
    const c = canvas.current?.getContext('2d')
    if (!c) return
    const p = punkt(e)
    c.lineTo(p.x, p.y)
    c.stroke()
  }
  const ende = () => {
    if (!zeichnet.current) return
    zeichnet.current = false
    setLeer(false)
    onChange(canvas.current?.toDataURL('image/png'))
  }
  const loeschen = () => {
    canvas.current?.getContext('2d')?.clearRect(0, 0, BREITE, HOEHE)
    setLeer(true)
    onChange(undefined)
  }

  return (
    <div className="flex flex-col gap-1" data-testid="signaturfeld">
      <canvas
        ref={canvas}
        width={BREITE}
        height={HOEHE}
        aria-label={t('freigabe.sign.pad', 'Signature (optional)')}
        onPointerDown={los}
        onPointerMove={weiter}
        onPointerUp={ende}
        onPointerCancel={ende}
        className="w-full max-w-xs touch-none border border-cp-border bg-white"
      />
      <div className="flex items-center gap-2 text-cp-text-muted">
        <span>{t('freigabe.sign.hint', 'Optional: draw the signature. Name and date count without it.')}</span>
        {!leer && (
          <Button onClick={loeschen}>{t('freigabe.sign.clear', 'Clear')}</Button>
        )}
      </div>
    </div>
  )
}
