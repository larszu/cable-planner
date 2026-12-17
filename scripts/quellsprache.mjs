// ───────────────────────────────────────────────────────────────────────────
// Die Quellsprache messen — statt sie zu behaupten (E-17/E-20).
//
// WAS DIE QUELLSPRACHE IST. Der Text, der im JSX steht und bei fehlendem
// Schluessel erscheint: das zweite Argument von `t('key', 'Fallback')`. Nicht
// die Sprache der Oberflaeche (die waehlt der Nutzer), nicht die des
// Woerterbuchs (das ist die Uebersetzung) — die des QUELLTEXTS.
//
// WARUM SIE GEMESSEN UND NICHT NUR ERKLAERT WIRD. Der Eigentuemer hat am
// 2026-09-08 entschieden (E-17/E-20): cable-planner und light-planner sind
// deutsch-quellig, multicam-planner und sony-camera-bridge englisch-quellig,
// und die Quellsprache ist eine Eigenschaft des REPOS, nicht der Suite. Der
// Anlass war ein konkreter Schaden: ohne diese Festlegung „berichtigt" der
// naechste Durchgang die Abweichung und fasst ~500 Zeichenketten an, weil
// eine andere Stelle etwas anderes nahelegt.
//
// Eine Erklaerung allein verhindert das nicht. Sie steht in `CLAUDE.md`, wo
// sie jemand liest — oder ueberliest. Deshalb gibt es zusaetzlich diese
// Messung: sie liest die Fallbacks und faellt, wenn die Mehrheit nicht mehr
// zur Deklaration passt. Ein einziger fremdsprachiger Fallback ist dabei
// schon zu viel: er ist der Anfang, aus dem der Sprachmix wird, den B-26
// im sony-camera-bridge beschreibt (englische und deutsche Beschriftungen im
// selben Dialog).
//
// WAS SIE NICHT KANN, UND WARUM DAS IN ORDNUNG IST. Kurze Beschriftungen
// („Aktualisieren", „Rack/Gruppe") tragen kein Merkmal, an dem sich die
// Sprache erkennen liesse — sie bleiben UNKLAR und zaehlen nicht. Gemessen
// im cable-planner: 2194 deutsch, 0 englisch, 2601 unklar. Die Messung deckt
// also gut die Haelfte ab, und das reicht: fuer einen Sprachwechsel muesste
// jemand hunderte Zeichenketten drehen, und die tragen dann Merkmale.
//
// Die Wortlisten enthalten NUR Woerter, die es in der jeweils anderen Sprache
// nicht gibt. Das ist der Grund, warum `a`, `an`, `was`, `will`, `also`, `in`,
// `so`, `man` und `only` NICHT darin stehen: sie kommen in beiden Sprachen vor
// (oder in Fachbegriffen wie „read-only") und haben in einer frueheren Fassung
// deutsche Zeilen als englisch gemeldet — „Was funkt", „gepinnt an",
// „{a} ↔ {b}: gleicher Kanal". Ein Waechter, der bei richtigen Zeilen
// anschlaegt, wird abgeschaltet und nicht gelesen.
//
// Platzhalter (`{n}`, `{from}`) werden vorher entfernt: `{from} → {to}` ist
// keine englische Zeile, sondern zwei Feldnamen.
// ───────────────────────────────────────────────────────────────────────────
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'

/** Woerter, die es nur im Deutschen gibt. */
const DEUTSCH = [
  'der', 'die', 'das', 'den', 'dem', 'des', 'und', 'oder', 'nicht', 'kein',
  'keine', 'keinen', 'ist', 'sind', 'wird', 'werden', 'wurde', 'für', 'fuer',
  'mit', 'von', 'vom', 'zum', 'zur', 'beim', 'aus', 'eine', 'einen', 'einem',
  'einer', 'nur', 'noch', 'schon', 'wenn', 'dann', 'auch', 'kann', 'muss',
  'darf', 'soll', 'sollen', 'steht', 'gibt', 'sich', 'dieser', 'diese',
  'dieses', 'nach', 'bei', 'über', 'ueber', 'ohne', 'durch', 'gegen', 'sowie',
  'damit', 'wieder', 'immer', 'jede', 'jeder', 'jedes', 'alle', 'allen',
  // ── 2026-09-10: Inhaltswoerter dazu, nicht nur Funktionswoerter ─────────
  //
  // WARUM. Die Liste bestand aus Bindewoertern, und die kommen in kurzen
  // Beschriftungen nicht vor. „Kabel bearbeiten", „+ Neuer Stecker-Typ…",
  // „Verbindung" standen deshalb als ROHER JSX-Text im Haupt-Dialog von
  // `App.tsx` — mitten in einem Repo mit Quellsprache `en` — und der
  // Sprachmix-Zaehler meldete trotzdem 0. Er hat sie gesehen und als
  // „unklar" abgelegt, weil kein Wort auf der Liste stand.
  //
  // Es sind dieselbe Sorte Woerter wie oben: solche, die es im Englischen
  // NICHT gibt. Gemessen gegen alle 4622 englischen Fallbacks in
  // `src/renderer` — kein einziger wuerde durch sie faelschlich als deutsch
  // gelten. Das ist die Bedingung, unter der eine Erweiterung hier
  // hineindarf; eine, die richtige Zeilen rot macht, schaltet den Waechter
  // ab statt ihn zu schaerfen.
  'neuer', 'neue', 'neues', 'neuen', 'bearbeiten', 'speichern', 'abbrechen',
  'verbindung', 'stecker', 'kabel', 'notizen', 'anmerkung', 'anmerkungen',
  'einstellungen', 'ansicht', 'auswahl', 'vorlage', 'vorlagen', 'datei',
  'dateien', 'suche', 'suchen', 'farbe', 'nummer', 'zeile', 'spalte',
  'ordner',
  // ── 2026-10-21 (Einstellungen-Durchgang): kurze Beschriftungen, die als
  // „unklar" durchgingen — „Sonstige" (Konfig-Art), „Linie"/„Kurve"
  // (Routing), „Qualifikation"/„Versicherung" (Nachweis-Art), die
  // CSV-Spalten „Bezeichnung"/„Aussteller". Gleiche Bedingung wie oben:
  // keines davon kommt in einem englischen Fallback vor.
  'sonstige', 'sonstiges', 'linie', 'kurve', 'qualifikation', 'versicherung',
  'unterweisung', 'ausweis', 'bezeichnung', 'aussteller', 'abgelaufen',
  // 2026-10-22 (#B): „Abstand {d} MHz", „… MHz trifft …" (RF-Befund) und
  // „Was ansteht" (Analyse-Reiter) gingen als „unklar" durch.
  'abstand', 'trifft', 'ansteht', 'funk', 'kabelwege', 'signalwege',
  // 2026-10-22 (#C): Kurzfassungen und Vorlagen, die als „unklar" durchgingen
  // — „3 inhaltlich, 1 nur Darstellung", „nichts ausgegeben", „Konferenz /
  // Corporate", „Regie", „Saal", „…, Zelle 1". Gleiche Bedingung:
  // kein englischer Fallback enthaelt eines davon.
  'inhaltlich', 'darstellung', 'bereiche', 'nichts', 'ausgegeben', 'aktuell',
  'konferenz', 'regie', 'saal', 'zelle',
]

