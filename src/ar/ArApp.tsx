import { useEffect, useState } from 'react'
import { arStatus, type ArStatus, type XrSystemLike } from '../renderer/lib/webxrAr'
import { format, uebersetzer } from './i18n'

const t = uebersetzer()

const KNOPF =
  'min-h-[var(--ziel,32px)] rounded-cp-control border border-cp-border bg-cp-surface px-3 text-cp-text hover:bg-cp-surface-2'

// `model-viewer` ist ein Web Component; Typen kommen ueber JSX.IntrinsicElements.
declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & Record<string, unknown>
    }
  }
}

export const ArApp = () => {
  const [datei, setDatei] = useState<{ url: string; name: string } | null>(null)
  const [status, setStatus] = useState<ArStatus | 'prueft'>('prueft')
  const [fehler, setFehler] = useState(false)

  // three steckt in model-viewer: erst laden, wenn die Seite es braucht.
  useEffect(() => {
    void import('@google/model-viewer').catch(() => setFehler(true))
  }, [])
  useEffect(() => {
    let lebt = true
    void arStatus(navigator as unknown as { xr?: XrSystemLike }).then((s) => lebt && setStatus(s))
    return () => { lebt = false }
  }, [])
  useEffect(() => () => { if (datei) URL.revokeObjectURL(datei.url) }, [datei])

  const statusText: Record<ArStatus | 'prueft', string> = {
    prueft: t('ar.status.checking', 'Checking whether this device can do AR …'),
    bereit: t('ar.status.ready', 'This device can do AR in the browser.'),
    'kein-webxr': t('ar.status.noXr', 'This browser has no WebXR. Chrome on Android works; you can still turn and view the model.'),
    'ohne-ar': t('ar.status.noAr', 'This device cannot do AR here. You can still turn and view the model.'),
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-3 p-4 text-cp-text">
      <h1 className="text-lg font-semibold">{t('ar.title', 'View the room on the tablet')}</h1>
      <p className="text-cp-text-secondary">
        {t('ar.intro', 'In the Cable Planner room view, save "AR model (GLB)", open it here, then tap "View in AR". The model stands in the room as you planned it.')}
      </p>
      <label className={`${KNOPF} inline-flex w-fit cursor-pointer items-center`}>
        {t('ar.pick', 'Choose GLB file')}
        <input
          type="file"
          accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) setDatei({ url: URL.createObjectURL(f), name: f.name })
          }}
        />
      </label>
      {datei ? (
        <>
          <p className="text-cp-xs text-cp-text-muted">{format(t('ar.loaded', 'Loaded: {name}'), { name: datei.name })}</p>
          <model-viewer
            src={datei.url}
            alt={datei.name}
            ar
            ar-modes="webxr scene-viewer quick-look"
            ar-scale="fixed"
            camera-controls
            touch-action="pan-y"
            style={{ width: '100%', height: '60vh', background: 'var(--cp-surface-1)' }}
          >
            <button slot="ar-button" type="button" className={`${KNOPF} absolute bottom-3 right-3`}>
              {t('ar.viewAr', 'View in AR')}
            </button>
          </model-viewer>
        </>
      ) : (
        <p className="text-cp-text-muted">{t('ar.noModel', 'No model yet. Choose a GLB file.')}</p>
      )}
      <p className="text-cp-xs text-cp-text-muted" role="status">{statusText[status]}</p>
      {fehler && <p className="text-cp-xs text-cp-danger" role="alert">{t('ar.error', 'The view could not be loaded.')}</p>}
      <p className="text-cp-xs text-cp-text-muted">
        {t('ar.hint', 'A view to take along, not a measurement. Accuracy depends on the device and has not been checked.')}
      </p>
    </main>
  )
}
