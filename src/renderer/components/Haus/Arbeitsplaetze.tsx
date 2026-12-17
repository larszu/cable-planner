// ───────────────────────────────────────────────────────────────────────────
// Arbeitsplaetze der Regie (#1373): Vorlagen im Leerzustand, Rolle und
// Namensschild am gewaehlten Platz, Geraete des Signal-Canvas an den Platz
// stellen. Nichts ist Pflicht; ohne Platz bleibt die Ansicht, wie sie war.
// ───────────────────────────────────────────────────────────────────────────
import { useState } from 'react'
import { useT } from './i18n'
import { useProjectStore } from '../../store/projectStore'
import { geraetLoesen, geraetZuordnen, platzAendern, platzEntfernen, regieplatzAnlegen, regieplaetze } from '../../lib/raumPlaetze'

const KNOPF = 'border border-cp-border bg-cp-surface-1 px-2 py-1 text-cp-xs hover:bg-cp-surface-2 disabled:opacity-40'
const FELD = 'border border-cp-border bg-cp-surface-1 px-1 py-0.5 text-cp-xs'

export function Arbeitsplaetze({ gewaehltId, onGewaehlt, raumId }: { gewaehltId: string | null; onGewaehlt: (id: string | null) => void; raumId?: string }) {
  const { t } = useT()
  const objekte = useProjectStore((s) => s.project.raumObjekte)
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const setObjekte = useProjectStore((s) => s.setRaumObjekte)
  const [geraetId, setGeraetId] = useState('')
  const alle = objekte ?? []
  const plaetze = regieplaetze(alle, cables)
  const platz = plaetze.find((p) => p.id === gewaehltId)
  const tisch = platz ? alle.find((o) => o.id === platz.id) : undefined

  const vorlagen = [
    t('geb.desk.role.video', 'Video director'),
    t('geb.desk.role.audio', 'Audio'),
    t('geb.desk.role.light', 'Lighting'),
    t('geb.desk.role.camera', 'Camera'),
    t('geb.desk.role.intercom', 'Intercom'),
  ]
  const anlegen = (rolle: string) => {
    const neu = regieplatzAnlegen(alle, { rolle, ...(raumId ? { raumId } : {}) })
    setObjekte([...alle, neu])
    onGewaehlt(neu.id)
  }

  if (plaetze.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-1 text-cp-xs">
        <span className="leise">{t('geb.desk.empty', 'Add work stations:')}</span>
        {vorlagen.map((r) => (
          <button key={r} type="button" className={KNOPF} onClick={() => anlegen(r)}>{r}</button>
        ))}
      </div>
    )
  }
  const frei = equipment.filter((e) => !alle.some((o) => o.equipmentId === e.id))
  return (
    <div className="flex flex-wrap items-center gap-2 text-cp-xs">
      <button type="button" className={KNOPF} onClick={() => anlegen(t('geb.desk.new', 'New work station'))}>
        {t('geb.desk.add', 'Add work station')}
      </button>
      {platz && tisch && (
        <>
          <label className="inline-flex items-center gap-1">
            {t('geb.desk.name', 'Name')}
            <input className={FELD} value={tisch.name} onChange={(e) => setObjekte(platzAendern(alle, platz.id, { name: e.target.value }))} />
          </label>
          <label className="inline-flex items-center gap-1">
            {t('geb.desk.role', 'Role')}
            <input className={FELD} value={platz.rolle ?? ''} onChange={(e) => setObjekte(platzAendern(alle, platz.id, { rolle: e.target.value }))} />
          </label>
          <label className="inline-flex items-center gap-1">
            {t('geb.desk.tag', 'Name tag')}
            <input className={FELD} value={platz.namensschild ?? ''} onChange={(e) => setObjekte(platzAendern(alle, platz.id, { namensschild: e.target.value }))} />
          </label>
          <select className={FELD} value={geraetId} aria-label={t('geb.desk.device', 'Device at this station')} onChange={(e) => setGeraetId(e.target.value)}>
            <option value="">{t('geb.desk.pick', 'Device …')}</option>
            {frei.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <button type="button" className={KNOPF} disabled={!geraetId}
            onClick={() => {
              const e = equipment.find((x) => x.id === geraetId)
              if (e) setObjekte(geraetZuordnen(alle, platz.id, e.id, e.name))
              setGeraetId('')
            }}>
            {t('geb.desk.assign', 'Place at station')}
          </button>
          {platz.equipmentIds.length > 0 && (
            <button type="button" className={KNOPF} onClick={() => setObjekte(platz.equipmentIds.reduce(geraetLoesen, alle))}>
              {t('geb.desk.release', 'Take devices off')}
            </button>
          )}
          <button type="button" className={KNOPF} onClick={() => { setObjekte(platzEntfernen(alle, platz.id)); onGewaehlt(null) }}>
            {t('geb.desk.remove', 'Remove station')}
          </button>
        </>
      )}
    </div>
  )
}
