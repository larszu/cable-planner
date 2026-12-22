// ───────────────────────────────────────────────────────────────────────────
// Zugang zur uebrigen Mietsoftware (easyjob, HireHop, OnRent Events, Flex).
//
// EIN Speichern-Knopf fuer Adresse und Geheimnis zusammen: main haelt beim
// Speichern fest, fuer welche Adresse das Geheimnis gilt, und gibt es an
// keine andere weiter. Zwei Knoepfe liessen den Zustand „neue Adresse, altes
// Passwort" zu, der dann beim Testen scheitert.
// ───────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react'
import { cablePlannerApi } from '../../../lib/bridge'
import { erpFeldText } from '../../../lib/erpTexte'
import { ipcFehlerText } from '../../../lib/ipcFehler'
import { format, useTranslation } from '../../../lib/i18n'
import { useSettingsStore } from '../../../store/settingsStore'
import { useUiStore } from '../../../store/uiStore'
import type { ErpVendorId, ErpVendorInfo } from '../../../types/erp'
import { Button } from '../../shared/Button'
import { PanelHint } from '../../shared/PanelHint'
import { SettingsCard } from '../SettingsCard'

const EINGABE = 'mt-1 w-full rounded-cp-control border border-cp-border bg-cp-surface-3 p-2 font-mono text-cp-xs'

type Status = { text: string; ton: 'ok' | 'fehler' } | null

