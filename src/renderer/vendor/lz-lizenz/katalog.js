import daten from './produkte.json' with { type: 'json' };
export const KATALOG = daten;
export function produkt(kennung) {
    const p = Object.prototype.hasOwnProperty.call(KATALOG.produkte, kennung) ? KATALOG.produkte[kennung] : undefined;
    if (!p)
        throw new Error(`Unbekanntes Produkt: ${kennung}`);
    return p;
}
