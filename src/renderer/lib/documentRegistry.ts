/**
 * Welche Dokumente einen Stand haben — und wie er berechnet wird.
 *
 * ADR-004, Inkrement 2. Der Stempel auf einem Blatt ist nur die halbe Antwort;
 * die andere Hälfte ist, denselben Stand *heute* ausrechnen zu können. Diese
 * Datei hält beide Enden zusammen: der Schlüssel ist derselbe Bezeichner, der im
 * Dateinamen steht (`pull-liste`, `kabel-schedule` …), und der Wert ist genau
 * die Ableitung, aus der das Dokument gebaut wurde.
 *
 * Getrennt von `documentStamp`, weil die Ableitungen ihrerseits den Stempel
 * importieren — hier laufen sie zusammen, dort nicht.
 */
import type { CablePlannerProject } from '../types/project'
import { satz, type Satz } from './satz'
import { documentFingerprint, planFingerprint } from './documentStamp'
import {
  pullListTable,
  terminationListTable,
  cableScheduleTable,
} from './installerLists'
import { assetRegisterTable } from './assetRegister'
import { handoverTable } from './handoverPackage'
import { deliveryTableForProject } from './deliveryParity'
import { runOfShowSheetForProject } from './encoderFeasibility'
import { tallyMapTableForProject } from './tallyMap'
import { preShowTallyTable } from './tallyPosition'
import { mvSheetTable, multiViewersOf, sourceNamesFromTallyRows } from './mvSheet'
import { buildTallyMap } from './tallyMap'
import { deliveryPathTable } from './deliveryPath'
import { buildPtpPlan, ptpTable } from './ptpPlan'
import { crewSheetTableForProject } from './crewNetworkSheet'
import { spectrumTableForProject } from './spectrumPlan'
import { multicastTableForProject } from './multicastPlan'
import { handoverManifestTableForProject } from './postHandover'
import { fallbackTable } from './fallbackPlan'
import { eventMetadataTable } from './eventMetadata'
import { transmissionRecordTable } from './transmissionRecord'
import { costComparisonTable } from './costComparison'
import { renameSetTable } from './namingScheme'
import { signalwegeTable } from './signalwegListe'
import { hausStreckenTable } from './hausStrecken'
import { durchgaengeTable, trassenplanStandTable } from './trassenplan'
import { glasfaserTable } from './glasfaser'
import { abnahmeStandTable, maengelTable } from './abnahme'
import { wartungsplanTable } from './wartungsplan'
import { packlisteZoneTable } from './packlisteZone'
import { konfigVorgabenTable } from './konfigVorgaben'
import { steckbriefStandTable } from './steckbrief'
import { bedienUebersichtStandTable } from './bedienUebersicht'
import { anhaengeTable } from './anhaenge'
import { fotoBerichtTable } from './fotoBericht'
import { regieBlattForProject } from './ablaufPruefung'
import { kameraPositionsblattStandTable } from './kameraPositionsblatt'
import type { CsvTable } from './csv'

const ofTable =
  (derive: (project: CablePlannerProject) => CsvTable) =>
  (project: CablePlannerProject): string => {
    const table = derive(project)
    return documentFingerprint(table.headers, table.rows)
  }

/**
 * Dokument-Bezeichner → aktueller Stand.
 *
 * **`kabel-bom` fehlt hier bewusst.** Sein Inhalt hängt vom Reserve-Aufschlag ab,
 * den der Nutzer beim Export einstellt, und dieser Prozentsatz steht nicht im
 * Stempel. Ohne ihn liesse sich der Stand nicht reproduzieren — und ein
 * Vergleich gegen einen anders gerechneten Wert würde jedes Blatt als veraltet
 * ausweisen. Ein `unknown` ist die ehrlichere Antwort; siehe `docStandStatus`.
 */
