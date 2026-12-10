import { useContext, useState, type ReactNode } from 'react'
import { ImSteuerpult } from './steuerpultKontext'
import { useTranslation } from '../../lib/i18n'
import { useUiStore } from '../../store/uiStore'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { abschnittLeer } from './abschnittRelevanz'

/**
 * #306 — der gemeinsame `<details>`-Rahmen eines Abschnitts der
 * Geraete-Eigenschaften.
 *
 * #1420 — NICHT MEHR SORTIERBAR. Bis 2026-12 trug jeder Abschnitt einen
 * Griff, und die Reihenfolge stand je Nutzer im UI-Store
 * (`equipmentSectionOrder`). Ergebnis: einunddreissig Abschnitte in einer
 * Folge, die niemand ausser dem Nutzer selbst kannte — keine Anleitung, kein
 * Screenshot und kein Kollege fand ein Feld an derselben Stelle. Jetzt stehen
 * die Abschnitte in festen Gruppen (`EquipmentProperties`), und die einzige
 * Umordnung ist: leere hinter die gefuellten derselben Gruppe.
 *
 * ─── ISSUE #903: „Rechte Seitenleiste zu unuebersichtlich" (2026-09-24) ─────
 *
 * Achtundzwanzig Abschnitte, alle gleich aussehend, alle zugeklappt, und
 * nichts davon gemerkt. Zwei Dinge fehlten, und beide sitzen HIER statt in
 * achtundzwanzig Aufrufen:
 *
 *  1. DER OFFEN-ZUSTAND LEBTE NUR IM DOM. `open={defaultOpen}` und kein
 *     `onToggle`: wer einen Abschnitt aufklappte, verlor ihn beim naechsten
 *     Neu-Montieren, und beim Geraetewechsel war die Leiste wieder eine Wand
 *     aus zugeklappten Zeilen — auch der Abschnitt, in dem man gerade
 *     gearbeitet hatte. Jetzt steht er im UI-Store und ueberlebt beides.
 *
 *  2. ES GAB KEINEN WEG, EINEN ABSCHNITT ZU FINDEN. Der Filter liegt im Store
 *     und wird hier gelesen, nicht durchgereicht: sonst haetten alle
 *     achtundzwanzig Aufrufstellen eine Eigenschaft mehr, und die
 *     neunundzwanzigste haette sie vergessen.
 *
 * WARUM DER FILTER AUF ID, TITEL UND UNTERTITEL SUCHT. Der Titel ist der Text,
 * den der Nutzer sieht („DMX", „Anschluesse"); die Id ist der Begriff, den er
 * aus der Doku kennt (`network-config`); der Untertitel traegt die
 * Zusammenfassung, in der oft genau das steht, wonach er sucht („3 in / 2 out").
 * Ein Filter, der nur den Titel kennt, findet ein Geraet mit DMX nicht ueber
 * seine Kanalzahl.
 *
 * Ein Abschnitt, den der Filter TRIFFT, klappt auf — sonst fuehrt eine
 * erfolgreiche Suche zu einer Liste von Kopfzeilen, die man noch einmal
 * einzeln anklicken muss.
 */

/** Was vom Titel oder Untertitel als durchsuchbarer Text uebrigbleibt.
 *  Ein ReactNode kann alles sein; gesucht wird in dem, was Text IST. */
const textVon = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textVon).join(' ')
  // Ein Element: sein `children` ist der Text, den man liest.
  const props = (node as { props?: { children?: ReactNode } }).props
  return props?.children !== undefined ? textVon(props.children) : ''
}

