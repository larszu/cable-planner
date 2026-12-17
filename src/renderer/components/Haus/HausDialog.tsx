// ───────────────────────────────────────────────────────────────────────────
// Das Gebaeude im Plan (#1374) — die Sichten des lz-facility-planners als
// Reiter eines Dialogs.
//
// Der facility-planner war ein eigenes Werkzeug mit eigener Kopfzeile und
// eigener Ablage. Mit suite#280 ist er hier aufgegangen: das Gebaeude liegt im
// Projekt (`project.gebaeude`), die Sichten sind portiert und stehen unter
// `components/Haus/`. Was der Plan gegen das Haus prueft (Hausanschluss,
// Strecken, Klinken), liest dieselben Daten ueber `project.hausAuskunft`.
//
// Ansicht des Hauses (3D, lazy), Grundriss je Raum und Lageplan: Rechnung in
// `haus/hausSzene.ts` und `haus/grundrissAnsicht.ts`.
// Maengel werden gezeigt und an die Notizen (#1356) weitergegeben.
//
// MODUL „Building", STANDARDMAESSIG AUS. Wer nur eine Show zeichnet, sieht
// davon nichts.
// ───────────────────────────────────────────────────────────────────────────
import { useState } from 'react'
import { Building2 } from 'lucide-react'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { downloadBlob } from '../../lib/downloadBlob'
import { acceptFuerGeraet, pickTextFile } from '../../lib/pickFile'
import { gebaeudeEinlesen, useGebaeudeStore } from '../../haus/gebaeudeStore'
import { schreibeFacilityDatei } from '../../haus/uebernahme'
import type { Gebaeude } from '../../haus/modell'
import { useT } from './i18n'
import { Anschlusspunkte } from './Anschlusspunkte'
import { Raeume } from './Raeume'
import { Verteilung } from './Verteilung'
import { Trassen } from './Trassen'
import { Strecken } from './Strecken'
import { Schaltstellen } from './Schaltstellen'
import { Steuerung } from './Steuerung'
import { Maengel } from './Maengel'
import { Hausansicht } from './Hausansicht'
import { GrundrissSicht } from './GrundrissSicht'
import '../../haus/haus.css'

type Reiter =
  | 'punkte'
  | 'raeume'
  | 'verteilung'
  | 'trassen'
  | 'strecken'
  | 'schaltstellen'
  | 'steuerung'
  | 'maengel'
  | 'ansicht'
  | 'grundriss'
  | 'lageplan'

type UebersetzFn = (key: string, en: string) => string

/** In der Komponente gebaut, damit die Liste dem Sprachumschalter folgt. */
const reiterListe = (t: UebersetzFn): { id: Reiter; titel: string; frage: string }[] => [
  { id: 'punkte', titel: t('geb.tab.points', 'Connection points'), frage: t('geb.tab.points.q', 'What does this point provide, where is it, and is it free?') },
  { id: 'raeume', titel: t('geb.tab.rooms', 'Rooms'), frage: t('geb.tab.rooms.q', 'Which floors and rooms does the building have — under its own names?') },
  { id: 'verteilung', titel: t('geb.tab.distribution', 'Distribution'), frage: t('geb.tab.distribution.q', 'Which circuits belong together — and to what?') },
  { id: 'trassen', titel: t('geb.tab.routes', 'Cable routes'), frage: t('geb.tab.routes.q', 'Which route between two rooms still takes something?') },
  { id: 'strecken', titel: t('geb.tab.runs', 'House runs'), frage: t('geb.tab.runs.q', 'Which fixed line can a plan cable use — and which of its cores are still free?') },
  { id: 'schaltstellen', titel: t('geb.tab.switchPoints', 'Switch points'), frage: t('geb.tab.switchPoints.q', 'Who switches this outlet off — and where do they sit?') },
  { id: 'steuerung', titel: t('geb.tab.control', 'Control'), frage: t('geb.tab.control.q', 'Which hooks of the building control are open to the show?') },
  { id: 'ansicht', titel: t('geb.tab.view', 'House view'), frage: t('geb.tab.view.q', 'How do floors, rooms, distribution boards and house runs lie to each other?') },
  { id: 'grundriss', titel: t('geb.tab.floorplan', 'Floor plan'), frage: t('geb.tab.floorplan.q', 'Where in the room does each point, board and switch sit?') },
  { id: 'lageplan', titel: t('geb.tab.sitePlan', 'Site plan'), frage: t('geb.tab.sitePlan.q', 'Where do the distribution boards stand, and in which state?') },
  { id: 'maengel', titel: t('geb.tab.defects', 'Defects'), frage: t('geb.tab.defects.q', 'What has somebody from outside reported about this building?') },
]

