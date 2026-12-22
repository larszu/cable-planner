import axios from 'axios'
import { ipcMain } from 'electron'
import { credentialsService, streamCredentialService, streamKeyService } from '../services/credentialsService.js'
import { createRentmanApiClient, RENTMAN_API_VERSION } from '../services/rentmanApiClient.js'

export const registerCredentialsIpc = () => {
  // ─── `credentials:get-token` IST WEG (Sicherheitsmeldung, 2026-12-22) ────
  //
  // Der Kanal gab das Rentman-Token im KLARTEXT an den Renderer. Der
  // Einstellungs-Dialog holte es bei jedem Oeffnen und legte es in den
  // React-State -- ein Geheimnis mit Schreibrechten auf das Rentman-Konto
  // der Firma lag damit in einem Prozess, der Projektdateien, Geraete-
  // Antworten, Datenblatt-Texte und KI-Ausgaben verarbeitet.
  //
  // Der Dialog BRAUCHTE es nie: das Feld ist `type="password"`, es zeigt den
  // Wert niemandem. Es wurde geholt, in ein Eingabefeld gelegt und beim
  // Speichern unveraendert zurueckgeschickt -- ein Rundweg ohne Zweck.
  //
  // Die Regel, die daraus folgt und die `tests/zugangsdatenAusgaenge.test.ts`
  // jetzt haelt: EIN GEHEIMNIS VERLAESST DEN MAIN-PROZESS NUR, WENN DER
  // NUTZER ES WOANDERS EINTIPPEN MUSS. Das gilt fuer die Stream-Keys
  // (gehen nach OBS/vMix, dort begruendet) und fuer nichts sonst. Rentman,
  // NetBox, die Geraetebibliothek und die Geraete-Zugangsdaten werden
  // ausschliesslich hier im Main-Prozess benutzt.
  //
  // Wer wissen will, ob ein Token hinterlegt ist, fragt `has-token`.
  ipcMain.handle('credentials:has-token', async () => Boolean(await credentialsService.getToken()))

  ipcMain.handle('credentials:save-token', async (_event, token: string) => {
    if (!token?.trim()) {
      throw new Error('Token is required.')
    }

    return credentialsService.saveToken(token)
  })

  ipcMain.handle('credentials:delete-token', () => credentialsService.deleteToken())

  // Initiative 9 — Stream-Keys der Ausspielziele. Eigene Kanaele auf derselben
  // Domaene: es ist dieselbe Sache (ein Geheimnis im OS-Schluesselbund), nur
  // je Ziel statt je Integration.
  //
  // `has` steht neben `get`, weil die Liste nur wissen muss, OB ein Key da
  // ist. Ohne diesen Weg holte sie fuer eine Haekchen-Spalte alle Keys im
  // Klartext in den Renderer -- genau der Fehler, den `credentials:has-token`
  // an anderer Stelle schon einmal behoben hat.
  ipcMain.handle('streamKey:get', (_event, id: string) => streamKeyService.get(id))
  ipcMain.handle('streamKey:has', (_event, id: string) => streamKeyService.has(id))
  ipcMain.handle('streamKey:save', (_event, id: string, key: string) => streamKeyService.save(id, key))
  ipcMain.handle('streamKey:delete', (_event, id: string) => streamKeyService.delete(id))

  // Nachtrag #946 — Zugangsdaten der Geraete-Streams. Bewusst OHNE `get`:
  // der Klartext wird nur im Main-Prozess gebraucht (Standbild-Abruf).
  ipcMain.handle('streamCredential:has', (_event, id: string) => streamCredentialService.has(id))
  ipcMain.handle('streamCredential:save', (_event, id: string, secrets: string) =>
    streamCredentialService.save(id, secrets),
  )
  ipcMain.handle('streamCredential:delete', (_event, id: string) => streamCredentialService.delete(id))

  /**
   * Verbindungstest.
   *
   * Zwei Proben: Lesen und Schreiben. Die Schreib-Probe der Vorgaengerfassung
   * schickte `POST /projectequipment` mit `project: -1` -- einen Endpunkt, den
   * die Rentman-API nur lesend kennt. Sie meldete deshalb bei JEDEM Konto
   * „Schreibrechte fehlen" und schickte den Nutzer zu seinem Rentman-Admin,
   * um ein Recht zu erbitten, das es nicht gibt.
   *
   * Jetzt wird der Endpunkt geprobt, den der Export wirklich benutzt:
   * `POST /projectequipmentgroup/0/:addEquipment`. Die Gruppe 0 gibt es nicht,
   * die Probe aendert also nichts.
   *
   *   403 -> dem Token fehlen die Schreibrechte.
   *   404 / 422 -> schreiben erlaubt, nur die Gruppe gibt es nicht (erwartet).
   */
  ipcMain.handle('credentials:test-token', async () => {
    const token = await credentialsService.getToken()
    if (!token) {
      return { ok: false, message: 'Kein Token hinterlegt.' }
    }

    try {
      const client = createRentmanApiClient(token)
      // 1. Lese-Probe.
      await client.getProjects()

      // 2. Schreib-Probe gegen eine Gruppe, die es nicht gibt.
      const probe = await axios.post(
        'https://api.rentman.net/projectequipmentgroup/0/:addEquipment',
        { equipment: 0, quantity: 1 },
        {
          headers: {
            Authorization: `Bearer ${token.replace(/[^!-~]/g, '')}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          timeout: 10000,
          validateStatus: () => true,
        },
      )
      if (probe.status === 401 || probe.status === 403) {
        return {
          ok: false,
          message:
            `Token liest erfolgreich, darf aber nicht schreiben (HTTP ${probe.status}). ` +
            'In Rentman unter Konfiguration → API-Tokens dem Token Schreibrechte auf ' +
            'Projekte und Material geben — der Export legt dort eine Materialgruppe an.',
        }
      }
      return {
        ok: true,
        message: `Rentman-Token ist gültig für Lesen und Schreiben (Open API ${RENTMAN_API_VERSION}).`,
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Token-Test fehlgeschlagen.'
      return { ok: false, message }
    }
  })
}
