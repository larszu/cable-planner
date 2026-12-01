import type { EquipmentItem, Port } from '../../src/renderer/types/equipment'
import type { Cable } from '../../src/renderer/types/cable'

// Rot und Blau als zwei Switch-Stapel, je ein Leaf und ein Spine (#1363).

export const port = (id: string, extra: Partial<Port> = {}): Port =>
  ({ id, name: id, type: 'network', connectorType: 'SFP28', ...extra }) as Port

export const geraet = (id: string, name: string, extra: Partial<EquipmentItem> = {}): EquipmentItem =>
  ({ id, name, category: 'Video', x: 0, y: 0, inputs: [], outputs: [], ...extra }) as unknown as EquipmentItem

export const sw = (id: string, name: string, ports: string[], extra: Partial<EquipmentItem> = {}) =>
  geraet(id, name, { category: 'Netzwerk', inputs: ports.map((p) => port(`${id}-${p}`)), ...extra })

let n = 0
export const kabel = (from: string, fromPort: string, to: string, toPort: string, extra: Partial<Cable> = {}): Cable =>
  ({ id: `c${++n}`, fromEquipmentId: from, fromPortId: fromPort, toEquipmentId: to, toPortId: toPort, ...extra }) as unknown as Cable

/** `kameras` Sender an Leaf, ein Mischer mit `eingaenge` Empfaengern am Spine. */
export const aufbau = (kameras: number, eingaenge: number, uplink: Partial<Port> = {}) => {
  const equipment: EquipmentItem[] = []
  const cables: Cable[] = []
  for (const farbe of ['rot', 'blau']) {
    const leafPorts = [...Array.from({ length: kameras }, (_, i) => `p${i}`), 'up']
    equipment.push(
      sw(`leaf-${farbe}`, `Switch Leaf ${farbe}`, leafPorts, {
        primaryInterfaceRole: farbe === 'rot' ? 'media-primary' : 'media-secondary',
        igmpQuerier: true,
      }),
      sw(`spine-${farbe}`, `Switch Spine ${farbe}`, ['down', 'mix']),
    )
    equipment.find((e) => e.id === `leaf-${farbe}`)!.inputs.find((p) => p.id.endsWith('-up'))!.connectorType =
      (uplink.connectorType ?? 'QSFP28') as Port['connectorType']
    cables.push(kabel(`leaf-${farbe}`, `leaf-${farbe}-up`, `spine-${farbe}`, `spine-${farbe}-down`))
  }
  for (let i = 0; i < kameras; i++) {
    equipment.push(
      geraet(`cam${i}`, `Kamera ${i + 1}`, {
        inputs: [port(`cam${i}-a`), port(`cam${i}-b`)],
        outputs: [port(`cam${i}-v`, { name: 'IP OUT', standard: 'ST2110-20', connectorType: 'Generic' })],
      }),
    )
    cables.push(
      kabel(`cam${i}`, `cam${i}-a`, 'leaf-rot', `leaf-rot-p${i}`),
      kabel(`cam${i}`, `cam${i}-b`, 'leaf-blau', `leaf-blau-p${i}`),
    )
  }
  equipment.push(
    geraet('mix', 'Mischer', {
      inputs: [
        port('mix-a'),
        port('mix-b'),
        ...Array.from({ length: eingaenge }, (_, i) =>
          port(`mix-in${i}`, { standard: 'ST2110-20', connectorType: 'Generic' }),
        ),
      ],
    }),
  )
  cables.push(kabel('mix', 'mix-a', 'spine-rot', 'spine-rot-mix'), kabel('mix', 'mix-b', 'spine-blau', 'spine-blau-mix'))
  return { equipment, cables }
}
