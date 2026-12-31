// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
import type en from '../en/shcrew';
import type { Translation } from '../types';

export default {
  'shcrew.all': 'Alle Kameras',
  'shcrew.monitor': 'Diesen Kanal hören',
  'shcrew.talking': 'Du sendest an {target}',
  'shcrew.direct': 'Direktruf · {target}',
  'shcrew.group': 'Gruppenruf · Für eine Korrektur einzelne Kamera wählen.',
  'shcrew.silent': 'Empfang aus · Du kannst weiter Anweisungen senden.',
  'shcrew.missed': 'Ruf verpasst · {target}. Kanal hören und Status abfragen.',
  'shcrew.history': 'Letzte Funksprüche',
  'shcrew.me': 'Du',
  'shcrew.hold': 'Fahrt anhalten',
  'shcrew.resume': 'Fahrt freigeben',
  'shcrew.held': 'Fahrstopp · CAM {cams}',
  'shcrew.ask': 'Alle Kameras, gibt es Probleme?',
  'shcrew.ready': 'Alle Kameras bereit.',
  'shcrew.stopRequest': '{target}, Position halten.',
  'shcrew.goRequest': '{target}, Fahrt frei.',
  'shcrew.stopped': '{target} auf Position. Wir halten.',
  'shcrew.go': '{target}, Fahrt freigegeben.',
  'shcrew.holdCable': 'Hier Kamera {n}. Kabel frei, halte Position.',
  'shcrew.blocked': 'Bei Kamera {n} hängt das Kabel noch fest.',
} satisfies Translation<typeof en>;
