/**
 * #1410 — eine LAS-Punktwolke als Kulisse im Gebaeude 3D: Knopf zum Laden
 * (Worker), Punkte zeichnen. Keine Messung, nicht im Projekt gespeichert; die
 * Wolke wird auf die Mitte der Szene gesetzt und steht mit ihrem tiefsten
 * Punkt auf Hoehe 0. Unter `Rack/`, weil es three.js braucht (lazy Dialog).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { useTranslation } from '../../lib/i18n'
import { acceptFuerGeraet } from '../../lib/pickFile'
import type { Punktwolke, WolkeAblehnung } from '../../lib/punktwolke'

export const PunktwolkeSzene = ({ wolke, mitte }: { wolke: Punktwolke; mitte: { x: number; z: number } }) => {
  // LAS: x rechts, y in die Tiefe, z oben -> Szene: x rechts, y oben, z Tiefe (web-ifc: z = -IFC-Y).
  const geo = useMemo(() => {
    const p = wolke.positionen
    const a = new Float32Array(p.length)
    for (let i = 0; i < p.length; i += 3) { a[i] = p[i]!; a[i + 1] = p[i + 2]!; a[i + 2] = -p[i + 1]! }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(a, 3))
    return g
  }, [wolke])
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <points geometry={geo} position={[mitte.x, 0, mitte.z]} raycast={() => null}>
      <pointsMaterial color="#94a3b8" size={0.04} sizeAttenuation />
    </points>
  )
}

export const PunktwolkeKnopf = ({ onGeladen }: { onGeladen: (w: Punktwolke | null) => void }) => {
  const t = useTranslation()
  const wahl = useRef<HTMLInputElement>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const grund: Record<WolkeAblehnung, string> = {
    laz: t('pcloud.laz', 'LAZ is compressed and not read here; save the cloud as LAS.'),
    e57: t('pcloud.e57', 'E57 is not read here; export the cloud as LAS.'),
    'zu-gross': t('pcloud.tooBig', 'The file is too big for a backdrop (limit 64 MB).'),
    unbekannt: t('pcloud.unknown', 'This file is not a LAS point cloud.'),
    leer: t('pcloud.empty', 'The file holds no points.'),
  }
  return (
    <>
      <input
        ref={wahl}
        type="file"
        accept={acceptFuerGeraet('.las,.laz,.e57')}
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setMeldung(null)
          if (f.size > 64 * 1024 * 1024) { setMeldung(grund['zu-gross']); return }
          try {
            const { punktwolkeImWorker } = await import('../../lib/punktwolkeLaden')
            const r = await punktwolkeImWorker(await f.arrayBuffer())
            if (r.ok) onGeladen(r.wolke)
            else setMeldung(grund[r.grund])
          } catch {
            setMeldung(grund.unbekannt)
          }
        }}
      />
      <button
        type="button"
        onClick={() => wahl.current?.click()}
        title={t('pcloud.title', 'Show a small LAS point cloud as a backdrop (not saved, not a measurement).')}
        className="rounded-cp-control border border-cp-border px-2 py-0.5 text-cp-xs text-cp-text-secondary hover:text-cp-text"
      >
        {t('pcloud.button', 'Point cloud (LAS)')}
      </button>
      {meldung && <span className="text-cp-xs text-cp-text-muted" role="status">{meldung}</span>}
    </>
  )
}
