// ───────────────────────────────────────────────────────────────────────────
// Einstellungen → Lizenz (Issue #1485). Hilfe → Lizenz… führt hierher.
//
// Edition, Lizenzdatei einspielen oder entfernen, was Pro in dieser Version
// freischaltet, und der Weg zum Kauf. Geprüft wird offline (lib/lizenz.ts).
// ───────────────────────────────────────────────────────────────────────────
import { useState } from 'react'
import { ExternalLink, FileKey } from 'lucide-react'
import { Icon } from '../../shared/Icon'
import { SettingsCard } from '../SettingsCard'
import { format, useTranslation } from '../../../lib/i18n'
import { useUiStore } from '../../../store/uiStore'
import {
  ABGEFRAGT,
  FREIE_PROJEKTE,
  KAUFEN_URL,
  angelegteProjekte,
  einspielen,
  entfernen,
  laeuftAlsPro,
  lizenzpflichtAn,
  lizenzText,
  useLizenzStand,
  zustand,
} from '../../../lib/lizenz'
import { proSatz } from '../../../lib/proHinweis'
import { openFilePicker } from '../../../lib/pickFile'

export const LizenzTab = () => {
  const t = useTranslation()
  const lang = useUiStore((s) => s.language)
  const sprache = lang === 'de' ? 'de' : 'en'
  useLizenzStand()
  const [meldung, setMeldung] = useState<string | null>(null)
  const pro = laeuftAlsPro()
  const pflicht = lizenzpflichtAn()
  const ergebnis = zustand()

  const waehle = async () => {
    const f = await openFilePicker('.lzlizenz,application/json,text/plain')
    if (!f) return
    const e = await einspielen(await f.text())
    setMeldung(
      e.behalten
        ? format(
            t('lizenz.behalten', 'This licence file is older than the installed one. The newer one (updates until {bis}) stays.'),
            { bis: e.lizenz?.updatesBis ?? '' },
          )
        : lizenzText(sprache, e),
    )
  }

  const knopf =
    'inline-flex items-center gap-1 rounded-cp-control border border-cp-border px-3 py-1.5 text-cp-xs text-cp-text hover:bg-cp-surface-2'

  return (
    <div className="space-y-3">
      <SettingsCard
        title={pro ? t('lizenz.edition.pro', 'Edition: Pro') : t('lizenz.edition.free', 'Edition: Free')}
        description={
          pflicht
            ? t('lizenz.pflicht.an', 'Pro functions need a licence file. The check runs offline, without an account.')
            : t('lizenz.pflicht.aus', 'All functions are free to use until sales start.')
        }
      >
        <p className="mb-2 text-cp-xs text-cp-text-muted" data-testid="lizenz-status">
          {ergebnis ? lizenzText(sprache, ergebnis) : t('lizenz.free', 'Free – no expiry, no account.')}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={knopf} onClick={() => void waehle()}>
            <Icon icon={FileKey} size="sm" />
            {t('lizenz.einspielen', 'Load licence file…')}
          </button>
          <a className={knopf} target="_blank" rel="noopener noreferrer" href="https://lizenz.zumpelars.de/anfrage?produkt=lz-cable-planner">
            {sprache === 'de' ? 'Kostenlose Pro-Lizenz anfragen' : 'Request a free Pro licence'}
          </a>
          {ergebnis && (
            <button
              type="button"
              className={knopf}
              onClick={() => {
                entfernen()
                setMeldung(t('lizenz.entfernt', 'Licence removed. The app runs as Free; your projects are unchanged.'))
              }}
            >
              {t('lizenz.entfernen', 'Remove licence')}
            </button>
          )}
          {/* Der Kaufweg erscheint erst mit der Lizenzpflicht: sie geht zum
              Shop-Start an, vorher führte der Link in einen Shop, der noch
              nichts verkauft (#1540). */}
          {pflicht && (
            <a href={KAUFEN_URL} target="_blank" rel="noopener noreferrer" className={knopf}>
              <Icon icon={ExternalLink} size="sm" />
              {t('lizenz.kaufen', 'Buy Pro')}
            </a>
          )}
        </div>
        {meldung && (
          <p className="mt-2 text-cp-xs text-cp-text" role="status">
            {meldung}
          </p>
        )}
      </SettingsCard>

      <SettingsCard
        title={t('lizenz.grenze.titel', 'Free and Pro')}
        description={t(
          'lizenz.grenze.free',
          'Free: drawing, the built-in catalogue, cable list and one project. Existing projects always stay open, editable and exportable.',
        )}
      >
        <ul className="list-disc space-y-1 pl-4 text-cp-xs text-cp-text-muted">
          {ABGEFRAGT.map((f) => (
            <li key={f}>{proSatz(f, t)}</li>
          ))}
        </ul>
        <p className="mt-2 text-cp-xs text-cp-text-faint">
          {format(t('lizenz.projekte.zaehler', 'New projects created here: {n} (Free includes {frei}).'), {
            n: String(angelegteProjekte()),
            frei: String(FREIE_PROJEKTE),
          })}
        </p>
      </SettingsCard>
    </div>
  )
}