export const DOCUMENT_STANDS: Record<string, (project: CablePlannerProject) => string> = {
  plan: planFingerprint,
  'pull-liste': ofTable(pullListTable),
  'termination-liste': ofTable(terminationListTable),
  'kabel-schedule': ofTable(cableScheduleTable),
  'asset-register': ofTable(assetRegisterTable),
  uebergabe: ofTable(handoverTable),
  // Initiative 9 — die Ausspielung. Reproduzierbar, weil ihr Inhalt allein aus
  // `project.deliveryDestinations` folgt: keine Nutzer-Einstellung beim Export
  // (anders als `kabel-bom` mit seinem Reserve-Aufschlag) und keine Sprache
  // (die Tabelle traegt kanonisches Deutsch, siehe `deliveryIssueText`).
  ausspielung: ofTable(deliveryTableForProject),
  // Bedarf 33 — das Ablaufblatt fuer den Showtag. Aus demselben Grund
  // reproduzierbar wie `ausspielung`: sein Inhalt folgt allein aus
  // `project.deliveryDestinations`, es traegt keine Nutzer-Einstellung und
  // kanonisches Deutsch. Der Stream-Key steht darauf als Verweis, nicht als
  // Wert -- der Fingerabdruck misst also nichts Geheimes.
  ablaufblatt: ofTable(runOfShowSheetForProject),
  // Bedarf 26 — die Tally-Karte. Der Bedarf nennt sie als erstes unter den
  // Blaettern, die bei einer spaeten Aenderung vergessen werden („multiviewer
  // window, comms position, TALLY, truck plan, check-in list"), und sie war
  // fuer die Impact-Liste unsichtbar. Reproduzierbar, weil `buildTallyMap`
  // allein aus `equipment`, `cables` und `sourceIdentities` ableitet: keine
  // Nutzer-Einstellung, keine Sprache.
  'tally-karte': ofTable(tallyMapTableForProject),
  // Bedarf 105 — die Vor-Show-Liste. Der Bedarf verlangt sie woertlich als
  // Teil der „pre-show checklist", und ein Blatt ohne Stand kaeme ohne Datum
  // aus dem Drucker — genau der Zustand, den ADR-004 abgeschafft hat.
  // Reproduzierbar, weil `preShowTallyTable` allein aus `sourceIdentities`
  // und `tallyPositions` ableitet: keine Nutzer-Einstellung beim Export,
  // keine Sprache (die Zellen tragen kanonisches Deutsch aus
  // `TALLY_*_LABEL`), kein Zufall — die Zeitstempel stehen in den Daten und
  // werden nicht beim Bauen genommen.
  // Bedarf 125 — das Multiviewer-Bild als Blatt. Reproduzierbar, weil es
  // allein aus `atemMvConfig` und derselben Tally-Aufloesung folgt: keine
  // Nutzer-Einstellung beim Export, keine Sprache, kein Live-Zustand des
  // Mischers (der waere eine Beobachtung und wuerde jeden Vergleich brechen).
  'mv-bild': (project) => {
    const namen = sourceNamesFromTallyRows(
      buildTallyMap({
        equipment: project.equipment,
        cables: project.cables,
        sourceIdentities: project.sourceIdentities,
      }).rows,
    )
    const rows: string[] = []
    for (const device of project.equipment) {
      const mvs = multiViewersOf(device)
      if (mvs.length === 0) continue
      const table = mvSheetTable(device.name, mvs, namen)
      rows.push(documentFingerprint(table.headers, table.rows))
    }
    return documentFingerprint(['mv'], rows.map((r) => [r]))
  },
  'tally-vorshow': (project) =>
    ofTable(() => preShowTallyTable(project.sourceIdentities ?? [], project.tallyPositions ?? []))(
      project,
    ),
  // Bedarf 32 — der Ausspielweg. Reproduzierbar, weil `buildDeliveryChains`
  // allein aus `deliveryDestinations`, `equipment` und `cables` ableitet:
  // keine Nutzer-Einstellung beim Export, keine Sprache (die Befundtexte sind
  // kanonisches Deutsch, siehe `chainFindingText`) und kein Zufall.
  ausspielweg: ofTable(deliveryPathTable),
  // Bedarf 73 — der Zeit-Plan. Reproduzierbar aus demselben Grund: er folgt
  // allein aus den PTP-Feldern der Schnittstellen und den Standards an den
  // Kabeln. Die BEFUNDE stehen bewusst nicht in der Tabelle — sie tragen
  // Fliesstext, und ein Blatt, dessen Stand sich mit jeder Umformulierung
  // aendert, meldete jedes gedruckte Exemplar als veraltet.
  'ptp-plan': (project) =>
    ofTable(() => ptpTable(buildPtpPlan(project.equipment, project.cables)))(project),
  // Bedarf 77 — das Netz-Merkblatt fuer die Crew. Es IST ein Dokument und
  // keine Nachricht, und der Unterschied ist genau dieser Eintrag: ein Blatt
  // mit Bezeichner und Stand laesst sich mit „gilt das noch?" pruefen
  // (Bedarf 27), eine WhatsApp-Nachricht nicht.
  'crew-netz': ofTable(crewSheetTableForProject),
  // Bedarf 95 — alles, was funkt, in einem Blatt. Reproduzierbar: der Inhalt
  // folgt allein aus dem Rig-Plan, den drahtlosen Kabeln und den
  // Intercom-Zuordnungen. Die BEFUNDE stehen nicht drin -- sie tragen
  // Fliesstext aus `computeRfConflicts`.
  'spektrum-plan': ofTable(spectrumTableForProject),
  // Bedarf 72 — der Multicast-Adressplan. Reproduzierbar: die Fluesse folgen
  // aus dem Kabelgraph, die Adressen stehen im Projekt. Die BEFUNDE stehen
  // nicht in der Tabelle -- sie tragen Fliesstext, und ein Blatt, dessen Stand
  // sich mit jeder Umformulierung aendert, meldete jedes gedruckte Exemplar
  // als veraltet.
  'multicast-plan': ofTable(multicastTableForProject),
  // Bedarf 62 — die Uebergabe an die Post. Reproduzierbar, weil das Manifest
  // allein aus `sourceIdentities`, `equipment` und `cables` folgt: keine
  // Nutzer-Einstellung beim Export, keine Sprache (die Zellen tragen
  // kanonisches Deutsch aus `recordText` und `PREFIX_BASIS_LABEL`) und keine
  // Uhr — das Karten-Praefix kommt aus der Rolle und nicht aus dem Drehtag.
  'post-uebergabe': ofTable(handoverManifestTableForProject),
  // Bedarf 89 — das Sicherheitsnetz als Blatt mit Stand. Reproduzierbar: der
  // Inhalt folgt allein aus den Regeln und den Zielen. Die BEFUNDE stehen
  // nicht drin -- sie tragen Fliesstext.
  'ausweich-plan': ofTable(fallbackTable),
  // Bedarf 88 — die Veranstaltungsangaben als Blatt zum Abtippen.
  // Reproduzierbar: der Inhalt folgt allein aus `eventMetadata` und
  // `deliveryDestinations`, keine Nutzer-Einstellung beim Export und keine
  // Sprache (die Ersatztexte sind kanonisches Deutsch, siehe `NO_TITLE` &
  // Co. in `eventMetadata.ts`). Die BEFUNDE stehen nicht in der Tabelle --
  // sie tragen Fliesstext, und ein Blatt, dessen Stand sich mit jeder
  // Umformulierung aendert, meldete jedes gedruckte Exemplar als veraltet.
  'event-metadaten': ofTable(eventMetadataTable),
  // Bedarf 87 — der Sendebericht. Reproduzierbar: der Inhalt folgt allein aus
  // `transmissionRecord` und den Ziel-Namen, keine Nutzer-Einstellung beim
  // Export und keine Sprache. Die BEFUNDE stehen nicht in der Tabelle -- sie
  // tragen Fliesstext. Die ZUSAMMENFASSUNG steht ebenfalls nicht drin: sie ist
  // Fliesstext eines Menschen, und ein umformulierter Satz duerfte nicht jedes
  // gedruckte Exemplar als veraltet melden.
  sendebericht: ofTable(transmissionRecordTable),
  // Bedarf 79 — der Kostenvergleich. Reproduzierbar: sein Inhalt folgt allein
  // aus `costPlan` und den Namen der verankerten Objekte. Keine
  // Nutzer-Einstellung beim Export, keine Sprache, keine Uhr. Die BEFUNDE
  // stehen nicht in der Tabelle -- sie tragen Fliesstext.
  'kosten-vergleich': ofTable(costComparisonTable),
  // Bedarf 74 — der Umbenennungssatz. Reproduzierbar: er folgt allein aus der
  // Namensregel im Projekt und den Geraeten. Ohne Regel ist er leer, und das
  // ist die wahre Antwort und kein Ausweichen. Die BEFUNDE stehen nicht in der
  // Tabelle -- sie tragen Fliesstext.
  umbenennungssatz: ofTable((p) => renameSetTable(p)),
  // Festinstallation — alle Signalwege mit Etage und Raum je Station, und die
  // Belegung der Hausstrecken Ader fuer Ader. Reproduzierbar, weil beide nur
  // aus Geraeten, Kabeln, Rahmen, Etagen und der Hausauskunft folgen.
  signalwege: ofTable(signalwegeTable),
  hausstrecken: ofTable(hausStreckenTable),
  glasfaser: ofTable(glasfaserTable),
  'glasfaser-diagramm': ofTable(glasfaserTable),
  durchgaenge: ofTable(durchgaengeTable),
  trassenplan: ofTable(trassenplanStandTable),
  // Festinstallation — die Betreiber-Blätter der Übergabe. Jedes führt als
  // Stand genau das, was es druckt (Kopf, Umfang, jede Zeile).
  abnahmeprotokoll: ofTable(abnahmeStandTable),
  maengelliste: ofTable(maengelTable),
  wartungsplan: ofTable(wartungsplanTable),
  // #1463 — ungefiltert; ein Filter ist eine Ansicht, kein anderer Stand.
  'packliste-zone': ofTable((p) => packlisteZoneTable(p)),
  'konfig-vorgaben': ofTable(konfigVorgabenTable),
  steckbrief: ofTable(steckbriefStandTable),
  'bedien-uebersicht': ofTable(bedienUebersichtStandTable),
  // Das Verzeichnis führt, was im PROJEKT steht — nicht, ob die Datei auf
  // diesem Rechner im Ordner liegt. Sonst hinge der Stand am Rechner.
  anhaenge: ofTable(anhaengeTable),
  // #1187 — die Fotos nach Ziel; der Stand traegt alles Gedruckte ausser den Bilddaten.
  fotobericht: ofTable(fotoBerichtTable),
  // #1182 — der Ablauf mit Geraeten, Wegen und Pruefung je Punkt.
  regieblatt: ofTable(regieBlattForProject),
  'kamera-positionen': ofTable(kameraPositionsblattStandTable),
}

