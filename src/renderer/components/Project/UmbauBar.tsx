// #1382 — Die Leiste eines laufenden Umbaus unten mittig im Canvas (oben
// liegt die verschiebbare Werkzeugleiste, die Ecken belegen Zoom und Minimap): Ist/Soll
// umschalten, Umbauliste öffnen, Soll übernehmen oder verwerfen. Erscheint
// nur, wenn ein Umbau läuft — sonst gibt es nichts umzuschalten.

import { useMemo } from 'react'
import { Check, ListChecks, X } from 'lucide-react'
import { Button } from '../shared/Button'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { projectHistory } from '../../store/projectHistory'
import { format, useTranslation } from '../../lib/i18n'
import { confirmDialog } from '../../lib/confirmDialog'
import { umbauListe, umbauStaende } from '../../lib/umbau'
import type { UmbauStand } from '../../types/project'

export const UmbauBar = () => {
  const t = useTranslation()
  const project = useProjectStore((s) => s.project)
  const umbau = project.umbau
  const staende = useMemo(() => (umbau ? umbauStaende(project) : null), [umbau, project])
  const anzahl = useMemo(
    () => (staende ? umbauListe(staende.ist, staende.soll, umbau?.locationId).length : 0),
    [staende, umbau?.locationId],
  )
  if (!umbau || !staende) return null

  const raumName = umbau.locationId
    ? project.locations?.find((l) => l.id === umbau.locationId)?.name
    : undefined

  // Undo über einen Wechsel hinweg mischte beide Stände — wie beim Laden
  // einer anderen Datei beginnt die Historie neu.
  const schalte = (ziel: UmbauStand) => {
    useProjectStore.getState().switchUmbau(ziel)
    projectHistory.reset()
  }

  const uebernehmen = async () => {
    const ok = await confirmDialog(t('umbau.accept.confirm', 'Conversion done?'), {
      body: t(
        'umbau.accept.body',
        'The target becomes the plan and is committed as an as-built revision. The old as-is state stays in the revision history.',
      ),
      okLabel: t('umbau.accept', 'Accept target'),
    })
    if (!ok) return
    useProjectStore.getState().acceptUmbau()
    projectHistory.reset()
  }

  const verwerfen = async () => {
    const ok = await confirmDialog(t('umbau.discard.confirm', 'Discard the target state?'), {
      body: t('umbau.discard.body', 'The plan returns to the as-is state. All changes made to the target are lost.'),
      okLabel: t('umbau.discard', 'Discard'),
      destructive: true,
    })
    if (!ok) return
    useProjectStore.getState().discardUmbau()
    projectHistory.reset()
  }

  return (
    <div
      role="region"
      aria-label={t('umbau.bar.label', 'Conversion')}
      className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex w-max max-w-[calc(100%-16px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-cp-card border border-cp-border bg-cp-surface-raised px-2 py-1.5 text-cp-xs shadow-cp-2"
    >
      <span className="px-1 font-semibold text-cp-text">
        {raumName
          ? format(t('umbau.bar.titleRoom', 'Conversion · {room}'), { room: raumName })
          : t('umbau.bar.title', 'Conversion')}
      </span>
      <div className="cp-segment" role="group" aria-label={t('umbau.bar.switch', 'Show state')}>
        <button type="button" aria-pressed={umbau.offen === 'ist'} onClick={() => schalte('ist')}>
          {t('umbau.stage.ist', 'As-is')}
        </button>
        <button type="button" aria-pressed={umbau.offen === 'soll'} onClick={() => schalte('soll')}>
          {t('umbau.stage.soll', 'Target')}
        </button>
      </div>
      <Button leftIcon={ListChecks} onClick={() => useUiStore.getState().openUmbauListe()}>
        {format(t('umbau.bar.list', 'Conversion list ({n})'), { n: anzahl })}
      </Button>
      <Button variant="success" leftIcon={Check} onClick={() => void uebernehmen()}>
        {t('umbau.accept', 'Accept target')}
      </Button>
      <Button variant="ghost" leftIcon={X} onClick={() => void verwerfen()}>
        {t('umbau.discard', 'Discard')}
      </Button>
    </div>
  )
}