/** Woerter, die es nur im Englischen gibt. */
const ENGLISCH = [
  'the', 'and', 'not', 'with', 'for', 'from', 'this', 'that', 'these',
  'those', 'your', 'you', 'are', 'been', 'have', 'has', 'if', 'then', 'than',
  'when', 'which', 'what', 'who', 'how', 'there', 'into', 'about', 'before',
  'after', 'each', 'every', 'any', 'some', 'please', 'cannot', 'does',
  'doesn', 'isn', 'aren', 'would', 'should', 'could', 'must', 'select',
  'missing', 'unknown',
]

const wortMuster = (woerter) =>
  new RegExp(`(^|[^\\p{L}])(${woerter.join('|')})([^\\p{L}]|$)`, 'iu')

const DE_MUSTER = wortMuster(DEUTSCH)
const EN_MUSTER = wortMuster(ENGLISCH)
const UMLAUTE = /[äöüßÄÖÜ]/

/**
 * Die Sprache EINER Zeichenkette — oder `null`, wenn sie kein Merkmal traegt.
 *
 * Traegt eine Zeile Merkmale BEIDER Sprachen, ist sie ebenfalls `null` und
 * nicht etwa „gemischt": das sind fast immer deutsche Saetze mit einem
 * englischen Fachbegriff darin („Viewer-Datei — read-only"), und die als
 * Verstoss zu melden hiesse, Fachsprache zu verbieten.
 */
export const klassifiziere = (roh) => {
  const text = String(roh).replace(/\{[^}]*\}/g, ' ')
  if (text.trim().length < 4) return null
  const de = UMLAUTE.test(text) || DE_MUSTER.test(text)
  const en = EN_MUSTER.test(text)
  if (de && !en) return 'de'
  if (en && !de) return 'en'
  return null
}

/**
 * Das Muster, an dem ein Fallback-Text erkannt wird: `t('key', '…')`,
 * `tr('key', '…')` und `translate(lang, 'key', '…')`, beide
 * Anfuehrungszeichen.
 *
 * `tr` FEHLTE HIER, und das war ein blinder Fleck mit Folgen (gemessen
 * 2026-09-09). `tr` ist der Uebersetzer ausserhalb von React — Module wie
 * `lib/intercomMatrixXlsx.ts` und `lib/importGreengo.ts` rufen ihn, weil dort
 * kein Hook laufen kann. Der Ausdruck kannte nur `t` und `translate`; `\bt\(`
 * trifft `tr(` nicht, weil hinter dem `t` ein `r` steht. Sechs deutsche
 * Fallbacks sind so durch die Sprachdrehung (E-28) hindurchgegangen und der
 * Waechter blieb dabei auf 0.
 *
 * Der Schaden ist nicht theoretisch: es sind FEHLERMELDUNGEN beim Import.
 * Ein englischer Nutzer, dessen XLSX nicht gelesen werden kann, bekam die
 * Begruendung auf Deutsch — also genau dann, wenn er sie am dringendsten
 * braucht.
 *
 * Der Anker `(?=\s*[,)])` am Ende ist die zweite Korrektur desselben Tages.
 * Ohne ihn hoert der Ausdruck am ersten schliessenden Anfuehrungszeichen auf
 * und liest von `t('k', 'Teil eins ' + 'Teil zwei')` nur die erste Haelfte —
 * eine zweite Haelfte in der anderen Sprache waere unsichtbar geblieben.
 *
 * Als FUNKTION, weil ein `/g`-Ausdruck seinen Suchstand mitschleppt und ein
 * geteiltes Exemplar bei der zweiten Datei mitten im Text weitersuchen wuerde.
 *
 * Exportiert, damit der Test dieselbe Fassung benutzt und nicht eine zweite
 * daneben schreibt. Genau daran ist die erste Fassung dieses Waechters
 * gescheitert: die Nach-Pruefung „das Woerterbuch enthaelt keinen Aufruf" war
 * breiter gefasst als die Messung und schlug auf einem KOMMENTAR an, in dem
 * `translate('de', k, fallback)` als Beispiel steht. Zwei Fassungen desselben
 * Musters sind die Defektform `zwei-rechnungen` im Kleinen.
 */
export const fallbackMuster = () =>
  /\b(?:t|tr|translate|kanonisch|satz)\(\s*(?:[A-Za-z]+\s*,\s*)?(['"])[^'"]+\1\s*,\s*(['"])((?:[^\\]|\\.)*?)\2(?=\s*[,)])/g

const dateien = (dir) =>
  readdirSync(dir).flatMap((eintrag) => {
    const voll = join(dir, eintrag)
    if (statSync(voll).isDirectory()) {
      return eintrag === 'node_modules' ? [] : dateien(voll)
    }
    return /\.tsx?$/.test(eintrag) ? [voll] : []
  })

/**
 * Alle Fallback-Texte unter `wurzel`, klassifiziert.
 *
 * Erfasst `t('key', '…')` und `translate(lang, 'key', '…')` in beiden
 * Anfuehrungszeichen.
 *
 * OHNE AUSNAHMELISTE, und das ist eine Zusicherung und keine Nachlaessigkeit.
 * Die naheliegende Sorge ist das `en`-Woerterbuch: es ist voller englischer
 * Zeilen, und das ist richtig so — es ist die Uebersetzung, nicht die Quelle.
 * Es faellt aber nicht auf, weil man es ausnimmt, sondern weil ein
 * Woerterbuch ein OBJEKT-LITERAL ist (`'key': 'value'`) und kein Aufruf.
 * Nachgemessen am 2026-09-08: mit und ohne Ausnahme fuer `lib/i18n` ergibt
 * die Messung dieselben Zahlen (2202/0/2697).
 *
 * Eine Ausnahmeliste, die nichts aendert, waere schlimmer als keine: sie sieht
 * aus wie ein Schutz, deckt aber in Wahrheit nichts ab, und beim naechsten Mal
 * traegt jemand einen Pfad ein, der doch etwas verdeckt. `tests/quellsprache.test.ts`
 * haelt stattdessen fest, dass die Woerterbuch-Datei keinen `t(`-Aufruf enthaelt.
 */
export const messeQuellsprache = (wurzel) => {
  const treffer = { de: 0, en: 0, unklar: 0 }
  const fremde = []
  for (const datei of dateien(wurzel)) {
    const quelle = readFileSync(datei, 'utf8')
    for (const m of quelle.matchAll(fallbackMuster())) {
      const sprache = klassifiziere(m[3])
      if (!sprache) {
        treffer.unklar += 1
        continue
      }
      treffer[sprache] += 1
      fremde.push({
        sprache,
        datei: relative(wurzel, datei).split(sep).join('/'),
        text: m[3].slice(0, 120),
      })
    }
  }
  return {
    ...treffer,
    /** Nur die Stellen, deren Sprache erkannt wurde — mit Datei und Text. */
    stellen: fremde,
  }
}

/** Die Stellen, die NICHT in der erwarteten Quellsprache stehen. */
export const abweichungen = (messung, quellsprache) =>
  messung.stellen.filter((s) => s.sprache !== quellsprache)

// ── Sprachmix: sichtbarer Text, der GAR NICHT gewickelt ist (B-61/B-63) ────
//
// Die Messung oben sieht nur die Fallbacks in `t()`. Beschriftungen, die
// niemand gewickelt hat, sieht sie nicht — und genau die sind der Sprachmix,
// den E-17 fuer `sony-camera-bridge` als Fehler benannt hat: wer die andere
// Sprache waehlt, bekommt eine Oberflaeche, in der ein Teil umschaltet und
// der Rest stehenbleibt.
//
// ZWEI FEHLER DES LAUFS IM `sony-camera-bridge` SIND HIER VERMIEDEN, weil sie
// drueben Geld gekostet haben:
//   1. Er sah Kommentare fuer Literale. Kommentare werden vor dem Messen
//      entfernt.
//   2. Er sah nur Attribute, nicht den JSX-Text. Hier wird beides gelesen.

