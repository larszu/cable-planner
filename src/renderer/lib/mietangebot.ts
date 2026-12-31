import type { CostPlan } from '../types/costLines'

// Diese Entwürfe bleiben im Dialog. Sie sind kein Teil einer Projektdatei.
export interface Angebot {
  quelle: string
  original: string
  name: string
  menge: string
  preis: string
  waehrung: string
  tarif: '' | 'day' | 'fixed'
  mehrdeutig: boolean
}

export function cent(text: string) {
  const wert = text.trim().replace(/^(\d{1,3}(?:\.\d{3})+),(\d{2})$/, (_, a: string, b: string) => a.replaceAll('.', '') + '.' + b)
    .replace(/^(\d{1,3}(?:,\d{3})+)\.(\d{2})$/, (_, a: string, b: string) => a.replaceAll(',', '') + '.' + b)
  if (!/^\d{1,10}([.,]\d{1,2})?$/.test(wert)) return undefined
  return Math.round(Number(wert.replace(',', '.')) * 100)
}

export function vorschlaege(seiten: string[], quelle: string): Angebot[] {
  const liste: Angebot[] = []
  if (seiten.join('').length > 150000) throw new RangeError()
  seiten.forEach((text, seite) => {
    text.split(/\r?\n/).forEach((raw, i) => {
      const original = raw.trim().replace(/\s+/g, ' ')
      if (!original || /^(summe|gesamt(?:preis|betrag)?|total|subtotal|mwst|vat|zwischensumme)\b/i.test(original)) return
      const tag = /\b(tag|daily|day|tagespreis|pro tag)\b|\/(?:d|tag)\b/i
      const fix = /\b(pauschal(?:preis)?|flat(?: rate)?|fixed|einmalig|lump sum)\b/i
      const preisTreffer = [...original.matchAll(/(?:(EUR|USD|GBP|CHF|€|£)\s*(-?\d[\d.,]*)|(-?\d[\d.,]*)\s*(EUR|USD|GBP|CHF|€|£))/gi)]
      if (!preisTreffer.length && !tag.test(original) && !fix.test(original) && !/[€£$]|\d[,.]\d\d\b/.test(original)) return
      if (liste.length >= 200 || original.length > 1000) throw new RangeError()
      const m = preisTreffer[0]
      const code = (m?.[1] ?? m?.[4] ?? '').toUpperCase()
      const basis = original.replace(m?.[0] ?? '', ' ').replace(tag, '').replace(fix, '').replace(/[;/|@]/g, ' ').trim()
      const anzahl = /^(\d+)\s*(?:[x×]|pcs?\b|stk\.?|stück\b)?\s+|\s+(\d+)\s*(?:[x×]|pcs?\b|stk\.?|stück\b)$/i
      const menge = basis.match(anzahl)
      const proTag = tag.test(original)
      const pauschal = fix.test(original)
      liste.push({
        quelle: quelle + ' · ' + (seite + 1) + '/' + (i + 1),
        original,
        name: basis.replace(anzahl, '').trim(),
        menge: menge?.[1] ?? menge?.[2] ?? '',
        preis: m?.[2] ?? m?.[3] ?? '',
        waehrung: code === '€' ? 'EUR' : code === '£' ? 'GBP' : code,
        tarif: proTag === pauschal ? '' : proTag ? 'day' : 'fixed',
        mehrdeutig: preisTreffer.length !== 1 || !menge || proTag === pauschal,
      })
    })
  })
  return liste
}

export function pruefeAngebot(a: Angebot, tage: string, plan: CostPlan) {
  const einzel = cent(a.preis)
  const faktor = a.tarif === 'day' ? tage : '1'
  const summe = einzel !== undefined && /^\d{1,6}$/.test(a.menge) && Number(a.menge) > 0 &&
    /^\d{1,4}$/.test(faktor) && Number(faktor) > 0 && a.tarif && a.name.trim() && /^[A-Z]{3}$/.test(a.waehrung)
    ? einzel * Number(a.menge) * Number(faktor) : undefined
  const gesamt = summe !== undefined && Number.isSafeInteger(summe) ? summe : undefined
  const norm = (v: string) => v.trim().toLowerCase()
  const passt = plan.lines.filter(l => norm(l.label) === norm(a.name))
  const unsicher = a.mehrdeutig || passt.length !== 1 || !plan.currency
  const fremd = !!plan.currency && norm(plan.currency) !== norm(a.waehrung)
  const schaetzung = passt.length === 1 ? passt[0].estimate : undefined
  const differenz = !fremd && plan.currency && gesamt !== undefined && schaetzung !== undefined
    ? gesamt - Math.round(schaetzung * 100) : undefined
  return { gesamt, unsicher, fremd, differenz }
}

export async function angebotLesen(datei: File): Promise<string[]> {
  if (datei.size > 10 * 1024 * 1024) throw new RangeError()
  if (/\.txt$/i.test(datei.name)) return [await datei.text()]
  if (!/\.pdf$/i.test(datei.name)) throw new TypeError()
  const { getDocumentProxy, extractText } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(await datei.arrayBuffer()))
  try {
    if (pdf.numPages > 50) throw new RangeError()
    return (await extractText(pdf)).text
  } finally {
    await pdf.loadingTask.destroy()
  }
}
