// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
import { type Pruefergebnis } from './format.ts';
export interface Pruefoptionen {
    /** Produktkennung der laufenden App, z. B. "lz-loops". */
    produkt: string;
    /** Erscheinungsdatum dieser Programmversion (JJJJ-MM-TT), zur Bauzeit eingesetzt. */
    releaseDatum: string;
    /** Vertrauenswürdige öffentliche Schlüssel: Kennung → base64url der 32 Rohbytes. */
    schluessel: Readonly<Record<string, string>>;
    /** Heutiges Datum (JJJJ-MM-TT); nur für den Hinweis auf Verlängerung. Vorgabe: Systemdatum. */
    heute?: string;
}
export declare function pruefeLizenz(text: string, opt: Pruefoptionen): Promise<Pruefergebnis>;