export const ErpCard = ({ onClose }: { onClose: () => void }) => {
  const t = useTranslation()
  const openErpAbgleich = useUiStore((s) => s.openErpAbgleich)
  const erpVendors = useSettingsStore((s) => s.erpVendors)
  const setErpVendorFelder = useSettingsStore((s) => s.setErpVendorFelder)

  const [anbieter, setAnbieter] = useState<ErpVendorInfo[]>([])
  const [wahl, setWahl] = useState<ErpVendorId | ''>('')
  const [offen, setOffen] = useState<Record<string, string>>({})
  const [geheim, setGeheim] = useState<Record<string, string>>({})
  const [hinterlegt, setHinterlegt] = useState<Record<string, boolean>>({})
  const [status, setStatus] = useState<Status>(null)
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    void cablePlannerApi.erp.vendors().then(setAnbieter)
  }, [])

  const waehlen = (vendor: ErpVendorId | '') => {
    setWahl(vendor)
    setOffen(vendor ? (erpVendors[vendor] ?? {}) : {})
    setGeheim({})
    setHinterlegt({})
    setStatus(null)
    if (vendor) void cablePlannerApi.erp.hasSecrets(vendor).then(setHinterlegt)
  }

  const aktiv = anbieter.find((a) => a.vendor === wahl)
  const allesDa =
    !!aktiv && aktiv.felder.every((f) => (f.geheim ? hinterlegt[f.key] : (erpVendors[aktiv.vendor]?.[f.key] ?? '').trim()))

  const mitStatus = async (auftrag: () => Promise<Status>) => {
    setLaeuft(true)
    setStatus(null)
    try {
      setStatus(await auftrag())
    } catch (fehler) {
      setStatus({ text: ipcFehlerText(fehler), ton: 'fehler' })
    } finally {
      setLaeuft(false)
    }
  }

  const speichern = () =>
    mitStatus(async () => {
      if (!aktiv) return null
      for (const f of aktiv.felder) {
        const wert = geheim[f.key]
        if (f.geheim && wert) await cablePlannerApi.erp.saveSecret(aktiv.vendor, f.key, wert, offen)
      }
      // Erst danach: war die Adresse unzulaessig, hat main schon abgelehnt.
      setErpVendorFelder(aktiv.vendor, offen)
      setGeheim({})
      setHinterlegt(await cablePlannerApi.erp.hasSecrets(aktiv.vendor))
      return { text: t('settings.erp.saved', 'Saved.'), ton: 'ok' }
    })

  const pruefen = () =>
    mitStatus(async () => {
      if (!aktiv) return null
      const e = await cablePlannerApi.erp.test(aktiv.vendor, erpVendors[aktiv.vendor] ?? {})
      const fehlt = e.fehlendePfade?.length
        ? ` ${format(t('settings.erp.missingPaths', 'Missing on this server: {paths}'), { paths: e.fehlendePfade.join(', ') })}`
        : ''
      return { text: e.meldung + fehlt, ton: e.ok ? 'ok' : 'fehler' }
    })

  const loeschen = () =>
    mitStatus(async () => {
      if (!aktiv) return null
      await cablePlannerApi.erp.deleteSecrets(aktiv.vendor)
      setHinterlegt(await cablePlannerApi.erp.hasSecrets(aktiv.vendor))
      return { text: t('settings.erp.deleted', 'Credentials deleted.'), ton: 'ok' }
    })

  return (
    <SettingsCard
      title={t('settings.erp.title', 'Other rental software')}
      description={t(
        'settings.erp.intro',
        'Reads reservations from easyjob, HireHop, OnRent Events (formerly Current RMS) and Flex and compares them with the plan. Read-only. Passwords and keys are stored in the OS keychain, never leave the main process and are only sent to the address they were saved for.',
      )}
    >
      <label className="block text-cp-base">
        {t('settings.erp.vendor', 'System')}
        <select
          value={wahl}
          onChange={(e) => waehlen(e.target.value as ErpVendorId | '')}
          className="mt-1 w-full rounded-cp-control border border-cp-border bg-cp-surface-3 p-2 text-cp-base"
        >
          <option value="">{t('settings.erp.pick', 'Choose…')}</option>
          {anbieter.map((a) => (
            <option key={a.vendor} value={a.vendor}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      {aktiv && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void speichern()
          }}
        >
          {aktiv.felder.map((f) => {
            const txt = erpFeldText(t, aktiv.vendor, f.key)
            return (
              <label key={f.key} className="mt-2 block text-cp-base">
                {txt.label}
                <input
                  type={f.geheim ? 'password' : 'text'}
                  value={(f.geheim ? geheim[f.key] : offen[f.key]) ?? ''}
                  onChange={(e) => {
                    const wert = e.target.value
                    if (f.geheim) setGeheim((alt) => ({ ...alt, [f.key]: wert }))
                    else setOffen((alt) => ({ ...alt, [f.key]: wert }))
                  }}
                  placeholder={
                    f.geheim && hinterlegt[f.key]
                      ? t('settings.erp.stored', 'Stored — enter a new one to replace it')
                      : txt.platzhalter
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className={EINGABE}
                />
                {txt.hinweis && <PanelHint className="mt-1 text-cp-xs text-cp-text-muted" text={txt.hinweis} />}
                {!f.geheim && /^\s*http:/i.test(offen[f.key] ?? '') && (
                  <span className="mt-1 block text-cp-xs text-cp-warn">
                    {t(
                      'settings.erp.httpWarning',
                      'With http:// the password travels unencrypted. Only use it inside your own network.',
                    )}
                  </span>
                )}
              </label>
            )
          })}

          {status && (
            <div
              role="status"
              className={`mt-2 rounded-cp-control border bg-cp-surface-2 p-2 text-cp-xs ${
                status.ton === 'ok' ? 'border-cp-ok text-cp-ok' : 'border-cp-danger text-cp-danger'
              }`}
            >
              {status.text}
            </div>
          )}

          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={laeuft}>
              {t('common.save', 'Save')}
            </Button>
            <Button type="button" variant="ghost" disabled={laeuft || !allesDa} onClick={() => void pruefen()}>
              {t('settings.erp.test', 'Test connection')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={laeuft || !allesDa}
              onClick={() => {
                openErpAbgleich()
                onClose()
              }}
            >
              {t('settings.erp.compare', 'Compare with plan…')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={laeuft || !Object.values(hinterlegt).some(Boolean)}
              onClick={() => void loeschen()}
            >
              {t('settings.erp.delete', 'Delete credentials')}
            </Button>
          </div>
        </form>
      )}
    </SettingsCard>
  )
}
