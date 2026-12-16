import { macheUebersetzer, type Sprache } from '../renderer/lib/i18nLite'

// Quellsprache en steht im Aufruf; hier nur die deutschen Texte.
const de: Record<string, string> = {
  'strom.title': 'Läuft es an diesem Anschluss?',
  'strom.intro': 'Geräte eintragen, Anschluss wählen, Ampel lesen. Ohne Konto; der Link enthält deine Eingaben.',
  'strom.standard': 'Netz',
  'strom.supply': 'Anschluss',
  'strom.pf': 'Leistungsfaktor',
  'strom.devices': 'Geräte',
  'strom.name': 'Name',
  'strom.watts': 'Watt',
  'strom.count': 'Anzahl',
  'strom.add': 'Gerät hinzufügen',
  'strom.remove': 'Entfernen',
  'strom.total': 'Gesamt',
  'strom.phase': 'Phase',
  'strom.load': 'Auslastung',
  'strom.green': 'Passt: unter 80 % des Nennstroms.',
  'strom.yellow': 'Knapp: 80 bis 100 % des Nennstroms. Reserve einplanen.',
  'strom.red': 'Zu viel: über dem Nennstrom. Anderen Anschluss wählen oder Last aufteilen.',
  'strom.copy': 'Link kopieren',
  'strom.copied': 'Link kopiert',
  'strom.limits': 'Nicht berücksichtigt: Anlaufströme, Oberwellen, Kabellänge und Spannungsfall, vorgelagerte Absicherung. Das rechnet der Cable Planner im Projekt.',
  'strom.planner': 'Im Cable Planner weiterplanen',
}

const woerterbuecher: Partial<Record<Sprache, Record<string, string>>> = { de }

export const uebersetzer = macheUebersetzer(woerterbuecher)
export { format } from '../renderer/lib/i18nLite'
