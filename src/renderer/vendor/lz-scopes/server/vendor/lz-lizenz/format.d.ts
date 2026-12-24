// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
/** Lizenzformat lz-lizenz/1. Beschreibung: docs/lizenzformat.md */
export declare const FORMAT = "lz-lizenz/1";
/** Signiert wird `PRAEFIX + daten` (UTF-8). Das Präfix trennt die Signatur von jedem anderen Gebrauch des Schlüssels. */
export declare const PRAEFIX = "lz-lizenz/1.";
/** Die äußere Hülle, so wie sie in der .lzlizenz-Datei steht. */
export interface Lizenzdatei {
    format: typeof FORMAT;
    /** Kennung des Signaturschlüssels, z. B. "lz-2027-a". */
    schluessel: string;
    /** base64url des UTF-8-JSON von {@link Lizenzinhalt}. */
    daten: string;
    /** base64url der 64-Byte-Ed25519-Signatur. */
    signatur: string;
}
/** Der signierte Inhalt. Unbekannte Felder werden übergangen, damit spätere Fassungen alte Prüfer nicht brechen. */
export interface Lizenzinhalt {
    v: 1;
    /** Lizenznummer, z. B. "L-7K2M9QXA". */
    id: string;
    /** Produktkennung aus katalog/produkte.json. */
    produkt: string;
    edition: 'pro';
    /** Pseudonyme Käufer-ID (HMAC der E-Mail auf dem Ausstell-Server), keine Klardaten. */
    kaeufer: string;
    /** Ausstellungsdatum JJJJ-MM-TT. */
    ausgestellt: string;
    /** Letzter Tag, an dem erschienene Versionen mit dieser Lizenz Pro sind (JJJJ-MM-TT). */
    updatesBis: string;
}
export type Grund = 'ok' | 'format' | 'schluessel-unbekannt' | 'signatur' | 'daten' | 'produkt' | 'updates-abgelaufen';
export interface Pruefergebnis {
    /** true = diese Programmversion läuft als Pro. */
    gueltig: boolean;
    grund: Grund;
    edition: 'free' | 'pro';
    /** Der Inhalt, sobald die Signatur stimmt (auch bei 'produkt' und 'updates-abgelaufen', damit die Oberfläche erklären kann). */
    lizenz?: Lizenzinhalt;
    /** true, wenn der Update-Zeitraum heute vorbei ist; diese Version bleibt Pro, neuere brauchen eine Verlängerung. */
    verlaengerungFuerNeuere: boolean;
}
export declare function istDatum(x: unknown): x is string;
/** Liest die Hülle; wirft nie, sondern liefert null bei allem, was nicht exakt passt. */
export declare function leseHuelle(text: string): Lizenzdatei | null;
/** Prüft den entschlüsselten Inhalt auf Pflichtfelder und Typen. */
export declare function leseInhalt(json: string): Lizenzinhalt | null;
