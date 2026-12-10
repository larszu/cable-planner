// ───────────────────────────────────────────────────────────────────────────
// Maengel des Gebaeudes — gezeigt, nicht hier gepflegt (#1374).
//
// Maengel sind im cable-planner Notizen (#1356): dort stehen Status,
// Zustaendigkeit, Foto und der BCF-Austausch. Diese Sicht zeigt, was mit einer
// `.avfacility`-Datei hereinkam, und gibt es an die Notizen weiter. Ein neuer
// Mangel wird als Notiz angelegt.
// ───────────────────────────────────────────────────────────────────────────
import { locale, useT } from './i18n'
import { TabelleRahmen } from './TabelleRahmen'
import { useGebaeudeStore } from '../../haus/gebaeudeStore'
import { mangelObjektName, notizAusMangel, offeneUebernahmen } from '../../haus/maengelNotizen'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'

const datum = (iso: string, kennung: string): string => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(kennung)
}

export function Maengel() {
  const { t, format, sprache } = useT()
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const notizen = useProjectStore((s) => s.project.notizen)
  const notizenUebernehmen = useProjectStore((s) => s.notizenUebernehmen)
  const openNotizen = useUiStore((s) => s.openNotizen)
  const closeHausDialog = useUiStore((s) => s.closeHausDialog)

  const offen = offeneUebernahmen(gebaeude, notizen ?? [])
  const alsNotiz = new Set((notizen ?? []).map((n) => n.id))
  const zuDenNotizen = (id?: string) => {
    closeHausDialog()
    openNotizen(id)
  }

  if (gebaeude.maengel.length === 0) {
    return (
      <section>
        <div className="leer-flaeche">
          <p className="leer">
            {t(
              'geb.defects.emptyNotes',
              'No defect came in with the building file. New defects are notes: with status, owner, photo and BCF exchange.',
            )}
          </p>
          <button type="button" className="knopf-primaer" onClick={() => zuDenNotizen()}>
            {t('geb.defects.openNotes', 'Open notes')}
          </button>
        </div>
      </section>
    )
  }

  return (
    <section>
      <div className="leiste">
        <button
          type="button"
          className="knopf-primaer"
          disabled={offen.length === 0}
          onClick={() => notizenUebernehmen(offen.map((m) => notizAusMangel(gebaeude, m)), [])}
        >
          {offen.length === 0
            ? t('geb.defects.allTaken', 'All taken over as notes')
            : format(t('geb.defects.takeOver', 'Take over {n} as notes'), { n: offen.length })}
        </button>
        <button type="button" onClick={() => zuDenNotizen()}>
          {t('geb.defects.openNotes', 'Open notes')}
        </button>
      </div>
      <TabelleRahmen>
        <table>
          <thead>
            <tr>
              <th>{t('geb.defects.col.object', 'Object')}</th>
              <th>{t('geb.defects.finding', 'Finding')}</th>
              <th>{t('geb.defects.col.reported', 'Reported')}</th>
              <th>{t('geb.defects.col.by', 'By')}</th>
              <th>{t('geb.defects.col.note', 'Note')}</th>
            </tr>
          </thead>
          <tbody>
            {gebaeude.maengel.map((m) => (
              <tr key={m.id}>
                <td>{mangelObjektName(gebaeude, m.hausObjektId)}</td>
                <td>{m.befund}</td>
                <td>{datum(m.gemeldetAm, locale(sprache))}</td>
                <td className="leise">{m.gemeldetVon ?? t('geb.common.notStated', 'not stated')}</td>
                <td>
                  {alsNotiz.has(m.id) ? (
                    <button type="button" className="still" onClick={() => zuDenNotizen(m.id)}>
                      {t('geb.defects.show', 'Show')}
                    </button>
                  ) : (
                    <span className="leise">{t('geb.defects.notYet', 'not yet')}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelleRahmen>
    </section>
  )
}
