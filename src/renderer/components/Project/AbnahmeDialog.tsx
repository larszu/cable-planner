// #1464 — Abnahme eines festen Planstands: offene Punkte, Crew-Bestätigung,
// Kundenfreigabe, PDF. Alles optional; kein Feld sperrt etwas.

import { useState } from 'react'
import { FileDown, FileCheck, Plus } from 'lucide-react'
import { v4 as uuid } from 'uuid'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import type { ProjectRevision } from '../../types/project'
import { useProjectStore } from '../../store/projectStore'
import { SignaturFeld } from './SignaturFeld'
import { useTranslation } from '../../lib/i18n'
import { downloadBlob } from '../../lib/downloadBlob'
import { buildExportFilenameWithSuffix } from '../../lib/exportFilename'
import {
  abnahmeAusRevision,
  abnahmeFreigegeben,
  abnahmeHinweis,
  abnahmePdf,
  crewBestaetigt,
  kundeGibtFrei,
  mitOffenenPunkten,
  type Abnahme,
  type OffenerPunkt,
} from '../../lib/abnahmeFreigabe'

const tag = (iso: string) => iso.slice(0, 10)

export const AbnahmeDialog = ({
  revisionId,
  onClose,
}: {
  revisionId: string | null
  onClose: () => void
}) => {
  const rev = useProjectStore((s) => (s.project.revisions ?? []).find((r) => r.id === revisionId))
  if (!revisionId || !rev) return null
  return <AbnahmeInhalt key={revisionId} rev={rev} onClose={onClose} />
}

const AbnahmeInhalt = ({ rev, onClose }: { rev: ProjectRevision; onClose: () => void }) => {
  const t = useTranslation()
  const project = useProjectStore((s) => s.project)
  const saveAbnahme = useProjectStore((s) => s.saveAbnahme)
  const vorhanden = (project.abnahmen ?? []).find((a) => a.revisionId === rev.id)
  const [entwurf] = useState(() => vorhanden ?? abnahmeAusRevision(rev, uuid(), new Date()))
  const [punkte, setPunkte] = useState<OffenerPunkt[]>(entwurf.offenePunkte)
  const [crewName, setCrewName] = useState('')
  const [kundeName, setKundeName] = useState('')
  const [crewBild, setCrewBild] = useState<string>()
  const [kundeBild, setKundeBild] = useState<string>()

  const basis: Abnahme = vorhanden ?? entwurf
  const gesperrt = abnahmeFreigegeben(basis)
  const hinweis = abnahmeHinweis(basis, project)

  const speichern = (a: Abnahme) => saveAbnahme(a)
  const setzePunkt = (i: number, patch: Partial<OffenerPunkt>) =>
    setPunkte((p) => p.map((x, j) => (i === j ? { ...x, ...patch } : x)))
  const mitPunkten = () => mitOffenenPunkten(basis, punkte)

  return (
    <ModalShell
      open
      onClose={onClose}
      title={`${t('freigabe.title', 'Acceptance')} - ${rev.label}`}
      titleIcon={<Icon icon={FileCheck} size="sm" />}
      maxWidth="2xl"
      footer={
        <div className="flex justify-end">
          <Button
            variant="primary"
            leftIcon={FileDown}
            onClick={() =>
              downloadBlob(
                buildExportFilenameWithSuffix(project.metadata.name || 'projekt', 'abnahme', 'pdf'),
                abnahmePdf(mitPunkten(), t),
                'application/pdf',
              )
            }
          >
            {t('freigabe.pdf', 'Export PDF')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-cp-xs">
        <p className="text-cp-text-muted">
          {basis.anzahlGeraete} {t('freigabe.devices', 'devices')}, {basis.anzahlKabel}{' '}
          {t('freigabe.cables', 'cables')}
        </p>
        {hinweis && !gesperrt && (
          <p className="text-cp-warn">
            {hinweis === 'plan-geaendert'
              ? t('freigabe.changed', 'The plan has changed since this revision. The acceptance covers the revision only.')
              : t('freigabe.missing', 'The revision no longer exists. The acceptance document stays as it is.')}
          </p>
        )}
        {hinweis && gesperrt && (
          <p className="text-cp-text-muted">
            {t('freigabe.frozen', 'Signed. Later plan changes do not affect this document.')}
          </p>
        )}

        <div>
          <div className="mb-1 font-semibold text-cp-text-secondary">
            {t('freigabe.open.title', 'Open items')}
          </div>
          {punkte.map((p, i) => (
            <div key={i} className="mb-1 flex gap-2">
              <input
                value={p.punkt}
                disabled={gesperrt}
                onChange={(e) => setzePunkt(i, { punkt: e.target.value })}
                className="flex-1 border border-cp-border bg-cp-surface-3 px-2 py-1"
              />
              <input
                value={p.zustaendig}
                disabled={gesperrt}
                placeholder={t('freigabe.owner', 'Responsible')}
                onChange={(e) => setzePunkt(i, { zustaendig: e.target.value })}
                className="w-40 border border-cp-border bg-cp-surface-3 px-2 py-1"
              />
            </div>
          ))}
          {!gesperrt && (
            <Button
              leftIcon={Plus}
              onClick={() => setPunkte((p) => [...p, { punkt: '', zustaendig: '' }])}
            >
              {t('freigabe.addItem', 'Add item')}
            </Button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1 font-semibold text-cp-text-secondary">
              {t('freigabe.crew', 'Crew confirmation')}
            </div>
            {basis.crew ? (
              <div>
                {basis.crew.bild && (
                  <img src={basis.crew.bild} alt="" className="mb-1 h-12 border border-cp-border bg-white" />
                )}
                <p>
                  {basis.crew.name}, {tag(basis.crew.datum)}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <SignaturFeld onChange={setCrewBild} />
              <div className="flex gap-2">
                <input
                  value={crewName}
                  onChange={(e) => setCrewName(e.target.value)}
                  placeholder={t('freigabe.name', 'Name')}
                  className="flex-1 border border-cp-border bg-cp-surface-3 px-2 py-1"
                />
                <Button
                  disabled={!crewName.trim()}
                  onClick={() => speichern(crewBestaetigt(mitPunkten(), crewName, new Date(), crewBild))}
                >
                  {t('freigabe.confirm', 'Confirm')}
                </Button>
              </div>
              </div>
            )}
          </div>
          <div>
            <div className="mb-1 font-semibold text-cp-text-secondary">
              {t('freigabe.client', 'Client approval')}
            </div>
            {basis.kunde ? (
              <div>
                {basis.kunde.bild && (
                  <img src={basis.kunde.bild} alt="" className="mb-1 h-12 border border-cp-border bg-white" />
                )}
                <p>
                  {basis.kunde.name}, {tag(basis.kunde.datum)}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <SignaturFeld onChange={setKundeBild} />
              <div className="flex gap-2">
                <input
                  value={kundeName}
                  onChange={(e) => setKundeName(e.target.value)}
                  placeholder={t('freigabe.name', 'Name')}
                  className="flex-1 border border-cp-border bg-cp-surface-3 px-2 py-1"
                />
                <Button
                  variant="primary"
                  disabled={!kundeName.trim()}
                  onClick={() => speichern(kundeGibtFrei(mitPunkten(), kundeName, new Date(), kundeBild))}
                >
                  {t('freigabe.approve', 'Approve')}
                </Button>
              </div>
              </div>
            )}
          </div>
        </div>
        {!gesperrt && (
          <div>
            <Button onClick={() => speichern(mitPunkten())}>
              {t('freigabe.save', 'Save')}
            </Button>
          </div>
        )}
      </div>
    </ModalShell>
  )
}
