// ───────────────────────────────────────────────────────────────────────────
// Grundriss je Raum und Lageplan mit Verteilern (#1374, #1364, facility#25).
//
// EINE Sicht fuer beides: der Lageplan ist der Grundriss eines Raums (dessen
// Bild das Gelaende zeigt), gefiltert auf die Verteiler und mit dem Stand als
// Farbe — und als Wort in der Liste. Gerechnet wird in
// `haus/grundrissAnsicht.ts`; hier wird nur gezeichnet und geklickt.
//
// Bild: als data:-URL am Raum (`Raum.grundriss.quelle`), verkleinert. Der
// Massstab ist eine Eingabe (Bildbreite in m); ohne ihn laesst sich nichts
// setzen, und die Sicht sagt das.
// ───────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react'
import { useT } from './i18n'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { grundrissAnsicht, lageplanStand, markeEntfernen, markeSetzen, type Marke, type MarkenArt } from '../../haus/grundrissAnsicht'
import { VERTEILER_STATUS, verteilerStatusText } from '../../haus/stromlageplan'

const BREITE = 1000
const MAX_PX = 1600

/** Bild einlesen und auf hoechstens MAX_PX Breite verkleinern (JPEG). */
const bildLaden = (datei: File): Promise<string> =>
  new Promise((ok, fehler) => {
    const url = URL.createObjectURL(datei)
    const img = new Image()
    img.onload = () => {
      const f = Math.min(1, MAX_PX / img.naturalWidth)
      const c = document.createElement('canvas')
      c.width = Math.round(img.naturalWidth * f)
      c.height = Math.round(img.naturalHeight * f)
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      ok(c.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      fehler(new Error('image'))
    }
    img.src = url
  })

const FARBE: Record<string, string> = {
  geplant: 'var(--cp-text-muted)',
  aufgebaut: 'var(--cp-accent)',
  keinAufbau: 'var(--cp-danger)',
  eigenmessung: 'var(--cp-ok)',
  offen: 'var(--cp-border-strong)',
}

export function GrundrissSicht({ lageplan = false }: { lageplan?: boolean }) {
  const { t, format } = useT()
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const raumAendern = useGebaeudeStore((s) => s.raumAendern)
  const gebaeudeSetzen = useGebaeudeStore((s) => s.gebaeudeSetzen)
  const arten: MarkenArt[] = lageplan ? ['verteilung'] : ['punkt', 'verteilung', 'schaltstelle']

  const vorgabe =
    (lageplan
      ? [...gebaeude.raeume].sort(
          (a, b) =>
            gebaeude.verteilungen.filter((v) => v.raumId === b.id).length -
            gebaeude.verteilungen.filter((v) => v.raumId === a.id).length,
        )[0]?.id
      : gebaeude.raeume[0]?.id) ?? ''
  const [raumWahl, setRaumId] = useState(vorgabe)
  const raumId = gebaeude.raeume.some((r) => r.id === raumWahl) ? raumWahl : vorgabe
  const [wahl, setWahl] = useState<{ art: MarkenArt; id: string } | null>(null)
  const [seite, setSeite] = useState(0.7)
  const [fehler, setFehler] = useState(false)
  const raum = gebaeude.raeume.find((r) => r.id === raumId)
  const ansicht = useMemo(() => (raumId ? grundrissAnsicht(gebaeude, raumId, arten) : null), [gebaeude, raumId, lageplan]) // eslint-disable-line react-hooks/exhaustive-deps
  const quelle = ansicht?.quelle
  useEffect(() => {
    if (!quelle) return
    const img = new Image()
    img.onload = () => img.naturalWidth > 0 && setSeite(img.naturalHeight / img.naturalWidth)
    img.src = quelle
  }, [quelle])
  const stand = lageplanStand(gebaeude, raumId)
  const statusText = verteilerStatusText(t)

  if (gebaeude.raeume.length === 0) {
    return <p className="leise">{t('geb.plan.noRooms', 'No rooms yet. Add a room under "Rooms" first.')}</p>
  }

  const bildSetzen = async (datei: File | undefined) => {
    if (!datei || !raum) return
    setFehler(false)
    try {
      const quelle = await bildLaden(datei)
      raumAendern(raum.id, { grundriss: { quelle, meterProBild: raum.grundriss?.meterProBild ?? 0 } })
    } catch {
      setFehler(true)
    }
  }
  const massstabSetzen = (roh: string) => {
    if (!raum?.grundriss) return
    const n = Number(roh.replace(',', '.'))
    raumAendern(raum.id, { grundriss: { ...raum.grundriss, meterProBild: Number.isFinite(n) && n > 0 ? n : 0 } })
  }
  const klick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!wahl || !raum) return
    const r = e.currentTarget.getBoundingClientRect()
    if (r.width === 0) return
    gebaeudeSetzen(markeSetzen(gebaeude, raum.id, wahl.art, wahl.id, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width))
    setWahl(null)
  }
  const zeile = (m: Marke) => (
    <li key={`${m.art}:${m.id}`}>
      <span className={m.art === 'verteilung' ? `verteiler-status ${m.status ?? 'offen'}` : undefined} aria-hidden="true" />
      {m.bezeichnung}
      {m.status ? ` · ${statusText[m.status]}` : ''}
      {m.nennstromA !== undefined ? ` · ${m.nennstromA} A` : ''}{' '}
      <button
        type="button"
        aria-pressed={wahl?.id === m.id}
        disabled={!ansicht?.quelle || ansicht.massstabFehlt}
        onClick={() => setWahl(wahl?.id === m.id ? null : { art: m.art, id: m.id })}
      >
        {m.lage ? t('geb.plan.move', 'Move') : t('geb.plan.place', 'Place')}
      </button>
      {m.lage && (
        <button type="button" onClick={() => gebaeudeSetzen(markeEntfernen(gebaeude, m.art, m.id))}>
          {t('geb.plan.remove', 'Remove')}
        </button>
      )}
    </li>
  )

  const hoehe = BREITE * seite
  return (
    <div className="flex flex-col gap-3">
      <div className="zeile">
        <label>
          {t('geb.plan.room', 'Room')}
          <select value={raumId} onChange={(e) => { setRaumId(e.target.value); setWahl(null) }}>
            {gebaeude.raeume.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {lageplan ? t('geb.plan.image.site', 'Site plan (image)') : t('geb.plan.image', 'Floor plan (image)')}
          <input type="file" accept="image/*" onChange={(e) => void bildSetzen(e.target.files?.[0])} />
        </label>
        {raum?.grundriss?.quelle && (
          <label>
            {t('geb.plan.scale', 'Width of the image in metres')}
            <input
              className="schmal-zahl"
              inputMode="decimal"
              value={raum.grundriss.meterProBild > 0 ? String(raum.grundriss.meterProBild) : ''}
              onChange={(e) => massstabSetzen(e.target.value)}
            />
          </label>
        )}
      </div>
      {fehler && <p className="fehler">{t('geb.plan.imageError', 'That image could not be read.')}</p>}
      {ansicht?.massstabFehlt && (
        <p className="leise" role="note">
          {t('geb.plan.noScale', 'Enter the width of the image in metres first — without a scale nothing can be placed.')}
        </p>
      )}
      {lageplan && (
        <p className="leise">
          {format(t('geb.plan.stand', '{a} set up · {p} planned · {k} not set up · {e} own metering · {o} not stated'), {
            a: stand.aufgebaut, p: stand.geplant, k: stand.keinAufbau, e: stand.eigenmessung, o: stand.offen,
          })}
        </p>
      )}
      {ansicht?.quelle ? (
        <svg
          viewBox={`0 0 ${BREITE} ${hoehe}`}
          style={{ width: '100%', cursor: wahl ? 'crosshair' : 'default', background: 'var(--cp-surface-2, transparent)' }}
          onClick={klick}
          role="img"
          aria-label={t('geb.plan.aria', 'Plan of the room with marked objects')}
        >
          <image
            href={ansicht.quelle}
            x={0}
            y={0}
            width={BREITE}
            height={hoehe}
            preserveAspectRatio="xMinYMin meet"
          />
          {ansicht.marken.map((m) =>
            m.anteilX === null || m.anteilY === null ? null : (
              <g key={`${m.art}:${m.id}`} transform={`translate(${m.anteilX * BREITE} ${m.anteilY * BREITE})`}>
                <circle r={m.art === 'verteilung' ? 11 : 7} fill={FARBE[m.status ?? 'offen']} stroke="var(--cp-text)" strokeWidth={1.5} />
                {m.status === 'keinAufbau' && <path d="M-9 -9 L9 9 M9 -9 L-9 9" stroke="var(--cp-danger)" strokeWidth={2} />}
                <text x={14} y={4} fontSize={14} fill="var(--cp-text)">
                  {m.bezeichnung}
                </text>
              </g>
            ),
          )}
        </svg>
      ) : (
        <p className="leise">{t('geb.plan.noImage', 'No image yet. Choose an image of the room to place objects on it.')}</p>
      )}
      <ul className="liste">
        {ansicht?.marken.map(zeile)}
        {ansicht?.offen.map(zeile)}
      </ul>
      {lageplan && (
        <p className="leise">
          {t('geb.plan.legend', 'Colour and wording: ')}
          {VERTEILER_STATUS.map((s) => statusText[s]).join(' · ')}
        </p>
      )}
    </div>
  )
}
