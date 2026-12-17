/**
 * #916 — Gebaeude 3D: Raeume auf ihrer Etage, Geraete darin, Kabel und
 * Raumverbindungen dazwischen.
 *
 * WARUM UNTER `Rack/`. Three.js lebt nur hier (CLAUDE.md, „Three.js-Grenze");
 * der Einstieg in `App.tsx` ist `lazy` und wird nur gemountet, wenn der
 * Dialog offen ist — sonst laege Three wieder im Haupt-Chunk
 * (`tests/threeBundleGrenze.test.ts`).
 *
 * Die Szene rechnet `lib/gebaeudeSzene.ts` ohne WebGL; hier wird nur
 * gezeichnet. Sichtbarkeit von Raeumen/Etagen und Kabel-Ebenen kommt aus
 * denselben Schaltern wie auf dem Canvas (uiStore) — zwei Filter fuer
 * dieselbe Frage liefen auseinander.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { BoxGeometry, CurvePath, DoubleSide, LineCurve3, Plane, Quaternion, SRGBColorSpace, TextureLoader, TubeGeometry, Vector3, type Texture } from 'three'
import { Edges, Html, Line, OrbitControls } from '@react-three/drei'
import { useUiStore } from '../../store/uiStore'
import { useCanvasProjectStore as useProjectStore } from '../../store/projectStoreContext'
import { format, useTranslation } from '../../lib/i18n'
import { ansicht } from '../../lib/ansicht'
import { isCableVisibleByLayer } from '../../lib/cableLayers'
import { DEFAULT_LENGTH_ESTIMATION } from '../../lib/cableLengthEstimate'
import {
  canvasPositionAus3D,
  gebaeudeSzene,
  STANDARD_GESCHOSSHOEHE_M,
  type GebaeudeSzene,
  type Punkt3D,
  type SzeneGeraet,
  type SzeneKabel,
  type SzenePlan,
} from '../../lib/gebaeudeSzene'
import { alleGrundrisse } from '../../lib/grundriss/etagenPlaene'
import { fuehrungAusPunkt, STANDARD_DURCHMESSER_MM, stuetzpunktEinfuegen } from '../../lib/kabelFuehrung'
import { kabelAussendurchmesserMm } from '../../lib/buendel'
import { cableCatalog } from '../../types/cableSpec'
import { RaumSichtbarkeit } from '../Canvas/RaumSichtbarkeit'
import type { Floor, LocationFrame } from '../../types/location'
import type { Cable } from '../../types/cable'
import {
  BRUESTUNG_M,
  STURZ_M,
  sonneAmOrt,
  sonnenFensterAmTag,
  sonnenOrt,
  sonnenZiele,
  sonneTrifft,
} from '../../lib/sonnenBlendung'
import type { FensterSeite } from '../../types/location'
import { ifcFensterImRaum, type FensterQuelle } from '../../lib/sonnenBlendung'
import { fensterImPlan, huellenLage, type HuellenLage } from '../../lib/ifc/huellenLage'
import type { IfcHuelle } from '../../lib/ifc/ifcHuelle'
import { cablePlannerApi, hasDesktopBridge } from '../../lib/bridge'
import { acceptFuerGeraet } from '../../lib/pickFile'
import { IfcHuelleSzene } from './IfcHuelle3D'
import { useIfcHuelle } from './useIfcHuelle'
import { PunktwolkeKnopf, PunktwolkeSzene } from './Punktwolke3D'
import type { Punktwolke } from '../../lib/punktwolke'
import { bearbeitbarerWeg, wegPunktEntfernen, wegPunktSetzen } from '../../lib/kabelwegPunkte'
import { ModalShell } from '../shared/ModalShell'

const zweistellig = (n: number) => String(n).padStart(2, '0')
const uhrzeit = (d: Date) => `${zweistellig(d.getHours())}:${zweistellig(d.getMinutes())}`
const heute = () => {
  const d = new Date()
  return `${d.getFullYear()}-${zweistellig(d.getMonth() + 1)}-${zweistellig(d.getDate())}`
}

const EMPTY_LOCATIONS: LocationFrame[] = []
const EMPTY_FLOORS: Floor[] = []

type Modus = 'raeume' | 'kabel'

/** Laufendes Ziehen eines Geraets (#963): wo es gerade liegt und wo es gegriffen wurde. */
interface Zug {
  id: string
  x: number
  z: number
  /** Abstand Griffpunkt → Geraetemitte, damit es nicht zum Zeiger springt. */
  dx: number
  dz: number
}

/** #1190 — Schlauch wird ueberhoeht gezeichnet: 6 mm waeren im Gebaeude
 *  unsichtbar duenn. Das Verhaeltnis dicker zu duenner Kabel bleibt. */
const SCHLAUCH_UEBERHOEHUNG = 8
const STECKER_LAENGE_M = 0.12
/** Ein Klick, kein Drehen: r3f meldet auch nach einem Zug ein `click`. */
const istKlick = (e: ThreeEvent<MouseEvent>) => e.delta <= 4

/**
 * #1190 — Klick auf eine Wand setzt einen Stuetzpunkt, aber nur auf der
 * Wand, die man von INNEN sieht. Die vordere Wand liegt zwischen Auge und
 * Raum; nimmt sie den Klick, liesse sich der Boden dahinter nie treffen.
 * Ohne `stopPropagation` geht der Klick an die naechste Flaeche weiter.
 */
const wandKlick = (e: ThreeEvent<MouseEvent>, wandPos: [number, number, number], onFlaeche: (p: Punkt3D) => void) => {
  if (!istKlick(e)) return
  // Innen = von der Wand zur Raummitte (Gruppenursprung). Laeuft der Strahl
  // dorthin, tritt er gerade ein: das ist die vordere Wand.
  const hinein = -(wandPos[0] * e.ray.direction.x + wandPos[2] * e.ray.direction.z)
  if (hinein > 0) return
  e.stopPropagation()
  onFlaeche({ x: e.point.x, y: e.point.y, z: e.point.z })
}

/**
 * #1185 — Ein Raum als vier Waende und eine Decke statt als geschlossener
 * Kasten. Mit „Durchsicht" werden die Waende halbtransparent und die Decke
 * faellt weg: man schaut von schraeg oben hinein. Ohne Durchsicht ist der
 * Raum zu — die Ansicht des Gebaeudes von aussen.
 */
