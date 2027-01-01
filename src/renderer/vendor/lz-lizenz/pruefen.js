/**
 * Offline-Prüfung einer Lizenzdatei mit WebCrypto (Ed25519). Läuft gleich in Node ≥ 22, Electron (Main und Renderer)
 * und aktuellen Browsern. Kein Netz, keine Hardwarebindung, kein Kopierschutz: wer die Datei hat, hat Pro.
 */
import { dekodiere } from "./base64url.js";
import { PRAEFIX, istDatum, leseHuelle, leseInhalt } from "./format.js";
const FREE = (grund) => ({ gueltig: false, grund, edition: 'free', verlaengerungFuerNeuere: false });
function heuteIso() {
    return new Date().toISOString().slice(0, 10);
}
async function ed25519Pruefen(oeffentlich, signatur, nachricht) {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle)
        throw new Error('WebCrypto fehlt (globalThis.crypto.subtle)');
    const key = await subtle.importKey('raw', oeffentlich, { name: 'Ed25519' }, false, ['verify']);
    return subtle.verify({ name: 'Ed25519' }, key, signatur, nachricht);
}
export async function pruefeLizenz(text, opt) {
    if (!istDatum(opt.releaseDatum))
        throw new Error('releaseDatum muss JJJJ-MM-TT sein');
    const huelle = leseHuelle(text);
    if (!huelle)
        return FREE('format');
    const schluesselText = Object.prototype.hasOwnProperty.call(opt.schluessel, huelle.schluessel)
        ? opt.schluessel[huelle.schluessel]
        : undefined;
    if (!schluesselText)
        return FREE('schluessel-unbekannt');
    let sig;
    let pub;
    try {
        sig = dekodiere(huelle.signatur);
        pub = dekodiere(schluesselText);
        dekodiere(huelle.daten);
    }
    catch {
        return FREE('format');
    }
    if (sig.length !== 64 || pub.length !== 32)
        return FREE('format');
    const nachricht = new TextEncoder().encode(PRAEFIX + huelle.daten);
    let echt = false;
    try {
        echt = await ed25519Pruefen(pub, sig, nachricht);
    }
    catch {
        echt = false;
    }
    if (!echt)
        return FREE('signatur');
    let json;
    try {
        json = new TextDecoder('utf-8', { fatal: true }).decode(dekodiere(huelle.daten));
    }
    catch {
        return FREE('daten');
    }
    const lizenz = leseInhalt(json);
    if (!lizenz)
        return FREE('daten');
    const heute = opt.heute ?? heuteIso();
    const verlaengerungFuerNeuere = heute > lizenz.updatesBis;
    if (lizenz.produkt !== opt.produkt)
        return { ...FREE('produkt'), lizenz };
    if (lizenz.nutzungBis) {
        if (!istDatum(heute) || heute < lizenz.ausgestellt || heute < opt.releaseDatum)
            return { ...FREE('uhrzeit'), lizenz };
        if (heute > lizenz.nutzungBis)
            return { ...FREE('nutzung-abgelaufen'), lizenz };
    }
    if (opt.releaseDatum > lizenz.updatesBis)
        return { ...FREE('updates-abgelaufen'), lizenz, verlaengerungFuerNeuere: true };
    return { gueltig: true, grund: 'ok', edition: 'pro', lizenz, verlaengerungFuerNeuere };
}
