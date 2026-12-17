import { macheUebersetzer, type Sprache } from '../renderer/lib/i18nLite'

// Quellsprache en steht im Aufruf; hier nur die deutschen Texte.
const de: Record<string, string> = {
  'ar.title': 'Raum auf dem Tablet ansehen',
  'ar.intro': 'Im Cable Planner unter Raumansicht „AR-Modell (GLB)“ speichern, hier öffnen, dann auf „In AR ansehen“ tippen. Das Modell steht im Raum, so wie du es geplant hast.',
  'ar.pick': 'GLB-Datei wählen',
  'ar.loaded': 'Geladen: {name}',
  'ar.viewAr': 'In AR ansehen',
  'ar.noModel': 'Noch kein Modell. Wähle eine GLB-Datei.',
  'ar.status.checking': 'Prüfe, ob dieses Gerät AR kann …',
  'ar.status.ready': 'Dieses Gerät kann AR im Browser.',
  'ar.status.noXr': 'Dieser Browser hat kein WebXR. Auf Android hilft Chrome; das Modell lässt sich trotzdem drehen und ansehen.',
  'ar.status.noAr': 'Dieses Gerät kann hier kein AR. Das Modell lässt sich trotzdem drehen und ansehen.',
  'ar.hint': 'Nur eine Ansicht zum Mitnehmen, keine Messung. Die Genauigkeit hängt vom Gerät ab und ist nicht geprüft.',
  'ar.error': 'Die Ansicht konnte nicht geladen werden.',
}

const woerterbuecher: Partial<Record<Sprache, Record<string, string>>> = { de }

export const uebersetzer = macheUebersetzer(woerterbuecher)
export { format } from '../renderer/lib/i18nLite'
