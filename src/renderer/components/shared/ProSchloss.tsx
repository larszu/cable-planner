// ───────────────────────────────────────────────────────────────────────────
// Free/Pro in der Oberfläche (Issue #1485, lzm-web: leise, keine Dark Patterns).
//
// Gesperrtes bleibt SICHTBAR: Knopf, Reiter und Eintrag stehen da, mit Schloss
// und „Pro“. Kein Verstecken, kein Bettel-Dialog, kein Countdown. Wer klickt,
// bekommt einen Satz, was Pro ist und dass seine Daten bleiben, und einen Weg
// zur Lizenz. Solange die Lizenzpflicht aus ist (bis zum Shop-Start), sperrt
// nichts — dann steht höchstens das leise Etikett „Pro“ da.
// ───────────────────────────────────────────────────────────────────────────
import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { Icon } from './Icon'
import { ModalShell } from './ModalShell'
import { useTranslation } from '../../lib/i18n'
import { useGesperrt, istProKennung, lizenzpflichtAn, type ProFunktion } from '../../lib/lizenz'
import { oeffneLizenz, proSatz } from '../../lib/proHinweis'

/**
 * Das leise Etikett „Pro“ neben einem Bedienelement. Mit Schloss, wenn die
 * Funktion gerade gesperrt ist; sonst nur der Hinweis, dass sie zu Pro gehört.
 */
export const ProEtikett = ({ funktion, kompakt = false }: { funktion: ProFunktion; kompakt?: boolean }) => {
  const t = useTranslation()
  const zu = useGesperrt(funktion)
  if (!istProKennung(funktion)) return null
  // Enge Stellen (Segment-Reiter): nur das Schloss, und nur wenn gesperrt.
  if (kompakt) {
    return zu ? (
      <span className="inline-flex shrink-0" title={proSatz(funktion, t)} data-testid={`pro-${funktion}`}>
        <Icon icon={Lock} size="xs" />
      </span>
    ) : null
  }
  return (
    <span
      className="inline-flex shrink-0 items-center gap-0.5 rounded-cp-full border border-cp-border px-1.5 text-cp-xs text-cp-text-faint"
      title={
        zu
          ? proSatz(funktion, t)
          : lizenzpflichtAn()
            ? t('lizenz.etikett.titlePro', 'Part of Pro')
            : t('lizenz.etikett.title', 'Part of Pro — free to use until sales start')
      }
      data-testid={`pro-${funktion}`}
    >
      {zu && <Icon icon={Lock} size="xs" />}
      {t('lizenz.etikett', 'Pro')}
    </span>
  )
}

/** Statt des gesperrten Inhalts: ein Satz und der Weg zur Lizenz. */
export const ProHinweis = ({ funktion, beimOeffnen }: { funktion: ProFunktion; beimOeffnen?: () => void }) => {
  const t = useTranslation()
  return (
    <div
      className="flex flex-col gap-2 rounded-cp-card border border-cp-border bg-cp-surface-1 p-3 text-cp-xs text-cp-text-muted"
      data-testid={`pro-hinweis-${funktion}`}
    >
      <span className="flex items-center gap-2 font-semibold text-cp-text">
        <Icon icon={Lock} size="sm" />
        {t('lizenz.inPro', 'In Pro')}
      </span>
      <span>{proSatz(funktion, t)}</span>
      <button
        type="button"
        onClick={() => {
          beimOeffnen?.()
          oeffneLizenz()
        }}
        className="self-start rounded-cp-control border border-cp-border px-2 py-1 text-cp-xs text-cp-text hover:bg-cp-surface-2"
      >
        {t('lizenz.oeffnen', 'Licence…')}
      </button>
    </div>
  )
}

/**
 * Schranke um einen ganzen Dialog (#1540). Sie sitzt am DIALOG und nicht an den
 * Menüeinträgen: Menü, Befehlspalette, Eigenschaften und Kontextmenü führen
 * alle hierher, eine Stelle genügt also. Gesperrt erscheint statt des Dialogs
 * ein kleines Fenster mit dem Satz und dem Weg zur Lizenz; der Dialog selbst
 * wird dann nicht eingehängt. Ohne Lizenzpflicht reicht sie nur durch.
 */
export const ProSchranke = ({
  funktion,
  offen,
  onClose,
  children,
}: {
  funktion: ProFunktion
  offen: boolean
  onClose: () => void
  children: ReactNode
}) => {
  const t = useTranslation()
  const zu = useGesperrt(funktion)
  if (!zu) return <>{children}</>
  if (!offen) return null
  return (
    <ModalShell open onClose={onClose} title={t('lizenz.inPro', 'In Pro')} maxWidth="sm">
      <ProHinweis funktion={funktion} beimOeffnen={onClose} />
    </ModalShell>
  )
}
