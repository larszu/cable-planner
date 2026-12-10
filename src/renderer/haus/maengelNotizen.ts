// ───────────────────────────────────────────────────────────────────────────
// Die Maengel des Gebaeudes als Notizen (#1374, auf #1356).
//
// Der lz-facility-planner fuehrte Maengel als eigene Liste am Gebaeude
// (`gebaeude.maengel`, der eine Rueckweg `mangelMelden`). Im cable-planner
// sind Maengel NOTIZEN (`project.notizen`, #1356): mit Status, Zustaendigkeit,
// Foto und BCF-Austausch. Eine zweite Maengel-Oberflaeche gibt es deshalb
// nicht — die eingelesenen Maengel werden gezeigt und lassen sich in Notizen
// uebernehmen.
//
// DIE ID BLEIBT. Notiz-Id = Mangel-Id: wer zweimal uebernimmt, bekommt keine
// zweite Notiz, und `gebaeude.maengel` bleibt unveraendert stehen, damit die
// `.avfacility`-Datei beim Zurueckschreiben nichts verliert.
// ───────────────────────────────────────────────────────────────────────────
import type { Notiz } from '../types/notiz'
import type { Gebaeude, Mangel } from './modell'

/** Der lesbare Name des Objekts, auf das ein Mangel zeigt — oder dessen Id. */
export const mangelObjektName = (gebaeude: Gebaeude, hausObjektId: string): string => {
  const g = gebaeude
  return (
    g.punkte.find((x) => x.id === hausObjektId)?.bezeichnung ??
    g.stromkreise.find((x) => x.id === hausObjektId)?.bezeichnung ??
    g.verteilungen.find((x) => x.id === hausObjektId)?.bezeichnung ??
    g.klinken.find((x) => x.id === hausObjektId)?.adresse ??
    g.strecken.find((x) => x.id === hausObjektId)?.bezeichnung ??
    g.raeume.find((x) => x.id === hausObjektId)?.name ??
    hausObjektId
  )
}

/** Ein Mangel als Notiz: Objekt im Titel, Befund im Text, Melder und Zeitpunkt wie gemeldet. */
export const notizAusMangel = (gebaeude: Gebaeude, mangel: Mangel): Notiz => ({
  id: mangel.id,
  titel: mangelObjektName(gebaeude, mangel.hausObjektId),
  text: mangel.befund,
  status: 'offen',
  angelegtAm: mangel.gemeldetAm,
  ...(mangel.gemeldetVon ? { von: mangel.gemeldetVon } : {}),
})

/** Die Maengel, zu denen es noch keine Notiz gibt. */
export const offeneUebernahmen = (gebaeude: Gebaeude, notizen: readonly Pick<Notiz, 'id'>[]): Mangel[] => {
  const da = new Set(notizen.map((n) => n.id))
  return gebaeude.maengel.filter((m) => !da.has(m.id))
}
