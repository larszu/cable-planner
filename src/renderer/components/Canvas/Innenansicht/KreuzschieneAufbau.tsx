// #1240 Stufe 2 — Innenansicht einer Kreuzschiene: Matrix je Ebene,
// Sperren und Salvos. Eine eigene Ansicht, nicht die des Mischers.
//
// Die Video-Ebene ist dieselbe Tabelle, die Videohub-Export, Salvo-Blatt und
// Signalweg lesen (`videohubRouting.planned`); die Salvos sind die schon
// vorhandenen `videohubRouting.salvos`. Ohne Profil zeigt die Ansicht die
// Anschluesse des Geraets — gesperrt wird nichts.
//
// Dazu: Ebenenadresse (Matrix/Ebene) und Groesse je Ebene, Lock und
// Protect mit Besitzer und wahlweise nur auf der gewaehlten Ebene,
// Monitor-Ausgaenge, Kandidatenlisten je Ausgang und je Bedienpult, Ziel
// folgt Ziel, Buendel ueber die Ebenen und Tie-Lines zu anderen Kreuzschienen.
//
// „Bedienen als“: wer schaltet. Der Plan selbst oder ein Bedienpult; als
// Pult gelten dessen Kandidatenlisten zusaetzlich, und Sperren gehoeren ihm.
import { useMemo, useState } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { useProjectStore } from '../../../store/projectStore'
import { format, useTranslation } from '../../../lib/i18n'
import { promptDialog } from '../../../lib/promptDialog'
import {
  MONITOR_PREFIX,
  PLAN_OWNER,
  VIDEO_LEVEL,
  applyTiePath,
  canDisconnect,
  effectiveCounts,
  findTiePath,
  isBreakaway,
  isCandidate,
  levelAddress,
  levelSize,
  releaseTiePath,
  routeBundle,
  routerMatrixOf,
  routerPatch,
  setCrosspoint,
  setFollow,
  setLock,
  take,
  tieLinesOf,
  type ControlPanel,
  type CrosspointRefusal,
  type LockKind,
  type SwitchingProfile,
  type VirtualPort,
} from '../../../lib/switching'
import type { EquipmentItem } from '../../../types/equipment'
import { detectDeviceKind } from '../../../lib/deviceKind'
import { EmulatorSchalter } from './EmulatorSchalter'

const FELD = 'border border-cp-border bg-cp-surface-2 px-1 py-0.5'
const KNOPF = 'rounded-cp-s px-1.5 py-0.5 text-cp-accent hover:bg-cp-surface-3'

