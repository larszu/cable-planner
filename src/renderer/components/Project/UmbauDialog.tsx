// #1382 — Umbauliste: was vom Ist zum Soll zu tun ist, nach Handgriffen
// gruppiert, als CSV oder PDF für die Baustelle.

import { useMemo } from 'react'
import { FileDown, Wrench } from 'lucide-react'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { format, useTranslation } from '../../lib/i18n'
import { downloadBlob } from '../../lib/downloadBlob'
import { buildExportFilenameWithSuffix } from '../../lib/exportFilename'
import {
  UMBAU_AKTION_EN,
  UMBAU_AKTIONEN,
  umbauCsv,
  umbauListe,
  umbauStaende,
  type UmbauAktion,
} from '../../lib/umbau'
import { umbauPdf } from '../../lib/umbauPdf'

const AKTION_STIL: Record<UmbauAktion, string> = {
  abbau: 'text-cp-danger',
  neu: 'text-cp-ok',
  umstecken: 'text-cp-accent',
  umziehen: 'text-cp-accent',
  aendern: 'text-cp-warn',
}

export const UmbauDialog = () => {
  const t = useTranslation()
  const open = useUiStore((s) => s.umbauListe.open)
  const close = useUiStore((s) => s.closeUmbauListe)
  const project = useProjectStore((s) => s.project)

  const staende = useMemo(() => (open ? umbauStaende(project) : null), [open, project])
  const locationId = project.umbau?.locationId
  const raumName = locationId ? project.locations?.find((l) => l.id === locationId)?.name : undefined
  const schritte = useMemo(
    () => (staende ? umbauListe(staende.ist, staende.soll, locationId) : []),
    [staende, locationId],
  )

  if (!open) return null

  const titel = raumName
    ? format(t('umbau.list.titleRoom', 'Conversion list – {room}'), { room: raumName })
    : t('umbau.list.title', 'Conversion list')
  const dateiBasis = project.metadata.name || 'projekt'

  const exportCsv = () => {
    if (!staende) return
    downloadBlob(
      buildExportFilenameWithSuffix(dateiBasis, 'umbauliste', 'csv'),
      umbauCsv(staende.ist, staende.soll, locationId),
      'text/csv;charset=utf-8',
    )
  }
  const exportPdf = () => {
    if (!staende) return
    downloadBlob(
      buildExportFilenameWithSuffix(dateiBasis, 'umbauliste', 'pdf'),
      umbauPdf(staende.ist, staende.soll, { titel, locationId }),
      'application/pdf',
    )
  }

  const aktionText = (a: UmbauAktion) => t(`umbau.action.${a}`, UMBAU_AKTION_EN[a])

  return (
    <ModalShell
      open={open}
      onClose={close}
      title={titel}
      titleIcon={<Icon icon={Wrench} size="sm" />}
      maxWidth="3xl"
      draggableKey="cable-planner:modal-pos:umbau"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button leftIcon={FileDown} disabled={!staende} onClick={exportCsv}>
            {t('umbau.list.exportCsv', 'Export CSV')}
          </Button>
          <Button variant="primary" leftIcon={FileDown} disabled={!staende} onClick={exportPdf}>
            {t('umbau.list.exportPdf', 'Export PDF')}
          </Button>
        </div>
      }
    >
      {!staende ? (
        <p className="py-6 text-center text-cp-xs text-cp-text-faint">
          {t('umbau.list.none', 'No conversion in progress. Create a target state first.')}
        </p>
      ) : schritte.length === 0 ? (
        <p className="py-6 text-center text-cp-xs text-cp-text-faint">
          {t('umbau.list.empty', 'As-is and target are the same — nothing to do yet. Edit the target state on the canvas.')}
        </p>
      ) : (
        <div className="flex flex-col gap-4 text-cp-xs">
          {UMBAU_AKTIONEN.map((aktion) => {
            const gruppe = schritte.filter((s) => s.aktion === aktion)
            if (gruppe.length === 0) return null
            return (
              <section key={aktion}>
                <h3 className={`mb-1 font-semibold ${AKTION_STIL[aktion]}`}>
                  {aktionText(aktion)} · {gruppe.length}
                </h3>
                <ul className="divide-y divide-cp-border-muted rounded-cp-card border border-cp-border">
                  {gruppe.map((s, i) => (
                    <li key={`${s.id}-${i}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 px-2 py-1.5">
                      <span className="min-w-0">
                        <span className="font-medium text-cp-text">{s.label}</span>
                        {s.raum && <span className="ml-1 text-cp-text-faint">· {s.raum}</span>}
                      </span>
                      <span className="min-w-0 text-cp-text-secondary">
                        {/* Untereinander statt mit Pfeil dazwischen: ein Kabelweg
                            trägt selbst schon einen Pfeil. */}
                        {s.vorher && s.nachher ? (
                          <>
                            <span className="block text-cp-text-muted line-through decoration-cp-text-faint">{s.vorher}</span>
                            <span className="block">{s.nachher}</span>
                          </>
                        ) : (
                          s.vorher || s.nachher
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </ModalShell>
  )
}
