// #1352 — Etagen und Raeume aus einem IFC-Modell (BIM) uebernehmen.
//
// Eine Datei waehlen, sehen, was kommt, uebernehmen. Keine Einstellungen:
// der Massstab ist der des Projekts (kalibrierter Plan oder Laengen-
// Schaetzung), die Lage rechts neben dem, was schon da ist.
//
// web-ifc (~6 MB + WASM) wird erst beim ersten Lesen geladen
// (lib/ifc/ifcLaden.ts) — dieser Dialog selbst ist klein und darf statisch
// in App.tsx haengen.

import { useState } from 'react'
import { AlertTriangle, Building2, FileUp } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import { ModalShell } from '../shared/ModalShell'
import { Icon } from '../shared/Icon'
import { Button } from '../shared/Button'
import { PanelHint } from '../shared/PanelHint'
import { infoDialog } from '../../lib/infoDialog'
import { useTranslation, format } from '../../lib/i18n'
import { acceptFuerGeraet } from '../../lib/pickFile'
import { DEFAULT_LENGTH_ESTIMATION } from '../../lib/cableLengthEstimate'
import { ifcInsProjekt } from '../../lib/ifc/ifcInsProjekt'
import type { IfcGebaeude } from '../../lib/ifc/ifcGebaeude'
import { cablePlannerApi } from '../../lib/bridge'

