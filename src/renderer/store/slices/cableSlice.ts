import { trennstelle } from '../../lib/trennstelle'
import type { StateCreator } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type { Cable } from '../../types/cable'
import type { Port } from '../../types/equipment'
import { autoRouteUpdates } from '../autoRouteUpdates'
import { useUiStore } from '../uiStore'
import {
  cableTypePatchFromPorts,
  isBidirectionalCableType,
} from '../../lib/cableInheritance'
import { detectLayerForConnector } from '../../lib/cableLayers'
import { cablesEndingAt, targetKey } from '../../lib/portOccupancy'
import { portRichtung, richteVerbindungAus } from '../../lib/connectionDirection'
import { computeCableNumbers, nextCableNumber } from '../../lib/cableNumbering'
import { estimateAllCableLengths, DEFAULT_LENGTH_ESTIMATION } from '../../lib/cableLengthEstimate'
import { laengenKontext } from '../../lib/laengenKontext'
import { isProjectLocked, touchProject } from '../projectStoreHelpers'
import { planeEinfuegen } from '../../lib/adapterEinfuegen'
import type { AdapterSpec } from '../../types/adapter'
import type { ProjectState } from '../projectStore'

/**
 * #308 — Cable-Slice (Phase 1). Die zentrale Cable-Create-Pipeline:
 * queueConnection (mit Port-Conflict-Check), resolvePortConflictByReplace,
 * cancelPortConflict, closeCableDialog, createCableFromPending, updateCable.
 *
 * deleteCable und reconnectCable bleiben vorerst in projectStore.ts —
 * deleteSelected ist quer-funktional (Equipment/Cable/Location) und
 * gehoert in keine Single-Domain-Slice.
 */

type CableDraft = Pick<Cable, 'name' | 'type' | 'length' | 'color' | 'notes'> &
  Partial<Pick<Cable, 'cableSpecId' | 'standard' | 'needsConverter' | 'terminationFrom' | 'terminationTo'>>

export type CableSlice = Pick<
  ProjectState,
  | 'queueConnection'
  | 'resolvePortConflictByReplace'
  | 'cancelPortConflict'
  | 'closeCableDialog'
  | 'createCableFromPending'
  | 'addCablesBulk'
  | 'updateCable'
  | 'setCableWaypointsBatch'
  | 'buendleKabel'
  | 'renumberCables'
  | 'deleteCable'
  | 'reconnectCable'
  | 'estimateCableLengths'
  | 'adapterEinsetzen'
  | 'kabelTeilen'
>

