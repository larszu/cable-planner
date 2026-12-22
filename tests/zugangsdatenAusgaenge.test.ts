import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { stripComments } from './support/stripComments'

// ───────────────────────────────────────────────────────────────────────────
// WELCHER IPC-KANAL GIBT EIN GEHEIMNIS IM KLARTEXT AN DEN RENDERER?
//
// Anlass ist eine Sicherheitsmeldung vom 2026-12-22: `credentials:get-token`
// reichte das Rentman-Token im Klartext an den Renderer. Der Einstellungs-
// Dialog holte es bei jedem Oeffnen in den React-State -- und brauchte es
// nicht: das Feld ist `type="password"`, der Wert wurde geholt, abgelegt und
// beim Speichern unveraendert zurueckgeschickt.
//
// WARUM DAS MEHR IST ALS EINE SCHOENHEITSFRAGE: der Renderer verarbeitet
// Projektdateien aus fremder Hand, Antworten von Geraeten im Hallennetz,
// Datenblatt-Texte und KI-Ausgaben. Der Main-Prozess tut das nicht. Ein
// Rentman-Token hat Schreibrechte auf das Firmenkonto -- Projekte, Material,
// Reservierungen. Es gehoert in den Prozess mit der kleineren Angriffsflaeche,
// und zwar auch dann, wenn heute niemand weiss, wie man an den anderen kommt.
//
// DIE REGEL, DIE DIESER TEST HAELT: ein Geheimnis verlaesst den Main-Prozess
// nur, wenn der Nutzer es woanders eintippen muss.
//
// Erlaubt ist genau eine Ausnahme, und sie ist in `credentialsService.ts`
// begruendet: die Stream-Keys der Ausspielziele. Der Techniker muss den Key in
// OBS oder vMix einfuegen koennen; ein Geheimnis, das man nicht mehr
// herausbekommt, wird daneben in eine Textdatei geschrieben, und die wandert
// mit dem Projekt. Jedes andere Geheimnis -- Rentman, NetBox, Geraete-
// bibliothek, Geraete-Streams, MCP-Paarung -- wird ausschliesslich im
// Main-Prozess benutzt.
//
// WARUM DIE PRUEFUNG DIE DATEIEN LIEST UND NICHT DIE KANAELE AUFRUFT: ein
// Test, der die vorhandenen Kanaele durchgeht, kennt nur die, die sein Autor
// kannte. Hier faellt der naechste neue Kanal durch, ohne dass jemand an
// diesen Test denkt -- und genau das war der Fehler, der die Meldung
// ausgeloest hat.
// ───────────────────────────────────────────────────────────────────────────

const IPC_DIR = join(__dirname, '..', 'src', 'main', 'ipc')

/**
 * Kanaele, die ein Geheimnis im Klartext herausgeben DUERFEN, mit Grund.
 *
 * Kurz zu halten ist der Zweck der Liste. Wer hier etwas eintraegt, schreibt
 * den Grund dazu -- und wenn der Grund nicht „der Nutzer muss es woanders
 * eintippen" lautet, gehoert der Kanal nicht in die Liste, sondern
 * umgeschrieben.
 */
const ERLAUBT: Record<string, string> = {
  'streamKey:get':
    'Stream-Key geht nach OBS/vMix — der Techniker muss ihn dort einfügen. Begründet in credentialsService.ts.',
  'mcp:token':
    'Paarungs-Token des lokalen MCP-Servers — der Nutzer trägt es in seine Claude-Konfiguration ein.',
  'mcp:resetToken': 'Erzeugt ein neues Paarungs-Token und muss es deshalb zeigen (siehe mcp:token).',
}

/**
 * Ein Handler, der ein Geheimnis HERAUSGIBT, hat eine sehr enge Form: der
 * Rumpf ist der Getter, nichts weiter.
 *
 *   ipcMain.handle('credentials:get-token', () => credentialsService.getToken())
 *   ipcMain.handle('streamKey:get', (_event, id) => streamKeyService.get(id))
 *
 * Genau danach wird gesucht -- und nicht nach „irgendwo in den naechsten 400
 * Zeichen steht getToken". Der Unterschied ist der zwischen HERAUSGEBEN und
 * BENUTZEN: `credentials:test-token` holt das Token auch, baut damit aber
 * einen API-Client und gibt ein Ergebnis-Objekt zurueck. Eine
 * Umkreis-Suche kann beides nicht unterscheiden und braucht dann eine
 * Ausnahmeliste -- also wieder den Kenntnisstand ihres Autors.
 */
const HERAUSGABE =
  /ipcMain\.handle\(\s*'([^']+)'\s*,\s*(?:async\s*)?\([^)]*\)\s*=>\s*(?:\{\s*return\s+)?([^\n]*)/g

