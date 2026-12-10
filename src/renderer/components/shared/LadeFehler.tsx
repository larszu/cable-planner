import { useState, type ComponentProps } from 'react'
import { RotateCcw } from 'lucide-react'
import { useTranslation } from '../../lib/i18n'
import type { Komponente, LazyOptionen } from '../../lib/lazyMitWiederholung'
import { Button } from './Button'
import { ModalShell } from './ModalShell'

/** Ersatz fuer eine Komponente, deren `import()` auch im zweiten Versuch
 *  scheiterte (#1422, siehe `lib/lazyMitWiederholung.tsx`). */
export function LadeFehler<T extends Komponente>({
  laden,
  props,
  optionen,
  melde,
}: {
  laden: () => Promise<{ default: T }>
  props: ComponentProps<T>
  optionen: LazyOptionen<ComponentProps<T>>
  melde: (fehler: unknown) => void
}) {
  const t = useTranslation()
  const [geladen, setGeladen] = useState<T | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [offen, setOffen] = useState(true)

  if (geladen) {
    const Geladen = geladen
    return <Geladen {...props} />
  }

  const neuLaden = async () => {
    setLaedt(true)
    try {
      const m = await laden()
      setGeladen(() => m.default)
    } catch (fehler) {
      melde(fehler)
    } finally {
      setLaedt(false)
    }
  }

  const text = t(
    'lazy.loadFailedBody',
    'This part of the app could not be loaded. Your project stays open and nothing is lost.',
  )
  const knopf = (
    <Button variant="primary" size={optionen.art === 'inline' ? 'sm' : 'md'} leftIcon={RotateCcw} onClick={() => void neuLaden()} disabled={laedt}>
      {t('lazy.reload', 'Reload')}
    </Button>
  )

  if (optionen.art === 'inline') {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-cp-control border border-cp-border bg-cp-surface-2 p-3 text-cp-xs text-cp-text">
        <span>{text}</span>
        {knopf}
      </div>
    )
  }

  const onClose = (props as { onClose?: unknown }).onClose
  const schliessen = () => {
    if (optionen.schliessen) optionen.schliessen(props)
    else if (typeof onClose === 'function') (onClose as () => void)()
    else setOffen(false)
  }

  return (
    <ModalShell
      open={offen}
      onClose={schliessen}
      title={t('lazy.loadFailedTitle', 'Could not be loaded')}
      maxWidth="sm"
      footer={<div className="flex justify-end">{knopf}</div>}
    >
      <p role="alert" className="text-cp-sm">{text}</p>
    </ModalShell>
  )
}
