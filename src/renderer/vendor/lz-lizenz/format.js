/** Lizenzformat lz-lizenz/1. Beschreibung: docs/lizenzformat.md */
export const FORMAT = 'lz-lizenz/1';
/** Signiert wird `PRAEFIX + daten` (UTF-8). Das Präfix trennt die Signatur von jedem anderen Gebrauch des Schlüssels. */
export const PRAEFIX = 'lz-lizenz/1.';
const DATUM = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export function istDatum(x) {
    return typeof x === 'string' && DATUM.test(x) && new Date(x).toISOString().slice(0, 10) === x;
}
/** Liest die Hülle; wirft nie, sondern liefert null bei allem, was nicht exakt passt. */
export function leseHuelle(text) {
    let roh;
    try {
        roh = JSON.parse(text.replace(/^﻿/, ''));
    }
    catch {
        return null;
    }
    if (!roh || typeof roh !== 'object' || Array.isArray(roh))
        return null;
    const h = roh;
    if (h.format !== FORMAT)
        return null;
    for (const k of ['schluessel', 'daten', 'signatur']) {
        if (typeof h[k] !== 'string' || h[k].length === 0)
            return null;
    }
    return { format: FORMAT, schluessel: h.schluessel, daten: h.daten, signatur: h.signatur };
}
/** Prüft den entschlüsselten Inhalt auf Pflichtfelder und Typen. */
export function leseInhalt(json) {
    let roh;
    try {
        roh = JSON.parse(json);
    }
    catch {
        return null;
    }
    if (!roh || typeof roh !== 'object' || Array.isArray(roh))
        return null;
    const i = roh;
    if (i.v !== 1 && i.v !== 2)
        return null;
    if (i.v === 1 && 'nutzungBis' in i)
        return null;
    if (i.v === 2 && (!istDatum(i.nutzungBis) || !istDatum(i.ausgestellt) || i.nutzungBis < i.ausgestellt))
        return null;
    if (typeof i.id !== 'string' || !/^L-[A-Z0-9]{4,32}$/.test(i.id))
        return null;
    if (typeof i.produkt !== 'string' || !/^[a-z0-9-]{2,64}$/.test(i.produkt))
        return null;
    if (i.edition !== 'pro')
        return null;
    if (typeof i.kaeufer !== 'string' || !/^k_[a-z0-9]{8,64}$/.test(i.kaeufer))
        return null;
    if (!istDatum(i.ausgestellt) || !istDatum(i.updatesBis))
        return null;
    if (i.updatesBis < i.ausgestellt)
        return null;
    return {
        v: i.v,
        ...(i.v === 2 ? { nutzungBis: i.nutzungBis } : {}),
        id: i.id,
        produkt: i.produkt,
        edition: 'pro',
        kaeufer: i.kaeufer,
        ausgestellt: i.ausgestellt,
        updatesBis: i.updatesBis,
    };
}
