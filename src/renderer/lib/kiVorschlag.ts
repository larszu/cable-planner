// #1384 — der Weg vom Modell zum bestaetigten Plan, an EINER Stelle.
//
// MCP (`get_selection`, `edit_plan`) und der KI-Modus der App landen beide
// hier: der Vorschlag geht in `uiStore.kiVorschlag`, der Dialog
// `KiVorschlagDialog` zeigt ihn, und erst „Übernehmen" schreibt — als ein
// Undo-Schritt. MCP bekommt sofort die Vorschau zurueck und die klare
// Auskunft, dass noch nichts geaendert ist; auf die Entscheidung zu warten
// hiesse, den Aufruf minutenlang offen zu halten (die IPC-Frist ist 5 s).
import { useProjectStore } from '../store/projectStore'
import { useUiStore } from '../store/uiStore'
import { projectHistory } from '../store/projectHistory'
import { aktuellesRaster } from './aktuellesRaster'
import { auswahlAus, beschreibeAuswahl, planeBearbeitung, type Vorschlag } from './planBearbeitung'

export const KI_BEARBEITUNGS_WERKZEUGE = ['get_selection', 'edit_plan'] as const

export const aktuelleAuswahl = () => auswahlAus(useProjectStore.getState())

/** Den Vorschlag rechnen und zur Bestaetigung zeigen. Aendert nichts am Plan. */
export const schlageVor = (bearbeitungen: unknown[]): Vorschlag => {
  const auswahl = aktuelleAuswahl()
  const v = planeBearbeitung(useProjectStore.getState().project, bearbeitungen, aktuellesRaster(), auswahl)
  if (v.aenderungen.length > 0) useUiStore.getState().setKiVorschlag({ bearbeitungen, auswahl })
  return v
}

/** Zustimmung: anwenden, ein Undo-Schritt. */
export const uebernehmeKiVorschlag = (): Vorschlag | null => {
  const v = useUiStore.getState().kiVorschlag
  if (!v) return null
  const r = projectHistory.transact(() =>
    useProjectStore.getState().kiBearbeitungAnwenden(v.bearbeitungen, aktuellesRaster(), v.auswahl),
  )
  useUiStore.getState().setKiVorschlag(null)
  return r
}

export const verwerfeKiVorschlag = () => useUiStore.getState().setKiVorschlag(null)

export const beantworteKiBearbeitung = (
  werkzeug: string,
  args: Record<string, unknown>,
): { daten: Record<string, unknown>; text: string } => {
  const project = useProjectStore.getState().project
  if (werkzeug === 'get_selection') {
    const a = beschreibeAuswahl(project, aktuelleAuswahl())
    const leer = !a.device && a.cables.length === 0
    const teile = [a.device ? `device "${a.device.name}"` : '', ...a.cables.map((c) => `cable ${c.label} (${c.from} -> ${c.to})`)]
    // An das Modell, nicht an den Menschen: bleibt englisch wie alle MCP-Antworten.
    const satz = leer ? 'Nothing is selected on the canvas.' : `Selected: ${teile.filter(Boolean).join('; ')}. Refer to them as "selected".`
    return { daten: a, text: satz }
  }
  const liste = Array.isArray(args.edits) ? (args.edits as unknown[]) : []
  const ohneListe = 'Pass edits: a list of {op, ...}.'
  if (liste.length === 0) return { daten: { ok: false }, text: ohneListe }
  const v = schlageVor(liste)
  const zeilen = v.aenderungen.map((a) => `- ${a.text}`)
  return {
    daten: {
      ok: v.aenderungen.length > 0,
      pendingConfirmation: v.aenderungen.length > 0,
      changes: v.aenderungen.map((a) => a.text),
      refused: v.abgelehnt,
      notes: v.hinweise,
    },
    text: [
      v.aenderungen.length > 0
        ? `Proposed ${v.aenderungen.length} change(s). NOTHING IS CHANGED YET - the planner shows them to the user, who applies or discards them.`
        : 'No change could be proposed.',
      ...zeilen,
      ...v.hinweise.map((h) => `Note: ${h}`),
      ...v.abgelehnt.map((r) => `Refused ${r}`),
    ].join('\n'),
  }
}
