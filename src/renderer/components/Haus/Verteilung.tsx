// ───────────────────────────────────────────────────────────────────────────
// Verteilung — welche Kreise hängen zusammen, und woran?
//
// Die Vertragsfrage `kreisGeschwister`, und sie ist die, deren Fehlen im
// Betrieb weh tut: wer sie nicht stellt, plant das Rig auf zwei Dosen, die
// gemeinsam abschalten, und merkt es in der Show.
//
// DIE ANTWORT HAT DREI ZUSTÄNDE, NICHT ZWEI. „Am selben RCD" ist die
// vollständige Auskunft. „Am selben Kreis" ist eine UNTERGRENZE — das Gebäude
// nennt für diesen Kreis keinen RCD, also sind weitere Punkte möglich. Und
// „nicht bekannt" ist keine leere Liste: die läse sich als „teilt sich mit
// niemandem", und das hat das Gebäude nie gesagt.
// ───────────────────────────────────────────────────────────────────────────
import { Fragment, useState } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { locale, useT } from './i18n'
import { TabelleRahmen } from './TabelleRahmen'
import { Anlegen, Feld } from './Formular'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { kreisGeschwister } from '../../haus/vertrag'
import { ausgangsAuskunft, PHASEN_FOLGE } from '../../haus/verteilerAusgaenge'
import { aushangHtml, VERTEILER_STATUS, verteilerStatusText } from '../../haus/stromlageplan'
import type { Phase, VerteilerAusgang, VerteilerStatus } from '../../haus/modell'
import { printHtmlDocument } from '../../lib/printHtml'

