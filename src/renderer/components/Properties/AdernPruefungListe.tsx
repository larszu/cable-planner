/**
 * #1543 — Durchgangsprüfung am abgesteckten Kabel: je Pin an Ende A der
 * erwartete Gegenpin, daneben das Feld für den gemessenen. Gerechnet wird in
 * `lib/adernPruefung.ts`.
 */
import { Printer } from 'lucide-react'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { useTranslation } from '../../lib/i18n'
import { Icon } from '../shared/Icon'
import { PanelHint } from '../shared/PanelHint'
import {
  aderErgebnisText,
  mitMessung,
  pruefblattHtml,
  pruefErgebnis,
  pruefErgebnisText,
  pruefListe,
  sollText,
  type AderErgebnis,
} from '../../lib/adernPruefung'
import { steckerById } from '../../lib/steckerKatalog'
import { printHtmlDocument } from '../../lib/printHtml'
import type { Cable } from '../../types/cable'

const FARBE: Record<AderErgebnis, string> = {
  ok: 'text-cp-ok',
  abweichung: 'font-medium text-cp-danger',
  offen: 'text-cp-text-muted',
  unbekannt: 'text-cp-warn',
}

export const AdernPruefungListe = ({ cable, von, nach }: { cable: Cable; von: string; nach: string }) => {
  const t = useTranslation()
  const updateCable = useProjectStore((s) => s.updateCable)
  const zeilen = pruefListe(cable)
  const ergebnis = pruefErgebnis(cable)
  const stecker = (id?: string) => {
    const s = steckerById(id)
    return s ? `${s.hersteller} ${s.teilenummer}` : undefined
  }

  return (
    <details className="rounded-cp-control border border-cp-border" open={!!cable.adernPruefung} data-testid="adern-pruefung">
      <summary className="cursor-pointer select-none px-2 py-1.5 font-semibold text-cp-text-secondary">
        {t('adernPruefung.title', 'Wire test')}
        <span
          className={`ml-2 font-normal ${
            ergebnis === 'bestanden' ? 'text-cp-ok' : ergebnis === 'abweichung' ? 'text-cp-danger' : 'text-cp-text-muted'
          }`}
        >
          {pruefErgebnisText(ergebnis, t)}
        </span>
      </summary>
      <div className="space-y-2 border-t border-cp-border p-2">
        <PanelHint className="text-cp-text-muted" text={t(
            'adernPruefung.hint',
            'Measure the unplugged cable. Enter the pin found at end B, several with a comma, or “open”. In the pinout, “-” at pin B means intentionally free, “?” means unknown.',
          )} />
        <table className="block w-full overflow-x-auto">
          <thead className="text-left text-cp-text-secondary">
            <tr>
              <th className="font-medium">{t('belegung.col.pinA', 'Pin A')}</th>
              <th className="font-medium">{t('adernPruefung.expected', 'Expected at B')}</th>
              <th className="font-medium">{t('adernPruefung.measured', 'Measured at B')}</th>
              <th className="font-medium">{t('adernPruefung.result', 'Result')}</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.pin} title={[z.ader, z.signal].filter(Boolean).join(' · ') || undefined}>
                <td className="font-mono">{z.pin}</td>
                <td className="font-mono">{sollText(z.soll, t)}</td>
                <td>
                  <input
                    value={z.ist}
                    aria-label={`${t('adernPruefung.measured', 'Measured at B')} ${z.pin}`}
                    onChange={(e) =>
                      updateCable(cable.id, {
                        adernPruefung: mitMessung(cable, z.pin, e.target.value, new Date().toISOString()),
                      })
                    }
                    className="w-16 border border-cp-border bg-cp-surface-1 px-1"
                  />
                </td>
                <td className={FARBE[z.ergebnis]}>{aderErgebnisText(z.ergebnis, t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          type="button"
          onClick={() =>
            printHtmlDocument(
              pruefblattHtml(
                { cable, von, nach, steckerA: stecker(cable.steckerVon?.steckerId), steckerB: stecker(cable.steckerNach?.steckerId) },
                t,
              ),
            )
          }
          className="inline-flex items-center gap-1 border border-cp-border bg-cp-surface-2 px-2 py-1 hover:bg-cp-surface-3"
        >
          <Icon icon={Printer} size="xs" />
          {t('adernPruefung.print', 'Test sheet')}
        </button>
      </div>
    </details>
  )
}
