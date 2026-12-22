/**
 * Der Text eines Fehlers, der ueber IPC kam.
 *
 * Electron stellt „Error invoking remote method 'erp:test': Error: " davor.
 * Den Satz dahinter hat main fuer den Nutzer geschrieben, den davor nicht.
 */
export const ipcFehlerText = (fehler: unknown): string =>
  (fehler instanceof Error ? fehler.message : String(fehler)).replace(
    /^Error invoking remote method '[^']*': (?:\w*Error: )?/,
    '',
  )
