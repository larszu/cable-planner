// ───────────────────────────────────────────────────────────────────────────
// Eigene Vorlagen einreichen (#878) — Ziel Datei ODER Geraetebibliothek.
//
// Die Pruefung davor ist dieselbe wie beim Datei-Weg (`baueEinreichung` →
// `pruefeVorlage`); was sie nicht besteht, erscheint hier mit Grund und geht
// weder in die Datei noch an den Server.
//
// Die Bibliothek verlangt Hersteller und Modell getrennt; die Vorlagen dieser
// App kennen nur einen Namen. Der Dialog schlaegt die Trennung vor (erstes
// Wort = Hersteller), der Nutzer korrigiert. Der Datenblattlink ist der der
// Vorlage — ohne ihn kaeme sie gar nicht bis hierher.
// ───────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Icon } from '../shared/Icon'
import { format, useTranslation } from '../../lib/i18n'
import { cablePlannerApi } from '../../lib/bridge'
import { downloadBlob } from '../../lib/downloadBlob'
import { deviceUrl } from '../../lib/deviceLibraryClient'
import { effectiveServer, errorText, guidelinesUrl, proposalFor } from '../../lib/deviceLibrary'
import { namenFuer } from '../../lib/deviceLibraryUpload'
import type { Einreichung } from '../../lib/vorlagenEinreichung'
import type { DeviceLibraryErrorCode } from '../../types/deviceLibrary'
import { useSettingsStore } from '../../store/settingsStore'
import { useDeviceLibraryStore } from '../../store/deviceLibraryStore'
import { useUiStore } from '../../store/uiStore'
import { DialogActions, ModalShell } from '../shared/ModalShell'
import { Button } from '../shared/Button'

type Ergebnis = { ok: true; slug: string } | { ok: false; text: string; code: DeviceLibraryErrorCode }

interface Zeile {
  auswahl: boolean
  manufacturer: string
  model: string
  ergebnis?: Ergebnis
}

const feld = 'min-w-0 flex-1 border border-cp-border bg-cp-surface-3 px-2 py-1 text-cp-xs'

