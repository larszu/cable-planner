// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Deutsche Übersetzung zu en/tablet.ts.
import type en from '../en/tablet';
import type { Translation } from '../types';

export default {
  'tablet.menu': 'Auf iPad teilen …',
  'tablet.title': 'Auf iPad teilen',
  'tablet.lead': 'Das iPad wird zweiter Bildschirm, Bildmonitor mit den Overlays oder Bedienfeld. Es braucht nichts außer demselben WLAN.',
  'tablet.start': 'Teilen',
  'tablet.stop': 'Teilen beenden',
  'tablet.starting': 'startet …',
  'tablet.stopping': 'beendet …',
  'tablet.on': 'Geteilt',
  'tablet.off': 'Nicht geteilt',
  'tablet.scan': 'Mit der iPad-Kamera scannen',
  'tablet.typed': 'Oder am iPad in Safari eintippen:',
  'tablet.code': 'Kopplungscode',
  'tablet.iface': 'Netzwerk',
  'tablet.devices': 'Gerade verbunden',
  'tablet.noDevices': 'Noch hat sich kein iPad gemeldet.',
  'tablet.trouble': 'Die Seite geht nicht auf? iPad und Rechner müssen im selben Netz sein (kein Gast-WLAN), und die Firewall dieses Rechners muss LZ Scopes eingehende Verbindungen erlauben.',
  'tablet.mode.screen': 'Zweiter Bildschirm',
  'tablet.mode.overlay': 'Bild mit Overlays',
  'tablet.mode.rcp': 'Fernbedienung',
  'tablet.modes': 'Am iPad wird gewählt: {screen} (die Scopes mit eigenem Layout), {overlay} (was dieser Rechner ausgibt: das Bild mit Overlays oder seine Scopes) oder {rcp} (Quellen, Kameras, Layouts, Einfrieren, Aufnahme).',
  'tablet.auto': 'Beim Start von LZ Scopes wieder teilen – gekoppelte iPads kommen ohne neuen Code zurück',
  'tablet.noNet': 'Dieser Rechner hat außer sich selbst kein Netzwerk – ins WLAN bringen, in dem auch das iPad ist.',
  'tablet.remote': 'Das Teilen gehört dem Rechner, auf dem die Bridge läuft. Dort LZ Scopes öffnen.',
  'tablet.failed': 'Das Teilen ließ sich nicht starten: {error}',
  'tablet.stopFailed': 'Das Teilen ließ sich nicht beenden: {error}',
  'tablet.noBridge': 'Die Bridge von LZ Scopes antwortet nicht, und das Teilen läuft über sie. In der Desktop-App startet sie von selbst, in der Browser-Fassung mit „npm start“.',
  'tablet.codeBurnt': 'Der Kopplungscode wurde zu oft falsch eingetippt und ist gesperrt. Der QR-Code geht weiter; für einen neuen Code das Teilen beenden und neu teilen.',
  'tablet.warn': 'Wer den QR-Code oder den Kopplungscode hat, sieht die Bilder dieses Rechners und kann LZ Scopes bedienen. Mit dem Ende des Teilens werden beide ungültig.',
  'tablet.tookOver': 'Anordnung und Quellen vom Rechner übernommen',
  'tablet.tookOverPart': 'Anordnung übernommen. Quellen, die nur am Rechner laufen, fehlen hier – „{overlay}“ zeigt sie',
} satisfies Translation<typeof en>;