/**
 * Dokumente, die es GIBT, deren Stand aber nicht aus dem Plan allein
 * reproduzierbar ist — mit dem Grund im Klartext.
 *
 * Bis Roadmap-Initiative 5 stand diese Kenntnis nur im Kommentar über
 * `DOCUMENT_STANDS`. Ein Kommentar kann eine Impact-Liste nicht warnen: sie
 * hätte `kabel-bom` einfach nicht genannt, und Verschweigen sieht aus wie
 * „unberührt". Als Daten statt als Prosa kann `changeImpact` daraus ein
 * ausdrückliches `unknown` machen.
 *
 * Wer ein Dokument hier einträgt, sagt damit: es ist bekannt UND nicht
 * beurteilbar. Wer es reproduzierbar macht, verschiebt es nach
 * `DOCUMENT_STANDS` — beides gleichzeitig fängt der Guard in
 * `tests/changeImpact.test.ts`.
 */
export const UNJUDGEABLE_DOCUMENTS: Record<string, string> = {
  'kabel-bom':
    'The content depends on the reserve margin the user sets at export; that percentage is not in the stamp.',
  'videohub-labels':
    'There is one label file per Videohub; the register keeps one state per identifier. A shared state would be wrong for the second device.',
  'atem-mv-layout':
    'There is one multiviewer layout per switcher, and the window count is a device setting that is not in the plan.',
  'switch-port-karte':
    'There is one port map per switch; same reason as for the Videohub labels.',
  'stueckliste':
    'The content depends on the warehouse stock, which lives across projects and is not in the plan — the same list gives a different result tomorrow.',
  'job-grundlage':
    'The state depends on the revision list (as-built). The revision comparison builds snapshots without that list — a state from it would report every sheet as superseded although nothing changed.',
  'kunden-uebersicht':
    'Every row names its basis (plan, as-built, reported), and that depends on the revision list. The revision comparison builds snapshots without that list — a state from it would report every sheet as superseded.',
}

