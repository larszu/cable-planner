/**
 * #1308 — „Mehrere Kabel auswaehlen und neu verlegen anhand von einem Pfad.
 * Kabel quasi digital buendeln, um optisch sauber verlegen zu koennen."
 *
 * Erscheint, sobald mehr als ein Kabel mit Umschalt-Klick (oder ueber das
 * Kabel-Kontextmenue) gesammelt ist. Ein Druck legt alle Kabel parallel auf
 * den Weg des zuerst gewaehlten; das Kreuz und Escape heben die Auswahl auf.
 * Gerechnet wird in `lib/kabelBuendel.ts`, auf den GEZEICHNETEN Wegen — dem,
 * was der Nutzer sieht, nicht dem, was gespeichert ist.
 */
import { useEffect } from 'react'
import { Cable as CableIcon, Lock, X } from 'lucide-react'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { gezeichneterWegVon } from '../../lib/wegpunktEinfuegen'
import { buendelWege, type BuendelKabel } from '../../lib/kabelBuendel'
import { format, useTranslation } from '../../lib/i18n'
import { Icon } from '../shared/Icon'
import { useGesperrt } from '../../lib/lizenz'
import { zeigeProHinweis } from '../../lib/proHinweis'

export const KabelBuendelChip = () => {
  const t = useTranslation()
  const zu = useGesperrt('buendel')
  const auswahl = useProjectStore((s) => s.kabelAuswahl)
  const cables = useProjectStore((s) => s.project.cables)
  const setSelection = useProjectStore((s) => s.setSelection)
  const buendleKabel = useProjectStore((s) => s.buendleKabel)
  const ids = (auswahl ?? []).filter((id) => cables.some((c) => c.id === id))
  const aktiv = ids.length > 1

  useEffect(() => {
    if (!aktiv) return
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelection(undefined, ids[0], undefined)
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [aktiv, ids, setSelection])

  if (!aktiv) return null
  const leitId = ids[0]
  const leitName = cables.find((c) => c.id === leitId)?.name ?? ''

  const buendeln = () => {
    if (zu) {
      zeigeProHinweis('buendel')
      return
    }
    const leitWeg = gezeichneterWegVon(leitId)
    if (!leitWeg) return
    const kabel: BuendelKabel[] = ids.flatMap((id) => {
      const w = gezeichneterWegVon(id)
      return w ? [{ id, quelle: w[0], ziel: w[w.length - 1] }] : []
    })
    buendleKabel(buendelWege(leitId, leitWeg, kabel))
  }

  return (
    <span className="inline-flex h-7 items-center rounded-cp-full bg-cp-accent-soft text-cp-xs font-medium text-cp-text-bright">
      <button
        type="button"
        onClick={buendeln}
        title={format(t('canvas.bundle.title', 'Lay all selected cables in parallel along the path of "{name}"'), { name: leitName })}
        className="inline-flex h-7 items-center gap-1 rounded-cp-full px-3 hover:bg-cp-surface-3"
      >
        <Icon icon={zu ? Lock : CableIcon} size="xs" />
        {format(t('canvas.bundle.action', 'Bundle ({n})'), { n: ids.length })}
      </button>
      <button
        type="button"
        onClick={() => setSelection(undefined, leitId, undefined)}
        title={t('canvas.bundle.clear', 'Clear cable selection (Esc)')}
        aria-label={t('canvas.bundle.clear', 'Clear cable selection (Esc)')}
        className="inline-flex h-7 w-7 items-center justify-center rounded-cp-full hover:bg-cp-surface-3"
      >
        <Icon icon={X} size="xs" />
      </button>
    </span>
  )
}
