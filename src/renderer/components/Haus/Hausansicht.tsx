// ───────────────────────────────────────────────────────────────────────────
// Die eine 3D-Ansicht (#1374, #1409): Haus -> Etage -> Raum -> Traeger. Die
// Szenen rechnen `haus/hausSzene.ts` und `lib/raumSzene.ts`, die Zoomstufe
// `lib/zoomSicht.ts`; gezeichnet wird in `Rack/Haus3D`, hinter der
// Lazy-Grenze (three.js bleibt aus dem Haupt-Chunk).
//
// Klick auf ein Raumobjekt zeigt Gewicht, bei einem Regieplatz Geraete und
// Kabel; auf Wunsch springt die Ansicht in den Signal-Canvas.
// ───────────────────────────────────────────────────────────────────────────
import { Suspense, useMemo, useState } from 'react'
import { lazyMitWiederholung } from '../../lib/lazyMitWiederholung'
import { useT } from './i18n'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { hausSzene } from '../../haus/hausSzene'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { raumSzene } from '../../lib/raumSzene'
import { regieplaetze } from '../../lib/raumPlaetze'
import { zoomSicht, ZOOMSTUFEN, type Zoomstufe, type ZoomAuswahl } from '../../lib/zoomSicht'
import { triggerCanvasCenterOn } from '../../lib/canvasViewport'
import { downloadBlob } from '../../lib/downloadBlob'
import { APP_VERSION } from '../../lib/appInfo'
import { Arbeitsplaetze } from './Arbeitsplaetze'
import { Raumwerkzeuge } from './Raumwerkzeuge'
import { Raumuebersicht } from './Raumuebersicht'
import { RAUM_VORLAGEN, raumVorlage, type RaumVorlageArt } from '../../lib/raumVorlagen'

const Haus3D = lazyMitWiederholung(() => import('../Rack/Haus3D').then((m) => ({ default: m.Haus3D })))

const KNOPF = 'border border-cp-border bg-cp-surface-1 px-2 py-1 text-cp-xs hover:bg-cp-surface-2 disabled:opacity-40'

