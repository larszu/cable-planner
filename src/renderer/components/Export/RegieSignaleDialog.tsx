import { useMemo, useState, type ReactNode } from 'react'
import { Clapperboard, Download } from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import {
  buildRegieFile,
  buildRegieSignals,
  type RegieAudioRole,
  type RegieBereich,
  type RegieHinweis,
  type RegieOptionen,
  type RegieWahl,
} from '../../lib/regieSignale'
import { satzText } from '../../lib/satz'
import { downloadBlob } from '../../lib/downloadBlob'
import { buildExportFilename } from '../../lib/exportFilename'
import { format, useTranslation } from '../../lib/i18n'
import { Button } from '../shared/Button'
import { Icon } from '../shared/Icon'
import { DialogActions, ModalShell } from '../shared/ModalShell'

/**
 * Datei → „Signale für die Auto-Regie": zeigt, was `buildRegieSignals` im Plan
 * findet, und schreibt es als Datei.
 *
 * Was fehlt oder mehrdeutig ist, steht je Abschnitt darunter: die Datei selbst
 * laesst es weg, und ohne diesen Satz merkte es niemand vor der Sendung.
 * Eine Auswahl erscheint nur, wo der Plan wirklich mehrere Antworten hat.
 */
export const RegieSignaleDialog = ({ onClose }: { onClose: () => void }) => {
  const t = useTranslation()
  const project = useProjectStore((s) => s.project)
  const [opts, setOpts] = useState<RegieOptionen>({})
  const { equipment, cables, sourceIdentities, intercom } = project
  const r = useMemo(
    () => buildRegieSignals({ equipment, cables, sourceIdentities, intercom }, opts),
    [equipment, cables, sourceIdentities, intercom, opts],
  )
  const { inputs = [], multiview = [], audio = [], intercom: funk = [] } = r.signals
  const leer = Object.keys(r.signals).length === 0
  const setze = (teil: RegieOptionen) => setOpts((o) => ({ ...o, ...teil }))

  const speichern = () => {
    const datei = buildRegieFile(r, { appVersion: __APP_VERSION__, exportedAt: new Date().toISOString() })
    downloadBlob(
      buildExportFilename(project.metadata.name, 'avplan-regie.json'),
      JSON.stringify(datei, null, 2),
      'application/json',
    )
  }

  const rolle: Record<RegieAudioRole, string> = {
    mix: t('regie.role.mix', 'Mix'),
    click: t('regie.role.click', 'Click'),
    voice: t('regie.role.voice', 'Voice'),
    instrument: t('regie.role.instrument', 'Instrument'),
    ambience: t('regie.role.ambience', 'Ambience'),
    ignore: t('regie.role.ignore', 'Ignored'),
  }

  return (
    <ModalShell
      open
      onClose={onClose}
      title={t('regie.title', 'Signals for the auto director')}
      titleIcon={<Icon icon={Clapperboard} size="sm" />}
      maxWidth="3xl"
      footer={
        <DialogActions>
          <Button variant="primary" size="md" leftIcon={Download} onClick={speichern} disabled={leer}>
            {t('regie.save', 'Save file')}
          </Button>
        </DialogActions>
      }
    >
      <div className="flex flex-col gap-5">
        <Abschnitt
          bereich="inputs"
          titel={t('regie.section.inputs', 'Cameras on switcher inputs')}
          stand={format(t('regie.count.cameras', '{n} of {total} cameras'), { n: new Set(inputs.map((i) => i.cameraId ?? i.label)).size, total: r.cameras })}
          hinweise={r.hinweise}
        >
          <Wahl label={t('regie.pick.switcher', 'Switcher')} liste={r.switchers} wert={r.switcherId} onWahl={(switcherId) => setze({ switcherId, multiViewer: undefined })} />
          {inputs.map((i) => (
            <Zeile key={i.input} nummer={i.input} name={i.label} weg={r.inputPaths.get(i.input)} />
          ))}
        </Abschnitt>

        <Abschnitt
          bereich="multiview"
          titel={t('regie.section.multiview', 'Multiviewer tiles')}
          stand={format(t('regie.count.tiles', '{n} tiles'), { n: multiview.length })}
          hinweise={r.hinweise}
        >
          <Wahl
            label={t('regie.pick.multiviewer', 'Multiviewer')}
            liste={r.multiViewers}
            wert={r.multiViewer === undefined ? undefined : String(r.multiViewer)}
            onWahl={(id) => setze({ multiViewer: Number(id) })}
          />
          {multiview.length > 0 && (
            <div className="relative aspect-video w-full max-w-sm border border-cp-border bg-cp-surface-2">
              {multiview.map(({ rect, label, input }) => (
                <div
                  key={`${rect.x}:${rect.y}`}
                  className="absolute flex items-end overflow-hidden border border-cp-border p-1 text-cp-xs text-cp-text"
                  style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
                >
                  <span className="truncate" title={label}>{input === undefined ? label : `${input} · ${label}`}</span>
                </div>
              ))}
            </div>
          )}
        </Abschnitt>

        <Abschnitt
          bereich="audio"
          titel={t('regie.section.audio', 'Audio channels at the computer')}
          stand={format(t('regie.count.channels', '{n} channels'), { n: audio.length })}
          hinweise={r.hinweise}
        >
          <Wahl label={t('regie.pick.capture', 'Computer')} liste={r.captures} wert={r.captureId} onWahl={(captureId) => setze({ captureId })} />
          {r.einsZuEinsMoeglich && (
            <label className="flex items-start gap-2 text-cp-sm text-cp-text">
              <input
                type="checkbox"
                className="mt-1"
                checked={opts.einsZuEins ?? false}
                onChange={(e) => setze({ einsZuEins: e.target.checked })}
              />
              {t('regie.oneToOne', 'The desk is set 1:1: input n of the desk or stage box is channel n at the computer')}
            </label>
          )}
          {audio.map((a) => (
            <Zeile key={a.channel} nummer={a.channel} name={a.label} zusatz={a.role && rolle[a.role]} weg={r.audioPaths.get(a.channel)} />
          ))}
        </Abschnitt>

        <Abschnitt
          bereich="intercom"
          titel={t('regie.section.intercom', 'Intercom of the camera operators')}
          stand={format(t('regie.count.cameras', '{n} of {total} cameras'), { n: funk.length, total: r.cameras })}
          hinweise={r.hinweise}
        >
          {r.cueChannels.length > 0 && (
            <Wahl
              label={t('regie.pick.cue', 'Channel for camera cues')}
              liste={r.cueChannels}
              wert={opts.cueChannelId}
              leer={t('regie.pick.cue.none', 'Not chosen')}
              onWahl={(id) => setze({ cueChannelId: id || undefined })}
            />
          )}
          {funk.map((f) => (
            <Zeile key={f.cameraId ?? f.label} name={f.label} zusatz={f.channel} />
          ))}
        </Abschnitt>
      </div>
    </ModalShell>
  )
}

