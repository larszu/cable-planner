// ───────────────────────────────────────────────────────────────────────────
// #1240 Stufe 2 — die Innenansicht als zweite Ebene im Canvas.
//
// Hausregel „Steuerung am Geraet im Canvas“: keine zweite App, kein Dialog.
// Ein Doppelklick auf den Mischer (bzw. „Innenansicht“ im Kontextmenue)
// legt diese Ebene ueber den Plan; die Brotkrumen „Plan › Geraet“ fuehren
// zurueck. Der Zustand liegt am Geraet im Projekt (`EquipmentItem.switching`).
// Mischer und Kreuzschiene haben getrennte Ansichten — getrennte Produkte.
// ───────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react'
import { useProjectStore } from '../../../store/projectStore'
import { useUiStore } from '../../../store/uiStore'
import { useTranslation } from '../../../lib/i18n'
import { innenansichtRolle, switchingProfileFor } from '../../../lib/switching'
import { MischerAufbau } from './MischerAufbau'
import { KreuzschieneAufbau } from './KreuzschieneAufbau'
import { MischerPult } from './MischerPult'
import { GeraetSteuerung } from './GeraetSteuerung'
import { hatSteuerung } from '../../../lib/geraetSteuerung'

export const Innenansicht = () => {
  const t = useTranslation()
  const id = useUiStore((s) => s.innenansichtId)
  const close = useUiStore((s) => s.closeInnenansicht)
  const start = useUiStore((s) => s.innenansichtStart)
  const device = useProjectStore((s) => s.project.equipment.find((e) => e.id === id))
  // „Aufbau | Pult“ (Stufe 3); Kreuzschienen haben nur ihre Matrix.
  // #1420 — „Steuerung" (Kamera, Green-GO, Testbild, Live-Bild) als dritte
  // Ansicht; Geraete ohne Mischer-/Kreuzschienen-Rolle haben nur sie.
  // Die Wahl gilt fuer das Geraet, fuer das sie getroffen wurde; ein neues
  // Oeffnen beginnt wieder mit der Startansicht (abgeleitet, kein Effekt).
  type Ansicht = 'aufbau' | 'pult' | 'steuerung'
  const [wahl, setWahl] = useState<{ fuer: string; ansicht: Ansicht } | null>(null)
  const oeffnung = `${id ?? ''}|${start ?? ''}`
  const ansicht: Ansicht =
    wahl?.fuer === oeffnung ? wahl.ansicht : start === 'steuerung' ? 'steuerung' : 'aufbau'
  const setAnsicht = (a: Ansicht) => setWahl({ fuer: oeffnung, ansicht: a })

  useEffect(() => {
    if (!id) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, close])

  // Das Geraet wurde geloescht, waehrend die Ansicht offen war.
  useEffect(() => {
    if (id && !device) close()
  }, [id, device, close])

  if (!id || !device) return null
  const profile = switchingProfileFor(device)
  const echteRolle = innenansichtRolle(device)
  const rolle = echteRolle ?? 'mixer'
  const steuerung = hatSteuerung(device)
  const reiter: ('aufbau' | 'pult' | 'steuerung')[] = !echteRolle
    ? []
    : [...(rolle === 'router' ? (['aufbau'] as const) : (['aufbau', 'pult'] as const)), ...(steuerung ? (['steuerung'] as const) : [])]
  const zeige = !echteRolle ? 'steuerung' : reiter.includes(ansicht) ? ansicht : 'aufbau'
  const reiterName = (a: 'aufbau' | 'pult' | 'steuerung') =>
    a === 'steuerung'
      ? t('steuerung.tab', 'Control')
      : a === 'pult'
        ? t('switching.view.desk', 'Desk')
        : rolle === 'router'
          ? t('switching.view.matrix', 'Matrix')
          : t('switching.view.layout', 'Layout')

  return (
    <div
      className="absolute inset-0 z-30 flex flex-col bg-cp-bg"
      data-testid="innenansicht"
      role="region"
      aria-label={t('switching.view.title', 'Inner view')}
    >
      <nav
        className="flex items-center gap-1.5 border-b border-cp-border bg-cp-surface-1 px-3 py-1.5 text-cp-sm"
        aria-label={t('switching.view.breadcrumb', 'Breadcrumb')}
      >
        <button
          type="button"
          onClick={close}
          className="rounded-cp-s px-1.5 py-0.5 text-cp-accent hover:bg-cp-surface-3"
        >
          {t('switching.view.plan', 'Plan')}
        </button>
        <span className="text-cp-text-faint" aria-hidden>
          ›
        </span>
        <span className="font-medium text-cp-text">{device.name}</span>
        <span className="ml-2 text-cp-xs text-cp-text-muted">
          {!echteRolle
            ? t('steuerung.tab', 'Control')
            : rolle === 'router'
              ? t('switching.view.router', 'Router · matrix')
              : t('switching.view.mixerShort', 'Switcher')}
        </span>
        {reiter.length > 1 && (
          <div
            className="ml-3 flex rounded-cp-control border border-cp-border bg-cp-surface-2 p-0.5 text-cp-xs"
            role="tablist"
            aria-label={t('switching.view.mode', 'View')}
          >
            {reiter.map((a) => (
              <button
                key={a}
                type="button"
                role="tab"
                aria-selected={zeige === a}
                data-testid={`innenansicht-${a}`}
                onClick={() => setAnsicht(a)}
                className={`rounded-cp-s px-2.5 py-0.5 ${zeige === a ? 'bg-cp-surface-raised font-medium text-cp-text shadow-cp-1' : 'text-cp-text-muted hover:text-cp-text'}`}
              >
                {reiterName(a)}
              </button>
            ))}
          </div>
        )}
      </nav>
      <div className="relative min-h-0 flex-1">
        {zeige === 'steuerung' ? (
          <GeraetSteuerung device={device} />
        ) : rolle === 'router' ? (
          <KreuzschieneAufbau device={device} profile={profile} />
        ) : zeige === 'pult' ? (
          <MischerPult device={device} profile={profile} />
        ) : (
          <MischerAufbau device={device} profile={profile} />
        )}
      </div>
    </div>
  )
}