export function Hausansicht() {
  const { t, format } = useT()
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const raumObjekte = useProjectStore((s) => s.project.raumObjekte)
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const setRaumObjekte = useProjectStore((s) => s.setRaumObjekte)
  const setSelection = useProjectStore((s) => s.setSelection)
  const schliesse = useUiStore((s) => s.closeHausDialog)
  const addNotiz = useProjectStore((s) => s.addNotiz)
  const openNotizen = useUiStore((s) => s.openNotizen)
  const [stufe, setStufe] = useState<Zoomstufe>('haus')
  const [auswahl, setAuswahl] = useState<ZoomAuswahl>({})
  const [objektId, setObjektId] = useState<string | null>(null)

  const objekte = useMemo(() => raumObjekte ?? [], [raumObjekte])
  const szene = useMemo(() => hausSzene(gebaeude), [gebaeude])
  const raum = useMemo(() => raumSzene(objekte), [objekte])
  const sicht = useMemo(() => zoomSicht(szene, raum, objekte, stufe, auswahl), [szene, raum, objekte, stufe, auswahl])
  const plaetze = useMemo(() => regieplaetze(objekte, cables), [objekte, cables])

  const vorlagenName: Record<RaumVorlageArt, string> = {
    traverse: t('geb.tpl.truss', 'Truss with 3 hoists'),
    buehne: t('geb.tpl.stage', 'Stage platform'),
    rackPodest: t('geb.tpl.rack', 'Rack on a platform'),
  }
  if (gebaeude.raeume.length === 0 && objekte.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <p className="leise">{t('geb.view.empty', 'No rooms yet. Add rooms under "Rooms" and they appear here.')}</p>
        <div className="flex flex-wrap items-center gap-1 text-cp-xs">
          <span className="leise">{t('geb.tpl.title', 'Start with a template:')}</span>
          {RAUM_VORLAGEN.map((a) => (
            <button key={a} type="button" className={KNOPF} onClick={() => setRaumObjekte([...objekte, ...raumVorlage(a)])}>
              {vorlagenName[a]}
            </button>
          ))}
        </div>
        <Arbeitsplaetze gewaehltId={objektId} onGewaehlt={setObjektId} />
      </div>
    )
  }
  const geschaetzt = szene.raeume.filter((r) => r.lageAngenommen).length
  const ohneEtage = szene.raeume.filter((r) => r.etageFehlt).length

  const gewaehlt = objektId ? raum.objekte.find((o) => o.id === objektId) : undefined
  const summe = gewaehlt ? raum.summen.get(gewaehlt.id) : undefined
  const platz = gewaehlt ? plaetze.find((p) => p.id === gewaehlt.id) : undefined
  const geraete = (platz?.equipmentIds ?? (gewaehlt && objekte.find((o) => o.id === gewaehlt.id)?.equipmentId ? [objekte.find((o) => o.id === gewaehlt.id)!.equipmentId!] : []))
    .map((id) => equipment.find((e) => e.id === id)).filter((e): e is NonNullable<typeof e> => !!e)

  const stufeName: Record<Zoomstufe, string> = {
    haus: t('geb.zoom.house', 'House'),
    etage: t('geb.zoom.floor', 'Floor'),
    raum: t('geb.zoom.room', 'Room'),
    traeger: t('geb.zoom.carrier', 'Carrier'),
  }
  const waehleObjekt = (id: string | null) => {
    setObjektId(id)
    const o = id ? raum.objekte.find((x) => x.id === id) : undefined
    if (o && o.rolle === 'traeger') {
      const raumId = objekte.find((x) => x.id === id)?.raumId
      setAuswahl((a) => ({ ...a, traegerId: id!, ...(raumId ? { raumId } : {}) }))
      setStufe('traeger')
    }
  }
  const zumCanvas = (equipmentId: string) => {
    const e = equipment.find((x) => x.id === equipmentId)
    if (!e) return
    setSelection(equipmentId, undefined, undefined)
    triggerCanvasCenterOn(e.x + e.width / 2, e.y + e.height / 2)
    schliesse()
  }

  return (
    <div className="flex h-full min-h-[28rem] flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('geb.zoom.title', 'Zoom level')}>
        {ZOOMSTUFEN.map((s) => (
          <button
            key={s}
            type="button"
            className={`${KNOPF} ${sicht.stufe === s ? 'bg-cp-surface-2 font-semibold' : ''}`}
            aria-pressed={sicht.stufe === s}
            onClick={() => setStufe(s)}
          >
            {stufeName[s]}
          </button>
        ))}
        {sicht.stufe !== stufe && (
          <span className="leise">{t('geb.zoom.fallback', 'Nothing selected for this level yet; click a room or a carrier.')}</span>
        )}
      </div>
      {(geschaetzt > 0 || ohneEtage > 0) && (
        <p className="leise" role="note">
          {format(
            t(
              'geb.view.assumed',
              '{n} rooms have no position and are lined up schematically (grey); {m} have no floor and stand below the building.',
            ),
            { n: geschaetzt, m: ohneEtage },
          )}
        </p>
      )}
      <div className="min-h-[26rem] flex-1 rounded-cp-card border border-cp-border">
        <Suspense fallback={null}>
          <Haus3D
            szene={szene}
            sicht={sicht}
            gewaehltObjekt={objektId}
            onObjekt={waehleObjekt}
            onRaum={(id) => {
              const r = szene.raeume.find((x) => x.id === id)
              setAuswahl({ raumId: id, ...(r ? { etageId: r.etageId } : {}) })
              setObjektId(null)
              setStufe('raum')
            }}
          />
        </Suspense>
      </div>
      <Arbeitsplaetze gewaehltId={objektId} onGewaehlt={setObjektId} {...(auswahl.raumId ? { raumId: auswahl.raumId } : {})} />
      <Raumuebersicht />
      {objekte.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-cp-xs">
          <button
            type="button"
            className={KNOPF}
            onClick={async () => {
              const { mvrExport } = await import('../../lib/gdtf/mvrExport')
              downloadBlob('raum.mvr', mvrExport(objekte, { version: APP_VERSION }), 'application/zip')
            }}
          >
            {t('geb.obj.mvr', 'Export scene (MVR)')}
          </button>
          <button
            type="button"
            className={KNOPF}
            onClick={async () => {
              const { glbVonSicht } = await import('../../lib/glbExport')
              downloadBlob('raum.glb', glbVonSicht({ raeume: sicht.raeume, objekte: sicht.objekte }), 'model/gltf-binary')
            }}
          >
            {t('geb.obj.glb', 'AR model (GLB)')}
          </button>
        </div>
      )}
      {gewaehlt && (
        <div className="rounded-cp-card border border-cp-border p-2 text-cp-xs" aria-live="polite">
          <p className="font-semibold">{gewaehlt.name}</p>
          <Raumwerkzeuge objektId={gewaehlt.id} />
          {summe && (
            <p className="leise">
              {summe.mindestens
                ? format(t('geb.obj.weightAtLeast', 'at least {kg} kg'), { kg: summe.kg })
                : format(t('geb.obj.weight', '{kg} kg'), { kg: summe.kg })}
            </p>
          )}
          {platz && (
            <p>
              {[platz.rolle, platz.namensschild].filter(Boolean).join(' · ')}
              {' · '}
              {format(t('geb.obj.deskSummary', '{d} devices, {c} cables'), { d: platz.equipmentIds.length, c: platz.cableIds.length })}
            </p>
          )}
          <button
            type="button"
            className={KNOPF}
            onClick={() => {
              const eqId = objekte.find((x) => x.id === gewaehlt.id)?.equipmentId
              const id = addNotiz({ zeigtAuf: { raumObjektId: gewaehlt.id, ...(eqId ? { equipmentId: eqId } : {}) } })
              schliesse()
              openNotizen(id)
            }}
          >
            {t('geb.obj.note', 'Add defect or note here')}
          </button>
          {geraete.length > 0 && (
            <ul>
              {geraete.map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  <span>{e.name}</span>
                  <button type="button" className={KNOPF} onClick={() => zumCanvas(e.id)}>
                    {t('geb.obj.toCanvas', 'Show in signal canvas')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
