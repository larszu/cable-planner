/**
 * Feature-Gate: eine App meldet einmal ihr Prüfergebnis an, danach fragt jede Stelle nur noch
 * `istPro('lz-loops', 'export-prores')` bzw. `darf(...)`. Tippfehler in Funktionsnamen werfen,
 * damit eine Pro-Funktion nicht still frei oder gesperrt bleibt.
 */
import { produkt } from "./katalog.js";
const zustand = new Map();
const pflichtUeberschrieben = new Map();
const beobachter = new Set();
export function setzeLizenz(produktKennung, ergebnis) {
    produkt(produktKennung);
    if (ergebnis)
        zustand.set(produktKennung, ergebnis);
    else
        zustand.delete(produktKennung);
    for (const f of beobachter)
        f(produktKennung, ergebnis);
}
export function lizenzZustand(produktKennung) {
    return zustand.get(produktKennung);
}
/** Rückruf bei jeder Änderung (z. B. um die Oberfläche neu zu zeichnen). Gibt eine Abmeldefunktion zurück. */
export function beobachteLizenz(f) {
    beobachter.add(f);
    return () => beobachter.delete(f);
}
function pruefeFunktion(produktKennung, funktion) {
    const p = produkt(produktKennung);
    if (p.art === 'freeware')
        return 'free';
    if (p.pro?.includes(funktion))
        return 'pro';
    if (p.free?.includes(funktion))
        return 'free';
    throw new Error(`Unbekannte Funktion „${funktion}“ für ${produktKennung} (katalog/produkte.json)`);
}
/**
 * Ist die Lizenzpflicht für das Produkt aktiv? Steht im Katalog (`lizenzpflicht`, Standard aus bis zum Shop-Start).
 * Solange sie aus ist, liefert {@link darf} für jede Funktion true; Pro-Funktionen lassen sich mit
 * {@link istProFunktion} trotzdem als „Pro“ kennzeichnen.
 */
export function lizenzpflicht(produktKennung) {
    const p = produkt(produktKennung);
    if (p.art !== 'verkauf')
        return false;
    return pflichtUeberschrieben.get(produktKennung) ?? p.lizenzpflicht === true;
}
/**
 * Lizenzpflicht für dieses Programm abweichend vom Katalog setzen (Tests, Vorschau des späteren Verhaltens,
 * z. B. per Umgebungsvariable). `undefined` stellt den Katalogwert wieder her.
 */
export function setzeLizenzpflicht(produktKennung, an) {
    produkt(produktKennung);
    if (an === undefined)
        pflichtUeberschrieben.delete(produktKennung);
    else
        pflichtUeberschrieben.set(produktKennung, an);
    for (const f of beobachter)
        f(produktKennung, zustand.get(produktKennung));
}
/** Gehört die Funktion zur Pro-Edition (unabhängig von Lizenz und Lizenzpflicht)? Für das Etikett „In Pro“. */
export function istProFunktion(produktKennung, funktion) {
    return pruefeFunktion(produktKennung, funktion) === 'pro';
}
/**
 * Ohne `funktion`: läuft das Produkt gerade als Pro?
 * Mit `funktion`: ist es eine Pro-Funktion und ist sie freigeschaltet? (Free-Funktionen liefern false – dafür {@link darf}.)
 */
export function istPro(produktKennung, funktion) {
    const p = produkt(produktKennung);
    const aktiv = p.art === 'verkauf' && zustand.get(produktKennung)?.gueltig === true;
    if (funktion === undefined)
        return aktiv;
    return pruefeFunktion(produktKennung, funktion) === 'pro' && aktiv;
}
/**
 * Darf die Funktion jetzt benutzt werden? Free-Funktionen immer, Pro-Funktionen nur mit gültiger Lizenz –
 * solange die Lizenzpflicht aus ist (vor dem Shop-Start), auch ohne.
 */
export function darf(produktKennung, funktion) {
    if (pruefeFunktion(produktKennung, funktion) === 'free')
        return true;
    if (!lizenzpflicht(produktKennung))
        return true;
    return istPro(produktKennung, funktion);
}
/** Gesperrt = Pro-Funktion bei aktiver Lizenzpflicht ohne gültige Lizenz. Dann Schloss und Hinweis „In Pro“ zeigen. */
export function gesperrt(produktKennung, funktion) {
    return !darf(produktKennung, funktion);
}
/**
 * Für Produkte ohne Free-Version (`nurPro`): Muss die App den Lizenzhinweis statt der Bedienung zeigen?
 * Nur bei aktiver Lizenzpflicht und ohne gültige Lizenz.
 */
export function lizenzFehlt(produktKennung) {
    return lizenzpflicht(produktKennung) && !istPro(produktKennung);
}
/** Nur für Tests. */
export function _zuruecksetzen() {
    zustand.clear();
    pflichtUeberschrieben.clear();
    beobachter.clear();
}