/** Die Begruendung als Satz: Bildschirm in der App-Sprache, Blatt kanonisch. */
export const unjudgeableSatz = (docId: string): Satz | undefined =>
  UNJUDGEABLE_DOCUMENTS[docId] !== undefined
    ? satz(`doc.unjudgeable.${docId}`, UNJUDGEABLE_DOCUMENTS[docId])
    : undefined

/** Lesbarer Name eines Dokument-Bezeichners für Meldungen. */
export const DOCUMENT_LABELS: Record<string, string> = {
  plan: 'Plan',
  'pull-liste': 'Pull list',
  'termination-liste': 'Termination list',
  'kabel-schedule': 'Cable schedule',
  'asset-register': 'Asset register',
  uebergabe: 'Handover document',
  'kabel-bom': 'Cable bill of materials',
  ausspielung: 'Delivery',
  ablaufblatt: 'Run of show',
  'tally-karte': 'Tally map',
  'tally-vorshow': 'Tally pre-show list',
  'mv-bild': 'Multiviewer picture',
  ausspielweg: 'Delivery path',
  'ptp-plan': 'Timing plan (PTP)',
  'crew-netz': 'Network sheet (crew)',
  'spektrum-plan': 'Spectrum plan',
  'multicast-plan': 'Multicast address plan',
  'post-uebergabe': 'Post handover',
  'ausweich-plan': 'Fallback plan (safety net)',
  'event-metadaten': 'Event details',
  sendebericht: 'Transmission report',
  'kosten-vergleich': 'Costs: plan vs. actual',
  umbenennungssatz: 'Rename set',
  'kunden-uebersicht': 'Client summary',
  'job-grundlage': 'Handover basis',
  'videohub-labels': 'Videohub labels',
  'atem-mv-layout': 'Multiviewer layout',
  'switch-port-karte': 'Switch port map',
  stueckliste: 'Bill of materials',
  signalwege: 'Signal paths',
  hausstrecken: 'House tie-line allocation',
  glasfaser: 'Fibre runs',
  'glasfaser-diagramm': 'Fibre run diagram',
  durchgaenge: 'Penetrations (fire safety)',
  trassenplan: 'Cable route plan',
  abnahmeprotokoll: 'Acceptance report',
  maengelliste: 'Defect list',
  wartungsplan: 'Maintenance and inspection plan',
  'packliste-zone': 'Packing list by zone',
  'konfig-vorgaben': 'Configuration targets',
  steckbrief: 'Device fact sheet',
  'bedien-uebersicht': 'Operating quick reference',
  anhaenge: 'Attachment index',
  fotobericht: 'Photo documentation',
  regieblatt: 'Run of show for the gallery',
  'kamera-positionen': 'Camera position sheet',
}