const Abschnitt = ({
  bereich,
  titel,
  stand,
  hinweise,
  children,
}: {
  bereich: RegieBereich
  titel: string
  stand: string
  hinweise: readonly RegieHinweis[]
  children: ReactNode
}) => {
  const t = useTranslation()
  const offen = hinweise.filter((h) => h.bereich === bereich)
  return (
    <section data-regie={bereich} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-cp-base font-semibold text-cp-text-bright">{titel}</h3>
        <span className="shrink-0 text-cp-xs text-cp-text-muted">{stand}</span>
      </div>
      {children}
      {offen.length > 0 && (
        <ul className="flex list-disc flex-col gap-1 pl-4 text-cp-sm text-cp-warn">
          {offen.map((h) => (
            <li key={h.message}>{satzText(h.satz, t)}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

const Zeile = ({ nummer, name, zusatz, weg }: { nummer?: number; name: string; zusatz?: string; weg?: string }) => (
  <div className="flex items-baseline gap-3 border-b border-cp-border-muted pb-1 text-cp-sm">
    {nummer !== undefined && <span className="w-8 shrink-0 text-right font-mono text-cp-text">{nummer}</span>}
    <div className="min-w-0 flex-1">
      <span className="text-cp-text">{name}</span>
      {weg && <div className="break-words text-cp-xs text-cp-text-muted">{weg}</div>}
    </div>
    {zusatz && <span className="shrink-0 text-cp-xs text-cp-text-secondary">{zusatz}</span>}
  </div>
)

/** Eine Auswahl; bei genau einer Moeglichkeit steht hier nichts. `leer` = „nichts gewaehlt" ist erlaubt. */
const Wahl = ({
  label,
  liste,
  wert,
  leer,
  onWahl,
}: {
  label: string
  liste: readonly RegieWahl[]
  wert?: string
  leer?: string
  onWahl: (id: string) => void
}) => {
  if (liste.length < 2) return null
  return (
    <label className="flex flex-wrap items-center gap-2 text-cp-sm text-cp-text-secondary">
      {label}
      <select
        value={wert ?? ''}
        onChange={(e) => onWahl(e.target.value)}
        className="min-w-0 border border-cp-border bg-cp-surface-1 px-2 py-1 text-cp-sm text-cp-text"
      >
        {leer !== undefined && <option value="">{leer}</option>}
        {liste.map((w) => (
          <option key={w.id} value={w.id}>{`${w.name} (${w.count})`}</option>
        ))}
      </select>
    </label>
  )
}