/** Was in der gewaehlten Sicht gezaehlt wird — Anzahlen aus dem Modell, keine Wertung. */
const zaehler = (
  reiter: Reiter,
  t: UebersetzFn,
  format: (s: string, v: Record<string, string | number>) => string,
  g: Gebaeude,
): string => {
  switch (reiter) {
    case 'raeume':
      return format(t('geb.status.rooms', '{e} floors · {r} rooms'), { e: g.etagen.length, r: g.raeume.length })
    case 'verteilung':
      return format(t('geb.status.distribution', '{n} distributions · {c} circuits'), {
        n: g.verteilungen.length,
        c: g.stromkreise.length,
      })
    case 'trassen':
      return format(t('geb.status.routes', '{n} cable routes'), { n: g.trassen.length })
    case 'strecken':
      return format(t('geb.status.runs', '{n} house runs · {a} cores'), {
        n: g.strecken.length,
        a: g.strecken.reduce((summe, s) => summe + (s.adern?.length ?? 0), 0),
      })
    case 'schaltstellen':
      return format(t('geb.status.switchPoints', '{n} switch points'), { n: g.schaltstellen.length })
    case 'steuerung':
      return format(t('geb.status.control', '{n} control hooks'), { n: g.klinken.length })
    case 'ansicht':
      return format(t('geb.status.view', '{r} rooms · {v} distribution boards'), { r: g.raeume.length, v: g.verteilungen.length })
    case 'grundriss':
    case 'lageplan':
      return format(t('geb.status.plan', '{n} rooms with a plan image'), { n: g.raeume.filter((r) => r.grundriss?.quelle).length })
    case 'maengel':
      return format(t('geb.status.defects', '{n} defects reported'), { n: g.maengel.length })
    default:
      return format(t('geb.status.points', '{n} connection points · {r} rooms'), {
        n: g.punkte.length,
        r: g.raeume.length,
      })
  }
}

export const HausDialog = () => {
  const { t, format } = useT()
  const open = useUiStore((s) => s.hausDialogOpen)
  const close = useUiStore((s) => s.closeHausDialog)
  const gebaeude = useGebaeudeStore((s) => s.gebaeude)
  const gebaeudeSetzen = useGebaeudeStore((s) => s.gebaeudeSetzen)
  const [reiter, setReiter] = useState<Reiter>('punkte')
  const [dateiFehler, setDateiFehler] = useState<string | null>(null)

  if (!open) return null

  const REITER = reiterListe(t)
  const aktiv = REITER.find((r) => r.id === reiter)!

  const laden = async () => {
    setDateiFehler(null)
    const datei = await pickTextFile(acceptFuerGeraet('.avfacility,application/json'))
    if (!datei) return
    if (!gebaeudeEinlesen(datei.content, datei.name)) {
      setDateiFehler(
        t(
          'geb.file.unreadable',
          'That is not a building file of this tool, or it comes from a newer version. Nothing was taken over.',
        ),
      )
    }
  }

  const sichern = () =>
    downloadBlob(
      `${gebaeude.name.replace(/[^\p{L}\p{N}_-]+/gu, '-') || 'building'}.avfacility`,
      schreibeFacilityDatei(gebaeude, useProjectStore.getState().project.cables, {
        exportiertAm: new Date().toISOString(),
        app: 'cable-planner',
      }),
      'application/json',
    )

  return (
    <ModalShell
      open
      onClose={close}
      title={t('geb.dialog.title', 'Building')}
      titleIcon={<Icon icon={Building2} size="sm" />}
      maxWidth="6xl"
      scrollBody={false}
      footer={
        <div className="flex w-full items-center gap-3 text-cp-xs text-cp-text-muted">
          <span>{aktiv.titel}</span>
          <span className="ml-auto tabular-nums">{zaehler(reiter, t, format, gebaeude)}</span>
        </div>
      }
    >
      <div className="cp-haus flex h-[78vh] min-h-0 flex-col">
        <div className="zeile">
          <label>
            {t('geb.dialog.name', 'Name of the building')}
            <input
              value={gebaeude.name}
              onChange={(e) => gebaeudeSetzen({ ...gebaeude, name: e.target.value })}
            />
          </label>
          <button type="button" onClick={() => void laden()}>
            {t('geb.dialog.load', 'Load building file…')}
          </button>
          <button type="button" onClick={sichern}>
            {t('geb.dialog.save', 'Save building file…')}
          </button>
        </div>
        <nav className="reiter-leiste">
          {REITER.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setReiter(r.id)}
              aria-pressed={r.id === reiter}
              className={r.id === reiter ? 'reiter aktiv' : 'reiter'}
            >
              {r.titel}
            </button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {dateiFehler && <p className="fehler">{dateiFehler}</p>}
          <p className="frage">{aktiv.frage}</p>
          {reiter === 'punkte' && <Anschlusspunkte />}
          {reiter === 'raeume' && <Raeume />}
          {reiter === 'verteilung' && <Verteilung />}
          {reiter === 'trassen' && <Trassen />}
          {reiter === 'strecken' && <Strecken />}
          {reiter === 'schaltstellen' && <Schaltstellen />}
          {reiter === 'steuerung' && <Steuerung />}
          {reiter === 'maengel' && <Maengel />}
          {reiter === 'ansicht' && <Hausansicht />}
          {reiter === 'grundriss' && <GrundrissSicht />}
          {reiter === 'lageplan' && <GrundrissSicht lageplan />}
        </div>
      </div>
    </ModalShell>
  )
}
