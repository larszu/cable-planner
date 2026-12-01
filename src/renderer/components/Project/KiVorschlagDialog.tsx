// #1384 — was die KI am bestehenden Plan aendern will, zur Bestaetigung.
// Kommt aus dem KI-Modus (AiPlanGenDialog) oder ueber MCP (`edit_plan`).
// Die Vorschau wird bei jedem Zeichnen gegen den Plan von jetzt gerechnet —
// dieselbe Rechnung, die „Übernehmen" ausfuehrt.
import { Sparkles } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { useTranslation } from '../../lib/i18n'
import { useRaster } from '../../lib/aktuellesRaster'
import { planeBearbeitung } from '../../lib/planBearbeitung'
import { uebernehmeKiVorschlag, verwerfeKiVorschlag } from '../../lib/kiVorschlag'

export const KiVorschlagDialog = () => {
  const t = useTranslation()
  const vorschlag = useUiStore((s) => s.kiVorschlag)
  const project = useProjectStore((s) => s.project)
  const raster = useRaster()
  if (!vorschlag) return null
  const v = planeBearbeitung(project, vorschlag.bearbeitungen, raster, vorschlag.auswahl)

  return (
    <ModalShell
      open
      onClose={verwerfeKiVorschlag}
      title={t('kiEdit.title', 'Proposed changes')}
      titleIcon={<Icon icon={Sparkles} size="sm" />}
      maxWidth="xl"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={verwerfeKiVorschlag}>
            {t('kiEdit.discard', 'Discard')}
          </Button>
          <Button variant="primary" onClick={() => uebernehmeKiVorschlag()} disabled={v.aenderungen.length === 0}>
            {t('kiEdit.apply', 'Apply')}
          </Button>
        </div>
      }
    >
      <div data-testid="ki-vorschlag" className="flex flex-col gap-2 text-cp-xs">
        <ul className="flex flex-col gap-1 text-cp-text-secondary">
          {v.aenderungen.map((a, i) => (
            <li key={i}>• {a.text}</li>
          ))}
        </ul>
        {v.hinweise.length > 0 && (
          <ul className="flex flex-col gap-1 text-cp-text-muted">
            {v.hinweise.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        )}
        {v.abgelehnt.length > 0 && (
          <ul className="flex flex-col gap-1 text-cp-warn">
            {v.abgelehnt.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
        <p className="text-cp-text-muted">{t('kiEdit.undoHint', 'Applied as one step - Ctrl+Z takes it back.')}</p>
      </div>
    </ModalShell>
  )
}