const RaumHuelle = ({
  breite,
  hoehe,
  tiefe,
  farbe,
  durchsicht,
  onFlaeche,
}: {
  breite: number
  hoehe: number
  tiefe: number
  farbe: string
  durchsicht: boolean
  onFlaeche?: (p: Punkt3D) => void
}) => {
  const kasten = useMemo(() => new BoxGeometry(breite, hoehe, tiefe), [breite, hoehe, tiefe])
  useEffect(() => () => kasten.dispose(), [kasten])
  const opacity = durchsicht ? 0.1 : 0.55
  const material = <meshStandardMaterial color={farbe} transparent opacity={opacity} depthWrite={false} side={DoubleSide} />
  const waende: { pos: [number, number, number]; rotY: number; w: number }[] = [
    { pos: [0, 0, tiefe / 2], rotY: 0, w: breite },
    { pos: [0, 0, -tiefe / 2], rotY: 0, w: breite },
    { pos: [breite / 2, 0, 0], rotY: Math.PI / 2, w: tiefe },
    { pos: [-breite / 2, 0, 0], rotY: Math.PI / 2, w: tiefe },
  ]
  return (
    <>
      {waende.map((w, i) => (
        <mesh key={i} position={w.pos} rotation={[0, w.rotY, 0]} onClick={onFlaeche ? (e) => wandKlick(e, w.pos, onFlaeche) : undefined}>
          <planeGeometry args={[w.w, hoehe]} />
          {material}
        </mesh>
      ))}
      {!durchsicht && (
        <mesh position={[0, hoehe / 2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[breite, tiefe]} />
          {material}
        </mesh>
      )}
      {/* Die Kanten bleiben immer: sie zeigen den Raum auch, wenn er offen ist. */}
      <Edges geometry={kasten} color={farbe} />
    </>
  )
}

/**
 * #1352 — der Hallenplan einer Etage als Boden. Er nimmt keine Klicks:
 * Stuetzpunkte und Geraete liegen auf den Raeumen darueber.
 */
const PlanFlaeche = ({ plan }: { plan: SzenePlan }) => {
  const [textur, setTextur] = useState<Texture | null>(null)
  useEffect(() => {
    let aktiv = true
    let geladen: Texture | null = null
    new TextureLoader().load(plan.src, (tx) => {
      tx.colorSpace = SRGBColorSpace
      geladen = tx
      if (aktiv) setTextur(tx)
      else tx.dispose()
    })
    return () => {
      aktiv = false
      geladen?.dispose()
    }
  }, [plan.src])
  if (!textur) return null
  // Der allgemeine Plan liegt knapp unter einem Etagenplan auf derselben
  // Hoehe, der Plan eines Raums knapp darueber — sonst flimmern sie ineinander.
  const y = plan.y + (plan.rahmen ? 0.007 : plan.etage == null ? 0.001 : 0.004)
  return (
    <mesh position={[plan.x + plan.breite / 2, y, plan.z + plan.tiefe / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
      <planeGeometry args={[plan.breite, plan.tiefe]} />
      <meshBasicMaterial map={textur} transparent opacity={plan.deckkraft} depthWrite={false} side={DoubleSide} toneMapped={false} />
    </mesh>
  )
}

/**
 * #1190 — Ein Kabel als Schlauch (TubeGeometry) entlang seines Wegs, in der
 * Farbe seiner Signalart, mit einem Endstueck je Stecker. Gewaehlt zeigt es
 * seine Stuetzpunkte; ein Klick auf einen nimmt ihn heraus.
 */
const KabelSchlauch = ({
  k,
  radius,
  gewaehlt,
  isLight,
  onKlick,
  onStuetzpunktWeg,
}: {
  k: SzeneKabel
  radius: number
  gewaehlt: boolean
  isLight: boolean
  onKlick: () => void
  onStuetzpunktWeg: (index: number) => void
}) => {
  const { schlauch, stecker } = useMemo(() => {
    const pts = k.punkte.map((p) => new Vector3(p.x, p.y, p.z))
    const pfad = new CurvePath<Vector3>()
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].distanceTo(pts[i - 1]) > 1e-4) pfad.add(new LineCurve3(pts[i - 1], pts[i]))
    }
    if (pfad.curves.length === 0) return { schlauch: null, stecker: [] }
    const ende = (an: Vector3, nach: Vector3) => {
      const richtung = nach.clone().sub(an).normalize()
      return {
        pos: an.clone().addScaledVector(richtung, STECKER_LAENGE_M / 2),
        drehung: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), richtung),
      }
    }
    const n = pts.length
    return {
      schlauch: new TubeGeometry(pfad, Math.max(16, pfad.curves.length * 24), radius, 8, false),
      stecker: [ende(pts[0], pts[1]), ende(pts[n - 1], pts[n - 2])],
    }
  }, [k.punkte, radius])
  useEffect(() => () => schlauch?.dispose(), [schlauch])
  if (!schlauch) return null
  const steckerFarbe = isLight ? '#475569' : '#94a3b8'
  return (
    <group>
      <mesh
        geometry={schlauch}
        onClick={(e) => {
          if (!istKlick(e)) return
          e.stopPropagation()
          onKlick()
        }}
      >
        <meshStandardMaterial
          color={k.signalFarbe}
          emissive={gewaehlt ? k.signalFarbe : '#000000'}
          emissiveIntensity={gewaehlt ? 0.6 : 0}
          transparent={k.tieLine}
          opacity={k.tieLine ? 0.55 : 1}
        />
      </mesh>
      {stecker.map((s, i) => (
        <mesh key={i} position={s.pos} quaternion={s.drehung}>
          <cylinderGeometry args={[radius * 1.8, radius * 1.8, STECKER_LAENGE_M, 12]} />
          <meshStandardMaterial color={steckerFarbe} />
        </mesh>
      ))}
      {gewaehlt &&
        k.gefuehrt &&
        k.punkte.slice(1, -1).map((p, i) => (
          <mesh
            key={i}
            position={[p.x, p.y, p.z]}
            onClick={(e) => {
              if (!istKlick(e)) return
              e.stopPropagation()
              onStuetzpunktWeg(i)
            }}
          >
            <sphereGeometry args={[Math.max(0.06, radius * 2.5), 16, 12]} />
            <meshStandardMaterial color="#38bdf8" />
          </mesh>
        ))}
    </group>
  )
}

