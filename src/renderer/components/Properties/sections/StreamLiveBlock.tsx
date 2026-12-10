import { useState } from 'react'
import { Activity, Maximize2, Play } from 'lucide-react'
import { StreamLiveView } from '../../Streams/StreamLiveView'
import { useTranslation } from '../../../lib/i18n'
import { hasDesktopBridge } from '../../../lib/bridge'
import { scopeQuelle, scopeQuellName } from '../../../lib/scopes'
import { useScopeStore } from '../../../store/scopeStore'
import { ScopeMonitorSlot } from '../../Scopes/ScopesLazy'
import { Icon } from '../../shared/Icon'
import type { StreamEndpoint } from '../../../types/stream'
import type { EquipmentItem } from '../../../types/equipment'

/**
 * #1420 — Live-Bild (#959) und Scopes (lz-scopes#15) eines Stroms. Stand bis
 * 2026-12 im Abschnitt „Streams" der Eigenschaften, zwischen den Feldern fuer
 * Adresse und Zugang. Ein laufender Strom ist aber keine Eigenschaft, sondern
 * Bedienung am Geraet — darum steht er jetzt in der Steuerung am Geraet.
 */
export const StreamLiveBlock = ({ equipment, s }: { equipment: EquipmentItem; s: StreamEndpoint }) => {
  const t = useTranslation()
  // Sitzung, nicht Plan: ein offenes Bild ist ein laufender Strom.
  const [liveOffen, setLiveOffen] = useState<Record<string, boolean>>({})
  const [scopeOffen, setScopeOffen] = useState<Record<string, boolean>>({})
  const oeffneScopes = useScopeStore((st) => st.oeffne)
  return (
    <>
    {/* #959 — Live-Bild am Geraet, solange der Schalter an ist. */}
    {s.url && s.direction !== 'receive' && (
      <>
        <button
          type="button"
          aria-pressed={!!liveOffen[s.id]}
          onClick={() => setLiveOffen((o) => ({ ...o, [s.id]: !o[s.id] }))}
          title={t('streams.liveTitle', 'Plays the stream from the device in the local network while this is open.')}
          className={`mt-1 flex items-center gap-1 border px-2 py-0.5 text-cp-xs ${liveOffen[s.id] ? 'border-cp-accent text-cp-text' : 'border-cp-border text-cp-text-secondary hover:text-cp-text'}`}
        >
          <Icon icon={Play} size="xs" /> {t('streams.live', 'Live view')}
        </button>
        {liveOffen[s.id] && (
          <div className="mt-1">
            <StreamLiveView key={`${s.id}|${s.url}|${s.protocol}`} stream={s} />
          </div>
        )}
      </>
    )}
    {/* larszu/lz-scopes#15 — Scopes neben der Vorschau. Nur in der
        Desktop-App (ffmpeg) und nur an einem Strom, den das Geraet
        sendet; die Plakette am Canvas ist AUS als Vorgabe. */}
    {hasDesktopBridge && scopeQuelle(s) && (
      <>
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            aria-pressed={!!scopeOffen[s.id]}
            onClick={() => setScopeOffen((o) => ({ ...o, [s.id]: !o[s.id] }))}
            title={t('streams.scopesTitle', 'Waveform and vectorscope of this stream, live. Opens the stream while the panel is open (needs ffmpeg).')}
            className={`flex items-center gap-1 border px-2 py-0.5 text-cp-xs ${scopeOffen[s.id] ? 'border-cp-accent text-cp-text' : 'border-cp-border text-cp-text-secondary hover:text-cp-text'}`}
          >
            <Icon icon={Activity} size="xs" /> {t('streams.scopes', 'Scopes')}
          </button>
          {scopeOffen[s.id] && (
            <button
              type="button"
              onClick={() => oeffneScopes([s.id])}
              title={t('streams.scopesLargeTitle', 'Waveform, vectorscope, parade and histogram in a large panel')}
              aria-label={t('streams.scopesLarge', 'Large scopes')}
              className="flex items-center gap-1 border border-cp-border px-2 py-0.5 text-cp-xs text-cp-text-secondary hover:text-cp-text"
            >
              <Icon icon={Maximize2} size="xs" /> {t('streams.scopesLarge', 'Large scopes')}
            </button>
          )}
        </div>
        {scopeOffen[s.id] && (
          <ScopeMonitorSlot
            key={`${s.id}|${s.url ?? ''}|${s.protocol}`}
            stream={s}
            name={scopeQuellName(equipment.name, s)}
            scopes={['wf-luma', 'vector']}
            className="mt-1"
            style={{ height: 200 }}
          />
        )}
      </>
    )}
    </>
  )
}