/** Kommentare raus — sie folgen der Repo-Konvention, nicht der Oberflaeche. */
const ohneKommentare = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')

const SICHTBARE_ATTRIBUTE =
  /\b(?:title|aria-label|placeholder|label|alt|summary|submitLabel|hint)=(?:"([^"]{4,})"|\{\s*'((?:[^'\\]|\\.){4,}?)'\s*\})/g

/**
 * JSX-Textknoten — und zwar NUR die.
 *
 * Die erste Fassung war `/>([^<>{}]{4,})</g`. Sie trifft in einer .tsx-Datei
 * auch CODE: `>` und `<` sind Vergleichsoperatoren, und dazwischen steht dann
 * ein Stueck Quelltext (`if (clipped.length > 2)`, `arr.filter(n => n.id)`).
 * Gemessen mit dem lockeren Muster: 35 solche Fehltreffer im cable-planner,
 * 12 im light-planner — ausnahmslos Code, kein einziger echter Fund.
 *
 * ZWEI BEDINGUNGEN MACHEN DARAUS EIN TAG-MUSTER:
 *   • Das `>` muss ein Tag-Ende sein: davor ein Bezeichner, ein
 *     Anfuehrungszeichen, eine geschweifte Klammer oder ein Schraegstrich —
 *     nie ein Leerzeichen, `=`, `<` oder `!`. Damit fallen `a > b`, `=>` und
 *     `<=` heraus.
 *   • Das schliessende `<` muss ein Tag beginnen: `</` oder `<Buchstabe`.
 * Was danach noch durchkommt, sind Generics (`useState<Foo>(null)`); die
 * faengt `NACH_CODE`.
 *
 * ─── DIE GESCHWEIFTE KLAMMER DARF NICHT MEHR ABBRECHEN (2026-09-10) ────────
 *
 * Bis heute stand hier `[^<>{}]`: ein Textknoten, in dem IRGENDWO eine
 * Einsetzung steht, war unsichtbar. Das ist nicht der Randfall, als der es
 * aussieht — es ist die haeufigste Form, in der eine Beschriftung ueberhaupt
 * geschrieben wird, sobald eine Zahl darin vorkommt. Gemessen im
 * cable-planner, alles roher deutscher Text in einem Repo mit Quellsprache
 * `en`, und der Zaehler meldete trotzdem 0:
 *
 *     Vorne ◀ {draft.depthMm ?? 800} mm ▶ Hinten     RackBuilderDialog
 *     Gefunden ({discovered.length}) — Klick …       VideohubExportDialog
 *     · {sum.counts.walls} Waende · {…} Personen     MenuBar
 *     An Videohub senden (TCP) — offline …          VideohubExportDialog
 *
 * Der letzte Fall zeigt, warum das Muster so und nicht nur „`{}` erlauben"
 * lautet: dort steht gar keine Einsetzung IM Satz. Auf den Satz folgt bloss
 * ein `{cond && (` in der naechsten Zeile — und weil das `{` den Lauf
 * abbrach, bevor das schliessende `<` erreicht war, fiel der ganze Satz
 * heraus. Ein Waechter, der an der Klammer HINTER dem Text scheitert, ist
 * schlimmer als keiner: die Null, die er meldet, liest sich wie ein Beleg.
 *
 * ─── UND DAS FRAGMENT IST AUCH EIN TAG (2026-09-10) ────────────────────────
 *
 * `[^\s=<!>]` verbot vor dem `>` ausdruecklich ein `<` — damit `<=` und
 * `<Foo>` nicht als Tag-Ende durchgehen. Es verbot damit aber auch `<>`, und
 * das ist das JSX-FRAGMENT: ein vollwertiges Element, dessen Kinder auf dem
 * Bildschirm stehen wie die jedes anderen. Gefunden an einer Stelle, an der
 * es besonders weh tut — `ErrorBoundary`, der Text, den jemand liest, wenn
 * die App schon abgestuerzt ist:
 *
 *     <> Zusaetzlich wurde eine Sicherheitskopie des Autosaves angelegt
 *
 * `<>` kommt in TypeScript sonst nicht vor: `=>` faengt das `=`, ein Generic
 * traegt vor dem `>` einen Bezeichner, und `a < b > c` hat Leerzeichen.
 */
const JSX_TEXT = /(?:[^\s=<!>]|<)>([^<>]{4,})<[/A-Za-z]/g

/**
 * Ein JSX-Ausdruck, der NUR aus einer Zeichenkette besteht: `{'…'}` oder
 * `` {`…`} `` als Kind eines Elements.
 *
 * Das ist kein Textknoten und faellt deshalb durch `JSX_TEXT` — dort wird die
 * ganze Klammer als Ausdruck entfernt. Sichtbar ist es trotzdem, und im
 * Template-Literal steht praktisch jede Beschriftung, die eine Zahl einsetzt:
 *
 *     <span>{`· ${ohneBauart} ohne Bauart`}</span>        CircuitChip
 *
 * Nur die REINE Form, nicht `{cond && '…'}` und nicht `{a + '…'}`: was um die
 * Zeichenkette herum noch gerechnet wird, ist Code, und Code hat dieser
 * Zaehler teuer gelernt nicht zu lesen.
 */