/** Geoeffnet ueber `mountModal` (siehe `LocalEquipmentTab`). */
export const DeviceLibrarySubmitDialog = ({ paket, total, onClose }: { paket: Einreichung; total: number; onClose: () => void }) => {
  const t = useTranslation()
  const server = effectiveServer(useSettingsStore((s) => s.deviceLibraryUrl))
  const session = useDeviceLibraryStore((s) => s.session)
  const refreshSession = useDeviceLibraryStore((s) => s.refreshSession)
  const setNames = useDeviceLibraryStore((s) => s.setNames)
  const uploads = useDeviceLibraryStore((s) => s.uploads)
  const [zeilen, setZeilen] = useState<Zeile[]>(() =>
    paket.eintraege.map((e) => ({ auswahl: true, ...namenFuer(uploads, e.vorlage) })),
  )
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void refreshSession(server)
  }, [server, refreshSession])

  const signedIn = session === 'signed-in' || session === 'unverified'
  const setZeile = (i: number, patch: Partial<Zeile>) =>
    setZeilen((z) => z.map((row, j) => (j === i ? { ...row, ...patch } : row)))
  const bereit = zeilen.filter((z) => z.auswahl && !z.ergebnis?.ok && z.manufacturer.trim() && z.model.trim())

  const senden = async () => {
    setBusy(true)
    try {
      for (let i = 0; i < zeilen.length; i += 1) {
        const z = zeilen[i]
        if (!z.auswahl || z.ergebnis?.ok || !z.manufacturer.trim() || !z.model.trim()) continue
        const vorlage = paket.eintraege[i].vorlage
        // Die Trennung gilt auch fuer das automatische Hochladen danach.
        setNames(server, vorlage.name, { manufacturer: z.manufacturer, model: z.model })
        const { core, facet } = proposalFor(vorlage, z)
        const r = await cablePlannerApi.deviceLibrary.propose(server, core, facet)
        setZeile(i, { ergebnis: r.ok ? { ok: true, slug: r.value.slug } : { ok: false, text: errorText(r, t), code: r.code } })
        if (!r.ok && r.code === 'not-signed-in') {
          await refreshSession(server)
          break
        }
      }
    } finally {
      setBusy(false)
    }
  }

  const alsDatei = () =>
    downloadBlob('cable-planner-devices.submission.json', JSON.stringify(paket, null, 2), 'application/json')

  return (
    <ModalShell
      open
      onClose={onClose}
      title={t('library.submit.title', 'Submit templates')}
      maxWidth="2xl"
      zIndex={10000}
      scrollBody={false}
      bodyClassName="flex flex-col"
      footer={<DialogActions>
          <Button onClick={onClose}>
            {t('common.close', 'Close')}
          </Button>
          <Button onClick={alsDatei} disabled={paket.eintraege.length === 0}>
            {t('deviceLibrary.saveFile', 'Save submission file')}
          </Button>
          <Button variant="primary"
            onClick={() => void senden()}
            disabled={busy || !signedIn || bereit.length === 0}
          >
            {busy
              ? t('deviceLibrary.sending', 'Sending…')
              : format(t('deviceLibrary.send', 'Send {n} to device library'), { n: bereit.length })}
          </Button>
        </DialogActions>}
    >
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-cp-xs">
          <p>
            {format(t('library.submit.summary', '{n} of {total} templates can be submitted.'), {
              n: paket.eintraege.length,
              total,
            })}
          </p>
          {paket.uebersprungen.length > 0 && (
            <ul className="space-y-0.5 text-cp-warn">
              {paket.uebersprungen.map((u) => (
                <li key={u.name}>— {u.name}: {u.gruende[0] ?? ''}</li>
              ))}
            </ul>
          )}

          {paket.eintraege.length > 0 && (
            <>
              <p className="text-cp-text-muted">
                {t(
                  'deviceLibrary.submitNames',
                  'The device library lists manufacturer and model separately. Check the split suggested from the template name.',
                )}
              </p>
              <ul className="space-y-2">
                {paket.eintraege.map((e, i) => {
                  const z = zeilen[i]
                  return (
                    <li key={`${e.vorlage.name}-${i}`} className="border border-cp-border-muted p-2">
                      <label className="flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={z.auswahl}
                          disabled={busy || z.ergebnis?.ok}
                          onChange={(ev) => setZeile(i, { auswahl: ev.target.checked })}
                        />
                        <span className="truncate">{e.vorlage.name}</span>
                      </label>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <input
                          value={z.manufacturer}
                          onChange={(ev) => setZeile(i, { manufacturer: ev.target.value })}
                          disabled={busy || z.ergebnis?.ok}
                          placeholder={t('deviceLibrary.manufacturer', 'Manufacturer')}
                          aria-label={t('deviceLibrary.manufacturer', 'Manufacturer')}
                          className={feld}
                        />
                        <input
                          value={z.model}
                          onChange={(ev) => setZeile(i, { model: ev.target.value })}
                          disabled={busy || z.ergebnis?.ok}
                          placeholder={t('deviceLibrary.model', 'Model')}
                          aria-label={t('deviceLibrary.model', 'Model')}
                          className={feld}
                        />
                      </div>
                      <div className="mt-1 truncate text-cp-text-faint">
                        {format(t('deviceLibrary.datasheet', 'Datasheet: {url}'), { url: e.vorlage.manufacturerUrl ?? '' })}
                      </div>
                      {e.hinweise.map((h) => (
                        <div key={h} className="text-cp-text-muted">{h}</div>
                      ))}
                      {z.ergebnis?.ok && (
                        <div className="mt-1 flex items-center gap-2 text-cp-accent">
                          {t('deviceLibrary.submitted', 'Submitted — it is visible to others once a moderator approves it.')}
                          <a
                            href={deviceUrl(server, z.ergebnis.slug)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 hover:underline"
                          >
                            <Icon icon={ExternalLink} size="xs" /> {t('deviceLibrary.devicePage', 'Page')}
                          </a>
                        </div>
                      )}
                      {z.ergebnis && !z.ergebnis.ok && (
                        <div className="mt-1 text-cp-danger" role="alert">
                          {z.ergebnis.text}
                          {z.ergebnis.code === 'guidelines-outdated' && (
                            <>
                              {' '}
                              <a
                                href={guidelinesUrl(server)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-cp-accent hover:underline"
                              >
                                <Icon icon={ExternalLink} size="xs" /> {t('deviceLibrary.guidelines', 'Open guidelines')}
                              </a>
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {paket.eintraege.length > 0 && !signedIn && session !== 'unknown' && (
            <div className="border border-cp-border-muted bg-cp-surface-2 p-2 text-cp-text-muted">
              {t(
                'deviceLibrary.submitSignIn',
                'To send templates to the device library, sign in first. Saving a submission file works without an account.',
              )}{' '}
              <button
                type="button"
                className="text-cp-accent hover:underline"
                onClick={() => {
                  onClose()
                  useUiStore.getState().openSettings('deviceLibrary')
                }}
              >
                {t('deviceLibrary.openSettings', 'Sign in…')}
              </button>
            </div>
          )}
        </div>
    </ModalShell>
  )
}
