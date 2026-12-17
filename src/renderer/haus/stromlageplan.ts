// ───────────────────────────────────────────────────────────────────────────
// Der Stromlageplan einer Aussenveranstaltung als Blatt (#1364).
//
// Auf einem Festplatz stehen Unterverteiler mit Kennung, Nennstrom und
// Zaehlernummer; an der Einspeisung haengt ein Schild „Sicherungswechsel",
// und welcher Verteiler steht, welcher nicht aufgebaut wird und wer mit
// eigener Messung direkt anschliesst, ist der Stand, den die Elektrofachkraft
// vor Ort braucht.
//
// Die Angaben stehen an der `Verteilung` des Gebaeudes (alle optional). Hier
// entsteht daraus der AUSHANG: eine Zeile je Verteiler, rein gerechnet.
//
// WAS HIER NICHT GERECHNET WIRD: keine Summe der Nennstroeme, keine
// Auslastung. Der Nennstrom ist die Angabe am Verteiler und keine zulaessige
// Dauerlast (dieselbe Regel wie `belastbarkeit` im Vertrag).
// ───────────────────────────────────────────────────────────────────────────
import type { Gebaeude, VerteilerStatus, Verteilung } from './modell'
import type { Uebersetzen } from './quelle'
import { grundrissAnsicht } from './grundrissAnsicht'
import { ausgangsAuskunft } from './verteilerAusgaenge'

export const VERTEILER_STATUS: readonly VerteilerStatus[] = ['geplant', 'aufgebaut', 'keinAufbau', 'eigenmessung']

export const verteilerStatusText = (t: Uebersetzen): Record<VerteilerStatus, string> => ({
  geplant: t('geb.dist.status.planned', 'Planned'),
  aufgebaut: t('geb.dist.status.built', 'Set up'),
  keinAufbau: t('geb.dist.status.none', 'Not set up'),
  eigenmessung: t('geb.dist.status.ownMeter', 'Direct connection, own metering'),
})

export interface AushangZeile {
  id: string
  kennung: string
  ort: string
  /** Leer, wenn der Verteiler keinen Nennstrom nennt — nicht 0. */
  nennstromA: number | undefined
  zaehlerNr: string
  status: VerteilerStatus | undefined
  hinweis: string
  adapter: string
  kreise: number
}

/** Kennungen sortieren wie ein Mensch: „UV 2" vor „UV 10". */
const nachKennung = (a: Verteilung, b: Verteilung): number =>
  a.bezeichnung.localeCompare(b.bezeichnung, undefined, { numeric: true, sensitivity: 'base' })

/** Je Verteiler eine Zeile, nach Kennung sortiert. */
export const verteilerAushang = (gebaeude: Gebaeude): AushangZeile[] =>
  [...gebaeude.verteilungen].sort(nachKennung).map((v) => {
    const raum = gebaeude.raeume.find((r) => r.id === v.raumId)
    return {
      id: v.id,
      kennung: v.bezeichnung,
      ort: raum ? (raum.hausbezeichner ? `${raum.name} (${raum.hausbezeichner})` : raum.name) : '',
      nennstromA: v.nennstromA,
      zaehlerNr: v.zaehlerNr ?? '',
      status: v.status,
      hinweis: v.hinweis ?? '',
      adapter: v.adapter ?? '',
      kreise: gebaeude.stromkreise.filter((k) => k.verteilungId === v.id).length,
    }
  })

/** Die Adapter aller Verteiler als Stueckliste: gleiche Angabe, eine Zeile. */
export const adapterListe = (gebaeude: Gebaeude): Array<{ adapter: string; anzahl: number; an: string[] }> => {
  const nachText = new Map<string, string[]>()
  for (const v of [...gebaeude.verteilungen].sort(nachKennung)) {
    for (const teil of (v.adapter ?? '').split(/[,;\n]/)) {
      const a = teil.trim()
      if (!a) continue
      nachText.set(a, [...(nachText.get(a) ?? []), v.bezeichnung])
    }
  }
  return [...nachText.entries()].map(([adapter, an]) => ({ adapter, anzahl: an.length, an }))
}

const sicher = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')


/** Farbe je Stand auf dem Blatt; das Wort steht trotzdem am Zeichen (Schwarz-Weiss-Kopie). */
const STAND_FARBE: Record<string, string> = {
  geplant: '#8a8f98',
  aufgebaut: '#2f6fed',
  keinAufbau: '#d33a2c',
  eigenmessung: '#2a9d4f',
  offen: '#c5c8ce',
}

/**
 * Der Lageplan eines Raums als Bild mit den Verteilern darauf (#1364). Das Bild
 * liegt als Datenadresse im Raum, also steht es eingebettet im Blatt. Nur
 * Verteiler mit Lage werden gezeichnet; ohne Bild oder Massstab entsteht kein
 * Plan (leer), die Tabelle bleibt das Blatt.
 */
export const lageplanSvg = (gebaeude: Gebaeude, raumId: string, t: Uebersetzen): string => {
  const a = grundrissAnsicht(gebaeude, raumId, ['verteilung'])
  if (!a?.quelle || a.marken.length === 0) return ''
  const status = verteilerStatusText(t)
  // Die Bildhoehe ist nicht gespeichert, die Lage zaehlt in Bildbreiten: die
  // Marken stehen deshalb in cqw (Breite des Rahmens) statt in Prozent der Hoehe.
  const marken = a.marken
    .filter((m) => m.anteilX !== null && m.anteilY !== null)
    .map((m) => {
      const wort = m.status ? ` · ${status[m.status]}` : ''
      const strom = m.nennstromA !== undefined ? ` ${m.nennstromA} A` : ''
      return `<span class="marke" style="left:${((m.anteilX ?? 0) * 100).toFixed(2)}%;top:calc(${(m.anteilY ?? 0).toFixed(4)} * 100cqw)"><i class="${
        m.status ?? 'offen'
      }" style="background:${STAND_FARBE[m.status ?? 'offen']}">${m.status === 'keinAufbau' ? '×' : ''}</i><b>${sicher(
        m.bezeichnung + strom + wort,
      )}</b></span>`
    })
    .join('')
  return `<div class="lageplan"><img src="${sicher(a.quelle)}" alt="">${marken}</div>`}