const JSX_LITERAL =
  /(?:[^\s=<!>]|<)>\s*\{\s*(?:`((?:[^`\\]|\\.){4,}?)`|'((?:[^'\\]|\\.){4,}?)')\s*\}/g

/**
 * Was ein JSX-Textknoten NIE enthaelt, ein Code-Schnipsel dagegen fast immer.
 * Greift ausschliesslich auf JSX-Text, nicht auf Attribute: dort steht
 * durchaus ein `=` in der Oberflaeche („Shift = frei, Mausrad = Stufe").
 *
 * Die zweite Haelfte kam mit der geoeffneten Klammer dazu (2026-09-10): seit
 * ein Lauf ueber ein `{` hinweggeht, endet er oefter mitten im Ausdruck, und
 * die Bruchstuecke sehen anders aus als vorher (`) : null`, `) return (`,
 * `(null) if (!hasDesktopBridge)`, `x ?? y.closest`). `if` steht auf der
 * englischen Wortliste — ein solches Bruchstueck waere in einem
 * deutsch-quelligen Repo als englische Beschriftung gemeldet worden.
 */
const NACH_CODE =
  /[;=]|\?\?|\b(?:const|let|var|function|await|async|return|typeof|null|undefined)\b|\bif\s*\(/

/**
 * Auch das Template-Literal, nicht nur die Anfuehrungszeichen. Eine Rueckfrage
 * mit eingesetztem Namen steht praktisch immer im Backtick — ausgerechnet die
 * Form also, die eine erste Fassung nicht kannte (gefunden ueber den
 * `dialogs:native`-Waechter der Suite, nicht ueber diesen Lauf).
 *
 * ─── UND DIE EIGENEN DIALOGE, NICHT NUR DIE DES BROWSERS (2026-09-10) ──────
 *
 * `alert`, `confirm` und `prompt` benutzt diese App gar nicht mehr: der
 * `dialogs:native`-Waechter der Suite verbietet sie, und an ihre Stelle sind
 * `infoDialog`, `confirmDialog` und `promptDialog` aus `renderer/lib/`
 * getreten. Die Liste hier war also eine Liste der Formen, die es NICHT MEHR
 * GIBT — sie konnte nichts finden, und ihre Null war deshalb wertlos.
 *
 * Gemessen nach der Erweiterung: FUENF deutsche Rueckfragen in `App.tsx`,
 * mitten in einem Repo mit Quellsprache `en` — darunter „Neuer Stecker-Typ
 * (z.B. \"Speakon NL4\"):", also eine Eingabeaufforderung, ohne deren
 * Verstaendnis niemand weitermacht.
 */
const RUFE =
  /\b(?:alert|confirm|prompt|infoDialog|confirmDialog|promptDialog)\(\s*(?:(['"])((?:[^\\]|\\.){4,}?)\1|`((?:[^`\\]|\\.){4,}?)`)/g

/**
 * Der Fliesstext eines eigenen Dialogs: `{ body: '…' }`.
 *
 * Der Titel steht als erstes Argument (oben), der Rumpf in den Optionen — und
 * der Rumpf ist der laengere und wichtigere Teil. Ohne diese Zeile faende der
 * Zaehler die Ueberschrift „Über Rentman-Plan hinaus" und uebersaehe die drei
 * Saetze darunter, die erklaeren, was zu tun ist.
 */
const RUMPF =
  /\bbody:\s*(?:(['"])((?:[^\\]|\\.){4,}?)\1|`((?:[^`\\]|\\.){4,}?)`)/g

/**
 * Die Einsetzungen und Entitaeten aus einem Textknoten herausnehmen — und zwar
 * VON INNEN.
 *
 * `{sum.counts.walls}` ist ein Feldname und keine Beschriftung; bliebe er
 * stehen, meldete die Klassifizierung Englisch, wo Deutsch steht. Geschachtelt
 * wird es bei `` {`${a}`} ``, deshalb wiederholt: jeder Durchgang entfernt die
 * innerste Ebene, bis nichts mehr faellt.
 *
 * Was danach noch eine Klammer traegt, ist ein ANGEFANGENER Ausdruck — der
 * Fall `Text\n{cond && (` von oben. Ab dort wird abgeschnitten statt verworfen:
 * der Text davor ist echt, alles danach ist Quelltext.
 */
const ohneAusdruecke = (roh) => {
  // DIE ENTITAET ZUERST, und sie ist der Grund fuer diesen Zusatz.
  //
  // `&amp;` traegt ein SEMIKOLON, und `NACH_CODE` haelt ein Semikolon fuer
  // Quelltext. Ein Textknoten mit einem kaufmaennischen Und darin fiel damit
  // vollstaendig heraus — nicht das Zeichen, der ganze Satz. Gefunden im
  // light-planner an der Beschreibung im „Ueber"-Dialog:
  //
  //     Planung von Veranstaltungs- und Buehnenbeleuchtung – …, DMX-Patch
  //     &amp; Export.
  //
  // Vier Zeilen deutscher Fliesstext in einem Repo mit Quellsprache `en`, und
  // der Zaehler meldete daneben eine Null. Es ist dieselbe Bauform wie bei der
  // geschweiften Klammer: ein Zeichen HINTER dem Text bringt den Lauf zu Fall,
  // und was er dann nicht sieht, kann er auch nicht falsch nennen.
  let text = roh.replace(/&(?:[A-Za-z][A-Za-z0-9]{1,9}|#\d{1,6}|#[Xx][0-9A-Fa-f]{1,6});/g, ' ')
  for (let i = 0; i < 8; i += 1) {
    const naechste = text.replace(/\{[^{}]*\}/g, ' ')
    if (naechste === text) break
    text = naechste
  }
  const klammer = text.search(/[{}]/)
  return (klammer === -1 ? text : text.slice(0, klammer)).replace(/\s+/g, ' ').trim()
}

/** Sichtbarer Text einer Datei, der NICHT in einem `t()`-Fallback steht. */
export const sichtbareTexte = (quelle, jsx) => {
  const text = ohneKommentare(quelle).replace(fallbackMuster(), ' ')
  const raus = []
  for (const m of text.matchAll(SICHTBARE_ATTRIBUTE)) raus.push(m[1] ?? m[2])
  for (const m of text.matchAll(RUFE)) raus.push(m[2] ?? m[3])
  for (const m of text.matchAll(RUMPF)) raus.push(m[2] ?? m[3])
  if (jsx) {
    for (const m of text.matchAll(JSX_TEXT)) {
      const t = ohneAusdruecke(m[1])
      if (t.length >= 4 && !NACH_CODE.test(t)) raus.push(t)
    }
    for (const m of text.matchAll(JSX_LITERAL)) raus.push(m[1] ?? m[2])
  }
  return raus
}

/**
 * Die Obergrenze, nicht das Ziel.
 *
 * GEMESSEN am 2026-09-09 mit dem strengen JSX-Muster: NULL. Das ist ein
 * Ergebnis und keine Selbstverstaendlichkeit — die offene Frage aus B-63 war
 * genau diese, und sie war bis dahin nicht gemessen, sondern vermutet.
 *
 * Sie darf SINKEN und nicht steigen: wer eine englische Beschriftung
 * hinzufuegt, faellt durch; wer uebersetzt und die Zahl stehen laesst,
 * ebenfalls. Auf null bedeutet: JEDE neue Zeichenkette in der anderen
 * Sprache faellt sofort auf.
 */
export const MIX_GRENZE = 0

/**
 * Ungewickelter sichtbarer Text in der jeweils anderen Sprache.
 *
 * Gibt AUSSERDEM zurueck, wie viel sichtbarer Text ueberhaupt geprueft wurde.
 * Die Zahl steht in der Ausgabe, damit die Null darueber zu deuten ist — als
 * Angabe, nicht als Schwelle: sie faellt, je mehr gewickelt wird, und waere
 * als Untergrenze deshalb nach dem zweiten Nachziehen nur noch Zierrat. Dass
 * das Muster ueberhaupt findet, belegt die feste Probe im CLI-Teil.
 */
export const messeSprachmix = (wurzel, quellsprache) => {
  const ziel = quellsprache === 'de' ? 'en' : 'de'
  const funde = []
  let gesehen = 0
  for (const datei of dateien(wurzel)) {
    const rel = relative(wurzel, datei).split(sep).join('/')
    // Das Woerterbuch ist per Definition in der anderen Sprache, Tests sind
    // keine Oberflaeche. Eine Zahl, die niemand auf null bringen kann, liest
    // niemand.
    if (rel.includes('i18n') || rel.includes('__tests__') || rel.includes('.test.')) continue
    for (const roh of sichtbareTexte(readFileSync(datei, 'utf8'), datei.endsWith('.tsx'))) {
      gesehen += 1
      if (klassifiziere(roh) === ziel) funde.push({ datei: rel, text: roh.slice(0, 100) })
    }
  }
  return { funde, gesehen }
}

// CLI: `node scripts/quellsprache.mjs <wurzel> <sprache>`
/**
 * Daten-Beschriftungen: `label: '…'` und `description: '…'` in Objekt-Literalen.
 *
 * DER BLINDE FLECK, DEN DAS SCHLIESST (gefunden 2026-10-21 beim Handbuch).
 * `t(`onboarding.preset.${p.id}.label`, p.label)` hat einen VARIABLEN
 * Fallback. `fallbackMuster` verlangt ein Literal und sieht ihn nicht, und
 * `sichtbareTexte` kennt nur JSX, Attribute und Dialog-Aufrufe — das
 * Objekt-Literal in `lib/modules.ts`, aus dem der Text kommt, sah keiner der
 * beiden. So stand in der englischen Oberflaeche „Festinstallation" und
 * „Temporäre Produktionen — …" im Erststart-Dialog, und lang:check blieb gruen.
 *
 * AUCH MAPS, deren Werte an `t()` gehen: `t(`annotations.status.${s}`,
 * STATUS_LABEL[s])` liest den Fallback aus `const STATUS_LABEL = { open:
 * 'offen' }`. Erkannt wird die Map in DERSELBEN Datei wie der Aufruf; alle
 * ihre Zeichenketten-Werte werden klassifiziert. Steht die Map nicht in der
 * Datei, folgt die Messung dem RELATIVEN Import (`import { X } from './y'`,
 * auch `X as Z`) eine Ebene weit in die Quelldatei. Paket-Importe und
 * Weiter-Exporte (`export { X } from`) verfolgt sie nicht.
 *
 * `vendor/` ist ausgenommen: die Kopie gehoert dem Upstream-Repo und wird
 * dort gepflegt (siehe `vendor/lz-scopes/VENDOR.md`).
 *
 * Grenze NULL (2026-10-21 nachgezogen, #1117).
 */
const DATEN_BESCHRIFTUNG = /\b(?:label|description|hint|fallback):\s*(['"])((?:[^\\]|\\.){4,}?)\1/g
// 2026-10-22 (#C): `name:` ist im Allgemeinen ein Datenwert (Geraetenamen im
// Katalog) — aber neben `nameKey:` ist es der FALLBACK von `t(nameKey, name)`.
// So stand „Konferenz / Corporate" in der englischen Vorlagenliste.
const NAME_NEBEN_KEY = /\bnameKey:\s*(['"])[^'"]+\1,(?:\s*\w+:\s*(['"])[^'"]*\2,)*?\s*name:\s*(['"])((?:[^\\]|\\.){2,}?)\3/g
const MAP_ALS_FALLBACK = /\b(?:t|tr|translate)\([^()]*?,\s*([A-Z][A-Z0-9_]*)\[/g
// 2026-10-21: Beschriftungs-Maps, die OHNE t() gerendert werden
// (`{NACHWEIS_ART_LABEL[a]}` im JSX, `NACHWEIS_LAGE_LABEL[z.lage]` in einer
// CSV-Zeile), waren unsichtbar — MAP_ALS_FALLBACK sieht nur Maps INNERHALB
// eines t(). Jede Map mit Namen `*_LABEL(S)`, die irgendwo indiziert wird,
// zaehlt deshalb mit.
const LABEL_MAP_ZUGRIFF = /\b([A-Z][A-Z0-9_]*_(?:LABELS?|NAMES?))\[/g
// CSV-/Tabellenkoepfe: `headers: ['Art', 'Bezeichnung', …]` — und die
// englische Quelle gestempelter Blaetter, `spalten(['Kind', …])` (#1128).
const KOPFZEILE = /\b(?:headers:\s*|spalten\(\s*)\[([^\]]*)\]/g
const KOPF_WERT = /(['"])((?:[^\\]|\\.){2,}?)\1/g
const MAP_WERT = /:\s*(['"])((?:[^\\]|\\.){2,}?)\1/g

export const DATEN_GRENZE = { 'src/renderer': 0, 'src/mobile': 0, 'src/viewer': 0, 'src/strom': 0, 'src/ar': 0 }

/** Die Zeichenketten-Werte von `const NAME … = { … }` in `quelle`. */
export const mapWerte = (quelle, name) => {
  // Auch die LISTE (`const QUADRANT_NAME = ['oben links', …]`), nicht nur
  // die Map — ein `*_NAME[q]` liest sich gleich, egal welche Klammer.
  const liste = quelle.search(new RegExp(`\\bconst\\s+${name}\\b[^=]*=\\s*\\[`))
  if (liste !== -1) {
    const auf = quelle.indexOf('[', quelle.indexOf('=', liste))
    const zu = quelle.indexOf(']', auf)
    return [...quelle.slice(auf, zu).matchAll(KOPF_WERT)].map((m) => m[2])
  }
  const start = quelle.search(new RegExp(`\\bconst\\s+${name}\\b[^=]*=\\s*\\{`))
  if (start === -1) return []
  const auf = quelle.indexOf('{', quelle.indexOf('=', start))
  let tiefe = 0
  let ende = auf
  for (; ende < quelle.length; ende += 1) {
    if (quelle[ende] === '{') tiefe += 1
    else if (quelle[ende] === '}' && --tiefe === 0) break
  }
  return [...quelle.slice(auf, ende).matchAll(MAP_WERT)].map((m) => m[2])
}

/** Loest `name` ueber einen relativen Import auf und liest die Map dort. */
export const importierteMapWerte = (quelle, datei, name) => {
  for (const m of quelle.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"](\.[^'"]+)['"]/g)) {
    const teile = m[1].split(',').map((x) => x.trim().split(/\s+as\s+/))
    const treffer = teile.find((t) => (t[1] ?? t[0]) === name)
    if (!treffer) continue
    const basis = join(dirname(datei), m[2]).replace(/\.js$/, '')
    for (const kandidat of [basis, `${basis}.ts`, `${basis}.tsx`, join(basis, 'index.ts')]) {
      try {
        if (!statSync(kandidat).isFile()) continue
      } catch {
        continue
      }
      return mapWerte(ohneKommentare(readFileSync(kandidat, 'utf8')), treffer[0])
    }
  }
  return []
}

export const messeDatenBeschriftungen = (wurzel, quellsprache) => {
  const ziel = quellsprache === 'de' ? 'en' : 'de'
  const funde = []
  for (const datei of dateien(wurzel)) {
    const rel = relative(wurzel, datei).split(sep).join('/')
    if (rel.includes('i18n') || rel.includes('__tests__') || rel.includes('.test.')) continue
    if (rel.startsWith('vendor/')) continue
    const quelle = ohneKommentare(readFileSync(datei, 'utf8'))
    const texte = [...quelle.matchAll(DATEN_BESCHRIFTUNG)].map((m) => m[2])
    texte.push(...[...quelle.matchAll(NAME_NEBEN_KEY)].map((m) => m[4]))
    const maps = new Set([...quelle.matchAll(MAP_ALS_FALLBACK)].map((m) => m[1]))
    for (const name of maps) {
      const hier = mapWerte(quelle, name)
      texte.push(...(hier.length > 0 ? hier : importierteMapWerte(quelle, datei, name)))
    }
    for (const text of texte) {
      if (klassifiziere(text) === ziel) funde.push({ datei: rel, text: text.slice(0, 100) })
    }
  }
  return funde
}

/**
 * Beschriftungen, die OHNE t() auf den Bildschirm oder in eine Datei gehen.
 *
 * Gefunden am 2026-10-21 (Einstellungen-Durchgang): `NACHWEIS_ART_LABEL`
 * stand als `{NACHWEIS_ART_LABEL[a]}` im JSX, die CSV-Kopfzeile des
 * Nachweis-Deckblatts als `headers: ['Art', 'Bezeichnung', …]`. Beides sah
 * keine der Messungen oben: die Fallback-Messung kennt nur t()-Aufrufe,
 * MAP_ALS_FALLBACK nur Maps INNERHALB eines t().
 *
 * Zwei Formen: jede indizierte Map mit Namen `*_LABEL(S)` und jede
 * `headers: [...]`/`spalten([...])`-Liste. Die erste Messung fand 419
 * Altfaelle; sie liefen ueber eine sinkende Grenze ab (#1128) und sind
 * abgebaut. Seitdem gilt dasselbe wie bei der Daten-Messung: null.
 */
export const messeOhneT = (wurzel, quellsprache) => {
  const ziel = quellsprache === 'de' ? 'en' : 'de'
  const funde = []
  for (const datei of dateien(wurzel)) {
    const rel = relative(wurzel, datei).split(sep).join('/')
    if (rel.includes('i18n') || rel.includes('__tests__') || rel.includes('.test.')) continue
    if (rel.startsWith('vendor/')) continue
    const quelle = ohneKommentare(readFileSync(datei, 'utf8'))
    const texte = []
    for (const k of quelle.matchAll(KOPFZEILE)) {
      texte.push(...[...k[1].matchAll(KOPF_WERT)].map((m) => m[2]))
    }
    for (const name of new Set([...quelle.matchAll(LABEL_MAP_ZUGRIFF)].map((m) => m[1]))) {
      const hier = mapWerte(quelle, name)
      texte.push(...(hier.length > 0 ? hier : importierteMapWerte(quelle, datei, name)))
    }
    for (const text of new Set(texte)) {
      if (klassifiziere(text) === ziel) funde.push({ datei: rel, text: text.slice(0, 100) })
    }
  }
  return funde
}

/**
 * Befund- und Begruendungstexte als Literal (#1142).
 *
 * `text: 'Kabel ohne Laenge'` in einem Befund ging an keinem t() vorbei,
 * weil es keins gab: der Satz stand fertig im Datenobjekt und wurde so
 * angezeigt und exportiert. Gemessen werden die Felder `text`, `reason`,
 * `detail`, `message` und `grund`, deren Wert ein Literal ist (auch ein mit
 * `+` verketteter oder ein Backtick-Satz). Die Quelle gehoert in `satz(key,
 * 'English', werte)` (lib/satz.ts): Bildschirm ueber t(), Blatt kanonisch.
 */
const BEFUND_FELD = /\b(?:text|reason|detail|message|grund|position)\s*:\s*((?:(['"`])(?:[^\\]|\\.)*?\2\s*\+?\s*)+)/g
const LITERAL = /(['"`])((?:[^\\]|\\.)*?)\1/g

// Zwei Formen, die das Feld-Muster nicht sah (#1142, Reste):
//  - der Rueckfall-Satz hinter `??` oder in einem Ternary-Zweig
//    (`r.reason ?? 'Ohne Katalog-Typ …'`, `n > 0 ? `Stammt aus …` : ''`) —
//    gemessen nur in reinen Modulen, nicht in Komponenten;
//  - Begruendungs-Maps mit Namen `*_DOCUMENTS`, `*_REASONS` oder `*_GRUENDE`
//    (`UNJUDGEABLE_DOCUMENTS`).
const RUECKFALL = /(?:\?\?|\?)\s*(?:\n\s*)?((?:(['"`])(?:[^\\\n]|\\.)*?\2\s*\+?\s*)+)/g
// 2026-10-22 (#C): der ELSE-Zweig eines Ternary (`? 'nichts ausgegeben' :
// 'alle aktuell'`) und das Literal in `parts.push(`${n} überholt`)` — die
// beiden Formen, in denen die Kurzfassungen von planDiff/documentLog/
// changeImpact fertigen deutschen Text bauten. `aufrufSaetze` verlangt drei
// Woerter, `${n} überholt` hat nach dem Platzhalter nur eines.
const SONST_ZWEIG = /\?\s*(['"`])(?:[^\\\n]|\\.)*?\1\s*:\s*(?:\n\s*)?(['"`])((?:[^\\\n]|\\.)*?)\2/g
const PUSH_LITERAL = /\.push\(\s*(['"`])((?:[^\\\n]|\\.)*?)\1\s*\)/g
const BEGRUENDUNGS_MAP = /\bconst\s+([A-Z][A-Z0-9_]*_(?:DOCUMENTS|REASONS?|GRUENDE))\b/g

// Dritte Form (#1142, letzte Runde): der Satz direkt als ARGUMENT eines
// Aufrufs — `ende('Der Weg läuft in sich zurück')`, `befundVon(x, 'Gerät
// steht nicht mehr im Rack')`. Weder Feld noch Rueckfall, also unsichtbar.
// Schmal gehalten, damit Katalog- und Lexikon-Daten (Objekt-Literale, keine
// Argumente) nicht mitzaehlen: nur reine Module, nur ein Literal direkt
// hinter `(` oder `,` und direkt vor `,`/`)`, nur Saetze (mindestens drei
// Woerter). Die Rueckfall-Stelle der Uebersetzer (`t('k', 'Text')`) ist die
// erlaubte Form und zaehlt nicht.
const UEBERSETZER = new Set(['t', 'tr', 'translate', 'kanonisch', 'satz'])
const EIN_LITERAL = /(['"`])((?:[^\\\n]|\\.)*?)\1/g

/** Satz-Literale, die direkt als Argument eines Aufrufs stehen. */
export const aufrufSaetze = (quelle) => {
  const funde = []
  for (const m of quelle.matchAll(EIN_LITERAL)) {
    const vor = quelle.slice(0, m.index).trimEnd()
    const nach = quelle.slice(m.index + m[0].length).trimStart()
    if (!/[(,]$/.test(vor) || !/^[,)]/.test(nach)) continue
    // Die oeffnende Klammer des Aufrufs suchen und den Namen davor lesen.
    let tiefe = 0
    let i = vor.length - 1
    for (; i >= 0; i -= 1) {
      const c = vor[i]
      if (c === ')' || c === ']' || c === '}') tiefe += 1
      else if (c === '(' || c === '[' || c === '{') {
        if (tiefe === 0) break
        tiefe -= 1
      }
    }
    if (i < 0 || vor[i] !== '(') continue
    const name = /([A-Za-z_$][\w$]*)\s*$/.exec(vor.slice(0, i))?.[1]
    if (!name || UEBERSETZER.has(name)) continue
    // Konsole: Entwickler-Ausgabe, keine Oberflaeche.
    if (/console\.\s*$/.test(vor.slice(0, i - name.length))) continue
    const text = m[2].replace(/\$\{[^}]*\}/g, ' ')
    if (text.trim().split(/\s+/).length < 3) continue
    funde.push(text)
  }
  return funde
}


export const messeBefundtexte = (wurzel, quellsprache) => {
  const ziel = quellsprache === 'de' ? 'en' : 'de'
  const funde = []
  for (const datei of dateien(wurzel)) {
    const rel = relative(wurzel, datei).split(sep).join('/')
    if (rel.includes('i18n') || rel.includes('__tests__') || rel.includes('.test.')) continue
    if (rel.startsWith('vendor/') || rel.endsWith('kanonischDe.ts')) continue
    const quelle = ohneKommentare(readFileSync(datei, 'utf8'))
    const rein = /^(?:lib|types|lager\/lib|lager\/types)\//.test(rel) && !/De\.ts$/.test(rel)
    if (rein) {
      for (const m of [...quelle.matchAll(SONST_ZWEIG)].map((x) => [x[0], `'${x[3]}'`])
        .concat([...quelle.matchAll(PUSH_LITERAL)].map((x) => [x[0], `'${x[2]}'`]))) {
        const text = m[1].slice(1, -1).replace(/\$\{[^}]*\}/g, ' ')
        if (/^[a-z0-9-]+$/.test(text)) continue
        if (klassifiziere(text) === ziel) funde.push({ datei: rel, text: text.slice(0, 100) })
      }
      for (const m of quelle.matchAll(RUECKFALL)) {
        const text = [...m[1].matchAll(LITERAL)].map((l) => l[2]).join('').replace(/\$\{[^}]*\}/g, ' ')
        // Kennungen (`'ohne-kabel'`) sind keine Saetze.
        if (/^[a-z0-9-]+$/.test(text)) continue
        if (klassifiziere(text) === ziel) funde.push({ datei: rel, text: text.slice(0, 100) })
      }
      // Kataloge und Kategorie-Schemata sind Geraete-DATEN (Portnamen wie
      // „Port 9 (1G, ohne PoE)") mit eigenem Waechter, keine Saetze.
      const daten = /Catalog\.ts$|categorySchemas\.ts$/.test(rel)
      for (const text of daten ? [] : aufrufSaetze(quelle)) {
        if (klassifiziere(text) === ziel) funde.push({ datei: rel, text: `(Aufruf) ${text.slice(0, 90)}` })
      }
    }
    for (const m of quelle.matchAll(BEGRUENDUNGS_MAP)) {
      for (const text of mapWerte(quelle, m[1])) {
        if (klassifiziere(text) === ziel) funde.push({ datei: rel, text: text.slice(0, 100) })
      }
    }
    for (const m of quelle.matchAll(BEFUND_FELD)) {
      const text = [...m[1].matchAll(LITERAL)].map((l) => l[2]).join('').replace(/\$\{[^}]*\}/g, ' ')
      if (klassifiziere(text) === ziel) funde.push({ datei: rel, text: text.slice(0, 100) })
    }
  }
  return funde
}

// ── Das Woerterbuch gegen die Quelle (2026-10-22, #C) ─────────────────────
//
// Alles oben misst die QUELLE. Ob die Uebersetzung sie traegt, sah keiner der
// Laeufe — und genau dort lagen drei Fehler, die gruen durchgingen:
//   - `'rentman.import.shown': '{visible} of {total} shown'` im de-Woerterbuch:
//     ein Eintrag, der die englische Zeile woertlich kopiert. Die deutsche
//     Oberflaeche zeigte „15 of 15 shown", „14 selected", „Categories:".
//   - `'cred.body.many': 'Einträge tragen …'`: der Platzhalter `{n}` der
//     Quelle fehlte; die Rueckfrage nannte keine Zahl mehr.
//   - Schluessel ganz ohne Eintrag (die Vorlagen-Namen): dann steht die
//     englische Quelle in der deutschen Oberflaeche.
//
// Geprueft wird nur dort, wo ein Desktop-Woerterbuch liegt (`lib/i18n/de.ts`
// unter der Wurzel); Mobile und Viewer haben ihr eigenes kleines.
//
// Eine woertliche Kopie ist nur dann ein Befund, wenn die Zeile ein
// kleingeschriebenes Wort ab vier Buchstaben traegt — „PDF", „FOH",
// „Rentman API" sind in beiden Sprachen dasselbe. Was trotzdem gleich
// lautet, steht unten mit Schluessel in GLEICHLAUTEND.
export const GLEICHLAUTEND = new Set([
  'common.optional', 'collab.optional', 'greengo.system.descriptionPlaceholder',
  'canvas.hubSwitch.byPlaceholder', 'netbox.import.rack', 'inventory.checkout.show',
  'canvas.cableMenu.global', 'bericht.scopeGlobal', 'delivery.enc.videoBitrate',
  'delivery.enc.audioBitrate', 'addrTpl.keyPh', 'patchList.labelCsv.brother',
  'props.greengoLive.summaryLive', 'props.greengoLive.title', 'steuerung.teil.greengo', 'eq.field.shortNameAutoBtn',
  'opt.iconPlaceholder', 'power.auto', 'export.pdf.rendering', 'fallback.field.offline',
  'scopes.type.wfRgb',
])

const DICT_EINTRAG = /^\s*(['"])([^'"]+)\1:\s*(?:\n\s*)?(['"])((?:[^\\]|\\.)*?)\3,?\s*$/gm
const platzhalter = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(',')

export const messeWoerterbuch = (wurzel) => {
  const dictDatei = join(wurzel, 'lib', 'i18n', 'de.ts')
  try {
    statSync(dictDatei)
  } catch {
    return null
  }
  // de.ts breitet KANONISCH_DE (und darin BEFUNDE_DE) aus — beide gehoeren dazu.
  const quellen = [dictDatei, ...dateien(join(wurzel, 'lib')).filter((d) => /De\.ts$/.test(d))]
  const dict = new Map()
  for (const d of quellen) {
    for (const m of ohneKommentare(readFileSync(d, 'utf8')).matchAll(DICT_EINTRAG)) dict.set(m[2], m[4])
  }
  const funde = []
  const gesehen = new Set()
  for (const datei of dateien(wurzel)) {
    const rel = relative(wurzel, datei).split(sep).join('/')
    if (rel.includes('i18n') || rel.includes('__tests__') || rel.includes('.test.')) continue
    if (rel.startsWith('vendor/')) continue
    for (const m of ohneKommentare(readFileSync(datei, 'utf8')).matchAll(fallbackMuster())) {
      const key = /\(\s*(?:[A-Za-z]+\s*,\s*)?(['"])([^'"]+)\1/.exec(m[0])[2]
      const en = m[3]
      if (gesehen.has(key)) continue
      gesehen.add(key)
      const de = dict.get(key)
      if (de === undefined) {
        if (/[a-z]/.test(en.replace(/\{\w+\}/g, ''))) funde.push({ datei: rel, text: `fehlt: ${key} — ${en.slice(0, 70)}` })
        continue
      }
      if (platzhalter(de) !== platzhalter(en)) {
        funde.push({ datei: rel, text: `Platzhalter: ${key} — en {${platzhalter(en)}}, de {${platzhalter(de)}}` })
        continue
      }
      if (de === en && !GLEICHLAUTEND.has(key) && /(^|[^A-Za-z])[a-z]{4,}/.test(en.replace(/\{\w+\}/g, ''))) {
        funde.push({ datei: rel, text: `Kopie: ${key} — ${en.slice(0, 70)}` })
      }
    }
  }
  return funde
}

if (process.argv[1] && process.argv[1].endsWith('quellsprache.mjs')) {
  const [, , wurzel, sprache] = process.argv
  if (!wurzel || !sprache) {
    console.error('Aufruf: node scripts/quellsprache.mjs <wurzel> <de|en>')
    process.exit(2)
  }
  const messung = messeQuellsprache(wurzel)
  const falsch = abweichungen(messung, sprache)
  console.log(
    `${wurzel}: ${messung.de} deutsch, ${messung.en} englisch, ${messung.unklar} ohne Merkmal`,
  )
  for (const s of falsch) console.log(`  ${s.sprache.toUpperCase()} ${s.datei}: ${s.text}`)
  if (falsch.length > 0) {
    console.error(
      `\n${falsch.length} Fallback(s) nicht in der Quellsprache „${sprache}". ` +
        'Entweder die Zeile uebersetzen oder — wenn die Quellsprache wirklich ' +
        'wechseln soll — die Deklaration in package.json UND CLAUDE.md aendern.',
    )
    process.exit(1)
  }

  // ── Die Gegenprobe zum Messwerkzeug selbst — an fester Probe, nicht am Repo.
  //
  // WARUM NICHT AM REPO. Der naheliegende Weg waere eine Untergrenze auf der
  // Zahl der gefundenen Texte („mindestens N"). Der Wert davon faellt aber
  // genau dann, wenn die Arbeit gelingt: je mehr gewickelt ist, desto weniger
  // ungewickelter Text bleibt uebrig. Eine solche Schwelle muesste bei jedem
  // Fortschritt nachgezogen werden und waere nach dem zweiten Nachziehen nur
  // noch Zierrat.
  //
  // Die Probe dagegen ist unabhaengig von der Repo-Groesse und haelt genau die
  // Fehlformen fest, die diesen Zaehler Zeit gekostet haben: der Kommentar als
  // Literal, das Vergleichs-`>` als Tag-Ende, die Rueckfrage im Backtick. Ohne
  // sie waere ein kaputtes Muster die gefaehrlichste Art gruen: es findet
  // nichts, und Nichts sieht hier aus wie ein Ergebnis.
  const PROBE = [
    '<button title="Delete this cable">',
    '<span>Not connected yet</span>',
    'window.confirm(`Delete "${name}" and its ${n} shots?`)',
    // Die eigenen Dialoge — die einzigen, die es hier noch gibt.
    "await promptDialog('New connector type, e.g. Speakon NL4:')",
    "await infoDialog('Beyond the rental plan', { body: 'More cables built than booked.' })",
    // Die beiden Kommentar-Zeilen tragen mit Absicht Muster, die OHNE den
    // Kommentarfilter treffen wuerden — eine ohne waere wirkungslos: was kein
    // `>` und kein `title=` enthaelt, findet der Zaehler ohnehin nicht, und die
    // Probe belegte dann nichts.
    '// title="Legacy tooltip, no longer shown"',
    '/* <b>Old markup left in a comment</b> */',
    'if (a.length > 2) return b < c',
    'const n = a>b ? 1 : 2; const m = c<d',
    "t('cable.remove', 'Delete this cable')",
    // ── Die drei Formen mit geschweifter Klammer (2026-09-10) ─────────────
    //
    // Sie sind der Grund, warum `JSX_TEXT` keine `{}` mehr ausschliesst, und
    // ohne sie in der Probe faellt genau diese Haerte beim naechsten
    // Aufraeumen still wieder heraus.
    '<span>Front {draft.depthMm} mm rear</span>',
    '<span>{`with ${n} of them`}</span>',
    '<div>Sentence before the brace\n{!bridge && (\n<span>x</span>)}</div>',
    // Das Fragment ist auch ein Tag — `<>` war bis 2026-09-10 ausgeschlossen.
    '<>Inside a bare fragment<code>x</code></>',
    // Die HTML-Entitaet. `&amp;` traegt ein SEMIKOLON, und ein Semikolon hielt
    // `NACH_CODE` fuer Quelltext — der ganze Satz fiel heraus, nicht nur das
    // Zeichen (2026-09-10, gefunden im light-planner).
    '<span>Plan &amp; export as PDF</span>',
  ].join('\n')

  // Sortiert verglichen: in welcher Reihenfolge Attribute, Rueckfragen und
  // Textknoten herausfallen, ist eine Eigenschaft der Schleifen und keine
  // Zusicherung — ein Waechter, der bei einer umgestellten Schleife anschlaegt,
  // meldet Fehlalarme.
  const gefunden = sichtbareTexte(PROBE, true).slice().sort()
  const erwartet = [
    'Delete "${name}" and its ${n} shots?',
    'Delete this cable',
    'Not connected yet',
    'Front mm rear',
    'with ${n} of them',
    'Sentence before the brace',
    'Inside a bare fragment',
    'Plan export as PDF',
    'New connector type, e.g. Speakon NL4:',
    'Beyond the rental plan',
    'More cables built than booked.',
  ].sort()
  if (gefunden.length !== erwartet.length || erwartet.some((e, i) => gefunden[i] !== e)) {
    console.error(
      '\nDie Probe des Sprachmix-Musters schlaegt fehl.\n' +
        `  erwartet: ${JSON.stringify(erwartet)}\n` +
        `  gefunden: ${JSON.stringify(gefunden)}\n` +
        'Das Muster findet entweder echte Beschriftungen nicht mehr oder wieder ' +
        'Kommentare und Quelltext. Beides macht die Zahl unten wertlos.',
    )
    process.exit(1)
  }

  const daten = messeDatenBeschriftungen(wurzel, sprache)
  const datenGrenze = DATEN_GRENZE[wurzel.replace(/\/+$/, '')] ?? 0
  console.log(`Daten-Beschriftungen: ${daten.length} in der anderen Sprache (Grenze ${datenGrenze}).`)
  if (daten.length !== datenGrenze) {
    for (const f of daten) console.error(`  ${f.datei}: ${f.text}`)
    console.error(
      daten.length > datenGrenze
        ? `\n${daten.length - datenGrenze} mehr als erlaubt: label/description in der Quellsprache schreiben, Uebersetzung ins Woerterbuch.`
        : `\nDATEN_GRENZE fuer ${wurzel} auf ${daten.length} senken.`,
    )
    process.exit(1)
  }

  const ohneT = messeOhneT(wurzel, sprache)
  console.log(`Ohne t(): ${ohneT.length} Beschriftung(en) in der anderen Sprache.`)
  if (ohneT.length > 0) {
    for (const f of ohneT) console.error(`  ${f.datei}: ${f.text}`)
    console.error('\nMap-Werte/Kopfzeilen englisch schreiben; UI ueber t()/tr(), Blaetter ueber kanonisch()/spalten().')
    process.exit(1)
  }

  const befunde = messeBefundtexte(wurzel, sprache)
  console.log(`Befundtexte: ${befunde.length} in der anderen Sprache.`)
  if (befunde.length > 0) {
    for (const f of befunde) console.error(`  ${f.datei}: ${f.text}`)
    console.error("\nBefundtexte ueber satz(key, 'English', werte) schreiben.")
    process.exit(1)
  }

  const woerterbuch = messeWoerterbuch(wurzel)
  if (woerterbuch) {
    console.log(`Woerterbuch: ${woerterbuch.length} Luecke(n) gegen die Quelle.`)
    if (woerterbuch.length > 0) {
      for (const f of woerterbuch) console.error(`  ${f.datei}: ${f.text}`)
      console.error('\nIn lib/i18n/de.ts eintragen bzw. uebersetzen; gleichlautend nur mit Eintrag in GLEICHLAUTEND.')
      process.exit(1)
    }
  }

  const { funde: mix, gesehen } = messeSprachmix(wurzel, sprache)
  console.log(
    `Sprachmix: ${mix.length} ungewickelte Zeichenkette(n) in der anderen Sprache ` +
      `(Grenze ${MIX_GRENZE}, ${gesehen} sichtbare Texte geprueft).`,
  )
  if (mix.length > MIX_GRENZE) {
    console.error(`\n${mix.length - MIX_GRENZE} mehr als erlaubt:`)
    for (const f of mix.slice(0, 40)) console.error(`  ${f.datei}: ${f.text}`)
    if (mix.length > 40) console.error(`  … und ${mix.length - 40} weitere`)
    console.error(
      '\nEntweder wickeln und uebersetzen — oder, wenn es wirklich so bleiben ' +
        'soll, MIX_GRENZE mit Begruendung anheben. Das Anheben ist die Ausnahme; ' +
        'das Senken ist der Normalfall.',
    )
    process.exit(1)
  }
  if (mix.length < MIX_GRENZE) {
    console.error(
      `\nDie Grenze steht auf ${MIX_GRENZE}, gemessen sind ${mix.length}. ` +
        'MIX_GRENZE auf den neuen Wert setzen — eine Grenze ueber dem Ist deckt ' +
        'ab morgen wieder Zuwachs.',
    )
    process.exit(1)
  }
}
