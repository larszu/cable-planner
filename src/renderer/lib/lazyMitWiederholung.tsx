import { lazy, type ComponentProps, type ComponentType, type LazyExoticComponent } from 'react'
import { cablePlannerApi } from './bridge'
import { LadeFehler } from '../components/shared/LadeFehler'

// #1422 — ein `import()` kann scheitern, obwohl der Code stimmt: Dev-Server
// beendet, Chunk nach einem Update nicht mehr da, Netzlaufwerk, Speicherdruck.
// Mit blankem `lazy()` wirft React den Fehler bis zur ErrorBoundary an der
// Wurzel, und die ganze App steht auf der Fehlerseite — fuer einen Dialog.
// Hier wird einmal wiederholt; scheitert auch das, rendert NUR diese Stelle
// einen Fehler mit „Neu laden“, das Projekt bleibt offen.
// `tests/lazyMitWiederholung.test.ts` verbietet blankes `lazy()` im Renderer.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Komponente = ComponentType<any>

export interface LazyOptionen<P> {
  /** `dialog` (Vorgabe): Fehler als eigener kleiner Dialog. `inline`: als
   *  Kasten an der Stelle der Komponente (Vorschau, Monitor im Panel). */
  art?: 'dialog' | 'inline'
  /** Schliesst den Dialog, der nicht laden konnte. Ohne Angabe wird
   *  `props.onClose` benutzt, falls vorhanden. */
  schliessen?: (props: P) => void
}

/** Pause vor dem zweiten Versuch: ein Dev-Server im Neustart oder ein
 *  kurz weggebrochenes Netzlaufwerk braucht einen Augenblick. */
export const WIEDERHOLUNG_MS = 400

export const melde = (fehler: unknown) => {
  try {
    cablePlannerApi.logs.rendererError({
      message: fehler instanceof Error ? fehler.message : String(fehler),
      stack: fehler instanceof Error ? fehler.stack : undefined,
      source: 'lazyMitWiederholung',
    })
  } catch {
    /* Melden darf den Fehlerzustand nicht noch einmal brechen. */
  }
}

const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function lazyMitWiederholung<T extends Komponente>(
  laden: () => Promise<{ default: T }>,
  optionen: LazyOptionen<ComponentProps<T>> = {},
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await laden()
    } catch {
      await warte(WIEDERHOLUNG_MS)
      try {
        return await laden()
      } catch (fehler) {
        melde(fehler)
        const Ersatz = (props: ComponentProps<T>) => (
          <LadeFehler laden={laden} props={props} optionen={optionen} melde={melde} />
        )
        return { default: Ersatz as unknown as T }
      }
    }
  })
}