export const PropertySection = ({
  id,
  title,
  subtitle,
  defaultOpen = false,
  leer: leerVorgabe,
  children,
}: {
  id: string
  title: ReactNode
  subtitle?: ReactNode
  defaultOpen?: boolean
  /** #1420 — ueberschreibt die Leer-Pruefung aus `abschnittRelevanz`, fuer
   *  Abschnitte, deren Daten nicht am Geraet haengen (Fotos). */
  leer?: boolean
  children: ReactNode
}) => {
  const t = useTranslation()
  const imPult = useContext(ImSteuerpult)
  const gemerkt = useUiStore((s) => s.equipmentSectionOpen[id])
  const setOffen = useUiStore((s) => s.setEquipmentSectionOpen)
  const filter = useUiStore((s) => s.propsFilter)
  const geraet = useProjectStore((s) =>
    s.project.equipment.find((e) => e.id === s.selectedEquipmentId),
  )
  // #1420 — ein leerer Abschnitt klappt nur fuer DIESES Geraet auf. Der
  // gemerkte Offen-Zustand gilt fuer alle Geraete; wuerde er auch hier
  // greifen, stuende ein einmal geoeffnetes „DMX" an jedem Monitor offen.
  const [leerOffenFuer, setLeerOffenFuer] = useState<string | null>(null)
  const offenKey = geraet?.id ?? '-'
  const leer = leerVorgabe ?? (geraet ? abschnittLeer(id, geraet) : false)
  // Ein eben aus der Leer-Zeile geoeffneter Abschnitt bleibt hinten stehen,
  // auch wenn das erste Feld ihn fuellt — sonst springt er beim Tippen weg.
  const hinten = leer || leerOffenFuer === offenKey

  if (imPult) {
    return (
      <section
        aria-label={textVon(title)}
        className="rounded-cp-card border border-cp-border bg-cp-surface-1 p-3 shadow-cp-1"
      >
        <h3 className="mb-2 flex items-baseline gap-2 text-cp-sm font-semibold text-cp-text">
          <span className="flex-1">{title}</span>
          {subtitle && <span className="text-cp-xs font-normal text-cp-text-muted">{subtitle}</span>}
        </h3>
        {children}
      </section>
    )
  }

  const suche = filter.trim().toLowerCase()
  const treffer =
    suche.length > 0 &&
    `${id} ${textVon(title)} ${textVon(subtitle)}`.toLowerCase().includes(suche)

  // Der Filter blendet aus, statt auszugrauen: eine Leiste, in der die Haelfte
  // grau danebensteht, ist nicht uebersichtlicher als eine ungefilterte.
  if (suche.length > 0 && !treffer) return null

  // Ein Treffer steht offen. Sonst gilt das Gemerkte, und ohne Merkung die
  // Vorgabe des Abschnitts — `undefined` heisst „nie angefasst", nicht „zu".
  const offen = treffer
    ? true
    : leer
      ? leerOffenFuer === offenKey
      : (gemerkt ?? defaultOpen)

  // #1420 — leer: eine Zeile, kein Kasten, und hinter die gefuellten. Wer sie
  // oeffnet und etwas eintraegt, bekommt den Abschnitt beim naechsten Rendern
  // als normalen Kasten — darum merkt sich das Oeffnen auch den Store-Zustand.
  if (leer && !offen) {
    return (
      <details
        open={false}
        data-leer=""
        onToggle={(event) => {
          if ((event.currentTarget as HTMLDetailsElement).open) {
            setLeerOffenFuer(offenKey)
            setOffen(id, true)
          }
        }}
        className="rounded-cp-control [&_summary]:cursor-pointer"
        style={{ order: 1 }}
      >
        <summary className="flex items-center gap-2 rounded-cp-control px-3 py-1 text-cp-xs text-cp-text-muted hover:bg-cp-surface-2 hover:text-cp-text [&::-webkit-details-marker]:hidden list-none">
          <span className="flex-1 truncate">
            <span data-abschnitt-titel="">{title}</span>
            <span className="text-cp-text-faint"> · {t('props.section.notSet', 'not set')}</span>
          </span>
          <span aria-hidden="true" className="text-cp-sm leading-none">+</span>
        </summary>
      </details>
    )
  }

  return (
    <details
      open={offen}
      onToggle={(event) => {
        const nun = (event.currentTarget as HTMLDetailsElement).open
        if (leer && !nun) setLeerOffenFuer(null)
        if (nun !== offen) setOffen(id, nun)
      }}
      className="overflow-hidden rounded-cp-control border border-cp-border bg-cp-surface-1 [&_summary]:cursor-pointer"
      style={hinten ? { order: 1 } : undefined}
    >
      <summary className="flex items-center gap-2 px-3 py-2 text-cp-sm font-semibold text-cp-text-secondary hover:text-cp-text-bright">
        <span className="flex-1" data-abschnitt-titel="">{title}</span>
        {subtitle && (
          <span className="normal-case text-cp-xs text-cp-text-muted">{subtitle}</span>
        )}
      </summary>
      <div className="px-2 pb-2">{children}</div>
    </details>
  )
}