export const createCableSlice: StateCreator<ProjectState, [], [], CableSlice> = (set, get) => ({
  kabelTeilen: (kabel, punkt, weg, name, meter) =>
    set((state) => {
      const projekt = state.project
      if (isProjectLocked(state) || !projekt.cables.includes(kabel) || projekt.checkState?.cables[kabel.id]) return state
      const teile = trennstelle(kabel, punkt, weg, name, meter, uuidv4(), uuidv4())
      if (!teile) return state
      const schema = projekt.metadata.cableNumbering
      if (schema?.enabled) teile.nach.cableNumber = nextCableNumber(projekt.cables, schema, kabel.layer)
      return {
        project: touchProject({
          ...projekt,
          equipment: [...projekt.equipment, teile.geraet],
          cables: projekt.cables.flatMap(c => c === kabel ? [teile.vor, teile.nach] : [c]),
        }),
        selectedCableId: undefined,
      }
    }),

  // ── #876 — den Adapter einsetzen ────────────────────────────────────────
  //
  // EIN `set`, und darum EIN Undo-Schritt. Die naheliegende Fassung waere
  // `addEquipment` + `deleteCable` + zweimal Kabel anlegen gewesen; die
  // faende der Verlauf als vier Aenderungen vor, die nur deshalb zu einer
  // werden, weil sie zufaellig innerhalb von 200 ms passieren
  // (`projectHistory` koalesziert nach Zeit). „Ein Klick fuegt ein, ein Undo
  // entfernt alles" darf nicht an einer Uhr haengen.
  //
  // Die Rechnung selbst steht in `lib/adapterEinfuegen.ts` und ist rein; hier
  // entstehen nur die Ids und der neue Projektstand.
  adapterEinsetzen: (kabelId: string, spec: AdapterSpec) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      const kabel = state.project.cables.find((c) => c.id === kabelId)
      if (!kabel) return state

      const plan = planeEinfuegen(
        kabel,
        spec,
        { geraet: uuidv4(), kabelVor: uuidv4(), kabelNach: uuidv4() },
        state.project.equipment.find((e) => e.id === kabel.fromEquipmentId),
        state.project.equipment.find((e) => e.id === kabel.toEquipmentId),
      )

      // Die Nummerierung gilt auch hier. Sie steht im Schema des Projekts,
      // und zwei Kabel ohne Nummer zwischen lauter nummerierten sind auf
      // dem Etikett die zwei, die niemand zuordnen kann. Das erste Stueck
      // erbt die Nummer des alten Laufs — es IST der alte Lauf, nur kuerzer;
      // das zweite bekommt die naechste freie.
      const numbering = state.project.metadata.cableNumbering
      if (numbering?.enabled) {
        plan.kabelVor.cableNumber = kabel.cableNumber
        plan.kabelNach.cableNumber = nextCableNumber(
          state.project.cables,
          numbering,
          plan.kabelNach.layer,
        )
      }

      return {
        project: touchProject({
          ...state.project,
          equipment: [...state.project.equipment, plan.geraet],
          // Das alte Kabel faellt an SEINER Stelle und die beiden neuen
          // ruecken nach: so bleibt die Reihenfolge der Kabelliste die, die
          // jemand kennt, statt dass der Lauf ans Ende springt.
          cables: state.project.cables.flatMap((c) =>
            c.id === kabelId ? [plan.kabelVor, plan.kabelNach] : [c],
          ),
        }),
        selectedCableId: undefined,
      }
    }),

  queueConnection: (roh, rohWaypoints) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      // #1029 — Eine Stelle fuer alle Wege (Ziehen, Klicken, Tastatur,
      // Eigenschaften): alles laeuft danach von sendend nach empfangend. Die
      // Knicke wurden in Zeichenrichtung aufgenommen und drehen mit.
      // #1219 — Eingang→Eingang und Ausgang→Ausgang sperren nicht mehr: die
      // Verbindung bleibt in Zeichenrichtung, und der Kabel-Dialog nennt den
      // Widerspruch (`richtungsWiderspruch`). Hinweis statt Sperre.
      const ausrichtung = richteVerbindungAus(state.project.equipment, roh)
      let connection = ausrichtung.ok ? ausrichtung.connection : roh
      let umgedreht = ausrichtung.ok ? ausrichtung.umgedreht : false
      // #1212 — Ein bidirektionaler Port traegt ein Kabel herein UND eins
      // hinaus. Ist er als Ziel schon belegt, darf die neue Verbindung von
      // ihm ausgehen: Zwischen zwei bidirektionalen Ports ist die Richtung
      // frei, also drehen wir sie, sofern das andere Ende dann frei ist.
      const zielRef = { equipmentId: connection.target ?? '', portId: connection.targetHandle ?? '' }
      const quellRef = { equipmentId: connection.source ?? '', portId: connection.sourceHandle ?? '' }
      if (
        portRichtung(state.project.equipment, connection.target, connection.targetHandle) === 'bidirectional' &&
        portRichtung(state.project.equipment, connection.source, connection.sourceHandle) === 'bidirectional' &&
        cablesEndingAt(state.project.cables, zielRef).length > 0 &&
        cablesEndingAt(state.project.cables, quellRef).length === 0
      ) {
        connection = {
          ...connection,
          source: connection.target,
          sourceHandle: connection.targetHandle,
          target: connection.source,
          targetHandle: connection.sourceHandle,
        }
        umgedreht = !umgedreht
      }
      const waypoints = umgedreht && rohWaypoints ? [...rohWaypoints].reverse() : rohWaypoints
      // #294 — Port-Konflikt-Check. Wenn am ZIEL-Port bereits ein Kabel
      // steckt, oeffnen wir den PortConflictDialog statt direkt den
      // CableDialog. Source-Ports werden bewusst NICHT geprueft — Outputs
      // koennen sinnvoll mehrere parallele Kabel speisen (1-zu-n).
      //
      // #595 — Geprueft wird das Paar aus Geraet UND Port. Vorher zaehlte nur
      // die Port-ID; die ist aber lediglich innerhalb eines Geraets eindeutig.
      // Zwei Geraete aus derselben Vorlage teilen sich ihre Port-IDs, deshalb
      // galt der Eingang des zweiten Geraets als belegt, sobald am ersten ein
      // Kabel hing.
      const conflictingCables = cablesEndingAt(state.project.cables, {
        equipmentId: connection.target ?? '',
        portId: connection.targetHandle ?? '',
      })
      if (conflictingCables.length > 0) {
        return {
          portConflict: {
            connection,
            waypoints,
            conflictingCableIds: conflictingCables.map((c) => c.id),
          },
        }
      }
      return {
        pendingConnection: connection,
        pendingWaypoints: waypoints && waypoints.length > 0 ? waypoints : undefined,
        showCableDialog: true,
      }
    }),
  resolvePortConflictByReplace: () =>
    set((state) => {
      if (!state.portConflict) return state
      const { connection, waypoints, conflictingCableIds } = state.portConflict
      const conflictSet = new Set(conflictingCableIds)
      return {
        project: touchProject({
          ...state.project,
          cables: state.project.cables.filter((c) => !conflictSet.has(c.id)),
        }),
        pendingConnection: connection,
        pendingWaypoints: waypoints && waypoints.length > 0 ? waypoints : undefined,
        showCableDialog: true,
        portConflict: undefined,
      }
    }),
  cancelPortConflict: () => set({ portConflict: undefined }),
  closeCableDialog: () =>
    set({ pendingConnection: undefined, pendingWaypoints: undefined, showCableDialog: false }),
  createCableFromPending: (draft: CableDraft) =>
    set((state) => {
      // #295 — Hard-Block bei finalized/viewer-Mode. queueConnection blockt
      // schon das Setzen von pendingConnection, aber falls der Lock zwischen
      // den beiden Calls hineinkommt (Race) oder pendingConnection von
      // anderem Pfad gesetzt wurde, fangen wir das hier nochmal.
      if (isProjectLocked(state)) {
        return { pendingConnection: undefined, pendingWaypoints: undefined, showCableDialog: false }
      }
      if (!state.pendingConnection || !state.pendingConnection.source || !state.pendingConnection.target) {
        return { pendingConnection: undefined, pendingWaypoints: undefined, showCableDialog: false }
      }

      const ui = useUiStore.getState()
      // v7.9.85 / #123 — Layer-Auto-Detect aus dem Cable-Type.
      // v7.9.95: Fallback ist 'other', also nie undefined.
      const autoLayer = detectLayerForConnector(draft.type)
      const cable: Cable = {
        id: uuidv4(),
        name: draft.name,
        type: draft.type,
        length: draft.length,
        color: draft.color,
        fromEquipmentId: state.pendingConnection.source,
        fromPortId: state.pendingConnection.sourceHandle ?? '',
        toEquipmentId: state.pendingConnection.target,
        toPortId: state.pendingConnection.targetHandle ?? '',
        notes: draft.notes,
        cableSpecId: draft.cableSpecId,
        standard: draft.standard,
        needsConverter: draft.needsConverter,
        terminationFrom: draft.terminationFrom,
        terminationTo: draft.terminationTo,
        routing: ui.defaultRouting,
        arrowEnd: ui.defaultArrow,
        // Inherently two-way cable types get the bidirectional flag set
        // by default (issue #67). The user can still untick it in
        // CableProperties if they want to show a one-way arrow anyway.
        bidirectional: isBidirectionalCableType(draft.type),
        strokeWidth: 2.5,
        waypoints: state.pendingWaypoints,
        layer: autoLayer,
      }

      // Auto-Kabelnummerierung: naechste freie Nummer vergeben wenn das
      // Projekt-Schema aktiv ist. Bestehende Kabel bleiben unveraendert.
      const numbering = state.project.metadata.cableNumbering
      if (numbering?.enabled) {
        cable.cableNumber = nextCableNumber(state.project.cables, numbering, autoLayer)
      }

      return {
        project: touchProject({
          ...state.project,
          cables: [...state.project.cables, cable],
        }),
        pendingConnection: undefined,
        pendingWaypoints: undefined,
        showCableDialog: false,
        selectedCableId: cable.id,
      }
    }),
  addCablesBulk: (drafts) => {
    // #378 — Atomarer Bulk-Add. Returns Statistik fuer den Aufrufer
    // (Dialog zeigt 'X Kabel angelegt, Y uebersprungen weil Ziel-Port belegt').
    // Wir berechnen alles innerhalb des set()-Callbacks, sammeln die
    // Stats in einer Closure-Variable und liefern sie nach set() zurueck.
    let result = { created: 0, skipped: 0, skippedReasons: [] as string[] }
    let updatedAny = false
    set((state) => {
      if (isProjectLocked(state)) {
        result = { created: 0, skipped: drafts.length, skippedReasons: ['Projekt gesperrt.'] }
        return state
      }
      const ui = useUiStore.getState()
      // Aktueller Belegungs-Snapshot der Ziel-Ports. Wir muessen ihn
      // innerhalb der Schleife inkrementell aktualisieren, weil ein und
      // derselbe Bulk-Aufruf zwei Kabel auf den gleichen Ziel-Port setzen
      // koennte — das soll als 'skipped' gelten.
      //
      // #595 — Der Schluessel ist Geraet + Port. Vorher stand nur die Port-ID
      // darin; zwei Geraete aus derselben Vorlage teilen die aber, wodurch das
      // zweite Kabel faelschlich als 'Ziel-Port belegt' uebersprungen wurde.
      const occupiedTargets = new Set(state.project.cables.map(targetKey))
      const newCables: Cable[] = []
      for (const draft of drafts) {
        if (!draft.fromPortId || !draft.toPortId) {
          result.skipped++
          result.skippedReasons.push('Port-IDs fehlen.')
          continue
        }
        if (occupiedTargets.has(targetKey(draft))) {
          result.skipped++
          result.skippedReasons.push(`Ziel-Port ${draft.toPortId} bereits belegt.`)
          continue
        }
        const autoLayer = detectLayerForConnector(draft.type)
        const cable: Cable = {
          id: uuidv4(),
          name: draft.name,
          type: draft.type,
          length: draft.length,
          color: draft.color,
          fromEquipmentId: draft.fromEquipmentId,
          fromPortId: draft.fromPortId,
          toEquipmentId: draft.toEquipmentId,
          toPortId: draft.toPortId,
          notes: draft.notes,
          cableSpecId: draft.cableSpecId,
          standard: draft.standard,
          needsConverter: draft.needsConverter,
          terminationFrom: draft.terminationFrom,
          terminationTo: draft.terminationTo,
          routing: ui.defaultRouting,
          arrowEnd: ui.defaultArrow,
          bidirectional: isBidirectionalCableType(draft.type),
          strokeWidth: 2.5,
          layer: autoLayer,
        }
        newCables.push(cable)
        occupiedTargets.add(targetKey(draft))
        result.created++
      }
      if (newCables.length === 0) return state
      updatedAny = true
      return {
        project: touchProject({
          ...state.project,
          cables: [...state.project.cables, ...newCables],
        }),
      }
    })
    if (!updatedAny && result.created > 0) {
      // Sollte nicht passieren — Safety: created>0 ohne updatedAny waere ein Bug.
      result.created = 0
    }
    return result
  },
  updateCable: (id, patch) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      // v7.9.125 — wenn CableProperties einen Endpoint umsetzt (eq/port-id),
      // muss die Connector-Type-Inheritance auch hier greifen.
      // updateCable wird sonst nur fuer Name/Color/Notes/etc. genutzt
      // — die brauchen kein Typ-Update.
      const endpointChanged =
        patch.fromEquipmentId !== undefined ||
        patch.fromPortId !== undefined ||
        patch.toEquipmentId !== undefined ||
        patch.toPortId !== undefined
      const inheritType =
        endpointChanged && useUiStore.getState().inheritCableTypeFromPort
      return {
        project: touchProject({
          ...state.project,
          cables: state.project.cables.map((item) => {
            if (item.id !== id) return item
            const merged = { ...item, ...patch }
            // Bedarf 13 — wer die Laenge von HAND setzt, loescht damit ihre
            // Herkunft. Ohne diese Zeile bliebe eine berichtigte Laenge als
            // „ueberholte Schaetzung" stehen, und der Befund waere unbeirrbar:
            // man koennte ihn nicht abstellen, indem man die Zahl korrigiert.
            if (patch.length !== undefined && patch.lengthDerivedFrom === undefined) {
              delete (merged as { lengthDerivedFrom?: unknown }).lengthDerivedFrom
            }
            if (!inheritType) return merged
            const typePatch = cableTypePatchFromPorts(merged, state.project.equipment)
            return typePatch ? { ...merged, ...typePatch } : merged
          }),
        }),
      }
    }),
  setCableWaypointsBatch: (byId) =>
    set((state) => {
      if (isProjectLocked(state) || byId.size === 0) return state
      const project = touchProject({
        ...state.project,
        cables: state.project.cables.map((item) =>
          byId.has(item.id) ? { ...item, waypoints: byId.get(item.id) } : item,
        ),
      })
      autoRouteUpdates.add(project)
      return { project }
    }),
  buendleKabel: (byId) =>
    set((state) => {
      if (isProjectLocked(state) || byId.size === 0) return state
      return {
        project: touchProject({
          ...state.project,
          cables: state.project.cables.map((item) =>
            byId.has(item.id)
              ? { ...item, routing: 'orthogonal' as const, waypoints: byId.get(item.id) }
              : item,
          ),
        }),
      }
    }),
  renumberCables: () =>
    set((state) => {
      if (isProjectLocked(state)) return state
      const scheme = state.project.metadata.cableNumbering
      if (!scheme) return state
      const numbers = computeCableNumbers(
        state.project.cables,
        state.project.equipment,
        scheme,
      )
      return {
        project: touchProject({
          ...state.project,
          cables: state.project.cables.map((c) => ({
            ...c,
            cableNumber: numbers[c.id] ?? c.cableNumber,
          })),
        }),
      }
    }),
  estimateCableLengths: () => {
    const state = get()
    if (isProjectLocked(state)) return 0
    const scheme = state.project.metadata.lengthEstimation ?? DEFAULT_LENGTH_ESTIMATION
    const { updates, origins } = estimateAllCableLengths(
      state.project.cables,
      state.project.equipment,
      scheme,
      laengenKontext(state.project),
    )
    if (updates.size === 0) return 0
    set((s) => ({
      project: touchProject({
        ...s.project,
        cables: s.project.cables.map((c) =>
          updates.has(c.id)
            // Bedarf 13 — die Herkunft wird MITGESCHRIEBEN. Ohne sie sieht eine
            // geschaetzte Laenge aus wie eine gemessene, und ein verschobenes
            // Geraet macht sie still falsch.
            ? { ...c, length: updates.get(c.id)!, lengthDerivedFrom: origins.get(c.id) }
            : c,
        ),
      }),
    }))
    return updates.size
  },
  deleteCable: (id) =>
    set((state) => {
      if (isProjectLocked(state)) return state
      return {
        project: touchProject({
          ...state.project,
          cables: state.project.cables.filter((item) => item.id !== id),
        }),
        selectedCableId: state.selectedCableId === id ? undefined : state.selectedCableId,
      }
    }),
  reconnectCable: (cableId, endpoint, equipmentId, portId) =>
    set((state) => {
      const cable = state.project.cables.find((c) => c.id === cableId)
      if (!cable) return state

      // v7.9.113 / Issue #232 — Label-Swap-Feature.
      // Wenn swapLabelsOnReconnect aktiv:
      //   - Alter Port (von dem das Kabel weg-gesteckt wird) bekommt
      //     seinen originalName zurueck.
      //   - Neuer Port (auf den das Kabel gesteckt wird) bekommt den
      //     User-Namen des alten Ports.
      // Spart dem User Copy/Paste beim Umstecken.
      const swap = useUiStore.getState().swapLabelsOnReconnect
      const oldEquipmentId = endpoint === 'source' ? cable.fromEquipmentId : cable.toEquipmentId
      const oldPortId = endpoint === 'source' ? cable.fromPortId : cable.toPortId

      let equipment = state.project.equipment
      if (swap && oldPortId && (oldEquipmentId !== equipmentId || oldPortId !== portId)) {
        // Lokale Lookups: alter Port + neuer Port.
        const findPort = (eqId: string, pId: string) => {
          const eq = state.project.equipment.find((e) => e.id === eqId)
          if (!eq) return null
          const isInput = eq.inputs.some((p) => p.id === pId)
          const list = isInput ? eq.inputs : eq.outputs
          const port = list.find((p) => p.id === pId)
          return port ? { eq, port, isInput } : null
        }
        const oldHit = findPort(oldEquipmentId, oldPortId)
        const newHit = findPort(equipmentId, portId)
        if (oldHit && newHit) {
          const userName = oldHit.port.name
          const oldRevert = oldHit.port.originalName ?? oldHit.port.name
          // Nur swappen wenn der alte Port tatsaechlich einen vom User
          // veraenderten Namen hat (sonst gibt's nichts zu uebernehmen).
          if (userName !== oldRevert) {
            equipment = state.project.equipment.map((eq) => {
              const isOldEq = eq.id === oldHit.eq.id
              const isNewEq = eq.id === newHit.eq.id
              if (!isOldEq && !isNewEq) return eq
              const patchList = (
                ports: Port[],
                portIdToMatch: string,
                newName: string,
              ): Port[] => ports.map((p) => (p.id === portIdToMatch ? { ...p, name: newName } : p))
              let next = eq
              if (isOldEq) {
                next = {
                  ...next,
                  inputs: oldHit.isInput
                    ? patchList(next.inputs, oldHit.port.id, oldRevert)
                    : next.inputs,
                  outputs: !oldHit.isInput
                    ? patchList(next.outputs, oldHit.port.id, oldRevert)
                    : next.outputs,
                }
              }
              if (isNewEq) {
                next = {
                  ...next,
                  inputs: newHit.isInput
                    ? patchList(next.inputs, newHit.port.id, userName)
                    : next.inputs,
                  outputs: !newHit.isInput
                    ? patchList(next.outputs, newHit.port.id, userName)
                    : next.outputs,
                }
              }
              return next
            })
          }
        }
      }

      const inheritType = useUiStore.getState().inheritCableTypeFromPort
      const cables = state.project.cables.map((c) => {
        if (c.id !== cableId) return c
        const moved =
          endpoint === 'source'
            ? { ...c, fromEquipmentId: equipmentId, fromPortId: portId }
            : { ...c, toEquipmentId: equipmentId, toPortId: portId }
        if (!inheritType) return moved
        // Nur ein anderer Stecker am neuen Port aendert den Kabeltyp. Bleibt
        // der Stecker gleich (BNC -> BNC), behaelt das Kabel seinen Typ:
        // auch einer, der von der Ableitung abweicht, ist Absicht.
        const connectorOf = (eqId: string, pId: string) => {
          const eq = equipment.find((e) => e.id === eqId)
          return [...(eq?.inputs ?? []), ...(eq?.outputs ?? [])].find((p) => p.id === pId)?.connectorType
        }
        if (connectorOf(oldEquipmentId, oldPortId) === connectorOf(equipmentId, portId)) return moved
        const patch = cableTypePatchFromPorts(moved, equipment)
        return patch ? { ...moved, ...patch } : moved
      })

      return {
        project: touchProject({
          ...state.project,
          equipment,
          cables,
        }),
      }
    }),
})