export const IfcImportDialog = () => {
  const t = useTranslation()
  const open = useUiStore((s) => s.ifcImportOpen)
  const close = useUiStore((s) => s.closeIfcImport)
  const importGebaeude = useProjectStore((s) => s.importGebaeude)
  const floors = useProjectStore((s) => s.project.floors)
  const locations = useProjectStore((s) => s.project.locations)
  const equipment = useProjectStore((s) => s.project.equipment)
  const metersPer100px = useProjectStore(
    (s) => s.project.metadata.lengthEstimation?.metersPer100px ?? DEFAULT_LENGTH_ESTIMATION.metersPer100px,
  )

  const [datei, setDatei] = useState<string | null>(null)
  const [gebaeude, setGebaeude] = useState<IfcGebaeude | null>(null)
  const [liest, setLiest] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  // #1357 — dieselbe Datei als Huelle im Gebaeude 3D verknuepfen (Vorgabe: ja).
  const [ifcDatei, setIfcDatei] = useState<File | null>(null)
  const [alsHuelle, setAlsHuelle] = useState(true)
  const setIfcModell = useProjectStore((s) => s.setIfcModell)
  const filePath = useProjectStore((s) => s.filePath)

  if (!open) return null

  const schliessen = () => {
    setDatei(null)
    setIfcDatei(null)
    setGebaeude(null)
    setFehler(null)
    close()
  }

  const onFile = async (files: FileList | null) => {
    const f = files?.[0]
    if (!f) return
    setDatei(f.name)
    setIfcDatei(f)
    setGebaeude(null)
    setFehler(null)
    setLiest(true)
    try {
      const { ifcDateiLesen } = await import('../../lib/ifc/ifcLaden')
      setGebaeude(await ifcDateiLesen(new Uint8Array(await f.arrayBuffer())))
    } catch {
      setFehler(t('ifcImport.failed', 'The file could not be read as an IFC model.'))
    } finally {
      setLiest(false)
    }
  }

  const ergebnis = gebaeude ? ifcInsProjekt(gebaeude, { floors, locations, equipment }, metersPer100px) : null
  const raeumeJeEtage = (name: string) => gebaeude?.raeume.filter((r) => r.etage === name).length ?? 0

  const uebernehmen = () => {
    if (!ergebnis) return
    if (ergebnis.neueRahmen.length > 0 || ergebnis.ergaenzt.length > 0) importGebaeude(ergebnis.floors, ergebnis.neueRahmen, ergebnis.ergaenzt)
    if (alsHuelle && ifcDatei) {
      const pfad = cablePlannerApi.ifcModel.pathForFile(ifcDatei)
      void cablePlannerApi.ifcModel.link(filePath, pfad).then((r) => r.ok && setIfcModell(r.verweis), () => {})
    }
    const n = ergebnis.neueRahmen.length
    const etagen = gebaeude?.etagen.length ?? 0
    schliessen()
    void infoDialog(t('ifcImport.doneTitle', 'Building imported'), {
      body: format(
        t('ifcImport.doneBody', '{rooms} room(s) on {floors} floor(s) added as frames. Open Building 3D to see them stacked.'),
        { rooms: n, floors: etagen },
      ),
      tone: 'success',
    })
  }

  return (
    <ModalShell
      open={open}
      onClose={schliessen}
      maxWidth="2xl"
      titleIcon={<Icon icon={Building2} size="md" />}
      title={t('ifcImport.title', 'Import IFC building')}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={schliessen}>{t('common.cancel', 'Cancel')}</Button>
          <Button variant="primary" onClick={uebernehmen} disabled={!ergebnis || (ergebnis.neueRahmen.length === 0 && ergebnis.ergaenzt.length === 0 && !(alsHuelle && ifcDatei))}>
            {t('ifcImport.apply', 'Add floors and rooms')}
          </Button>
        </div>
      }
    >
      <div className="space-y-3 p-1 text-cp-base">
        <PanelHint
          className="text-cp-xs text-cp-text-muted"
          text={t(
            'ifcImport.intro',
            "Takes the floors and rooms from an architect's IFC model: each room becomes a frame on its floor, true to size, with its room number. Walls and furniture stay in the model.",
          )}
        />
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-cp-control bg-cp-surface-2 px-2 py-1 text-cp-xs hover:bg-cp-surface-3">
          <Icon icon={FileUp} size="xs" /> {t('ifcImport.pick', 'Choose .ifc file…')}
          <input type="file" accept={acceptFuerGeraet('.ifc')} className="hidden" onChange={(e) => void onFile(e.target.files)} />
        </label>
        {datei && <span className="ml-2 text-cp-xs text-cp-text-muted">{datei}</span>}

        {liest && <p className="text-cp-xs text-cp-text-muted">{t('ifcImport.reading', 'Reading the model…')}</p>}
        {fehler && (
          <div className="flex items-center gap-1 text-cp-xs text-cp-danger">
            <Icon icon={AlertTriangle} size="xs" /> {fehler}
          </div>
        )}

        {gebaeude && ergebnis && (
          <>
            <p className="text-cp-xs">
              {format(t('ifcImport.summary', '{schema}: {floors} floor(s), {rooms} room(s).'), {
                schema: gebaeude.schema,
                floors: gebaeude.etagen.length,
                rooms: gebaeude.raeume.length,
              })}
            </p>
            {gebaeude.etagen.length > 0 && (
              <table className="block w-full overflow-x-auto text-cp-xs">
                <thead className="text-left text-cp-text-muted">
                  <tr>
                    <th className="py-1">{t('ifcImport.col.floor', 'Floor')}</th>
                    <th>{t('ifcImport.col.height', 'Height')}</th>
                    <th>{t('ifcImport.col.rooms', 'Rooms')}</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Oben die oberste Etage, wie im Gebaeudeschnitt. */}
                  {[...gebaeude.etagen].sort((a, b) => (b.elevationM ?? 0) - (a.elevationM ?? 0)).map((e) => (
                    <tr key={e.name} className="border-t border-cp-border-muted">
                      <td className="py-1 pr-2">{e.name}</td>
                      <td className="pr-2">{e.elevationM !== undefined ? `${e.elevationM.toFixed(2)} m` : '—'}</td>
                      <td>{raeumeJeEtage(e.name)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <label className="flex items-center gap-1 text-cp-xs text-cp-text-secondary">
              <input type="checkbox" checked={alsHuelle} onChange={(e) => setAlsHuelle(e.target.checked)} />
              {t('ifcImport.asShell', 'Also show the model as a see-through shell in Building 3D (the file is linked, not copied)')}
            </label>
            {gebaeude.raeume.length === 0 && (
              <p className="text-cp-xs text-cp-warn">
                {t('ifcImport.noRooms', 'The model has no rooms (IfcSpace). Ask the architect for an export with rooms.')}
              </p>
            )}
            {ergebnis.schonDa > 0 && (
              <p className="text-cp-xs text-cp-text-muted">
                {format(t('ifcImport.already', '{n} room(s) are already in the project and stay as they are.'), { n: ergebnis.schonDa })}
              </p>
            )}
            {gebaeude.ohneGeometrie.length > 0 && (
              <p className="text-cp-xs text-cp-warn">
                {format(t('ifcImport.noGeometry', 'Without a shape in the model, not imported: {rooms}'), {
                  rooms: gebaeude.ohneGeometrie.join(', '),
                })}
              </p>
            )}
          </>
        )}
      </div>
    </ModalShell>
  )
}
