// #1355 — PDU-Summen je Stromkreis; nur sichtbar, wenn Geraete Steckplaetze haben.
import { useMemo } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { useTranslation } from '../../lib/i18n'
import { pduBilanz, pduHinweise } from '../../lib/rackPdu'

export const RackPduFooter = () => {
  const t = useTranslation()
  const equipment = useProjectStore((s) => s.project.equipment)
  const b = useMemo(() => pduBilanz(equipment), [equipment])
  if (b.zeilen.length === 0) return null
  const hinweis = pduHinweise(b)
  return (
    <div className="text-cp-xs text-cp-text-muted">
      {t('rackEditor.pdu', 'PDU')}:{' '}
      {b.kreise.map((k) => (
        <span key={`${k.pdu}/${k.circuit}`} className="mr-2" title={`${k.geraete.join(', ')} · ${k.limitA} A`}>
          <b className="text-cp-text-bright">{k.pdu}{k.circuit ? ` ${k.circuit}` : ''}</b> {Math.round(k.watts)} W · {k.amps.toFixed(1)} A
        </span>
      ))}
      {hinweis.length > 0 && <span className="text-cp-warning">({hinweis.join('; ')})</span>}
    </div>
  )
}
