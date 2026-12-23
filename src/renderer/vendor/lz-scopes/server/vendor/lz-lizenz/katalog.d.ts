// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
export type Produktart = 'verkauf' | 'freeware';
export interface Produkt {
    name: string;
    art: Produktart;
    /** false: Pro-Funktionen sind ausgewiesen, aber noch nicht gesperrt (bis zum Shop-Start). */
    lizenzpflicht?: boolean;
    /** true: Es gibt keine Free-Version; ohne Lizenz ist bei aktiver Lizenzpflicht nichts nutzbar. */
    nurPro?: boolean;
    free?: string[];
    pro?: string[];
    hinweis?: string;
    preis?: {
        pro: {
            betragCent: number;
            verlaengerungCent: number;
            waehrung: string;
            art: string;
            updatesMonate: number;
        };
    };
}
export declare const KATALOG: {
    version: number;
    produkte: Record<string, Produkt>;
};
export declare function produkt(kennung: string): Produkt;
