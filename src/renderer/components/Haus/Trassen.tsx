// ───────────────────────────────────────────────────────────────────────────
// Trassen — welcher Weg zwischen zwei Räumen nimmt noch etwas auf?
//
// Das ist der dritte offene Punkt aus Issue #1 („Leitungswege/Trassen zwischen
// den Punkten, mit Belegung").
//
// ─── WARUM DAS NICHT DIESELBE LISTE IST WIE `HausStrecke` ──────────────────
//
// Eine Hausstrecke ist eine fest verlegte LEITUNG: sie führt Signal oder
// Strom, und ein Plan-Kabel kann sie über eine erklärte Zuordnung benutzen.
// Eine Trasse ist der Kanal — sie führt nichts, sie NIMMT etwas AUF.
//
// Im Aufbau ist das der Unterschied zwischen „da liegt schon eine Leitung, die
// ich benutzen darf" und „da kann ich meine eigene durchziehen". Zwei Fragen,
// zwei Listen.
//
// ─── `unbekannt` IST DIE VORGABE, UND ZWAR ABSICHTLICH ─────────────────────
//
// Wer nicht nachgesehen hat, sagt das. Eine geratene Belegung liest sich im
// Plan genauso wie eine gemessene, und die Folge steht dann als „passt noch
// rein" auf einem Blatt, mit dem jemand auf die Leiter steigt.
// ───────────────────────────────────────────────────────────────────────────
import { useState } from 'react'
import { useT } from './i18n'
import { TabelleRahmen } from './TabelleRahmen'
import { Anlegen, Feld } from './Formular'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { wegFrei } from '../../haus/gebaeudeAuskunft'
import type { Belegung } from '../../haus/modell'

const BELEGUNGEN: Belegung[] = ['unbekannt', 'frei', 'teilbelegt', 'voll']

type UebersetzFn = (key: string, en: string) => string

/** Als FUNKTION und nicht als Modul-Konstante: die würde beim Laden einmal
 *  gebaut und bliebe in der Sprache stehen, die damals galt. */
const belegungText = (t: UebersetzFn): Record<Belegung, string> => ({
  unbekannt: t('geb.routes.load.unknown', 'unknown — nobody has looked'),
  frei: t('geb.routes.load.free', 'free'),
  teilbelegt: t('geb.routes.load.partial', 'partly occupied'),
  voll: t('geb.routes.load.full', 'full'),
})

/**
 * Was `wegFrei` zurückgibt, in einem Satz.
 *
 * Bis 2026-09-11 stand die KENNUNG in der Zelle: `keine-trasse` mit
 * Bindestrich, mitten in einer Tabelle aus deutschen Wörtern. Eine Kennung
 * ist ein Name für den Code und keine Auskunft für den Menschen — und
 * „keine-trasse" beantwortet die Frage der Spalte („bester Weg") gerade
 * nicht, sondern sagt, dass es keinen gibt.
 */
const wegText = (lage: ReturnType<typeof wegFrei>, t: UebersetzFn): string =>
  ({
    frei: t('geb.routes.best.free', 'free'),
    teilbelegt: t('geb.routes.best.partial', 'partly occupied'),
    voll: t('geb.routes.best.full', 'full'),
    unbekannt: t('geb.routes.best.unknown', 'unknown'),
    'keine-trasse': t('geb.routes.best.none', 'no route between these rooms'),
  })[lage]

