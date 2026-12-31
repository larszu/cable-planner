import type { Edge } from 'reactflow'
import type { Cable } from '../types/cable'

// Anzeige aus denselben Kanten wie die Zeichenfläche, inklusive Längen-,
// Ebenen- und VLAN-Farben. Eine Signalart kann mehrere Stricharten haben.
export function signalLegende(kanten: Edge[]) {
  const eintraege = new Map<string, { label: string; farbe: string; muster?: string; zahl: number }>()
  for (const k of kanten) {
    const kabel: Cable | undefined = k.data?.cable
    if (k.hidden || !kabel) continue
    const label = [kabel.standard, kabel.type].filter(Boolean).join(' · ')
    const farbe = String(k.style?.stroke || kabel.color || '#64748b')
    const muster = k.style?.strokeDasharray?.toString()
    const key = JSON.stringify([label, farbe, muster])
    const alt = eintraege.get(key)
    if (alt) alt.zahl++
    else eintraege.set(key, { label, farbe, muster, zahl: 1 })
  }
  return [...eintraege.values()].sort((a, b) => a.label.localeCompare(b.label))
}
