// ───────────────────────────────────────────────────────────────────────────
// Zugangsdaten der uebrigen Mietsoftware.
//
// DIESELBE REGEL WIE NACH DER MELDUNG VOM 22.12.2026: ein Geheimnis
// verlaesst den Main-Prozess nur, wenn der Nutzer es woanders eintippen
// muss. Hier muss er das nie -- also gibt es hier kein `get` nach aussen.
// Der Renderer fragt `hat`, mehr nicht. `tests/zugangsdatenAusgaenge.test.ts`
// haelt das fuer jeden IPC-Kanal.
//
// WARUM JE FELD EIN EINTRAG und nicht ein JSON-Blob: HireHop hat ein Token,
// easyjob ein Passwort, Current RMS einen Schluessel. Ein Blob zwaenge jeden
// Anbieter in dieselbe Form und machte das Loeschen eines einzelnen Feldes
// zu einem Lese-Schreib-Vorgang auf einem Geheimnis -- also genau zu dem
// Rundweg, der bei Rentman die Luecke war.
//
// DAS ZIEL LIEGT DANEBEN. `ziel` ist kein Geheimnis, steht aber hier und
// nicht in den Einstellungen: es sagt, an welche Adresse das Geheimnis gehen
// darf, und die Einstellungen kann der Renderer aendern.
// ───────────────────────────────────────────────────────────────────────────
import keytar from 'keytar'

const SERVICE_NAME = 'cable-planner'

/** Tokens kommen aus Copy-Paste und schleppen BOM, NBSP und Zero-Width-Spaces
 *  mit. Ein mitkopiertes „Bearer " faellt nur weg, wenn dahinter ein Abstand
 *  steht: die Schluessel hier sind freie Zeichenfolgen, und einer darf mit
 *  „token" anfangen. */
const saeubern = (wert: string | null | undefined): string =>
  (wert ?? '').replace(/^[^!-~]*(?:Bearer|Token)[^!-~]+/i, '').replace(/[^!-~]/g, '')

const konto = (vendor: string, feld: string): string => `erp-${vendor}-${feld}`

export const erpCredentials = {
  async get(vendor: string, feld: string): Promise<string | null> {
    return keytar.getPassword(SERVICE_NAME, konto(vendor, feld))
  },

  async hat(vendor: string, feld: string): Promise<boolean> {
    return Boolean(await keytar.getPassword(SERVICE_NAME, konto(vendor, feld)))
  },

  async speichern(vendor: string, feld: string, wert: string): Promise<boolean> {
    // Ein Passwort ist KEIN Token: easyjob-Passwoerter duerfen Umlaute und
    // Leerzeichen enthalten, und die wegzusaeubern hiesse, eine Anmeldung
    // stillschweigend unmoeglich zu machen. Gesaeubert wird nur, was ein
    // Token ist.
    const rein = feld === 'password' ? wert : saeubern(wert)
    if (!rein) throw new Error('Leeres Geheimnis wird nicht gespeichert.')
    await keytar.setPassword(SERVICE_NAME, konto(vendor, feld), rein)
    return true
  },

  /** Die Adresse, fuer die das Geheimnis gespeichert wurde. */
  async ziel(vendor: string): Promise<string | null> {
    return keytar.getPassword(SERVICE_NAME, konto(vendor, 'ziel'))
  },

  async zielSetzen(vendor: string, ziel: string): Promise<void> {
    await keytar.setPassword(SERVICE_NAME, konto(vendor, 'ziel'), ziel)
  },

  async loeschen(vendor: string, feld: string): Promise<boolean> {
    return keytar.deletePassword(SERVICE_NAME, konto(vendor, feld))
  },
}
