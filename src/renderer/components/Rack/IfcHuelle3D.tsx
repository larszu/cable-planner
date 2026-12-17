/**
 * #1357 — das verknuepfte IFC-Modell als halbtransparente Huelle im
 * Gebaeude 3D: laden (Worker), zeichnen, Stuetzpunkte darauf setzen.
 *
 * Unter `Rack/`, weil es three.js braucht; erreicht nur aus dem lazy
 * geladenen `Gebaeude3DDialog`. Das Lesen selbst (web-ifc) liegt im Worker
 * (`lib/ifc/ifcHuelleWorker.ts`) und kommt erst, wenn ein Modell da ist.
 */
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, type Mesh } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { etagenSchluessel } from '../../lib/etagen'
import type { HuellenArt, IfcHuelle } from '../../lib/ifc/ifcHuelle'
import type { HuellenLage } from '../../lib/ifc/huellenLage'
import type { Punkt3D } from '../../lib/gebaeudeSzene'
import { bvhBauen, schnellerRaycast, treffSnap } from './huellenBvh'

const MATERIAL: Record<HuellenArt, { farbe: string; deckkraft: number }> = {
  wand: { farbe: '#94a3b8', deckkraft: 0.16 },
  boden: { farbe: '#94a3b8', deckkraft: 0.1 },
  decke: { farbe: '#94a3b8', deckkraft: 0.08 },
  fenster: { farbe: '#7dd3fc', deckkraft: 0.35 },
  tuer: { farbe: '#d6a76c', deckkraft: 0.3 },
}

export const IfcHuelleSzene = ({
  huelle,
  lage,
  verborgeneEtagen,
  durchsicht,
  onFlaeche,
}: {
  huelle: IfcHuelle
  lage: HuellenLage
  verborgeneEtagen: ReadonlySet<string>
  /** Durchsicht: die Decken fallen weg, man schaut von oben in die Etage. */
  durchsicht: boolean
  /** Gesetzt, solange ein Kabel gefuehrt wird: Klick auf Wand oder Decke setzt einen Stuetzpunkt. */
  onFlaeche?: (p: Punkt3D) => void
}) => {
  // Die Geometrie zeigt auf die Puffer aus dem Worker — keine Kopie.
  const netze = useMemo(
    () =>
      huelle.teile.map((t) => {
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(t.positionen, 3))
        g.setIndex(new BufferAttribute(t.indizes, 1))
        return { t, g }
      }),
    [huelle],
  )
  useEffect(() => () => netze.forEach((n) => n.g.dispose()), [netze])
  // Suchbaum nur, solange ein Kabel gefuehrt wird (dann gibt es Strahlen), und nur fuer Netze bis zur Grenze.
  const klickAktiv = !!onFlaeche
  const beschleunigt = useMemo(
    () => (klickAktiv ? new Set(netze.filter(({ g }) => bvhBauen(g)).map(({ g }) => g)) : new Set<BufferGeometry>()),
    [netze, klickAktiv],
  )
  const klick = onFlaeche
    ? (e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 4) return
        e.stopPropagation()
        // Treffer auf Ecke oder Kante einrasten (Toleranz 15 cm), sonst der Treffpunkt selbst.
        const s = e.face && 'geometry' in e.object ? treffSnap(e.object as Mesh, e.face, e.point) : undefined
        const p = s?.punkt ?? [e.point.x, e.point.y, e.point.z]
        onFlaeche({ x: p[0], y: p[1], z: p[2] })
      }
    : undefined
  return (
    <>
      {netze
        .filter(({ t }) => !(t.etage != null && verborgeneEtagen.has(etagenSchluessel(t.etage))))
        .filter(({ t }) => !(durchsicht && t.art === 'decke'))
        .map(({ t, g }) => {
          const mat = MATERIAL[t.art]
          return (
            <mesh
              key={`${t.art}-${t.etage ?? ''}`}
              geometry={g}
              position={[lage.tx, lage.dy(t.etage), lage.tz]}
              scale={[lage.s, 1, lage.s]}
              // Ohne Klick-Aufgabe nimmt die Huelle keinen Strahl: ein Netz
              // mit Millionen Dreiecken bei jeder Mausbewegung zu pruefen,
              // kostete mehr als das Zeichnen.
              {...(klick && (t.art === 'wand' || t.art === 'decke') ? { onClick: klick, ...(beschleunigt.has(g) ? { raycast: schnellerRaycast } : {}) } : { raycast: () => null })}
              renderOrder={1}
            >
              {/* Flach schattiert aus der Bildschirm-Ableitung: keine Normalen
                  im Speicher, und Kanten bleiben trotzdem lesbar. */}
              <meshStandardMaterial
                color={mat.farbe}
                transparent
                opacity={mat.deckkraft}
                depthWrite={false}
                side={DoubleSide}
                flatShading
              />
            </mesh>
          )
        })}
    </>
  )
}