export function Verteilung() {
  const { t, format, sprache } = useT()
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const verteilungAnlegen = useGebaeudeStore((s) => s.verteilungAnlegen)
  const kreisAnlegen = useGebaeudeStore((s) => s.kreisAnlegen)
  const verteilungAendern = useGebaeudeStore((s) => s.verteilungAendern)
  const kreisAendern = useGebaeudeStore((s) => s.kreisAendern)
  const statusText = verteilerStatusText(t)
  const [name, setName] = useState('')
  const [kreisName, setKreisName] = useState('')
  const [rcd, setRcd] = useState('')
  const [kreisVerteilung, setKreisVerteilung] = useState('')

  const nachId = new Map(gebaeude.punkte.map((p) => [p.id, p.bezeichnung]))

  return (
    <section>
      <Anlegen
        titel={t('geb.dist.create.head', 'Add a distribution board')}
        leer={gebaeude.verteilungen.length === 0}
        onAbsenden={() => {
          const b = name.trim()
          if (!b) return
          const raumId = gebaeude.raeume[0]?.id ?? ''
          verteilungAnlegen({ bezeichnung: b, raumId, art: 'schaltschrank' })
          setName('')
        }}
      >
        <Feld name={t('geb.dist.new.aria', 'Name of the distribution board')}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('geb.dist.new.placeholder', 'New switchgear cabinet / sub-distribution board')}
          />
        </Feld>
        <button type="submit" className="knopf-primaer" disabled={!name.trim()}>
          {t('geb.common.add', 'Add')}
        </button>
      </Anlegen>

      {gebaeude.verteilungen.length > 0 && (
        <Anlegen
          titel={t('geb.dist.circuit.head', 'Add a circuit')}
          leer={gebaeude.stromkreise.length === 0}
          onAbsenden={() => {
            const b = kreisName.trim()
            if (!b) return
            kreisAnlegen({
              bezeichnung: b,
              // Vorgabe ist der erste Verteiler; gewaehlt wird nur, wenn es mehrere gibt.
              verteilungId: gebaeude.verteilungen.some((v) => v.id === kreisVerteilung)
                ? kreisVerteilung
                : gebaeude.verteilungen[0].id,
              // Leer heisst „nicht angegeben" und wird nicht zu einer leeren
              // Zeichenkette: die waere ein RCD mit dem Namen „".
              ...(rcd.trim() ? { rcdId: rcd.trim() } : {}),
            })
            setKreisName('')
            setRcd('')
          }}
        >
          <Feld name={t('geb.dist.circuit.aria', 'Name of the circuit')}>
            <input
              value={kreisName}
              onChange={(e) => setKreisName(e.target.value)}
              placeholder={t('geb.dist.circuit.placeholder', 'New circuit')}
            />
          </Feld>
          {gebaeude.verteilungen.length > 1 && (
            <Feld name={t('geb.dist.circuit.board', 'Distribution board')}>
              <select value={kreisVerteilung} onChange={(e) => setKreisVerteilung(e.target.value)}>
                {gebaeude.verteilungen.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.bezeichnung}
                  </option>
                ))}
              </select>
            </Feld>
          )}
          <Feld name="RCD">
            <input
              value={rcd}
              onChange={(e) => setRcd(e.target.value)}
              placeholder={t('geb.dist.rcd.placeholder', 'RCD (empty = not stated)')}
            />
          </Feld>
          <button type="submit" className="knopf-primaer" disabled={!kreisName.trim()}>
            {t('geb.dist.circuit.add', 'Add circuit')}
          </button>
        </Anlegen>
      )}

      {gebaeude.verteilungen.length === 0 ? (
        <div className="leer-flaeche">
          <p className="leer">
            {t(
              'geb.dist.empty',
              'No distribution board yet. A switchgear cabinet is where the building\'s circuits begin — and the reason why two outlets in different rooms can go dead together.',
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="leiste">
            <button
              type="button"
              onClick={() => printHtmlDocument(aushangHtml(gebaeude, t, new Date().toLocaleDateString(locale(sprache))))}
            >
              {t('geb.dist.notice.print', 'Print notice…')}
            </button>
          </div>
          <TabelleRahmen>
            <table>
              <caption>{t('geb.dist.table.boards', 'Distribution boards')}</caption>
              <thead>
                <tr>
                  <th>{t('geb.common.name', 'Name')}</th>
                  <th>{t('geb.common.kind', 'Kind')}</th>
                  <th className="rechts">{t('geb.dist.col.circuits', 'Circuits')}</th>
                  <th>{t('geb.dist.col.rated', 'Rated current')}</th>
                  <th>{t('geb.dist.col.meter', 'Meter no.')}</th>
                  <th>{t('geb.dist.col.status', 'Status')}</th>
                  <th>{t('geb.dist.col.note', 'Note')}</th>
                  <th>{t('geb.dist.col.adapter', 'Adapters')}</th>
                </tr>
              </thead>
              <tbody>
                {gebaeude.verteilungen.map((v) => (
                  <tr key={v.id}>
                    <td>{v.bezeichnung}</td>
                    <td>
                      {v.art === 'schaltschrank'
                        ? t('geb.dist.kind.cabinet', 'Switchgear cabinet')
                        : t('geb.dist.kind.sub', 'Sub-distribution board')}
                    </td>
                    <td className="rechts">
                      {gebaeude.stromkreise.filter((k) => k.verteilungId === v.id).length}
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        className="schmal"
                        aria-label={format(t('geb.dist.rated.aria', 'Rated current of {name} in amperes'), { name: v.bezeichnung })}
                        value={v.nennstromA ?? ''}
                        onChange={(e) => {
                          const a = Number(e.target.value)
                          verteilungAendern(v.id, { nennstromA: e.target.value !== '' && Number.isFinite(a) && a > 0 ? a : undefined })
                        }}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={format(t('geb.dist.meter.aria', 'Meter number of {name}'), { name: v.bezeichnung })}
                        value={v.zaehlerNr ?? ''}
                        onChange={(e) => verteilungAendern(v.id, { zaehlerNr: e.target.value })}
                      />
                    </td>
                    <td>
                      <div className="status-zelle">
                      <span className={`verteiler-status ${v.status ?? 'offen'}`} aria-hidden="true" />
                      <select
                        aria-label={format(t('geb.dist.status.aria', 'Status of {name}'), { name: v.bezeichnung })}
                        value={v.status ?? ''}
                        onChange={(e) => verteilungAendern(v.id, { status: (e.target.value || undefined) as VerteilerStatus | undefined })}
                      >
                        <option value="">{t('geb.common.notStated', 'not stated')}</option>
                        {VERTEILER_STATUS.map((st) => (
                          <option key={st} value={st}>
                            {statusText[st]}
                          </option>
                        ))}
                      </select>
                      </div>
                    </td>
                    <td>
                      <input
                        aria-label={format(t('geb.dist.note.aria', 'Note at {name}'), { name: v.bezeichnung })}
                        value={v.hinweis ?? ''}
                        placeholder={t('geb.dist.note.placeholder', 'e.g. fuse change')}
                        onChange={(e) => verteilungAendern(v.id, { hinweis: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={format(t('geb.dist.adapter.aria', 'Adapters at {name}'), { name: v.bezeichnung })}
                        value={v.adapter ?? ''}
                        placeholder={t('geb.dist.adapter.placeholder', 'e.g. 63 → 32 A')}
                        onChange={(e) => verteilungAendern(v.id, { adapter: e.target.value })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelleRahmen>

          <TabelleRahmen>
            <table data-testid="verteiler-ausgaenge">
              <caption>{t('geb.dist.table.outputs', 'Outputs')}</caption>
              <thead>
                <tr>
                  <th>{t('geb.dist.out.board', 'Board')}</th>
                  <th>{t('geb.dist.out.name', 'Output')}</th>
                  <th>{t('geb.dist.col.rated', 'Rated current')}</th>
                  <th>{t('geb.dist.out.phase', 'Phase')}</th>
                  <th className="rechts">{t('geb.dist.col.circuits', 'Circuits')}</th>
                  <th>{t('geb.dist.out.verdict', 'Check')}</th>
                </tr>
              </thead>
              <tbody>
                {gebaeude.verteilungen.map((v) => {
                  const auskunft = ausgangsAuskunft(gebaeude, v)
                  const setze = (id: string, patch: Partial<VerteilerAusgang>) =>
                    verteilungAendern(v.id, {
                      ausgaenge: (v.ausgaenge ?? []).map((a) => {
                        if (a.id !== id) return a
                        const neu: Record<string, unknown> = { ...a, ...patch }
                        for (const [k, w] of Object.entries(neu)) if (w === undefined || w === '') delete neu[k]
                        return neu as unknown as VerteilerAusgang
                      }),
                    })
                  return (
                    <Fragment key={v.id}>
                      {auskunft.zeilen.map((z) => (
                        <tr key={z.ausgang.id}>
                          <td>{v.bezeichnung}</td>
                          <td>
                            <input
                              aria-label={format(t('geb.dist.out.name.aria', 'Name of the output {n} at {name}'), { n: z.position + 1, name: v.bezeichnung })}
                              value={z.ausgang.bezeichnung}
                              onChange={(e) => setze(z.ausgang.id, { bezeichnung: e.target.value })}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              className="schmal"
                              aria-label={format(t('geb.dist.out.rated.aria', 'Rated current of {name} in amperes'), { name: z.ausgang.bezeichnung })}
                              value={z.ausgang.nennstromA ?? ''}
                              onChange={(e) => {
                                const a = Number(e.target.value)
                                setze(z.ausgang.id, { nennstromA: e.target.value !== '' && Number.isFinite(a) && a > 0 ? a : undefined })
                              }}
                            />
                          </td>
                          <td>
                            <select
                              aria-label={format(t('geb.dist.out.phase.aria', 'Phase of {name}'), { name: z.ausgang.bezeichnung })}
                              value={z.ausgang.phase ?? ''}
                              onChange={(e) => setze(z.ausgang.id, { phase: (e.target.value || undefined) as Phase | undefined })}
                            >
                              <option value="">
                                {format(t('geb.dist.out.phase.auto', '{phase} (usual order)'), { phase: z.phase })}
                              </option>
                              {PHASEN_FOLGE.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="rechts">{z.kreise.length}</td>
                          <td className={z.urteil === 'zuviel' ? 'warn' : 'leise'}>
                            {z.urteil === 'zuviel'
                              ? format(t('geb.dist.out.over', 'Circuits add up to {sum} A, above the {rated} A of the output'), {
                                  sum: z.summeKreisA ?? 0,
                                  rated: z.ausgang.nennstromA ?? 0,
                                })
                              : z.urteil === 'ok'
                                ? t('geb.dist.out.ok', 'within the rated current')
                                : t('geb.dist.out.unknown', 'no verdict: rated current or circuit fuse not entered')}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td>{v.bezeichnung}</td>
                        <td colSpan={4}>
                          <button
                            type="button"
                            onClick={() =>
                              verteilungAendern(v.id, {
                                ausgaenge: [
                                  ...(v.ausgaenge ?? []),
                                  { id: uuidv4(), bezeichnung: `${(v.ausgaenge?.length ?? 0) + 1}` },
                                ],
                              })
                            }
                          >
                            {t('geb.dist.out.add', 'Add output')}
                          </button>
                        </td>
                        <td className="leise">
                          {auskunft.zeilen.length > 0 && auskunft.basis === 'assumed'
                            ? t('geb.dist.out.assumed', 'No rated current entered: assumed, no verdict')
                            : ''}
                        </td>
                      </tr>
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </TabelleRahmen>

          {gebaeude.stromkreise.some((k) => (gebaeude.verteilungen.find((v) => v.id === k.verteilungId)?.ausgaenge?.length ?? 0) > 0) && (
            <TabelleRahmen>
              <table>
                <caption>{t('geb.dist.table.circuitTargets', 'Circuit to output')}</caption>
                <thead>
                  <tr>
                    <th>{t('geb.dist.out.circuit', 'Circuit')}</th>
                    <th>{t('geb.dist.out.board', 'Board')}</th>
                    <th>{t('geb.dist.out.name', 'Output')}</th>
                  </tr>
                </thead>
                <tbody>
                  {gebaeude.stromkreise.map((k) => {
                    const v = gebaeude.verteilungen.find((x) => x.id === k.verteilungId)
                    if (!v?.ausgaenge?.length) return null
                    return (
                      <tr key={k.id}>
                        <td>{k.bezeichnung}</td>
                        <td>{v.bezeichnung}</td>
                        <td>
                          <select
                            aria-label={format(t('geb.dist.out.target.aria', 'Output of circuit {name}'), { name: k.bezeichnung })}
                            value={k.ausgangId ?? ''}
                            onChange={(e) => kreisAendern(k.id, { ausgangId: e.target.value || undefined })}
                          >
                            <option value="">{t('geb.common.notStated', 'not stated')}</option>
                            {v.ausgaenge.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.bezeichnung}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </TabelleRahmen>
          )}

          <TabelleRahmen>
            <table>
              <caption>{t('geb.dist.table.together', 'What goes dead together?')}</caption>
              <thead>
                <tr>
                  <th>{t('geb.dist.col.point', 'Point')}</th>
                  <th>{t('geb.dist.col.basis', 'Basis')}</th>
                  <th>{t('geb.dist.col.linkedWith', 'Linked with')}</th>
                </tr>
              </thead>
              <tbody>
                {gebaeude.punkte.map((p) => {
                  const g = kreisGeschwister(gebaeude, p.id, t)
                  return (
                    <tr key={p.id}>
                      <td>{p.bezeichnung}</td>
                      <td className="leise">
                        {g.bekannt
                          ? g.grundlage === 'rcd'
                            ? t('geb.dist.basis.rcd', 'RCD — complete')
                            : t('geb.dist.basis.circuit', 'Circuit — lower bound, no RCD stated')
                          : t('geb.dist.basis.unknown', 'not known')}
                      </td>
                      <td>
                        {g.bekannt ? (
                          g.punkte.length === 0 ? (
                            <span className="leise">{t('geb.dist.withNothing', 'with nothing')}</span>
                          ) : (
                            g.punkte.map((id) => nachId.get(id) ?? id).join(', ')
                          )
                        ) : (
                          <span className="leise">{g.grund}</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TabelleRahmen>
        </>
      )}
    </section>
  )
}