export function Trassen() {
  const { t: uebersetze } = useT()
  const BELEGUNG_TEXT = belegungText(uebersetze)
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const trasseAnlegen = useGebaeudeStore((s) => s.trasseAnlegen)
  const entfernen = useGebaeudeStore((s) => s.entfernen)
  const [bezeichnung, setBezeichnung] = useState('')
  const [von, setVon] = useState('')
  const [nach, setNach] = useState('')
  const [belegung, setBelegung] = useState<Belegung>('unbekannt')
  const [hinweis, setHinweis] = useState('')

  const raeume = gebaeude.raeume
  const trassen = gebaeude.trassen ?? []
  const raumName = (id: string) => raeume.find((r) => r.id === id)?.name ?? '—'

  const anlegbar = bezeichnung.trim() !== '' && von !== '' && nach !== '' && von !== nach

  return (
    <section>
      <Anlegen
        titel={uebersetze('geb.routes.create.head', 'Add a cable route')}
        leer={trassen.length === 0}
        onAbsenden={() => {
          if (!anlegbar) return
          trasseAnlegen({
            bezeichnung: bezeichnung.trim(),
            vonRaumId: von,
            nachRaumId: nach,
            belegung,
            hinweis: hinweis.trim() || undefined,
          })
          setBezeichnung('')
          setHinweis('')
        }}
      >
        <Feld name={uebersetze('geb.routes.name', 'Name')}>
          <input
            value={bezeichnung}
            onChange={(e) => setBezeichnung(e.target.value)}
            placeholder={uebersetze('geb.routes.name.placeholder', 'Name (e.g. conduit stage–control room)')}
          />
        </Feld>
        <Feld name={uebersetze('geb.routes.from.aria', 'From room')}>
          <select value={von} onChange={(e) => setVon(e.target.value)}>
            <option value="">{uebersetze('geb.routes.from', 'from …')}</option>
            {raeume.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Feld>
        <Feld name={uebersetze('geb.routes.to.aria', 'To room')}>
          <select value={nach} onChange={(e) => setNach(e.target.value)}>
            <option value="">{uebersetze('geb.routes.to', 'to …')}</option>
            {raeume.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Feld>
        <Feld name={uebersetze('geb.routes.load', 'Occupancy')}>
          <select value={belegung} onChange={(e) => setBelegung(e.target.value as Belegung)}>
            {BELEGUNGEN.map((b) => (
              <option key={b} value={b}>
                {BELEGUNG_TEXT[b]}
              </option>
            ))}
          </select>
        </Feld>
        <Feld name={uebersetze('geb.routes.note', 'Note')}>
          <input
            value={hinweis}
            onChange={(e) => setHinweis(e.target.value)}
            placeholder={uebersetze('geb.routes.note.placeholder', 'What is already in there?')}
          />
        </Feld>
        <button type="submit" className="knopf-primaer" disabled={!anlegbar}>
          {uebersetze('geb.routes.add', 'Add route')}
        </button>
      </Anlegen>

      {raeume.length < 2 && (
        <div className="leer-flaeche">
          <p className="leer">
            {uebersetze(
              'geb.routes.needRooms',
              'A route connects two rooms. Create at least two rooms under "Rooms" first.',
            )}
          </p>
        </div>
      )}

      {trassen.length === 0 ? (
        <p className="leer">{uebersetze('geb.routes.empty', 'No route recorded yet.')}</p>
      ) : (
        <TabelleRahmen>
        <table>
          <thead>
            <tr>
              <th>{uebersetze('geb.routes.name', 'Name')}</th>
              <th>{uebersetze('geb.routes.col.from', 'From')}</th>
              <th>{uebersetze('geb.routes.col.to', 'To')}</th>
              <th>{uebersetze('geb.routes.load', 'Occupancy')}</th>
              <th>{uebersetze('geb.routes.col.best', 'Best route')}</th>
              <th>{uebersetze('geb.routes.note', 'Note')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {trassen.map((t) => (
              <tr key={t.id}>
                <td>{t.bezeichnung}</td>
                <td>{raumName(t.vonRaumId)}</td>
                <td>{raumName(t.nachRaumId)}</td>
                <td>{BELEGUNG_TEXT[t.belegung]}</td>
                {/* Der beste Weg zwischen DIESEN beiden Räumen, über alle
                    Trassen hinweg. Wer drei Rohre nebeneinander hat, will
                    nicht drei Zeilen lesen, sondern eine Antwort. */}
                <td>{wegText(wegFrei(gebaeude, t.vonRaumId, t.nachRaumId), uebersetze)}</td>
                <td>{t.hinweis ?? '—'}</td>
                <td>
                  <button type="button" onClick={() => entfernen(t.id)}>
                    {uebersetze('geb.common.remove', 'Remove')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </TabelleRahmen>
      )}
    </section>
  )
}
