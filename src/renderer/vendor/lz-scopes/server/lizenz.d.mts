// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
import type { Pruefergebnis } from './vendor/lz-lizenz/index.js';

export type { Pruefergebnis };
export declare const PRODUKT: 'lz-scopes';
export declare const KAUFEN: string;
export declare const RELEASE_DATUM: string;
export declare const SCHLUESSEL: Readonly<Record<string, string>>;
export declare const FUNKTIONEN: readonly string[];
export declare function funktionFuerUrl(url: string): string | null;
export declare function funktionFuerQuelle(s: { kind: string; url?: string; fileRoute?: 'bridge' | 'video'; audioMode?: string }): string | null;
export declare const SCOPE_FUNKTION: Readonly<Record<string, string>>;
export declare function funktionFuerScope(scope: string): string | null;
export declare function darfFunktion(f: string): boolean;
export declare function gesperrtFunktion(f: string): boolean;
export declare function proFunktion(f: string): boolean;
export declare function pro(): boolean;
export declare function pflicht(): boolean;
export declare function zustand(): Pruefergebnis | undefined;
export declare function setzePflicht(an: boolean | undefined): void;
export declare function proFehler(f: string): { code: 'lizenz.pro'; message: string; params: { funktion: string } };
export declare function sperre(f: string | null): { code: 'lizenz.pro'; message: string; params: { funktion: string } } | null;
export declare function pruefe(text: string, schluessel?: Readonly<Record<string, string>>): Promise<Pruefergebnis>;
export declare function bleibt(bisher: Pruefergebnis | undefined, neu: Pruefergebnis): boolean;
export declare function text(ergebnis: Pruefergebnis, sprache?: 'de' | 'en'): string;
export declare function setzeLizenz(produkt: string, ergebnis: Pruefergebnis | undefined): void;
export declare function beobachte(f: () => void): () => void;
