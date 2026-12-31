import { useMemo, useState } from 'react'
import { useTranslation, format } from '../../lib/i18n'
import { kabelliste } from '../../lib/kabelliste'
import { projectHistory } from '../../store/projectHistory'
import { useProjectStore } from '../../store/projectStore'

export function KabellistenAbgleich({ zeilen }: { zeilen: Parameters<typeof kabelliste>[1] }) {
  const t = useTranslation()
  const geraete = useProjectStore(s => s.project.equipment)
  const kabel = useProjectStore(s => s.project.cables)
  const anlegen = useProjectStore(s => s.addCablesBulk)
  const [text, setText] = useState<string>()
  const [status, setStatus] = useState('')
  const [liest, setLiest] = useState(false)
  const vergleich = useMemo(() => text === undefined ? undefined : kabelliste(text, zeilen, geraete, kabel), [text, zeilen, geraete, kabel])
  const neu = vergleich?.flatMap(z => z.entwurf ?? []) ?? []
  const labels = {
    equal: t('patchCompare.equal', 'Same'),
    different: t('patchCompare.diff', 'Different type or length (CSV ↔ plan)'),
    add: t('patchCompare.add', 'New connection'),
    blocked: t('patchCompare.blocked', 'CSV only · check ports, type and length'),
    onlyPlan: t('patchCompare.plan', 'Plan only'),
  }
  return <details className="mb-1 shrink-0 text-cp-xs">
    <summary className="cursor-pointer">{t('patchCompare.title', 'Compare and connect from CSV')}</summary>
    <p>{t('patchCompare.help', 'Full patch list. Required columns: From device, From port, To device, To port. Only new connections between free ports are added.')}</p>
    <input type="file" accept=".csv" disabled={liest} aria-label={t('patchCompare.file', 'Cable CSV')}
      onChange={async e => {
        const f = e.target.files?.[0]
        if (!f) return
        e.target.value = ''
        setStatus('')
        setText(undefined)
        setLiest(true)
        try { setText(f.size <= 2 * 1024 * 1024 ? await f.text() : '') }
        catch { setText('') }
        finally { setLiest(false) }
      }} />
    {text !== undefined && !vergleich && <p role="alert">{t('patchCompare.error', 'Check the CSV headers, separator and size (2 MB, 5000 rows).')}</p>}
    {!!neu.length && <button type="button" className="border border-cp-border bg-cp-surface-3 px-2 py-1" onClick={() => {
      const r = projectHistory.transact(() => anlegen(neu))
      setStatus(format(t('patchCompare.result', 'Created {n}, skipped {skip}'), { n: r.created, skip: r.skipped }))
    }}>{format(t('patchCompare.apply', 'Draw {n} new connections'), {n: neu.length})}</button>}
    {status && <span role="status">{status}</span>}
    {vergleich && <ul className="max-h-[22vh] overflow-auto">
      {vergleich.map((z, i) => <li key={i} className="break-words"><strong>{labels[z.status]}</strong> · {z.text}</li>)}
    </ul>}
  </details>
}