/** Rumpfe, die ein Geheimnis zurueckgeben. */
const GEHEIMNIS_GETTER =
  /\.(getToken|getTokenFuer|getFuer|getPassword)\(|\b(streamKeyService|mcpTokenService|streamCredentialService|credentialsService|netboxCredentialsService|erpCredentials)\.(get|alle)\(/

const ipcDateien = readdirSync(IPC_DIR).filter((f) => f.endsWith('.ts'))

describe('Zugangsdaten verlassen den Main-Prozess nicht', () => {
  it('kennt überhaupt IPC-Dateien (sonst prüft der Test nichts)', () => {
    expect(ipcDateien.length).toBeGreaterThan(10)
  })

  it('die Prüfung greift überhaupt (Probe mit einem erfundenen Leck)', () => {
    // Ohne diese Probe könnte die Regex ins Leere laufen und der Test wäre
    // grün, weil er nichts findet — der häufigste Weg, auf dem ein Guard
    // still aufhört zu prüfen.
    const leck = "ipcMain.handle('erfunden:get-token', () => credentialsService.getToken())"
    const treffer = [...leck.matchAll(HERAUSGABE)]
    expect(treffer).toHaveLength(1)
    expect(GEHEIMNIS_GETTER.test(treffer[0][2])).toBe(true)

    // Dasselbe Leck mit geschweiften Klammern.
    const imBlock = "ipcMain.handle('erfunden:get', async (_e, v) => {\n  return await erpCredentials.get(v, 'token')\n})"
    const zweiter = [...imBlock.matchAll(HERAUSGABE)]
    expect(zweiter).toHaveLength(1)
    expect(GEHEIMNIS_GETTER.test(zweiter[0][2])).toBe(true)
  })

  it('kein IPC-Kanal gibt ein Token im Klartext zurück, außer den begründeten', () => {
    const befunde: string[] = []

    for (const datei of ipcDateien) {
      const text = stripComments(readFileSync(join(IPC_DIR, datei), 'utf8'))
      for (const treffer of text.matchAll(HERAUSGABE)) {
        const kanal = treffer[1]
        const rumpf = treffer[2]
        if (!GEHEIMNIS_GETTER.test(rumpf)) continue
        // `Boolean(...)` gibt die Tatsache zurück, nicht das Geheimnis.
        if (/Boolean\(/.test(rumpf)) continue
        if (kanal in ERLAUBT) continue
        befunde.push(`${datei}: ${kanal}`)
      }
    }

    expect(
      befunde,
      'Diese Kanäle reichen ein Geheimnis an den Renderer. Entweder den Kanal auf ' +
        'eine `has…`-Auskunft umbauen (Vorbild: `credentials:has-token`, `netbox:has-token`), ' +
        'oder — wenn der Nutzer das Geheimnis wirklich woanders eintippen muss — in ' +
        '`ERLAUBT` eintragen, MIT Grund.',
    ).toEqual([])
  })

  it('`credentials:get-token` ist und bleibt weg', () => {
    // Der Kanal aus der Meldung, namentlich. Die Regel darüber faengt ihn
    // ohnehin -- aber wer ihn „nur kurz zum Debuggen" wieder einbaut, soll
    // einen Test sehen, der ihn beim Namen nennt.
    const alleIpc = ipcDateien
      .map((f) => readFileSync(join(IPC_DIR, f), 'utf8'))
      .join('\n')
    expect(alleIpc).not.toMatch(/ipcMain\.handle\(\s*'credentials:get-token'/)

    const preload = readFileSync(join(__dirname, '..', 'src', 'main', 'preload.cts'), 'utf8')
    expect(preload).not.toMatch(/credentials:get-token/)

    const bridge = readFileSync(
      join(__dirname, '..', 'src', 'renderer', 'lib', 'bridge.ts'),
      'utf8',
    )
    // In der Bridge darf `getToken` nicht mehr Teil der oeffentlichen Flaeche
    // sein. Der modul-interne `getWebToken` der Web-Fassung bleibt erlaubt --
    // er geht nur an api.rentman.net.
    expect(bridge).not.toMatch(/^\s+getToken: \(\) => Promise<string \| null>$/m)
  })

  it('der Einstellungs-Dialog holt das Rentman-Token nicht mehr', () => {
    const tab = readFileSync(
      join(__dirname, '..', 'src', 'renderer', 'components', 'Settings', 'tabs', 'IntegrationsTab.tsx'),
      'utf8',
    )
    expect(tab).not.toMatch(/credentials\.getToken\(\)/)
    // Und er fragt die Tatsache ab, statt gar nichts zu tun.
    expect(tab).toMatch(/credentials\.hasToken\(\)/)
  })
})
