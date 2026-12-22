// ───────────────────────────────────────────────────────────────────────────
// IPC fuer die uebrige Mietsoftware (easyjob, HireHop, OnRent Events, Flex).
//
// WAS HIER NICHT DURCHGEHT: ein Geheimnis. Der Renderer schickt die offenen
// Felder (Adresse, Subdomain, Benutzer) mit und erfaehrt nur, OB ein
// Geheimnis hinterlegt ist. Zusammengesetzt wird beides hier.
//
// UND WOHIN ES GEHT, ENTSCHEIDET NICHT DER RENDERER. Beim Speichern haelt main
// die Adresse fest, fuer die das Geheimnis gilt. Schickt der Renderer spaeter
// eine andere, wird abgebrochen, bevor etwas gesendet ist. Sonst genuegte ein
// einziger Aufruf `erp:test` mit fremder Adresse, um ein easyjob-Passwort
// abzuholen -- ohne dass je ein Kanal es „herausgibt".
// ───────────────────────────────────────────────────────────────────────────
import { ipcMain } from 'electron'
import { ERP_ADAPTER, erpAdapter } from '../services/erp/index.js'
import { erpCredentials } from '../services/erp/erpCredentials.js'
import { easyjobSitzungVergessen } from '../services/erp/easyjobApiClient.js'
import type { ErpConfig } from '../services/erp/erpAdapter.js'

/** Nur Zeichenketten, und nur die Felder, die der Adapter kennt. Alles
 *  andere aus dem Renderer wird fallengelassen statt weitergereicht. */
const offeneFelder = (vendor: string, roh: unknown): Record<string, string> => {
  const adapter = erpAdapter(vendor)
  const erlaubt = new Set(adapter.felder.filter((f) => !f.geheim).map((f) => f.key))
  const aus: Record<string, string> = {}
  if (roh && typeof roh === 'object') {
    for (const [k, v] of Object.entries(roh as Record<string, unknown>)) {
      if (erlaubt.has(k) && typeof v === 'string') aus[k] = v
    }
  }
  return aus
}

/** Offene Felder plus Geheimnisse aus dem Schluesselbund. Verlaesst main nie. */
const konfiguration = async (vendor: string, roh: unknown): Promise<ErpConfig> => {
  const adapter = erpAdapter(vendor)
  const cfg: Record<string, string> = offeneFelder(vendor, roh)
  const geheim: Record<string, string> = {}
  for (const feld of adapter.felder) {
    const wert = feld.geheim ? await erpCredentials.get(vendor, feld.key) : null
    if (wert) geheim[feld.key] = wert
  }
  // Auch ein Geheimnis OHNE vermerkte Adresse geht nirgendwohin.
  if (Object.keys(geheim).length > 0 && (await erpCredentials.ziel(vendor)) !== adapter.ziel(cfg)) {
    throw new Error(
      `Die Adresse von ${adapter.name} hat sich geändert. Die Zugangsdaten gelten nur für die alte — bitte unter Einstellungen → Integrationen neu eintragen.`,
    )
  }
  return { ...cfg, ...geheim }
}

export function registerErpIpc(): void {
  /** Was die Oberflaeche braucht, um die Felder zu zeichnen. Keine Werte. */
  ipcMain.handle('erp:vendors', () =>
    Object.values(ERP_ADAPTER).map((a) => ({
      vendor: a.vendor,
      name: a.name,
      sucheNoetig: a.sucheNoetig,
      felder: a.felder.map((f) => ({ ...f })),
    })),
  )

  ipcMain.handle('erp:has-secrets', async (_event, vendor: string) => {
    const adapter = erpAdapter(vendor)
    const aus: Record<string, boolean> = {}
    for (const feld of adapter.felder) {
      if (feld.geheim) aus[feld.key] = await erpCredentials.hat(vendor, feld.key)
    }
    return aus
  })

  ipcMain.handle('erp:save-secret', async (_event, vendor: string, feld: string, wert: string, felder: unknown) => {
    const adapter = erpAdapter(vendor)
    const def = adapter.felder.find((f) => f.key === feld)
    if (!def?.geheim) throw new Error(`"${feld}" ist bei ${adapter.name} kein Geheimnis.`)
    if (typeof wert !== 'string') throw new Error('Das Geheimnis muss Text sein.')
    // Erst die Adresse: ist sie unzulaessig, wird auch nichts gespeichert.
    const ziel = adapter.ziel(offeneFelder(vendor, felder))
    // Bricht es dazwischen ab, passt das alte Geheimnis nicht zur neuen
    // Adresse und wird nicht verschickt -- umgekehrt waere es umgekehrt.
    await erpCredentials.zielSetzen(vendor, ziel)
    await erpCredentials.speichern(vendor, feld, wert)
    // Ein getauschtes Passwort macht ein gehaltenes Bearer-Token wertlos.
    if (vendor === 'easyjob') easyjobSitzungVergessen()
    return true
  })

  ipcMain.handle('erp:delete-secrets', async (_event, vendor: string) => {
    const adapter = erpAdapter(vendor)
    for (const feld of adapter.felder) {
      if (feld.geheim) await erpCredentials.loeschen(vendor, feld.key)
    }
    await erpCredentials.loeschen(vendor, 'ziel')
    if (vendor === 'easyjob') easyjobSitzungVergessen()
    return true
  })

  ipcMain.handle('erp:test', async (_event, vendor: string, felder: unknown) => {
    const adapter = erpAdapter(vendor)
    try {
      return await adapter.test(await konfiguration(vendor, felder))
    } catch (fehler) {
      return { ok: false, meldung: fehler instanceof Error ? fehler.message : String(fehler) }
    }
  })

  ipcMain.handle('erp:projects', async (_event, vendor: string, felder: unknown, suche?: string) =>
    erpAdapter(vendor).projekte(await konfiguration(vendor, felder), typeof suche === 'string' ? suche : ''),
  )

  ipcMain.handle('erp:lines', async (_event, vendor: string, felder: unknown, projektId: string) =>
    erpAdapter(vendor).zeilen(await konfiguration(vendor, felder), String(projektId ?? '')),
  )
}
