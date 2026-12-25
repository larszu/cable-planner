import { describe, expect, it } from 'vitest'
import { MONITOR_CATALOG } from '../src/renderer/lib/monitorCatalog'

describe('JVC DT-V24L3D instruction manual pp. 16–21', () => {
  it('uses the verified physical connector types and distinct control standards', () => {
    const model = MONITOR_CATALOG.find((e) => e.template.name === 'JVC DT-V24L3D')!.template
    expect(model.inputs.find((p) => p.name === 'DVI-D In')?.connectorType).toBe('DVI')
    expect([...model.inputs, ...model.outputs].some((p) => p.connectorType === 'HDMI' || p.connectorType === 'XLR')).toBe(false)
    expect(model.inputs.filter((p) => p.name.startsWith('SDI'))).toHaveLength(2)
    expect(model.outputs.filter((p) => p.name.startsWith('SDI'))).toHaveLength(1)
    expect(model.inputs.find((p) => p.name === 'REMOTE MAKE/TRIGGER')).toMatchObject({ connectorType: 'Ethernet/RJ45', standard: 'GPI/GPO' })
    expect(model.inputs.find((p) => p.name === 'REMOTE RS-485 In')).toMatchObject({ connectorType: 'Ethernet/RJ45', standard: 'RS-485' })
    expect(model.outputs.find((p) => p.name === 'REMOTE RS-485 Out')).toMatchObject({ connectorType: 'Ethernet/RJ45', standard: 'RS-485' })
    expect(model.inputs.find((p) => p.name === 'REMOTE RS-232C')).toMatchObject({ connectorType: 'DB9', standard: 'RS-232', direction: 'bidirectional' })
  })
})
