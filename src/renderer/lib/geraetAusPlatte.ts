import type { EquipmentItem, Port } from '../types/equipment'
import { hatPlattenSeiten, plattenSeite } from './patchPanel'

export function gezeichnet(p: Port) {
  return [p.panelPosX, p.panelPosY].every(v => v !== undefined && v >= 0 && v <= 1)
}

/** Nur die Zeichnung übernehmen. Keine Inventar-IDs, Netzadressen,
 * Steuerbefehle oder Verknüpfungen des Vorlagegeräts kopieren. */
export function geraetAusPlatte(vorlage: EquipmentItem, name: string, neu: () => string) {
  const paar = hatPlattenSeiten(vorlage)
  const seite = plattenSeite(vorlage)
  function ports(liste: Port[]): Port[] {
    return liste.filter((p, i) => gezeichnet(paar ? vorlage[seite][i] : p)).map(p => ({
      id: neu(), name: p.name, type: p.type, connectorType: p.connectorType,
      direction: p.direction, gender: p.gender, standard: p.standard,
      panelPosX: p.panelPosX, panelPosY: p.panelPosY, rackSide: p.rackSide,
      ausschnittMm: p.ausschnittMm, fiberClass: p.fiberClass, fiberConnector: p.fiberConnector,
      pinout: p.pinout?.map(pin => ({ ...pin })), pinoutSource: p.pinoutSource,
    }))
  }
  const inputs = ports(vorlage.inputs)
  const outputs = ports(vorlage.outputs)
  if (!name.trim() || !(inputs.length + outputs.length) || !vorlage.widthMm || !vorlage.heightMm) return
  return {
    name: name.trim(), category: vorlage.category, isPatchPanel: paar,
    width: vorlage.width ?? 220, height: vorlage.height ?? 84,
    widthMm: vorlage.widthMm, heightMm: vorlage.heightMm,
    frontplatte: vorlage.frontplatte ? { ...vorlage.frontplatte } : undefined,
    inputs, outputs,
  }
}
