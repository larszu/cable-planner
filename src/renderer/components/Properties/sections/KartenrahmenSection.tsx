import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { SortableSection } from '../SortableSection'
import { useProjectStore } from '../../../store/projectStore'
import { useKartenHinweis } from '../../../store/kartenHinweisStore'
import { Icon } from '../../shared/Icon'
import { confirmDialog } from '../../../lib/confirmDialog'
import { format, useTranslation } from '../../../lib/i18n'
import { MIME_EQUIPMENT } from '../../../lib/dragDropMimes'
import { pruefeKarte, rahmenBilanz, slotBelegung, slotBreiteVon, type SteckFehler } from '../../../lib/kartenrahmen'
import type { EquipmentItem, EquipmentTemplate } from '../../../types/equipment'

const useFehlerText = () => {
  const t = useTranslation()
  return (fehler: SteckFehler): string => {
    switch (fehler) {
      case 'voll':
        return t('cardFrame.err.full', 'No free slot wide enough for this card.')
      case 'belegt':
        return t('cardFrame.err.occupied', 'This slot is already occupied.')
      case 'ausserhalb':
        return t('cardFrame.err.outside', 'The card does not fit at this slot — it would extend past the frame.')
      case 'familie':
        return t('cardFrame.err.family', 'This card belongs to another card system than the frame.')
      case 'keine-karte':
        return t('cardFrame.err.notACard', 'This device is not a plug-in card.')
      default:
        return t('cardFrame.err.noFrame', 'This device is not a card frame.')
    }
  }
}

const leseVorlage = (dt: DataTransfer): EquipmentTemplate | null => {
  try {
    const raw = dt.getData(MIME_EQUIPMENT)
    return raw ? (JSON.parse(raw) as EquipmentTemplate) : null
  } catch {
    return null
  }
}

/**
 * #1393 — Slot-Ansicht eines Kartenrahmens: Karten stecken (Auswahl oder
 * Drag&Drop aus der Bibliothek auf einen Slot), ziehen, Slots und
 * Netzteil-Budget im Blick. Rendert nichts an Geraeten ohne `kartenrahmen`.
 */
