// ───────────────────────────────────────────────────────────────────────────
// #1420 — die Steuerung am Geraet: Kamerakopf, Green-GO live, Testbild und
// das Live-Bild der Streams. Dieselbe Ebene wie die Mischer-Innenansicht
// (Hausregel „Steuerung am Geraet im Canvas"), erreicht ueber „Steuern" in den
// Eigenschaften, den Doppelklick oder das Kontextmenue am Geraet.
//
// Die Abschnitte selbst sind unveraendert; `ImSteuerpult` laesst sie als
// offene Karten statt als zugeklappte Zeilen erscheinen.
// ───────────────────────────────────────────────────────────────────────────
import { useTranslation } from '../../../lib/i18n'
import { steuerTeile } from '../../../lib/geraetSteuerung'
import type { EquipmentItem } from '../../../types/equipment'
import { ImSteuerpult } from '../../Properties/steuerpultKontext'
import { PtzControlSection } from '../../Properties/sections/PtzControlSection'
import { CameraControlsSection } from '../../Properties/sections/CameraControlsSection'
import { GreenGoLiveSection } from '../../Properties/sections/GreenGoLiveSection'
import { StreamLiveBlock } from '../../Properties/sections/StreamLiveBlock'
import { ProHinweis } from '../../shared/ProSchloss'
import { useGesperrt } from '../../../lib/lizenz'
import { TestPatternSlot } from '../../Scopes/ScopesLazy'

const karte = 'rounded-cp-card border border-cp-border bg-cp-surface-1 p-3 shadow-cp-1'
const kopf = 'mb-2 text-cp-sm font-semibold text-cp-text'

export const GeraetSteuerung = ({ device }: { device: EquipmentItem }) => {
  const t = useTranslation()
  const zu = useGesperrt('geraetesteuerung')
  const teile = steuerTeile(device)
  const sendend = (device.streams ?? []).filter((s) => !!s.url?.trim() && s.direction !== 'receive')

  if (zu) {
    return (
      <div className="mx-auto max-w-md p-4">
        <ProHinweis funktion="geraetesteuerung" />
      </div>
    )
  }

  return (
    <ImSteuerpult.Provider value={true}>
      <div className="h-full overflow-auto" data-testid="geraet-steuerung">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3 p-4 text-cp-xs lg:grid-cols-2">
          {teile.includes('kamera') && (
            <>
              <PtzControlSection equipment={device} />
              <CameraControlsSection equipment={device} />
            </>
          )}
          {teile.includes('greengo') && <GreenGoLiveSection equipment={device} />}
          {teile.includes('stream') &&
            sendend.map((s) => (
              <section key={s.id} className={karte} aria-label={s.label || s.protocol}>
                <h3 className={kopf}>
                  {t('steuerung.stream', 'Stream')}: {s.label || s.protocol}
                </h3>
                <StreamLiveBlock equipment={device} s={s} />
              </section>
            ))}
          {teile.includes('testbild') && (
            <section className={karte}>
              <h3 className={kopf}>{t('testPattern.title', 'Test pattern')}</h3>
              <TestPatternSlot key={device.id} equipment={device} />
            </section>
          )}
          {teile.length === 0 && (
            <p className="text-cp-text-muted">
              {t('steuerung.nichts', 'This device has nothing to control live.')}
            </p>
          )}
        </div>
      </div>
    </ImSteuerpult.Provider>
  )
}
