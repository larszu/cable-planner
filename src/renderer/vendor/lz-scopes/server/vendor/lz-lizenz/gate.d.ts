// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
import type { Pruefergebnis } from './format.ts';
export declare function setzeLizenz(produktKennung: string, ergebnis: Pruefergebnis | undefined): void;
export declare function lizenzZustand(produktKennung: string): Pruefergebnis | undefined;
/** Rückruf bei jeder Änderung (z. B. um die Oberfläche neu zu zeichnen). Gibt eine Abmeldefunktion zurück. */
export declare function beobachteLizenz(f: (produkt: string, ergebnis: Pruefergebnis | undefined) => void): () => void;
/**
 * Ist die Lizenzpflicht für das Produkt aktiv? Steht im Katalog (`lizenzpflicht`, Standard aus bis zum Shop-Start).
 * Solange sie aus ist, liefert {@link darf} für jede Funktion true; Pro-Funktionen lassen sich mit
 * {@link istProFunktion} trotzdem als „Pro“ kennzeichnen.
 */
export declare function lizenzpflicht(produktKennung: string): boolean;
/**
 * Lizenzpflicht für dieses Programm abweichend vom Katalog setzen (Tests, Vorschau des späteren Verhaltens,
 * z. B. per Umgebungsvariable). `undefined` stellt den Katalogwert wieder her.
 */
export declare function setzeLizenzpflicht(produktKennung: string, an: boolean | undefined): void;
/** Gehört die Funktion zur Pro-Edition (unabhängig von Lizenz und Lizenzpflicht)? Für das Etikett „In Pro“. */
export declare function istProFunktion(produktKennung: string, funktion: string): boolean;
/**
 * Ohne `funktion`: läuft das Produkt gerade als Pro?
 * Mit `funktion`: ist es eine Pro-Funktion und ist sie freigeschaltet? (Free-Funktionen liefern false – dafür {@link darf}.)
 */
export declare function istPro(produktKennung: string, funktion?: string): boolean;
/**
 * Darf die Funktion jetzt benutzt werden? Free-Funktionen immer, Pro-Funktionen nur mit gültiger Lizenz –
 * solange die Lizenzpflicht aus ist (vor dem Shop-Start), auch ohne.
 */
export declare function darf(produktKennung: string, funktion: string): boolean;
/** Gesperrt = Pro-Funktion bei aktiver Lizenzpflicht ohne gültige Lizenz. Dann Schloss und Hinweis „In Pro“ zeigen. */
export declare function gesperrt(produktKennung: string, funktion: string): boolean;
/**
 * Für Produkte ohne Free-Version (`nurPro`): Muss die App den Lizenzhinweis statt der Bedienung zeigen?
 * Nur bei aktiver Lizenzpflicht und ohne gültige Lizenz.
 */
export declare function lizenzFehlt(produktKennung: string): boolean;
/** Nur für Tests. */
export declare function _zuruecksetzen(): void;