/**
 * Der Aushang als druckbares Blatt. Schwarz auf Weiss: er haengt am
 * Verteiler und wird kopiert; der Status steht als Wort da und nicht nur als
 * Farbe.
 */
export const aushangHtml = (gebaeude: Gebaeude, t: Uebersetzen, stand: string): string => {
  const status = verteilerStatusText(t)
  const zeilen = verteilerAushang(gebaeude)
  const adapter = adapterListe(gebaeude)
  const ausgaenge = [...gebaeude.verteilungen].sort(nachKennung).flatMap((v) =>
    ausgangsAuskunft(gebaeude, v).zeilen.map((z) => ({
      verteiler: v.bezeichnung,
      name: z.ausgang.bezeichnung,
      phase: z.phase,
      phaseAngegeben: z.phaseAngegeben,
      nennstromA: z.ausgang.nennstromA,
    })),
  )
  const kopf = [
    t('geb.dist.col.id', 'ID'),
    t('geb.dist.col.place', 'Place'),
    t('geb.dist.col.rated', 'Rated current'),
    t('geb.dist.col.meter', 'Meter no.'),
    t('geb.dist.col.status', 'Status'),
    t('geb.dist.col.note', 'Note'),
    t('geb.dist.col.adapter', 'Adapters'),
  ]
  const zelle = (s: string) => `<td>${sicher(s)}</td>`
  return `<!doctype html><html><head><meta charset="utf-8"><title>${sicher(gebaeude.name)}</title><style>
body{font-family:'Public Sans',system-ui,sans-serif;font-size:11pt;margin:14mm}
h1{font-size:16pt;margin:0 0 2mm}p{margin:0 0 5mm}
table{border-collapse:collapse;width:100%;margin-bottom:8mm}
th,td{border:0.3mm solid currentColor;padding:1.5mm 2mm;text-align:left;vertical-align:top}
th{font-size:9pt}td.kennung{font-weight:700;font-size:13pt;white-space:nowrap}
.lageplan{position:relative;container-type:inline-size;margin-bottom:6mm;border:0.3mm solid #000}.lageplan img{width:100%;display:block}
.marke{position:absolute;display:flex;align-items:center;gap:1.5mm;transform:translate(-50%,-50%);white-space:nowrap}
.marke i{width:5mm;height:5mm;border-radius:50%;border:0.4mm solid #000;font:700 9pt/4mm sans-serif;text-align:center;font-style:normal;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.marke b{font-size:9pt;background:#fff;padding:0 1mm}
tr.keinAufbau td{text-decoration:line-through}tr.keinAufbau td.status{text-decoration:none;font-weight:700}
</style></head><body>
<h1>${sicher(t('geb.dist.notice.title', 'Power site plan — distribution boards'))}</h1>
<p>${sicher(gebaeude.name)} · ${sicher(stand)}</p>
${gebaeude.raeume.map((r) => lageplanSvg(gebaeude, r.id, t)).join('')}
<table><thead><tr>${kopf.map((k) => `<th>${sicher(k)}</th>`).join('')}</tr></thead><tbody>
${zeilen
  .map(
    (z) =>
      `<tr class="${z.status ?? ''}"><td class="kennung">${sicher(z.kennung)}</td>${zelle(z.ort)}${zelle(
        z.nennstromA !== undefined ? `${z.nennstromA} A` : '',
      )}${zelle(z.zaehlerNr)}<td class="status">${sicher(z.status ? status[z.status] : '')}</td>${zelle(z.hinweis)}${zelle(z.adapter)}</tr>`,
  )
  .join('\n')}
</tbody></table>
${
  ausgaenge.length > 0
    ? `<table><thead><tr>${[
        t('geb.dist.out.board', 'Board'),
        t('geb.dist.out.name', 'Output'),
        t('geb.dist.out.phase', 'Phase'),
        t('geb.dist.col.rated', 'Rated current'),
      ]
        .map((k) => `<th>${sicher(k)}</th>`)
        .join('')}</tr></thead><tbody>${ausgaenge
        .map(
          (a) =>
            `<tr>${zelle(a.verteiler)}${zelle(a.name)}${zelle(a.phase + (a.phaseAngegeben ? '' : ' *'))}${zelle(
              a.nennstromA !== undefined ? `${a.nennstromA} A` : '',
            )}</tr>`,
        )
        .join('')}</tbody></table><p>* ${sicher(t('geb.dist.out.phase.note', 'Phase in the usual order L1-L2-L3, not entered.'))}</p>`
    : ''
}
${
  adapter.length > 0
    ? `<table><thead><tr><th>${sicher(t('geb.dist.col.adapter', 'Adapters'))}</th><th>${sicher(
        t('geb.dist.col.count', 'Count'),
      )}</th><th>${sicher(t('geb.dist.col.at', 'At'))}</th></tr></thead><tbody>${adapter
        .map((a) => `<tr>${zelle(a.adapter)}${zelle(String(a.anzahl))}${zelle(a.an.join(', '))}</tr>`)
        .join('')}</tbody></table>`
    : ''
}
</body></html>`
}
