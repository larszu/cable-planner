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
import { useState } from 'react'
import { useT } from './i18n'
import { TabelleRahmen } from './TabelleRahmen'
import { Anlegen, Feld } from './Formular'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { kreisGeschwister } from '../../haus/vertrag'

export function Verteilung() {
  const { t } = useT()
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const verteilungAnlegen = useGebaeudeStore((s) => s.verteilungAnlegen)
  const kreisAnlegen = useGebaeudeStore((s) => s.kreisAnlegen)
  const [name, setName] = useState('')
  const [kreisName, setKreisName] = useState('')
  const [rcd, setRcd] = useState('')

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
              verteilungId: gebaeude.verteilungen[0].id,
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
          <TabelleRahmen>
            <table>
              <caption>{t('geb.dist.table.boards', 'Distribution boards')}</caption>
              <thead>
                <tr>
                  <th>{t('geb.common.name', 'Name')}</th>
                  <th>{t('geb.common.kind', 'Kind')}</th>
                  <th className="rechts">{t('geb.dist.col.circuits', 'Circuits')}</th>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelleRahmen>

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