export const KreuzschieneAufbau = ({
  device,
  profile,
}: {
  device: EquipmentItem
  profile: SwitchingProfile | null
}) => {
  const t = useTranslation()
  const updateEquipment = useProjectStore((s) => s.updateEquipment)
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const [ebene, setEbene] = useState<string>(VIDEO_LEVEL)
  const [vormerken, setVormerken] = useState(false)
  const [nurEbene, setNurEbene] = useState(false)
  const [auswahl, setAuswahl] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [bedienerWahl, setBediener] = useState<string>(PLAN_OWNER)
  const levels = profile?.levels?.length ? profile.levels : [{ id: VIDEO_LEVEL, label: 'Video' }]
  const size = levelSize(profile, ebene)
  const inputs = device.inputs.slice(0, size.inputs ?? device.inputs.length)
  const outputs = device.outputs.slice(0, size.outputs ?? device.outputs.length)
  const monitore =
    ebene === VIDEO_LEVEL
      ? Array.from({ length: effectiveCounts(profile, device.switching).monitorOutputs ?? 0 }, (_, i) => ({
          id: `${MONITOR_PREFIX}${i + 1}`,
          name: format(t('switching.router.monitorOut', 'Monitor {n}'), { n: i + 1 }),
        }))
      : []
  const m = routerMatrixOf(device)
  const table = m.levels[ebene] ?? {}
  const pending = m.pending[ebene] ?? {}
  const sperren = profile?.features?.locks !== false
  const adresse = levelAddress(profile, device.switching, ebene)
  const sw = device.switching ?? {}
  const pulte = sw.panels ?? []
  // Ein geloeschtes Pult faellt auf den Plan zurueck.
  const bediener = pulte.some((p) => p.id === bedienerWahl) ? bedienerWahl : PLAN_OWNER
  const pult = pulte.find((p) => p.id === bediener)
  const monitorName = (id: string) =>
    format(t('switching.router.monitorOut', 'Monitor {n}'), { n: Number(id.slice(MONITOR_PREFIX.length)) })
  const zielName = (id: string) =>
    id.startsWith(MONITOR_PREFIX) ? monitorName(id) : (device.outputs.find((p) => p.id === id)?.name ?? id)

  const ablehnung = (r: CrosspointRefusal): string =>
    ({
      locked: t('switching.router.locked', 'This output is locked.'),
      protected: t('switching.router.protected', 'This output is protected by someone else.'),
      'no-disconnect': t('switching.router.noDisconnect', 'This router cannot disconnect an output; route another source instead.'),
      'not-candidate': pult
        ? format(t('switching.router.notCandidatePanel', 'This source is not allowed on this output for {panel}.'), { panel: pult.name })
        : t('switching.router.notCandidate', 'This source is not in the candidate list of the output.'),
      follows: t('switching.router.followsRefused', 'This output follows another one; switch that one or make it independent.'),
    })[r]

  const schalte = (dest: string, source: string | undefined) => {
    const r = setCrosspoint(m, profile, {
      dest,
      source,
      level: levels.length > 1 ? ebene : 'all',
      preset: vormerken,
      by: bediener,
    })
    if (r.refused) {
      setMeldung(ablehnung(r.refused))
      return
    }
    setMeldung(null)
    updateEquipment(device.id, routerPatch(device, r.state))
  }

  const sperre = (dest: string, kind: LockKind | '') => {
    const r = setLock(m, dest, kind ? { kind, ...(nurEbene && levels.length > 1 ? { levels: [ebene] } : {}) } : null, {
      by: bediener,
    })
    if (r.refused) {
      setMeldung(t('switching.router.lockOther', 'Someone else holds this lock.'))
      return
    }
    setMeldung(null)
    updateEquipment(device.id, routerPatch(device, r.state))
  }

  const salvos = device.videohubRouting?.salvos ?? []
  const salvoSpeichern = async () => {
    const name = await promptDialog(t('switching.router.salvoName', 'Salvo name:'), '')
    if (!name?.trim()) return
    const planned = routerPatch(device, m).videohubRouting?.planned ?? {}
    updateEquipment(device.id, {
      videohubRouting: {
        planned,
        salvos: [
          ...salvos,
          {
            id: uuidv4(),
            name: name.trim(),
            routing: { ...planned },
            createdAt: new Date().toISOString(),
          },
        ],
      },
    })
  }
  const salvoAusloesen = (routing: Record<number, number>) => {
    let s = m
    for (const [o, i] of Object.entries(routing)) {
      const out = device.outputs[Number(o)]
      const inp = device.inputs[i]
      if (!out || !inp) continue
      s = setCrosspoint(s, profile, {
        dest: out.id,
        source: inp.id,
        level: VIDEO_LEVEL,
        preset: vormerken,
        by: bediener,
      }).state
    }
    updateEquipment(device.id, routerPatch(device, s))
  }

  // ── Kandidaten: als Plan die des Ausgangs, als Pult die des Pults ──
  const kandidaten = auswahl ? (pult ? pult.candidates : sw.candidates)?.[auswahl] : undefined
  const setKandidaten = (dest: string, list: string[] | undefined) => {
    const c = { ...((pult ? pult.candidates : sw.candidates) ?? {}) }
    if (list) c[dest] = list
    else delete c[dest]
    const neu = Object.keys(c).length ? c : undefined
    if (!pult) return updateEquipment(device.id, { switching: { ...sw, candidates: neu } })
    const panels = pulte.map((p): ControlPanel => {
      if (p.id !== pult.id) return p
      const { candidates: _alt, ...rest } = p
      return neu ? { ...rest, candidates: neu } : rest
    })
    updateEquipment(device.id, { switching: { ...sw, panels } })
  }

  // ── Bedienpulte ──
  const pultNeu = async () => {
    const name = await promptDialog(t('switching.router.panelName', 'Panel or operator name:'), '')
    if (!name?.trim()) return
    const p: ControlPanel = { id: uuidv4(), name: name.trim() }
    updateEquipment(device.id, { switching: { ...sw, panels: [...pulte, p] } })
    setBediener(p.id)
  }
  const pultLoeschen = () => {
    if (!pult) return
    const panels = pulte.filter((p) => p.id !== pult.id)
    updateEquipment(device.id, { switching: { ...sw, panels: panels.length ? panels : undefined } })
    setBediener(PLAN_OWNER)
  }

  // ── Ziel folgt Ziel ──
  const folgt = (dest: string, leader: string) => {
    const r = setFollow(m, dest, leader || null)
    if (r.refused) return setMeldung(t('switching.router.followCycle', 'That would make the outputs follow each other in a circle.'))
    setMeldung(null)
    updateEquipment(device.id, routerPatch(device, r.state))
  }

  // ── Buendel ──
  const buendelNeu = async (art: 'virtualSources' | 'virtualDests') => {
    const name = await promptDialog(t('switching.router.bundleName', 'Bundle name:'), '')
    if (!name?.trim()) return
    const ports = art === 'virtualSources' ? device.inputs : device.outputs
    const members = Object.fromEntries(levels.map((l) => [l.id, ports[0]?.id ?? ''])) as Record<string, string>
    const v: VirtualPort = { id: uuidv4(), name: name.trim(), members }
    updateEquipment(device.id, { switching: { ...sw, [art]: [...(sw[art] ?? []), v] } })
  }
  const buendelMitglied = (art: 'virtualSources' | 'virtualDests', id: string, level: string, port: string) => {
    const list = (sw[art] ?? []).map((v) => {
      if (v.id !== id) return v
      const members = { ...v.members }
      if (port) members[level] = port
      else delete members[level]
      return { ...v, members }
    })
    updateEquipment(device.id, { switching: { ...sw, [art]: list } })
  }
  const [bQuelle, setBQuelle] = useState('')
  const [bZiel, setBZiel] = useState('')
  const buendelSchalten = () => {
    if (!bQuelle || !bZiel) return
    const r = routeBundle(m, profile, { source: bQuelle, dest: bZiel, preset: vormerken, by: bediener })
    if (r.refused) return setMeldung(ablehnung(r.refused))
    setMeldung(r.levels.length ? null : t('switching.router.bundleNoLevel', 'Source and destination share no level.'))
    if (r.levels.length) updateEquipment(device.id, routerPatch(device, r.state))
  }

  // ── Tie-Lines ──
  const ties = useMemo(() => tieLinesOf(equipment, cables), [equipment, cables])
  const eigeneTies = ties.filter((x) => x.from.eq === device.id || x.to.eq === device.id)
  const fremdQuellen = useMemo(() => {
    const andere = new Set(ties.flatMap((x) => [x.from.eq, x.to.eq]).filter((id) => id !== device.id))
    return equipment
      .filter((e) => andere.has(e.id))
      .flatMap((e) => e.inputs.map((p) => ({ eq: e.id, port: p.id, label: `${e.name} · ${p.name}` })))
  }, [ties, equipment, device.id])
  const [tieQuelle, setTieQuelle] = useState('')
  const ueberTies = () => {
    if (!auswahl || !tieQuelle || auswahl.startsWith(MONITOR_PREFIX)) return
    const [eq, port] = [tieQuelle.slice(0, tieQuelle.indexOf('|')), tieQuelle.slice(tieQuelle.indexOf('|') + 1)]
    const target = { eq: device.id, port: auswahl }
    const path = findTiePath(equipment, cables, { eq, port }, target, { level: ebene })
    if (!path) return setMeldung(t('switching.router.noTiePath', 'No free tie-line path to this output.'))
    const r = applyTiePath(equipment, path, target, { level: ebene })
    if (r.refused) return setMeldung(t('switching.router.tieRefused', 'A step on the path is locked.'))
    setMeldung(format(t('switching.router.tieRouted', 'Routed over {n} tie-line(s).'), { n: path.ties.length }))
    for (const [id, patch] of Object.entries(r.patches)) updateEquipment(id, patch)
  }
  const tieFreigeben = (target: string) => {
    const [eq, port] = [target.slice(0, target.indexOf(':')), target.slice(target.indexOf(':') + 1)]
    for (const [id, patch] of Object.entries(releaseTiePath(equipment, { eq, port }))) updateEquipment(id, patch)
  }

  const zeile = (o: { id: string; name: string }, monitor: boolean) => {
    const src = monitor ? m.monitor?.[o.id] : table[o.id]
    const lock = m.locks[o.id]
    const fremd = !!lock && lock.owner !== bediener
    const fuehrend = m.follows?.[o.id]
    return (
      <tr key={o.id} className={auswahl === o.id ? 'bg-cp-accent-soft' : undefined}>
        <th className="sticky left-0 whitespace-nowrap bg-cp-surface-1 px-2 text-left font-normal" title={o.name}>
          <button type="button" className="text-left" onClick={() => setAuswahl(auswahl === o.id ? null : o.id)}>
            {o.name}
          </button>
          {!monitor && isBreakaway(m, o.id) && (
            <span className="ml-1 text-cp-warn">{t('switching.router.breakaway', 'breakaway')}</span>
          )}
          {sw.tieLines?.[o.id] && <span className="ml-1 text-cp-text-muted">{t('switching.router.tieReserved', 'tie reserved')}</span>}
          {fuehrend && (
            <span className="ml-1 text-cp-text-muted">
              {format(t('switching.router.followsTag', 'follows {name}'), { name: zielName(fuehrend) })}
            </span>
          )}
        </th>
        {sperren && (
          <td className="px-1 text-center">
            <select
              value={lock?.kind ?? ''}
              disabled={fremd}
              title={lock ? format(t('switching.router.lockOwner', 'Owner: {owner}'), { owner: lock.owner }) : undefined}
              aria-label={format(t('switching.router.lockOutput', 'Lock {name}'), { name: o.name })}
              onChange={(e) => sperre(o.id, e.target.value as LockKind | '')}
              className={FELD}
            >
              <option value="">–</option>
              <option value="lock">{t('switching.router.lockKind.lock', 'Lock')}</option>
              <option value="protect">{t('switching.router.lockKind.protect', 'Protect')}</option>
            </select>
          </td>
        )}
        {inputs.map((p) => {
          const an = src === p.id
          const vor = pending[o.id] === p.id
          const erlaubt = !fuehrend && isCandidate(m, o.id, p.id, undefined, bediener)
          return (
            <td key={p.id} className="p-0">
              <button
                type="button"
                onClick={() => schalte(o.id, an ? undefined : p.id)}
                title={`${p.name} → ${o.name}`}
                aria-pressed={an}
                className={`m-px block h-4 w-4 rounded-cp-s border ${
                  an
                    ? 'border-cp-accent bg-cp-accent'
                    : vor
                      ? 'border-cp-warn bg-cp-accent-soft'
                      : erlaubt
                        ? 'border-cp-border bg-cp-surface-2 hover:bg-cp-surface-3'
                        : 'border-cp-border bg-cp-surface-1 opacity-40'
                }`}
              />
            </td>
          )
        })}
      </tr>
    )
  }

  const buendelListe = (art: 'virtualSources' | 'virtualDests') => (
    <ul className="space-y-1">
      {(sw[art] ?? []).map((v) => (
        <li key={v.id}>
          <span className="font-medium">{v.name}</span>
          {levels.map((l) => (
            <label key={l.id} className="mt-0.5 flex items-center gap-1">
              <span className="w-16 truncate text-cp-text-muted">{l.label}</span>
              <select
                value={v.members[l.id] ?? ''}
                onChange={(e) => buendelMitglied(art, v.id, l.id, e.target.value)}
                className={`${FELD} min-w-0 flex-1`}
              >
                <option value="">–</option>
                {(art === 'virtualSources' ? device.inputs : device.outputs).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </li>
      ))}
    </ul>
  )

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1 overflow-auto p-3" data-testid="kreuzschiene-matrix">
        {!profile && (
          <p
            className="mb-2 rounded-cp-card border border-cp-border bg-cp-surface-2 p-2 text-cp-xs text-cp-text-secondary"
            data-testid="innenansicht-leer"
          >
            {t(
              'switching.router.noProfile',
              'There is no profile for this router in the catalogue yet. The matrix shows the device’s ports; nothing is locked.',
            )}
          </p>
        )}
        <table className="border-collapse text-cp-xs">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-10 bg-cp-surface-1 px-2 text-left">
                {t('switching.router.output', 'Output')}
              </th>
              {sperren && <th className="sticky top-0 bg-cp-surface-1 px-1">{t('switching.router.lock', 'Lock')}</th>}
              {inputs.map((p, i) => (
                <th
                  key={p.id}
                  className="sticky top-0 bg-cp-surface-1 px-0.5 font-normal text-cp-text-muted"
                  title={p.name}
                >
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {outputs.map((o) => zeile(o, false))}
            {monitore.length > 0 && (
              <tr>
                <th colSpan={inputs.length + 2} className="px-2 pt-2 text-left font-medium text-cp-text-secondary">
                  {t('switching.router.monitorOutputs', 'Monitor outputs')}
                </th>
              </tr>
            )}
            {monitore.map((o) => zeile(o, true))}
          </tbody>
        </table>
      </div>
      <aside className="w-72 shrink-0 space-y-4 overflow-y-auto border-l border-cp-border bg-cp-surface-1 p-3 text-cp-xs">
        {profile && (
          <p className="text-cp-text-muted">
            {format(t('switching.router.size', '{in} × {out}, {levels} level(s).'), {
              in: inputs.length,
              out: outputs.length,
              levels: levels.length,
            })}{' '}
            <a href={profile.manufacturerUrl} target="_blank" rel="noreferrer" className="text-cp-accent underline">
              {t('switching.profile.source', 'Source')}
            </a>
          </p>
        )}
        {levels.length > 1 && (
          <label className="flex items-center gap-2">
            <span>{t('switching.router.level', 'Level')}</span>
            <select value={ebene} onChange={(e) => setEbene(e.target.value)} className={FELD}>
              {levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <section className="grid grid-cols-2 gap-1" data-testid="ebenen-adresse">
          {(['matrix', 'level'] as const).map((k) => (
            <label key={k} className="flex flex-col">
              <span className="text-cp-text-muted">
                {k === 'matrix' ? t('switching.router.matrixNo', 'Matrix no.') : t('switching.router.levelNo', 'Level no.')}
              </span>
              <input
                type="number"
                min={0}
                value={adresse[k] ?? ''}
                disabled={profile?.levels?.find((l) => l.id === ebene)?.[k] !== undefined}
                onChange={(e) => {
                  const la = { ...(sw.levelAddress ?? {}) }
                  const cur = { ...(la[ebene] ?? {}) }
                  const n = e.target.value === '' ? undefined : Math.max(0, Math.floor(Number(e.target.value)))
                  if (n === undefined) delete cur[k]
                  else cur[k] = n
                  if (Object.keys(cur).length) la[ebene] = cur
                  else delete la[ebene]
                  updateEquipment(device.id, { switching: { ...sw, levelAddress: Object.keys(la).length ? la : undefined } })
                }}
                className={FELD}
              />
            </label>
          ))}
        </section>
        <label className="flex items-center justify-between gap-2" data-testid="monitor-anzahl">
          <span>{t('switching.router.monitorOutputs', 'Monitor outputs')}</span>
          <input
            type="number"
            min={0}
            max={1000}
            value={effectiveCounts(profile, sw).monitorOutputs ?? ''}
            disabled={profile?.blocks.monitorOutputs !== undefined}
            onChange={(e) => {
              const blocks = { ...(sw.blocks ?? {}) }
              const n = e.target.value === '' ? 0 : Math.max(0, Math.floor(Number(e.target.value)))
              if (n) blocks.monitorOutputs = n
              else delete blocks.monitorOutputs
              updateEquipment(device.id, { switching: { ...sw, blocks: Object.keys(blocks).length ? blocks : undefined } })
            }}
            className={`${FELD} w-16`}
          />
        </label>
        <section data-testid="bedienen-als">
          <label className="flex items-center gap-2">
            <span>{t('switching.router.operateAs', 'Operate as')}</span>
            <select value={bediener} onChange={(e) => setBediener(e.target.value)} className={`${FELD} min-w-0 flex-1`}>
              <option value={PLAN_OWNER}>{t('switching.router.operatorPlan', 'Plan (everything)')}</option>
              {pulte.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-1 flex gap-1">
            <button type="button" onClick={() => void pultNeu()} className={KNOPF}>
              {t('switching.router.newPanel', 'New panel…')}
            </button>
            {pult && (
              <button type="button" onClick={pultLoeschen} className={KNOPF}>
                {t('switching.router.deletePanel', 'Remove panel')}
              </button>
            )}
          </div>
        </section>
        <section>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={vormerken} onChange={(e) => setVormerken(e.target.checked)} />
            {t('switching.router.preset', 'Preset, then take')}
          </label>
          {vormerken && (
            <button
              type="button"
              onClick={() => updateEquipment(device.id, routerPatch(device, take(m, bediener).state))}
              className="mt-1 rounded-cp-control bg-cp-accent px-3 py-1 text-white"
            >
              {t('switching.router.take', 'Take')}
            </button>
          )}
          {sperren && levels.length > 1 && (
            <label className="mt-1 flex items-center gap-2">
              <input type="checkbox" checked={nurEbene} onChange={(e) => setNurEbene(e.target.checked)} />
              {t('switching.router.lockLevelOnly', 'New locks on this level only')}
            </label>
          )}
          {!canDisconnect(profile) && (
            <p className="mt-1 text-cp-text-muted">{t('switching.router.noDisconnectHint', 'Every output always carries a source.')}</p>
          )}
          {meldung && <p className="mt-1 text-cp-warn">{meldung}</p>}
        </section>
        {auswahl && (
          <section data-testid="ziel-folgt">
            <label className="flex items-center gap-2">
              <span>{t('switching.router.follows', 'Follows')}</span>
              <select
                value={m.follows?.[auswahl] ?? ''}
                onChange={(e) => folgt(auswahl, e.target.value)}
                className={`${FELD} min-w-0 flex-1`}
              >
                <option value="">{t('switching.router.followsNone', '– (independent)')}</option>
                {[...device.outputs.map((p) => p.id), ...monitore.map((x) => x.id)]
                  .filter((id) => id !== auswahl)
                  .map((id) => (
                    <option key={id} value={id}>
                      {zielName(id)}
                    </option>
                  ))}
              </select>
            </label>
          </section>
        )}
        {auswahl && (
          <section data-testid="kandidaten">
            <h3 className="mb-1 font-medium text-cp-text">
              {pult
                ? format(t('switching.router.candidatesPanel', 'Candidate sources for {panel}'), { panel: pult.name })
                : t('switching.router.candidates', 'Candidate sources')}
            </h3>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!kandidaten}
                onChange={(e) => setKandidaten(auswahl, e.target.checked ? undefined : inputs.map((p) => p.id))}
              />
              {t('switching.router.allSources', 'All sources allowed')}
            </label>
            {kandidaten && (
              <div className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
                {inputs.map((p) => (
                  <label key={p.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={kandidaten.includes(p.id)}
                      onChange={(e) =>
                        setKandidaten(auswahl, e.target.checked ? [...kandidaten, p.id] : kandidaten.filter((x) => x !== p.id))
                      }
                    />
                    {p.name}
                  </label>
                ))}
              </div>
            )}
          </section>
        )}
        <section>
          <h3 className="mb-1 font-medium text-cp-text">{t('switching.router.salvos', 'Salvos')}</h3>
          <ul className="space-y-1">
            {salvos.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <button type="button" onClick={() => salvoAusloesen(s.routing)} className={KNOPF}>
                  {t('switching.router.fire', 'Fire')}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void salvoSpeichern()} className={`mt-1 ${KNOPF}`}>
            {t('switching.router.saveSalvo', 'Save current routing as salvo…')}
          </button>
        </section>
        <section data-testid="buendel">
          <h3 className="mb-1 font-medium text-cp-text">{t('switching.router.bundles', 'Bundles across levels')}</h3>
          <p className="mb-1 text-cp-text-muted">{t('switching.router.virtualSources', 'Virtual sources')}</p>
          {buendelListe('virtualSources')}
          <button type="button" onClick={() => void buendelNeu('virtualSources')} className={KNOPF}>
            {t('switching.router.newSourceBundle', 'New virtual source…')}
          </button>
          <p className="mb-1 mt-2 text-cp-text-muted">{t('switching.router.virtualDests', 'Virtual destinations')}</p>
          {buendelListe('virtualDests')}
          <button type="button" onClick={() => void buendelNeu('virtualDests')} className={KNOPF}>
            {t('switching.router.newDestBundle', 'New virtual destination…')}
          </button>
          {!!(sw.virtualSources?.length || sw.virtualDests?.length) && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <select value={bQuelle} onChange={(e) => setBQuelle(e.target.value)} className={FELD}>
                <option value="">{t('switching.router.source', 'Source')}</option>
                {[...(sw.virtualSources ?? []), ...device.inputs.map((p) => ({ id: p.id, name: p.name }))].map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              →
              <select value={bZiel} onChange={(e) => setBZiel(e.target.value)} className={FELD}>
                <option value="">{t('switching.router.output', 'Output')}</option>
                {[...(sw.virtualDests ?? []), ...device.outputs.map((p) => ({ id: p.id, name: p.name }))].map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <button type="button" onClick={buendelSchalten} className={KNOPF}>
                {t('switching.router.routeBundle', 'Route')}
              </button>
            </div>
          )}
        </section>
        {eigeneTies.length > 0 && (
          <section data-testid="tie-lines">
            <h3 className="mb-1 font-medium text-cp-text">{t('switching.router.tieLines', 'Tie-lines')}</h3>
            <ul className="space-y-1">
              {eigeneTies.map((x) => {
                const von = equipment.find((e) => e.id === x.from.eq)
                const nach = equipment.find((e) => e.id === x.to.eq)
                const r = von?.switching?.tieLines?.[x.from.port]
                return (
                  <li key={`${x.from.eq}:${x.from.port}`} className="flex items-center gap-1">
                    <span className="min-w-0 flex-1 truncate">
                      {von?.name} · {von?.outputs.find((p) => p.id === x.from.port)?.name} → {nach?.name}
                    </span>
                    {r ? (
                      <button type="button" onClick={() => tieFreigeben(r.for)} className={KNOPF} title={r.owner}>
                        {t('switching.router.tieRelease', 'Release')}
                      </button>
                    ) : (
                      <span className="text-cp-text-muted">{t('switching.router.tieFree', 'free')}</span>
                    )}
                  </li>
                )
              })}
            </ul>
            {auswahl && !auswahl.startsWith(MONITOR_PREFIX) && fremdQuellen.length > 0 && (
              <div className="mt-2 flex items-center gap-1">
                <select value={tieQuelle} onChange={(e) => setTieQuelle(e.target.value)} className={`${FELD} min-w-0 flex-1`}>
                  <option value="">{t('switching.router.remoteSource', 'Source on another router')}</option>
                  {fremdQuellen.map((q) => (
                    <option key={`${q.eq}|${q.port}`} value={`${q.eq}|${q.port}`}>
                      {q.label}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={ueberTies} className={KNOPF}>
                  {t('switching.router.routeTie', 'Route via tie-lines')}
                </button>
              </div>
            )}
          </section>
        )}
        {(profile?.idScheme === 'videohub' || detectDeviceKind(device) === 'videohub') && (
          <EmulatorSchalter device={device} kind="videohub" />
        )}
      </aside>
    </div>
  )
}