/**
 * Der Stand, den `docId` heute hätte — oder `undefined`, wenn dieses Dokument
 * nicht reproduzierbar ist. `undefined` ist kein Fehler, sondern die Aussage
 * „das kann ich nicht ausrechnen"; der Aufrufer macht daraus ein `unknown`
 * statt einer Behauptung.
 */
export const currentStand = (
  docId: string,
  project: CablePlannerProject,
): string | undefined => DOCUMENT_STANDS[docId]?.(project)

/**
 * Sucht einen blossen Fingerabdruck in allen bekannten Dokumenten.
 *
 * Das ist der Rückweg ohne Kamera: auf dem Ausdruck steht `#a1b2c3d4` in der
 * Fussnote, jemand tippt die acht Zeichen ein, und die Antwort lautet „das ist
 * die Pull-Liste, und sie ist noch aktuell". Genau dafür sind es acht Zeichen
 * und kein SHA-256.
 */
export const findByStand = (
  stand: string,
  project: CablePlannerProject,
): { docId: string; label: string } | null => {
  const needle = stand.trim().replace(/^#/, '').toLowerCase()
  if (!/^[0-9a-f]{8}$/.test(needle)) return null
  for (const [docId, derive] of Object.entries(DOCUMENT_STANDS)) {
    if (derive(project).toLowerCase() === needle) {
      return { docId, label: DOCUMENT_LABELS[docId] ?? docId }
    }
  }
  return null
}
