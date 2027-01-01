const de = (e) => {
    switch (e.grund) {
        case 'ok':
            return e.verlaengerungFuerNeuere
                ? `Pro ist aktiv. Der Update-Zeitraum endete am ${e.lizenz.updatesBis}; diese Version bleibt Pro, für neuere Versionen brauchst du eine Verlängerung.`
                : `Pro ist aktiv. Updates bis ${e.lizenz.updatesBis}.`;
        case 'uhrzeit': return 'Bitte Systemdatum prüfen.';
        case 'nutzung-abgelaufen': return 'Die Pro-Laufzeit ist abgelaufen.';
        case 'updates-abgelaufen':
            return `Deine Lizenz gilt für Versionen bis ${e.lizenz.updatesBis}. Diese Version ist neuer – verlängere die Updates oder nutze eine ältere Version.`;
        case 'produkt':
            return `Diese Lizenz gehört zu einem anderen Produkt (${e.lizenz.produkt}).`;
        case 'signatur':
            return 'Die Lizenzdatei ist verändert oder beschädigt.';
        case 'schluessel-unbekannt':
            return 'Die Lizenzdatei stammt nicht aus dem LZ-Lizenzdienst oder ist für eine andere Programmfassung.';
        case 'daten':
        case 'format':
            return 'Das ist keine gültige LZ-Lizenzdatei.';
    }
};
const en = (e) => {
    switch (e.grund) {
        case 'ok':
            return e.verlaengerungFuerNeuere
                ? `Pro is active. Your update period ended on ${e.lizenz.updatesBis}; this version stays Pro, newer versions need a renewal.`
                : `Pro is active. Updates until ${e.lizenz.updatesBis}.`;
        case 'uhrzeit': return 'Check your system date.';
        case 'nutzung-abgelaufen': return 'Pro licence expired.';
        case 'updates-abgelaufen':
            return `Your licence covers versions released until ${e.lizenz.updatesBis}. This version is newer – renew updates or use an older version.`;
        case 'produkt':
            return `This licence belongs to another product (${e.lizenz.produkt}).`;
        case 'signatur':
            return 'The licence file has been modified or is damaged.';
        case 'schluessel-unbekannt':
            return 'The licence file was not issued by the LZ licence service.';
        case 'daten':
        case 'format':
            return 'This is not a valid LZ licence file.';
    }
};
/** Verständlicher Satz zum Prüfergebnis für Lizenzdialoge. */
export function meldung(e, sprache = 'de') {
    return sprache === 'en' ? en(e) : de(e);
}
