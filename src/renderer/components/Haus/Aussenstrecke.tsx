import { PanelHint } from '../shared/PanelHint'
import { useEffect, useRef, useState } from 'react'
import type { HausStrecke } from '../../haus/modell'
import { streckenLaengeM } from '../../lib/glasfaser'
import { geoPunkt, grad, planGrenzen, planZuGeo, punktAufPlan, type GeoPunkt } from '../../lib/streckenPlan'
import { Feld } from './Formular'
import { useT } from './i18n'

type Angaben = Pick<HausStrecke, 'typ' | 'verlauf' | 'laengeM'>

export function Aussenstrecke({ strecke, speichern }: {
  strecke: HausStrecke
  speichern: (patch: Angaben) => void
}) {
  const { t, format } = useT()
  const [datei, setDatei] = useState<File>()
  const [fehler, setFehler] = useState(false)
  const bild = useRef<HTMLImageElement>(null)
  const [rand, setRand] = useState({ nord: '', west: '', sued: '', ost: '' })
  const [entwurf, setEntwurf] = useState<GeoPunkt[]>()
  const [breite, setBreite] = useState('')
  const [laenge, setLaenge] = useState('')
  const [typ, setTyp] = useState<string>()
  const [meter, setMeter] = useState<string>()
  const ausschnitt = planGrenzen(rand)
  const lat = grad(breite, 90)
  const lon = grad(laenge, 180)
  const punkte = entwurf ?? (Array.isArray(strecke.verlauf) ? strecke.verlauf.filter(geoPunkt) : [])
  const leitungsTyp = typ ?? (typeof strecke.typ === 'string' ? strecke.typ : '')
  const zeichnung = ausschnitt ? punkte.map((p) => punktAufPlan(ausschnitt, p)) : []
  const draussen = zeichnung.some((p) => p.x < 0 || p.y < 0 || p.x > 1 || p.y > 1)
  const wert = meter ?? String(strecke.laengeM ?? '')
  const laengeM = wert.trim() ? Number(wert.replace(',', '.')) : undefined
  const gueltig = laengeM === undefined || (Number.isFinite(laengeM) && laengeM >= 0)
  const gemessen = streckenLaengeM({ verlauf: punkte })
  const geaendert = entwurf !== undefined || typ !== undefined || meter !== undefined
  const zurueck = () => {
    setEntwurf(undefined)
    setTyp(undefined)
    setMeter(undefined)
  }

  useEffect(() => {
    if (!datei || !bild.current) return
    const url = URL.createObjectURL(datei)
    bild.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [datei])

  const felder = {
    nord: t('geb.geo.north', 'North latitude'),
    west: t('geb.geo.west', 'West longitude'),
    sued: t('geb.geo.south', 'South latitude'),
    ost: t('geb.geo.east', 'East longitude'),
  }

  return (
    <details className="block">
      <summary>{t('geb.geo.title', 'Outdoor route and length')}</summary>
      <div className="space-y-2 py-2">
        <div className="zeile">
          <Feld name={t('geb.geo.type', 'Cable type')}>
            <input value={leitungsTyp} onChange={(e) => setTyp(e.target.value)} />
          </Feld>
          <Feld name={t('geb.geo.manual', 'Measured length in m (overrides route)')}>
            <input inputMode="decimal" value={wert} aria-invalid={!gueltig} onChange={(e) => setMeter(e.target.value)} />
          </Feld>
        </div>
        <PanelHint text={t('geb.geo.hint', 'Use a north-up plan with linear WGS84 axes (EPSG:4326). Enter the four edge coordinates in degrees, then click along the path. The image stays local and is not saved.')} />
        <Feld name={t('geb.geo.plan', 'Site plan (PNG or JPEG)')}>
          <input type="file" accept="image/png,image/jpeg" onChange={(e) => {
            const file = e.target.files?.[0]
            if (!file) return
            const ok = ['image/png', 'image/jpeg'].includes(file.type) && file.size <= 20 * 1024 * 1024
            setFehler(!ok)
            setDatei(ok ? file : undefined)
          }} />
        </Feld>
        {fehler && <p role="alert">{t('geb.geo.error', 'Choose a readable PNG or JPEG up to 20 MB.')}</p>}
        {datei && !fehler && (
          <>
            <div className="zeile">
              {(Object.keys(felder) as Array<keyof typeof felder>).map((k) => (
                <Feld key={k} name={felder[k]}>
                  <input inputMode="decimal" value={rand[k]} onChange={(e) => setRand({ ...rand, [k]: e.target.value })} />
                </Feld>
              ))}
            </div>
            {!ausschnitt && <p>{t('geb.geo.bounds', 'Check the bounds. North must exceed south and east must exceed west.')}</p>}
            {draussen && <p role="alert">{t('geb.geo.outside', 'Some points are outside the plan. They still count towards the length.')}</p>}
            <div className="relative w-full overflow-hidden">
              <img ref={bild} className="block h-auto w-full" alt={datei.name} onError={() => setFehler(true)} />
              {ausschnitt && (
                <svg className="absolute inset-0 h-full w-full cursor-crosshair" aria-hidden="true"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect()
                    if (r.width && r.height) setEntwurf([...punkte, planZuGeo(ausschnitt, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)])
                  }}>
                  <svg width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none">
                    <polyline points={zeichnung.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none" stroke="#0284c7" strokeWidth="4" vectorEffect="non-scaling-stroke" />
                  </svg>
                  {zeichnung.map((p, i) => <circle key={i} cx={`${100 * p.x}%`} cy={`${100 * p.y}%`} r="5" fill="#0284c7" stroke="white" strokeWidth="2" />)}
                </svg>
              )}
            </div>
          </>
        )}
        <div className="zeile">
          <Feld name={t('geb.geo.lat', 'Latitude')}>
            <input inputMode="decimal" value={breite} onChange={(e) => setBreite(e.target.value)} />
          </Feld>
          <Feld name={t('geb.geo.lon', 'Longitude')}>
            <input inputMode="decimal" value={laenge} onChange={(e) => setLaenge(e.target.value)} />
          </Feld>
          <button type="button" disabled={lat === undefined || lon === undefined} onClick={() => {
            if (lat !== undefined && lon !== undefined) setEntwurf([...punkte, { lat, lon }])
            setBreite('')
            setLaenge('')
          }}>{t('geb.geo.add', 'Add point')}</button>
        </div>
        <p aria-live="polite">
          {format(t('geb.geo.length', '{n} points · Route length {length} m'), { n: punkte.length, length: gemessen ?? '—' })}
        </p>
        {punkte.length > 0 && (
          <ol className="max-h-32 overflow-auto">
            {punkte.map((p, i) => (
              <li key={i} className="flex items-center gap-2">
                <span>{i + 1}. {p.lat.toFixed(7)}, {p.lon.toFixed(7)}</span>
                <button type="button" onClick={() => setEntwurf(punkte.filter((_, j) => j !== i))}>
                  {format(t('geb.geo.remove', 'Remove point {n}'), { n: i + 1 })}
                </button>
              </li>
            ))}
          </ol>
        )}
        {punkte.length === 1 && <p>{t('geb.geo.two', 'Add another point or remove the last point to clear the route.')}</p>}
        <div className="zeile">
          <button type="button" className="knopf-primaer" disabled={!geaendert || !gueltig || punkte.length === 1}
            onClick={() => {
              speichern({ typ: leitungsTyp.trim() || undefined, laengeM, verlauf: punkte.length ? punkte : undefined })
              zurueck()
            }}>{t('geb.geo.apply', 'Apply to run')}</button>
          <button type="button" disabled={!geaendert} onClick={zurueck}>{t('geb.geo.reset', 'Discard changes')}</button>
        </div>
      </div>
    </details>
  )
}
