/**
 * #1374, facility#25 — das Haus in 3D: Etagen, Raeume, Verteiler, Hausstrecken.
 *
 * Unter `Rack/`, weil es three.js braucht; erreicht nur aus der lazy
 * geladenen `Hausansicht`. Gerechnet wird hier nichts: die Szene kommt fertig
 * aus `haus/hausSzene.ts`, die Hoehen aus derselben Rechnung wie die der
 * Show-Orte.
 */
import { useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { BoxGeometry } from 'three'
import { Edges, Html, Line, OrbitControls } from '@react-three/drei'
import type { HausSzene, HausSzeneRaum } from '../../haus/hausSzene'
import type { VerteilerStatus } from '../../haus/modell'

const STATUS_FARBE: Record<VerteilerStatus | 'offen', string> = {
  geplant: '#94a3b8',
  aufgebaut: '#38bdf8',
  keinAufbau: '#ef4444',
  eigenmessung: '#22c55e',
  offen: '#cbd5e1',
}

const RaumKasten = ({ r, gewaehlt, onWaehlen }: { r: HausSzeneRaum; gewaehlt: boolean; onWaehlen: (id: string) => void }) => {
  const kasten = useMemo(() => new BoxGeometry(r.breite, r.hoehe, r.tiefe), [r.breite, r.hoehe, r.tiefe])
  const farbe = r.lageAngenommen || r.etageFehlt ? '#a3a3a3' : '#38bdf8'
  return (
    <mesh
      geometry={kasten}
      position={[r.x + r.breite / 2, r.y + r.hoehe / 2, r.z + r.tiefe / 2]}
      onClick={(e) => {
        if (e.delta > 4) return
        e.stopPropagation()
        onWaehlen(r.id)
      }}
    >
      <meshStandardMaterial color={farbe} transparent opacity={gewaehlt ? 0.35 : 0.16} depthWrite={false} />
      <Edges geometry={kasten} color={gewaehlt ? '#f59e0b' : farbe} />
      <Html center distanceFactor={Math.max(r.breite, 12)} style={{ pointerEvents: 'none' }}>
        <span className="text-cp-xs" style={{ whiteSpace: 'nowrap', color: 'var(--cp-text)' }}>
          {r.name}
        </span>
      </Html>
    </mesh>
  )
}

export const Haus3D = ({ szene }: { szene: HausSzene }) => {
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const u = szene.umriss
  const mitte: [number, number, number] = u ? [(u.minX + u.maxX) / 2, (u.minY + u.maxY) / 2, (u.minZ + u.maxZ) / 2] : [0, 0, 0]
  const abstand = u ? Math.max(u.maxX - u.minX, u.maxZ - u.minZ, u.maxY - u.minY, 10) * 1.6 : 20
  return (
    <Canvas
      camera={{ position: [mitte[0] + abstand * 0.7, mitte[1] + abstand * 0.6, mitte[2] + abstand], fov: 45, near: 0.1, far: abstand * 20 }}
      onPointerMissed={() => setGewaehlt(null)}
    >
      <ambientLight intensity={1.1} />
      <directionalLight position={[abstand, abstand * 2, abstand]} intensity={0.8} />
      <OrbitControls target={mitte} makeDefault />
      {szene.raeume.map((r) => (
        <RaumKasten key={r.id} r={r} gewaehlt={gewaehlt === r.id} onWaehlen={setGewaehlt} />
      ))}
      {szene.verteiler.map((v) => (
        <mesh key={v.id} position={[v.pos.x, v.pos.y, v.pos.z]}>
          <sphereGeometry args={[0.45, 16, 12]} />
          <meshStandardMaterial color={STATUS_FARBE[v.status ?? 'offen']} />
          <Html position={[0, 0.8, 0]} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
            <span className="text-cp-xs" style={{ whiteSpace: 'nowrap', color: 'var(--cp-text)' }}>
              {v.kennung}
            </span>
          </Html>
        </mesh>
      ))}
      {szene.strecken.map((s) => (
        <Line
          key={s.id}
          points={[
            [s.von.x, s.von.y, s.von.z],
            [s.nach.x, s.nach.y, s.nach.z],
          ]}
          color={s.etagenwechsel ? '#f59e0b' : '#64748b'}
          lineWidth={2}
        />
      ))}
    </Canvas>
  )
}