const Szene = ({
  szene,
  modus,
  plaeneZeigen,
  beschriftung,
  durchsicht,
  isLight,
  gesperrt,
  onVerschoben,
  durchmesserMm,
  gewaehlt,
  onWaehlen,
  onStuetzpunkt,
  onStuetzpunktWeg,
  onNotiz,
  fokus,
  sonne,
  huelle,
  verborgeneEtagen,
  raeumeMitIfcFenster,
}: {
  /** #1359 — Richtung zur Sonne (Szene, Einheitsvektor) und die Geraete, die sie gerade trifft. */
  sonne: { richtung: [number, number, number]; treffer: ReadonlySet<string> } | null
  /** #1357 — die IFC-Huelle und wo sie liegt. */
  huelle: { h: IfcHuelle; lage: HuellenLage } | null
  verborgeneEtagen: ReadonlySet<string>
  /** #1357 — Raeume, deren Fenster aus dem Modell kommen: kein angenommenes Fensterband. */
  raeumeMitIfcFenster: ReadonlySet<string>
  szene: GebaeudeSzene
  /** #1356 — Klick auf eine Notiz-Nadel. */
  onNotiz: (id: string) => void
  /** #1356 — die Notiz, auf die die Kamera schaut. */
  fokus: string | null
  modus: Modus
  plaeneZeigen: boolean
  beschriftung: boolean
  durchsicht: boolean
  durchmesserMm: (kabelId: string) => number
  gewaehlt: string | null
  onWaehlen: (kabelId: string) => void
  onStuetzpunkt: (p: Punkt3D) => void
  onStuetzpunktWeg: (index: number) => void
  isLight: boolean
  gesperrt: ReadonlySet<string>
  onVerschoben: (id: string, xM: number, zM: number) => void
}) => {
  const text = isLight ? '#0f172a' : '#e2e8f0'
  const setzen = modus === 'kabel' && gewaehlt !== null
  const [zug, setZug] = useState<Zug | null>(null)
  // Gezogen wird auf der waagrechten Ebene in Hoehe des Geraets: es bleibt
  // auf seiner Etage, nur x/z aendern sich — genau die Canvas-Position.
  const aufEbene = (e: ThreeEvent<PointerEvent>, g: SzeneGeraet): Vector3 | null =>
    e.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -g.pos.y), new Vector3())
  const greifen = (e: ThreeEvent<PointerEvent>, g: SzeneGeraet) => {
    if (gesperrt.has(g.id)) return
    const p = aufEbene(e, g)
    if (!p) return
    e.stopPropagation()
    ;(e.target as Element | null)?.setPointerCapture?.(e.pointerId)
    setZug({ id: g.id, x: g.pos.x, z: g.pos.z, dx: g.pos.x - p.x, dz: g.pos.z - p.z })
  }
  const ziehen = (e: ThreeEvent<PointerEvent>, g: SzeneGeraet) => {
    if (!zug || zug.id !== g.id) return
    const p = aufEbene(e, g)
    if (!p) return
    e.stopPropagation()
    setZug({ ...zug, x: p.x + zug.dx, z: p.z + zug.dz })
  }
  const loslassen = (e: ThreeEvent<PointerEvent>, g: SzeneGeraet) => {
    if (!zug || zug.id !== g.id) return
    e.stopPropagation()
    ;(e.target as Element | null)?.releasePointerCapture?.(e.pointerId)
    if (Math.hypot(zug.x - g.pos.x, zug.z - g.pos.z) > 0.01) onVerschoben(g.id, zug.x, zug.z)
    setZug(null)
  }
  const schild = (inhalt: string) => (
    <div
      style={{
        color: isLight ? '#0f172a' : '#f8fafc',
        background: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.88)',
        border: `1px solid ${isLight ? '#cbd5e1' : '#334155'}`,
        borderRadius: 'var(--cp-r-s)',
        padding: '1px 6px',
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: 0.3,
        whiteSpace: 'nowrap',
        pointerEvents: 'none',
      }}
    >
      {inhalt}
    </div>
  )
  const label = (inhalt: string, farbe = text) => (
    <div style={{ color: farbe, fontSize: 11, whiteSpace: 'nowrap', pointerEvents: 'none', textShadow: isLight ? 'none' : '0 0 3px #000' }}>
      {inhalt}
    </div>
  )
  return (
    <>
      <ambientLight intensity={sonne ? 0.5 : 0.7} />
      {sonne ? (
        <directionalLight
          position={[szene.mitte.x + sonne.richtung[0] * 50, szene.mitte.y + sonne.richtung[1] * 50, szene.mitte.z + sonne.richtung[2] * 50]}
          intensity={sonne.richtung[1] > 0 ? 1.1 : 0.1}
          color="#fff4d6"
        />
      ) : (
        <directionalLight position={[20, 40, 20]} intensity={0.6} />
      )}
      {/* #1359 — Fensterband (Bruestung bis Sturz) an den Fensterwaenden. */}
      {sonne &&
        szene.raeume.filter((r) => !raeumeMitIfcFenster.has(r.id)).flatMap((r) =>
          (r.fenster ?? []).map((seite) => {
            const quer = seite === 'oben' || seite === 'unten'
            const lang = quer ? r.breite : r.tiefe
            const x = seite === 'links' ? r.x : seite === 'rechts' ? r.x + r.breite : r.x + r.breite / 2
            const z = seite === 'oben' ? r.z : seite === 'unten' ? r.z + r.tiefe : r.z + r.tiefe / 2
            return (
              <mesh
                key={`${r.id}-${seite}`}
                position={[x, r.y + (BRUESTUNG_M + STURZ_M) / 2, z]}
                rotation={[0, quer ? 0 : Math.PI / 2, 0]}
                raycast={() => null}
              >
                <planeGeometry args={[lang, STURZ_M - BRUESTUNG_M]} />
                <meshBasicMaterial color="#fde68a" transparent opacity={0.45} side={DoubleSide} depthWrite={false} />
              </mesh>
            )
          }),
        )}
      {/* #1359 — getroffene Geraete: gelber Ring und ein Strahl zur Sonne. */}
      {sonne &&
        szene.geraete
          .filter((g) => sonne.treffer.has(g.id))
          .map((g) => (
            <group key={`sonne-${g.id}`}>
              <mesh position={[g.pos.x, g.pos.y, g.pos.z]} raycast={() => null}>
                <sphereGeometry args={[0.32, 16, 12]} />
                <meshBasicMaterial color="#facc15" transparent opacity={0.45} depthWrite={false} />
              </mesh>
              <Line
                points={[
                  [g.pos.x, g.pos.y, g.pos.z],
                  [g.pos.x + sonne.richtung[0] * 6, g.pos.y + sonne.richtung[1] * 6, g.pos.z + sonne.richtung[2] * 6],
                ]}
                color="#facc15"
                lineWidth={2}
              />
            </group>
          ))}
      {plaeneZeigen && szene.plaene.map((p) => <PlanFlaeche key={p.rahmen ? 'r:' + p.rahmen : (p.etage ?? '')} plan={p} />)}
      {huelle && (
        <IfcHuelleSzene
          huelle={huelle.h}
          lage={huelle.lage}
          verborgeneEtagen={verborgeneEtagen}
          durchsicht={durchsicht}
          {...(setzen ? { onFlaeche: onStuetzpunkt } : {})}
        />
      )}
      {szene.raeume.map((r) => (
        <group key={r.id} position={[r.x + r.breite / 2, r.y + r.hoehe / 2, r.z + r.tiefe / 2]}>
          <RaumHuelle
            breite={r.breite}
            hoehe={r.hoehe}
            tiefe={r.tiefe}
            farbe={r.farbe}
            durchsicht={durchsicht}
            {...(setzen ? { onFlaeche: onStuetzpunkt } : {})}
          />
          {/* Boden deutlicher als die Waende: auf ihm stehen die Geraete. */}
          <mesh
            position={[0, -r.hoehe / 2 + 0.01, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            onClick={
              setzen
                ? (e) => {
                    if (!istKlick(e)) return
                    e.stopPropagation()
                    onStuetzpunkt({ x: e.point.x, y: e.point.y, z: e.point.z })
                  }
                : undefined
            }
          >
            <planeGeometry args={[r.breite, r.tiefe]} />
            <meshStandardMaterial color={r.farbe} transparent opacity={0.25} depthWrite={false} />
          </mesh>
          {beschriftung && (
            <Html position={[0, r.hoehe / 2 + 0.3, 0]} center>
              {label(r.etage ? `${r.etage} · ${r.name}` : r.name, r.farbe)}
            </Html>
          )}
        </group>
      ))}
      {szene.schaechte.map((sch) => {
        const hoehe = sch.yOben - sch.yUnten
        return (
          <group key={sch.id} position={[sch.x, sch.yUnten + hoehe / 2, sch.z]}>
            <mesh>
              <boxGeometry args={[sch.breite, hoehe, sch.tiefe]} />
              <meshStandardMaterial color={sch.farbe} transparent opacity={0.18} depthWrite={false} />
              <Edges color={sch.farbe} />
            </mesh>
            {beschriftung && (
              <Html position={[0, hoehe / 2 + 0.3, 0]} center>
                {label(sch.name, sch.farbe)}
              </Html>
            )}
          </group>
        )
      })}
      {szene.geraete.map((g) => {
        const aktiv = zug?.id === g.id
        const x = aktiv ? zug.x : g.pos.x
        const z = aktiv ? zug.z : g.pos.z
        return (
        <group key={g.id} position={[x, g.pos.y, z]}>
          <mesh
            onPointerDown={(e) => greifen(e, g)}
            onPointerMove={(e) => ziehen(e, g)}
            onPointerUp={(e) => loslassen(e, g)}
          >
            {/* Bodentank: flache Platte im Boden; sonst ein Wuerfel auf Tischhoehe. */}
            <boxGeometry args={g.bodentank ? [0.5, 0.06, 0.5] : [0.35, 0.35, 0.35]} />
            <meshStandardMaterial color={aktiv ? '#38bdf8' : g.bodentank ? '#f59e0b' : isLight ? '#334155' : '#cbd5e1'} />
          </mesh>
          {/* #1185 — Schild mit der Kennung. `Html` liegt als DOM ueber der
              Szene: es zeigt immer zur Kamera und bleibt beim Zoomen gleich
              gross — genau das, was ein Schild soll. */}
          {beschriftung && (
            <Html position={[0, g.bodentank ? 0.3 : 0.45, 0]} center zIndexRange={[20, 0]}>
              {schild(g.kennung)}
            </Html>
          )}
        </group>
        )
      })}
      {modus === 'kabel' &&
        szene.kabel.map((k) => (
          <KabelSchlauch
            key={k.id}
            k={k}
            radius={Math.max(0.006, (durchmesserMm(k.id) / 2000) * SCHLAUCH_UEBERHOEHUNG)}
            gewaehlt={gewaehlt === k.id}
            isLight={isLight}
            onKlick={() => onWaehlen(k.id)}
            onStuetzpunktWeg={onStuetzpunktWeg}
          />
        ))}
      {modus === 'raeume' &&
        szene.verbindungen.map((v) => {
          // Beschriftung in der Mitte des mittleren Abschnitts — ueber einen
          // Schacht ist das die senkrechte Strecke darin.
          const i = Math.max(0, Math.floor((v.punkte.length - 1) / 2))
          const a = v.punkte[i]
          const b = v.punkte[Math.min(i + 1, v.punkte.length - 1)]
          const mitte: [number, number, number] = [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2]
          return (
            <group key={`${v.vonRaumId}-${v.nachRaumId}`}>
              <Line
                points={v.punkte.map((p) => [p.x, p.y, p.z] as [number, number, number])}
                color="#38bdf8"
                lineWidth={Math.min(8, 2 + v.kabelIds.length)}
              />
              {beschriftung && (
                <Html position={mitte} center>
                  {label(String(v.kabelIds.length), '#38bdf8')}
                </Html>
              )}
            </group>
          )
        })}
      {/* #1356 — Notizen als Nadeln: Stiel vom Boden, Kopf auf Augenhoehe. */}
      {szene.notizen.map((n) => {
        const farbe = n.offen ? '#f97316' : '#22c55e'
        const stiel = 1.6
        return (
          <group key={n.id} position={[n.pos.x, n.pos.y, n.pos.z]}>
            <mesh position={[0, -stiel / 2, 0]} raycast={() => null}>
              <cylinderGeometry args={[0.02, 0.02, stiel, 6]} />
              <meshStandardMaterial color={farbe} />
            </mesh>
            <mesh
              onClick={(e) => {
                if (!istKlick(e)) return
                e.stopPropagation()
                onNotiz(n.id)
              }}
            >
              <sphereGeometry args={[fokus === n.id ? 0.28 : 0.18, 16, 12]} />
              <meshStandardMaterial color={farbe} emissive={fokus === n.id ? farbe : '#000000'} emissiveIntensity={0.4} />
            </mesh>
            {beschriftung && n.titel && (
              <Html position={[0, 0.4, 0]} center zIndexRange={[20, 0]}>
                {schild(n.titel)}
              </Html>
            )}
          </group>
        )
      })}
      <OrbitControls
        target={(() => {
          const f = fokus ? szene.notizen.find((n) => n.id === fokus) : undefined
          return f ? [f.pos.x, f.pos.y, f.pos.z] : [szene.mitte.x, szene.mitte.y, szene.mitte.z]
        })()}
        makeDefault
        enabled={!zug}
      />
    </>
  )
}

export const Gebaeude3DDialog = () => {
  const t = useTranslation()
  const open = useUiStore((s) => s.gebaeude3dOpen)
  const close = useUiStore((s) => s.closeGebaeude3d)
  const fokus = useUiStore((s) => s.gebaeude3dFokus)
  const openNotizen = useUiStore((s) => s.openNotizen)
  const notizen = useProjectStore((s) => s.project.notizen)
  const isLight = useUiStore((s) => s.canvasTheme) === 'light'
  const layerVisibility = useUiStore((s) => s.layerVisibility)
  const ausgeblendeteRaeume = useUiStore((s) => s.ausgeblendeteRaeume)
  const ausgeblendeteEtagen = useUiStore((s) => s.ausgeblendeteEtagen)
  const equipment = useProjectStore((s) => s.project.equipment)
  const cables = useProjectStore((s) => s.project.cables)
  const locations = useProjectStore((s) => s.project.locations ?? EMPTY_LOCATIONS)
  const floors = useProjectStore((s) => s.project.floors ?? EMPTY_FLOORS)
  const kabelwege = useProjectStore((s) => s.project.kabelwege)
  const setKabelwege = useProjectStore((s) => s.setKabelwege)
  const grundriss = useProjectStore((s) => s.project.grundriss)
  const etagenGrundrisse = useProjectStore((s) => s.project.etagenGrundrisse)
  const rahmenGrundrisse = useProjectStore((s) => s.project.rahmenGrundrisse)
  const updateEquipment = useProjectStore((s) => s.updateEquipment)
  const updateCable = useProjectStore((s) => s.updateCable)
  const customSpecs = useUiStore((s) => s.customCableSpecs)
  const metersPer100px = useProjectStore(
    (s) => s.project.metadata.lengthEstimation?.metersPer100px ?? DEFAULT_LENGTH_ESTIMATION.metersPer100px,
  )
  const [geschosshoeheM, setGeschosshoeheM] = useState(STANDARD_GESCHOSSHOEHE_M)
  // Eingabe als Text, uebernommen beim Verlassen/Enter: sonst liesse sich
  // „12" nicht tippen — die „1" dazwischen laege unter der Untergrenze.
  const [geschossEingabe, setGeschossEingabe] = useState(String(STANDARD_GESCHOSSHOEHE_M))
  const geschossUebernehmen = () => {
    const v = Number(geschossEingabe.replace(',', '.'))
    if (Number.isFinite(v) && v >= 2 && v <= 20) setGeschosshoeheM(v)
    else setGeschossEingabe(String(geschosshoeheM))
  }
  const [modus, setModus] = useState<Modus>('raeume')
  const [beschriftung, setBeschriftung] = useState(true)
  const [plaeneZeigen, setPlaeneZeigen] = useState(true)
  const [durchsicht, setDurchsicht] = useState(true)
  // #1190 — das Kabel, dessen Fuehrung gerade gesetzt wird.
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)

  // #1357 — das verknuepfte IFC-Modell als Huelle.
  const ifcModell = useProjectStore((s) => s.project.ifcModell)
  const filePath = useProjectStore((s) => s.filePath)
  const setIfcModell = useProjectStore((s) => s.setIfcModell)
  const [huelleAn, setHuelleAn] = useState(true)
  const [wolke, setWolke] = useState<Punktwolke | null>(null)
  const [modellMeldung, setModellMeldung] = useState<string | null>(null)
  const modellWahl = useRef<HTMLInputElement | null>(null)
  const huellenZustand = useIfcHuelle(ifcModell, filePath, open && huelleAn, setIfcModell)
  const modellGrund = (reason: string) =>
    reason === 'not-ifc'
      ? t('ifcHuelle.notIfc', 'This is not an .ifc file.')
      : reason === 'too-large'
        ? t('ifcHuelle.tooLarge', 'The model is larger than 500 MB.')
        : reason === 'no-project-path'
          ? t('ifcHuelle.saveFirst', 'Save the project first — the model is copied next to it.')
          : t('ifcHuelle.missing', 'The model file was not found.')
  const modellVerknuepfen = async (f: File | undefined) => {
    if (!f) return
    setModellMeldung(null)
    const r = await cablePlannerApi.ifcModel.link(filePath, cablePlannerApi.ifcModel.pathForFile(f)).catch(() => null)
    if (r?.ok) {
      setIfcModell(r.verweis)
      setHuelleAn(true)
    } else setModellMeldung(modellGrund(r?.reason ?? 'missing'))
  }
  const modellEinpacken = async () => {
    if (!ifcModell) return
    setModellMeldung(null)
    const r = await cablePlannerApi.ifcModel.pack(filePath, ifcModell.pfad).catch(() => null)
    if (r?.ok) {
      setIfcModell(r.verweis)
      setModellMeldung(t('ifcHuelle.packed', 'Copied into the project folder (Modelle/). Save the project; hand on the whole folder.'))
    } else setModellMeldung(modellGrund(r?.reason ?? 'missing'))
  }

  // #1359 — Sonnenstand: Tag und Uhrzeit (Zeitzone dieses Rechners), Norden im Plan.
  const [sonneAn, setSonneAn] = useState(false)
  const [tag, setTag] = useState(heute)
  const [minute, setMinute] = useState(() => {
    const d = new Date()
    return Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5
  })
  const nordDeg = useProjectStore((s) => s.project.nordDeg ?? 0)
  const setNordDeg = useProjectStore((s) => s.setNordDeg)
  const [nordEingabe, setNordEingabe] = useState(String(nordDeg))
  const nordUebernehmen = () => {
    const v = Number(nordEingabe.replace(',', '.'))
    if (Number.isFinite(v)) setNordDeg(v)
    else setNordEingabe(String(nordDeg))
  }
  const seitenText: Record<FensterSeite, string> = {
    oben: t('sonne.side.top', 'top'),
    rechts: t('sonne.side.right', 'right'),
    unten: t('sonne.side.bottom', 'bottom'),
    links: t('sonne.side.left', 'left'),
  }
  const fensterText = (f: FensterQuelle, name?: string) =>
    f === 'ifc' ? (name ?? t('sonne.side.model', 'from the model')) : seitenText[f]


  const szene = useMemo(() => {
    const sicht = ansicht(equipment, cables, locations, { ausgeblendeteRaeume, ausgeblendeteEtagen, signalweg: null })
    return gebaeudeSzene(
      { equipment, cables, locations, floors, plaene: alleGrundrisse({ grundriss, etagenGrundrisse, rahmenGrundrisse, locations }), ...(notizen ? { notizen } : {}), kabelwege },
      {
        metersPer100px,
        geschosshoeheM,
        verborgeneEtagen: new Set(ausgeblendeteEtagen),
        verborgeneRahmen: sicht.verborgeneRahmen,
        verborgeneGeraete: sicht.verborgeneGeraete,
        kabelSichtbar: (c) => isCableVisibleByLayer(c, layerVisibility),
      },
    )
  }, [equipment, cables, locations, floors, grundriss, etagenGrundrisse, rahmenGrundrisse, notizen, kabelwege, metersPer100px, geschosshoeheM, ausgeblendeteRaeume, ausgeblendeteEtagen, layerVisibility])

  const huelle = useMemo(() => {
    if (huellenZustand.art !== 'da') return null
    const h = huellenZustand.huelle
    const lage = huellenLage(h, locations, szene.etagen, metersPer100px)
    return { h, lage, fenster: fensterImPlan(h, lage, metersPer100px) }
  }, [huellenZustand, locations, szene.etagen, metersPer100px])
  const raeumeMitIfcFenster = useMemo(
    () => new Set(huelle ? locations.filter((l) => ifcFensterImRaum(l, huelle.fenster, metersPer100px).length > 0).map((l) => l.id) : []),
    [huelle, locations, metersPer100px],
  )
  const verborgeneEtagen = useMemo(() => new Set(ausgeblendeteEtagen), [ausgeblendeteEtagen])

  const sonnenDaten = useMemo(() => {
    if (!sonneAn) return null
    const ort = sonnenOrt(locations)
    const ziele = sonnenZiele({ equipment, locations }, huelle?.fenster, metersPer100px)
    const [j, mo, d] = tag.split('-').map(Number)
    const datum = new Date(j, (mo || 1) - 1, d || 1)
    const zeitpunkt = new Date(j, (mo || 1) - 1, d || 1, 0, minute)
    const stand = ort ? sonneAmOrt(zeitpunkt, ort.lat, ort.lon, nordDeg) : null
    const treffer = new Set(stand ? ziele.filter((z) => sonneTrifft(z, stand, metersPer100px)).map((z) => z.id) : [])
    const tagesFenster = ort ? sonnenFensterAmTag(datum, ort, nordDeg, ziele, metersPer100px) : []
    return { ort, ziele, stand, treffer, tagesFenster }
  }, [sonneAn, locations, equipment, tag, minute, nordDeg, metersPer100px, huelle])
  const sonnenAnsicht = sonnenDaten?.stand
    ? (() => {
        const st = sonnenDaten.stand
        const e = (st.elevationDeg * Math.PI) / 180
        return {
          richtung: [st.plan.x * Math.cos(e), Math.sin(e), st.plan.y * Math.cos(e)] as [number, number, number],
          treffer: sonnenDaten.treffer,
        }
      })()
    : null

  // #1190 — Durchmesser aus dem Katalog (#1178): eigener Wert des Kabels vor
  // dem des Kabeltyps; fehlt beides, ein Standard — gezeichnet wird trotzdem.
  const durchmesser = useMemo(() => {
    const specs = [...cableCatalog, ...customSpecs]
    const byId = new Map(cables.map((c) => [c.id, c]))
    return (id: string) => {
      const c = byId.get(id)
      return (c && kabelAussendurchmesserMm(c, specs)) || STANDARD_DURCHMESSER_MM
    }
  }, [cables, customSpecs])
  const gewaehltesKabel = modus === 'kabel' && gewaehlt ? szene.kabel.find((k) => k.id === gewaehlt) : undefined
  const fuehrungSetzen = (f: Cable['fuehrung3d']) => {
    if (!gewaehlt) return
    updateCable(gewaehlt, { fuehrung3d: f && f.length > 0 ? f : undefined })
  }
  const stuetzpunktSetzen = (p: Punkt3D) => {
    const k = gewaehltesKabel
    const c = cables.find((x) => x.id === gewaehlt)
    if (!k || !c) return
    // #1410 — folgt das Kabel einem Kabelweg (ohne eigene Fuehrung), landet der Punkt am Weg.
    const weg = bearbeitbarerWeg(c, kabelwege)
    if (weg) { setKabelwege(wegPunktSetzen(kabelwege ?? [], weg.id, k.von, k.nach, fuehrungAusPunkt(p, metersPer100px), metersPer100px)); return }
    fuehrungSetzen(stuetzpunktEinfuegen(c.fuehrung3d ?? [], k.von, k.nach, fuehrungAusPunkt(p, metersPer100px), metersPer100px))
  }
  const stuetzpunktWeg = (i: number) => {
    const c = cables.find((x) => x.id === gewaehlt)
    const weg = bearbeitbarerWeg(c, kabelwege)
    if (weg) { setKabelwege(wegPunktEntfernen(kabelwege ?? [], weg.id, i)); return }
    if (!c?.fuehrung3d) return
    fuehrungSetzen(c.fuehrung3d.filter((_, j) => j !== i))
  }

  const gesperrt = useMemo(() => new Set(equipment.filter((e) => e.positionLocked).map((e) => e.id)), [equipment])
  const verschieben = (id: string, xM: number, zM: number) => {
    const e = equipment.find((x) => x.id === id)
    if (!e) return
    updateEquipment(id, canvasPositionAus3D(e, xM, zM, metersPer100px))
  }

  if (!open) return null
  const angenommen = szene.etagen.filter((e) => e.hoeheAngenommen)
  const abstand = szene.groesse * 1.4
  // #1356 — „In 3D zeigen": die Kamera schaut aus der Naehe auf die Notiz.
  const fokusNotiz = fokus ? szene.notizen.find((n) => n.id === fokus) : undefined
  const kameraPos: [number, number, number] = fokusNotiz
    ? [fokusNotiz.pos.x + 6, fokusNotiz.pos.y + 6, fokusNotiz.pos.z + 6]
    : [szene.mitte.x + abstand, szene.mitte.y + abstand * 0.8, szene.mitte.z + abstand]

  return (
    <ModalShell
      open
      onClose={close}
      title={t('gebaeude3d.title', 'Building 3D')}
      maxWidth="6xl"
      heightClass="h-[85vh]"
      draggableKey="cable-planner:modal-pos:gebaeude-3d"
      scrollBody={false}
      bodyClassName="flex flex-col"
      headerActions={<>
          <div className="flex items-center gap-1 text-cp-xs" role="group" aria-label={t('gebaeude3d.mode', 'Show')}>
            <button
              type="button"
              aria-pressed={modus === 'raeume'}
              onClick={() => setModus('raeume')}
              className={`border px-2 py-0.5 ${modus === 'raeume' ? 'border-cp-accent text-cp-accent' : 'border-cp-border text-cp-text-secondary'}`}
            >
              {t('gebaeude3d.modeRooms', 'Room connections')}
            </button>
            <button
              type="button"
              aria-pressed={modus === 'kabel'}
              onClick={() => setModus('kabel')}
              className={`border px-2 py-0.5 ${modus === 'kabel' ? 'border-cp-accent text-cp-accent' : 'border-cp-border text-cp-text-secondary'}`}
            >
              {t('gebaeude3d.modeCables', 'Single cables')}
            </button>
          </div>
          {szene.plaene.length > 0 && (
            <label className="flex items-center gap-1 text-cp-xs text-cp-text-secondary" title={t('gebaeude3d.plansTitle', 'Floor plans (PDF or image) under the rooms of their floor')}>
              <input type="checkbox" checked={plaeneZeigen} onChange={(e) => setPlaeneZeigen(e.target.checked)} />
              {t('gebaeude3d.plans', 'Plans')}
            </label>
          )}
          <label className="flex items-center gap-1 text-cp-xs text-cp-text-secondary">
            <input type="checkbox" checked={beschriftung} onChange={(e) => setBeschriftung(e.target.checked)} />
            {t('gebaeude3d.labels', 'Labels')}
          </label>
          <label className="flex items-center gap-1 text-cp-xs text-cp-text-secondary" title={t('gebaeude3d.seeInsideTitle', 'Walls see-through, ceiling off — look into the rooms from above')}>
            <input type="checkbox" checked={durchsicht} onChange={(e) => setDurchsicht(e.target.checked)} />
            {t('gebaeude3d.seeInside', 'See inside')}
          </label>
          <label className="flex items-center gap-1 text-cp-xs text-cp-text-secondary" title={t('gebaeude3d.storeyTitle', 'Used only for floors without a height in the floor list')}>
            {t('gebaeude3d.storey', 'Storey height (m)')}
            <input
              type="text"
              inputMode="decimal"
              value={geschossEingabe}
              onChange={(e) => setGeschossEingabe(e.target.value)}
              onBlur={geschossUebernehmen}
              onKeyDown={(e) => {
                if (e.key === 'Enter') geschossUebernehmen()
              }}
              className="w-14 border border-cp-border bg-cp-surface-3 px-1 py-0.5"
            />
          </label>
          <label className="flex items-center gap-1 text-cp-xs text-cp-text-secondary" title={t('sonne.toggleTitle', 'When does sun fall on a screen or into a camera? Date, time and the windows of the rooms.')}>
            <input type="checkbox" checked={sonneAn} onChange={(e) => setSonneAn(e.target.checked)} />
            {t('sonne.toggle', 'Sun')}
          </label>
          <PunktwolkeKnopf onGeladen={setWolke} />
          {wolke && (
            <button type="button" onClick={() => setWolke(null)} className="rounded-cp-control border border-cp-border px-2 py-0.5 text-cp-xs text-cp-text-secondary hover:text-cp-text">
              {t('pcloud.remove', 'Remove point cloud')}
            </button>
          )}
          {ifcModell ? (
            <label className="flex items-center gap-1 text-cp-xs text-cp-text-secondary" title={t('ifcHuelle.toggleTitle', "The architect's IFC model as a see-through shell: walls, slabs, windows, doors")}>
              <input type="checkbox" checked={huelleAn} onChange={(e) => setHuelleAn(e.target.checked)} />
              {t('ifcHuelle.toggle', 'IFC model')}
            </label>
          ) : (
            <button
              type="button"
              onClick={() => modellWahl.current?.click()}
              title={t('ifcHuelle.linkTitle', "Show the architect's IFC model as a see-through shell. The file is linked, not copied.")}
              className="rounded-cp-control border border-cp-border px-2 py-0.5 text-cp-xs text-cp-text-secondary hover:text-cp-text"
            >
              {t('ifcHuelle.link', 'IFC model…')}
            </button>
          )}
          <input
            ref={modellWahl}
            type="file"
            accept={acceptFuerGeraet('.ifc')}
            className="hidden"
            onChange={(e) => {
              void modellVerknuepfen(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <RaumSichtbarkeit />
      </>}
      footer={
        <div className="text-cp-xs text-cp-text-muted">
          {format(
            t('gebaeude3d.footer', '{rooms} rooms · {devices} devices · {cables} cables · {links} room connections — drag a device or floor box to move it, drag elsewhere to orbit, scroll to zoom'),
            {
              rooms: szene.raeume.length,
              devices: szene.geraete.length,
              cables: szene.kabel.length,
              links: szene.verbindungen.length,
            },
          )}
        </div>
      }
    >
        {sonneAn && sonnenDaten && (
          <div className="flex flex-col gap-1 border-b border-cp-border px-4 py-2 text-cp-xs">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                value={tag}
                onChange={(e) => e.target.value && setTag(e.target.value)}
                aria-label={t('sonne.date', 'Date')}
                className="rounded-cp-control border border-cp-border bg-cp-surface-3 px-1 py-0.5"
              />
              <label className="flex min-w-[220px] flex-1 items-center gap-2">
                <span className="w-10 tabular-nums">{`${zweistellig(Math.floor(minute / 60))}:${zweistellig(minute % 60)}`}</span>
                <input
                  type="range"
                  min={0}
                  max={1435}
                  step={5}
                  value={minute}
                  onChange={(e) => setMinute(Number(e.target.value))}
                  aria-label={t('sonne.time', 'Time')}
                  className="flex-1"
                />
              </label>
              <label className="flex items-center gap-1 text-cp-text-secondary" title={t('sonne.northTitle', 'Where north points on the plan, in degrees clockwise from the top (90 = north on the right)')}>
                {t('sonne.north', 'North (°)')}
                <input
                  type="text"
                  inputMode="decimal"
                  value={nordEingabe}
                  onChange={(e) => setNordEingabe(e.target.value)}
                  onBlur={nordUebernehmen}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') nordUebernehmen()
                  }}
                  className="w-12 rounded-cp-control border border-cp-border bg-cp-surface-3 px-1 py-0.5"
                />
              </label>
              {sonnenDaten.stand && (
                <span className="text-cp-text-muted">
                  {sonnenDaten.stand.elevationDeg > 0
                    ? format(t('sonne.position', 'Sun {elevation}° high, bearing {azimuth}°'), {
                        elevation: sonnenDaten.stand.elevationDeg.toFixed(0),
                        azimuth: sonnenDaten.stand.azimutDeg.toFixed(0),
                      })
                    : t('sonne.below', 'Sun below the horizon')}
                </span>
              )}
            </div>
            {!sonnenDaten.ort ? (
              <p className="text-cp-warn">{t('sonne.noPlace', 'Give a room an address (room properties) — the sun position needs the place.')}</p>
            ) : sonnenDaten.ziele.length === 0 ? (
              <p className="text-cp-text-muted">
                {t('sonne.noTargets', 'No screen or camera in a room with windows. Mark the walls with windows in the room properties.')}
              </p>
            ) : sonnenDaten.tagesFenster.length === 0 ? (
              <p className="text-cp-ok">{t('sonne.noSunAllDay', 'On this day no direct sun falls on a screen or into a camera through the windows.')}</p>
            ) : (
              <ul className="flex flex-wrap gap-x-4 gap-y-0.5">
                {sonnenDaten.tagesFenster.map((f) => {
                  const z = sonnenDaten.ziele.find((x) => x.id === f.zielId)
                  return (
                    <li key={`${f.zielId}-${f.von.getTime()}`} className={sonnenDaten.treffer.has(f.zielId) ? 'font-semibold text-cp-warn' : ''}>
                      {format(
                        z?.art === 'kamera'
                          ? t('sonne.windowCamera', '{name}: sun in the picture {from}–{to} (window {side})')
                          : t('sonne.windowScreen', '{name}: sun on it {from}–{to} (window {side})'),
                        { name: z?.name ?? '', from: uhrzeit(f.von), to: uhrzeit(f.bis), side: fensterText(f.fenster, f.fensterName) },
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
        {(modellMeldung || (ifcModell && huelleAn)) && (
          <div className="flex flex-wrap items-center gap-2 border-b border-cp-border px-4 py-1 text-cp-xs text-cp-text-muted">
            {ifcModell && huelleAn && (
              <>
                <span className="text-cp-text" title={ifcModell.pfad}>{ifcModell.datei}</span>
                {huellenZustand.art === 'laedt' && <span>{t('ifcHuelle.loading', 'Reading the model…')}</span>}
                {huellenZustand.art === 'fehlt' && <span className="text-cp-warn">{modellGrund(huellenZustand.reason)}</span>}
                {huellenZustand.art === 'fehler' && <span className="text-cp-danger">{t('ifcHuelle.failed', 'The model could not be read.')}</span>}
                {huelle && (
                  <span>
                    {format(
                      huelle.h.vereinfacht > 0
                        ? t('ifcHuelle.statsSimplified', '{triangles} triangles, {simplified} parts as boxes, {windows} windows')
                        : t('ifcHuelle.stats', '{triangles} triangles, {windows} windows'),
                      {
                        triangles: huelle.h.dreiecke.toLocaleString(),
                        simplified: huelle.h.vereinfacht,
                        windows: huelle.h.fenster.length,
                      },
                    )}
                  </span>
                )}
                {huelle && !huelle.lage.ausgerichtet && (
                  <span className="text-cp-warn">
                    {t('ifcHuelle.notAligned', 'No room of this model in the project — import its rooms (File → Import IFC building) to line the shell up with the frames.')}
                  </span>
                )}
                <span className="ml-auto flex gap-2">
                  {hasDesktopBridge && !/^Modelle\//.test(ifcModell.pfad) && (
                    <button type="button" onClick={() => void modellEinpacken()} className="rounded-cp-control border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text" title={t('ifcHuelle.packTitle', 'Copy the model next to the project, so it travels with the project folder')}>
                      {t('ifcHuelle.pack', 'Pack into project')}
                    </button>
                  )}
                  <button type="button" onClick={() => modellWahl.current?.click()} className="rounded-cp-control border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text">
                    {t('ifcHuelle.replace', 'Other file…')}
                  </button>
                  <button type="button" onClick={() => { setIfcModell(undefined); setModellMeldung(null) }} className="rounded-cp-control border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text">
                    {t('ifcHuelle.unlink', 'Unlink')}
                  </button>
                </span>
              </>
            )}
            {modellMeldung && <span className="basis-full">{modellMeldung}</span>}
          </div>
        )}
        {angenommen.length > 0 && (
          <p className="border-b border-cp-border px-4 py-1 text-cp-xs text-cp-warn">
            {format(
              t('gebaeude3d.assumed', 'No height given for: {floors}. Stacked with the storey height — an assumption, not a measurement.'),
              { floors: angenommen.map((e) => e.name).join(', ') },
            )}
          </p>
        )}
        {modus === 'kabel' && szene.schaechte.length === 0 && szene.kabel.some((k) => k.etagenwechsel) && (
          <p className="border-b border-cp-border px-4 py-1 text-cp-xs text-cp-text-muted">
            {t(
              'gebaeude3d.noRiser',
              'Cables between floors are drawn as straight lines. Mark a frame as riser (frame properties) to route them through it.',
            )}
          </p>
        )}
        {modus === 'kabel' && szene.kabel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-cp-border px-4 py-1 text-cp-xs text-cp-text-muted">
            {gewaehltesKabel ? (
              <>
                <span className="text-cp-text">
                  {format(t('gebaeude3d.route', '{cable}: {routed} m along the route · {straight} m straight line'), {
                    cable: gewaehltesKabel.name,
                    routed: gewaehltesKabel.laengeM.toFixed(1),
                    straight: gewaehltesKabel.luftlinieM.toFixed(1),
                  })}
                </span>
                <span>{t('gebaeude3d.routeHint', 'Click the floor or a wall to add a support point, click a point to remove it.')}</span>
                {gewaehltesKabel.gefuehrt && (
                  <button type="button" onClick={() => fuehrungSetzen(undefined)} className="border border-cp-border px-2 py-0.5 text-cp-text-secondary hover:text-cp-text">
                    {t('gebaeude3d.routeClear', 'Clear route')}
                  </button>
                )}
              </>
            ) : (
              <span>{t('gebaeude3d.routePick', 'Click a cable to route it through the room — the length along the route goes into the cable list.')}</span>
            )}
          </div>
        )}
        <div className="relative min-h-0 flex-1" style={{ background: isLight ? '#f1f5f9' : '#0b1220' }}>
          {szene.raeume.length === 0 && szene.plaene.length === 0 && !huelle ? (
            <p className="p-4 text-cp-xs text-cp-text-muted">
              {t('gebaeude3d.empty', 'No rooms yet. Draw frames on the canvas and give them a floor — each frame becomes a room here.')}
            </p>
          ) : (
            <Canvas
              camera={{ position: kameraPos, fov: 45, near: 0.1, far: abstand * 20 }}
              onPointerMissed={() => setGewaehlt(null)}
            >
              <Szene szene={szene} modus={modus} plaeneZeigen={plaeneZeigen} beschriftung={beschriftung}
                durchsicht={durchsicht}
                isLight={isLight}
                gesperrt={gesperrt}
                onVerschoben={verschieben}
                durchmesserMm={durchmesser}
                gewaehlt={gewaehltesKabel ? gewaehlt : null}
                onWaehlen={setGewaehlt}
                onStuetzpunkt={stuetzpunktSetzen}
                onStuetzpunktWeg={stuetzpunktWeg}
                onNotiz={(id) => openNotizen(id)}
                fokus={fokus}
                sonne={sonnenAnsicht}
                huelle={huelle}
                verborgeneEtagen={verborgeneEtagen}
                raeumeMitIfcFenster={raeumeMitIfcFenster}
              />
              {wolke && <PunktwolkeSzene wolke={wolke} mitte={{ x: szene.mitte.x, z: szene.mitte.z }} />}
            </Canvas>
          )}
        </div>
    </ModalShell>
  )
}
