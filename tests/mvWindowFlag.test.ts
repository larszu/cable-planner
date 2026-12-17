import { describe, expect, it, vi } from 'vitest'
import { mvWindowSupports, writeMvWindowFlag } from '../src/main/util/mvWindowFlag'

const writer = () => ({
  setMultiViewerWindowSafeAreaEnabled: vi.fn(async () => {}),
  setMultiViewerWindowVuEnabled: vi.fn(async () => {}),
})

describe('mvWindowFlag (#1457)', () => {
  it('bietet Schalter nur an, wo das Fenster sie kennt', () => {
    expect(mvWindowSupports({ supportsSafeArea: true, supportsVuMeter: false }, 'safeTitle')).toBe(true)
    expect(mvWindowSupports({ supportsSafeArea: true, supportsVuMeter: false }, 'audioMeter')).toBe(false)
    expect(mvWindowSupports(undefined, 'safeTitle')).toBe(false)
  })

  it('schreibt Safe-Title ueber setMultiViewerWindowSafeAreaEnabled', async () => {
    const w = writer()
    await writeMvWindowFlag(w, { supportsSafeArea: true }, 1, 4, 'safeTitle', true)
    expect(w.setMultiViewerWindowSafeAreaEnabled).toHaveBeenCalledWith(true, 1, 4)
    expect(w.setMultiViewerWindowVuEnabled).not.toHaveBeenCalled()
  })

  it('schreibt Audiometer ueber setMultiViewerWindowVuEnabled', async () => {
    const w = writer()
    await writeMvWindowFlag(w, { supportsVuMeter: true }, 0, 2, 'audioMeter', false)
    expect(w.setMultiViewerWindowVuEnabled).toHaveBeenCalledWith(false, 0, 2)
  })

  it('verweigert ohne Support (ATEM Mini) und schreibt nichts', async () => {
    const w = writer()
    await expect(writeMvWindowFlag(w, undefined, 0, 0, 'audioMeter', true)).rejects.toThrow(/Audiometer/)
    await expect(writeMvWindowFlag(w, { supportsVuMeter: true }, 0, 0, 'safeTitle', true)).rejects.toThrow(/Safe-Title/)
    expect(w.setMultiViewerWindowVuEnabled).not.toHaveBeenCalled()
    expect(w.setMultiViewerWindowSafeAreaEnabled).not.toHaveBeenCalled()
  })
})