export const KartenrahmenSection = ({ equipment }: { equipment: EquipmentItem }) => {
  const t = useTranslation()
  const fehlerText = useFehlerText()
  const steckeKarte = useProjectStore((s) => s.steckeKarte)
  const zieheKarte = useProjectStore((s) => s.zieheKarte)
  const library = useProjectStore((s) => s.customLibrary)
  const cables = useProjectStore((s) => s.project.cables)
  const hinweis = useKartenHinweis((s) => s.hinweis)
  const setzeHinweis = useKartenHinweis((s) => s.setze)
  const [ueberSlot, setUeberSlot] = useState<number | null>(null)

  const rahmen = equipment.kartenrahmen
  const passendeKarten = useMemo(
    () =>
      rahmen
        ? library.filter((tpl) => pruefeKarte(rahmen, tpl) === null).sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [library, rahmen],
  )
  if (!rahmen) return null

  const bilanz = rahmenBilanz(rahmen)
  const plaetze = slotBelegung(rahmen)
  const eigenerHinweis = hinweis?.rahmenId === equipment.id ? hinweis : null

  const stecke = (tpl: EquipmentTemplate, slot?: number) => {
    const fehler = steckeKarte(equipment.id, tpl, slot)
    setzeHinweis(fehler ? { rahmenId: equipment.id, fehler, karte: tpl.name } : null)
  }

  const ziehe = async (kartenId: string, name: string) => {
    const portIds = new Set(
      [...equipment.inputs, ...equipment.outputs].filter((p) => p.kartenId === kartenId).map((p) => p.id),
    )
    const verkabelt = cables.filter(
      (c) =>
        (c.fromEquipmentId === equipment.id && portIds.has(c.fromPortId)) ||
        (c.toEquipmentId === equipment.id && portIds.has(c.toPortId)),
    ).length
    if (
      verkabelt > 0 &&
      !(await confirmDialog(format(t('cardFrame.removeConfirm', 'Remove "{name}"?'), { name }), {
        body: format(t('cardFrame.removeConfirmBody', '{n} cables on its ports will be removed as well.'), { n: verkabelt }),
        okLabel: t('common.delete', 'Delete'),
        destructive: true,
      }))
    )
      return
    zieheKarte(equipment.id, kartenId)
    setzeHinweis(null)
  }

  const budget =
    bilanz.budgetW !== undefined
      ? format(t('cardFrame.powerOf', '{w} of {budget} W'), { w: bilanz.leistungW, budget: bilanz.budgetW })
      : format(t('cardFrame.power', '{w} W'), { w: bilanz.leistungW })
  const subtitle = `${format(t('cardFrame.slotsUsed', '{n} of {total} slots'), { n: bilanz.belegt, total: bilanz.slots })} · ${budget}`

  // Belegte Slots je Karte eine Zeile; zusammenhaengende freie Slots eine
  // Zeile — zwanzig Mal „frei" untereinander waere nur Laenge.
  const zeilen: Array<{ slot: number; bis: number; karte?: (typeof plaetze)[number] }> = []
  for (let s = 1; s <= plaetze.length; s++) {
    const k = plaetze[s - 1]
    const letzte = zeilen[zeilen.length - 1]
    if (k) {
      if (k.slot === s || !letzte || letzte.karte !== k) zeilen.push({ slot: s, bis: s, karte: k })
      else letzte.bis = s
    } else if (letzte && !letzte.karte && letzte.bis === s - 1) letzte.bis = s
    else zeilen.push({ slot: s, bis: s })
  }

  return (
    <SortableSection id="card-frame" title={t('cardFrame.title', 'Card slots')} subtitle={subtitle} defaultOpen>
      <div className="flex flex-col gap-2 text-cp-xs">
        {bilanz.ueberlast && (
          <p role="alert" className="rounded-cp-control bg-cp-danger/15 p-1.5 text-cp-danger">
            {format(t('cardFrame.overload', 'The cards draw {w} W — more than the {budget} W the frame supplies.'), {
              w: bilanz.leistungW,
              budget: bilanz.budgetW ?? 0,
            })}
          </p>
        )}
        {bilanz.konflikte.length > 0 && (
          <p role="alert" className="rounded-cp-control bg-cp-danger/15 p-1.5 text-cp-danger">
            {format(t('cardFrame.overlap', 'Overlapping or out-of-range cards: {names}'), {
              names: bilanz.konflikte.map((k) => k.name).join(', '),
            })}
          </p>
        )}
        {eigenerHinweis && (
          <p role="status" className="rounded-cp-control bg-cp-warn/15 p-1.5 text-cp-warn">
            {eigenerHinweis.karte}: {fehlerText(eigenerHinweis.fehler)}
          </p>
        )}
        {bilanz.ohneLeistung > 0 && bilanz.budgetW !== undefined && (
          <p className="text-cp-text-faint">
            {format(t('cardFrame.powerUnknown', '{n} cards without a power figure — the total is a lower bound.'), {
              n: bilanz.ohneLeistung,
            })}
          </p>
        )}

        <ol className="flex flex-col gap-0.5" aria-label={t('cardFrame.title', 'Card slots')}>
          {zeilen.map(({ slot, bis, karte }) => {
            const nr = bis > slot ? `${slot}–${bis}` : String(slot)
            return (
              <li
                key={slot}
                onDragOver={(e) => {
                  if (!Array.from(e.dataTransfer.types).includes(MIME_EQUIPMENT)) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'copy'
                  setUeberSlot(slot)
                }}
                onDragLeave={() => setUeberSlot((s) => (s === slot ? null : s))}
                onDrop={(e) => {
                  e.preventDefault()
                  setUeberSlot(null)
                  const tpl = leseVorlage(e.dataTransfer)
                  if (tpl) stecke(tpl, karte ? undefined : slot)
                }}
                className={`flex min-h-7 items-center gap-2 rounded-cp-s px-1.5 ${
                  ueberSlot === slot
                    ? 'bg-cp-accent-soft'
                    : karte
                      ? 'bg-cp-surface-2'
                      : 'border border-dashed border-cp-border-muted'
                }`}
              >
                <span className="w-10 shrink-0 tabular-nums text-cp-text-muted">{nr}</span>
                {karte ? (
                  <>
                    <span className="min-w-0 flex-1 truncate text-cp-text" title={karte.name}>
                      {karte.name}
                    </span>
                    {karte.leistungW !== undefined && (
                      <span className="shrink-0 tabular-nums text-cp-text-muted">{karte.leistungW} W</span>
                    )}
                    <button
                      type="button"
                      onClick={() => void ziehe(karte.id, karte.name)}
                      className="shrink-0 rounded-cp-s p-0.5 text-cp-text-muted hover:bg-cp-danger hover:text-white"
                      title={t('cardFrame.remove', 'Remove card')}
                      aria-label={format(t('cardFrame.removeNamed', 'Remove {name}'), { name: karte.name })}
                    >
                      <Icon icon={X} size="xs" />
                    </button>
                  </>
                ) : (
                  <span className="text-cp-text-faint">{t('cardFrame.free', 'free')}</span>
                )}
              </li>
            )
          })}
        </ol>

        <select
          aria-label={t('cardFrame.add', 'Add card')}
          value=""
          disabled={passendeKarten.length === 0}
          onChange={(e) => {
            const tpl = passendeKarten.find((k) => k.name === e.target.value)
            if (tpl) stecke(tpl)
          }}
          className="w-full rounded-cp-control border border-cp-border bg-cp-surface-1 p-1.5 text-cp-xs"
        >
          <option value="">
            {passendeKarten.length === 0
              ? t('cardFrame.noCards', 'No matching cards in the library')
              : t('cardFrame.addPlaceholder', 'Add card to the next free slot…')}
          </option>
          {passendeKarten.map((k) => (
            <option key={k.name} value={k.name}>
              {slotBreiteVon(k.karte?.slotBreite) > 1
                ? format(t('cardFrame.optionWide', '{name} ({n} slots)'), { name: k.name, n: slotBreiteVon(k.karte?.slotBreite) })
                : k.name}
            </option>
          ))}
        </select>
        <p className="text-cp-text-faint">
          {t('cardFrame.hint', 'Drag a card from the library onto a slot or onto the frame on the canvas. Its ports appear on the frame, grouped by slot.')}
        </p>
      </div>
    </SortableSection>
  )
}
